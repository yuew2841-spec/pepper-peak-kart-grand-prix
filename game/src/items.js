// items.js — the pickup economy. Glowing item boxes on the road grant one of five
// original items, weighted by race position so trailing karts get comeback tools:
//   Turbo Pepper    — instant fiery boost
//   Slick Peel      — drop a spinning trap behind you
//   Seeker Sprocket — homing projectile that hunts the kart ahead
//   Bubble Shield   — absorbs one hit
//   Starfruit Spark — brief invincibility, speed and contact spins
// Also owns projectiles and dropped traps: their update, collision and drawing.

import { applyBoost, hitKart } from './physics.js';
import { drawStar } from './particles.js';

export const ITEM_DEFS = {
  pepper:   { name: 'Turbo Pepper',    color: '#ff5d3b', icon: 'pepper' },
  peel:     { name: 'Slick Peel',      color: '#ffd23f', icon: 'peel' },
  sprocket: { name: 'Seeker Sprocket', color: '#57b6ff', icon: 'sprocket' },
  shield:   { name: 'Bubble Shield',   color: '#9fe4ff', icon: 'shield' },
  star:     { name: 'Starfruit Spark', color: '#ffe45e', icon: 'star' },
};

/**
 * Roll an item for a kart in `position` of `fieldSize`. Leaders mostly get defence
 * and traps; the back of the field draws seekers and stars — comebacks are designed in.
 */
export function rollItem(position, fieldSize) {
  const t = fieldSize <= 1 ? 0 : (position - 1) / (fieldSize - 1); // 0 leader → 1 last
  const weights = [
    ['peel', 34 - t * 18],
    ['shield', 26 - t * 8],
    ['pepper', 22 + t * 16],
    ['sprocket', 12 + t * 26],
    ['star', 1 + t * 13],
  ];
  let total = 0;
  for (const [, w] of weights) total += w;
  let roll = Math.random() * total;
  for (const [id, w] of weights) {
    roll -= w;
    if (roll <= 0) return id;
  }
  return 'pepper';
}

/**
 * Use the kart's held item. `state` provides karts, projectiles, traps, particles,
 * sound and announce(text, kart). Returns a short label for the HUD toast, or null.
 */
export function useItem(kart, state) {
  if (!kart.item || kart.spinTimer > 0 || kart.finished) return null;
  const id = kart.item;
  kart.item = null;
  const back = { x: kart.x - Math.cos(kart.angle) * 40, y: kart.y - Math.sin(kart.angle) * 40 };

  if (id === 'pepper') {
    applyBoost(kart, 1.5, 0.42);
    state.particles.burst(kart.x, kart.y, '#ff8c42', 18, 220);
    state.sound.boost(kart.isPlayer);
  } else if (id === 'peel') {
    state.traps.push({
      x: back.x, y: back.y, owner: kart, age: 0, life: 26, wobble: Math.random() * 6,
    });
    kart.trapImmune = 2.2;
    state.sound.dropTrap(kart.isPlayer);
  } else if (id === 'sprocket') {
    const target = kartAheadOf(kart, state.karts);
    state.projectiles.push({
      x: kart.x + Math.cos(kart.angle) * 38, y: kart.y + Math.sin(kart.angle) * 38,
      angle: kart.angle, speed: 640, owner: kart, target, life: 6.5, age: 0,
    });
    state.sound.launch(kart.isPlayer);
  } else if (id === 'shield') {
    kart.shield = true;
    state.particles.burst(kart.x, kart.y, '#9fe4ff', 16, 170);
    state.sound.shieldUp(kart.isPlayer);
  } else if (id === 'star') {
    kart.starTimer = 4.2;
    applyBoost(kart, 4.2, 0.3);
    state.particles.burst(kart.x, kart.y, '#ffe45e', 26, 260);
    state.sound.starPower(kart.isPlayer);
  }
  if (kart.isPlayer) state.announce(ITEM_DEFS[id].name + '!', 1.1);
  return id;
}

/** The nearest rival ahead in race progress — the Seeker Sprocket's prey. */
export function kartAheadOf(kart, karts) {
  let best = null, bestGap = Infinity;
  for (const other of karts) {
    if (other === kart || other.finished) continue;
    const gap = other.progress - kart.progress;
    if (gap > 0 && gap < bestGap) { bestGap = gap; best = other; }
  }
  return best;
}

/** Advance homing projectiles; they steer toward their target and spin on contact. */
export function updateProjectiles(state, dt) {
  const env = { particles: state.particles, sound: state.sound };
  for (let i = state.projectiles.length - 1; i >= 0; i--) {
    const p = state.projectiles[i];
    p.age += dt; p.life -= dt;
    if (p.life <= 0) { state.projectiles.splice(i, 1); continue; }
    if (!p.target || p.target.finished || p.target.spinTimer > 0) {
      p.target = kartAheadOf(p.owner, state.karts);
    }
    if (p.target) {
      const want = Math.atan2(p.target.y - p.y, p.target.x - p.x);
      let diff = want - p.angle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      p.angle += Math.max(-3.4 * dt, Math.min(3.4 * dt, diff));
    }
    p.x += Math.cos(p.angle) * p.speed * dt;
    p.y += Math.sin(p.angle) * p.speed * dt;
    if (Math.random() < 0.85) {
      state.particles.spawn({
        x: p.x, y: p.y, vx: (Math.random() - 0.5) * 30, vy: (Math.random() - 0.5) * 30,
        life: 0.32, size: 5, color: 'rgba(140,210,255,0.7)', kind: 'smoke',
      });
    }
    for (const kart of state.karts) {
      if (kart === p.owner || kart.finished) continue;
      if (Math.hypot(kart.x - p.x, kart.y - p.y) < 36) {
        const result = hitKart(kart, env);
        state.particles.burst(p.x, p.y, '#57b6ff', 20, 240);
        if (result === 'spin' && p.owner.isPlayer) state.announce('Direct hit on ' + kart.driver + '!', 1.4);
        if (result === 'spin' && kart.isPlayer) state.announce('Hit by ' + p.owner.driver + "'s sprocket!", 1.6);
        state.projectiles.splice(i, 1);
        break;
      }
    }
  }
}

/** Dropped Slick Peels: armed after half a second, spin whoever rolls over them. */
export function updateTraps(state, dt) {
  const env = { particles: state.particles, sound: state.sound };
  for (let i = state.traps.length - 1; i >= 0; i--) {
    const trap = state.traps[i];
    trap.age += dt; trap.life -= dt;
    if (trap.life <= 0) { state.traps.splice(i, 1); continue; }
    if (trap.age < 0.5) continue;
    for (const kart of state.karts) {
      if (kart.finished || kart.spinTimer > 0) continue;
      if (kart === trap.owner && kart.trapImmune > 0) continue;
      if (Math.hypot(kart.x - trap.x, kart.y - trap.y) < 30) {
        const result = hitKart(kart, env);
        if (result === 'spin' && kart.isPlayer) state.announce('Slick Peel! You spun out!', 1.6);
        if (result === 'spin' && trap.owner.isPlayer) state.announce(kart.driver + ' hit your peel!', 1.4);
        state.traps.splice(i, 1);
        break;
      }
    }
  }
}

/** Item boxes: bobbing, spinning, glowing cubes with a "?" that read at a glance. */
export function drawItemBoxes(ctx, track, time) {
  for (const row of track.itemRows) {
    for (const box of row) {
      if (!box.active) continue;
      const bob = Math.sin(time * 3.2 + box.phase) * 4;
      const squash = 0.82 + Math.abs(Math.sin(time * 2.4 + box.phase)) * 0.18;
      ctx.save();
      ctx.translate(box.x, box.y + bob);
      // Glow halo on the asphalt.
      const glow = ctx.createRadialGradient(0, 6 - bob, 2, 0, 6 - bob, 34);
      glow.addColorStop(0, 'rgba(255,210,63,0.5)');
      glow.addColorStop(1, 'rgba(255,210,63,0)');
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(0, 6 - bob, 34, 0, Math.PI * 2); ctx.fill();
      ctx.scale(squash, 1);
      const face = ctx.createLinearGradient(-17, -17, 17, 17);
      face.addColorStop(0, '#ffe98a');
      face.addColorStop(0.5, '#ffb340');
      face.addColorStop(1, '#ff7a1a');
      ctx.fillStyle = face;
      roundRectPath(ctx, -17, -17, 34, 34, 8); ctx.fill();
      ctx.strokeStyle = '#fff3c4'; ctx.lineWidth = 2.5; ctx.stroke();
      ctx.strokeStyle = 'rgba(146,64,0,0.55)'; ctx.lineWidth = 2;
      roundRectPath(ctx, -11, -11, 22, 22, 5); ctx.stroke();
      ctx.fillStyle = '#7a2d00';
      ctx.font = '900 24px Arial, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('?', 0, 1.5);
      ctx.restore();
    }
  }
}

export function drawProjectiles(ctx, projectiles, time) {
  for (const p of projectiles) {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.angle);
    // Gear body with teeth, glowing core, little fins.
    ctx.fillStyle = '#2f7de1';
    for (let i = 0; i < 8; i++) {
      ctx.save();
      ctx.rotate((i / 8) * Math.PI * 2 + time * 9);
      ctx.fillRect(9, -3.5, 7, 7);
      ctx.restore();
    }
    ctx.beginPath(); ctx.arc(0, 0, 13, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#bfe0ff'; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.fillStyle = '#ffe45e';
    ctx.beginPath(); ctx.arc(0, 0, 6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ff5d3b';
    ctx.beginPath();
    ctx.moveTo(-12, 0); ctx.lineTo(-22, -8); ctx.lineTo(-19, 0); ctx.lineTo(-22, 8);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }
}

export function drawTraps(ctx, traps, time) {
  for (const trap of traps) {
    ctx.save();
    ctx.translate(trap.x, trap.y);
    ctx.rotate(Math.sin(time * 2 + trap.wobble) * 0.25);
    ctx.fillStyle = 'rgba(10,18,12,0.3)';
    ctx.beginPath(); ctx.ellipse(2, 4, 17, 10, 0, 0, Math.PI * 2); ctx.fill();
    // Three peel strips fanning out from a hub.
    for (const a of [-0.9, 0, 0.9]) {
      ctx.save();
      ctx.rotate(a);
      ctx.fillStyle = '#ffd23f';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(14, -8, 21, 3);
      ctx.quadraticCurveTo(10, 7, 0, 4);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#c9930a'; ctx.lineWidth = 1.6; ctx.stroke();
      ctx.restore();
    }
    ctx.fillStyle = '#f5c211';
    ctx.beginPath(); ctx.arc(0, 0, 6.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#c9930a'; ctx.stroke();
    ctx.restore();
  }
}

/** The small item glyph used in the HUD slot and above karts holding an item. */
export function drawItemIcon(ctx, id, x, y, size) {
  const def = ITEM_DEFS[id];
  if (!def) return;
  ctx.save();
  ctx.translate(x, y);
  const s = size / 34;
  ctx.scale(s, s);
  if (id === 'pepper') {
    ctx.rotate(0.7);
    ctx.fillStyle = '#e63b3b';
    ctx.beginPath();
    ctx.moveTo(-4, -13);
    ctx.quadraticCurveTo(13, -8, 9, 6);
    ctx.quadraticCurveTo(5, 17, -8, 15);
    ctx.quadraticCurveTo(2, 6, -2, -4);
    ctx.quadraticCurveTo(-5, -10, -4, -13);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#2fbf71';
    ctx.beginPath(); ctx.ellipse(-4, -14, 7, 4, -0.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath(); ctx.ellipse(3, -2, 2.6, 6, 0.4, 0, Math.PI * 2); ctx.fill();
  } else if (id === 'peel') {
    for (const a of [-0.9, 0, 0.9]) {
      ctx.save(); ctx.rotate(a);
      ctx.fillStyle = '#ffd23f';
      ctx.beginPath();
      ctx.moveTo(0, 6);
      ctx.quadraticCurveTo(12, -6, 17, 4);
      ctx.quadraticCurveTo(8, 9, 0, 10);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#c9930a'; ctx.lineWidth = 1.6; ctx.stroke();
      ctx.restore();
    }
    ctx.fillStyle = '#f5c211';
    ctx.beginPath(); ctx.arc(0, 6, 6, 0, Math.PI * 2); ctx.fill();
  } else if (id === 'sprocket') {
    ctx.fillStyle = '#2f7de1';
    for (let i = 0; i < 8; i++) {
      ctx.save(); ctx.rotate((i / 8) * Math.PI * 2);
      ctx.fillRect(9, -3.5, 7, 7); ctx.restore();
    }
    ctx.beginPath(); ctx.arc(0, 0, 13, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#bfe0ff'; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.fillStyle = '#ffe45e';
    ctx.beginPath(); ctx.arc(0, 0, 6, 0, Math.PI * 2); ctx.fill();
  } else if (id === 'shield') {
    const g = ctx.createRadialGradient(-5, -6, 2, 0, 0, 16);
    g.addColorStop(0, 'rgba(220,248,255,0.95)');
    g.addColorStop(0.7, 'rgba(110,205,255,0.55)');
    g.addColorStop(1, 'rgba(70,170,255,0.8)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(0, 0, 15, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#d9f4ff'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath(); ctx.ellipse(-5.5, -7, 4.5, 2.8, -0.7, 0, Math.PI * 2); ctx.fill();
  } else if (id === 'star') {
    ctx.fillStyle = '#ffe45e';
    drawStar(ctx, 0, 0, 16, 0);
    ctx.strokeStyle = '#d99a06'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#7a4d00';
    ctx.beginPath(); ctx.arc(-4.5, -2, 2, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(4.5, -2, 2, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#7a4d00'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, 2.5, 5, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
  }
  ctx.restore();
}

function roundRectPath(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
