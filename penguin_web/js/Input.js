const TRACKED = new Set([
  'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown',
  'KeyA', 'KeyD', 'KeyW', 'KeyS',
  'Space', 'Enter', 'KeyR',
]);

/**
 * Keyboard state + edge-triggered presses. The game logic runs on a fixed 60 Hz
 * tick (like the MSX VBlank), so presses are queued and consumed per tick with
 * `takePress(name)` — e.g. the jump only starts on a NEW Space press, as in the ROM.
 */
export class Input {
  constructor(target = window) {
    this.keys = Object.create(null);
    this.presses = new Set();
    this._onDown = (event) => this._set(event, true);
    this._onUp = (event) => this._set(event, false);
    this._onBlur = () => {
      this.keys = Object.create(null);
    };
    target.addEventListener('keydown', this._onDown);
    target.addEventListener('keyup', this._onUp);
    window.addEventListener('blur', this._onBlur);
  }

  _set(event, pressed) {
    const code = event.code;
    if (!TRACKED.has(code)) return;
    if (pressed && !this.keys[code] && !event.repeat) {
      const name = Input.nameOf(code);
      if (name) this.presses.add(name);
    }
    this.keys[code] = pressed;
    event.preventDefault();
  }

  static nameOf(code) {
    switch (code) {
      case 'Space': return 'jump';
      case 'ArrowDown': case 'KeyS': return 'down';
      case 'ArrowUp': case 'KeyW': return 'up';
      case 'Enter': return 'enter';
      case 'KeyR': return 'restart';
      default: return null;
    }
  }

  /** Level + edge, same as a real key (touch pad / tests). OR-ed with the keyboard. */
  set(code, down) {
    if (down && !this.keys[code]) {
      const name = Input.nameOf(code);
      if (name) this.presses.add(name);
    }
    this.keys[code] = !!down;
  }

  /** Simulated press (touch buttons / tests). */
  press(name) {
    this.presses.add(name);
  }

  takePress(name) {
    if (!this.presses.has(name)) return false;
    this.presses.delete(name);
    return true;
  }

  clearPresses() {
    this.presses.clear();
  }

  get left() {
    return !!(this.keys.ArrowLeft || this.keys.KeyA);
  }

  get right() {
    return !!(this.keys.ArrowRight || this.keys.KeyD);
  }

  get up() {
    return !!(this.keys.ArrowUp || this.keys.KeyW);
  }

  get down() {
    return !!(this.keys.ArrowDown || this.keys.KeyS);
  }

  get jump() {
    return !!this.keys.Space;
  }
}
