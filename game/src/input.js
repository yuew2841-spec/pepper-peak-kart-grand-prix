// input.js — keyboard and mouse. WASD / arrows drive, Shift or Space drifts,
// E / F / Ctrl or a mouse click uses the held item, P or Esc pauses, R restarts,
// T resets a stuck kart to the road, M mutes. Clicks are queued with canvas-space
// coordinates so menus can hit-test their buttons.

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.pressed = new Set();   // edge-triggered, cleared each frame by the game
    this.clicks = [];           // {x, y} in canvas coordinates
    this.mouse = { x: 0, y: 0 };

    window.addEventListener('keydown', (e) => {
      const key = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) e.preventDefault();
      if (!e.repeat) this.pressed.add(key);
      this.keys.add(key);
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.key.toLowerCase());
    });
    window.addEventListener('blur', () => this.keys.clear());

    canvas.addEventListener('pointermove', (e) => {
      this.mouse = this.toCanvas(e);
    });
    canvas.addEventListener('pointerdown', (e) => {
      this.clicks.push(this.toCanvas(e));
    });
  }

  toCanvas(e) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) * (this.canvas.width / rect.width),
      y: (e.clientY - rect.top) * (this.canvas.height / rect.height),
    };
  }

  down(...keys) {
    return keys.some((k) => this.keys.has(k));
  }

  wasPressed(...keys) {
    return keys.some((k) => this.pressed.has(k));
  }

  /** The player's driving input for physics.stepKart. */
  drivingInput() {
    const steer =
      (this.down('a', 'arrowleft') ? -1 : 0) + (this.down('d', 'arrowright') ? 1 : 0);
    return {
      throttle: this.down('w', 'arrowup'),
      brake: this.down('s', 'arrowdown'),
      steer,
      drift: this.down('shift', ' '),
    };
  }

  /** Call at the end of each frame to clear edge triggers and clicks. */
  endFrame() {
    this.pressed.clear();
    this.clicks.length = 0;
  }
}
