// karts.js — the eight racers: roster (names, colours, AI personalities), kart state
// creation, grid placement and the top-down kart sprite drawn entirely with canvas
// shapes — body, nose cone, turning front wheels, seat, helmet, spoiler, exhausts.

import { pointAt, SAMPLE_COUNT } from './track.js';

// Original racers. skill scales top speed, nerve scales how late they brake,
// offset is their preferred lateral line, aggression drives item use.
export const RACER_ROSTER = [
  { name: 'YOU',    driver: 'You',    color: '#e63b3b', accent: '#ffd23f', helmet: '#ffffff', isPlayer: true },
  { name: 'PEPPER', driver: 'Pepper', color: '#ff7a1a', accent: '#3b2b20', helmet: '#e63b3b', skill: 0.995, nerve: 0.9,  offset: -26, aggression: 0.85 },
  { name: 'MINT',   driver: 'Mint',   color: '#2fbf71', accent: '#eafff3', helmet: '#14532d', skill: 0.985, nerve: 0.7,  offset: 24,  aggression: 0.55 },
  { name: 'AZURE',  driver: 'Azure',  color: '#2f7de1', accent: '#bfe0ff', helmet: '#ffffff', skill: 0.978, nerve: 0.8,  offset: -8,  aggression: 0.7 },
  { name: 'VIOLET', driver: 'Violet', color: '#8b4de8', accent: '#ffd6ff', helmet: '#2a1450', skill: 0.968, nerve: 0.6,  offset: 34,  aggression: 0.95 },
  { name: 'SUNNY',  driver: 'Sunny',  color: '#f5c211', accent: '#7a4d00', helmet: '#e63b3b', skill: 0.958, nerve: 0.75, offset: -38, aggression: 0.5 },
  { name: 'ROSE',   driver: 'Rose',   color: '#ef5da8', accent: '#ffffff', helmet: '#7a1040', skill: 0.95,  nerve: 0.55, offset: 12,  aggression: 0.65 },
  { name: 'SLATE',  driver: 'Slate',  color: '#5b6b7c', accent: '#d7e3ee', helmet: '#101820', skill: 0.94,  nerve: 0.85, offset: -16, aggression: 0.8 },
];

export const KART_RADIUS = 24;

/** Fresh race state for one racer. */
export function createKart(def, gridSlot) {
  return {
    ...def,
    gridSlot,
    x: 0, y: 0, angle: 0, vx: 0, vy: 0,
    steerVis: 0, speed: 0,
    index: 0, progress: 0, lap: 1, position: gridSlot + 1,
    quarters: new Set(), lapStartTime: 0, lapTimes: [], bestLap: null,
    finished: false, finishTime: null,
    item: null, shield: false, starTimer: 0, boostTimer: 0, boostPower: 0,
    spinTimer: 0, spinAngle: 0, hitCooldown: 0, padCooldown: 0, trapImmune: 0,
    drifting: false, driftDir: 0, driftCharge: 0, driftTier: 0,
    surface: 'road', wrongWay: false,
    ai: {
      wanderPhase: Math.random() * Math.PI * 2,
      itemTimer: 2 + Math.random() * 3,
      shortcutLap: -1,
      decidedLap: -1,
      stuckTimer: 0,
    },
  };
}

/**
 * Place all karts on the starting grid: two staggered columns behind the finish line,
 * pole position front-right. Progress starts negative so lap 1 begins at the line.
 */
const GRID_ORDER = [1, 2, 3, 4, 0, 5, 6, 7]; // kart indices by slot; player starts 5th

export function placeOnGrid(track, karts) {
  GRID_ORDER.forEach((kartIndex, i) => {
    const kart = karts[kartIndex];
    const row = Math.floor(i / 2);
    const lateral = i % 2 === 0 ? 34 : -34;
    const back = 46 + row * 62;
    const index = SAMPLE_COUNT - Math.round(back / track.spacing);
    const p = pointAt(track, index, lateral);
    kart.x = p.x; kart.y = p.y; kart.angle = p.angle;
    kart.vx = 0; kart.vy = 0; kart.speed = 0;
    kart.index = index;
    kart.progress = -(46 + row * 62) / track.spacing;
    kart.lap = 1; kart.position = i + 1;
    kart.quarters = new Set();
    kart.lapTimes = []; kart.bestLap = null; kart.lapStartTime = 0;
    kart.finished = false; kart.finishTime = null;
    kart.item = null; kart.shield = false; kart.starTimer = 0;
    kart.boostTimer = 0; kart.spinTimer = 0; kart.drifting = false; kart.driftCharge = 0;
  });
}

function roundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/**
 * Draw one kart centred on its position, nose pointing along +x before rotation.
 * `time` drives the shield shimmer and star flash; `showName` tags rivals.
 */
export function drawKart(ctx, kart, time, showName) {
  ctx.save();
  ctx.translate(kart.x, kart.y);

  // Soft drop shadow, offset down-right so karts sit on the road.
  ctx.save();
  ctx.translate(5, 8);
  ctx.rotate(kart.angle + kart.spinAngle);
  ctx.fillStyle = 'rgba(10,18,12,0.35)';
  ctx.beginPath(); ctx.ellipse(0, 0, 30, 20, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();

  ctx.rotate(kart.angle + kart.spinAngle);
  const flash = kart.starTimer > 0 && Math.floor(time * 14) % 2 === 0;

  // Wheels: rears bigger, fronts turn with the steering.
  ctx.fillStyle = '#16181d';
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(17, side * 17);
    ctx.rotate(kart.steerVis * 0.42);
    roundedRect(ctx, -8, -5, 16, 10, 3); ctx.fill();
    ctx.restore();
    roundedRect(ctx, -24, side * 18 - 6, 19, 12, 4); ctx.fill();
    ctx.fillStyle = '#3a3f47';
    ctx.beginPath(); ctx.arc(-14.5, side * 18, 3.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#16181d';
  }

  // Main body shell with a lighter top deck and accent racing stripe.
  const bodyGrad = ctx.createLinearGradient(-26, 0, 30, 0);
  bodyGrad.addColorStop(0, shade(kart.color, -28));
  bodyGrad.addColorStop(0.55, flash ? '#ffe45e' : kart.color);
  bodyGrad.addColorStop(1, shade(kart.color, 26));
  ctx.fillStyle = bodyGrad;
  roundedRect(ctx, -26, -17, 56, 34, 13); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 2; ctx.stroke();

  // Nose cone.
  ctx.fillStyle = shade(kart.color, 38);
  ctx.beginPath();
  ctx.moveTo(30, 0); ctx.lineTo(12, -11); ctx.lineTo(12, 11); ctx.closePath(); ctx.fill();

  // Accent stripe down the middle.
  ctx.fillStyle = kart.accent;
  roundedRect(ctx, -24, -4.5, 50, 9, 4); ctx.fill();

  // Side pods.
  ctx.fillStyle = shade(kart.color, -18);
  roundedRect(ctx, -12, -20, 26, 8, 4); ctx.fill();
  roundedRect(ctx, -12, 12, 26, 8, 4); ctx.fill();

  // Seat and driver torso.
  ctx.fillStyle = '#22262e';
  roundedRect(ctx, -20, -11, 22, 22, 7); ctx.fill();
  ctx.fillStyle = shade(kart.color, -45);
  ctx.beginPath(); ctx.ellipse(-6, 0, 10, 10.5, 0, 0, Math.PI * 2); ctx.fill();

  // Helmet with visor and stripe — the driver's readable silhouette.
  ctx.fillStyle = kart.helmet;
  ctx.beginPath(); ctx.arc(-5, 0, 9.5, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.3)'; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.fillStyle = kart.color;
  ctx.fillRect(-13, -2.6, 17, 5.2);
  ctx.fillStyle = '#1b2430';
  roundedRect(ctx, 0.5, -6.5, 6, 13, 3); ctx.fill();

  // Steering wheel.
  ctx.strokeStyle = '#101216'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(8, 0, 6, 0, Math.PI * 2); ctx.stroke();

  // Rear spoiler on two struts, plus twin exhausts.
  ctx.fillStyle = '#1d2129';
  ctx.fillRect(-27, -13, 5, 4); ctx.fillRect(-27, 9, 5, 4);
  ctx.fillStyle = shade(kart.color, -35);
  roundedRect(ctx, -31, -19, 8, 38, 3); ctx.fill();
  ctx.fillStyle = kart.accent;
  ctx.fillRect(-31, -19, 8, 5); ctx.fillRect(-31, 14, 8, 5);
  ctx.fillStyle = '#9aa5b1';
  ctx.beginPath(); ctx.arc(-27, -7, 3, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(-27, 7, 3, 0, Math.PI * 2); ctx.fill();

  ctx.restore();

  // Bubble shield: translucent dome with a moving highlight.
  if (kart.shield) {
    ctx.save();
    ctx.translate(kart.x, kart.y);
    const pulse = 40 + Math.sin(time * 5 + kart.gridSlot) * 2.5;
    const g = ctx.createRadialGradient(-12, -14, 4, 0, 0, pulse);
    g.addColorStop(0, 'rgba(190,240,255,0.5)');
    g.addColorStop(0.7, 'rgba(90,200,255,0.18)');
    g.addColorStop(1, 'rgba(90,200,255,0.45)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(0, 0, pulse, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(160,230,255,0.85)'; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.restore();
  }

  if (showName && !kart.isPlayer) {
    ctx.save();
    ctx.font = '700 13px Arial, sans-serif';
    ctx.textAlign = 'center';
    const w = ctx.measureText(kart.name).width + 14;
    ctx.fillStyle = 'rgba(12,16,24,0.62)';
    roundedRect(ctx, kart.x - w / 2, kart.y - 52, w, 19, 9); ctx.fill();
    ctx.fillStyle = kart.color;
    ctx.beginPath(); ctx.arc(kart.x - w / 2 + 10, kart.y - 42.5, 4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillText(kart.name, kart.x + 5, kart.y - 38);
    ctx.restore();
  }
}

/** Lighten (positive) or darken (negative) a #rrggbb colour by an amount. */
export function shade(hex, amount) {
  const n = parseInt(hex.slice(1), 16);
  const clamp = (v) => Math.max(0, Math.min(255, v));
  const r = clamp((n >> 16) + amount);
  const g = clamp(((n >> 8) & 0xff) + amount);
  const b = clamp((n & 0xff) + amount);
  return `rgb(${r},${g},${b})`;
}
