import * as THREE from 'three';
import { COLORS, STEER_CFG, CAMERA_CFG, CELEBRATE_CAM, MSX_CFG, roadSurfaceY, roadSurfaceSlope } from './config.js';
import { GOAL_PLATFORM } from './GoalPlatform.js';
import { Input } from './Input.js';
import { installTouchControls } from './TouchControls.js';
import { Track } from './Track.js';
import { Road } from './Road.js';
import { Forest } from './Forest.js';
import { Clouds } from './Clouds.js';
import { Penguin } from './Penguin.js';
import { FlightCloud } from './FlightCloud.js';
import { StageObjects, HEART_COLOR, HEART_DEPTH, HEART_HALF, HEART_HIT_TOL, heartOverlapsPenta } from './StageObjects.js';
import { STAGE1 } from './stage1Data.js';
import { Cinematic } from './Cinematic.js';
import { loader } from './Loader.js';
import { SfxEngine } from './SfxEngine.js';

/*
 * Penguin Adventure 3D — Stage 1 (Trilha da Floresta), MSX-faithful rules.
 *
 * Logic runs on a fixed 60 Hz tick (the MSX H.TIMI/VBlank rate). All numbers come from the ROM
 * extraction (js/stage1Data.js ← data/stage1_rom_extract.json):
 *   speedVal (E4C0) = ticks per DIST unit: start 23, top 6 (4 with the capsule boost), slowest 25
 *   UP: −1 every 6 ticks · DOWN: +1 every 4 ticks · no input: speed is kept
 *   world speed = U·60/(speedVal+1), U = 4 m per DIST → 10.0 / 34.3 / 9.23 m/s
 *   TIME: −1 every 32 ticks · jump: 44 ticks airborne (edge-triggered) · stumble 80 ticks · crevasse wait 32 ticks
 *   59 scripted spawns, each hits 13 DIST after it appears; craters launch a fish 6 DIST after appearing.
 */

const TICK = 1 / 60;
/*
 * Stumble = 3 one-legged hops, straight from ROM 02:98B0 (E20B hop counter, E20C step counter, Y += table every 4 ticks):
 *   hop 1: ticks  0–32, table 9953 (−3 −2 −2 −1 | +1 +2 +2 +3) → 8 px high, SFX 0x07 at tick 0
 *   hop 2: ticks 32–56, table 995B (−2 −2 −1 | +1 +2 +2)       → 5 px high, SFX 0x08 at tick 32
 *   hop 3: ticks 56–80, table 995B                             → 5 px high, SFX 0x09 at tick 56 (+ 0x09 on the last landing)
 * stumble.wav onsets measured at 0.000 / 0.515 / 0.913 / 1.311 s = ticks 0 / 31 / 55 / 79.
 * Heights keep the ROM 8:5 ratio, scaled down so the hops stay snappy (0.60 m / 0.375 m).
 */
const STUMBLE_HOPS = [
  [0, 32, 0.6],
  [32, 56, 0.375],
  [56, 80, 0.375],
];
function stumbleHopY(t) {
  for (const [a, b, h] of STUMBLE_HOPS) {
    if (t >= a && t <= b) {
      const u = (t - a) / (b - a);
      return h * 4 * u * (1 - u);
    }
  }
  return 0;
}
const U = STAGE1.metersPerDist;
const LANE = STEER_CFG.maxOffset; // x_norm ±1 (ROM X 0x14..0xCC around 0x70)
const PX = LANE / 92; // one ROM pixel of lateral movement, in metres

const canvas = document.getElementById('canvas');
const el = {
  rest: document.getElementById('hud-rest'),
  time: document.getElementById('hud-time'),
  timeCell: document.getElementById('cell-time'),
  fish: document.getElementById('hud-fish'),
  score: document.getElementById('hud-score'),
  gauge: document.getElementById('hud-gauge'),
  kmh: document.getElementById('hud-kmh'),
  toast: document.getElementById('toast'),
  hint: document.getElementById('hint'),
  stageTag: document.getElementById('stage-tag'),
  overlay: document.getElementById('overlay'),
  overlayTitle: document.getElementById('overlay-title'),
  overlayRows: document.getElementById('overlay-rows'),
  overlayBtn: document.getElementById('overlay-btn'),
};

function showFatal(message) {
  const div = document.createElement('div');
  div.id = 'webgl-error';
  div.textContent = message;
  document.getElementById('game').appendChild(div);
}

// ------------------------------------------------------------------ renderer / scene
// Phones/tablets (coarse pointer or mobile UA): cap the pixel ratio and soften shadows. Desktop is unchanged.
const MOBILE_GFX = !!(window.matchMedia && matchMedia('(pointer: coarse)').matches)
  || /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '');
window.__PA_MOBILE_GFX = MOBILE_GFX;
const DPR_CAP = MOBILE_GFX ? 1.25 : 2;

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: !window.__PA_MOBILE_GFX,
  alpha: false,
  powerPreference: window.__PA_MOBILE_GFX ? 'low-power' : 'high-performance',
  preserveDrawingBuffer: true,
  stencil: true, // crevasse openings cut the road via the stencil buffer
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, DPR_CAP));
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.setClearColor(COLORS.sky, 1);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = MOBILE_GFX ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color(COLORS.sky);
scene.fog = new THREE.Fog(COLORS.fog, 85, 255);

const camera = new THREE.PerspectiveCamera(
  CAMERA_CFG.fov,
  window.innerWidth / Math.max(window.innerHeight, 1),
  CAMERA_CFG.near,
  CAMERA_CFG.far
);
camera.position.set(0, CAMERA_CFG.height, CAMERA_CFG.back);

// Warm afternoon sun from the right (+X), moderately low and slightly up the road, so the right-hand
// spruces throw long jagged shadows diagonally across the red dirt (ref-realistic-forest.png).
scene.add(new THREE.HemisphereLight(0xcfe6ff, 0x8a4a2c, 1.05));
const sunTarget = new THREE.Object3D();
sunTarget.position.set(2, 0, -32);
scene.add(sunTarget);
const SUN_DIR = new THREE.Vector3(0.55, 0.5, -0.4).normalize(); // a bit lower (was y 0.74) so the spruce shadows still reach across the wider road
const sun = new THREE.DirectionalLight(0xfff0d2, 2.7);
sun.position.copy(sunTarget.position).addScaledVector(SUN_DIR, 120);
sun.target = sunTarget;
sun.castShadow = true;
sun.shadow.mapSize.set(MOBILE_GFX ? 1024 : 2048, MOBILE_GFX ? 1024 : 2048);
Object.assign(sun.shadow.camera, { left: -62, right: 62, top: 62, bottom: -62, near: 20, far: 260 });
sun.shadow.camera.updateProjectionMatrix();
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.03;
sun.shadow.radius = 3;
scene.add(sun);
const fill = new THREE.DirectionalLight(0xb8d8ff, 0.35);
fill.position.set(-8, 6, 4);
scene.add(fill);
// Soft rim light from up the road: outlines Penta's velvety black back against the dirt road.
const rim = new THREE.DirectionalLight(0xdff4ff, 0.55);
rim.position.set(2, 6, -10);
scene.add(rim);

// ------------------------------------------------------------------ loader: track every texture file (PAM-9)
const texTask = loader.task('textures', 'Texturas PBR & Terreno', 2);
const tex = { started: 0, ended: 0, files: new Set(), resolve: null };
const texDone = new Promise((r) => (tex.resolve = r));
{
  const mgr = THREE.DefaultLoadingManager;
  const isTex = (u) => /\/assets\/textures\//.test(u);
  const name = (u) => u.split('/').pop().split('?')[0];
  const origStart = mgr.itemStart.bind(mgr);
  const origEnd = mgr.itemEnd.bind(mgr);
  const origError = mgr.itemError.bind(mgr);
  mgr.itemStart = (u) => {
    if (isTex(u)) {
      tex.started++;
      texTask.progress(tex.ended / tex.started, `0/${tex.started}`);
    }
    origStart(u);
  };
  mgr.itemEnd = (u) => {
    if (isTex(u)) {
      tex.ended++;
      tex.files.add(name(u));
      texTask.progress(tex.ended / tex.started, `${tex.ended}/${tex.started} · ${name(u)}`);
      if (tex.ended === tex.started && tex.sealed) tex.resolve();
    }
    origEnd(u);
  };
  mgr.itemError = (u) => {
    if (isTex(u)) texTask.fail(new Error(`Falha: ${name(u)}`));
    origError(u);
  };
}

const track = new Track({
  dist: STAGE1.header.DIST,
  metersPerDist: U,
  curves: STAGE1.curves, // Stage 1: none (ROM)
  elevation: STAGE1.elevation.controlPoints, // invented hills, flat finish from DIST 60
});
const playerFrame = track.createFrame();
const road = new Road(track);
const forest = new Forest(track);
const clouds = new Clouds(track);
const objects = new StageObjects(track, STAGE1, LANE);
scene.add(road.group, forest.group, clouds.group, objects.group);

const penguin = new Penguin({ colorTheme: 'classic' });
penguin.root.scale.setScalar(1.22);
scene.add(penguin.root);
const flightCloud = new FlightCloud();
penguin.root.add(flightCloud.group);
const PENTA_HEIGHT = 1.38 * 1.22;
// Fallback until the GLB is measured (half-width / height from feet / half-depth).
let PENTA_BOX = { hw: 0.62, hh: PENTA_HEIGHT, hd: 0.55 };
function measurePentaBox() {
  const root = penguin.root;
  const pos = root.position.clone();
  const quat = root.quaternion.clone();
  root.position.set(0, 0, 0);
  root.quaternion.identity();
  root.updateWorldMatrix(true, true);
  const box = new THREE.Box3();
  root.traverse((o) => {
    if (!o.isMesh || o === penguin.parts.shadow) return;
    box.expandByObject(o);
  });
  root.position.copy(pos);
  root.quaternion.copy(quat);
  root.updateWorldMatrix(true, true);
  if (box.isEmpty()) return;
  PENTA_BOX = {
    hw: Math.max(Math.abs(box.min.x), Math.abs(box.max.x)),
    hh: Math.max(0.2, box.max.y - Math.min(0, box.min.y)),
    hd: Math.max(Math.abs(box.min.z), Math.abs(box.max.z)),
  };
}


const trackModel = (id, label, promise, file) => {
  const t = loader.task(id, label, 2).start(file);
  promise.then(() => t.done(file), (e) => t.fail(e));
};
trackModel('penta', 'Modelo 3D do Penta (penta.glb)', penguin.ready, 'penta.glb');
trackModel('fish', 'Modelo 3D do Peixe (fish.glb)', objects.fishReady, 'fish.glb');
trackModel('spruce', 'Floresta 3D — Pinheiros (spruce.glb)', forest.ready, 'spruce.glb');
// all texture loads were queued synchronously by the constructors above
tex.sealed = true;
if (tex.ended === tex.started) tex.resolve();
texDone.then(() => texTask.done(`${tex.files.size} arquivos`));

const assetsLoaded = Promise.all([penguin.ready, objects.fishReady, forest.ready, texDone]);
assetsLoaded
  .then(() => {
    penguin.root.traverse((o) => {
      if (o.isMesh && o !== penguin.parts.shadow) o.castShadow = true;
    });
    measurePentaBox();
    window.__pentaReady = true;
    window.__assetsReady = true;
  })
  .catch((err) => {
    console.error(err);
    showFatal('Não foi possível carregar os modelos 3D (assets/models/penta.glb / fish.glb / spruce.glb).');
  });

// ------------------------------------------------------------------ cinematic lighting (key L)
const cinematic = new Cinematic(renderer, scene, camera, SUN_DIR);
objects.balloonEnvMap = cinematic.envMap;

const LIGHT_STD = { hemi: 1.05, sun: 2.7, fill: 0.35, rim: 0.55 };
const LIGHT_CIN = { hemi: 0.32, sun: 3.1, fill: 0.12, rim: 0.4 };
const hemiLight = scene.children.find((o) => o.isHemisphereLight);
function setCinematicLighting(on, { silent = false } = {}) {
  on = !!on;
  cinematic.apply(on);
  const L = on ? LIGHT_CIN : LIGHT_STD;
  hemiLight.intensity = L.hemi;
  sun.intensity = L.sun;
  fill.intensity = L.fill;
  rim.intensity = L.rim;
  road.setCinematic(on);
  forest.setCinematic(on);
  objects.setCinematic(on);
  penguin.contactScale = on ? 0.72 : 1;
  penguin.contactOpacity = on ? 1.25 : 1;
  if (!silent) toast(on ? 'ILUMINAÇÃO CINEMÁTICA: ON (L)' : 'ILUMINAÇÃO PADRÃO (L)', 1100);
}
window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyL' && !e.repeat) setCinematicLighting(!cinematic.enabled);
});

const input = new Input();
let hintTimer = 0;
function scheduleHintFade() {
  if (!el.hint) return;
  el.hint.classList.remove('is-faded');
  window.clearTimeout(hintTimer);
  hintTimer = window.setTimeout(() => el.hint.classList.add('is-faded'), 4800);
}

// ------------------------------------------------------------------ game state
const SP = STAGE1.speed;
const JUMP_TICKS = STAGE1.jump.airborneTicks;
const JUMP_PROFILE = STAGE1.jump.profileTicksToPx;
const JUMP_SCALE = MSX_CFG.jumpPeakMeters / STAGE1.jump.peakPx;

function jumpHeight(t) {
  if (t <= 0 || t >= JUMP_TICKS) return 0;
  for (let i = 0; i < JUMP_PROFILE.length - 1; i++) {
    const [t0, p0] = JUMP_PROFILE[i];
    const [t1, p1] = JUMP_PROFILE[i + 1];
    if (t >= t0 && t <= t1) {
      const k = (t - t0) / (t1 - t0);
      const px = p0 + (p1 - p0) * k;
      return -px * JUMP_SCALE;
    }
  }
  return 0;
}

const speedMps = (v) => (U * 60) / (v + 1);

let G;
function newGame() {
  return {
    mode: 'play', // play | clear | timeover
    action: 'run', // run | jump | stumble | fall | room | fly (ROM E203=0x0F) | flyLand (0x11)
    tick: 0,
    s: 0,
    prevS: 0,
    x: 0,
    prevX: 0,
    y: 0,
    prevY: 0,
    vx: 0,
    speedVal: SP.start,
    upCount: 0,
    downCount: 0,
    boostTicks: 0,
    jumpT: 0,
    jumpBase: 0,
    jumpSteer: 0,
    steerIn: 0,
    stumbleT: 0,
    stumbleDir: 1,
    fallT: 0,
    fallObj: null,
    roomT: 0,
    roomObj: null,
    time: STAGE1.header.TIME,
    timeTicks: 0,
    fish: 0,
    score: 0,
    nextSpawn: 0,
    capsulesDone: new Set(),
    happyT: 0,
    yellowT: 0, // yellow heart power: ticks left (ROM E1F2, 0x0400 at pickup; E1F1 = yellowT > 0)
    yellowAge: 0,
    flyT: 0, // cyan heart flight: ticks left (ROM E1F4, 0x0400 at pickup; E1F0 = flyT > 0)
    flyAge: 0,
    flyPx: 0, // height above the road in ROM pixels (ROM Y = 0x90 - flyPx)
    flyIdx: 12, // ROM E212: index into the flap table
    flyDelta: 0, // ROM E214: current vertical step per 4 ticks (ROM Y direction: negative = up)
    flyEase: 0, // visual-only: smooths the instant jump to the start height
    clearT: 0,
    clearStartS: 0,
    clearStopS: 0,
    endT: 0,
    timeBonus: 0,
    god: false,
    clearScale: 1,
  };
}

// ------------------------------------------------------------------ BGM (js/AudioEngine.js, PAM-10)
const AE = window.AudioEngine || null;
function bgm(action) {
  if (!AE || !AE.ready) return;
  try {
    if (action === 'restart') AE.play(0);
    else if (action === 'stop') AE.stop();
  } catch (e) {
    console.warn('[bgm]', e);
  }
}

// ------------------------------------------------------------------ SFX (original MSX PSG effects, js/SfxEngine.js)
/** Play an effect — never during the loading gate / shader warm-up. */
function sfx(name) {
  if (gated || warming) return;
  try {
    SfxEngine.play(name);
  } catch (e) {
    console.warn('[sfx]', e);
  }
}

let stageTagTimer = 0;
function showStageTag() {
  if (!el.stageTag) return;
  el.stageTag.classList.remove('is-faded');
  window.clearTimeout(stageTagTimer);
  // visible ~3 s after the stage starts (and after each restart), then fade out in 0.5 s
  stageTagTimer = window.setTimeout(() => el.stageTag.classList.add('is-faded'), 3000);
}

function resetGame({ silent = false, music = !silent } = {}) {
  objects.reset();
  flightCloud.hide();
  const god = G ? G.god : false;
  G = newGame();
  G.god = god;
  input.clearPresses();
  hideOverlay();
  if (!silent) {
    toast('FASE 1 — VAI, PENTA!', 1600);
    showStageTag();
  }
  SfxEngine.stopAll();
  if (AE && AE.ready) { try { AE.stopPower(0.08); } catch (e) { /* no overlay */ } }
  if (music && !gated) bgm('restart');
}

const dist = () => STAGE1.header.DIST - G.s / U;
const xNorm = () => G.x / LANE;
const romX = () => 0x70 + xNorm() * 92;

// ------------------------------------------------------------------ toasts / overlay
let toastTimer = 0;
function toast(text, ms = 1400) {
  el.toast.textContent = text;
  el.toast.classList.add('show');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el.toast.classList.remove('show'), ms);
}

function showOverlay(title, rows, bad = false) {
  el.overlayTitle.textContent = title;
  el.overlayTitle.classList.toggle('bad', bad);
  el.overlayRows.innerHTML = rows
    .map(([k, v, cls]) => `<div class="row ${cls || ''}"><span>${k}</span><span>${v}</span></div>`)
    .join('');
  el.overlay.classList.remove('hidden');
}

function hideOverlay() {
  el.overlay.classList.add('hidden');
}

el.overlayBtn.addEventListener('click', () => resetGame());

// ------------------------------------------------------------------ spawning (ROM spawn list)
function spawnUpTo(d) {
  const list = STAGE1.spawns;
  while (G.nextSpawn < list.length && d <= list[G.nextSpawn].spawnDist) {
    const rec = list[G.nextSpawn++];
    {
      let type = rec.type;
      if (rec.aimed && STAGE1.aimedCodes[rec.code]) {
        // ROM table 0A:84A0: [2*(code-0x27) + (X >= 0x70)] — follows the penguin's side at spawn time
        type = STAGE1.aimedCodes[rec.code][romX() >= 0x70 ? 1 : 0];
      }
      const obj = objects.spawnObstacle(rec, type, G.tick);
      if (obj && obj.s < G.s - 0.01) obj.resolved = true; // (warp) already behind us
    }
  }
}

function launchFishUpTo(d) {
  for (const o of objects.objects) {
    if (o.cat !== 'crater' || o.fishLaunched || o.rec.fishLaunchDist == null) continue;
    if (d > o.rec.fishLaunchDist) continue;
    o.fishLaunched = true;
    if (objects.fish.length >= 3) continue; // 3 fish slots (E3A0)
    if (o.s - G.s < 3) continue; // (warp) crater already too close
    const X = romX();
    const left = o.type === '01';
    const start = left ? STAGE1.fish.startPx.left_crater[0] : STAGE1.fish.startPx.right_crater[0];
    const dir = left ? (X < 0x46 ? -1 : 1) : (X < 0xaa ? -1 : 1);
    objects.launchFish(o, G.s, dir, (start - 0x70) / 92);
  }
}

// ------------------------------------------------------------------ collisions (ROM 01:707C)
function inRange(x, r) {
  return x >= r[0] && x < r[1];
}

function startStumble(obj) {
  G.action = 'stumble';
  G.stumbleT = 0;
  sfx('stumble'); // ROM 0x07 → 0x08 → 0x09 ×2
  G.jumpT = 0;
  G.y = 0;
  const c = obj ? obj.center : 0;
  G.stumbleDir = G.x >= c ? 1 : -1;
}

function startFall(obj) {
  G.action = 'fall';
  G.fallT = 0;
  sfx('fall'); // ROM 0x0B
  G.fallObj = obj;
  G.jumpT = 0;
  toast(obj.secret ? 'CAIU NA FENDA! ↓ WARP · ESPAÇO sai' : 'CAIU NA FENDA!', 1200);
}

function enterRoom(obj) {
  G.action = 'room';
  G.roomT = 0;
  G.roomObj = obj;
  if (G.yellowT > 0) endYellow({ restoreBgm: false }); // the room has its own music
  const room = obj.secret ? obj.secret.room : 3;
  sfx(room === 2 ? 'warp' : 'shop'); // ROM 0xC5 warp jingle / 0x92 barter-room music
  if (room === 2) toast('WARP · CAVERNA DE GELO (em breve)', 2000);
  else if (room === 4) toast('LOJA SECRETA “COMPRE ALGO!” (em breve)', 2000);
  else toast('LOJA SECRETA (em breve)', 2000);
}

function climbOut() {
  // ROM: new SPACE press after the wait climbs out and resets speed to 23
  G.action = 'jump';
  G.jumpT = 0;
  G.jumpBase = G.y;
  G.jumpSteer = 0; // climbing out of a crevasse goes straight up
  sfx('jump'); // the ROM reuses the jump effect (0x03) when Penta climbs out
  G.speedVal = SP.start;
  G.upCount = G.downCount = 0;
}

function checkCollisions() {
  for (const o of objects.objects) {
    if (o.resolved) continue;
    if (!(G.prevS < o.s && G.s >= o.s)) continue;
    o.resolved = true;
    if (G.god || (G.yellowT > 0 && MSX_CFG.yellowShield)) continue;
    const airborne = G.action === 'jump';
    if (airborne) continue; // jumping clears every type
    const x = G.x;
    if (!inRange(x, o.range)) continue;
    if (flying()) {
      // ROM 01:70D1 / 7205 / 72C4 / 7317: cracks, secret holes and crevasses need E203 == 0 → immune while flying;
      // craters only test Penta's height (E204 >= 0x88 = 8 px or less above the road).
      if (o.cat === 'crater' && G.flyPx <= MSX_CFG.cyanCraterPx) {
        endFly({ toRun: false });
        startStumble(o);
        break;
      }
      continue;
    }
    if (o.cat === 'crater' || o.cat === 'crack') {
      startStumble(o);
    } else if (o.cat === 'secret') {
      if (o.inner && inRange(x, o.inner)) enterRoom(o);
      else startStumble(o);
    } else if (o.cat === 'crevasse') {
      if (o.inner && inRange(x, o.inner)) startFall(o);
      else startStumble(o);
    }
    if (G.action !== 'run') break;
  }
}

function catchFish(f) {
  objects.removeFish(f);
  G.fish += 1;
  G.score += 500;
  sfx('fish'); // ROM 0x0C
  G.happyT = 40;
  objects.burst(new THREE.Vector3(G.x, G.y + PENTA_HEIGHT * 0.75, 0), 16);
  toast('+500  PEIXE!', 700);
}

function updateFish() {
  for (const f of [...objects.fish]) {
    f.t += 1;
    const p = StageObjects.fishPose(f, f.t, LANE);
    const canCatch = G.action === 'run' || G.action === 'jump' || G.action === 'stumble' || flying();
    if (canCatch && Math.abs(p.relD) < 1.0 && Math.abs(p.x - G.x) < 0.95 && p.h > G.y - 0.2 && p.h < G.y + PENTA_HEIGHT + 0.25) {
      catchFish(f);
      continue;
    }
    if (f.t >= STAGE1.fish.lifeTicks + 6 || p.relD < -10) objects.removeFish(f);
  }
}

// ------------------------------------------------------------------ yellow heart power (ROM 03:B35E, 02:929F)
// TMS9918 palette, ROM order of the rainbow: the tick counter's low nibble (15…0) is written into Penta's
// black sprite colour bytes (EE83/EE87/EE8B/EE8F) — white, grey, magenta, green, … dark blue, light green,
// medium green, black(1) and transparent(0). Black/transparent show Penta's own dark feathers.
const MSX_RAINBOW = [0xffffff, 0xcccccc, 0xb766b5, 0x3aa241, 0xded087, 0xccc35e, 0xff897d, 0xdb6559, 0x65dbef, 0xb95e51, 0x8076f1, 0x5955e0, 0x5fdc6c, 0x3eb849, null, null];
const yellowColor = new THREE.Color();
const yellowFrom = new THREE.Color();
function yellowTint(age) {
  // age in ticks (fractional): palette entry n → colour index (15 − n), one entry per tick, smooth between ticks
  const n = ((Math.floor(age) % 16) + 16) % 16;
  const f = age - Math.floor(age);
  const hexOf = (k) => MSX_RAINBOW[k % 16];
  const a = hexOf(n);
  const b = hexOf(n + 1);
  yellowFrom.set(a == null ? 0x1e2126 : a);
  yellowColor.set(b == null ? 0x1e2126 : b);
  return yellowFrom.lerp(yellowColor, f);
}

let yellowBgmGen = 0;
function startYellow() {
  // ROM 03:B35E: E1F1 = 1, E1F2 = 0x0400, sound 0x28 then invincibility music (replaces the stage track).
  // The remake plays Saulo's Suno track in every music mode (AudioEngine.playPower); 0x5C is the ROM BGM.
  yellowBgmGen += 1;
  G.yellowT = MSX_CFG.yellowTicks;
  G.yellowAge = 0;
  bgm('stop');
  sfx('yellow_pick'); // ROM 0x28
  if (AE && AE.ready) {
    try { AE.playPower(); } catch (e) { console.warn('[yellow bgm]', e); }
  }
  G.happyT = 40;
  objects.burst(new THREE.Vector3(G.x, G.y + PENTA_HEIGHT, 0), 26, 0xfff06a);
  toast('CORAÇÃO AMARELO!', 1500);
}

function endYellow({ restoreBgm = true } = {}) {
  if (G.yellowT <= 0 && !G.yellowAge) return;
  G.yellowT = 0;
  G.yellowAge = 0;
  if (G.flyT > 0 && restoreBgm) return; // the cyan flight keeps the same power music going
  const gen = yellowBgmGen;
  if (AE && AE.ready) {
    try { AE.stopPower(0.25); } catch (e) { /* already stopped */ }
  }
  // Restart the stage music after the short fade so the two tracks don't slam into each other.
  // A new pickup bumps yellowBgmGen and cancels this restart.
  if (restoreBgm) {
    window.setTimeout(() => {
      if (yellowBgmGen === gen && (!G || (G.yellowT <= 0 && G.flyT <= 0))) bgm('restart');
    }, 250);
  }
}

/** ROM 02:929F, once per logic tick. */
function yellowTick() {
  if (G.yellowT <= 0) return;
  G.yellowT -= 1;
  G.yellowAge += 1;
  if (G.yellowT === 0) {
    endYellow();
    return;
  }
  // last 0x80 ticks: warning blip (0x1B) every 16 ticks (E003 & 0x0F == 0)
  if (G.yellowT < 0x80 && G.yellowT >= 4 && G.tick % 16 === 0) sfx('yellow_warn');
}

// ------------------------------------------------------------------ cyan heart flight (ROM 03:B331, 02:9EAD, 02:9FC9)
// E203 = 0x0F: Penta rides a small cloud 32 px above the road; the jump key flaps (flap table 02:9C74, one step per 4 ticks),
// otherwise he sinks 1 px/tick. Steering and speed are the normal running ones. 0x0400 ticks, then the cloud vanishes
// (stage music restored) and Penta drops 3 px/tick to the road (E203 = 0x11) with sound 0x20 on touch-down.
const FLAP_TABLE = [-4, -3, -3, -2, -2, -1, -1, -1, 1, 2, 3, 4]; // ROM Y deltas per 4 ticks (negative = up)
const flying = () => G.action === 'fly' || G.action === 'flyLand';
const flyY = (px) => px * MSX_CFG.cyanMetersPerPx;

function startFly() {
  const oldY = G.y;
  yellowBgmGen += 1;
  G.action = 'fly';
  G.flyT = MSX_CFG.cyanTicks;
  G.flyAge = 0;
  G.flyPx = MSX_CFG.cyanStartPx; // ROM Y = 0x70
  G.flyIdx = 0;
  G.flyDelta = 0;
  G.jumpT = 0;
  G.jumpBase = 0;
  G.y = flyY(G.flyPx);
  G.flyEase = oldY - G.y;
  bgm('stop');
  sfx('yellow_pick'); // ROM 0x28 then 0x5C (same tune as the yellow heart)
  if (AE && AE.ready && !(G.yellowT > 0 && AE.powerPlaying)) {
    try { AE.playPower(); } catch (e) { console.warn('[cyan bgm]', e); }
  }
  flightCloud.show();
  G.happyT = 0;
  objects.burst(new THREE.Vector3(G.x, G.y, 0), 22, 0xbfeaff);
  toast('CORAÇÃO AZUL! ESPAÇO bate as asas', 2200);
}

/** End of the flight (timer, touching the road, goal, crater, time over): cloud vanishes, stage music returns. */
function endFly({ restoreBgm = true, toRun = false } = {}) {
  if (G.flyT <= 0 && G.action !== 'fly') return;
  G.flyT = 0;
  G.flyAge = 0;
  G.flyEase = 0;
  flightCloud.hide();
  objects.burst(new THREE.Vector3(G.x, G.y, 0), 14, 0xffffff);
  if (G.yellowT <= 0) {
    const gen = yellowBgmGen;
    if (AE && AE.ready) {
      try { AE.stopPower(0.25); } catch (e) { /* already stopped */ }
    }
    if (restoreBgm) {
      window.setTimeout(() => {
        if (yellowBgmGen === gen && (!G || (G.yellowT <= 0 && G.flyT <= 0))) bgm('restart');
      }, 250);
    }
  }
  if (toRun) {
    G.action = 'run';
    G.y = 0;
    G.flyPx = 0;
  } else {
    G.action = 'flyLand';
  }
}

function flyStep(jumpPressed) {
  G.flyT -= 1;
  G.flyAge += 1;
  G.flyEase *= 0.78;
  if (G.flyT <= 0) {
    endFly();
    return;
  }
  // last 0x80 ticks: warning blip (0x1B) every 16 ticks (ROM 02:9F0A)
  if (G.flyT < 0x80 && G.flyT >= 4 && G.tick % 16 === 0) sfx('yellow_warn');
  if (jumpPressed) {
    // ROM 02:9EDB: flap restarts the table and cycles the heart colour (0xBBD6; cyan/yellow skipped while powered)
    G.flyIdx = 0;
    if (objects.capsules.length) sfx('capsule_cycle');
    objects.cycleCapsuleColors({ powerActive: true });
  }
  if (G.tick % 4 === 0 && G.flyIdx < FLAP_TABLE.length) G.flyDelta = FLAP_TABLE[G.flyIdx++];
  G.flyPx -= G.flyDelta / 4;
  if (G.flyPx > MSX_CFG.cyanCeilPx) G.flyPx = MSX_CFG.cyanCeilPx; // ROM: Y < 0x40 → 0x40
  if (G.flyPx < 0) {
    G.flyPx = 0; // ROM: Y >= 0x91 → the flight ends on the road
    endFly();
    G.y = 0;
    return;
  }
  G.y = flyY(G.flyPx);
}

function flyLandStep() {
  G.flyPx -= 3; // ROM 02:9FC9: Y += 3 per tick until it reaches the road
  if (G.flyPx <= 0) {
    G.flyPx = 0;
    G.y = 0;
    G.action = 'run';
    sfx('cyan_land'); // ROM 0x20
    return;
  }
  G.y = flyY(G.flyPx);
}

function updateCapsules(d) {
  for (const cd of STAGE1.capsuleDists) {
    if (!G.capsulesDone.has(cd) && d <= cd) {
      G.capsulesDone.add(cd);
      if (d > cd - 8) objects.spawnCapsule(xNorm(), G.s);
    }
  }
  for (const c of [...objects.capsules]) {
    c.t += 1;
    const p = StageObjects.capsulePose(c, c.t, LANE, G.s);
    c.relD = p.relD; c.x = p.x; c.h = p.h;
    // Pickup only when Penta's 3D body overlaps the visible heart mesh in x, y and z.
    // The old ROM 03:B2D9 32 px X window (~2.2 m) plus no depth check let a jump collect
    // the heart from HEART_DEPTH metres away without touching it.
    const canPick = c.colorIndex !== HEART_COLOR.CYAN || G.action === 'run' || G.action === 'jump' || flying(); // ROM 03:B2D9 ignores hearts while stumbling / in a crevasse
    if (canPick && heartOverlapsPenta(p, { x: G.x, y: G.y, relD: 0, ...PENTA_BOX })) {
      objects.removeCapsule(c);
      if (c.colorIndex === HEART_COLOR.CYAN) {
        startFly();
        continue;
      }
      if (c.colorIndex === HEART_COLOR.YELLOW) {
        startYellow();
        continue;
      }
      G.score += 1000;
      sfx('capsule'); // ROM 0x26
      G.boostTicks = MSX_CFG.boostTicks;
      G.happyT = 40;
      objects.burst(new THREE.Vector3(G.x, G.y + PENTA_HEIGHT, 0), 22, 0x8cff9a);
      toast('CORAÇÃO! TURBO  +1000', 1300);
      continue;
    }
    // Despawn only after a full sideways crossing (ROM: X < 0x08 or X >= 0xE9).
    // Do not despawn on depth: relD is held at HEART_DEPTH so Penta cannot overtake it.
    if (StageObjects.heartOffScreen(p.x, LANE)) objects.removeCapsule(c);
  }
}

// ------------------------------------------------------------------ fixed tick
function logicTick() {
  G.tick += 1;
  G.prevS = G.s;
  G.prevX = G.x;
  G.prevY = G.y;

  if (input.takePress('restart')) {
    resetGame();
    return;
  }

  if (G.mode !== 'play') {
    if (G.yellowT > 0) endYellow({ restoreBgm: false });
    if (flying()) endFly({ restoreBgm: false, toRun: true });
    tickEnd();
    return;
  }

  // TIME: −1 every 32 ticks (frozen inside rooms)
  if (G.action !== 'room') {
    G.timeTicks += 1;
    if (G.timeTicks % STAGE1.ticksPerTimeUnit === 0) {
      G.time = Math.max(0, G.time - 1);
      // ROM 02:921B: warning beep (0x19) on even TIME values below 15
      if (G.time > 0 && G.time < 15 && G.time % 2 === 0) sfx('time_low');
      if (G.time === 0) {
        G.mode = 'timeover';
        G.endT = 0;
        bgm('stop');
        sfx('time_over'); // ROM 0x8C + 0x8F
        toast('TIME OVER', 1800);
        return;
      }
    }
  }

  if (G.boostTicks > 0) {
    G.boostTicks -= 1;
    if (G.boostTicks === 0 && G.speedVal < SP.min) G.speedVal = SP.min;
  }
  if (G.happyT > 0) G.happyT -= 1;
  yellowTick();

  const d0 = dist();
  const canControl = G.action === 'run' || G.action === 'jump' || flying();

  // speed (ROM 02:91AD) — sticky: no input keeps the current speed
  if (canControl) {
    const up = input.up;
    const down = input.down;
    const minV = G.boostTicks > 0 ? SP.minWithItem : SP.min;
    if (up && !down) {
      G.downCount = 0;
      G.upCount += 1;
      if (G.upCount >= SP.upEveryTicks) {
        G.upCount = 0;
        if (G.speedVal > minV) G.speedVal -= 1;
      }
    } else if (down && !up) {
      G.upCount = 0;
      G.downCount += 1;
      if (G.downCount >= SP.downEveryTicks) {
        G.downCount = 0;
        if (G.speedVal < SP.max) G.speedVal += 1;
      }
    } else {
      G.upCount = 0;
      G.downCount = 0;
    }

    // steering: 1 px per tick (ROM E205), clamped to the road.
    // MSX: no air control — while airborne Penta keeps the direction captured at take-off.
    const steerIn = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    const steer = G.action === 'jump' ? G.jumpSteer : steerIn;
    G.steerIn = steerIn;
    G.vx = steer * PX * 60;
    G.x = THREE.MathUtils.clamp(G.x + steer * PX, -LANE, LANE);
  } else {
    G.vx = 0;
  }

  // jump (edge-triggered; disabled from DIST 30)
  const jumpPressed = input.takePress('jump');
  const downPressed = input.takePress('down');
  if (G.action === 'run' && jumpPressed && d0 > STAGE1.endOfStage.jumpDisabledDist) {
    G.action = 'jump';
    G.jumpT = 0;
    G.jumpBase = 0;
    G.jumpSteer = G.steerIn || 0; // lock the take-off direction (straight / left / right)
    sfx('jump'); // ROM 0x03
  }

  switch (G.action) {
    case 'fly':
      flyStep(jumpPressed);
      break;
    case 'flyLand':
      flyLandStep();
      break;
    case 'jump': {
      G.jumpT += 1;
      G.y = jumpHeight(G.jumpT) + G.jumpBase * Math.max(0, 1 - G.jumpT / (JUMP_TICKS * 0.5));
      if (G.jumpT >= JUMP_TICKS) {
        G.action = 'run';
        G.y = 0;
        G.jumpBase = 0;
        if (objects.capsules.length) sfx('capsule_cycle'); // ROM 0x0D with the colour cycle
        objects.cycleCapsuleColors({ powerActive: G.yellowT > 0 || G.flyT > 0 }); // ROM 0xBBD6 on landing (skips cyan/yellow while yellow is active)
      }
      break;
    }
    case 'stumble': {
      // ROM 02:98B0: ~80 ticks, DIST paused, pushed ~1 px/tick, speed reset to 23 at the end
      G.stumbleT += 1;
      G.x = THREE.MathUtils.clamp(G.x + G.stumbleDir * PX, -LANE, LANE);
      G.y = stumbleHopY(G.stumbleT); // 3 one-legged hops synced to the stumble SFX
      if (G.stumbleT >= STAGE1.stumbleTicks) {
        G.action = 'run';
        G.y = 0;
        G.speedVal = SP.start;
        G.upCount = G.downCount = 0;
      }
      break;
    }
    case 'fall': {
      // ROM 02:9961: 32-tick wait, then a new SPACE climbs out; DOWN enters a secret (even during the wait)
      G.fallT += 1;
      G.y = THREE.MathUtils.lerp(G.y, -0.74, 0.25); // head + shoulders peek over the rim (ref-crevasse-msx.png)
      if (G.fallObj && G.fallObj.secret && downPressed) {
        enterRoom(G.fallObj);
        break;
      }
      if (G.fallT === STAGE1.crevasseWaitTicks) toast(G.fallObj && G.fallObj.secret ? 'ESPAÇO: sair · ↓: WARP' : 'ESPAÇO para sair!', 1100);
      if (G.fallT >= STAGE1.crevasseWaitTicks && jumpPressed) climbOut();
      break;
    }
    case 'room': {
      G.roomT += 1;
      G.y = THREE.MathUtils.lerp(G.y, -1.9, 0.2);
      if (G.roomT >= 110) {
        G.y = -0.95;
        climbOut();
      }
      break;
    }
    default:
      G.y = 0;
  }

  // forward motion: continuous at the exact MSX rate, paused while stumbling / in a crevasse / room
  if (G.action === 'run' || G.action === 'jump' || flying()) {
    G.s += speedMps(G.speedVal) * TICK;
  }

  const d = dist();
  spawnUpTo(d);
  launchFishUpTo(d);
  checkCollisions();
  updateFish();
  updateCapsules(d);

  if (d <= STAGE1.endOfStage.goalDist) {
    if (flying()) endFly({ restoreBgm: false, toRun: true }); // ROM 06:6610: the flight timer is forced to 1 at the goal
    G.mode = 'clear';
    G.clearT = 0;
    // PAM-36c: ease exactly onto the platform centre (plus a small back bias)
    // over the 80-tick deceleration, so Penta stops in the middle instead of
    // short of it on the front lip.
    G.clearStartS = G.s;
    G.clearStopS = objects.goalS + GOAL_PLATFORM.stopBias;
    G.clearScale = 1;
    bgm('stop');
    sfx('clear'); // ROM 0x86 goal + 0xB0 fanfare
    G.timeBonus = G.time * 10;
    G.score += G.timeBonus;
    G.action = 'run';
    G.y = 0;
    toast('GOAL!', 1600);
  }
}

function tickEnd() {
  G.endT += 1;
  if (G.mode === 'clear') {
    G.clearT += 1;
    const dur = 80;
    if (G.clearT <= dur) {
      const u = G.clearT / dur;
      const frac = u * (2 - u); // integral of linear v=v0(1-u), lands on 1 at u=1
      G.s = G.clearStartS + (G.clearStopS - G.clearStartS) * frac;
    } else {
      G.s = G.clearStopS;
    }
    G.x *= 0.95; // towards the middle of the platform
    // PAM-32: stand still through the 180° turn, then small looping hops (the old 0.6 m bounce started mid-slide)
    const danceStart = 80 + Math.floor(48 * 0.65);
    if (G.clearT < danceStart) G.y = 0;
    else {
      const u = G.clearT - danceStart;
      G.y = Math.abs(Math.sin(u * 0.22)) * 0.2 * Math.min(1, u / 8);
    }
    updateFish();
    if (G.clearT === 136) {
      showOverlay('FASE CONCLUÍDA!', [
        ['TEMPO RESTANTE', String(G.time)],
        ['BÔNUS DE TEMPO', `+${G.timeBonus}`],
        ['PEIXES', String(G.fish)],
        ['PONTOS', String(G.score).padStart(6, '0'), 'total'],
      ]);
    }
  } else if (G.mode === 'timeover') {
    G.y = 0;
    // PAM-17: overlay after the fall + first foot kicks (~1.33 s, as the TIME OVER jingle ends)
    if (G.endT === 80) {
      showOverlay('TIME OVER', [
        ['FALTAVAM', `${Math.ceil(dist())} DIST`],
        ['PEIXES', String(G.fish)],
        ['PONTOS', String(G.score).padStart(6, '0'), 'total'],
      ], true);
    }
  }
  if (G.endT > 40 && (input.takePress('enter') || input.takePress('jump'))) resetGame();
}

// ------------------------------------------------------------------ rendering
// KV2 fit.js native picture is 256×212 (≈ 1.2075:1). In portrait the 3D view uses that
// same aspect, full width, top-aligned, and the pad lives in the space below (not a 36%/250 px cap).
const KV2_VIEW_ASPECT = 256 / 212;
function gameViewSize() {
  const w = window.innerWidth, vh = window.innerHeight;
  const port = vh > w * 1.02;
  const portTouch = !!(window.KV2_TOUCH_UI && port);
  if (portTouch) {
    const h = Math.max(1, Math.min(vh, Math.round(w / KV2_VIEW_ASPECT)));
    return { w, h, reserve: vh - h, portTouch };
  }
  return { w, h: Math.max(vh, 1), reserve: 0, portTouch: false };
}
function fitPortraitHud(portTouch) {
  const bar = document.getElementById('topbar');
  if (!bar) return;
  if (!portTouch) {
    bar.style.removeProperty('--hud-scale');
    return;
  }
  bar.style.setProperty('--hud-scale', '1');
  const need = bar.scrollWidth;
  const max = Math.max(1, window.innerWidth - 8);
  bar.style.setProperty('--hud-scale', String(Math.max(0.5, Math.min(1, max / Math.max(1, need)))));
}
function applyViewChrome(w, h, portTouch) {
  for (const id of ['hud', 'overlay']) {
    const el = document.getElementById(id);
    if (!el) continue;
    if (portTouch) {
      el.style.top = '0';
      el.style.left = '0';
      el.style.width = w + 'px';
      el.style.height = h + 'px';
      el.style.right = 'auto';
      el.style.bottom = 'auto';
    } else {
      el.style.top = el.style.left = el.style.width = el.style.height = el.style.right = el.style.bottom = '';
    }
  }
  document.documentElement.classList.toggle('penguintouch-port', portTouch);
  fitPortraitHud(portTouch);
}
function onResize() {
  const { w, h, portTouch } = gameViewSize();
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, DPR_CAP));
  renderer.setSize(w, h, false);
  const c = renderer.domElement;
  c.style.width = w + 'px';
  c.style.height = h + 'px';
  c.style.position = 'absolute';
  c.style.left = '0';
  c.style.top = '0';
  cinematic.setSize(w, h);
  applyViewChrome(w, h, portTouch);
}
window.addEventListener('resize', onResize);
installTouchControls(input);
onResize();

const view = { s: 0, x: 0, y: 0, camX: 0 };

let camOverride = null; // test/capture hook: fixed camera for promo shots
function updateCamera(dt) {
  if (camOverride) {
    camera.position.set(...camOverride.pos);
    camera.up.set(0, 1, 0);
    camera.lookAt(...camOverride.look);
    return;
  }
  const bank = playerFrame.bank || 0;
  const targetX = view.x * CAMERA_CFG.followX;
  view.camX += (targetX - view.camX) * Math.min(1, CAMERA_CFG.follow * dt);
  const lift = Math.max(0, view.y) * 0.35;
  // PAM-36c: on desktop, ease from the follow cam to a slightly further
  // framing that keeps the whole platform and both statues under the panel.
  // Portrait/mobile keep the follow-cam framing so the centred results panel
  // does not cover Penta (PAM-32 only raises the panel on desktop).
  const desktopCam = window.innerWidth >= 901 && !document.documentElement.classList.contains('penguintouch-port');
  const celeb = (G.mode === 'clear' && desktopCam) ? THREE.MathUtils.smootherstep(G.clearT, 24, 100) : 0;
  const height = THREE.MathUtils.lerp(CAMERA_CFG.height, CELEBRATE_CAM.height, celeb);
  const back = THREE.MathUtils.lerp(CAMERA_CFG.back, CELEBRATE_CAM.back, celeb);
  const lookAhead = THREE.MathUtils.lerp(CAMERA_CFG.lookAhead, CELEBRATE_CAM.lookAhead, celeb);
  const lookHeight = THREE.MathUtils.lerp(CAMERA_CFG.lookHeight, CELEBRATE_CAM.lookHeight, celeb);
  camera.position.set(view.camX, height + lift, back);
  camera.up.set(Math.sin(-bank * 0.85), Math.cos(-bank * 0.85), 0);
  camera.lookAt(view.x * CAMERA_CFG.lookX, lookHeight + Math.max(0, view.y) * 0.4, -lookAhead);
  const slopePitch = THREE.MathUtils.clamp(-playerFrame.slope * 0.18, -0.08, 0.08);
  camera.rotateX(slopePitch);
}

let lastHud = '';
function updateHud() {
  const rest = Math.max(0, Math.ceil(dist() - 1e-6));
  const kmh = Math.round(speedMps(G.speedVal) * 3.6 * (G.mode === 'play' && (G.action === 'run' || G.action === 'jump' || flying()) ? 1 : 0));
  const pct = ((SP.max - G.speedVal) / (SP.max - SP.minWithItem)) * 100;
  const key = `${rest}|${G.time}|${G.fish}|${G.score}|${G.speedVal}|${kmh}|${G.boostTicks > 0}`;
  if (key === lastHud) return;
  lastHud = key;
  el.rest.textContent = String(rest);
  el.time.textContent = String(G.time);
  el.timeCell.classList.toggle('warn', G.time < 15 && G.mode === 'play');
  el.fish.textContent = String(G.fish);
  el.score.textContent = String(G.score).padStart(6, '0');
  el.gauge.style.width = `${Math.max(4, pct).toFixed(1)}%`;
  el.gauge.classList.toggle('boost', G.boostTicks > 0);
  el.kmh.textContent = `${kmh} km/h`;
}

function syncPenguin(dt, alpha) {
  view.s = THREE.MathUtils.lerp(G.prevS, G.s, alpha);
  view.x = THREE.MathUtils.lerp(G.prevX, G.x, alpha);
  view.y = THREE.MathUtils.lerp(G.prevY, G.y, alpha) + (G.action === 'fly' ? G.flyEase : 0);
  // stand on the concave road (feet + contact shadow follow roadSurfaceY), with a hint of the local cross-slope
  penguin.root.position.set(view.x, roadSurfaceY(view.x) + objects.goalLift(view.s, view.x), 0);
  penguin.root.rotation.z = THREE.MathUtils.clamp((playerFrame.bank || 0) * 0.5 + Math.atan(roadSurfaceSlope(view.x)) * 0.6, -0.28, 0.28); // steering lean now lives (damped, subtle) in Penguin.update
  const moving = G.mode === 'play' ? (G.action === 'run' || G.action === 'jump' || flying() ? speedMps(G.speedVal) : 0)
    : G.mode === 'clear' ? speedMps(G.speedVal) * Math.max(0, 1 - G.clearT / 80) : 0;
  const airborne = G.action === 'jump' || G.action === 'flyLand'; // clear hops stay a grounded celebration pose
  flightCloud.update((G.flyAge + alpha) / 60, view.y);
  penguin.setPowerTint(G.yellowT > 0 && G.mode === 'play' && G.action !== 'room' ? yellowTint(G.yellowAge + alpha) : null);
  penguin.update(dt, {
    speed: moving,
    steer: G.vx,
    onGround: !airborne,
    ride: G.action === 'fly' && G.mode === 'play',
    jumpY: view.y,
    stumble: G.action === 'stumble' ? Math.max(1e-4, G.stumbleT / STAGE1.stumbleTicks) : 0,
    knocked: G.mode === 'timeover' ? G.endT + alpha : -1, // PAM-17 fall-backwards scene
    stumbleTick: G.stumbleT,
    stumbleDir: G.stumbleDir,
    fallen: G.action === 'fall' || G.action === 'room',
    celebrate: G.mode === 'clear' && G.clearT >= 80 ? G.clearT + alpha : 0,
    happy: G.happyT > 0 ? 1 : 0,
  });
}

let acc = 0;
let last = performance.now();

let paused = false; // test hook: freeze the loop and advance it tick by tick (headless captures)
let gated = true; // PAM-9: until the player presses start, only render the scenic idle frame (no logic)
function frame(now) {
  requestAnimationFrame(frame);
  if (paused) {
    last = now;
    return;
  }
  if (gated) {
    const dt0 = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (!warming) render(dt0, 0);
    return;
  }
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  acc += dt;
  let steps = 0;
  while (acc >= TICK && steps < 6) {
    logicTick();
    acc -= TICK;
    steps++;
  }
  if (steps === 6) acc = 0;
  render(dt, acc / TICK);
}

function render(frameDt, alpha) {
  const dt = Math.min(frameDt, 0.04); // keeps Penta's squash spring stable on slow frames
  syncPenguin(dt, alpha);
  track.getFrame(view.s, playerFrame);
  road.update(view.s, playerFrame);
  forest.update(view.s, playerFrame);
  clouds.update(view.s, playerFrame);
  for (const f of objects.fish) f.tFrac = f.t + alpha;
  for (const c of objects.capsules) c.tFrac = c.t + alpha;
  objects.render(view.s, playerFrame, G.tick + alpha, dt);
  updateCamera(dt);
  cinematic.update(performance.now() / 1000);
  cinematic.render();
  updateHud();
}

// ------------------------------------------------------------------ debug / test hooks
const _feet = new THREE.Vector3();
function feetFromBottom() {
  _feet.set(view.x, 0.02, 0);
  _feet.project(camera);
  return (_feet.y + 1) / 2;
}

window.__game = {
  penguin,
  objects,
  input,
  stage: STAGE1,
  getState() {
    return {
      mode: G.mode,
      endT: G.endT,
      action: G.action,
      tick: G.tick,
      s: G.s,
      dist: dist(),
      rest: Math.max(0, Math.ceil(dist() - 1e-6)),
      speedVal: G.speedVal,
      speedMps: speedMps(G.speedVal),
      x: G.x,
      y: G.y,
      vx: G.vx,
      jumpSteer: G.jumpSteer,
      time: G.time,
      fish: G.fish,
      score: G.score,
      objects: objects.objects.filter((o) => o.s > G.s - 10).map((o) => ({ type: o.type, cat: o.cat, hitDist: o.rec.hitDist, rel: +(o.s - G.s).toFixed(1) })),
      flyingFish: objects.fish.map((f) => ({ t: f.t, relD: +f.relD.toFixed(2), h: +f.h.toFixed(2), x: +f.x.toFixed(2) })),
      capsules: objects.capsules.length,
      capsulePos: objects.capsules.map((c) => ({ t: c.t, x: +c.x.toFixed(3), h: +c.h.toFixed(3), relD: +c.relD.toFixed(3), spawnS: c.spawnS })),
      pentaBox: { ...PENTA_BOX },
      heartHalf: { ...HEART_HALF },
      spawned: G.nextSpawn,
      feetFromBottom: feetFromBottom(),
      clearT: G.clearT,
      goalS: objects.goalS,
      clearStopS: G.clearStopS,
    };
  },
  heartOverlapsPenta,
  HEART_HALF,
  HEART_HIT_TOL,
  HEART_DEPTH,
  getPentaBox: () => ({ ...PENTA_BOX }),
  setPos({ x, y } = {}) {
    if (x != null) G.x = G.prevX = x;
    if (y != null) G.y = G.prevY = y;
  },
  /** Put Penta in the jump so the next logicTick keeps the air pose (run would zero y). */
  startJump(t = 18) {
    G.action = 'jump';
    G.jumpT = t;
    G.jumpBase = 0;
    G.jumpSteer = 0;
    G.y = G.prevY = jumpHeight(t);
    return G.y;
  },
  /** Test hook: collect a yellow heart right now (same code path as the pickup). */
  giveYellow() {
    startYellow();
    return G.yellowT;
  },
  /** Capture hook: fixed camera (pos, look, fov) for promo shots; call with no args to release it. */
  shotCam(pos, look, fov) {
    camOverride = pos ? { pos, look } : null;
    if (pos && fov) { camera.fov = fov; camera.updateProjectionMatrix(); }
    if (!pos) { camera.fov = CAMERA_CFG.fov; camera.updateProjectionMatrix(); }
  },
  /** Capture hook: launch a fish from each listed crater (index into the live crater list) and freeze it at tick t. */
  stageFish(list) {
    const craters = objects.objects.filter((o) => o.cat === 'crater' && o.s > G.s).sort((a, b) => a.s - b.s);
    const out = [];
    for (const { i, t = 12, dir = 1, dx = 0 } of list) {
      const o = craters[i];
      if (!o) continue;
      const f = objects.launchFish(o, G.s, dir, 0);
      f.romStart = o.center + dx;
      f.t = t;
      out.push({ i, rel: +(o.s - G.s).toFixed(1), x: +o.center.toFixed(2) });
    }
    return out;
  },
  stageHeart(color = 0, t = 40, x = null) {
    const c = objects.spawnCapsule(xNorm(), G.s);
    objects.setCapsuleColor(c, color);
    c.t = t;
    if (x != null) { c.startX = x; c.dir = 0; }
    return { startX: c.startX, dir: c.dir };
  },
  /** Capture hook: spawn every obstacle that would appear within `n` more DIST (promo shots). */
  stageAhead(n = 60) {
    spawnUpTo(dist() - n);
    for (const o of objects.objects) {
      o.spawnTick = -100;
      if (o.rec.fishLaunchDist != null) o.fishLaunched = true;
    }
  },
  /** Capture hook: move the n-th upcoming obstacle (sorted by distance) to `rel` metres ahead of Penta. */
  stagePlace(list) {
    const objs = objects.objects.filter((o) => o.s > G.s - 1).sort((a, b) => a.s - b.s);
    for (const { i, rel, x } of list) {
      const o = objs[i];
      if (!o) continue;
      o.s = G.s + rel;
      if (x != null) o.center = x;
    }
  },
  clearHearts() {
    for (const c of [...objects.capsules]) objects.removeCapsule(c);
  },
  listObjects: () => objects.objects.filter((o) => o.s > G.s - 5).map((o) => ({ type: o.type, cat: o.cat, rel: +(o.s - G.s).toFixed(1), x: +o.center.toFixed(2), fish: o.rec.fishLaunchDist != null })),
  /** Test hook: collect a cyan heart right now (same code path as the pickup). */
  giveCyan() {
    startFly();
    return G.flyT;
  },
  get cyan() {
    return {
      ticks: G.flyT,
      age: G.flyAge,
      px: G.flyPx,
      y: G.y,
      action: G.action,
      cloud: flightCloud.visible,
      music: !!(AE && AE.powerPlaying),
    };
  },
  /** Test hook: set the flight state (height in ROM px / ticks left). */
  setCyan({ px, ticks } = {}) {
    if (px != null) { G.flyPx = px; G.y = G.prevY = flyY(px); G.flyEase = 0; }
    if (ticks != null) G.flyT = ticks;
  },
  /** Test hook: spawn a heart (colour: 0 magenta, 1 light green, 2 cyan, 3 yellow) at Penta's side. */
  spawnHeart(color = HEART_COLOR.YELLOW) {
    const c = objects.spawnCapsule(xNorm(), G.s);
    objects.setCapsuleColor(c, color);
    return c.colorIndex;
  },
  /** Test hook: colour index of every floating heart. */
  capsuleColors: () => objects.capsules.map((c) => c.colorIndex),
  get yellow() {
    return {
      ticks: G.yellowT,
      age: G.yellowAge,
      tint: G.yellowT > 0 ? '#' + yellowTint(G.yellowAge).getHexString() : null,
      shield: MSX_CFG.yellowShield,
      music: !!(AE && AE.powerPlaying),
      musicReady: !!(AE && AE.powerReady),
    };
  },
  set yellowShield(v) {
    MSX_CFG.yellowShield = !!v;
  },
  setGod(on = true) {
    G.god = !!on;
  },
  /** Teleport to a DIST value (fresh run state), spawning what the ROM would show there. */
  warpTo(d, { speedVal = SP.start, x = 0 } = {}) {
    objects.reset();
    flightCloud.hide();
    const god = G.god;
    G = newGame();
    G.god = god;
    G.s = G.prevS = track.sAtDist(d);
    G.speedVal = speedVal;
    G.x = G.prevX = x;
    while (G.nextSpawn < STAGE1.spawns.length && STAGE1.spawns[G.nextSpawn].spawnDist > d + 13) G.nextSpawn++;
    for (const cd of STAGE1.capsuleDists) if (d < cd - 8) G.capsulesDone.add(cd);
    spawnUpTo(d);
    for (const o of objects.objects) {
      o.spawnTick = -100;
      if (o.rec.fishLaunchDist != null && d < o.rec.fishLaunchDist - 1) o.fishLaunched = true;
    }
    hideOverlay();
  },
  setTime(v) {
    G.time = v;
  },
  /** Test hook: put the follow camera straight on its target (no smoothing lag after warpTo). */
  snapCamera() {
    view.camX = G.x * CAMERA_CFG.followX;
  },
  /** Test hook: place the camera and draw one frame (does not change the follow-cam state). */
  aimCamera(pos, look) {
    camera.position.set(pos[0], pos[1], pos[2]);
    camera.lookAt(look[0], look[1], look[2]);
    renderer.render(scene, camera);
  },
  setKey(code, down) {
    input.keys[code] = !!down;
  },
  press(name) {
    input.press(name);
  },
  reset: () => resetGame(),
  setPaused(on = true) {
    paused = !!on;
  },
  /** Advance n fixed ticks and render one frame (works while paused). */
  step(n = 1, doRender = true) {
    for (let i = 0; i < n; i++) logicTick();
    if (doRender) render(1 / 60, 1);
    return this.getState();
  },
  renderInfo() {
    return { ...renderer.info.render, programs: renderer.info.programs.length };
  },
  setCinematicLighting: (on) => setCinematicLighting(on),
  /** Skip the press-any-key gate (tests). Works before or after loading finishes. */
  startNow() {
    if (loader.ready && loader.startNow) loader.startNow('api');
    else autostart = true;
  },
  get audio() {
    return AE;
  },
  get sfx() {
    return SfxEngine;
  },
  get gated() {
    return gated;
  },
  get cinematic() {
    return cinematic.enabled;
  },
  /** Render n frames with gl.finish() and report ms/frame + totals for ONE frame (all passes). */
  bench(n = 10) {
    const gl = renderer.getContext();
    renderer.info.autoReset = false;
    render(1 / 60, 1);
    gl.finish();
    renderer.info.reset();
    render(1 / 60, 1);
    const one = { ...renderer.info.render, programs: renderer.info.programs.length };
    const t0 = performance.now();
    for (let i = 0; i < n; i++) render(1 / 60, 1);
    gl.finish(); // note: only indicative on software GL (headless); use the browser's FPS meter on real GPUs
    const ms = (performance.now() - t0) / n;
    renderer.info.autoReset = true;
    return { msPerFrame: +ms.toFixed(2), ...one, envBakeMs: +cinematic.envBakeMs.toFixed(1), cinematic: cinematic.enabled };
  },
};

// ------------------------------------------------------------------ boot sequence (PAM-9)
const params = new URLSearchParams(location.search);
let autostart = params.get('autostart') === '1';
let warming = false;
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));

/** Compile every shader variant + shadow material and visit the obstacle types once, hidden behind the loader. */
async function warmUp(task, wantCinematic) {
  warming = true;
  canvas.style.opacity = '0';
  task.start(`IBL pronto (${cinematic.envBakeMs.toFixed(0)} ms) · compilando shaders…`);
  const god = G.god;
  G.god = true;
  const spots = [557, 480, 377, 250, 180];
  const steps = 2 + spots.length;
  let k = 0;
  for (const on of [!wantCinematic, wantCinematic]) {
    setCinematicLighting(on, { silent: true });
    window.__game.warpTo(557, { x: -1.2 });
    for (let i = 0; i < 40; i++) logicTick(); // a fish is in the air by now
    if (renderer.compileAsync && renderer.extensions.has('KHR_parallel_shader_compile')) await renderer.compileAsync(scene, camera);
    else renderer.compile(scene, camera);
    render(1 / 60, 1);
    await nextFrame();
    task.progress(++k / steps, `${on ? 'modo cinematográfico' : 'modo padrão'} compilado`);
  }
  for (const d of spots) {
    window.__game.warpTo(d, { x: d === 377 ? 2.24 : -1.2 });
    for (let i = 0; i < 30; i++) logicTick();
    render(1 / 60, 1);
    await nextFrame();
    task.progress(++k / steps, `pré-aquecendo cenário · DIST ${d}`);
  }
  G.god = god;
  resetGame({ silent: true });
  render(1 / 60, 0);
  await nextFrame();
  canvas.style.opacity = '1';
  warming = false;
  task.done(`${renderer.info.programs.length} programas WebGL prontos`);
}

function startGame(source) {
  gated = false;
  resetGame({ music: false }); // the start gesture already started the BGM (loader.onStart)
  input.keys = Object.create(null);
  input.clearPresses();
  acc = 0;
  last = performance.now();
  scheduleHintFade();
  window.__started = source;
}

window.__boot = (async () => {
  try {
    const wantCinematic = params.get('cinematic') !== '0';
    setCinematicLighting(wantCinematic, { silent: true });
    resetGame({ silent: true });
    render(1 / 60, 0);
    requestAnimationFrame(frame);
    await assetsLoaded;
    const shaders = loader.task('shaders', 'Iluminação Cinematográfica (IBL / Shaders & pré-compilação WebGL)', 2);
    await warmUp(shaders, wantCinematic);
    await loader.allDone();
    window.__gameReady = true;
    const source = await loader.showReady({ autostart });
    startGame(source);
  } catch (error) {
    console.error(error);
    document.getElementById('loader')?.classList.add('gone');
    showFatal('Erro ao iniciar o jogo. Veja o console para detalhes.');
  }
})();
