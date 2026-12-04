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
//   AudioEngine.resume()        // looping: restart from 0 (ROM 0x44). REALISTA one-shot: continue from
//                               // the position saved by stop(); if the track already ended, stay silent.
//   AudioEngine.playPower() / stopPower(fadeSec=0.25)  yellow-heart music (same in every mode; no-op if the files are missing)
//   AudioEngine.playShop('good'|'grim') / stopShop(fadeSec)  barter-room music
//     REALISTA: Saulo's shop_suno one-shot (same track for good and grim). ORIGINAL/REMASTER: PSG 0x6B / 0x6E.
//   AudioEngine.playWarp() / stopWarp(fadeSec)  WARP tunnel RUN music (VGMRips #18 'Warp Cave', PSG one-shot, every mode). Starts at land, after the 0x1F fall jingle.
//   AudioEngine.playClear() / stopClear(fadeSec)  REALISTA goal jingle (one-shot). Returns false to fall back to sfx('clear').
//   AudioEngine.setTrack('psg'|'fm'|'suno')
//   AudioEngine.setMuted(boolean)
//   AudioEngine.toggleMuted()
//   AudioEngine.stop()
//   AudioEngine.seek(seconds)
//   AudioEngine.position()      // current musical time in seconds
//   getters: ready, track, muted, playing, ended, loopStart, loopEnd
//
// Default track is 'fm' (REMASTER) when no preference is saved, persisted as 'penguin-audio-track-v3'
// (a new key, so players who still had v2 — often the previous ORIGINAL default — also get REMASTER once).
// 'fm' (REMASTER) is the Mega Drive YM2612 + SN76489 version (synth lead, alg 5); it shares the PSG loop (22.4 s -> 71.967 s).
// A saved 'remaster' maps to 'fm'; a saved 'mod' (old tracker version) falls back to 'suno'.
// Mute persisted as 'penguin-audio-muted'.

(function (global) {
  const DEFAULT_MANIFEST = 'assets/audio/manifest.json';
  const STORAGE_TRACK = 'penguin-audio-track-v3';
  const TRACKS = ['psg', 'fm', 'suno'];
  const ALIASES = { original: 'psg', psg: 'psg', remaster: 'fm', fm: 'fm', ym2612: 'fm', megadrive: 'fm', mod: 'suno', realista: 'suno', realistic: 'suno', suno: 'suno' };
  const normTrack = (m) => ALIASES[String(m || '').toLowerCase()] || (TRACKS.includes(m) ? m : 'fm');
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
    shopBufs: { good: null, grim: null, suno: null }, // PSG 0x6B / 0x6E, plus Saulo REALISTA one-shot
    shopMeta: { good: null, grim: null, suno: null },
    clearBuf: null,       // REALISTA stage-clear jingle (one-shot)
    clearSource: null,
    clearGain: null,
    shopSource: null,
    shopGain: null,
    warpBuf: null,        // VGMRips #18 Warp Cave (PSG one-shot, every music mode)
    warpMeta: null,
    warpSource: null,
    warpGain: null,
    manifest: null,
    cues: {},
    titleBufs: { psg: null, fm: null },
    titleMeta: { psg: null, fm: null },
    loopStart: 22.4,
    loopEnd: 71.9666666667,
    track: normTrack(stored(STORAGE_TRACK, 'fm')),
    muted: stored(STORAGE_MUTED, '0') === '1',
    playing: false,
    ended: false, // one-shot (REALISTA) reached the end; resume() must not restart it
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

  function titleKind() {
    return (state.track === 'fm' && state.titleBufs.fm) ? 'fm' : 'psg';
  }
  function titleBufForTrack() {
    return state.titleBufs[titleKind()] || state.titleBufs.psg || state.titleBufs.fm || null;
  }
  function titleMetaForTrack() {
    return state.titleMeta[titleKind()] || state.titleMeta.psg || {};
  }
  function syncTitleBuf() {
    state.titleBuf = titleBufForTrack();
    return state.titleBuf;
  }

  /** Title-screen music. ORIGINAL/REALISTA: MSX PSG one-shot. REMASTER: Solar Beard title track, looping. Standalone, so the start splash can have it ready long before the big stage tracks decode. */
  function loadTitle(opts, man) {
    if (state.titlePromise) return state.titlePromise;
    opts = opts || {};
    state.titlePromise = (async () => {
      const c = ctx();
      const base = opts.base || (global.location ? global.location.href : '');
      if (!man) {
        const manUrl = opts.manifest || resolveUrl(base, DEFAULT_MANIFEST);
        const res = await fetch(cacheBust(manUrl), { cache: 'force-cache' });
        if (!res.ok) return;
        man = await res.json();
      }
      // start jingle + stage-map tune (PSG one-shots, same mechanism as the title tune)
      for (const key of ['startJingle', 'mapTune']) {
        const m = man[key];
        if (!m) continue;
        fetchBuffer(c, [m.ogg && resolveUrl(base, m.ogg), m.mp3 && resolveUrl(base, m.mp3)].filter(Boolean), 0)
          .then((b) => { state.cues[key] = { buf: b, src: null, gain: null }; })
          .catch((e) => console.warn('[audio] cue missing', key, e));
      }
      const tt = man.title;
      if (!tt) return;
      const loadOne = async (slot, spec, fallbackLoop) => {
        if (!spec) return;
        const urls = [spec.ogg && resolveUrl(base, spec.ogg), spec.mp3 && resolveUrl(base, spec.mp3)].filter(Boolean);
        if (!urls.length) return;
        try {
          state.titleBufs[slot] = await fetchBuffer(c, urls, 0);
          const loop = spec.loop != null ? !!spec.loop : fallbackLoop;
          const end = spec.loopEndSec != null ? spec.loopEndSec : (state.titleBufs[slot] && state.titleBufs[slot].duration);
          state.titleMeta[slot] = { loop, loopStart: spec.loopStartSec || 0, loopEnd: end };
        } catch (e) {
          console.warn('[audio] title music missing', slot, e);
        }
      };
      await Promise.all([
        loadOne('psg', tt, false),
        loadOne('fm', tt.fm, true),
      ]);
      syncTitleBuf();
    })();
    return state.titlePromise;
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
      loadTitle(opts, man);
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
      // If the preferred track is missing, fall through ORIGINAL → REMASTER → REALISTA.
      if (!state.buffers[state.track]) state.track = psg ? 'psg' : (fm ? 'fm' : (suno ? 'suno' : 'psg'));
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
      // Barter-room music: ROM 0x6B / 0x6E (PSG, looping) and optional Saulo REALISTA one-shot (shop.suno).
      const sh = man.shop || {};
      await Promise.all(['good', 'grim', 'suno'].map(async (k) => {
        const meta = sh[k];
        if (!meta) return;
        try {
          state.shopBufs[k] = await fetchBuffer(c, [meta.ogg && resolveUrl(base, meta.ogg), meta.mp3 && resolveUrl(base, meta.mp3)].filter(Boolean), 0);
          state.shopMeta[k] = meta;
        } catch (e) {
          console.warn('[audio] shop music missing', k, e);
        }
      }));
      // WARP ice-cave music: official PSG 'Warp Cave' (one-shot). Same file in every music mode.
      const wc = man.warpCave || {};
      try {
        const urls = [wc.ogg && resolveUrl(base, wc.ogg), wc.mp3 && resolveUrl(base, wc.mp3)].filter(Boolean);
        state.warpBuf = urls.length ? await fetchBuffer(c, urls, wc.totalSamples || 0) : null;
        state.warpMeta = wc;
      } catch (e) {
        console.warn('[audio] warp cave music missing', e);
        state.warpBuf = null;
        state.warpMeta = null;
      }
      // REALISTA stage-clear jingle. Optional: missing files fall back to the MSX sfx('clear') fanfare.
      const sc = (man.stageClear && (man.stageClear.suno || man.stageClear)) || {};
      try {
        const urls = [sc.ogg && resolveUrl(base, sc.ogg), sc.mp3 && resolveUrl(base, sc.mp3)].filter(Boolean);
        state.clearBuf = urls.length ? await fetchBuffer(c, urls, sc.totalSamples || 0) : null;
      } catch (e) {
        console.warn('[audio] stage-clear jingle missing — will use the MSX fanfare', e);
        state.clearBuf = null;
      }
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
      state.ended = true;
      state.startOffset = L.end || buf.duration;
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
        if (once) {
          state.playing = false;
          state.ended = true;
          state.startOffset = L.end || buf.duration;
        }
      }
    };
  }

  function play(from) {
    const c = ctx();
    unlock();
    const t = c.currentTime;
    const pos = from != null ? from : 0;
    state.ended = false;
    stopSource(t, 0);
    startSource(state.track, pos, t, 0);
    // One-shot REALISTA: startSource may refuse a position past the end and leave no source.
    state.playing = !!state.source;
    return unlock();
  }

  /** Restore stage music after a shop / warp room.
   *  Looping tracks (ORIGINAL / REMASTER) restart from 0, like ROM 0x44.
   *  REALISTA one-shot continues from the position stop() saved; if it already ended, stays silent. */
  function resume() {
    const L = loopOf();
    if (L.once) {
      if (state.ended) return false;
      const end = L.end || 0;
      const pos = position();
      if (pos >= end - 1e-4) {
        state.ended = true;
        return false;
      }
      if (!state.playing) play(pos);
      return !!state.playing;
    }
    play(0);
    return !!state.playing;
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
    if (state.titleSource && !state.titleStopped) retuneTitle();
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

  /** Barter-room music. REALISTA uses Saulo's one-shot (same track for good and grim); otherwise the PSG capture loops. */
  function playShop(kind) {
    const useSuno = state.track === 'suno' && state.shopBufs.suno;
    const buf = useSuno ? state.shopBufs.suno : state.shopBufs[kind];
    if (!buf) return false;
    const c = ctx();
    unlock();
    const t = c.currentTime;
    stopShop(0.03);
    const src = c.createBufferSource();
    src.buffer = buf;
    const meta = (useSuno ? state.shopMeta.suno : state.shopMeta[kind]) || {};
    const once = useSuno || meta.loop === false;
    if (!once && meta.loopEndSec) {
      src.loop = true;
      src.loopStart = meta.loopStartSec || 0;
      src.loopEnd = Math.min(meta.loopEndSec, buf.duration);
    } else {
      src.loop = false;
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

  /** Title-screen tune (ORIGINAL/REALISTA: PSG one-shot; REMASTER: looping title_fm). Needs an unlocked context. */
  function playTitle() {
    const buf = syncTitleBuf();
    if (!buf || state.titleSource) return !!state.titleSource;
    const c = ctx();
    if (c.state !== 'running') { unlock(); return false; }
    const t = c.currentTime;
    const src = c.createBufferSource();
    src.buffer = buf;
    const meta = titleMetaForTrack();
    if (meta && meta.loop) {
      src.loop = true;
      src.loopStart = meta.loopStart || 0;
      src.loopEnd = Math.min(meta.loopEnd || buf.duration, buf.duration);
    } else {
      src.loop = false;
    }
    const g = c.createGain();
    g.gain.setValueAtTime(0.85, t);
    src.connect(g);
    g.connect(state.muteGain);
    src.start(t + 0.03);
    state.titleSource = src;
    state.titleGain = g;
    src.onended = () => { if (state.titleSource === src) { state.titleSource = null; state.titleGain = null; } };
    return true;
  }

  /** Swap the playing title tune after a track change, without marking the title as dismissed. */
  function retuneTitle() {
    if (!state.titleSource || state.titleStopped || !state.ctx) return;
    const src = state.titleSource, g = state.titleGain;
    const t = state.ctx.currentTime;
    try {
      if (g) {
        g.gain.cancelScheduledValues(t);
        g.gain.setValueAtTime(g.gain.value, t);
        g.gain.linearRampToValueAtTime(0, t + 0.04);
      }
      src.stop(t + 0.06);
    } catch (e) { /* already stopped */ }
    state.titleSource = null;
    state.titleGain = null;
    playTitle();
  }

  /** One-shot PSG cues ('startJingle', 'mapTune'): returns the duration in seconds when it started, else 0. */
  function playCue(name) {
    const q = state.cues[name];
    if (!q || !q.buf) return 0;
    const c = ctx();
    if (c.state !== 'running') { unlock(); return 0; }
    stopCue(name, 0.02);
    const t = c.currentTime;
    const src = c.createBufferSource();
    src.buffer = q.buf;
    const g = c.createGain();
    g.gain.setValueAtTime(0.85, t);
    src.connect(g);
    g.connect(state.muteGain);
    src.start(t + 0.02);
    q.src = src; q.gain = g;
    src.onended = () => { if (q.src === src) { q.src = null; q.gain = null; } };
    return q.buf.duration;
  }

  function stopCue(name, fade) {
    const q = state.cues[name];
    if (!q || !q.src || !state.ctx) return;
    const t = state.ctx.currentTime, sec = fade == null ? 0.2 : Math.max(0, fade);
    try {
      q.gain.gain.cancelScheduledValues(t);
      q.gain.gain.setValueAtTime(q.gain.gain.value, t);
      q.gain.gain.linearRampToValueAtTime(0, t + sec);
      q.src.stop(t + sec + 0.02);
    } catch (e) { /* already stopped */ }
    q.src = null; q.gain = null;
  }

  function stopTitle(fade) {
    const src = state.titleSource, g = state.titleGain;
    state.titleStopped = true;
    if (!src || !state.ctx) return;
    const t = state.ctx.currentTime, sec = fade == null ? 0.25 : Math.max(0, fade);
    try {
      g.gain.cancelScheduledValues(t);
      g.gain.setValueAtTime(g.gain.value, t);
      g.gain.linearRampToValueAtTime(0, t + sec);
      src.stop(t + sec + 0.02);
    } catch (e) { /* already stopped */ }
    state.titleSource = null;
    state.titleGain = null;
  }


  /** WARP ice-cave BGM (VGMRips #18 'Warp Cave'). One-shot PSG, used in ORIGINAL / REMASTER / REALISTA. */
  function playWarp() {
    if (!state.warpBuf) return false;
    const c = ctx();
    unlock();
    const t = c.currentTime;
    stopWarp(0.03);
    const src = c.createBufferSource();
    src.buffer = state.warpBuf;
    src.loop = false;
    const g = c.createGain();
    g.gain.setValueAtTime(0.85, t);
    src.connect(g);
    g.connect(state.muteGain);
    src.start(t);
    state.warpSource = src;
    state.warpGain = g;
    src.onended = () => { if (state.warpSource === src) { state.warpSource = null; state.warpGain = null; } };
    return true;
  }

  function stopWarp(fade) {
    const src = state.warpSource, g = state.warpGain;
    if (!src || !state.ctx) return;
    const t = state.ctx.currentTime, sec = fade == null ? 0.1 : Math.max(0, fade);
    try {
      g.gain.cancelScheduledValues(t);
      g.gain.setValueAtTime(g.gain.value, t);
      g.gain.linearRampToValueAtTime(0, t + sec);
      src.stop(t + sec + 0.02);
    } catch (e) { /* already stopped */ }
    state.warpSource = null;
    state.warpGain = null;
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

  /** REALISTA goal jingle (one-shot). Returns false when the files are missing or the mode is ORIGINAL/REMASTER. */
  function playClear() {
    if (state.track !== 'suno' || !state.clearBuf) return false;
    const c = ctx();
    unlock();
    const t = c.currentTime;
    stopClear(0);
    const src = c.createBufferSource();
    src.buffer = state.clearBuf;
    src.loop = false;
    const g = c.createGain();
    g.gain.setValueAtTime(0.9, t);
    src.connect(g);
    g.connect(state.muteGain);
    src.start(t);
    state.clearSource = src;
    state.clearGain = g;
    src.onended = () => { if (state.clearSource === src) { state.clearSource = null; state.clearGain = null; } };
    return true;
  }

  function stopClear(fade) {
    const src = state.clearSource, g = state.clearGain;
    if (!src || !state.ctx) return;
    const t = state.ctx.currentTime, sec = fade == null ? 0.08 : Math.max(0, fade);
    try {
      if (g) {
        g.gain.cancelScheduledValues(t);
        g.gain.setValueAtTime(g.gain.value, t);
        g.gain.linearRampToValueAtTime(0, t + sec);
      }
      src.stop(t + sec + 0.02);
    } catch (e) { /* already stopped */ }
    state.clearSource = null;
    state.clearGain = null;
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
    load, unlock, play, resume, stop, seek, setTrack, setMuted,
    loadTitle, playTitle, stopTitle, playCue, stopCue,
    cueDuration(name) { const q = state.cues[name]; return q && q.buf ? q.buf.duration : 0; }, playPower, stopPower, playShop, stopShop, playWarp, stopWarp, playClear, stopClear,
    get shopReady() { return { good: !!state.shopBufs.good, grim: !!state.shopBufs.grim, suno: !!state.shopBufs.suno }; },
    get shopPlaying() { return !!state.shopSource; },
    get warpReady() { return !!state.warpBuf; },
    get warpPlaying() { return !!state.warpSource; },
    get shopKind() { return state.shopSource ? (state.track === 'suno' && state.shopBufs.suno ? 'suno' : null) : null; },
    get titleReady() { return !!titleBufForTrack(); },
    get titleKind() { return titleBufForTrack() ? titleKind() : null; },
    get titleDuration() { const b = titleBufForTrack(); return b ? b.duration : 0; },
    get titlePlaying() { return !!state.titleSource; },
    get titleStopped() { return !!state.titleStopped; },
    get unlocked() { return !!state.ctx && state.ctx.state === 'running'; },
    get clearReady() { return !!state.clearBuf; },
    get clearPlaying() { return !!state.clearSource; },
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
    get ended() { return !!state.ended; },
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
      suno: { id: 'suno', caption: 'REALISTA', title: 'Música realista — Forest Path', caption_en: 'REALISTIC', title_en: 'Realistic music — Forest Path' },
      group: 'MÚSICA',
      group_en: 'MUSIC',
    },
  };

  global.AudioEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);
