const TRACKED = new Set([
  'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown',
  'KeyA', 'KeyD', 'KeyW', 'KeyS',
  'Space', 'Enter', 'KeyR', 'KeyM',
]);

// Standard-mapping gamepad → the same logical keys (virtual codes, OR-ed with the keyboard).
//   D-pad / left stick: steer + accelerate/brake · A (0): jump/confirm · B (1) or X (2): gun · Start (9): enter
const GP_DEAD = 0.45;

/**
 * Keyboard (+ gamepad) state + edge-triggered presses. The game logic runs on a fixed 60 Hz
 * tick (like the MSX VBlank), so presses are queued and consumed per tick with
 * `takePress(name)` — e.g. the jump only starts on a NEW Space press, as in the ROM.
 * Press names: jump · down · up · left · right · enter · restart · gun.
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
    this.gamepad = false;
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
      case 'Space': case 'GP_A': return 'jump';
      case 'ArrowDown': case 'KeyS': case 'GP_Down': return 'down';
      case 'ArrowUp': case 'KeyW': case 'GP_Up': return 'up';
      case 'ArrowLeft': case 'KeyA': case 'GP_Left': return 'left';
      case 'ArrowRight': case 'KeyD': case 'GP_Right': return 'right';
      case 'Enter': case 'GP_Start': return 'enter';
      case 'KeyR': return 'restart';
      case 'KeyM': case 'GP_B': return 'gun';
      default: return null;
    }
  }

  /** Level + edge, same as a real key (touch pad / gamepad / tests). OR-ed with the keyboard. */
  set(code, down) {
    if (down && !this.keys[code]) {
      const name = Input.nameOf(code);
      if (name) this.presses.add(name);
    }
    this.keys[code] = !!down;
  }

  /** Poll the first connected gamepad (call once per logic tick). */
  pollGamepad() {
    const pads = (typeof navigator !== 'undefined' && navigator.getGamepads) ? navigator.getGamepads() : null;
    let gp = null;
    if (pads) for (const p of pads) if (p && p.connected) { gp = p; break; }
    if (!gp) {
      if (this.gamepad) {
        for (const c of ['GP_Left', 'GP_Right', 'GP_Up', 'GP_Down', 'GP_A', 'GP_B', 'GP_Start']) this.keys[c] = false;
        this.gamepad = false;
      }
      return;
    }
    this.gamepad = true;
    const b = (i) => !!(gp.buttons[i] && (gp.buttons[i].pressed || gp.buttons[i].value > 0.5));
    const ax = gp.axes[0] || 0, ay = gp.axes[1] || 0;
    this.set('GP_Left', b(14) || ax < -GP_DEAD);
    this.set('GP_Right', b(15) || ax > GP_DEAD);
    this.set('GP_Up', b(12) || ay < -GP_DEAD);
    this.set('GP_Down', b(13) || ay > GP_DEAD);
    this.set('GP_A', b(0));
    this.set('GP_B', b(1) || b(2));
    this.set('GP_Start', b(9));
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
    return !!(this.keys.ArrowLeft || this.keys.KeyA || this.keys.GP_Left);
  }

  get right() {
    return !!(this.keys.ArrowRight || this.keys.KeyD || this.keys.GP_Right);
  }

  get up() {
    return !!(this.keys.ArrowUp || this.keys.KeyW || this.keys.GP_Up);
  }

  get down() {
    return !!(this.keys.ArrowDown || this.keys.KeyS || this.keys.GP_Down);
  }

  get jump() {
    return !!(this.keys.Space || this.keys.GP_A);
  }
}
