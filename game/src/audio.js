// audio.js — every sound is synthesised with WebAudio, no audio files: a two-oscillator
// engine whose pitch follows speed, countdown beeps, pickup chimes, boost whoosh,
// spin-out warble, shield pops and a little finish fanfare. M toggles mute.

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineGain = null;
    this.engineFilter = null;
  }

  /** Create the context on first user gesture (browser autoplay policy). */
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.85;
    this.master.connect(this.ctx.destination);
    this.startEngine();
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 0.85;
  }

  startEngine() {
    const ctx = this.ctx;
    this.engineOsc = ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 55;
    const sub = ctx.createOscillator();
    sub.type = 'square';
    sub.frequency.value = 28;
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 420;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    const subGain = ctx.createGain();
    subGain.gain.value = 0.5;
    this.engineOsc.connect(this.engineFilter);
    sub.connect(subGain); subGain.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.master);
    this.engineOsc.start();
    sub.start();
    this.engineSub = sub;
  }

  /** Engine pitch and volume follow the player kart; call every frame. */
  updateEngine(speedRatio, racing, drifting) {
    if (!this.ctx || !this.engineOsc) return;
    const t = this.ctx.currentTime;
    const rpm = 52 + Math.abs(speedRatio) * 168 + (drifting ? 14 : 0);
    this.engineOsc.frequency.setTargetAtTime(rpm, t, 0.06);
    this.engineSub.frequency.setTargetAtTime(rpm * 0.5, t, 0.06);
    this.engineFilter.frequency.setTargetAtTime(360 + Math.abs(speedRatio) * 1500, t, 0.08);
    this.engineGain.gain.setTargetAtTime(racing ? 0.045 + Math.abs(speedRatio) * 0.035 : 0.012, t, 0.12);
  }

  tone(freq, dur, { type = 'sine', vol = 0.16, slideTo = null, delay = 0 } = {}) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
    osc.connect(gain); gain.connect(this.master);
    osc.start(t0); osc.stop(t0 + dur + 0.05);
  }

  noise(dur, { vol = 0.14, from = 900, to = 2400, delay = 0 } = {}) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + delay;
    const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * dur), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(from, t0);
    filter.frequency.exponentialRampToValueAtTime(to, t0 + dur);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
    src.connect(filter); filter.connect(gain); gain.connect(this.master);
    src.start(t0);
  }

  countdownBeep(final) {
    if (final) { this.tone(880, 0.55, { type: 'square', vol: 0.14 }); this.noise(0.4, { vol: 0.06, from: 600, to: 3000 }); }
    else this.tone(440, 0.22, { type: 'square', vol: 0.11 });
  }

  pickup() {
    this.tone(784, 0.12, { type: 'triangle', vol: 0.16 });
    this.tone(1175, 0.18, { type: 'triangle', vol: 0.16, delay: 0.07 });
  }

  boost(isPlayer) {
    if (!isPlayer) return;
    this.noise(0.65, { vol: 0.16, from: 500, to: 3400 });
    this.tone(220, 0.5, { type: 'sawtooth', vol: 0.05, slideTo: 660 });
  }

  driftTier(tier) {
    this.tone(620 + tier * 260, 0.14, { type: 'triangle', vol: 0.12 });
  }

  launch(isPlayer) {
    this.noise(0.4, { vol: isPlayer ? 0.13 : 0.05, from: 1800, to: 500 });
    this.tone(990, 0.3, { type: 'square', vol: 0.05, slideTo: 420 });
  }

  dropTrap(isPlayer) {
    if (isPlayer) this.tone(340, 0.16, { type: 'triangle', vol: 0.12, slideTo: 190 });
  }

  shieldUp(isPlayer) {
    if (!isPlayer) return;
    this.tone(520, 0.3, { type: 'sine', vol: 0.13, slideTo: 1040 });
  }

  shieldPop() {
    this.noise(0.25, { vol: 0.15, from: 2600, to: 700 });
    this.tone(1180, 0.22, { type: 'triangle', vol: 0.12, slideTo: 590 });
  }

  starPower(isPlayer) {
    if (!isPlayer) return;
    [659, 784, 988, 1319].forEach((f, i) => this.tone(f, 0.22, { type: 'triangle', vol: 0.15, delay: i * 0.09 }));
  }

  spinOut(isPlayer) {
    this.tone(isPlayer ? 720 : 540, 0.7, { type: 'sawtooth', vol: isPlayer ? 0.1 : 0.045, slideTo: 140 });
    this.noise(0.35, { vol: 0.08, from: 1200, to: 300 });
  }

  bump() {
    this.noise(0.12, { vol: 0.12, from: 300, to: 120 });
    this.tone(120, 0.14, { type: 'sine', vol: 0.16, slideTo: 60 });
  }

  lapChime(finalLap) {
    const notes = finalLap ? [784, 988, 1175, 1568] : [784, 1175];
    notes.forEach((f, i) => this.tone(f, 0.24, { type: 'triangle', vol: 0.15, delay: i * 0.1 }));
  }

  finishFanfare(won) {
    const notes = won ? [523, 659, 784, 1047, 784, 1047] : [523, 659, 784, 659];
    notes.forEach((f, i) => this.tone(f, 0.34, { type: 'triangle', vol: 0.17, delay: i * 0.15 }));
  }

  click() {
    this.tone(660, 0.07, { type: 'triangle', vol: 0.1 });
  }
}
