// particles.js — one pooled particle system for every effect in the game:
// drift smoke and sparks, boost flames, pickup bursts, spin stars, shield pops,
// confetti on the results screen and grass kicked up off-road.

const MAX_PARTICLES = 900;

export class ParticleSystem {
  constructor() {
    this.particles = [];
  }

  spawn(p) {
    if (this.particles.length >= MAX_PARTICLES) this.particles.shift();
    this.particles.push({
      x: 0, y: 0, vx: 0, vy: 0, life: 0.6, age: 0, size: 5,
      color: '#ffffff', kind: 'dot', gravity: 0, drag: 1, spin: 0, angle: 0,
      ...p,
    });
  }

  /** Grey-white tyre smoke while drifting or sliding. */
  driftSmoke(x, y, intensity = 1) {
    this.spawn({
      x: x + (Math.random() - 0.5) * 10, y: y + (Math.random() - 0.5) * 10,
      vx: (Math.random() - 0.5) * 36, vy: (Math.random() - 0.5) * 36 - 14,
      life: 0.5 + Math.random() * 0.35, size: 5.5 + Math.random() * 6.5 * intensity,
      color: 'rgba(235,238,245,0.34)', kind: 'smoke', drag: 0.92,
    });
  }

  /** Coloured sparks that show drift charge tier: blue, then orange, then violet. */
  driftSparks(x, y, tier) {
    const colors = ['#57b6ff', '#ffb340', '#c77dff'];
    for (let i = 0; i < 3; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 60 + Math.random() * 130;
      this.spawn({
        x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        life: 0.28 + Math.random() * 0.2, size: 2.6 + tier,
        color: colors[Math.min(tier, 2)], kind: 'spark', drag: 0.9,
      });
    }
  }

  /** Exhaust flame cone behind a boosting kart. */
  boostFlame(x, y, angle, big = false) {
    const back = angle + Math.PI + (Math.random() - 0.5) * 0.35;
    const sp = (big ? 340 : 250) + Math.random() * 120;
    this.spawn({
      x, y, vx: Math.cos(back) * sp, vy: Math.sin(back) * sp,
      life: 0.2 + Math.random() * 0.13, size: (big ? 8.5 : 6.5) + Math.random() * 4.5,
      color: ['#ffd23f', '#ff8c42', '#ff5d3b'][Math.floor(Math.random() * 3)],
      kind: 'flame', drag: 0.86,
    });
  }

  /** Ring of stars orbiting a kart that just spun out. */
  spinStars(x, y) {
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      this.spawn({
        x: x + Math.cos(a) * 30, y: y + Math.sin(a) * 18 - 16,
        vx: Math.cos(a + 1.4) * 46, vy: Math.sin(a + 1.4) * 30,
        life: 0.9, size: 7, color: '#ffe45e', kind: 'star', angle: a, spin: 6,
      });
    }
  }

  /** Radial burst for item pickups, shield pops and projectile hits. */
  burst(x, y, color, count = 16, speed = 190) {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + Math.random() * 0.4;
      const sp = speed * (0.45 + Math.random() * 0.75);
      this.spawn({
        x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        life: 0.4 + Math.random() * 0.35, size: 3 + Math.random() * 4,
        color, kind: 'spark', drag: 0.88,
      });
    }
  }

  /** Dirt and grass spray when a kart leaves the asphalt. */
  offroadSpray(x, y, angle, dirt) {
    const back = angle + Math.PI + (Math.random() - 0.5) * 0.7;
    const sp = 90 + Math.random() * 130;
    this.spawn({
      x, y, vx: Math.cos(back) * sp, vy: Math.sin(back) * sp,
      life: 0.45 + Math.random() * 0.3, size: 4 + Math.random() * 6,
      color: dirt ? 'rgba(176,132,82,0.8)' : 'rgba(96,160,74,0.85)',
      kind: 'smoke', drag: 0.9, gravity: 60,
    });
  }

  /** Rainbow trail for the Starfruit Spark. */
  rainbowTrail(x, y) {
    const hues = ['#ff5d5d', '#ffb340', '#ffe45e', '#6ee06e', '#57b6ff', '#c77dff'];
    this.spawn({
      x: x + (Math.random() - 0.5) * 16, y: y + (Math.random() - 0.5) * 16,
      vx: (Math.random() - 0.5) * 30, vy: (Math.random() - 0.5) * 30,
      life: 0.5, size: 6 + Math.random() * 6,
      color: hues[Math.floor(Math.random() * hues.length)], kind: 'smoke', drag: 0.94,
    });
  }

  /** Falling confetti for the finish and results screen (screen-space friendly). */
  confetti(x, y) {
    const hues = ['#ff5d5d', '#ffb340', '#ffe45e', '#6ee06e', '#57b6ff', '#ff7ad9'];
    this.spawn({
      x, y, vx: (Math.random() - 0.5) * 160, vy: 40 + Math.random() * 90,
      life: 1.6 + Math.random(), size: 5 + Math.random() * 5,
      color: hues[Math.floor(Math.random() * hues.length)],
      kind: 'confetti', gravity: 130, drag: 0.985,
      angle: Math.random() * Math.PI, spin: (Math.random() - 0.5) * 14,
    });
  }

  update(dt) {
    const list = this.particles;
    for (let i = list.length - 1; i >= 0; i--) {
      const p = list[i];
      p.age += dt;
      if (p.age >= p.life) { list.splice(i, 1); continue; }
      p.vy += p.gravity * dt;
      const dragF = Math.pow(p.drag, dt * 60);
      p.vx *= dragF; p.vy *= dragF;
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.angle += p.spin * dt;
    }
  }

  draw(ctx) {
    for (const p of this.particles) {
      const t = 1 - p.age / p.life;
      ctx.save();
      ctx.globalAlpha = Math.min(1, t * 1.6);
      ctx.fillStyle = p.color;
      if (p.kind === 'smoke') {
        const r = p.size * (1.6 - t * 0.6);
        ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill();
      } else if (p.kind === 'flame') {
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size * t + 1, 0, Math.PI * 2); ctx.fill();
      } else if (p.kind === 'star') {
        drawStar(ctx, p.x, p.y, p.size, p.angle);
      } else if (p.kind === 'confetti') {
        ctx.translate(p.x, p.y); ctx.rotate(p.angle);
        ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
      } else {
        ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(0.6, p.size * t), 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }
  }

  clear() { this.particles.length = 0; }
}

export function drawStar(ctx, x, y, r, rotation = 0) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 === 0 ? r : r * 0.45;
    const a = rotation + (i / 10) * Math.PI * 2 - Math.PI / 2;
    const px = x + Math.cos(a) * rad, py = y + Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
}
