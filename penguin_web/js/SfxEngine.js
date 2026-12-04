/*
 * SfxEngine — original MSX1 Penguin Adventure sound effects (AY-3-8910 PSG, captured from the ROM in openMSX;
 * see assets/sfx/manifest.json and work/sfx/extract_sfx.py).
 *
 * Tiny 16-bit mono WAVs (22.05 kHz, no encoder delay) decoded into AudioBuffers during the loading screen, so an
 * effect starts on the exact frame it is triggered. Own AudioContext, resumed by the start gesture (loader.onStart).
 * Follows the SOM mute of js/AudioEngine.js (AudioBar button / M key).
 *
 *   SfxEngine.load(onProgress?) -> Promise     onProgress(fraction, detail)
 *   SfxEngine.unlock()
 *   SfxEngine.play(name, { gain })            jump · stumble · fall · fish · capsule · capsule_cycle · time_low ·
 *                                              clear · time_over · warp · shop · yellow_pick · yellow_warn · cyan_land · green ·
 *                                              shop_enter · shop_fall · warp_fall · warp_ladder · warp_grab · shop_cursor · shop_buy · shop_refuse · shop_exit_good/grim · shop_climb · gun · bell  (climb reuses 'jump', like the ROM; yellow invincibility music lives in AudioEngine.playPower)
 *   SfxEngine.stopAll() · setMuted(b) · muted · ready · names · log (last plays, for tests)
 */
const NAMES = ['jump', 'stumble', 'fall', 'fish', 'capsule', 'capsule_cycle', 'time_low', 'clear', 'time_over', 'warp', 'shop', 'yellow_pick', 'yellow_warn', 'cyan_land', 'green',
  'shop_enter', 'shop_fall', 'warp_fall', 'warp_ladder', 'warp_grab', 'shop_cursor', 'shop_buy', 'shop_refuse', 'shop_exit_good', 'shop_exit_grim', 'shop_climb', 'gun', 'bell'];
// MSX balance: effects replace one of the three PSG voices, so they sit a bit above the music; jingles play alone.
const GAIN = { jump: 0.62, stumble: 0.6, fall: 0.66, fish: 0.66, capsule: 0.66, capsule_cycle: 0.5, time_low: 0.55, clear: 0.8, time_over: 0.8, warp: 0.8, shop: 0.7, yellow_pick: 0.66, yellow_warn: 0.55, cyan_land: 0.7, green: 0.66,
  shop_enter: 0.75, shop_fall: 0.66, warp_fall: 0.66, warp_ladder: 0.75, warp_grab: 0.75, shop_cursor: 0.55, shop_buy: 0.66, shop_refuse: 0.66, shop_exit_good: 0.75, shop_exit_grim: 0.75, shop_climb: 0.66, gun: 0.62, bell: 0.7 };
const EXCLUSIVE = new Set(['clear', 'time_over', 'warp', 'shop', 'shop_enter', 'shop_exit_good', 'shop_exit_grim', 'warp_ladder']); // jingles stop every other effect

const state = { ctx: null, out: null, buffers: {}, ready: false, loading: null, muted: false, voices: new Map(), log: [], seq: 0 };

function ctx() {
  if (state.ctx) return state.ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) throw new Error('Web Audio indisponível');
  state.ctx = new AC({ latencyHint: 'interactive' });
  // gentle safety limiter: effects never clip even when they overlap
  const lim = state.ctx.createDynamicsCompressor();
  lim.threshold.value = -3;
  lim.knee.value = 0;
  lim.ratio.value = 20;
  lim.attack.value = 0.001;
  lim.release.value = 0.08;
  state.out = state.ctx.createGain();
  state.out.gain.value = state.muted ? 0 : 1;
  state.out.connect(lim);
  lim.connect(state.ctx.destination);
  return state.ctx;
}

async function load(onProgress) {
  if (state.ready) return;
  if (state.loading) return state.loading;
  state.loading = (async () => {
    const c = ctx();
    let done = 0;
    await Promise.all(
      NAMES.map(async (name) => {
        // Version the URL from the build meta so an updated wav (e.g. warp_ladder with the mid-phrase muted)
        // is not kept forever by force-cache — import.meta.url's ?v= does not carry over to the asset path.
        const url = new URL(`../assets/sfx/${name}.wav`, import.meta.url);
        const build = (document.querySelector('meta[name="build"]') || {}).content;
        if (build) url.searchParams.set('v', build);
        const res = await fetch(url.href, { cache: 'force-cache' });
        if (!res.ok) throw new Error(`sfx ${name}: HTTP ${res.status}`);
        const raw = await res.arrayBuffer();
        state.buffers[name] = await new Promise((ok, no) => {
          const p = c.decodeAudioData(raw, ok, no);
          if (p && p.then) p.then(ok, no);
        });
        done++;
        if (onProgress) onProgress(done / NAMES.length, `${name}.wav`);
      }),
    );
    state.ready = true;
  })();
  try {
    await state.loading;
  } catch (e) {
    state.loading = null;
    throw e;
  }
}

function unlock() {
  const c = ctx();
  if (c.state === 'suspended') return c.resume().catch(() => {});
  return Promise.resolve();
}

function stop(name, at, { immediate = false } = {}) {
  const v = state.voices.get(name);
  if (!v) return;
  try {
    if (immediate) {
      v.g.gain.cancelScheduledValues(at);
      v.g.gain.setValueAtTime(0, at);
      v.src.stop(at);
    } else {
      v.g.gain.setTargetAtTime(0, at, 0.006);
      v.src.stop(at + 0.03);
    }
  } catch (e) {
    /* already stopped */
  }
  state.voices.delete(name);
}

function stopAll() {
  if (!state.ctx) return;
  const t = state.ctx.currentTime;
  for (const name of [...state.voices.keys()]) stop(name, t);
}

function play(name, { gain = 1, maxSec } = {}) {
  const entry = { seq: ++state.seq, name, t: performance.now(), played: false, muted: state.muted, maxSec: maxSec ?? null };
  state.log.push(entry);
  if (state.log.length > 64) state.log.shift();
  const buf = state.buffers[name];
  if (!buf || !state.ctx) return false;
  if (state.ctx.state === 'suspended') state.ctx.resume().catch(() => {});
  const t = state.ctx.currentTime;
  if (EXCLUSIVE.has(name)) stopAll();
  else stop(name, t); // a re-trigger restarts the effect, like the single PSG effect channel
  const src = state.ctx.createBufferSource();
  src.buffer = buf;
  const g = state.ctx.createGain();
  g.gain.value = (GAIN[name] ?? 0.6) * gain;
  src.connect(g).connect(state.out);
  src.start(t);
  // Cut a cue before a later baked segment (e.g. shop_enter's 0x1F at 1.60 s).
  if (maxSec > 0) {
    try { src.stop(t + maxSec); } catch (e) { /* already stopped */ }
    entry.stopAt = t + maxSec;
  }
  const v = { src, g };
  state.voices.set(name, v);
  src.onended = () => {
    if (state.voices.get(name) === v) state.voices.delete(name);
  };
  entry.played = true;
  return true;
}

function setMuted(m) {
  state.muted = !!m;
  if (state.out) state.out.gain.value = state.muted ? 0 : 1;
  return state.muted;
}

export const SfxEngine = {
  load,
  unlock,
  play,
  stop: (name, opts) => state.ctx && stop(name, state.ctx.currentTime, opts),
  stopAll,
  setMuted,
  names: NAMES,
  get ready() {
    return state.ready;
  },
  get muted() {
    return state.muted;
  },
  get log() {
    return state.log;
  },
  /** total number of play() calls so far (log keeps only the last 64) */
  get count() {
    return state.seq;
  },
  get active() {
    return [...state.voices.keys()];
  },
  get outputGain() {
    return state.out ? state.out.gain.value : null;
  },
  get contextState() {
    return state.ctx ? state.ctx.state : 'none';
  },
  /** Follow the music engine's SOM toggle (AudioBar / M key). */
  linkMute(AE) {
    if (!AE) return;
    setMuted(AE.muted);
    AE.on('mute', (m) => setMuted(m));
  },
};
window.SfxEngine = SfxEngine;
