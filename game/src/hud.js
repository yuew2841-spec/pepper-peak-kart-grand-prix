// hud.js — everything drawn over the world: lap counter, live position, standings
// tower, race and lap timers, minimap with every kart as a coloured dot, item slot,
// speedometer, drift-charge bar, announcements, countdown, title, pause and the
// results panel. Buttons are defined once here so drawing and mouse hit-tests agree.

import { TOTAL_LAPS, TRACK_NAME } from './track.js';
import { ITEM_DEFS, drawItemIcon } from './items.js';
import { drawStar } from './particles.js';

export const VIEW_W = 1280;
export const VIEW_H = 720;

export function formatTime(seconds) {
  if (seconds == null || !isFinite(seconds)) return '--:--.-';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}

function panel(ctx, x, y, w, h, r = 16, alpha = 0.72) {
  ctx.save();
  ctx.fillStyle = `rgba(13,18,28,${alpha})`;
  roundRect(ctx, x, y, w, h, r); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 1.5;
  roundRect(ctx, x, y, w, h, r); ctx.stroke();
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

function text(ctx, str, x, y, { size = 20, color = '#ffffff', align = 'left', weight = 800, alpha = 1 } = {}) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = `${weight} ${size}px Arial, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.fillText(str, x + 2, y + 2);
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
  ctx.restore();
}

/** Clickable buttons for the current phase; main.js hit-tests mouse clicks here. */
export function getButtons(state) {
  if (state.phase === 'title') {
    return [{ id: 'start', x: 96, y: 516, w: 300, h: 64, label: '▶  START RACE' }];
  }
  if (state.phase === 'paused') {
    return [
      { id: 'resume', x: VIEW_W / 2 - 150, y: 318, w: 300, h: 56, label: 'RESUME' },
      { id: 'restart', x: VIEW_W / 2 - 150, y: 388, w: 300, h: 56, label: 'RESTART RACE' },
      { id: 'title', x: VIEW_W / 2 - 150, y: 458, w: 300, h: 56, label: 'QUIT TO TITLE' },
    ];
  }
  if (state.phase === 'finished') {
    return [
      { id: 'restart', x: VIEW_W / 2 - 316, y: 600, w: 300, h: 58, label: '↻  RACE AGAIN' },
      { id: 'title', x: VIEW_W / 2 + 16, y: 600, w: 300, h: 58, label: 'TITLE SCREEN' },
    ];
  }
  return [];
}

export function drawButtons(ctx, state) {
  for (const b of getButtons(state)) {
    const hover = state.input.mouse.x >= b.x && state.input.mouse.x <= b.x + b.w &&
      state.input.mouse.y >= b.y && state.input.mouse.y <= b.y + b.h;
    ctx.save();
    const g = ctx.createLinearGradient(b.x, b.y, b.x, b.y + b.h);
    if (hover) { g.addColorStop(0, '#ffb340'); g.addColorStop(1, '#ff7a1a'); }
    else { g.addColorStop(0, '#e63b3b'); g.addColorStop(1, '#b81f1f'); }
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    roundRect(ctx, b.x, b.y + 5, b.w, b.h, 16); ctx.fill();
    ctx.fillStyle = g;
    roundRect(ctx, b.x, b.y, b.w, b.h, 16); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.lineWidth = 2.5;
    roundRect(ctx, b.x, b.y, b.w, b.h, 16); ctx.stroke();
    ctx.restore();
    text(ctx, b.label, b.x + b.w / 2, b.y + b.h / 2 + 1, { size: 25, align: 'center', weight: 900 });
  }
}

/** The full in-race HUD. */
export function drawHud(ctx, state) {
  const player = state.karts[0];

  // Lap counter, top-left — big enough to read in a thumbnail.
  panel(ctx, 18, 16, 218, 84, 18);
  text(ctx, 'LAP', 40, 44, { size: 21, color: '#ffd23f', weight: 900 });
  text(ctx, `${Math.min(player.lap, TOTAL_LAPS)}/${TOTAL_LAPS}`, 40, 76, { size: 40, weight: 900 });
  if (player.lap === TOTAL_LAPS && !player.finished) {
    text(ctx, 'FINAL', 158, 76, { size: 19, color: '#ff8c42', weight: 900 });
  }

  // Timers under the lap counter.
  panel(ctx, 18, 110, 218, 100, 14, 0.6);
  text(ctx, 'TIME  ' + formatTime(state.raceTime), 36, 132, { size: 19 });
  text(ctx, 'LAP    ' + formatTime(player.finished ? player.lapTimes[player.lapTimes.length - 1] : state.raceTime - player.lapStartTime), 36, 158, { size: 17, color: '#cfe3f5' });
  text(ctx, 'BEST  ' + formatTime(player.bestLap), 36, 184, { size: 17, color: '#ffe45e' });

  // Position, top-right, plus the live standings tower.
  panel(ctx, VIEW_W - 236, 16, 218, 84, 18);
  text(ctx, 'POS', VIEW_W - 214, 44, { size: 21, color: '#ffd23f', weight: 900 });
  text(ctx, `${player.position}`, VIEW_W - 150, 72, { size: 46, weight: 900 });
  text(ctx, `/ ${state.karts.length}`, VIEW_W - 104, 78, { size: 26, color: '#cfe3f5', weight: 900 });
  text(ctx, ordinal(player.position), VIEW_W - 52, 44, { size: 19, color: '#7fe08a', weight: 900, align: 'center' });

  panel(ctx, VIEW_W - 236, 110, 218, 8 * 27 + 14, 14, 0.6);
  const sorted = [...state.karts].sort((a, b) => a.position - b.position);
  sorted.forEach((kart, i) => {
    const y = 110 + 20 + i * 27;
    if (kart.isPlayer) {
      ctx.fillStyle = 'rgba(255,210,63,0.22)';
      roundRect(ctx, VIEW_W - 230, y - 12, 206, 24, 8); ctx.fill();
    }
    text(ctx, `${kart.position}`, VIEW_W - 216, y, { size: 16, color: '#ffd23f', weight: 900 });
    ctx.fillStyle = kart.color;
    ctx.beginPath(); ctx.arc(VIEW_W - 192, y, 7, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 1.5; ctx.stroke();
    text(ctx, kart.name, VIEW_W - 176, y, { size: 16, weight: kart.isPlayer ? 900 : 700 });
    const gap = kart.finished
      ? formatTime(kart.finishTime)
      : i === 0 ? 'LEADER' : '+' + Math.max(0, (sorted[0].progress - kart.progress) * 0.026).toFixed(1) + 's';
    text(ctx, gap, VIEW_W - 34, y, { size: 14, color: '#cfe3f5', align: 'right', weight: 700 });
  });

  drawMinimap(ctx, state);
  drawItemSlot(ctx, state);
  drawSpeedometer(ctx, state);
  drawDriftBar(ctx, state);

  // Centre announcements (final lap, item hits, lap times).
  if (state.announcement && state.time < state.announcement.until) {
    const remain = state.announcement.until - state.time;
    const alpha = Math.min(1, remain / 0.35);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = '900 40px Arial, sans-serif';
    const w = ctx.measureText(state.announcement.text).width + 56;
    panel(ctx, VIEW_W / 2 - w / 2, 96, w, 62, 18, 0.78);
    text(ctx, state.announcement.text, VIEW_W / 2, 128, { size: 36, align: 'center', weight: 900, color: '#ffe45e' });
    ctx.restore();
  }

  if (player.wrongWay && state.phase === 'racing' && Math.floor(state.time * 3) % 2 === 0) {
    text(ctx, '⚠ WRONG WAY!', VIEW_W / 2, 210, { size: 44, align: 'center', weight: 900, color: '#ff5d5d' });
  }

  // Quiet control reminder along the bottom edge.
  text(ctx, 'WASD drive · SHIFT drift · E / click item · P pause · R restart · M mute',
    VIEW_W / 2, VIEW_H - 16, { size: 15, align: 'center', color: '#ffffff', alpha: 0.55, weight: 700 });
}

function ordinal(n) {
  return ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'][n - 1] || n + 'th';
}

/** Track outline with a coloured dot per kart; the player gets a white ring. */
export function drawMinimap(ctx, state) {
  const x = 18, y = VIEW_H - 196, w = 248, h = 168;
  panel(ctx, x, y, w, h, 16, 0.66);
  text(ctx, TRACK_NAME.toUpperCase(), x + 14, y + 18, { size: 13, color: '#ffd23f', weight: 900 });
  const b = state.track.bounds;
  const scale = Math.min((w - 28) / (b.maxX - b.minX), (h - 46) / (b.maxY - b.minY));
  const ox = x + w / 2 - ((b.minX + b.maxX) / 2) * scale;
  const oy = y + h / 2 + 12 - ((b.minY + b.maxY) / 2) * scale;
  const px = (wx) => ox + wx * scale;
  const py = (wy) => oy + wy * scale;

  ctx.save();
  ctx.lineJoin = 'round';
  ctx.beginPath();
  state.track.samples.forEach((s, i) => {
    if (i === 0) ctx.moveTo(px(s.x), py(s.y));
    else ctx.lineTo(px(s.x), py(s.y));
  });
  ctx.closePath();
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 9;
  ctx.stroke();
  ctx.strokeStyle = '#454b58';
  ctx.lineWidth = 6;
  ctx.stroke();
  // Shortcut hint in dirt brown.
  const sc = state.track.shortcut;
  ctx.strokeStyle = '#b0824f';
  ctx.lineWidth = 3.5;
  ctx.setLineDash([4, 3]);
  ctx.beginPath();
  ctx.moveTo(px(sc.from[0]), py(sc.from[1]));
  ctx.lineTo(px(sc.to[0]), py(sc.to[1]));
  ctx.stroke();
  ctx.setLineDash([]);
  // Finish tick.
  const s0 = state.track.samples[0];
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(px(s0.x) - 2, py(s0.y) - 7, 4, 14);
  for (const kart of state.karts) {
    if (kart.isPlayer) continue;
    ctx.fillStyle = kart.color;
    ctx.beginPath(); ctx.arc(px(kart.x), py(kart.y), 5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = 1.2; ctx.stroke();
  }
  const player = state.karts[0];
  ctx.fillStyle = player.color;
  ctx.beginPath(); ctx.arc(px(player.x), py(player.y), 6.5, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.5; ctx.stroke();
  ctx.restore();
}

/** Held-item slot with the item's name; pulses when a fresh item lands. */
function drawItemSlot(ctx, state) {
  const player = state.karts[0];
  const x = VIEW_W - 352, y = VIEW_H - 150, size = 92;
  const fresh = state.time - state.itemGainedAt < 0.45;
  const grow = fresh ? 1 + Math.sin((state.time - state.itemGainedAt) / 0.45 * Math.PI) * 0.14 : 1;
  ctx.save();
  ctx.translate(x + size / 2, y + size / 2);
  ctx.scale(grow, grow);
  ctx.translate(-size / 2, -size / 2);
  panel(ctx, 0, 0, size, size, 18, 0.78);
  if (player.item) {
    drawItemIcon(ctx, player.item, size / 2, size / 2 - 6, 58);
    text(ctx, ITEM_DEFS[player.item].name.split(' ')[0].toUpperCase(), size / 2, size - 15,
      { size: 14, align: 'center', weight: 900, color: '#ffe45e' });
  } else if (player.shield) {
    drawItemIcon(ctx, 'shield', size / 2, size / 2 - 6, 58);
    text(ctx, 'SHIELD ON', size / 2, size - 15, { size: 13, align: 'center', weight: 900, color: '#9fe4ff' });
  } else if (player.starTimer > 0) {
    drawItemIcon(ctx, 'star', size / 2, size / 2 - 6, 58);
    text(ctx, 'STAR POWER', size / 2, size - 15, { size: 13, align: 'center', weight: 900, color: '#ffe45e' });
  } else {
    text(ctx, '?', size / 2, size / 2 - 8, { size: 44, align: 'center', weight: 900, color: 'rgba(255,255,255,0.35)' });
    text(ctx, 'ITEM', size / 2, size - 15, { size: 14, align: 'center', weight: 900, color: 'rgba(255,255,255,0.45)' });
  }
  ctx.restore();
  text(ctx, 'E / CLICK', x + size / 2, y + size + 16, { size: 13, align: 'center', color: '#ffffff', alpha: 0.6, weight: 800 });
}

/** Arc speedometer with km/h readout; the arc turns orange under boost. */
function drawSpeedometer(ctx, state) {
  const player = state.karts[0];
  const cx = VIEW_W - 128, cy = VIEW_H - 104, r = 78;
  panel(ctx, cx - r - 14, cy - r - 14, (r + 14) * 2, (r + 14) * 2, 22, 0.66);
  const kmh = Math.round(Math.abs(player.speed) * 0.34);
  const ratio = Math.min(1, Math.abs(player.speed) / 620);
  const startA = Math.PI * 0.78, endA = Math.PI * 2.22;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 13;
  ctx.beginPath(); ctx.arc(cx, cy, r - 12, startA, endA); ctx.stroke();
  const boosting = player.boostTimer > 0 || player.starTimer > 0;
  ctx.strokeStyle = boosting ? '#ff8c42' : '#3ddc5a';
  ctx.beginPath(); ctx.arc(cx, cy, r - 12, startA, startA + (endA - startA) * ratio); ctx.stroke();
  // Tick marks.
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 2.5;
  for (let i = 0; i <= 6; i++) {
    const a = startA + (endA - startA) * (i / 6);
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (r - 26), cy + Math.sin(a) * (r - 26));
    ctx.lineTo(cx + Math.cos(a) * (r - 20), cy + Math.sin(a) * (r - 20));
    ctx.stroke();
  }
  ctx.restore();
  text(ctx, `${kmh}`, cx, cy - 8, { size: 46, align: 'center', weight: 900, color: boosting ? '#ffb340' : '#ffffff' });
  text(ctx, 'km/h', cx, cy + 26, { size: 16, align: 'center', color: '#cfe3f5', weight: 800 });
  if (player.surface === 'grass') text(ctx, 'OFF-ROAD!', cx, cy + 52, { size: 15, align: 'center', color: '#7fe08a', weight: 900 });
  else if (player.surface === 'dirt') text(ctx, 'SHORTCUT', cx, cy + 52, { size: 15, align: 'center', color: '#e0aa6e', weight: 900 });
}

/** Drift charge bar: fills blue, then orange at tier 2; release to boost. */
function drawDriftBar(ctx, state) {
  const player = state.karts[0];
  if (!player.drifting && player.boostTimer <= 0) return;
  const w = 300, x = VIEW_W / 2 - w / 2, y = VIEW_H - 64;
  panel(ctx, x - 12, y - 26, w + 24, 52, 14, 0.66);
  const label = player.drifting
    ? (player.driftTier >= 2 ? 'MAX DRIFT — RELEASE!' : player.driftTier === 1 ? 'DRIFT BOOST READY' : 'DRIFTING…')
    : 'BOOST!';
  text(ctx, label, VIEW_W / 2, y - 12, {
    size: 16, align: 'center', weight: 900,
    color: player.driftTier >= 2 ? '#c77dff' : player.driftTier === 1 ? '#ffb340' : '#9fd8ff',
  });
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  roundRect(ctx, x, y + 2, w, 13, 7); ctx.fill();
  const fill = player.drifting ? Math.min(1, player.driftCharge / 1.5) : Math.min(1, player.boostTimer / 1.5);
  const grad = ctx.createLinearGradient(x, 0, x + w, 0);
  grad.addColorStop(0, '#57b6ff');
  grad.addColorStop(0.55, '#ffb340');
  grad.addColorStop(1, '#c77dff');
  ctx.fillStyle = player.drifting ? grad : '#ff8c42';
  if (fill > 0.01) { roundRect(ctx, x, y + 2, w * fill, 13, 7); ctx.fill(); }
  ctx.restore();
}

/** Big countdown numeral with the three start lights. */
export function drawCountdown(ctx, state) {
  const n = Math.ceil(state.countdown);
  const frac = state.countdown - Math.floor(state.countdown);
  const scale = 1 + (1 - frac) * 0.25;
  ctx.save();
  ctx.translate(VIEW_W / 2, 300);
  ctx.scale(scale, scale);
  const label = state.countdown <= 0 ? 'GO!' : `${n}`;
  ctx.font = '900 150px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 18;
  ctx.strokeStyle = 'rgba(13,18,28,0.85)';
  ctx.strokeText(label, 0, 0);
  ctx.fillStyle = state.countdown <= 0 ? '#3ddc5a' : '#ffd23f';
  ctx.fillText(label, 0, 0);
  ctx.restore();
  // Light gantry replica.
  panel(ctx, VIEW_W / 2 - 96, 392, 192, 58, 16, 0.8);
  for (let i = 0; i < 3; i++) {
    const on = state.countdown <= 0 ? true : i < 3 - n + 1;
    ctx.fillStyle = on ? (state.countdown <= 0 ? '#3ddc5a' : '#ff4040') : '#4a505c';
    ctx.beginPath(); ctx.arc(VIEW_W / 2 - 56 + i * 56, 421, 19, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 2; ctx.stroke();
  }
  text(ctx, 'Hold W to launch — release drift in corners for boost!', VIEW_W / 2, 492,
    { size: 19, align: 'center', weight: 800, alpha: 0.9 });
}

/** Title screen over a slow aerial pan of the circuit. */
export function drawTitle(ctx, state) {
  const grad = ctx.createLinearGradient(0, 0, VIEW_W, 0);
  grad.addColorStop(0, 'rgba(10,16,26,0.88)');
  grad.addColorStop(0.52, 'rgba(10,16,26,0.72)');
  grad.addColorStop(1, 'rgba(10,16,26,0.18)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  text(ctx, 'PEPPER PEAK', 96, 118, { size: 76, weight: 900, color: '#ffd23f' });
  text(ctx, 'KART GRAND PRIX', 96, 184, { size: 54, weight: 900, color: '#ffffff' });
  text(ctx, `3 laps · 8 racers · 5 items · 1 dirt shortcut`, 98, 232, { size: 21, color: '#bfe0ff', weight: 800 });
  text(ctx, 'Out-drift Pepper, Mint, Azure and the pack on the Pepper Peak Circuit.', 98, 264, { size: 18, color: '#e8f2fb', weight: 600 });
  text(ctx, 'Grab item boxes, chain drift boosts, and cross the line first.', 98, 290, { size: 18, color: '#e8f2fb', weight: 600 });

  const controls = [
    ['W A S D / ←↑↓→', 'drive & steer'],
    ['SHIFT / SPACE', 'drift — hold through corners, release for boost'],
    ['E / F / CLICK', 'use item'],
    ['P · R · T · M', 'pause · restart · reset to road · mute'],
  ];
  controls.forEach(([key, what], i) => {
    const y = 330 + i * 31;
    panel(ctx, 96, y - 15, 196, 30, 9, 0.75);
    text(ctx, key, 194, y, { size: 15, align: 'center', weight: 900, color: '#ffd23f' });
    text(ctx, what, 308, y, { size: 17, weight: 700 });
  });

  // Item legend row.
  const items = ['pepper', 'peel', 'sprocket', 'shield', 'star'];
  items.forEach((id, i) => {
    const x = 130 + i * 104;
    panel(ctx, x - 34, 474 - 34, 68, 68, 14, 0.7);
    drawItemIcon(ctx, id, x, 474, 46);
  });
  text(ctx, 'Turbo Pepper · Slick Peel · Seeker Sprocket · Bubble Shield · Starfruit Spark',
    96, 596 + 8, { size: 15, color: '#cfe3f5', weight: 700, alpha: 0.85 });
  if (state.bestTotal) {
    text(ctx, `Your best race: ${formatTime(state.bestTotal)}`, 96, 636, { size: 17, color: '#ffe45e', weight: 800 });
  }
  drawButtons(ctx, state);
  text(ctx, 'or press ENTER', 430, 548, { size: 17, color: '#ffffff', alpha: 0.75, weight: 700 });
}

export function drawPause(ctx, state) {
  ctx.fillStyle = 'rgba(8,12,20,0.62)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  panel(ctx, VIEW_W / 2 - 230, 170, 460, 380, 22, 0.88);
  text(ctx, 'PAUSED', VIEW_W / 2, 226, { size: 52, align: 'center', weight: 900, color: '#ffd23f' });
  text(ctx, `${TRACK_NAME} · Lap ${Math.min(state.karts[0].lap, TOTAL_LAPS)}/${TOTAL_LAPS} · ${ordinal(state.karts[0].position)} place`,
    VIEW_W / 2, 272, { size: 18, align: 'center', color: '#cfe3f5', weight: 700 });
  drawButtons(ctx, state);
}

/** Results: full classification with times, trophy for the winner, confetti behind. */
export function drawResults(ctx, state) {
  ctx.fillStyle = 'rgba(8,12,20,0.55)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const player = state.karts[0];
  const won = player.position === 1;
  panel(ctx, VIEW_W / 2 - 360, 54, 720, 530, 24, 0.9);

  if (won) {
    ctx.save();
    ctx.fillStyle = '#ffd23f';
    drawStar(ctx, VIEW_W / 2 - 268, 122, 30, state.time * 0.6);
    drawStar(ctx, VIEW_W / 2 + 268, 122, 30, -state.time * 0.6);
    ctx.restore();
  }
  text(ctx, won ? '★ YOU WIN! ★' : `FINISHED ${ordinal(player.position).toUpperCase()}`,
    VIEW_W / 2, 116, { size: 54, align: 'center', weight: 900, color: won ? '#ffd23f' : '#ffffff' });
  text(ctx, `${TRACK_NAME} · ${TOTAL_LAPS} laps · your time ${formatTime(player.finishTime)} · best lap ${formatTime(player.bestLap)}`,
    VIEW_W / 2, 160, { size: 18, align: 'center', color: '#cfe3f5', weight: 700 });
  if (state.newBest) {
    text(ctx, '★ NEW PERSONAL BEST! ★', VIEW_W / 2, 190, { size: 19, align: 'center', color: '#ffe45e', weight: 900 });
  }

  const sorted = [...state.karts].sort((a, b) => a.position - b.position);
  const leaderTime = sorted[0].finishTime;
  sorted.forEach((kart, i) => {
    const y = 232 + i * 42;
    if (kart.isPlayer) {
      ctx.fillStyle = 'rgba(255,210,63,0.2)';
      roundRect(ctx, VIEW_W / 2 - 330, y - 18, 660, 37, 10); ctx.fill();
      ctx.strokeStyle = 'rgba(255,210,63,0.7)'; ctx.lineWidth = 1.5;
      roundRect(ctx, VIEW_W / 2 - 330, y - 18, 660, 37, 10); ctx.stroke();
    }
    text(ctx, `${kart.position}`, VIEW_W / 2 - 300, y, { size: 24, weight: 900, color: i === 0 ? '#ffd23f' : '#ffffff' });
    ctx.fillStyle = kart.color;
    roundRect(ctx, VIEW_W / 2 - 262, y - 13, 40, 26, 7); ctx.fill();
    ctx.fillStyle = kart.accent;
    ctx.fillRect(VIEW_W / 2 - 262, y - 3, 40, 6);
    text(ctx, kart.isPlayer ? 'YOU' : kart.driver, VIEW_W / 2 - 206, y, { size: 22, weight: kart.isPlayer ? 900 : 700 });
    const label = kart.finishTime != null
      ? (i === 0 ? formatTime(kart.finishTime) : '+' + (kart.finishTime - leaderTime).toFixed(1) + 's')
      : 'racing…';
    text(ctx, label, VIEW_W / 2 + 300, y, { size: 20, align: 'right', color: '#cfe3f5', weight: 800 });
    if (kart.bestLap) {
      text(ctx, 'best ' + formatTime(kart.bestLap), VIEW_W / 2 + 150, y, { size: 15, align: 'right', color: 'rgba(207,227,245,0.65)', weight: 700 });
    }
  });
  drawButtons(ctx, state);
}
