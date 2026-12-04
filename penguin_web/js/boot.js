import { loader } from './Loader.js';
import { applyStaticUi } from './i18n.js';
applyStaticUi();
import { installAudioBar } from './AudioBar.js';
import { SfxEngine } from './SfxEngine.js';
import { startKonamiSplash } from './KonamiSplash.js';

/*
 * Boot: libraries first (real byte progress of the Three.js engine), then the game module graph.
 * main.js registers the asset / shader tasks and resolves window.__boot when everything is warmed up.
 */
const libs = loader.task('libs', 'Bibliotecas & Motor 3D (Three.js r170 + IBL)', 3);
// pre-register the fixed rows so the list order never jumps
loader.task('penta', 'Modelo 3D do Penta (penta.glb)', 2);
loader.task('fish', 'Modelo 3D do Peixe (fish.glb)', 2);
loader.task('spruce', 'Floresta 3D — Pinheiros (spruce.glb)', 1.5);
loader.task('textures', 'Texturas PBR & Terreno (dirt_albedo · dirt_normal · dirt_orm · verge_normal…)', 2);
loader.task('shaders', 'Iluminação Cinematográfica (IBL / Shaders & pré-compilação WebGL)', 2);
const audio = loader.task('audio', 'Áudio (PSG / FM Mega Drive / Suno + Efeitos MSX)', 3);
const AE = window.AudioEngine || null; // classic script js/AudioEngine.js, loaded before this module
installAudioBar(AE);
SfxEngine.linkMute(AE);

// ---- Konami splash: the first key / click / tap / pad button unlocks audio, opens the 3D title and starts the MSX title tune ----
const splash = document.getElementById('splash');
const qs = new URLSearchParams(location.search);
const noSplash = !splash || qs.get('splash') === '0' || qs.get('autostart') === '1' || qs.get('nogate') === '1' || qs.has('manual');
window.__splashOn = !noSplash;
let splash3d = null;
let resolveSplash;
const splashCleared = noSplash ? Promise.resolve() : new Promise((r) => { resolveSplash = r; });
if (!noSplash && splash) {
  const logo = document.getElementById('splash-logo');
  if (logo && logo.getContext) splash3d = startKonamiSplash(logo);
}
// Title PSG, stage tracks, main.js and the 3D title are deferred until the Konami splash
// is dismissed: parsing those modules and decodeAudioData were freezing the snow (1s+ long tasks).
let titleMusicDone = false;
function pumpTitleMusic() {
  // plays as soon as the context is running and the tune is decoded; never after the game started
  if (titleMusicDone || loader.started || !AE) return;
  // only once everything is loaded (loading panel gone = 100% + prompt shown) and the 3D title is rendering
  if (loader.ready && window.__titleReady && AE.titleReady && AE.unlocked && !AE.titleStopped) {
    titleMusicDone = true;
    AE.playTitle();
    return;
  }
  window.setTimeout(pumpTitleMusic, 120);
}
function endSplash() {
  document.body.classList.remove('splash-on');
  if (resolveSplash) { resolveSplash(); resolveSplash = null; }
  if (splash3d) { splash3d.dispose(); splash3d = null; }
  if (splash) {
    splash.classList.add('leaving');
    window.setTimeout(() => splash.classList.add('gone'), 420);
  }
  window.setTimeout(() => { window.__splashOn = false; }, 700); // swallow key auto-repeat / the rest of the tap
}
if (noSplash) {
  if (splash) splash.remove();
  document.body.classList.remove('splash-on');
  pumpTitleMusic(); // only sounds if the browser already allows audio
} else {
  let gone = false;
  const open = (e) => {
    if (gone) return;
    gone = true;
    if (e && e.cancelable) e.preventDefault();
    if (e && e.stopImmediatePropagation) e.stopImmediatePropagation();
    for (const [t, f] of [['keydown', onKeyS], ['pointerdown', open], ['touchstart', open]]) window.removeEventListener(t, f, true);
    cancelAnimationFrame(padRaf);
    SfxEngine.unlock();
    if (AE) AE.unlock(); // inside the gesture
    endSplash();
    pumpTitleMusic();
  };
  const onKeyS = (e) => {
    if (['Tab', 'F5', 'F11', 'F12', 'Meta', 'Alt', 'Control', 'Shift'].includes(e.key) || e.ctrlKey || e.altKey || e.metaKey) return;
    open(e);
  };
  window.addEventListener('keydown', onKeyS, true);
  window.addEventListener('pointerdown', open, true);
  let padRaf = 0;
  const padPoll = () => {
    padRaf = requestAnimationFrame(padPoll);
    for (const pad of (navigator.getGamepads ? navigator.getGamepads() : [])) {
      // a gamepad button is not a user activation in every browser, but unlock() simply retries on the next real gesture
      if (pad && pad.buttons.some((b) => b.pressed)) { open(null); return; }
    }
  };
  padPoll();
}

// ---- Start sequence (after PUSH SPACE KEY): prompt blinks while the MSX level-select jingle plays, then the stage map, then the stage ----
const sleep = (ms) => new Promise((r) => window.setTimeout(r, ms));
const nextPaint = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
function holdGame() { window.__introHold = true; document.body.classList.add('intro-hold'); }
function releaseGame() { window.__introHold = false; document.body.classList.remove('intro-hold'); }
function fillStageMap() {
  const pad = (v, n) => String(parseInt(v, 10) || 0).padStart(n, '0');
  const txt = (id) => (document.getElementById(id) || {}).textContent;
  document.getElementById('sm-time').textContent = pad(txt('hud-time') || 200, 3);
  document.getElementById('sm-dist').textContent = pad(txt('hud-rest') || 600, 4);
  document.getElementById('sm-fish').textContent = pad(txt('hud-fish') || 0, 3);
  document.getElementById('sm-stage').textContent = '01'; // the remake has stage 1 only; the marker sits at START
  document.getElementById('sm-lives').textContent = '02'; // MSX start value
}
window.__showStageMap = () => { fillStageMap(); const el = document.getElementById('stagemap'); el.style.transition = 'none'; el.classList.add('show', 'on'); };
let mapScene = null;
let mapPrep = null;
function prepareMap() {
  if (!mapPrep) {
    mapPrep = import('./MapScroll.js')
      .then((m) => m.createMapScroll({ canvas: document.getElementById('sm-canvas') }))
      .then((ms) => { mapScene = ms; return ms; })
      .catch((e) => { console.warn('[map]', e); return null; });
  }
  return mapPrep;
}
// warm the 3D scroll (texture, font, shader compile) once the title is up, so pressing start never stalls on it
(function warmMap() {
  if (qs.get('intro') === '0') return;
  const poll = () => {
    if (loader.started) return;
    if (loader.ready && window.__titleReady) window.setTimeout(() => { if (!loader.started) prepareMap(); }, 1200);
    else window.setTimeout(poll, 400);
  };
  poll();
})();
loader.beforeStart(async (source) => {
  if (source === 'autostart' || source === 'api' || qs.get('intro') === '0') return; // tests / bots
  holdGame(); // hide the Stage 1 canvas/HUD immediately, before the first paint after Space / pad X / touch
  if (AE) { AE.unlock(); AE.stopTitle(0.05); }
  SfxEngine.unlock();
  const box = document.getElementById('title-box');
  if (box) box.classList.add('blink');
  const jd = (AE && AE.playCue('startJingle')) || 0.98;
  // build the 3D scroll scene while the jingle plays (texture + font + renderer warm-up); never blocks the game if it fails
  const mapReady = prepareMap();
  await Promise.all([sleep(jd * 1000 + 120), Promise.race([mapReady, sleep(5000)])]);
  if (box) box.classList.remove('blink');
  // stage map: paint it already opaque OVER the title, then (and only then) take the title down
  const el = document.getElementById('stagemap');
  if (!el) return;
  fillStageMap();
  el.style.transition = 'none';
  el.classList.add('show', 'on');
  void el.offsetWidth;
  await nextPaint();
  const loaderEl = document.getElementById('loader');
  if (loaderEl) loaderEl.classList.add('gone');
  if (title) { title.dispose(); title = null; }
  if (mapScene) mapScene.start(); // the 3D scroll's timeline starts with the map tune
  const md = (AE && AE.playCue('mapTune')) || 0;
  const total = 6870; // MSX: the map stays up 412 frames (6.87 s) before the stage starts; not skippable (except ?intro=0 / autostart / api)
  await sleep(total);
  if (AE) AE.stopCue('mapTune', 0.15);
  // MSX: after the map, a full black screen for ~0.5 s, then the stage (no skip, no title/stage showing through)
  el.style.transition = 'none';
  el.classList.add('black');
  if (mapScene) { mapScene.dispose(); mapScene = null; }
  await sleep(500);
  // keep the black over the first gameplay frame (see hideMapAfterGame)
});

/** Download the three soundtrack files with real byte progress (fills the HTTP cache), then let AudioEngine decode them. */
async function loadAudio() {
  if (!AE) throw new Error('AudioEngine.js não carregou');
  const probe = document.createElement('audio');
  const ext = probe.canPlayType('audio/ogg; codecs="vorbis"') ? 'ogg' : 'mp3';
  const build = (document.querySelector('meta[name="build"]') || {}).content || '';
  const bust = (href) => { const u = new URL(href, location.href); if (build) u.searchParams.set('v', build); return u.href; };
  const urls = ['psg', 'fm', 'suno'].map((m) => bust(new URL(`../assets/audio/stage1_${m}.${ext}`, import.meta.url).href));
  const got = [0, 0, 0];
  const tot = [0, 0, 0];
  const paint = () => {
    const T = tot[0] && tot[1] && tot[2] ? tot[0] + tot[1] + tot[2] : 0;
    const G = got[0] + got[1] + got[2];
    if (T) audio.progress((0.8 * G) / T, `${(G / 1048576).toFixed(1)}/${(T / 1048576).toFixed(1)} MB (${ext})`);
  };
  audio.start(`stage1_psg + stage1_fm + stage1_suno (.${ext})`);
  await Promise.all(
    urls.map((u, i) =>
      fetchWithProgress(u, (f, g, t) => {
        got[i] = g;
        tot[i] = t;
        paint();
      }, { cache: 'force-cache' }).catch((e) => console.warn('[audio] prefetch', e)),
    ),
  );
  // Saulo's yellow-heart track (gitignored in the public mirror). A 404 is fine: playPower is a no-op.
  await fetch(bust(new URL(`../assets/audio/yellow_invincible.${ext}`, import.meta.url).href), { cache: 'force-cache' }).catch(() => {});
  audio.progress(0.8, 'efeitos MSX…');
  const sfxDone = SfxEngine.load((f, name) => audio.progress(0.8 + 0.08 * f, `efeitos MSX ${Math.round(f * SfxEngine.names.length)}/${SfxEngine.names.length} · ${name}`)).catch((e) =>
    console.warn('[sfx]', e),
  );
  await sfxDone;
  audio.progress(0.9, 'decodificando PSG + FM + Suno (Web Audio)…');
  await AE.load();
  audio.done(`PSG + FM + Suno + ${SfxEngine.ready ? SfxEngine.names.length : 0} efeitos MSX`);
}

function hideMapAfterGame() {
  const el = document.getElementById('stagemap');
  if (!el || !el.classList.contains('show')) return;
  // black hold already lasted 0.5 s; reveal the stage under the black, then cut the cover
  const cut = () => {
    releaseGame();
    requestAnimationFrame(() => {
      el.style.transition = 'none';
      el.classList.remove('on', 'show', 'black');
    });
  };
  const t0 = performance.now();
  const wait = () => {
    if (window.__started || performance.now() - t0 > 2000) requestAnimationFrame(cut);
    else requestAnimationFrame(wait);
  };
  requestAnimationFrame(wait);
}

loader.onStart(() => {
  if (AE) AE.stopTitle(0.3); // MSX title tune off; the stage music takes over
  SfxEngine.unlock();
  hideMapAfterGame();
  if (!AE || !AE.ready) return;
  try {
    AE.unlock();
    AE.play(0);
  } catch (e) {
    console.warn('[audio] play', e);
  }
});

// 3D title screen behind the loader (own canvas / renderer). Never blocks or breaks the game if it fails.
let title = null;
let titleStarted = false;
function startTitle() {
  if (titleStarted) return;
  titleStarted = true;
  const canvas = document.getElementById('title-canvas');
  if (!canvas) return;
  import('./TitleScene.js')
    .then((m) => m.startTitleScene({ canvas }))
    .then((ts) => {
      title = ts;
      if (loader.started) ts.dispose();
    })
    .catch((e) => console.warn('[title]', e));
}
loader.onStart(() => {
  // the loader fades out in 0.65 s; free the title's GPU context right after
  window.setTimeout(() => title && title.dispose(), 1100);
});

const audioDone = splashCleared.then(() => loadAudio()).catch((err) => {
  // never block the game on audio: mark the row as unavailable and keep going
  console.warn('[audio]', err);
  audio.done('indisponível — jogo segue sem música');
  audio.row && audio.row.classList.add('warn');
});

async function fetchWithProgress(url, onFrac, init) {
  const res = await fetch(url, init);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  const total = +res.headers.get('Content-Length') || 0;
  if (!res.body || !total) {
    const n = (await res.arrayBuffer()).byteLength;
    onFrac(1, n, n);
    return;
  }
  const reader = res.body.getReader();
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    got += value.length;
    onFrac(got / total, got, total);
  }
}

(async () => {
  try {
    await splashCleared;
    if (AE) AE.loadTitle().catch(() => {});
    libs.start('three.module.js');
    // warm the HTTP cache with real progress, then the module graph imports from it
    await fetchWithProgress(new URL('../vendor/three.module.js', import.meta.url).href, (f) => libs.progress(f * 0.85, `three.module.js ${Math.round(f * 100)}%`));
    libs.progress(0.9, 'GLTFLoader · PMREM · shaders…');
    startTitle();
    await import('./main.js');
    libs.done('Three.js r170 + PMREM/IBL');
    await Promise.all([window.__boot, audioDone]);
  } catch (err) {
    libs.state !== 'done' ? libs.fail(err) : console.error(err);
  }
})();
