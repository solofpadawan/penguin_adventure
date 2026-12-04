/**
 * On-screen touch controls for phones / tablets (Penguin Adventure 3D).
 * Same UI family as the Hinotori / King's Valley II remakes (web/touch.js there):
 * a digital D-pad on the left, an action button on the right, small round buttons
 * (music panel, fullscreen), semi-transparent, painted in a reserved band below
 * the picture in portrait, or overlaid on the corners in landscape (this game is
 * a full-bleed 3D view, so there is no letterbox column).
 *
 * Shown on touch devices only: (pointer: coarse) at load, or after the first touch
 * (a laptop that also has a touch screen hides them again at the first real key
 * press). ?touch=1 forces them on, ?touch=0 off. Never on a plain desktop.
 *
 * Nothing here knows the game: every control only presses the same logical keys
 * the keyboard presses, through Input.set (OR-ed with the real keyboard).
 *   D-pad (digital, 8 directions)  Arrow keys   steer (←/→) and accelerate / brake (↑/↓)
 *   A      Space        jump / confirm / restart (same as the keyboard)
 *   B      KeyM         gun (only shown once the shop gun is owned, ROM E162)
 *   music  -            opens the bottom bar as a panel: MÚSICA ORIGINAL / REMASTER / REALISTA, SOM, TELA CHEIA
 *   fs     -            fullscreen (only if the browser has the API)
 *
 * Tap buttons stay down for at least 100 ms so a very short touch is never lost
 * between two 60 Hz ticks. Touches before the game has started (loader gate) press
 * nothing, so the tap that starts the game never also jumps. Multi-touch: every
 * finger owns one control, so steer + jump work together.
 */
export function installTouchControls(input) {
  const Q = new URLSearchParams(location.search), force = Q.get('touch');
  if (force === '0') return { shown: () => false };
  const coarse = !!(window.matchMedia && matchMedia('(pointer: coarse)').matches);
  let root = null, hintEl = null, shown = false, gunOn = false, owned = new Map(), rotateTimer = 0, rotatePort = false, hintHooked = false;
  const EL = {}, R = {}, HOLD = 100, pend = new Map(), pressT = new Map();
  const css = `
  #tc{position:fixed;left:0;top:0;right:0;bottom:0;z-index:6;pointer-events:none;touch-action:none;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent}
  #tc *{touch-action:none;-webkit-user-select:none;user-select:none}
  #tc .c{position:absolute;pointer-events:auto;opacity:.42;transition:opacity .08s,transform .08s;color:#dfe9ff}
  #tc .c.on{opacity:.88}
  #tc svg{width:100%;height:100%;display:block;overflow:visible}
  #tc .ring{fill:rgba(10,20,40,.55);stroke:rgba(190,210,255,.75);stroke-width:2}
  #tc .arrow{fill:rgba(190,210,255,.40)} #tc .arrow.on{fill:#fff}
  #tc .lbl{fill:#dfe9ff;font:bold 30px monospace;text-anchor:middle;dominant-baseline:central}
  #tc .ic{fill:none;stroke:#dfe9ff;stroke-width:2.4;stroke-linecap:round;stroke-linejoin:round}
  #tc .cross{fill:rgba(10,20,40,.55);stroke:rgba(190,210,255,.8);stroke-width:2.2;stroke-linejoin:round}
  #tc-rotate{position:absolute;left:50%;transform:translate(-50%,-100%);
    pointer-events:none;display:none;align-items:center;gap:6px;padding:5px 10px;border-radius:8px;
    background:rgba(10,20,40,.62);color:#dfe9ff;border:1px solid rgba(190,210,255,.45);
    font:bold 10px/1.25 monospace;letter-spacing:.03em;opacity:.9;white-space:nowrap;z-index:7;
    transition:opacity .45s ease}
  #tc-rotate svg{width:14px;height:14px;flex:none}
  #tc-rotate.is-faded{opacity:0}
  html.penguintouch #tc-rotate.port{display:flex}
  html.penguintouch,html.penguintouch body{touch-action:none;overscroll-behavior:none;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;overflow:hidden}
  html.penguintouch #hint{display:none}
  html.penguintouch #bar{display:none}
  html.penguintouch #bar.tcopen{display:flex;flex-wrap:wrap;justify-content:center;gap:8px;position:fixed;left:50%;top:50%;bottom:auto;transform:translate(-50%,-50%);
    max-width:min(92vw,520px);padding:12px;z-index:30;opacity:1!important;pointer-events:auto!important;background:rgba(0,0,20,.92);font-size:12px;white-space:normal}
  html.penguintouch #bar.tcopen button{padding:9px 12px;font-size:12px}
  html.penguintouch #bar.tcopen .hint,html.penguintouch #bar.tcopen .sep{display:none}
  html.penguintouch #bar.tcopen .lbl{flex-basis:100%;text-align:center;padding:0}`;
  const svg = (inner, vb = '0 0 100 100') => `<svg viewBox="${vb}">${inner}</svg>`;
  const RING = '<circle class="ring" cx="50" cy="50" r="48"/>';
  const DIGITAL_SVG =
    '<path class="cross" d="M40 6 h20 a6 6 0 0 1 6 6 v22 h22 a6 6 0 0 1 6 6 v20 a6 6 0 0 1 -6 6 h-22 v22 a6 6 0 0 1 -6 6 h-20 a6 6 0 0 1 -6 -6 v-22 h-22 a6 6 0 0 1 -6 -6 v-20 a6 6 0 0 1 6 -6 h22 v-22 a6 6 0 0 1 6 -6 z"/>' +
    '<path class="arrow" id="tc-up" d="M50 10 L61 24 H39 Z"/><path class="arrow" id="tc-down" d="M50 90 L61 76 H39 Z"/>' +
    '<path class="arrow" id="tc-left" d="M10 50 L24 39 V61 Z"/><path class="arrow" id="tc-right" d="M90 50 L76 39 V61 Z"/>';
  const KEYS = { 'tc-a': 'Space', 'tc-b': 'KeyM' };
  const ACT = new Set(['tc-opt', 'tc-fs']);
  const SMALL = ['tc-opt', 'tc-fs'];
  const started = () => !!(window.__started || (window.PA_LOADER && window.PA_LOADER.started));
  const vkey = (code, down) => { if (input && input.set) input.set(code, down); };

  function build() {
    if (root) return;
    const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    root = document.createElement('div'); root.id = 'tc'; document.body.appendChild(root);
    const mk = (id, html, cls) => { const d = document.createElement('div'); d.className = cls || 'c'; d.id = id; d.innerHTML = html; root.appendChild(d); EL[id] = d; return d; };
    mk('tc-dpad', svg(DIGITAL_SVG));
    mk('tc-a', svg(RING + '<text class="lbl" x="50" y="52">A</text>'));
    mk('tc-b', svg(RING + '<path d="M28 44 h36 v-6 h8 v14 h-18 l-4 16 h-12 l3 -16 h-13 z" fill="#ff6a6a" stroke="#dfe9ff" stroke-width="2"/><text class="lbl" x="72" y="74" style="font-size:20px">B</text>'));
    EL['tc-b'].style.display = 'none';
    mk('tc-opt', svg(RING + '<path class="ic" d="M42 66 V34 L66 28 V60" style="stroke-width:6"/><circle cx="36" cy="67" r="7" fill="#dfe9ff"/><circle cx="60" cy="61" r="7" fill="#dfe9ff"/>'));
    if (document.fullscreenEnabled || document.webkitFullscreenEnabled)
      mk('tc-fs', svg(RING + '<path class="ic" d="M30 42 V30 H42 M58 30 H70 V42 M70 58 V70 H58 M42 70 H30 V58" style="stroke-width:7"/>'));
    hintEl = document.createElement('div'); hintEl.id = 'tc-rotate';
    hintEl.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="8" y="2" width="8" height="14" rx="1.5"/><path d="M16 20h2a2 2 0 0 0 2-2v-7"/><path d="M20 9l2 2-2 2"/></svg><span></span>';
    root.appendChild(hintEl);
    EL['tc-a'].title = 'Pular';
    EL['tc-b'].title = 'Atirar';
    if (EL['tc-opt']) EL['tc-opt'].title = 'Música / som / tela cheia';
    if (EL['tc-fs']) EL['tc-fs'].title = 'Tela cheia';
    root.addEventListener('contextmenu', (e) => e.preventDefault());
    for (const ev of ['touchstart', 'touchmove', 'touchend', 'touchcancel']) addEventListener(ev, onTouch, { passive: false, capture: true });
    addEventListener('gesturestart', (e) => e.preventDefault(), { passive: false });
    document.addEventListener('dblclick', (e) => e.preventDefault());
    addEventListener('resize', layout);
    addEventListener('orientationchange', () => setTimeout(layout, 120));
    if (window.visualViewport) visualViewport.addEventListener('resize', layout);
  }

  function setShown(v) {
    shown = v; if (v) build(); if (!root) return;
    if (!v) { releaseAll(); closePanel(); }
    root.style.display = v ? '' : 'none';
    document.documentElement.classList.toggle('penguintouch', v);
    window.KV2_TOUCH_UI = v;
    textFor(v);
    dispatchEvent(new Event('resize'));
    layout();
  }

  // Title prompt: PUSH SPACE KEY on keyboards, TOUCH THE SCREEN with the on-screen pad (strings come from i18n.js)
  function textFor(v) {
    const o = document.getElementById('title-push-text');
    if (o && o.dataset.touch) o.textContent = v ? o.dataset.touch : o.dataset.key;
  }

  function place(id, cx, cy, d) {
    const e = EL[id]; if (!e) return;
    e.style.display = ''; e.style.width = e.style.height = d + 'px';
    e.style.left = (cx - d / 2) + 'px'; e.style.top = (cy - d / 2) + 'px';
    R[id] = { cx, cy, d, w: d, h: d, box: false };
  }
  function group(ids, cx, cy, small, maxw) {
    ids = ids.filter((id) => EL[id]);
    const g = 6, per = Math.max(1, Math.min(ids.length, Math.floor((maxw + g) / (small + g))));
    for (let r = 0; r * per < ids.length; r++) {
      const row = ids.slice(r * per, r * per + per), w = row.length * small + (row.length - 1) * g;
      row.forEach((id, i) => place(id, cx - w / 2 + small / 2 + i * (small + g), cy + r * (small + g), small));
    }
  }

  function gameReady() {
    return !!(window.__started || (window.PA_LOADER && window.PA_LOADER.started));
  }
  function hookRotateStart() {
    if (hintHooked) return;
    hintHooked = true;
    try {
      if (window.PA_LOADER && window.PA_LOADER.onStart) {
        window.PA_LOADER.onStart(() => { rotatePort = false; if (shown) layout(); });
      }
    } catch (e) { /* ignore */ }
  }
  function syncRotateHint(port) {
    if (!hintEl) return;
    hookRotateStart();
    hintEl.classList.toggle('port', port);
    if (!port) {
      window.clearTimeout(rotateTimer);
      hintEl.classList.remove('is-faded', 'port');
      rotatePort = false;
      return;
    }
    // Don't spend the 4 s during the loader: start the clock when the game is on screen.
    if (!gameReady()) {
      hintEl.classList.remove('is-faded');
      return;
    }
    if (!rotatePort) {
      hintEl.classList.remove('is-faded');
      window.clearTimeout(rotateTimer);
      rotateTimer = window.setTimeout(() => hintEl.classList.add('is-faded'), 4000);
      rotatePort = true;
    }
  }

  function layout() {
    if (!root || !shown) return;
    const vw = document.documentElement.clientWidth || innerWidth;
    const vh = document.documentElement.clientHeight || innerHeight;
    const safeL = 0, safeR = 0, safeB = 0, safeT = 0; // insets are applied via CSS on the rotate hint / HUD
    const m = 14 + Math.max(safeL, safeR, 0);
    const small = Math.max(32, Math.min(44, Math.min(vw, vh) * 0.095));
    const land = vw > vh * 1.02;
    for (const id in R) delete R[id];
    if (EL['tc-b'] && !gunOn) EL['tc-b'].style.display = 'none';
    const en = !/^pt/i.test(navigator.language || 'pt-BR');
    if (hintEl) hintEl.querySelector('span').textContent = en
      ? 'Rotate your device to landscape'
      : 'Vire o aparelho para a horizontal';
    syncRotateHint(!land);

    let D, A, cxL, cyP;
    if (land) {
      // full-bleed 3D view: overlay the lower / upper corners (Hinotori "column too narrow" path)
      D = Math.max(96, Math.min(vh * 0.42, vw * 0.28, 170));
      A = Math.min(D * 0.72, 108);
      cyP = vh - m - D / 2 - 6 - (window.visualViewport ? 0 : 0);
      cxL = m + D / 2;
      place('tc-dpad', cxL, cyP, D);
      place('tc-a', vw - m - A / 2, vh - m - A / 2, A);
      if (gunOn) place('tc-b', vw - m - A * 1.55, vh - m - A * 1.25, A * 0.78);
      const top = m + small / 2 + 2 + safeT;
      const ids = SMALL.filter((id) => EL[id]);
      const lw = ids.length * small + (ids.length - 1) * 6;
      group(ids, vw - m - lw / 2, top, small, lw + 2);
    } else {
      // portrait: 3D view is a KV2 256×212 slab at the top (main.js); controls sit just under it, not at the bottom
      const canvas = document.getElementById('canvas');
      const vBottom = canvas ? canvas.getBoundingClientRect().bottom : Math.round(vw * 212 / 256);
      const top = vBottom + 6;
      const free = Math.max(0, vh - top);
      D = Math.min(vw * 0.48, Math.max(96, Math.min((free - small - 24) * 0.9, 200)));
      A = Math.min(D * 0.7, 112);
      const row = top + small / 2 + 8;
      group(SMALL, vw / 2, row, small, vw - 2 * m);
      const body = row + small / 2 + 10;
      const cy = body + D / 2;
      place('tc-dpad', m + D / 2 + 4, Math.min(cy, vh - m - D / 2), D);
      place('tc-a', vw - m - A / 2 - 4, Math.min(cy + A * 0.08, vh - m - A / 2), A);
      if (gunOn) place('tc-b', vw - m - A * 1.6, Math.min(cy - A * 0.55, vh - m - A * 1.4), A * 0.74);
      if (hintEl) hintEl.style.top = (vBottom - 10) + 'px';
    }
    window.PENGUIN_TOUCH = { on: true, land, rects: { ...R }, vw, vh };
  }

  function hit(x, y) {
    let best = null, bd = 1e9;
    for (const id in R) {
      const r = R[id], dx = x - r.cx, dy = y - r.cy, d = Math.hypot(dx, dy);
      const lim = (r.d / 2) * (id === 'tc-dpad' ? 1.22 : 1.12);
      if (d <= lim && d < bd) { best = id; bd = d; }
    }
    return best;
  }

  const DIRS = { left: 'ArrowLeft', right: 'ArrowRight', up: 'ArrowUp', down: 'ArrowDown' };
  const held = { left: false, right: false, up: false, down: false };
  function dpadUpdate() {
    const r = R['tc-dpad']; let nx = 0, ny = 0, on = false;
    if (r) for (const [, o] of owned) if (o.id === 'tc-dpad') {
      const un = r.d * 0.3, dx = (o.x - r.cx) / un, dy = (o.y - r.cy) / un, m = Math.hypot(dx, dy), k = m > 1 ? 1 / m : 1;
      nx = dx * k; ny = dy * k; on = true; break;
    }
    const dead = 0.28, want = { left: on && nx < -dead, right: on && nx > dead, up: on && ny < -dead, down: on && ny > dead };
    for (const k in want) if (want[k] !== held[k]) { held[k] = want[k]; vkey(DIRS[k], want[k]); }
    for (const k in want) { const a = document.getElementById('tc-' + k); if (a) a.classList.toggle('on', want[k]); }
    if (EL['tc-dpad']) EL['tc-dpad'].classList.toggle('on', on);
  }

  function pressKey(id) {
    const k = KEYS[id]; if (!k) return;
    const p = pend.get(id); if (p) { clearTimeout(p.t); pend.delete(id); }
    vkey(k, true); EL[id].classList.add('on'); pressT.set(id, performance.now());
  }
  function releaseKey(id) {
    const k = KEYS[id]; if (!k) return;
    const dt = performance.now() - (pressT.get(id) || 0);
    const fin = () => { pend.delete(id); vkey(k, false); if (EL[id]) EL[id].classList.remove('on'); };
    if (dt >= HOLD) fin(); else { const p = pend.get(id); if (p) clearTimeout(p.t); pend.set(id, { t: setTimeout(fin, HOLD - dt) }); }
  }
  function release(o) {
    const id = o.id; if (!id) return;
    if (id === 'tc-dpad') return;
    if (id === 'tc-fs') toggleFS();
    else if (id === 'tc-opt') togglePanel();
    else releaseKey(id);
    if (ACT.has(id) && EL[id]) EL[id].classList.remove('on');
  }
  function releaseAll() {
    owned.clear(); dpadUpdate();
    for (const id in KEYS) {
      const p = pend.get(id); if (p) { clearTimeout(p.t); pend.delete(id); }
      if (EL[id]) { vkey(KEYS[id], false); EL[id].classList.remove('on'); }
    }
  }

  function toggleFS() {
    const d = document, de = d.documentElement;
    if (d.fullscreenElement || d.webkitFullscreenElement) (d.exitFullscreen || d.webkitExitFullscreen).call(d);
    else { const f = de.requestFullscreen || de.webkitRequestFullscreen; if (f) { const p = f.call(de); if (p && p.catch) p.catch(() => {}); } }
  }
  function togglePanel() { const b = document.getElementById('bar'); if (b) b.classList.toggle('tcopen'); }
  function closePanel() { const b = document.getElementById('bar'); if (b) b.classList.remove('tcopen'); }

  function gesture() {
    try { if (window.PA_LOADER && !window.PA_LOADER.started && !window.PA_LOADER._pending && window.PA_LOADER.startNow) window.PA_LOADER.startNow('touch'); } catch (e) { /* ignore */ }
    try { if (window.AudioEngine && window.AudioEngine.unlock) window.AudioEngine.unlock(); } catch (e) { /* ignore */ }
  }

  function onTouch(e) {
    if (!shown) { if (e.type === 'touchstart') setShown(true); else return; }
    if (e.type === 'touchend' || e.type === 'touchcancel') gesture();
    const up = started();
    let mine = false;
    for (const t of e.changedTouches) {
      if (e.type === 'touchstart') {
        const id = hit(t.clientX, t.clientY); if (!id) { outside(t); continue; } mine = true;
        if (!up) continue;
        owned.set(t.identifier, { id, x: t.clientX, y: t.clientY });
        if (id === 'tc-dpad') dpadUpdate();
        else if (ACT.has(id)) EL[id].classList.add('on');
        else pressKey(id);
      } else if (e.type === 'touchmove') {
        const o = owned.get(t.identifier); if (!o) continue; mine = true; o.x = t.clientX; o.y = t.clientY; if (o.id === 'tc-dpad') dpadUpdate();
      } else {
        const o = owned.get(t.identifier); if (!o) continue; mine = true; owned.delete(t.identifier);
        if (o.id === 'tc-dpad') dpadUpdate();
        else if (e.type === 'touchcancel' && ACT.has(o.id)) EL[o.id] && EL[o.id].classList.remove('on');
        else release(o);
      }
    }
    if (e.type === 'touchmove' || mine || e.touches.length > 1) { if (e.cancelable) e.preventDefault(); }
    if (e.type === 'touchcancel') releaseAll();
  }
  function outside(t) {
    const bar = document.getElementById('bar');
    if (bar && bar.classList.contains('tcopen') && !bar.contains(document.elementFromPoint(t.clientX, t.clientY))) closePanel();
  }

  if (force === '1' || coarse) {
    const go = () => setShown(true);
    if (document.body) go(); else addEventListener('DOMContentLoaded', go);
  } else addEventListener('touchstart', () => { if (!shown) setShown(true); }, { passive: true, capture: true, once: false });
  if (force !== '1' && !coarse) addEventListener('keydown', (e) => { if (e.isTrusted && shown) setShown(false); });

  function setGun(on) {
    on = !!on;
    if (on === gunOn) return;
    gunOn = on;
    if (!on && EL['tc-b']) { releaseKey('tc-b'); EL['tc-b'].style.display = 'none'; }
    layout();
  }
  window.PENGUIN_TOUCH_API = { show: () => setShown(true), hide: () => setShown(false), layout, shown: () => shown, setGun };
  return window.PENGUIN_TOUCH_API;
}
