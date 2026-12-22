// render.js — draws the world: mown grass, ponds and trees, the asphalt ribbon with
// red-white kerbs, the dirt shortcut, start gantry and grandstand, boost pads, item
// boxes, traps, projectiles, karts (y-sorted) and particles. All canvas shapes,
// no images. The camera transform is applied by main.js before calling drawWorld.

import { ROAD_HALF_WIDTH, SAMPLE_COUNT, pointAt } from './track.js';
import { drawKart } from './karts.js';
import { drawItemBoxes, drawProjectiles, drawTraps } from './items.js';

function trackPath(track) {
  if (track._path) return track._path;
  const path = new Path2D();
  track.samples.forEach((s, i) => {
    if (i === 0) path.moveTo(s.x, s.y);
    else path.lineTo(s.x, s.y);
  });
  path.closePath();
  track._path = path;
  return path;
}

function strokePath(ctx, track, width, style, dash = null) {
  ctx.save();
  ctx.lineWidth = width;
  ctx.strokeStyle = style;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  if (dash) ctx.setLineDash(dash);
  ctx.stroke(trackPath(track));
  ctx.restore();
}

/** Mown-grass stripes plus a soft radial light so the infield never looks flat. */
export function drawGrass(ctx, view) {
  ctx.fillStyle = '#58a83c';
  ctx.fillRect(view.x, view.y, view.w, view.h);
  const stripe = 170;
  const startX = Math.floor(view.x / stripe) * stripe;
  ctx.fillStyle = '#4f9c35';
  for (let x = startX; x < view.x + view.w; x += stripe * 2) {
    ctx.fillRect(x, view.y, stripe, view.h);
  }
  // Deterministic grass tufts on a jittered grid.
  ctx.fillStyle = 'rgba(38,110,28,0.5)';
  const cell = 64;
  const gx0 = Math.floor(view.x / cell), gy0 = Math.floor(view.y / cell);
  for (let gx = gx0; gx < gx0 + view.w / cell + 1; gx++) {
    for (let gy = gy0; gy < gy0 + view.h / cell + 1; gy++) {
      const h = Math.sin(gx * 127.1 + gy * 311.7) * 43758.5453;
      const jx = (h - Math.floor(h)) * cell;
      const jy = ((h * 7.13) % 1) * cell;
      const x = gx * cell + jx, y = gy * cell + jy;
      ctx.fillRect(x, y, 3, 8);
      ctx.fillRect(x + 5, y + 2, 3, 6);
    }
  }
}

function drawPond(ctx, d) {
  ctx.save();
  ctx.translate(d.x, d.y);
  const g = ctx.createRadialGradient(-d.r * 0.3, -d.r * 0.3, 10, 0, 0, d.r);
  g.addColorStop(0, '#7fd4f2');
  g.addColorStop(0.7, '#3d9fd6');
  g.addColorStop(1, '#2b7fb8');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.ellipse(0, 0, d.r, d.r * 0.68, 0.4, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(240,220,170,0.9)'; ctx.lineWidth = 7; ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.beginPath(); ctx.ellipse(-d.r * 0.35, -d.r * 0.28, d.r * 0.34, d.r * 0.13, 0.4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#3e9e4f';
  for (const [lx, ly, lr] of [[0.3, 0.15, 15], [-0.1, 0.32, 11], [0.52, -0.2, 9]]) {
    ctx.beginPath(); ctx.arc(d.r * lx, d.r * ly, lr, 0.4, Math.PI * 1.85); ctx.lineTo(d.r * lx, d.r * ly); ctx.fill();
  }
  ctx.restore();
}

function drawTree(ctx, d) {
  ctx.save();
  ctx.translate(d.x, d.y);
  ctx.fillStyle = 'rgba(20,50,18,0.35)';
  ctx.beginPath(); ctx.ellipse(d.r * 0.35, d.r * 0.45, d.r * 1.02, d.r * 0.72, 0, 0, Math.PI * 2); ctx.fill();
  const greens = ['#2e7d32', '#388e3c', '#43a047', '#2f8f4e'];
  const base = greens[Math.floor(d.tone * greens.length) % greens.length];
  ctx.fillStyle = '#6d4c2f';
  ctx.fillRect(-3.5, 0, 7, d.r * 0.55);
  const blobs = [[0, -d.r * 0.25, d.r], [-d.r * 0.55, d.r * 0.08, d.r * 0.66], [d.r * 0.55, d.r * 0.08, d.r * 0.7], [0, d.r * 0.3, d.r * 0.72]];
  for (const [bx, by, br] of blobs) {
    ctx.fillStyle = base;
    ctx.beginPath(); ctx.arc(bx, by, br, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = 'rgba(255,255,220,0.16)';
  ctx.beginPath(); ctx.arc(-d.r * 0.3, -d.r * 0.55, d.r * 0.52, 0, Math.PI * 2); ctx.fill();
  // A few fruit dots on some trees — this is Pepper Peak, after all.
  if (d.tone > 0.55) {
    ctx.fillStyle = '#e63b3b';
    for (let i = 0; i < 6; i++) {
      const a = d.tone * 20 + i * 1.13;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * d.r * 0.62, -d.r * 0.1 + Math.sin(a) * d.r * 0.5, 3.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawDecorItem(ctx, d) {
  if (d.kind === 'pond') return drawPond(ctx, d);
  if (d.kind === 'tree') return drawTree(ctx, d);
  ctx.save();
  ctx.translate(d.x, d.y);
  if (d.kind === 'flowers') {
    const colors = ['#ff7ad9', '#ffe45e', '#ffffff', '#ff8c42'];
    for (let i = 0; i < 14; i++) {
      const a = i * 2.4 + d.tone * 9;
      const rr = d.r * (0.25 + ((i * 37) % 10) / 13);
      ctx.fillStyle = colors[i % colors.length];
      ctx.beginPath();
      ctx.arc(Math.cos(a) * rr, Math.sin(a) * rr * 0.7, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (d.kind === 'rock') {
    ctx.fillStyle = 'rgba(20,40,20,0.3)';
    ctx.beginPath(); ctx.ellipse(4, 5, d.r, d.r * 0.7, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#8d97a3';
    ctx.beginPath();
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + d.tone * 3;
      const rr = d.r * (0.75 + ((i * 29) % 10) / 28);
      const px = Math.cos(a) * rr, py = Math.sin(a) * rr * 0.78;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    ctx.beginPath(); ctx.ellipse(-d.r * 0.25, -d.r * 0.3, d.r * 0.4, d.r * 0.22, -0.5, 0, Math.PI * 2); ctx.fill();
  } else if (d.kind === 'bush') {
    ctx.fillStyle = '#2f7a38';
    for (const [bx, by, br] of [[0, 0, d.r], [-d.r * 0.6, d.r * 0.25, d.r * 0.65], [d.r * 0.6, d.r * 0.25, d.r * 0.68]]) {
      ctx.beginPath(); ctx.arc(bx, by, br, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,255,220,0.14)';
    ctx.beginPath(); ctx.arc(-d.r * 0.3, -d.r * 0.4, d.r * 0.5, 0, Math.PI * 2); ctx.fill();
  } else if (d.kind === 'tires') {
    ctx.fillStyle = 'rgba(15,30,15,0.35)';
    ctx.beginPath(); ctx.ellipse(3, 5, d.r + 3, (d.r + 3) * 0.75, 0, 0, Math.PI * 2); ctx.fill();
    const ring = ['#20242b', '#e63b3b', '#f2f2f2', '#20242b'];
    ring.forEach((color, i) => {
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.arc(0, -i * 3.2, d.r - i * 1.6, 0, Math.PI * 2); ctx.fill();
    });
    ctx.fillStyle = '#3a3f47';
    ctx.beginPath(); ctx.arc(0, -9.6, d.r * 0.42, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

/** The dirt shortcut lane with cones and a hand-painted sign. */
function drawShortcut(ctx, track) {
  const sc = track.shortcut;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#8a6238';
  ctx.lineWidth = 104;
  ctx.beginPath(); ctx.moveTo(sc.from[0], sc.from[1]); ctx.lineTo(sc.to[0], sc.to[1]); ctx.stroke();
  ctx.strokeStyle = '#b0824f';
  ctx.lineWidth = 92;
  ctx.beginPath(); ctx.moveTo(sc.from[0], sc.from[1]); ctx.lineTo(sc.to[0], sc.to[1]); ctx.stroke();
  ctx.strokeStyle = 'rgba(120,84,44,0.65)';
  ctx.lineWidth = 10;
  ctx.setLineDash([26, 34]);
  ctx.beginPath(); ctx.moveTo(sc.from[0], sc.from[1]); ctx.lineTo(sc.to[0], sc.to[1]); ctx.stroke();
  ctx.setLineDash([]);
  // Wheel ruts.
  const angle = Math.atan2(sc.to[1] - sc.from[1], sc.to[0] - sc.from[0]);
  const nx = -Math.sin(angle), ny = Math.cos(angle);
  ctx.strokeStyle = 'rgba(90,60,30,0.4)';
  ctx.lineWidth = 13;
  for (const side of [-24, 24]) {
    ctx.beginPath();
    ctx.moveTo(sc.from[0] + nx * side, sc.from[1] + ny * side);
    ctx.lineTo(sc.to[0] + nx * side, sc.to[1] + ny * side);
    ctx.stroke();
  }
  // Cones marking the entry mouth.
  for (const t of [0.02, 0.1, 0.18]) {
    for (const side of [-58, 58]) {
      const x = sc.from[0] + (sc.to[0] - sc.from[0]) * t + nx * side;
      const y = sc.from[1] + (sc.to[1] - sc.from[1]) * t + ny * side;
      ctx.fillStyle = '#ff7a1a';
      ctx.beginPath(); ctx.arc(x, y, 9, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(x, y, 4.5, 0, Math.PI * 2); ctx.fill();
    }
  }
  // Sign board beside the entry.
  const sx = sc.from[0] + nx * -108 - Math.cos(angle) * 30;
  const sy = sc.from[1] + ny * -108 - Math.sin(angle) * 30;
  ctx.translate(sx, sy);
  ctx.rotate(angle + Math.PI / 2);
  ctx.fillStyle = '#5d4020';
  ctx.fillRect(-4, 8, 8, 26);
  ctx.fillStyle = '#fff7e0';
  ctx.strokeStyle = '#8a6238'; ctx.lineWidth = 3;
  roundRect(ctx, -72, -24, 144, 36, 7); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#b33a1e';
  ctx.font = '900 21px Arial, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('SHORTCUT →', 0, -5);
  ctx.restore();
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Kerbs, asphalt, racing line, centre dashes, speckles, edge lines. */
function drawRoad(ctx, track) {
  const w = ROAD_HALF_WIDTH * 2;
  strokePath(ctx, track, w + 30, 'rgba(24,60,20,0.45)');       // soft verge shadow
  strokePath(ctx, track, w + 22, '#f4f4f4');                   // kerb white
  strokePath(ctx, track, w + 22, '#d63a2e', [52, 52]);         // kerb red bands
  strokePath(ctx, track, w + 6, '#ffffff');                    // edge line
  const asphalt = ctx.createLinearGradient(0, track.bounds.minY, 0, track.bounds.maxY);
  asphalt.addColorStop(0, '#454b58');
  asphalt.addColorStop(0.5, '#3b404c');
  asphalt.addColorStop(1, '#424854');
  strokePath(ctx, track, w, asphalt);
  strokePath(ctx, track, w * 0.52, 'rgba(20,22,28,0.20)');     // rubbered racing line
  strokePath(ctx, track, 5, 'rgba(255,225,120,0.75)', [30, 38]); // centre dashes
  ctx.save();
  for (const sp of track.speckles) {
    ctx.fillStyle = sp.light ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.16)';
    ctx.beginPath(); ctx.arc(sp.x, sp.y, sp.r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

/** Chequered finish line, grid slots, gantry with start lights, grandstand. */
function drawStartArea(ctx, track, state) {
  const s0 = track.samples[0];
  const angle = Math.atan2(s0.ty, s0.tx);
  ctx.save();
  ctx.translate(s0.x, s0.y);
  ctx.rotate(angle);
  const cellW = (ROAD_HALF_WIDTH * 2) / 8;
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 8; col++) {
      ctx.fillStyle = (row + col) % 2 === 0 ? '#15181e' : '#ffffff';
      ctx.fillRect(-13 + row * 13, -ROAD_HALF_WIDTH + col * cellW, 13, cellW);
    }
  }
  ctx.restore();

  // Grid slots.
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.8)';
  ctx.lineWidth = 3;
  for (let i = 0; i < 8; i++) {
    const row = Math.floor(i / 2);
    const lateral = i % 2 === 0 ? 34 : -34;
    const back = 46 + row * 62;
    const index = SAMPLE_COUNT - Math.round(back / track.spacing);
    const p = pointAt(track, index, lateral);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.angle);
    ctx.strokeRect(-34, -24, 68, 48);
    ctx.restore();
  }
  ctx.restore();

  // Gantry across the line with three start lights.
  ctx.save();
  ctx.translate(s0.x, s0.y);
  ctx.rotate(angle);
  ctx.fillStyle = '#232833';
  ctx.fillRect(-9, -ROAD_HALF_WIDTH - 34, 18, 26);
  ctx.fillRect(-9, ROAD_HALF_WIDTH + 8, 18, 26);
  ctx.fillStyle = '#2c3342';
  ctx.fillRect(-11, -ROAD_HALF_WIDTH - 12, 22, ROAD_HALF_WIDTH * 2 + 24);
  for (let i = 0; i < 14; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#ffffff' : '#15181e';
    ctx.fillRect(-11, -ROAD_HALF_WIDTH - 12 + i * ((ROAD_HALF_WIDTH * 2 + 24) / 14), 7, (ROAD_HALF_WIDTH * 2 + 24) / 14);
  }
  const lit = state.phase === 'countdown'
    ? Math.max(0, 3 - Math.ceil(state.countdown))
    : state.phase === 'racing' || state.phase === 'finished' ? 3 : 0;
  for (let i = 0; i < 3; i++) {
    const y = -34 + i * 34;
    ctx.fillStyle = '#15181e';
    ctx.beginPath(); ctx.arc(2, y, 13, 0, Math.PI * 2); ctx.fill();
    const on = state.phase === 'racing' || state.phase === 'finished' ? true : i < lit;
    ctx.fillStyle = on
      ? (state.phase === 'countdown' ? '#ff4040' : '#3ddc5a')
      : '#4a505c';
    ctx.beginPath(); ctx.arc(2, y, 9.5, 0, Math.PI * 2); ctx.fill();
    if (on) {
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.beginPath(); ctx.arc(-1, y - 3, 3.2, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.restore();

  drawGrandstand(ctx, state.time);
}

function drawGrandstand(ctx, time) {
  // South of the start straight: roof, crowd dots, banner, flags.
  const x = 900, y = 1952, w = 560, h = 132;
  ctx.save();
  ctx.fillStyle = 'rgba(20,50,18,0.35)';
  roundRect(ctx, x + 10, y + 14, w, h, 14); ctx.fill();
  ctx.fillStyle = '#e8e2d4';
  roundRect(ctx, x, y, w, h, 14); ctx.fill();
  ctx.fillStyle = '#c8433a';
  roundRect(ctx, x - 8, y - 16, w + 16, 34, 12); ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 21px Arial, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('PEPPER PEAK GRAND PRIX', x + w / 2, y + 1);
  const crowd = ['#e63b3b', '#2f7de1', '#f5c211', '#2fbf71', '#ef5da8', '#ffffff', '#8b4de8'];
  for (let row = 0; row < 4; row++) {
    for (let i = 0; i < 44; i++) {
      const cx = x + 18 + i * ((w - 36) / 43);
      const cy = y + 38 + row * 19 + Math.sin(time * 3 + i * 1.7 + row) * 1.6;
      ctx.fillStyle = crowd[(i * 3 + row * 5) % crowd.length];
      ctx.beginPath(); ctx.arc(cx, cy, 5.4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#f2c79b';
      ctx.beginPath(); ctx.arc(cx, cy - 5.5, 3.4, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.restore();
}

/** Orange chevron boost pads. */
function drawBoostPads(ctx, track, time) {
  for (const pad of track.boostPads) {
    ctx.save();
    ctx.translate(pad.x, pad.y);
    ctx.rotate(pad.angle);
    const pulse = 0.75 + Math.sin(time * 6 + pad.index) * 0.25;
    ctx.fillStyle = 'rgba(20,22,28,0.55)';
    roundRect(ctx, -34, -27, 68, 54, 10); ctx.fill();
    ctx.strokeStyle = `rgba(255,170,40,${pulse})`;
    ctx.lineWidth = 3;
    roundRect(ctx, -34, -27, 68, 54, 10); ctx.stroke();
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = `rgba(255,${150 + i * 30},40,${0.55 + i * 0.2})`;
      const cx = -20 + i * 18;
      ctx.beginPath();
      ctx.moveTo(cx - 7, -17);
      ctx.lineTo(cx + 9, 0);
      ctx.lineTo(cx - 7, 17);
      ctx.lineTo(cx - 1, 0);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }
}

/** Corner direction boards on the outside of the sharpest bends. */
function drawCornerBoards(ctx, track) {
  const spots = [0.128, 0.233, 0.363, 0.553, 0.773];
  for (const frac of spots) {
    const index = Math.floor(frac * SAMPLE_COUNT);
    const s = track.samples[index];
    const ahead = track.samples[(index + 30) % SAMPLE_COUNT];
    const turn = Math.sign(s.tx * ahead.ty - s.ty * ahead.tx) || 1;
    const side = -turn;
    const x = s.x + s.nx * side * (ROAD_HALF_WIDTH + 44);
    const y = s.y + s.ny * side * (ROAD_HALF_WIDTH + 44);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.atan2(s.ty, s.tx));
    ctx.fillStyle = 'rgba(15,30,15,0.35)';
    roundRect(ctx, -30, -15, 66, 36, 6); ctx.fill();
    ctx.fillStyle = '#ffffff';
    roundRect(ctx, -34, -19, 66, 36, 6); ctx.fill();
    ctx.strokeStyle = '#d63a2e'; ctx.lineWidth = 3;
    roundRect(ctx, -34, -19, 66, 36, 6); ctx.stroke();
    ctx.fillStyle = '#d63a2e';
    for (let i = 0; i < 2; i++) {
      const cx = -16 + i * 26;
      ctx.beginPath();
      if (turn > 0) {
        ctx.moveTo(cx - 8, -11); ctx.lineTo(cx + 9, 0); ctx.lineTo(cx - 8, 11); ctx.lineTo(cx - 2, 0);
      } else {
        ctx.moveTo(cx + 8, -11); ctx.lineTo(cx - 9, 0); ctx.lineTo(cx + 8, 11); ctx.lineTo(cx + 2, 0);
      }
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }
}

/** Full world draw. `view` is the visible world rectangle for grass culling. */
export function drawWorld(ctx, state, view) {
  const { track } = state;
  drawGrass(ctx, view);
  // Ponds first (they sit under everything), then shortcut and road.
  for (const d of track.decor) if (d.kind === 'pond') drawDecorItem(ctx, d);
  drawShortcut(ctx, track);
  drawRoad(ctx, track);
  drawBoostPads(ctx, track, state.time);
  drawCornerBoards(ctx, track);
  drawStartArea(ctx, track, state);
  drawItemBoxes(ctx, track, state.time);
  drawTraps(ctx, state.traps, state.time);

  // Ground decor behind karts, trees sorted with karts by y for a hint of depth.
  const actors = [];
  for (const d of track.decor) {
    if (d.kind === 'pond') continue;
    if (d.x < view.x - 90 || d.x > view.x + view.w + 90 || d.y < view.y - 90 || d.y > view.y + view.h + 90) continue;
    actors.push({ y: d.y + (d.kind === 'tree' ? d.r * 0.5 : 0), draw: () => drawDecorItem(ctx, d) });
  }
  for (const kart of state.karts) {
    actors.push({
      y: kart.y,
      draw: () => {
        if (kart.isPlayer) drawPlayerMarker(ctx, kart, state.time);
        drawKart(ctx, kart, state.time, state.phase !== 'title');
      },
    });
  }
  actors.sort((a, b) => a.y - b.y);
  for (const actor of actors) actor.draw();

  drawProjectiles(ctx, state.projectiles, state.time);
  state.particles.draw(ctx);
}

/** Bouncing arrow and ring so the player never loses their kart in the pack. */
function drawPlayerMarker(ctx, kart, time) {
  ctx.save();
  ctx.strokeStyle = 'rgba(255,210,63,0.9)';
  ctx.lineWidth = 3.5;
  ctx.setLineDash([10, 7]);
  ctx.lineDashOffset = -time * 40;
  ctx.beginPath(); ctx.arc(kart.x, kart.y, 40, 0, Math.PI * 2); ctx.stroke();
  ctx.setLineDash([]);
  const bounce = Math.sin(time * 5) * 4;
  ctx.fillStyle = '#ffd23f';
  ctx.strokeStyle = '#7a4d00';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(kart.x, kart.y - 62 + bounce);
  ctx.lineTo(kart.x - 11, kart.y - 80 + bounce);
  ctx.lineTo(kart.x + 11, kart.y - 80 + bounce);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
}
