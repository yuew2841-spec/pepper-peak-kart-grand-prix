// ai.js — rival drivers. Each AI steers toward a look-ahead point on the centreline
// with a personal lateral offset and a wandering racing line, brakes for curvature
// according to its nerve, drifts through the sharp stuff, dodges dropped peels,
// occasionally takes the dirt shortcut, and fires items with intent.
// Rubber-banding is gentle and honest: a few percent of top speed, never teleporting.

import { pointAt, SAMPLE_COUNT } from './track.js';
import { useItem, kartAheadOf } from './items.js';

function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/**
 * Compute one AI kart's driving input for this frame.
 * Returns { throttle, brake, steer, drift, topSpeedScale } for physics.stepKart.
 */
export function aiInput(kart, state, dt) {
  const track = state.track;
  const player = state.karts[0];

  // --- decide the shortcut once per lap --------------------------------------
  const lapKey = Math.floor(Math.max(0, kart.progress) / SAMPLE_COUNT);
  if (kart.ai.decidedLap !== lapKey) {
    kart.ai.decidedLap = lapKey;
    kart.ai.shortcutLap = Math.random() < 0.3 ? lapKey : -1;
  }
  const sc = track.shortcut;
  const entryDelta = ((kart.index - sc.fromIndex + SAMPLE_COUNT * 1.5) % SAMPLE_COUNT) - SAMPLE_COUNT / 2;
  const nearShortcutEntry = entryDelta > -46 && entryDelta < 4;
  const onShortcutRun = kart.ai.shortcutLap === lapKey &&
    ((kart.index - sc.fromIndex + SAMPLE_COUNT) % SAMPLE_COUNT) < ((sc.toIndex - sc.fromIndex + SAMPLE_COUNT) % SAMPLE_COUNT);

  // --- pick a target point -----------------------------------------------------
  let target;
  if (onShortcutRun || (kart.ai.shortcutLap === lapKey && nearShortcutEntry)) {
    // Aim at a point ahead of our own projection on the dirt lane (never at a
    // fixed point we could end up circling), then rejoin past the hairpin.
    const dx = sc.to[0] - sc.from[0], dy = sc.to[1] - sc.from[1];
    const len2 = dx * dx + dy * dy;
    const t = Math.max(0, Math.min(1, ((kart.x - sc.from[0]) * dx + (kart.y - sc.from[1]) * dy) / len2));
    if (t > 0.9) {
      target = pointAt(track, sc.toIndex + 16, kart.offset * 0.5);
    } else {
      const ahead = Math.min(1, t + 0.24);
      target = { x: sc.from[0] + dx * ahead, y: sc.from[1] + dy * ahead };
    }
  } else {
    const lookAhead = 14 + Math.abs(kart.speed) * 0.062;
    kart.ai.wanderPhase += dt * 0.35;
    const wander = Math.sin(kart.ai.wanderPhase) * 17;
    target = pointAt(track, kart.index + lookAhead, kart.offset + wander);
  }

  // Dodge a peel sitting on the racing line just ahead.
  for (const trap of state.traps) {
    const dx = trap.x - kart.x, dy = trap.y - kart.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 150 && dist > 10) {
      const ahead = dx * Math.cos(kart.angle) + dy * Math.sin(kart.angle);
      if (ahead > 40) {
        const side = (dx * -Math.sin(kart.angle) + dy * Math.cos(kart.angle)) > 0 ? -1 : 1;
        target = { x: target.x - Math.sin(kart.angle) * side * 62, y: target.y + Math.cos(kart.angle) * side * 62 };
      }
    }
  }

  const wantAngle = Math.atan2(target.y - kart.y, target.x - kart.x);
  const diff = angleDiff(wantAngle, kart.angle);
  const steer = Math.max(-1, Math.min(1, diff * 2.1));

  // --- throttle by curvature ahead ---------------------------------------------
  const curve = track.samples[(kart.index + 30) % SAMPLE_COUNT].curve;
  const cornerSpeed = 432 * (1.04 - Math.min(0.52, curve * (0.62 - kart.nerve * 0.22)));
  let throttle = true;
  let brake = false;
  if (kart.speed > cornerSpeed + 26 && Math.abs(diff) > 0.22) {
    throttle = false;
    brake = kart.speed > cornerSpeed + 95;
  }
  if (Math.abs(diff) > 1.15 && kart.speed > 170) { throttle = false; brake = true; }

  // Drift the sharp corners when carrying speed, like a player would.
  const drift = curve > 0.62 && kart.speed > 300 && Math.abs(steer) > 0.45;

  // --- rubber band: ±5.5% top speed based on the gap to the player -------------
  const gapSamples = kart.progress - player.progress;
  const rubber = 1 - Math.max(-0.055, Math.min(0.055, gapSamples * 0.00011));
  const topSpeedScale = kart.skill * rubber;

  // --- item use ------------------------------------------------------------------
  kart.ai.itemTimer -= dt;
  if (kart.item && kart.ai.itemTimer <= 0 && state.phase === 'racing') {
    const id = kart.item;
    let fire = false;
    if (id === 'pepper' || id === 'star') fire = curve < 0.4;                 // boost on straights
    else if (id === 'shield') fire = true;                                    // shield up early
    else if (id === 'sprocket') fire = !!kartAheadOf(kart, state.karts);      // needs a target
    else if (id === 'peel') {
      fire = state.karts.some((o) => o !== kart && kart.progress - o.progress > 0 && kart.progress - o.progress < 60);
    }
    if (fire && Math.random() < kart.aggression + 0.25) {
      useItem(kart, state);
      kart.ai.itemTimer = 2.5 + Math.random() * 3.5;
    } else {
      kart.ai.itemTimer = 0.45;
    }
  }

  // --- stuck recovery ------------------------------------------------------------
  // Barely moving: back up and re-aim. Moving but making no race progress (circling
  // in the grass, wedged on a rival): abandon the racing line and head for the road.
  if (state.phase === 'racing' && Math.abs(kart.speed) < 26 && kart.spinTimer <= 0) {
    kart.ai.stuckTimer += dt;
  } else {
    kart.ai.stuckTimer = 0;
  }
  if (kart.ai.stuckTimer > 1.1) {
    return { throttle: false, brake: true, steer: -steer, drift: false, topSpeedScale };
  }
  if (kart.progress - (kart.ai.watchProgress ?? -999) > 30) {
    kart.ai.watchProgress = kart.progress;
    kart.ai.watchTime = 0;
  } else if (state.phase === 'racing' && kart.spinTimer <= 0) {
    kart.ai.watchTime = (kart.ai.watchTime ?? 0) + dt;
    if (kart.ai.watchTime > 2.6) {
      kart.ai.watchTime = 0;
      kart.ai.watchProgress = kart.progress;
      kart.ai.recoveryTimer = 1.1;
    }
  }
  if (kart.ai.recoveryTimer > 0) {
    kart.ai.recoveryTimer -= dt;
    const road = pointAt(track, kart.index + 5, 0);
    const roadDiff = angleDiff(Math.atan2(road.y - kart.y, road.x - kart.x), kart.angle);
    return {
      throttle: Math.abs(roadDiff) < 0.9,
      brake: Math.abs(roadDiff) >= 0.9 && kart.speed > 150,
      steer: Math.max(-1, Math.min(1, roadDiff * 2.2)),
      drift: false,
      topSpeedScale,
    };
  }

  return { throttle, brake, steer, drift, topSpeedScale };
}
