// shots.js — deterministic screenshot staging (?shot=1..4). Each scene arranges a
// representative race moment with the game's own state — karts placed on the road,
// drift smoke and boost flames spawned through the real particle system, HUD values
// set — and then the normal renderer draws it. Nothing is composited or edited;
// these are the same frames a player would see mid-race.

import { pointAt, SAMPLE_COUNT } from './track.js';

/** Place a kart at a lap fraction with a heading, speed and honest race progress. */
function place(state, kart, frac, lateral, { lap = 2, speed = 400, progressBonus = 0 } = {}) {
  const index = Math.floor(frac * SAMPLE_COUNT) % SAMPLE_COUNT;
  const p = pointAt(state.track, index, lateral);
  kart.x = p.x; kart.y = p.y; kart.angle = p.angle;
  kart.vx = Math.cos(p.angle) * speed;
  kart.vy = Math.sin(p.angle) * speed;
  kart.speed = speed;
  kart.index = index;
  kart.progress = (lap - 1) * SAMPLE_COUNT + index + progressBonus;
  kart.lap = lap;
  kart.surface = 'road';
  kart.wrongWay = false;
}

function aimCamera(state, kart, ahead, zoom) {
  state.camera.x = kart.x + Math.cos(kart.angle) * ahead;
  state.camera.y = kart.y + Math.sin(kart.angle) * ahead;
  state.camera.zoom = zoom;
  state.camera.shake = 0;
}

function driftEffects(state, kart, tier = 2) {
  kart.drifting = true;
  kart.driftDir = 1;
  kart.driftCharge = tier === 2 ? 1.6 : 0.9;
  kart.driftTier = tier;
  kart.steerVis = 0.85;
  const fx = Math.cos(kart.angle), fy = Math.sin(kart.angle);
  for (let i = 0; i < 15; i++) {
    const back = 28 + i * 12;
    const sway = Math.sin(i * 0.55) * 13;
    const x = kart.x - fx * back - fy * sway;
    const y = kart.y - fy * back + fx * sway;
    state.particles.driftSmoke(x - fy * 14, y + fx * 14, 1.25);
    state.particles.driftSmoke(x + fy * 14, y - fx * 14, 1.25);
    if (i % 2 === 0) state.particles.driftSparks(x, y, tier - 1);
  }
}

function boostEffects(state, kart) {
  kart.boostTimer = 1.1;
  kart.boostPower = 0.42;
  const fx = Math.cos(kart.angle), fy = Math.sin(kart.angle);
  for (let i = 0; i < 13; i++) {
    const back = 30 + i * 10;
    state.particles.boostFlame(
      kart.x - fx * back - fy * 7, kart.y - fy * back + fx * 7, kart.angle, true,
    );
    state.particles.boostFlame(
      kart.x - fx * back + fy * 7, kart.y - fy * back - fx * 7, kart.angle, true,
    );
  }
}

export function stageShot(state, shot, helpers) {
  const [player, pepper, mint, azure, violet, sunny, rose, slate] = state.karts;
  state.time = 12.34;
  state.itemGainedAt = -10;
  state.announcement = null;
  state.projectiles.length = 0;
  state.traps.length = 0;
  state.particles.clear();

  if (shot === '1') {
    // Cover: lap 2, second place, drifting through the eastern sweeper entry with
    // Pepper just ahead, Mint alongside, the item-box row and shortcut sign ahead.
    state.phase = 'racing';
    state.raceTime = 28.2;
    place(state, pepper, 0.054, -30, { speed: 468 });
    place(state, player, 0.039, 20, { speed: 452 });
    place(state, mint, 0.0355, -50, { speed: 446 });
    place(state, azure, 0.022, 38, { speed: 430 });
    place(state, violet, 0.014, -22, { speed: 424 });
    place(state, sunny, 0.006, 48, { speed: 414 });
    place(state, rose, 0.999, -44, { speed: 405, progressBonus: -720 });
    place(state, slate, 0.991, 10, { speed: 396, progressBonus: -720 });
    player.lapStartTime = state.raceTime - 12.4;
    player.bestLap = 15.8;
    player.item = 'pepper';
    driftEffects(state, player, 2);
    driftEffects(state, mint, 1);
    boostEffects(state, pepper);
    helpers.updateRankings();
    aimCamera(state, player, 150, 1.06);
  } else if (shot === '2') {
    // The grid: eight karts in their slots, gantry lights, countdown at 2.
    helpers.startRace();
    state.phase = 'countdown';
    state.countdown = 1.55;
    state.raceTime = 0;
    helpers.updateRankings();
    aimCamera(state, player, 210, 0.9);
  } else if (shot === '3') {
    // Final lap action: shield up and boosting, a Seeker Sprocket about to connect,
    // Pepper spinning in a cloud of stars, a Slick Peel waiting behind.
    state.phase = 'racing';
    state.raceTime = 41.6;
    place(state, azure, 0.525, -26, { lap: 3, speed: 438 });
    place(state, player, 0.479, 16, { lap: 3, speed: 486 });
    place(state, pepper, 0.501, -34, { lap: 3, speed: 120 });
    place(state, mint, 0.464, -48, { lap: 3, speed: 432 });
    place(state, violet, 0.451, 40, { lap: 3, speed: 421 });
    place(state, sunny, 0.438, -18, { lap: 3, speed: 410 });
    place(state, rose, 0.426, 46, { lap: 3, speed: 402 });
    place(state, slate, 0.414, -40, { lap: 3, speed: 394 });
    player.lapStartTime = state.raceTime - 9.7;
    player.bestLap = 15.1;
    player.shield = true;
    boostEffects(state, player);
    pepper.spinTimer = 0.7;
    pepper.spinAngle = 2.4;
    state.particles.spinStars(pepper.x, pepper.y);
    state.particles.burst(pepper.x, pepper.y, '#ffe45e', 16, 190);
    const midX = (player.x + pepper.x) / 2, midY = (player.y + pepper.y) / 2;
    state.projectiles.push({
      x: midX, y: midY,
      angle: Math.atan2(pepper.y - player.y, pepper.x - player.x),
      speed: 640, owner: player, target: pepper, life: 5, age: 0.4,
    });
    for (let i = 0; i < 12; i++) {
      state.particles.spawn({
        x: midX - Math.cos(state.projectiles[0].angle) * i * 13,
        y: midY - Math.sin(state.projectiles[0].angle) * i * 13,
        vx: 0, vy: 0, life: 0.5, size: 6,
        color: 'rgba(140,210,255,0.75)', kind: 'smoke',
      });
    }
    state.traps.push({
      x: player.x - Math.cos(player.angle) * 150 - Math.sin(player.angle) * -30,
      y: player.y - Math.sin(player.angle) * 150 + Math.cos(player.angle) * -30,
      owner: player, age: 3, life: 20, wobble: 1.2,
    });
    state.announce('FINAL LAP!', 60);
    helpers.updateRankings();
    aimCamera(state, player, 170, 1.04);
  } else if (shot === '4') {
    // Results: the player wins by a kart length, classification and confetti.
    state.phase = 'finished';
    state.raceTime = 46.8;
    const order = [player, pepper, mint, azure, violet, sunny, rose, slate];
    const gaps = [0, 0.8, 2.6, 4.1, 6.3, 8.9, 11.4, 14.2];
    order.forEach((kart, i) => {
      place(state, kart, 0.935 - i * 0.011, i % 2 === 0 ? 30 : -32, { lap: 3, speed: 300 - i * 18 });
      kart.finished = true;
      kart.finishTime = 46.8 + gaps[i];
      kart.bestLap = 15.1 + i * 0.4;
      kart.progress = 3 * SAMPLE_COUNT + 40 - i * 8;
    });
    player.lapTimes = [16.2, 15.4, 15.2];
    state.newBest = true;
    helpers.updateRankings();
    aimCamera(state, player, 60, 0.94);
    for (let i = 0; i < 130; i++) {
      state.particles.confetti(
        state.camera.x + (Math.random() - 0.5) * 1150,
        state.camera.y - 360 + Math.random() * 560,
      );
    }
  }
}
