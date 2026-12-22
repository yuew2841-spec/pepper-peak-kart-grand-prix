// physics.js — arcade kart handling: velocity split into forward and lateral parts,
// lateral grip that loosens while drifting, drift charge tiers that pay out as boost,
// surface speed caps (asphalt / shortcut dirt / grass), spin-outs and boost surges.
// The feel target: drift with intent, boost that reads, a hit spins you exactly once.

export const BASE_TOP_SPEED = 432;      // px/s on asphalt, before skill scaling
const ACCEL = 355;
const BRAKE = 520;
const REVERSE_TOP = 150;
const STEER_RATE = 2.75;                // rad/s at full lock and full speed
export const DRIFT_TIER_TIMES = [0.75, 1.5];  // seconds of drift per charge tier

/**
 * Advance one kart by dt. `input` is { throttle, brake, steer (-1..1), drift }.
 * `env` carries { surface, topSpeedScale, particles, sound, isPlayer } so physics
 * stays free of game-state imports. Returns events the caller may announce.
 */
export function stepKart(kart, input, dt, env) {
  const events = [];
  const fx = Math.cos(kart.angle), fy = Math.sin(kart.angle);
  let forward = kart.vx * fx + kart.vy * fy;
  let lateral = -kart.vx * fy + kart.vy * fx;

  kart.steerVis += ((input.steer || 0) - kart.steerVis) * Math.min(1, dt * 10);

  if (kart.spinTimer > 0) {
    // Spun out: one full rotation over the spin, throttle dead, speed bleeding off.
    kart.spinTimer -= dt;
    kart.spinAngle = Math.min(Math.PI * 2, kart.spinAngle + dt * (Math.PI * 2 / 1.05));
    if (kart.spinTimer <= 0) { kart.spinAngle = 0; events.push('spinEnd'); }
    forward *= Math.pow(0.12, dt);
    lateral *= Math.pow(0.05, dt);
    kart.drifting = false;
    kart.driftCharge = 0;
  } else {
    // --- drift state machine -------------------------------------------------
    const wantDrift = input.drift && Math.abs(input.steer) > 0.25 && forward > 215;
    if (wantDrift && !kart.drifting) {
      kart.drifting = true;
      kart.driftDir = Math.sign(input.steer);
      kart.driftCharge = 0;
      events.push('driftStart');
    }
    if (kart.drifting) {
      if (!input.drift || forward < 150) {
        // Release: pay out the charged boost tier.
        const tier = driftTier(kart.driftCharge);
        if (tier > 0) {
          applyBoost(kart, 0.55 + tier * 0.5, 0.32 + tier * 0.14);
          events.push('driftBoost', tier);
        }
        kart.drifting = false;
        kart.driftCharge = 0;
      } else {
        kart.driftCharge += dt;
        const tier = driftTier(kart.driftCharge);
        if (tier > kart.driftTier) events.push('driftTier', tier);
        kart.driftTier = tier;
      }
    } else {
      kart.driftTier = 0;
    }

    // --- steering: sharper while drifting, gentler at a crawl ----------------
    const speedFactor = Math.min(1, Math.abs(forward) / 190) * (forward < 0 ? -1 : 1);
    const steerRate = STEER_RATE * (kart.drifting ? 1.5 : 1);
    kart.angle += input.steer * steerRate * speedFactor * dt;
    if (kart.drifting) kart.angle += kart.driftDir * 0.55 * dt; // tail-out bias

    // --- throttle / brake / reverse ------------------------------------------
    const surfaceCap = env.surface === 'grass' ? 0.42 : env.surface === 'dirt' ? 0.82 : 1;
    let topSpeed = BASE_TOP_SPEED * env.topSpeedScale * surfaceCap;
    if (kart.boostTimer > 0) topSpeed = Math.max(topSpeed, BASE_TOP_SPEED * (1 + kart.boostPower));
    if (kart.starTimer > 0) topSpeed = Math.max(topSpeed, BASE_TOP_SPEED * 1.22);

    if (input.throttle && forward < topSpeed) {
      const headroom = 1 - forward / topSpeed;
      forward += ACCEL * (0.42 + 0.58 * headroom) * dt * (env.surface === 'grass' ? 0.55 : 1);
    }
    if (input.brake) {
      if (forward > 24) forward -= BRAKE * dt;
      else forward = Math.max(-REVERSE_TOP, forward - ACCEL * 0.6 * dt);
    }
    // Rolling drag pulls speed toward the surface cap — grass bogs you down fast.
    const dragRate = env.surface === 'grass' ? 2.6 : env.surface === 'dirt' ? 1.1 : 0.32;
    if (forward > topSpeed) forward -= (forward - topSpeed) * Math.min(1, dragRate * dt * 2.2);
    if (!input.throttle && !input.brake) forward -= forward * 0.55 * dt;
    if (kart.boostTimer > 0 && forward < BASE_TOP_SPEED * (1 + kart.boostPower)) forward += 560 * dt;
    if (kart.starTimer > 0 && forward < BASE_TOP_SPEED * 1.24) forward += 300 * dt;
  }

  if (kart.boostTimer > 0) kart.boostTimer -= dt;
  if (kart.starTimer > 0) kart.starTimer -= dt;
  if (kart.hitCooldown > 0) kart.hitCooldown -= dt;
  if (kart.padCooldown > 0) kart.padCooldown -= dt;
  if (kart.trapImmune > 0) kart.trapImmune -= dt;

  // --- grip: kill lateral velocity, much less while drifting -----------------
  const grip = kart.drifting ? 1.55 : 8.5;
  lateral *= Math.exp(-grip * dt);

  // Recompose velocity in the (possibly newly steered) heading frame.
  const nfx = Math.cos(kart.angle), nfy = Math.sin(kart.angle);
  kart.vx = nfx * forward - nfy * lateral;
  kart.vy = nfy * forward + nfx * lateral;
  kart.x += kart.vx * dt;
  kart.y += kart.vy * dt;
  kart.speed = forward;

  // --- effect emission --------------------------------------------------------
  const rearX = kart.x - nfx * 26, rearY = kart.y - nfy * 26;
  if (kart.drifting && env.particles) {
    env.particles.driftSmoke(rearX - nfy * 14, rearY + nfx * 14, 1);
    env.particles.driftSmoke(rearX + nfy * 14, rearY - nfx * 14, 1);
    if (kart.driftTier > 0) {
      env.particles.driftSparks(rearX - nfy * 15, rearY + nfx * 15, kart.driftTier - 1);
      env.particles.driftSparks(rearX + nfy * 15, rearY - nfx * 15, kart.driftTier - 1);
    }
  }
  if (kart.boostTimer > 0 && env.particles) {
    env.particles.boostFlame(rearX - nfy * 7, rearY + nfx * 7, kart.angle, kart.boostPower > 0.45);
    env.particles.boostFlame(rearX + nfy * 7, rearY - nfx * 7, kart.angle, kart.boostPower > 0.45);
  }
  if (kart.starTimer > 0 && env.particles) env.particles.rainbowTrail(kart.x, kart.y);
  if (env.surface !== 'road' && Math.abs(forward) > 90 && env.particles && Math.random() < 0.75) {
    env.particles.offroadSpray(rearX, rearY, kart.angle, env.surface === 'dirt');
  }
  return events;
}

/** Drift charge tier 0, 1 or 2 from seconds held. */
export function driftTier(chargeSeconds) {
  if (chargeSeconds >= DRIFT_TIER_TIMES[1]) return 2;
  if (chargeSeconds >= DRIFT_TIER_TIMES[0]) return 1;
  return 0;
}

/** Grant a boost surge: duration seconds, power as a top-speed fraction. */
export function applyBoost(kart, duration, power) {
  kart.boostTimer = Math.max(kart.boostTimer, duration);
  kart.boostPower = Math.max(kart.boostPower, power);
}

/**
 * Hit a kart with a trap or projectile. Shield absorbs it, Starfruit ignores it,
 * otherwise the kart spins exactly once (1.05 s) and loses its drift and item pace.
 * Returns 'shield' | 'star' | 'spin' | 'immune'.
 */
export function hitKart(kart, env) {
  if (kart.hitCooldown > 0 || kart.finished) return 'immune';
  if (kart.starTimer > 0) return 'star';
  kart.hitCooldown = 1.6;
  if (kart.shield) {
    kart.shield = false;
    env.particles?.burst(kart.x, kart.y, '#9fe4ff', 22, 240);
    env.sound?.shieldPop();
    return 'shield';
  }
  kart.spinTimer = 1.05;
  kart.spinAngle = 0;
  kart.drifting = false;
  kart.driftCharge = 0;
  kart.boostTimer = 0;
  env.particles?.spinStars(kart.x, kart.y);
  env.particles?.burst(kart.x, kart.y, '#ffe45e', 14, 170);
  env.sound?.spinOut(kart.isPlayer);
  return 'spin';
}

/** Soft body collision between two karts: separate them and trade a little momentum. */
export function collideKarts(a, b, env) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const dist = Math.hypot(dx, dy);
  const minDist = 44;
  if (dist === 0 || dist >= minDist) return;
  const nx = dx / dist, ny = dy / dist;
  const push = (minDist - dist) / 2;
  a.x -= nx * push; a.y -= ny * push;
  b.x += nx * push; b.y += ny * push;
  const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
  if (rel < 0) {
    const impulse = -rel * 0.62;
    a.vx -= nx * impulse; a.vy -= ny * impulse;
    b.vx += nx * impulse; b.vy += ny * impulse;
    if (Math.abs(rel) > 130) {
      env.particles?.burst((a.x + b.x) / 2, (a.y + b.y) / 2, '#ffffff', 8, 130);
      if (a.isPlayer || b.isPlayer) env.sound?.bump();
    }
  }
  // Starfruit contact spins the other kart; a shield still saves them.
  if (a.starTimer > 0 && b.starTimer <= 0) hitKart(b, env);
  if (b.starTimer > 0 && a.starTimer <= 0) hitKart(a, env);
}
