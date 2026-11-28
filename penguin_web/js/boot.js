import { loader } from './Loader.js';
import { installAudioBar } from './AudioBar.js';
import { SfxEngine } from './SfxEngine.js';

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

loader.onStart(() => {
  SfxEngine.unlock();
  if (!AE || !AE.ready) return;
  try {
    AE.unlock();
    AE.play(0);
  } catch (e) {
    console.warn('[audio] play', e);
  }
});

const audioDone = loadAudio().catch((err) => {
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
    libs.start('three.module.js');
    // warm the HTTP cache with real progress, then the module graph imports from it
    await fetchWithProgress(new URL('../vendor/three.module.js', import.meta.url).href, (f) => libs.progress(f * 0.85, `three.module.js ${Math.round(f * 100)}%`));
    libs.progress(0.9, 'GLTFLoader · PMREM · shaders…');
    await import('./main.js');
    libs.done('Three.js r170 + PMREM/IBL');
    await Promise.all([window.__boot, audioDone]);
  } catch (err) {
    libs.state !== 'done' ? libs.fail(err) : console.error(err);
  }
})();
