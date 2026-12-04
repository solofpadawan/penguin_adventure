/*
 * PAM-9 — startup loader (King's Valley 2 web-remaster style).
 *
 * Real progress of every component, then a start gate: Space, Xbox X (buttons[2]), or a touch on a touch device.
 * Tasks are rows in #loader-list; each has a weight that feeds the global bar.
 *
 * Hook for other modules (e.g. the upcoming js/AudioEngine.js, PAM-10):
 *   import { loader } from './Loader.js';           // or window.PA_LOADER
 *   const t = loader.task('audio', 'Trilha sonora (AudioEngine)', 2);   // shows the reserved "audio" slot
 *   t.progress(0.5); ... t.done();                  // or: loader.track('audio', label, promise, weight)
 * Register BEFORE the boot seals the list (synchronously while main.js / AudioEngine.js are imported);
 * the gate only opens once every registered task is done.
 *   loader.onStart((source) => audioCtx.resume());   // runs inside the start Space / pad X / touch gesture
 */

class Task {
  constructor(owner, id, label, weight) {
    this.owner = owner;
    this.id = id;
    this.label = label;
    this.weight = weight;
    this.frac = 0;
    this.state = 'pending'; // pending | loading | done | error
    this.detail = '';
    this._resolve = null;
    this.promise = new Promise((r) => (this._resolve = r));
    this.row = owner._row(this);
  }

  progress(frac, detail) {
    if (this.state === 'done' || this.state === 'error') return this;
    this.state = 'loading';
    this.frac = Math.max(this.frac, Math.min(1, frac));
    if (detail != null) this.detail = detail;
    this.owner._paint(this);
    return this;
  }

  start(detail) {
    return this.progress(this.frac, detail);
  }

  done(detail) {
    if (this.state === 'done') return this;
    this.state = 'done';
    this.frac = 1;
    if (detail != null) this.detail = detail;
    this.owner._paint(this);
    this._resolve();
    return this;
  }

  fail(err) {
    this.state = 'error';
    this.detail = (err && err.message) || String(err);
    this.owner._paint(this);
    this.owner._fail(this, err);
    return this;
  }
}

class Loader {
  constructor() {
    this.tasks = new Map();
    this.sealed = false;
    this.ready = false;
    this.started = false;
    this._startCbs = [];
    this.el = {
      root: document.getElementById('loader'),
      list: document.getElementById('loader-list'),
      fill: document.getElementById('loader-fill'),
      pct: document.getElementById('loader-pct'),
      status: document.getElementById('loader-status'),
      prompt: document.getElementById('loader-prompt'),
    };
    this.t0 = performance.now();
  }

  /** Get or create a task row. Rows already present in the HTML (data-task="id") keep their order. */
  task(id, label, weight = 1) {
    let t = this.tasks.get(id);
    if (!t) {
      t = new Task(this, id, label, weight);
      this.tasks.set(id, t);
      this._paintTotal();
    }
    return t;
  }

  track(id, label, promise, weight = 1) {
    const t = this.task(id, label, weight).start();
    Promise.resolve(promise).then(() => t.done(), (e) => t.fail(e));
    return t;
  }

  _row(task) {
    if (!this.el.list) return null;
    let row = this.el.list.querySelector(`[data-task="${task.id}"]`);
    if (!row) {
      row = document.createElement('li');
      row.dataset.task = task.id;
      this.el.list.appendChild(row);
    }
    if (!row.querySelector('.label')) row.innerHTML = '<span class="mark">·</span><span class="label"></span><span class="detail"></span>';
    row.hidden = false;
    row.querySelector('.label').textContent = task.label;
    return row;
  }

  _paint(task) {
    const row = task.row;
    if (row) {
      row.className = task.state;
      row.querySelector('.mark').textContent = task.state === 'done' ? '✔' : task.state === 'error' ? '✖' : task.state === 'loading' ? '▸' : '·';
      row.querySelector('.detail').textContent =
        task.state === 'done' ? task.detail || 'OK' : task.state === 'error' ? task.detail : task.detail || (task.frac > 0 ? `${Math.round(task.frac * 100)}%` : '');
    }
    if (task.state === 'loading' && this.el.status) this.el.status.textContent = `Carregando ${task.label}…`;
    this._paintTotal();
  }

  get fraction() {
    let w = 0;
    let d = 0;
    for (const t of this.tasks.values()) {
      w += t.weight;
      d += t.weight * t.frac;
    }
    return w ? d / w : 0;
  }

  _paintTotal() {
    const p = this.fraction;
    if (this.el.fill) this.el.fill.style.width = `${(p * 100).toFixed(1)}%`;
    if (this.el.pct) this.el.pct.textContent = `${Math.floor(p * 100 + 1e-6)}%`;
  }

  _fail(task, err) {
    console.error(`[loader] ${task.id}:`, err);
    if (this.el.status) {
      this.el.status.textContent = `Falha ao carregar ${task.label}. Recarregue a página (Ctrl+F5).`;
      this.el.status.classList.add('error');
    }
  }

  /** Resolve when every task registered so far (and any added meanwhile) is done. */
  async allDone() {
    for (;;) {
      const pending = [...this.tasks.values()].filter((t) => t.state !== 'done');
      if (!pending.length) return;
      await Promise.all(pending.map((t) => t.promise));
    }
  }

  /** Run cb(source) inside the player's start gesture (e.g. AudioContext.resume()). */
  /** fn(source) runs synchronously inside the start gesture; the game starts when the promise it returns settles. */
  beforeStart(fn) { this._pre = fn; }

  onStart(cb) {
    if (this.started) cb('late');
    else this._startCbs.push(cb);
  }

  /** Everything loaded + compiled: show 100% and the PUSH SPACE prompt; resolve on Space, pad X, or touch. */
  showReady({ autostart = false } = {}) {
    this.ready = true;
    this._paintTotal();
    const secs = ((performance.now() - this.t0) / 1000).toFixed(1);
    if (this.el.root) this.el.root.classList.add('ready');
    if (this.el.status) this.el.status.textContent = `Tudo pronto em ${secs} s — ${this.tasks.size} componentes carregados.`;
    return new Promise((resolve) => {
      const go = (source) => {
        if (this.started || this._pending) return;
        if (this._pre) {
          // start gesture accepted: run the intro sequence (blink + jingle + stage map) first, then really start
          this._pending = true;
          cleanup();
          let p;
          try { p = this._pre(source); } catch (e) { console.error(e); }
          Promise.resolve(p).catch((e) => console.error(e)).then(() => realGo(source));
          return;
        }
        realGo(source);
      };
      const realGo = (source) => {
        if (this.started) return;
        this.started = true;
        cleanup();
        if (this.el.root) {
          this.el.root.classList.add('leaving');
          window.setTimeout(() => this.el.root && this.el.root.classList.add('gone'), 650);
        }
        for (const cb of this._startCbs) {
          try {
            cb(source);
          } catch (e) {
            console.error(e);
          }
        }
        resolve(source);
      };
      this.startNow = go;
      const onKey = (e) => {
        if (window.__splashOn) return;
        if (e.repeat) return;
        // title starts only with Space (not Enter, not a click, not other keys)
        if (e.code !== 'Space' && e.key !== ' ' && e.key !== 'Spacebar') return;
        if (e.ctrlKey || e.altKey || e.metaKey) return;
        e.preventDefault();
        go('keyboard');
      };
      const onPointer = (e) => {
        if (window.__splashOn) return;
        if (e.target && e.target.closest && e.target.closest('#bar')) return; // bottom bar never starts the game
        // mouse (and pen on a fine pointer) must not start; touch, or any pointer on a coarse/touch device, may
        const touchish = e.pointerType === 'touch' || !!(window.matchMedia && matchMedia('(pointer: coarse)').matches);
        if (!touchish) return;
        if (e.cancelable) e.preventDefault();
        if (e.stopPropagation) e.stopPropagation();
        go('pointer');
      };
      let raf = 0;
      const known = new Map();
      const poll = () => {
        raf = requestAnimationFrame(poll);
        const pads = navigator.getGamepads ? navigator.getGamepads() : [];
        for (const pad of pads) {
          if (!pad) continue;
          // Xbox X / Standard Gamepad buttons[2], rising edge only (ignore a button already held when the pad appears)
          const b = pad.buttons[2];
          const pressedNow = !!(b && (b.pressed || b.value > 0.5));
          const was = known.get(pad.index);
          known.set(pad.index, pressedNow);
          if (was === false && pressedNow && !window.__splashOn) go(`gamepad:${pad.id}`);
        }
      };
      const cleanup = () => {
        window.removeEventListener('keydown', onKey, true);
        window.removeEventListener('pointerdown', onPointer, true);
        cancelAnimationFrame(raf);
      };
      window.addEventListener('keydown', onKey, true);
      window.addEventListener('pointerdown', onPointer, true);
      poll();
      if (autostart) go('autostart');
    });
  }
}

export const loader = new Loader();
window.PA_LOADER = loader;
