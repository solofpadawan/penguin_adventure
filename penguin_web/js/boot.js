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
const audio = loader.task('audio', 'Áudio (trilha sonora + efeitos MSX)', 3);
const AE = window.AudioEngine || null; // classic script js/AudioEngine.js, loaded before this module
installAudioBar(AE);
SfxEngine.linkMute(AE);

/**
 * Soundtrack modes to prefetch. The original Konami PSG files are optional: when
 * manifest stage1.psg.available is false they are not requested at all (a 404 would
 * show up as a console error even if the rejection is caught).
 */
async function soundtrackModes() {
  const modes = ['fm', 'suno'];
  try {
    const manUrl = new URL('../assets/audio/manifest.json', import.meta.url).href;
    const res = await fetch(manUrl, { cache: 'force-cache' });
    if (!res.ok) return modes;
    const man = await res.json();
    const psg = man.stage1 && man.stage1.psg;
    if (psg && psg.available !== false) modes.unshift('psg');
  } catch (e) { /* AudioEngine.load reports a broken manifest */ }
  return modes;
}

/** Download the shipped soundtrack files with real byte progress (fills the HTTP cache), then let AudioEngine decode them. */
async function loadAudio() {
  if (!AE) throw new Error('AudioEngine.js não carregou');
  const probe = document.createElement('audio');
  const ext = probe.canPlayType('audio/ogg; codecs="vorbis"') ? 'ogg' : 'mp3';
  const modes = await soundtrackModes();
  const urls = modes.map((m) => new URL(`../assets/audio/stage1_${m}.${ext}`, import.meta.url).href);
  const got = urls.map(() => 0);
  const tot = urls.map(() => 0);
  const paint = () => {
    if (!tot.length || tot.some((n) => !n)) return;
    const T = tot.reduce((a, b) => a + b, 0);
    const G = got.reduce((a, b) => a + b, 0);
    if (T) audio.progress((0.8 * G) / T, `${(G / 1048576).toFixed(1)}/${(T / 1048576).toFixed(1)} MB (${ext})`);
  };
  audio.start(`${modes.map((m) => 'stage1_' + m).join(' + ')} (.${ext})`);
  await Promise.all(
    urls.map((u, i) =>
      fetchWithProgress(u, (f, g, t) => {
        got[i] = g;
        tot[i] = t;
        paint();
      }, { cache: 'force-cache' }).catch((e) => console.warn('[audio] prefetch', e)),
    ),
  );
  audio.progress(0.8, 'efeitos MSX (11 × WAV)…');
  const sfxDone = SfxEngine.load((f, name) => audio.progress(0.8 + 0.08 * f, `efeitos MSX ${Math.round(f * 11)}/11 · ${name}`)).catch((e) =>
    console.warn('[sfx]', e),
  );
  await sfxDone;
  audio.progress(0.9, `decodificando ${modes.join(' + ')} (Web Audio)…`);
  await AE.load();
  const loaded = ['psg', 'fm', 'suno'].filter((id) => AE.has && AE.has(id));
  audio.done(`${(loaded.join(' + ') || 'sem trilha')} + ${SfxEngine.ready ? SfxEngine.names.length : 0} efeitos MSX`);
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
