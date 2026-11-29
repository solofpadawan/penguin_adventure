// Penguin Adventure audio engine.
// Preloads Stage 1 Forest in three modes (Original MSX PSG / Remaster Mega Drive FM / Realistic Suno),
// unlocks Web Audio on the first user gesture, loops the exact ROM loop
// point with AudioBufferSourceNode (zero gap), and crossfades instantly
// between 'psg', 'fm' and 'suno' while keeping musical position in sync.
//
// Public surface:
//   AudioEngine.load(baseUrl?)  -> Promise
//   AudioEngine.unlock()        -> Promise  (also called automatically)
//   AudioEngine.play()          // start (or resume) from the beginning
//   AudioEngine.playPower() / stopPower(fadeSec=0.25)  yellow-heart music (same in every mode; no-op if the files are missing)
//   AudioEngine.playShop('good'|'grim') / stopShop(fadeSec)  barter-room music (ROM 0x6B / 0x6E PSG capture, all modes)
//   AudioEngine.setTrack('psg'|'fm'|'suno')
//   AudioEngine.setMuted(boolean)
//   AudioEngine.toggleMuted()
//   AudioEngine.stop()
//   AudioEngine.seek(seconds)
//   AudioEngine.position()      // current musical time in seconds
//   getters: ready, track, muted, playing, loopStart, loopEnd
//
// Default track is 'suno' (REALISTA), persisted as 'penguin-audio-track-v2'.
// 'fm' (REMASTER) is the Mega Drive YM2612 + SN76489 version (synth lead, alg 5); it shares the PSG loop (22.4 s -> 71.967 s).
// A saved 'remaster' maps to 'fm'; a saved 'mod' (old tracker version) falls back to 'suno'.
// Mute persisted as 'penguin-audio-muted'.

(function (global) {
  const DEFAULT_MANIFEST = 'assets/audio/manifest.json';
  const STORAGE_TRACK = 'penguin-audio-track-v2';
  const TRACKS = ['psg', 'fm', 'suno'];
  const ALIASES = { original: 'psg', psg: 'psg', remaster: 'fm', fm: 'fm', ym2612: 'fm', megadrive: 'fm', mod: 'suno', realista: 'suno', realistic: 'suno', suno: 'suno' };
  const normTrack = (m) => ALIASES[String(m || '').toLowerCase()] || (TRACKS.includes(m) ? m : 'suno');
  const STORAGE_MUTED = 'penguin-audio-muted';
  const XFADE = 0.04; // 40 ms instant-but-smooth switch
  const EXPECTED_RATES = [44100];

  function stored(key, fallback) {
    try {
      const v = localStorage.getItem(key);
      if (v === null || v === undefined) return fallback;
      return v;
    } catch (e) {
      return fallback;
    }
  }
  function store(key, val) {
    try { localStorage.setItem(key, val); } catch (e) { /* private mode */ }
  }

  const listeners = { track: [], mute: [], ready: [] };
  function emit(kind, payload) {
    const list = listeners[kind] || [];
    for (const fn of list) {
      try { fn(payload); } catch (e) { console.warn('AudioEngine listener', e); }
    }
  }

  const state = {
    ready: false,
    loading: null,
    ctx: null,
    master: null,
    muteGain: null,
    buffers: { psg: null, fm: null, suno: null },
    loops: { psg: null, fm: null, suno: null }, // per-track { start, end, total }
    powerBuf: null,   // yellow-heart invincibility (Saulo's Suno track); null = fallback, no overlay
    powerMeta: null,
    powerSource: null,
    powerGain: null,
    powerPlaying: false,
    shopBufs: { good: null, grim: null }, // ROM 0x6B / 0x6E barter-room music (PSG capture, same in every mode)
    shopMeta: { good: null, grim: null },
    shopSource: null,
    shopGain: null,
    manifest: null,
    loopStart: 22.4,
    loopEnd: 71.9666666667,
    track: normTrack(stored(STORAGE_TRACK, 'suno')),
    muted: stored(STORAGE_MUTED, '0') === '1',
    playing: false,
    // timing: origin is ctx.currentTime when the current source started,
    // offset is the musical position at that moment.
    startedAt: 0,
    startOffset: 0,
    source: null,
    gain: null,
    pendingGestures: false,
  };

  function ctx() {
    if (state.ctx) return state.ctx;
    const AC = global.AudioContext || global.webkitAudioContext;
    if (!AC) throw new Error('Web Audio is not available');
    state.ctx = new AC();
    state.master = state.ctx.createGain();
    state.muteGain = state.ctx.createGain();
    state.muteGain.gain.value = state.muted ? 0 : 1;
    state.muteGain.connect(state.master);
    state.master.connect(state.ctx.destination);
    return state.ctx;
  }

  async function unlock() {
    const c = ctx();
    if (c.state === 'suspended') {
      try { await c.resume(); } catch (e) { /* will retry on next gesture */ }
    }
    return c.state;
  }

  function armUnlock() {
    if (state.pendingGestures) return;
    state.pendingGestures = true;
    const once = () => {
      unlock();
      remove();
    };
    const remove = () => {
      global.removeEventListener('pointerdown', once);
      global.removeEventListener('keydown', once);
      global.removeEventListener('touchstart', once);
      global.removeEventListener('mousedown', once);
      global.removeEventListener('gamepadconnected', once);
    };
    global.addEventListener('pointerdown', once, { passive: true });
    global.addEventListener('keydown', once);
    global.addEventListener('touchstart', once, { passive: true });
    global.addEventListener('mousedown', once);
    global.addEventListener('gamepadconnected', once);
    // Also poll gamepad buttons while the start screen is up
    let raf;
    const poll = () => {
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      for (const p of pads) {
        if (p && p.buttons) {
          for (const b of p.buttons) {
            if (b && (b.pressed || b.value > 0.5)) { once(); return; }
          }
        }
      }
      if (state.ctx && state.ctx.state === 'running') return;
      raf = global.requestAnimationFrame(poll);
    };
    raf = global.requestAnimationFrame(poll);
  }

  function cacheBust(url) {
    if (!url) return url;
    const v = (global.document && document.querySelector('meta[name="build"]') || {}).content;
    if (!v) return url;
    const u = new URL(url, global.location ? global.location.href : 'http://local/');
    u.searchParams.set('v', v);
    return u.href;
  }

  function resolveUrl(base, rel) {
    if (!rel) return rel;
    if (/^https?:/i.test(rel) || rel.startsWith('/') || rel.startsWith('.')) {
      return new URL(rel, global.location ? global.location.href : 'http://local/').href;
    }
    const root = base || (global.location ? global.location.href : '');
    return new URL(rel, root).href;
  }

  async function fetchBuffer(c, urls, expectedSamples) {
    let lastErr;
    for (const url of urls) {
      if (!url) continue;
      try {
        const res = await fetch(cacheBust(url), { cache: 'force-cache' });
        if (!res.ok) throw new Error('HTTP ' + res.status + ' ' + url);
        const raw = await res.arrayBuffer();
        const buf = await new Promise((ok, no) => {
          const p = c.decodeAudioData(raw.slice(0), ok, no);
          if (p && typeof p.then === 'function') p.then(ok, no);
        });
        return trimToManifest(buf, expectedSamples);
      } catch (e) {
        lastErr = e;
      }
    }
    throw lastErr || new Error('No audio URL could be decoded');
  }

  // Encoded files were authored at exactly totalSamples. Some browsers leave
  // a few samples of encoder delay/padding; crop or ignore that so loopEnd
  // still lands on the musical seam.
  function trimToManifest(buf, expectedSamples) {
    const expected = expectedSamples != null ? expectedSamples : (state.manifest && state.manifest.stage1 && state.manifest.stage1.totalSamples) || 0;
    if (!expected || !buf || !buf.length) return buf;
    const delta = buf.length - expected;
    if (delta === 0) return buf;
    // Small pad at the end only: crop. Small delay at the start (MP3): if the
    // buffer is longer AND the head looks near-silent, crop the head too.
    if (delta > 0 && delta < expected * 0.02) {
      const c = ctx();
      // Prefer cropping the tail (Vorbis/LAME padding) when the start is already loud.
      let start = 0;
      let end = expected;
      if (delta >= 256) {
        const peekN = Math.min(256, delta);
        const ch0 = buf.getChannelData(0);
        let head = 0, tail = 0;
        for (let i = 0; i < peekN; i++) {
          head = Math.max(head, Math.abs(ch0[i]));
          tail = Math.max(tail, Math.abs(ch0[ch0.length - 1 - i]));
        }
        if (head < 0.0008 && tail > head * 4) start = Math.min(delta, 1105);
        end = start + expected;
        if (end > buf.length) { start = Math.max(0, buf.length - expected); end = start + expected; }
      }
      const out = c.createBuffer(buf.numberOfChannels, expected, buf.sampleRate);
      for (let ch = 0; ch < buf.numberOfChannels; ch++) {
        out.getChannelData(ch).set(buf.getChannelData(ch).subarray(start, start + expected));
      }
      return out;
    }
    return buf;
  }


  // Crop only trailing encoder padding so the authored loopStart/loopEnd stay lined up.
  function trimPowerTail(buf, expectedSamples) {
    if (!buf || !expectedSamples || buf.length <= expectedSamples) return buf;
    const extra = buf.length - expectedSamples;
    if (extra >= expectedSamples * 0.02) return buf;
    const out = ctx().createBuffer(buf.numberOfChannels, expectedSamples, buf.sampleRate);
    for (let ch = 0; ch < buf.numberOfChannels; ch++) {
      out.getChannelData(ch).set(buf.getChannelData(ch).subarray(0, expectedSamples));
    }
    return out;
  }

  async function load(opts) {
    if (state.ready) return state;
    if (state.loading) return state.loading;
    opts = opts || {};
    state.loading = (async () => {
      const c = ctx();
      armUnlock();
      const base = opts.base || (global.location ? global.location.href : '');
      const manUrl = opts.manifest || resolveUrl(base, DEFAULT_MANIFEST);
      const res = await fetch(cacheBust(manUrl), { cache: 'force-cache' });
      if (!res.ok) throw new Error('Audio manifest missing: ' + manUrl);
      const man = await res.json();
      state.manifest = man;
      const s1 = man.stage1 || {};
      state.loopStart = s1.loopStartSec;
      state.loopEnd = s1.loopEndSec;
      const psgMeta = s1.psg || {};
      // available === false: public checkout has no Konami PSG — skip the request.
      // If the flag is absent (Saulo-PC), try to load and treat a 404 as "not present".
      const psgOff = psgMeta.available === false;
      const psgTry = psgOff ? [] : [
        resolveUrl(manUrl, 'stage1_psg.ogg'),
        resolveUrl(manUrl, 'stage1_psg.mp3'),
        psgMeta.ogg && resolveUrl(base, psgMeta.ogg),
        psgMeta.mp3 && resolveUrl(base, psgMeta.mp3),
      ];
      const fmI = s1.fm || {};
      const fmTry = [
        resolveUrl(manUrl, 'stage1_fm.ogg'),
        resolveUrl(manUrl, 'stage1_fm.mp3'),
        fmI.ogg && resolveUrl(base, fmI.ogg),
        fmI.mp3 && resolveUrl(base, fmI.mp3),
      ];
      const su = s1.suno || {};
      const sunoTry = [
        resolveUrl(manUrl, 'stage1_suno.ogg'),
        resolveUrl(manUrl, 'stage1_suno.mp3'),
        su.ogg && resolveUrl(base, su.ogg),
        su.mp3 && resolveUrl(base, su.mp3),
      ];
      const [psg, fm, suno] = await Promise.all([
        psgOff ? Promise.resolve(null) : fetchBuffer(c, psgTry, s1.totalSamples).catch((e) => { console.warn('[audio] psg', e); return null; }),
        fetchBuffer(c, fmTry, fmI.totalSamples || 0).catch((e) => { console.warn('[audio] fm', e); return null; }),
        fetchBuffer(c, sunoTry, su.totalSamples || 0).catch((e) => { console.warn('[audio] suno', e); return null; }),
      ]);
      state.buffers.psg = psg;
      state.buffers.fm = fm;
      state.buffers.suno = suno;
      // Prefer the decoded duration as loopEnd when it matches the manifest
      // to a couple of milliseconds; otherwise keep the authored points.
      // Absent PSG leaves the authored points in place (FM shares that loop).
      if (psg && Math.abs(psg.duration - state.loopEnd) < 0.05) state.loopEnd = psg.duration;
      state.loops.psg = psg ? { start: state.loopStart, end: state.loopEnd } : null;
      state.loops.fm = fm ? { start: fmI.loopStartSec != null ? fmI.loopStartSec : state.loopStart, end: Math.min(fmI.loopEndSec != null ? fmI.loopEndSec : state.loopEnd, fm.duration) } : null;
      // REALISTA / suno: Saulo's tracks are longer than the stage — play once, no loop.
      if (suno) {
        if (su.loop === false) state.loops.suno = { start: 0, end: suno.duration, once: true };
        else state.loops.suno = { start: su.loopStartSec, end: Math.min(su.loopEndSec, suno.duration) };
      } else {
        state.loops.suno = null;
      }
      // If the preferred track (default REALISTA / suno) is missing, fall through to FM then PSG.
      if (!state.buffers[state.track]) state.track = suno ? 'suno' : (fm ? 'fm' : (psg ? 'psg' : 'suno'));
      // Yellow-heart invincibility music (same track in every mode). Missing files are a no-op
      // so a checkout without the gitignored binaries still runs.
      const yi = man.yellowInvincible || {};
      const yiTry = [
        resolveUrl(manUrl, 'yellow_invincible.ogg'),
        resolveUrl(manUrl, 'yellow_invincible.mp3'),
        yi.ogg && resolveUrl(base, yi.ogg),
        yi.mp3 && resolveUrl(base, yi.mp3),
      ];
      try {
        const raw = await fetchBuffer(c, yiTry, 0); // no generic trim: head is intentionally quiet
        state.powerBuf = trimPowerTail(raw, yi.totalSamples || 0);
        state.powerMeta = {
          loopStart: yi.loopStartSec || 0,
          loopEnd: Math.min(yi.loopEndSec || (state.powerBuf.duration), state.powerBuf.duration),
        };
      } catch (e) {
        console.warn('[audio] yellow invincible track missing — power-up will play without its music', e);
        state.powerBuf = null;
        state.powerMeta = null;
      }
      // Barter-room music (ROM 0x6B good / 0x6E grim). Optional: a missing file keeps the shop quiet.
      const sh = man.shop || {};
      await Promise.all(['good', 'grim'].map(async (k) => {
        const meta = sh[k];
        if (!meta) return;
        try {
          state.shopBufs[k] = await fetchBuffer(c, [meta.ogg && resolveUrl(base, meta.ogg), meta.mp3 && resolveUrl(base, meta.mp3)].filter(Boolean), 0);
          state.shopMeta[k] = meta;
        } catch (e) {
          console.warn('[audio] shop music missing', k, e);
        }
      }));
      state.ready = true;
      emit('ready', api);
      return state;
    })();
    try {
      await state.loading;
    } catch (e) {
      state.loading = null;
      throw e;
    }
    return state;
  }

  function loopOf(track) {
    return state.loops[track || state.track] || { start: state.loopStart, end: state.loopEnd };
  }

  function wrapPos(pos, track) {
    const L = loopOf(track);
    if (L.once) return Math.max(0, Math.min(pos, L.end || 0));
    const a = L.start, b = L.end;
    const body = b - a;
    if (body <= 0) return Math.max(0, pos);
    if (pos < a) return Math.max(0, pos);
    return a + ((pos - a) % body);
  }

  function position(at) {
    if (!state.playing || !state.ctx) return wrapPos(state.startOffset);
    const now = at != null ? at : state.ctx.currentTime;
    const elapsed = Math.max(0, now - state.startedAt);
    return wrapPos(state.startOffset + elapsed);
  }

  function stopSource(at, fade) {
    if (!state.source) return;
    const t = at != null ? at : (state.ctx ? state.ctx.currentTime : 0);
    try {
      if (state.gain && fade > 0) {
        state.gain.gain.cancelScheduledValues(t);
        state.gain.gain.setValueAtTime(state.gain.gain.value, t);
        state.gain.gain.linearRampToValueAtTime(0, t + fade);
        state.source.stop(t + fade + 0.01);
      } else {
        state.source.stop(t);
      }
    } catch (e) { /* already stopped */ }
    state.source = null;
    state.gain = null;
  }

  function startSource(track, pos, at, fade) {
    const c = ctx();
    const buf = state.buffers[track];
    if (!buf) throw new Error('AudioEngine: track not loaded: ' + track);
    const t = at != null ? at : c.currentTime;
    const src = c.createBufferSource();
    src.buffer = buf;
    const L = loopOf(track);
    const once = !!L.once;
    src.loop = !once;
    if (!once) {
      src.loopStart = L.start;
      src.loopEnd = Math.min(L.end, buf.duration);
    }
    // One-shot already finished (e.g. switched back to REALISTA after the track ended).
    if (once && pos >= (L.end || buf.duration) - 1e-4) {
      state.playing = false;
      return;
    }
    const g = c.createGain();
    if (fade > 0) {
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(1, t + fade);
    } else {
      g.gain.setValueAtTime(1, t);
    }
    src.connect(g);
    g.connect(state.muteGain);
    const offset = wrapPos(pos, track);
    src.start(t, offset);
    state.source = src;
    state.gain = g;
    state.startedAt = t;
    state.startOffset = offset;
    src.onended = function () {
      if (state.source === src) {
        state.source = null;
        if (once) state.playing = false;
      }
    };
  }

  function play(from) {
    const c = ctx();
    unlock();
    const t = c.currentTime;
    const pos = from != null ? from : 0;
    stopSource(t, 0);
    startSource(state.track, pos, t, 0);
    // One-shot REALISTA: startSource may refuse a position past the end and leave no source.
    state.playing = !!state.source;
    return unlock();
  }

  function stop() {
    if (!state.ctx) { state.playing = false; return; }
    const t = state.ctx.currentTime;
    if (state.playing) state.startOffset = position(t);
    stopSource(t, 0.02);
    state.playing = false;
  }

  function seek(seconds) {
    const pos = wrapPos(seconds);
    if (!state.playing) { state.startOffset = pos; return pos; }
    const t = ctx().currentTime;
    stopSource(t, XFADE);
    startSource(state.track, pos, t, XFADE);
    return pos;
  }

  function trackLoaded(id) {
    return !!(state.buffers[id]);
  }

  function setTrack(mode) {
    let next = normTrack(mode);
    // Missing optional track: stay where we are (do not jump to a missing PSG).
    if (state.ready && !trackLoaded(next)) return state.track;
    if (next === state.track) return next;
    const t = state.ctx ? state.ctx.currentTime : 0;
    // Switching tracks wraps the elapsed time into the target track's own loop (psg and fm share the same one).
    const pos = position(t);
    state.track = next;
    store(STORAGE_TRACK, next);
    if (state.playing && state.buffers[next]) {
      stopSource(t, XFADE);
      startSource(next, pos, t, XFADE);
    }
    emit('track', next);
    return next;
  }

  function stopPowerSource(at, fade) {
    if (!state.powerSource) { state.powerPlaying = false; return; }
    const t = at != null ? at : (state.ctx ? state.ctx.currentTime : 0);
    try {
      if (state.powerGain && fade > 0) {
        state.powerGain.gain.cancelScheduledValues(t);
        state.powerGain.gain.setValueAtTime(state.powerGain.gain.value, t);
        state.powerGain.gain.linearRampToValueAtTime(0, t + fade);
        state.powerSource.stop(t + fade + 0.02);
      } else {
        state.powerSource.stop(t);
      }
    } catch (e) { /* already stopped */ }
    state.powerSource = null;
    state.powerGain = null;
    state.powerPlaying = false;
  }

  /** Play the yellow-heart track (all music modes). Loops the baked body seam if it outlasts one playthrough. */
  function playPower() {
    if (!state.powerBuf) return false;
    const c = ctx();
    unlock();
    const t = c.currentTime;
    stopPowerSource(t, 0.04);
    const src = c.createBufferSource();
    src.buffer = state.powerBuf;
    src.loop = true;
    const L = state.powerMeta || { loopStart: 0, loopEnd: state.powerBuf.duration };
    src.loopStart = L.loopStart;
    src.loopEnd = Math.min(L.loopEnd, state.powerBuf.duration);
    const g = c.createGain();
    g.gain.setValueAtTime(1, t);
    src.connect(g);
    g.connect(state.muteGain);
    src.start(t);
    state.powerSource = src;
    state.powerGain = g;
    state.powerPlaying = true;
    src.onended = function () {
      if (state.powerSource === src) {
        state.powerSource = null;
        state.powerGain = null;
        state.powerPlaying = false;
      }
    };
    return true;
  }

  /** Fade the invincibility track out (default 0.25 s) instead of cutting it. */
  function stopPower(fade) {
    if (!state.ctx || !state.powerSource) { state.powerPlaying = false; return; }
    const sec = fade == null ? 0.25 : Math.max(0, fade);
    stopPowerSource(state.ctx.currentTime, sec);
  }

  /** Barter-room music: intro once, then loops loopStartSec..loopEndSec (register-exact repeat in the ROM capture). */
  function playShop(kind) {
    const buf = state.shopBufs[kind];
    if (!buf) return false;
    const c = ctx();
    unlock();
    const t = c.currentTime;
    stopShop(0.03);
    const src = c.createBufferSource();
    src.buffer = buf;
    const meta = state.shopMeta[kind] || {};
    if (meta.loopEndSec) {
      src.loop = true;
      src.loopStart = meta.loopStartSec || 0;
      src.loopEnd = Math.min(meta.loopEndSec, buf.duration);
    }
    const g = c.createGain();
    g.gain.setValueAtTime(0.85, t);
    src.connect(g);
    g.connect(state.muteGain);
    src.start(t);
    state.shopSource = src;
    state.shopGain = g;
    src.onended = () => { if (state.shopSource === src) { state.shopSource = null; state.shopGain = null; } };
    return true;
  }

  function stopShop(fade) {
    const src = state.shopSource, g = state.shopGain;
    if (!src || !state.ctx) return;
    const t = state.ctx.currentTime, sec = fade == null ? 0.1 : Math.max(0, fade);
    try {
      g.gain.cancelScheduledValues(t);
      g.gain.setValueAtTime(g.gain.value, t);
      g.gain.linearRampToValueAtTime(0, t + sec);
      src.stop(t + sec + 0.02);
    } catch (e) { /* already stopped */ }
    state.shopSource = null;
    state.shopGain = null;
  }

  function setMuted(m) {
    const muted = !!m;
    state.muted = muted;
    store(STORAGE_MUTED, muted ? '1' : '0');
    if (state.muteGain && state.ctx) {
      const t = state.ctx.currentTime;
      state.muteGain.gain.cancelScheduledValues(t);
      state.muteGain.gain.setValueAtTime(state.muteGain.gain.value, t);
      state.muteGain.gain.linearRampToValueAtTime(muted ? 0 : 1, t + 0.03);
    }
    emit('mute', muted);
    return muted;
  }

  const api = {
    load, unlock, play, stop, seek, setTrack, setMuted,
    playPower, stopPower, playShop, stopShop,
    get shopReady() { return { good: !!state.shopBufs.good, grim: !!state.shopBufs.grim }; },
    get shopPlaying() { return !!state.shopSource; },
    toggleMuted() { return setMuted(!state.muted); },
    toggleTrack() {
      const avail = TRACKS.filter(trackLoaded);
      if (!avail.length) return state.track;
      const i = avail.indexOf(state.track);
      return setTrack(avail[(i + 1) % avail.length]);
    },
    tracks: TRACKS,
    /** True once that soundtrack decoded. False while loading, or when the optional files are absent. */
    has(track) { return state.ready && trackLoaded(normTrack(track)); },
    position,
    on(kind, fn) { (listeners[kind] || (listeners[kind] = [])).push(fn); return () => {
      const list = listeners[kind] || [];
      const i = list.indexOf(fn); if (i >= 0) list.splice(i, 1);
    }; },
    get ready() { return state.ready; },
    get track() { return state.track; },
    get mode() { return state.track; },
    get muted() { return state.muted; },
    get playing() { return state.playing; },
    get powerReady() { return !!state.powerBuf; },
    get powerPlaying() { return !!state.powerPlaying; },
    get loopStart() { return loopOf().start; },
    get loopEnd() { return loopOf().end; },
    get duration() { return loopOf().end; },
    loopFor: (track) => ({ ...loopOf(track) }),
    get manifest() { return state.manifest; },
    // Labels for the bottom bar (Hinotori / KV2 mould).
    labels: {
      psg: { id: 'psg', caption: 'ORIGINAL', title: 'Música original do MSX (PSG)', caption_en: 'ORIGINAL', title_en: 'Original MSX music (PSG)' },
      fm: { id: 'fm', caption: 'REMASTER', title: 'Remaster FM estilo Mega Drive (YM2612)', caption_en: 'REMASTER', title_en: 'Remastered FM music, Mega Drive style (YM2612)' },
      suno: { id: 'suno', caption: 'REALISTA', title: 'Música realista — Run With Me (Suno)', caption_en: 'REALISTIC', title_en: 'Realistic music — Run With Me (Suno)' },
      group: 'MÚSICA',
      group_en: 'MUSIC',
    },
  };

  global.AudioEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);
