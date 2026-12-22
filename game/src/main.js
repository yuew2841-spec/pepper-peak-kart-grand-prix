// main.js — game state and race direction for Pepper Peak Kart Grand Prix.
// Owns the phase machine (title → countdown → racing → paused → finished), the
// fixed-substep simulation loop, lap/checkpoint accounting, live rankings, item-box
// and boost-pad pickups, the follow camera, and wiring between input, physics, AI,
// items, particles, sound, rendering and the HUD.

import { buildTrack, surfaceAt, indexDelta, pointAt, SAMPLE_COUNT, TOTAL_LAPS } from './track.js';
import { RACER_ROSTER, createKart, placeOnGrid } from './karts.js';
import { stepKart, collideKarts, applyBoost } from './physics.js';
import { aiInput } from './ai.js';
import { rollItem, useItem, updateProjectiles, updateTraps, ITEM_DEFS } from './items.js';
import { ParticleSystem } from './particles.js';
import { SoundEngine } from './audio.js';
import { Input } from './input.js';
import { drawWorld } from './render.js';
import { drawHud, drawCountdown, drawTitle, drawPause, drawResults, getButtons, formatTime, VIEW_W, VIEW_H } from './hud.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
canvas.width = VIEW_W;
canvas.height = VIEW_H;
const ctx = canvas.getContext('2d');

const state = {
  track: buildTrack(),
  karts: RACER_ROSTER.map((def, i) => createKart(def, i)),
  particles: new ParticleSystem(),
  sound: new SoundEngine(),
  input: new Input(canvas),
  phase: 'title',           // title | countdown | racing | paused | finished
  time: 0,                  // wall-clock seconds for animation
  raceTime: 0,
  countdown: 0,
  lastCountBeep: 99,
  projectiles: [],
  traps: [],
  announcement: null,
  itemGainedAt: -10,
  camera: { x: 1750, y: 1070, zoom: 0.5, shake: 0 },
  bestTotal: loadBest(),
  newBest: false,
  shotMode: false,
  announce(text, seconds = 1.6) {
    this.announcement = { text, until: this.time + seconds };
  },
};
// The player kart also carries AI fields so it can autopilot behind the results.
Object.assign(state.karts[0], { skill: 0.965, nerve: 0.7, offset: 0, aggression: 0.4 });

placeOnGrid(state.track, state.karts);

function loadBest() {
  try {
    const v = Number(localStorage.getItem('pepper-peak-best'));
    return v > 0 ? v : null;
  } catch { return null; }
}

function saveBest(seconds) {
  try { localStorage.setItem('pepper-peak-best', String(seconds)); } catch { /* private mode */ }
}

/** Reset everything and roll to the grid for a fresh race. */
export function startRace() {
  placeOnGrid(state.track, state.karts);
  state.projectiles.length = 0;
  state.traps.length = 0;
  state.particles.clear();
  for (const row of state.track.itemRows) {
    for (const box of row) { box.active = true; box.respawn = 0; }
  }
  state.raceTime = 0;
  state.countdown = 3.6;
  state.lastCountBeep = 99;
  state.newBest = false;
  state.announcement = null;
  state.phase = 'countdown';
  const player = state.karts[0];
  state.camera.x = player.x;
  state.camera.y = player.y;
  state.camera.zoom = 0.92;
}

function goToTitle() {
  placeOnGrid(state.track, state.karts);
  state.projectiles.length = 0;
  state.traps.length = 0;
  state.phase = 'title';
}

/** Live classification: finishers by time, then everyone else by race progress. */
function updateRankings() {
  const sorted = [...state.karts].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progress - a.progress;
  });
  sorted.forEach((kart, i) => { kart.position = i + 1; });
}

/**
 * Track a kart's progress along the centreline, its checkpoint quarters (so cutting
 * the infield cannot fake a lap) and lap/finish crossings.
 */
function updateProgress(kart) {
  const surface = surfaceAt(state.track, kart.x, kart.y, kart.index);
  kart.surface = surface.kind;
  const delta = indexDelta(kart.index, surface.index);
  const prevProgress = kart.progress;
  kart.progress += delta;
  kart.index = surface.index;

  const quarter = Math.floor(surface.index / (SAMPLE_COUNT / 4));
  kart.quarters.add(quarter);

  const tangent = state.track.samples[surface.index];
  const alongRoad = kart.vx * tangent.tx + kart.vy * tangent.ty;
  kart.wrongWay = alongRoad < -70 && Math.hypot(kart.vx, kart.vy) > 90;

  const prevLap = Math.floor(prevProgress / SAMPLE_COUNT);
  const newLap = Math.floor(kart.progress / SAMPLE_COUNT);
  if (newLap > prevLap && kart.progress > 0 && !kart.finished) {
    const honestLap = kart.quarters.has(1) && kart.quarters.has(2) && kart.quarters.has(3);
    kart.quarters = new Set([0]);
    if (!honestLap) return;
    const lapTime = state.raceTime - kart.lapStartTime;
    if (kart.lapStartTime > 0 || newLap >= 1) {
      kart.lapTimes.push(lapTime);
      if (!kart.bestLap || lapTime < kart.bestLap) kart.bestLap = lapTime;
    }
    kart.lapStartTime = state.raceTime;
    kart.lap = newLap + 1;
    if (kart.progress >= TOTAL_LAPS * SAMPLE_COUNT) {
      finishKart(kart);
    } else if (kart.isPlayer) {
      if (kart.lap === TOTAL_LAPS) {
        state.announce('FINAL LAP!', 2.2);
        state.sound.lapChime(true);
      } else {
        state.announce(`Lap ${kart.lap} — ${formatTime(lapTime)}`, 1.8);
        state.sound.lapChime(false);
      }
    }
  }
}

function finishKart(kart) {
  kart.finished = true;
  kart.finishTime = state.raceTime;
  kart.lap = TOTAL_LAPS;
  updateRankings();
  if (kart.isPlayer) {
    state.phase = 'finished';
    state.sound.finishFanfare(kart.position === 1);
    if (!state.bestTotal || kart.finishTime < state.bestTotal) {
      state.bestTotal = kart.finishTime;
      state.newBest = true;
      saveBest(kart.finishTime);
    }
  } else if (state.phase === 'racing') {
    state.announce(`${kart.driver} finished ${kart.position}${['st', 'nd', 'rd'][kart.position - 1] || 'th'}`, 1.5);
  }
}

/** Item boxes and boost pads: proximity pickups with respawn and cooldowns. */
function updatePickups(dt) {
  for (const row of state.track.itemRows) {
    for (const box of row) {
      if (!box.active) {
        box.respawn -= dt;
        if (box.respawn <= 0) box.active = true;
        continue;
      }
      for (const kart of state.karts) {
        if (kart.item || kart.finished || kart.spinTimer > 0) continue;
        if (Math.hypot(kart.x - box.x, kart.y - box.y) < 36) {
          kart.item = rollItem(kart.position, state.karts.length);
          box.active = false;
          box.respawn = 6;
          state.particles.burst(box.x, box.y, '#ffd23f', 16, 200);
          if (kart.isPlayer) {
            state.itemGainedAt = state.time;
            state.sound.pickup();
            state.announce(ITEM_DEFS[kart.item].name + ' — press E!', 1.3);
          }
          break;
        }
      }
    }
  }
  for (const pad of state.track.boostPads) {
    for (const kart of state.karts) {
      if (kart.padCooldown > 0 || kart.spinTimer > 0) continue;
      if (Math.hypot(kart.x - pad.x, kart.y - pad.y) < 46) {
        applyBoost(kart, 0.8, 0.4);
        kart.padCooldown = 2.2;
        state.particles.burst(pad.x, pad.y, '#ff8c42', 12, 180);
        if (kart.isPlayer) state.sound.boost(true);
      }
    }
  }
}

/** One simulation step: inputs → physics → progress → interactions. */
function simulate(dt) {
  const player = state.karts[0];
  const racing = state.phase === 'racing' || state.phase === 'finished';

  for (const kart of state.karts) {
    let input;
    let topSpeedScale = 1;
    if (kart.isPlayer && state.phase === 'racing') {
      input = state.input.drivingInput();
    } else if (racing) {
      input = aiInput(kart, state, dt);
      topSpeedScale = input.topSpeedScale;
    } else {
      input = { throttle: false, brake: true, steer: 0, drift: false };
    }
    const events = stepKart(kart, input, dt, {
      surface: kart.surface,
      topSpeedScale,
      particles: state.particles,
      sound: state.sound,
    });
    if (kart.isPlayer) {
      for (let i = 0; i < events.length; i++) {
        if (events[i] === 'driftTier') state.sound.driftTier(events[i + 1]);
        if (events[i] === 'driftBoost') state.sound.boost(true);
      }
    }
    updateProgress(kart);
  }

  for (let i = 0; i < state.karts.length; i++) {
    for (let j = i + 1; j < state.karts.length; j++) {
      collideKarts(state.karts[i], state.karts[j], state);
    }
  }
  if (racing) {
    updatePickups(dt);
    updateProjectiles(state, dt);
    updateTraps(state, dt);
  }
  updateRankings();
  void player;
}

/** Camera follows the player with velocity look-ahead, speed zoom and hit shake. */
function updateCamera(dt) {
  const cam = state.camera;
  if (state.phase === 'title') {
    const t = state.time * 0.045;
    cam.x = 1750 + Math.cos(t) * 430;
    cam.y = 1070 + Math.sin(t * 1.3) * 270;
    cam.zoom += (0.47 - cam.zoom) * Math.min(1, dt * 1.5);
    return;
  }
  const player = state.karts[0];
  const lookX = player.x + player.vx * 0.42;
  const lookY = player.y + player.vy * 0.42;
  const follow = state.phase === 'countdown' ? 2.2 : 4.6;
  cam.x += (lookX - cam.x) * Math.min(1, dt * follow);
  cam.y += (lookY - cam.y) * Math.min(1, dt * follow);
  const targetZoom = state.phase === 'countdown'
    ? 0.92
    : 1.14 - Math.min(0.16, Math.abs(player.speed) / 620 * 0.16);
  cam.zoom += (targetZoom - cam.zoom) * Math.min(1, dt * 2.2);
  cam.shake = Math.max(0, cam.shake - dt * 26);
}

/** Buttons, pause/restart/mute keys, item use, reset-to-road. */
function handleUiInput() {
  const input = state.input;
  const player = state.karts[0];

  for (const click of input.clicks) {
    state.sound.unlock();
    let handled = false;
    for (const b of getButtons(state)) {
      if (click.x >= b.x && click.x <= b.x + b.w && click.y >= b.y && click.y <= b.y + b.h) {
        state.sound.click();
        if (b.id === 'start' || b.id === 'restart') startRace();
        else if (b.id === 'resume') state.phase = 'racing';
        else if (b.id === 'title') goToTitle();
        handled = true;
      }
    }
    if (!handled && state.phase === 'racing') useItem(player, state);
  }

  if (input.wasPressed('m')) {
    state.sound.setMuted(!state.sound.muted);
    state.announce(state.sound.muted ? 'Sound off' : 'Sound on', 1);
  }
  if (state.phase === 'title' && input.wasPressed('enter', ' ')) {
    state.sound.unlock();
    startRace();
  } else if (state.phase === 'racing') {
    if (input.wasPressed('p', 'escape')) state.phase = 'paused';
    else if (input.wasPressed('r')) startRace();
    else if (input.wasPressed('e', 'f', 'control')) { state.sound.unlock(); useItem(player, state); }
    else if (input.wasPressed('t')) resetToRoad(player);
  } else if (state.phase === 'paused') {
    if (input.wasPressed('p', 'escape')) state.phase = 'racing';
    else if (input.wasPressed('r')) startRace();
  } else if (state.phase === 'finished') {
    if (input.wasPressed('r', 'enter')) startRace();
  } else if (state.phase === 'countdown' && input.wasPressed('r')) {
    startRace();
  }
}

function resetToRoad(kart) {
  const p = pointAt(state.track, kart.index, 0);
  kart.x = p.x; kart.y = p.y; kart.angle = p.angle;
  kart.vx = 0; kart.vy = 0; kart.speed = 0;
  kart.drifting = false; kart.driftCharge = 0;
  state.particles.burst(p.x, p.y, '#ffffff', 14, 160);
  state.announce('Back on the road!', 1);
}

function update(dt) {
  state.time += dt;
  handleUiInput();

  if (state.shotMode) {
    // Frozen frame: staged particles (drift smoke, spin stars, confetti) stay
    // exactly as arranged so the screenshot shows the intended moment.
    return;
  }

  if (state.phase === 'countdown') {
    state.countdown -= dt;
    const beep = Math.ceil(state.countdown);
    if (beep !== state.lastCountBeep && beep >= 1 && beep <= 3) {
      state.lastCountBeep = beep;
      state.sound.countdownBeep(false);
    }
    if (state.countdown <= 0) {
      state.phase = 'racing';
      state.raceTime = 0;
      for (const kart of state.karts) kart.lapStartTime = 0;
      state.announce('GO!', 0.9);
      state.sound.countdownBeep(true);
    }
    // Karts idle on the grid; steering wheels can wiggle.
    simulate(0);
  } else if (state.phase === 'racing' || state.phase === 'finished') {
    state.raceTime += dt;
    const substeps = 2;
    for (let i = 0; i < substeps; i++) simulate(dt / substeps);
    if (state.phase === 'finished' && Math.random() < 0.45) {
      state.particles.confetti(
        state.camera.x + (Math.random() - 0.5) * 1100,
        state.camera.y - 380,
      );
    }
  }

  state.particles.update(dt);
  updateCamera(dt);
  const player = state.karts[0];
  state.sound.updateEngine(
    player.speed / 560,
    state.phase === 'racing' || state.phase === 'countdown',
    player.drifting,
  );
  state.input.endFrame();
}

function draw() {
  const cam = state.camera;
  const shakeX = cam.shake ? (Math.random() - 0.5) * cam.shake : 0;
  const shakeY = cam.shake ? (Math.random() - 0.5) * cam.shake : 0;
  const viewW = VIEW_W / cam.zoom;
  const viewH = VIEW_H / cam.zoom;
  const view = { x: cam.x - viewW / 2, y: cam.y - viewH / 2, w: viewW, h: viewH };

  ctx.save();
  ctx.translate(VIEW_W / 2 + shakeX, VIEW_H / 2 + shakeY);
  ctx.scale(cam.zoom, cam.zoom);
  ctx.translate(-cam.x, -cam.y);
  drawWorld(ctx, state, view);
  ctx.restore();

  // Gentle vignette for depth.
  const vignette = ctx.createRadialGradient(VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.55, VIEW_W / 2, VIEW_H / 2, VIEW_H * 1.05);
  vignette.addColorStop(0, 'rgba(0,0,0,0)');
  vignette.addColorStop(1, 'rgba(6,12,8,0.28)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  if (state.phase === 'title') {
    drawTitle(ctx, state);
  } else {
    drawHud(ctx, state);
    if (state.phase === 'countdown') drawCountdown(ctx, state);
    if (state.phase === 'paused') drawPause(ctx, state);
    if (state.phase === 'finished') drawResults(ctx, state);
  }
}

// Deterministic screenshot staging (?shot=1..4) — the game's own code arranges a
// representative race moment, then the normal renderer draws it.
const params = new URLSearchParams(location.search);
const shot = params.get('shot');
if (shot) {
  state.shotMode = true;
  stageShot(state, shot, { startRace, updateRankings });
  document.title = 'Pepper Peak Kart Grand Prix — shot ' + shot;
}
window.__pepperPeak = state;

let lastTimestamp = performance.now();
function frame(now) {
  const dt = Math.min(1 / 30, (now - lastTimestamp) / 1000);
  lastTimestamp = now;
  update(dt);
  draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
