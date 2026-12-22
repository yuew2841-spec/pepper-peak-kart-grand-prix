// track.js — the Pepper Peak Circuit: a closed Catmull-Rom spline through hand-placed
// control points, sampled into a dense centreline. Everything that needs to know where
// the road is (physics surface checks, AI racing lines, lap progress, the minimap,
// item-box rows, boost pads, the dirt shortcut) reads from this one sampled loop.

export const TRACK_NAME = 'Pepper Peak Circuit';
export const ROAD_HALF_WIDTH = 84;      // asphalt half-width in world pixels
export const SAMPLE_COUNT = 720;        // centreline samples around the whole lap
export const TOTAL_LAPS = 3;

// Control points, driven counter-clockwise starting on the southern start straight.
// The eastern loop bulges out into a fast sweeper + hairpin; a dirt shortcut chords
// across the inside of that bulge (see SHORTCUT below).
// The first point is the start/finish line, mid-straight, so the whole grid
// sits on flat asphalt behind it.
const CONTROL_POINTS = [
  [1460, 1780], [2130, 1700],                 // start/finish straight, heading east
  [2730, 1460], [2980, 970],                  // eastern sweeper climbing north
  [2650, 635], [2190, 755], [1980, 470],      // hairpin that folds back inward
  [1510, 290], [970, 340],                    // northern ridge
  [580, 635], [525, 1160],                    // western descent
  [825, 1510], [700, 1780],                   // final kink back onto the straight
];

// The shortcut: a narrow dirt lane from the sweeper entry to just past the hairpin.
// It is much shorter than the paved loop but the dirt caps your speed, so it pays
// only with a clean entry (or a Turbo Pepper). AI rivals take it sometimes too.
const SHORTCUT_FROM = [2730, 1460];
const SHORTCUT_TO = [2190, 755];
export const SHORTCUT_HALF_WIDTH = 46;

/** Deterministic RNG so decor, speckles and shot staging are stable between loads. */
export function seededRandom(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return [
    0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

/** Build the sampled centreline plus everything derived from it. */
export function buildTrack() {
  const pts = CONTROL_POINTS;
  const n = pts.length;
  const samples = [];
  for (let i = 0; i < SAMPLE_COUNT; i++) {
    const f = (i / SAMPLE_COUNT) * n;
    const seg = Math.floor(f) % n;
    const t = f - Math.floor(f);
    const [x, y] = catmullRom(
      pts[(seg - 1 + n) % n], pts[seg], pts[(seg + 1) % n], pts[(seg + 2) % n], t,
    );
    samples.push({ x, y, tx: 1, ty: 0, nx: 0, ny: 1, curve: 0 });
  }
  // Tangents, normals and a curvature estimate (heading change over the next samples).
  for (let i = 0; i < SAMPLE_COUNT; i++) {
    const a = samples[(i - 2 + SAMPLE_COUNT) % SAMPLE_COUNT];
    const b = samples[(i + 2) % SAMPLE_COUNT];
    const dx = b.x - a.x, dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const s = samples[i];
    s.tx = dx / len; s.ty = dy / len;
    s.nx = -s.ty; s.ny = s.tx;
  }
  for (let i = 0; i < SAMPLE_COUNT; i++) {
    const a = samples[i];
    const b = samples[(i + 26) % SAMPLE_COUNT];
    a.curve = Math.abs(Math.atan2(a.tx * b.ty - a.ty * b.tx, a.tx * b.tx + a.ty * b.ty));
  }

  let perimeter = 0;
  for (let i = 0; i < SAMPLE_COUNT; i++) {
    const a = samples[i], b = samples[(i + 1) % SAMPLE_COUNT];
    perimeter += Math.hypot(b.x - a.x, b.y - a.y);
  }
  const track = {
    samples,
    spacing: perimeter / SAMPLE_COUNT,
    bounds: trackBounds(samples),
    shortcut: null,
    itemRows: [],
    boostPads: [],
    decor: [],
    speckles: [],
  };
  track.shortcut = {
    from: SHORTCUT_FROM, to: SHORTCUT_TO,
    fromIndex: nearestIndexGlobal(track, SHORTCUT_FROM[0], SHORTCUT_FROM[1]),
    toIndex: nearestIndexGlobal(track, SHORTCUT_TO[0], SHORTCUT_TO[1]),
  };
  // Item-box rows: four glowing boxes abreast, four times a lap.
  for (const frac of [0.063, 0.283, 0.493, 0.713]) {
    const index = Math.floor(frac * SAMPLE_COUNT);
    const row = [];
    for (const lateral of [-56, -19, 19, 56]) {
      const p = pointAt(track, index, lateral);
      row.push({ x: p.x, y: p.y, index, lateral, active: true, respawn: 0, phase: lateral * 0.05 });
    }
    track.itemRows.push(row);
  }
  // Boost pads on the racing line: hit one for a free surge (with a per-kart cooldown).
  for (const [frac, lateral] of [[0.183, -30], [0.393, 34], [0.603, -36], [0.823, 26]]) {
    const index = Math.floor(frac * SAMPLE_COUNT);
    const p = pointAt(track, index, lateral);
    const s = samples[index];
    track.boostPads.push({ x: p.x, y: p.y, angle: Math.atan2(s.ty, s.tx), index, lateral });
  }
  track.decor = scatterDecor(track);
  track.speckles = scatterSpeckles(track);
  return track;
}

function trackBounds(samples) {
  let minX = 1e9, minY = 1e9, maxX = -1e9, maxY = -1e9;
  for (const s of samples) {
    minX = Math.min(minX, s.x); maxX = Math.max(maxX, s.x);
    minY = Math.min(minY, s.y); maxY = Math.max(maxY, s.y);
  }
  return { minX: minX - 260, minY: minY - 260, maxX: maxX + 260, maxY: maxY + 260 };
}

/** Centreline sample i (wraps), offset sideways by `lateral` pixels. */
export function pointAt(track, index, lateral = 0) {
  const i = ((Math.round(index) % SAMPLE_COUNT) + SAMPLE_COUNT) % SAMPLE_COUNT;
  const s = track.samples[i];
  return { x: s.x + s.nx * lateral, y: s.y + s.ny * lateral, angle: Math.atan2(s.ty, s.tx), sample: s };
}

/** Full search — used once at build time to anchor the shortcut. */
export function nearestIndexGlobal(track, x, y) {
  let best = 0, bestD = Infinity;
  for (let i = 0; i < SAMPLE_COUNT; i++) {
    const s = track.samples[i];
    const d = (s.x - x) ** 2 + (s.y - y) ** 2;
    if (d < bestD) { bestD = d; best = i; }
  }
  return best;
}

/**
 * Windowed nearest-sample search around a kart's last known index. Karts move about
 * one sample per frame, so a ±90 window is generous and keeps progress continuous —
 * a kart can never teleport its lap progress by cutting across the infield.
 */
export function nearestIndexNear(track, x, y, hint) {
  let best = hint, bestD = Infinity;
  for (let off = -90; off <= 90; off++) {
    const i = ((hint + off) % SAMPLE_COUNT + SAMPLE_COUNT) % SAMPLE_COUNT;
    const s = track.samples[i];
    const d = (s.x - x) ** 2 + (s.y - y) ** 2;
    if (d < bestD) { bestD = d; best = i; }
  }
  return { index: best, distance: Math.sqrt(bestD) };
}

function distanceToSegment(x, y, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len2));
  const px = ax + dx * t, py = ay + dy * t;
  return { distance: Math.hypot(x - px, y - py), t };
}

/**
 * What surface is under a point near centreline index `hint`?
 * Returns { kind: 'road' | 'dirt' | 'grass', distance, index } where index is the
 * progress sample to credit — on the shortcut it interpolates between the shortcut's
 * entry and exit indices, so taking it advances your race progress honestly.
 */
export function surfaceAt(track, x, y, hint) {
  const near = nearestIndexNear(track, x, y, hint);
  const sc = track.shortcut;
  const cut = distanceToSegment(x, y, sc.from[0], sc.from[1], sc.to[0], sc.to[1]);
  if (cut.distance < SHORTCUT_HALF_WIDTH && near.distance > ROAD_HALF_WIDTH - 6) {
    const span = (sc.toIndex - sc.fromIndex + SAMPLE_COUNT) % SAMPLE_COUNT;
    const index = (sc.fromIndex + Math.round(span * cut.t)) % SAMPLE_COUNT;
    return { kind: 'dirt', distance: cut.distance, index };
  }
  if (near.distance <= ROAD_HALF_WIDTH) return { kind: 'road', distance: near.distance, index: near.index };
  return { kind: 'grass', distance: near.distance, index: near.index };
}

/** Signed shortest step between two sample indices (for accumulating race progress). */
export function indexDelta(from, to) {
  let d = (to - from) % SAMPLE_COUNT;
  if (d > SAMPLE_COUNT / 2) d -= SAMPLE_COUNT;
  if (d < -SAMPLE_COUNT / 2) d += SAMPLE_COUNT;
  return d;
}

/** Trees, ponds, flower beds, tire stacks and grandstand dressing, kept off the road. */
function scatterDecor(track) {
  const rand = seededRandom(20261223);
  const decor = [];
  const b = track.bounds;
  const clearOfRoad = (x, y, margin) => {
    for (let i = 0; i < SAMPLE_COUNT; i += 4) {
      const s = track.samples[i];
      if ((s.x - x) ** 2 + (s.y - y) ** 2 < (ROAD_HALF_WIDTH + margin) ** 2) return false;
    }
    const cut = distanceToSegment(x, y, track.shortcut.from[0], track.shortcut.from[1], track.shortcut.to[0], track.shortcut.to[1]);
    return cut.distance > SHORTCUT_HALF_WIDTH + margin;
  };
  for (let tries = 0; tries < 900 && decor.length < 240; tries++) {
    const x = b.minX + rand() * (b.maxX - b.minX);
    const y = b.minY + rand() * (b.maxY - b.minY);
    if (!clearOfRoad(x, y, 42)) continue;
    const roll = rand();
    if (roll < 0.62) decor.push({ kind: 'tree', x, y, r: 22 + rand() * 26, tone: rand() });
    else if (roll < 0.78) decor.push({ kind: 'flowers', x, y, r: 16 + rand() * 22, tone: rand() });
    else if (roll < 0.88) decor.push({ kind: 'rock', x, y, r: 10 + rand() * 14, tone: rand() });
    else decor.push({ kind: 'bush', x, y, r: 14 + rand() * 16, tone: rand() });
  }
  // Tire stacks hug the outside of the sharper corners.
  for (let i = 0; i < SAMPLE_COUNT; i += 9) {
    const s = track.samples[i];
    if (s.curve < 0.55 || rand() < 0.45) continue;
    const side = rand() < 0.5 ? 1 : -1;
    decor.push({
      kind: 'tires',
      x: s.x + s.nx * side * (ROAD_HALF_WIDTH + 26),
      y: s.y + s.ny * side * (ROAD_HALF_WIDTH + 26),
      r: 17, tone: rand(),
    });
  }
  // Two ponds in the infield and outside the western descent.
  decor.push({ kind: 'pond', x: 1590, y: 1120, r: 195, tone: 0.3 });
  decor.push({ kind: 'pond', x: 2470, y: 1160, r: 140, tone: 0.7 });
  return decor.filter((d) => d.kind === 'pond' || clearOfRoad(d.x, d.y, d.kind === 'tires' ? -30 : 30));
}

/** Asphalt grain: pale speckles sprinkled on the road so speed reads against texture. */
function scatterSpeckles(track) {
  const rand = seededRandom(777);
  const speckles = [];
  for (let i = 0; i < 900; i++) {
    const index = Math.floor(rand() * SAMPLE_COUNT);
    const lateral = (rand() * 2 - 1) * (ROAD_HALF_WIDTH - 10);
    const p = pointAt(track, index, lateral);
    speckles.push({ x: p.x, y: p.y, r: 1.5 + rand() * 3, light: rand() < 0.5 });
  }
  return speckles;
}
