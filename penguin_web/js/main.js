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
import { ShopGrotto, PENTA_SPOT, LADDER_SPOT, END_SPOT } from './ShopGrotto.js';
import { WarpCave, LADDER_Z, LADDER_HOLD } from './WarpCave.js';
import { buildItem, animateItem, ITEM_IDS } from './ShopItems.js';
import { t as tr } from './i18n.js';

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
  // Body only: the hidden flight-cloud meshes stay under root and were inflating the
  // heart pickup box (hw 1.30 / hd 0.83) so a jump collected the heart without touching it.
  root.traverse((o) => {
    if (!o.isMesh || o === penguin.parts.shadow) return;
    let n = o;
    while (n) {
      if (n === flightCloud.group || n.visible === false) return;
      n = n.parent;
    }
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
    shop: null, // barter room state (ROM rooms 3/4), see openShop()
    warp: null, // WARP ice-cave room state (ROM room 2), see openWarp()
    warpOut: 0, // fade-in ticks after leaving the WARP cave
    items: { shoes: false, propeller: false, gun: false, bell: false, feather: false }, // ROM E160/E161/E162/E166/E16F — kept until a new game
    prop: null, // propeller-hat jump state (ROM 02:9809)
    bullet: null, // gun shot (ROM E500, one at a time)
    bellRung: false,
    bellT: 0,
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
    else if (action === 'resume') {
      if (typeof AE.resume === 'function') AE.resume();
      else AE.play(0);
    } else if (action === 'stop') AE.stop();
  } catch (e) {
    console.warn('[bgm]', e);
  }
}

// ------------------------------------------------------------------ SFX (original MSX PSG effects, js/SfxEngine.js)
/** Play an effect — never during the loading gate / shader warm-up. */
function sfx(name, opts) {
  if (gated || warming) return;
  try {
    SfxEngine.play(name, opts);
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
  if (AE && AE.ready) { try { AE.stopPower(0.08); AE.stopShop(0.05); AE.stopWarp(0.05); AE.stopClear(0.05); } catch (e) { /* no overlay */ } }
  exitShopView();
  onItemsChanged();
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
  const credit = document.getElementById('overlay-credit');
  if (credit) {
    // Forest Path (Solar Beard) credit: shown on the stage-clear card, never on TIME OVER, never on the title
    credit.textContent = bad ? '' : tr('credits.forestPath');
    credit.hidden = !!bad || !credit.textContent;
  }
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
  const room = obj.secret ? obj.secret.room : 3;
  if (room === 3 || room === 4) {
    openShop(obj, room === 4 ? 'grim' : 'good');
    return;
  }
  openWarp(obj);
}

// ------------------------------------------------------------------ WARP ice cave (ROM room E0A2 = 2, modes E000 = 10/11)
// Timeline from the openMSX trace work/rA.log (frames @60 Hz; DIST 237 crevasse → back on the road at DIST 280):
//   3018 hit: M=10, E203=0x12 (Penta sinks, 68 ticks) · 3086 E203=0x11 (black) · 3114 Y starts the drop (t=96) ·
//   Fall jingle ROM 02:8618 `ld a,01fh / call 0413ah` (0x1F, 29 frames, period 64→92) plays only during the fall;
//   the fall lasts exactly as long as that jingle (30 ticks including the 20 ms release) · then the run starts
//   with VGMRips #18 Warp Cave (MSX: 0x20 + sub_9493h at land, 02:8630; we keep Warp Cave as the tunnel run theme).
//   Penta runs down the tunnel while a private DIST counter goes 150 → 0 (450 ticks, 3 ticks/unit), TIME frozen ·
//   3615 M=11, E203=0x1B: yellow ladder is lowered, Penta climbs it (3616–3936, 321 ticks) · 3938 back on the road at
//   DIST 280 of STAGE 6 (theme/curves of stage 6, speed 23, TIME kept). The remake has only stage 1: see exitWarp().
const WARP_T = { sink: 68, drop: 96, land: 126, runEnd: 576, ladderIn: 0, ladderOut: 154, walk: 150, grab: 154, rise: 175, top: 312, end: 321, runSpeed: 80, riseH: 7.2 }; // ladder anim follows warp_ladder.wav / MSX 0x89: descent high frames 0–153, ascent high 175–311 (tóin/hold 154–174). end 321 = 320-frame E203=27 + exit.
const WARP_STAGE6 = false; // stage 6 does not exist in the remake yet: the warp returns to the crevasse (stage 1) with a notice
let warpLabel = null;

function openWarp(obj) {
  G.action = 'room';
  G.roomT = 0;
  G.roomObj = obj;
  if (G.yellowT > 0) endYellow({ restoreBgm: false }); // the room has its own music
  bgm('stop');
  // shop_enter.wav is 0x92 intro (0–0.77 s) + gap + baked 0x1F landing (1.60–2.08 s).
  // The cave fall uses warp_fall (0x1F) at the visible drop; cut the intro before the baked sweep so it cannot double.
  sfx('shop_enter', { maxSec: 0.80 });
  G.warp = { phase: 'sink', t: 0, inside: false, entryX: G.x, entryS: G.s, py: 4.3, pz: 0, speed: 0, walking: false, still: false, ladder: 0, climb: 0, fallSfx: false };
  input.clearPresses();
}

function enterWarpView() {
  const W = G.warp;
  W.inside = true;
  // Warp Cave (#18) starts at land / the run, after the 0x1F fall jingle — not here (this is the black screen).
  warpCave.buildEnv(grotto);
  warpCave.attachPenta(penguin.root);
  penguin.root.rotation.set(0, 0, 0);
  penguin.root.position.set(0, 0, 0);
  flightCloud.hide();
  document.body.classList.add('in-shop');
  if (!warpLabel) {
    warpLabel = document.createElement('div');
    warpLabel.id = 'warp-label';
    warpLabel.style.cssText = 'position:fixed;left:50%;top:78px;transform:translateX(-50%);z-index:30;font:bold 20px "Courier New",monospace;letter-spacing:.18em;color:#fff;text-shadow:2px 2px 0 #000;pointer-events:none;display:none';
    warpLabel.textContent = '-WARP-';
    document.body.appendChild(warpLabel);
  }
  onResize();
}

function exitWarp() {
  const W = G.warp;
  hideWarpView();
  // MSX: back on the road, E203=0, speed 23, TIME as it was (frozen in the room), fish/hearts in flight cleared.
  G.x = G.prevX = W.entryX;
  G.s = G.prevS = W.entryS;
  G.speedVal = SP.start;
  G.upCount = G.downCount = 0;
  for (const f of [...objects.fish]) objects.removeFish(f);
  for (const c of [...objects.capsules]) objects.removeCapsule(c);
  G.y = G.prevY = 0;
  G.action = 'run';
  G.warp = null;
  G.warpOut = 16;
  // The ROM lands on stage 6 (header 0D:ACBA: TIME 200, DIST 600, theme 2) at DIST 280. Stage 6 is not built yet, so
  // WARP_STAGE6 is false: Penta is put back where he fell in (same DIST on stage 1), with a notice, and can warp again.
  toast(WARP_STAGE6 ? 'WARP → FASE 6' : 'WARP → FASE 6 · DIST 280 (fase ainda não existe) — de volta à Fase 1', 3200);
  if (AE && AE.ready) { try { AE.stopWarp(0.12); } catch (e) { /* no warp music */ } }
  bgm('resume');
}

function hideWarpView() {
  if (penguin.root.parent !== scene) scene.add(penguin.root);
  penguin.root.rotation.set(0, 0, 0);
  penguin.root.position.z = 0;
  penguin.root.scale.setScalar(1.22);
  if (penguin.resetHoldPose) penguin.resetHoldPose();
  document.body.classList.remove('in-shop');
  if (warpLabel) warpLabel.style.display = 'none';
  if (shopEl.fade) shopEl.fade.style.opacity = '0';
}

/** One logic tick inside the WARP room (action 'room'). TIME is frozen by the caller. */
function warpTick() {
  const W = G.warp;
  W.t += 1;
  const t = W.t;
  const r = t - WARP_T.runEnd;
  W.walking = false;
  W.still = false;
  if (t <= WARP_T.sink) {
    W.phase = 'sink';
    G.y = THREE.MathUtils.lerp(G.y, -1.9, 0.12); // ROM E203=0x12: Penta drops into the hole on the road
    return;
  }
  if (!W.inside) enterWarpView();
  if (t < WARP_T.land) {
    W.phase = 'drop';
    if (t === WARP_T.drop && !W.fallSfx) {
      W.fallSfx = true;
      try { SfxEngine.stop('shop_enter', { immediate: true }); } catch (e) { /* intro already ended */ }
      sfx('warp_fall'); // ROM 0x1F, 29-frame descending sweep; fall lasts as long as this jingle
    }
    const u = Math.max(0, Math.min(1, (t - WARP_T.drop) / (WARP_T.land - WARP_T.drop))); // black first, then the 0x1F-length fall
    W.py = SHOP_T.drop * (1 - u * u);
    return;
  }
  if (t === WARP_T.land) {
    W.py = 0;
    if (AE && AE.ready) { try { AE.playWarp(); } catch (e) { console.warn('[warp bgm]', e); } }
  }
  // Last run tick is runEnd-1, so t===runEnd (r=0) is the first ladder tick: 450 frames after land, like the MSX.
  if (t < WARP_T.runEnd) {
    W.phase = 'run';
    const k = t - WARP_T.land;
    W.walking = true;
    W.speed = WARP_T.runSpeed; // MSX: E4C0=2 from the first run tick (rA.log / 02:85F1), 150 DIST in 450 ticks
    W.dist = Math.max(0, Math.ceil(150 - k / 3));
    return;
  }
  W.speed = WARP_T.runSpeed * Math.max(0, 1 - r / 40);
  // The run coasts to a stop; Penta does not walk to the ladder. It descends next to him.
  W.walking = r < 40;
  W.still = r >= 40 && r < WARP_T.grab;
  W.ladder = THREE.MathUtils.clamp((r - WARP_T.ladderIn) / (WARP_T.ladderOut - WARP_T.ladderIn), 0, 1);
  W.rise = 0;
  W.phase = 'ladder';
  W.pz = 0; // stay where the run ended; the ladder uses his x and the far-side Z
  // ROM 02:86BA: ld a,089h / call 0413ah once when E203 is set to 0x1B (ladder descent starts).
  // 0x89 is a looping high-pitched jingle (~2330 Hz, 316 frames) that covers descent and ascent; it is not retriggered on the lift.
  if (r === WARP_T.ladderIn) {
    if (AE && AE.ready) { try { AE.stopWarp(0.08); } catch (e) { /* warp BGM yields to 0x89, as on the MSX */ } }
    sfx('warp_ladder');
  }
  // MSX: no second call 0413ah at grab (03:A800 only starts the 16-tick hold). The short "tóin" is
  // the 0x8A (ch B) mid-phrase of the same 0x89 jingle, data at bank15:B2DA, starting at frame 154
  // of 0x89 — the end of the first high-tone phrase (22×7) / descent. Extracted as warp_grab.wav
  // (21 frames, ~0.39 s) and played once at grab (r=154). warp_grab is not exclusive, so 0x89 keeps looping.
  if (r === WARP_T.grab) sfx('warp_grab');
  if (r >= WARP_T.grab) {
    // MSX: Penta grabs the lowered ladder (holding pose), then the ladder rises and pulls him up.
    W.phase = r >= WARP_T.top ? 'out' : (r >= WARP_T.rise ? 'rise' : 'grab');
    W.rise = THREE.MathUtils.clamp((r - WARP_T.rise) / (WARP_T.top - WARP_T.rise), 0, 1);
    // Y comes from being parented to the ladder (same delta, no drift) — do not also add W.py.
    W.py = 0;
  }
  if (r >= WARP_T.end) exitWarp();
}

function warpFadeAlpha() {
  const W = G.warp;
  if (!W) return G.warpOut > 0 ? G.warpOut / 16 : 0;
  const t = W.t;
  if (t <= WARP_T.sink) return THREE.MathUtils.smoothstep(t, 36, WARP_T.sink - 2);
  if (t < WARP_T.drop) return 1;
  if (t < WARP_T.drop + 18) return 1 - (t - WARP_T.drop) / 18;
  const r = t - WARP_T.runEnd;
  if (r >= WARP_T.top - 4) return THREE.MathUtils.smoothstep(r, WARP_T.top - 4, WARP_T.end);
  return 0;
}

function renderWarp(dt) {
  const W = G.warp;
  warpCave.update(dt, W.speed);
  const pentaX = penguin.root.getWorldPosition(new THREE.Vector3()).x;
  warpCave.setLadder(W.ladder, W.rise || 0, pentaX);
  warpCave.setCamera(W.rise || 0);
  const hanging = W.phase === 'grab' || W.phase === 'rise' || W.phase === 'out';
  const air = W.phase === 'drop' || W.phase === 'rise' || W.phase === 'out';
  if (hanging) {
    // Parent to the ladder so Penta and the rails share the exact same Y every frame.
    // The ladder is already at his x, so local x stays 0.
    warpCave.holdPenta(penguin.root, LADDER_HOLD);
  } else {
    warpCave.releasePenta(penguin.root);
    penguin.root.position.set(pentaX, 0, W.pz || 0);
    penguin.root.rotation.set(0, 0, 0);
  }
  // The lift pose (holdBlend=1) is the raised rail wrap; the grab (0) keeps flippers lower and attached.
  // Blend over the first part of the rise so the arms lift smoothly onto the rails.
  const holdBlend = hanging ? THREE.MathUtils.smoothstep(W.rise || 0, 0, 0.35) : 0;
  // MSX: Penta's speedVal is not used here; he stays on the top-speed run cycle (flippers in the aero pose) for the whole tunnel run.
  // SP.min is speedVal 6 → ≈34.29 m/s (there is no SP.top; a typo here passed NaN and hid the body, leaving only the feet).
  const runAnim = W.phase === 'run' || (W.phase === 'ladder' && W.walking);
  penguin.update(dt, { speed: runAnim ? speedMps(SP.min) : 0, steer: 0, onGround: hanging ? true : !air, jumpY: hanging ? 0 : (W.py || 0), still: W.still || (!W.walking && !air && !hanging), holdLadder: hanging, holdBlend });
  if (pentaHat) animateItem(pentaHat, performance.now() / 1000, { active: false });
  if (warpLabel) {
    // MSX HUD: «-WARP-» replaces DIST and blinks during the run
    const on = W.phase === 'drop' || W.phase === 'run';
    warpLabel.style.display = on && Math.floor(performance.now() / 500) % 2 === 0 ? 'block' : 'none';
  }
  warpCave.render(renderer);
}

// ------------------------------------------------------------------ barter shop (ROM rooms 3 = good, 4 = grim)
// Timeline straight from openMSX traces of the ROM (work/shopcap/cap_*.log, 60 Hz ticks):
//   hit: E203=0x12, sound 0x92, TIME frozen · +97 room drawn, Penta drops (E203=0x11, 0x1F landing) ·
//   +148 text + room music 0x6B (grim 0x6E) · cursor ←/→ (0x23), SPACE buys (0x24, cursor auto-advances) or refuses (0x25) ·
//   END: exit text + jingle 0x9B (grim 0x9E) · +154 back on the road at the same DIST and X, speed 23, fish/hearts in
//   flight cleared, climb animation 0x13 with sound 0x95 · +82 state 4 (in the hole): stage BGM restarts (0x44),
//   TIME runs again and SPACE climbs out (like a crevasse).
const SHOP_PRICES = { good: [19, 15, 10, 17, 23], grim: [38, 30, 20, 32, 46] }; // ROM bank 11 shop table; grim = 2×
const SHOP_T = { sink: 60, land: 96, greet: 148, byeOut: 154, rise: 82, drop: 4.3 };
const BELL_DIST = 260; // ROM 03:B8C4: the bell rings (0x31, three strokes) when the warp secret is armed at DIST 260
const grotto = new ShopGrotto({ mobile: MOBILE_GFX });
const warpCave = new WarpCave({ mobile: MOBILE_GFX });
const shopEl = {
  ui: document.getElementById('shop-ui'),
  title: document.getElementById('shop-title'),
  balloon: document.getElementById('shop-balloon'),
  text: document.getElementById('shop-text'),
  name: document.getElementById('shop-name'),
  desc: document.getElementById('shop-desc'),
  help: document.getElementById('shop-help'),
  fade: document.getElementById('shop-fade'),
  items: document.getElementById('hud-items'),
};
let itemIcons = null;
let pentaHat = null;

function shopNextFree(from, dir) {
  // cursor stops: 0..4 items (owned ones are skipped, ROM 01:6C85), 5 = END
  let c = from;
  for (let k = 0; k < 6; k++) {
    c = (c + dir + 6) % 6;
    if (c === 5 || !G.items[ITEM_IDS[c]]) return c;
  }
  return 5;
}

function openShop(obj, type) {
  G.action = 'room';
  G.roomT = 0;
  G.roomObj = obj;
  if (G.yellowT > 0) endYellow({ restoreBgm: false }); // the room has its own music
  bgm('stop');
  sfx('shop_enter'); // ROM 0x92 intro (+ 0x1F landing baked in the same capture, ROM timing). Played once at the road hole.
  const first = !G.items[ITEM_IDS[0]] ? 0 : shopNextFree(0, 1);
  G.shop = {
    type, obj, phase: 'sink', t: 0, inside: false, cursor: first, entryX: G.x, entryS: G.s,
    text: '', typed: 0, byeT: 0, riseT: 0, refuseT: 0, refuseN: 0, py: SHOP_T.drop, pyLast: SHOP_T.drop, yaw: 0, happyT: 0,
    pos: PENTA_SPOT.clone(), walking: false,
  };
  input.clearPresses();
}

function enterGrotto() {
  const S = G.shop;
  S.inside = true;
  grotto.open({ type: S.type, owned: G.items, prices: SHOP_PRICES[S.type], endLabel: tr('shop.endSign') });
  grotto.setCursor(S.cursor);
  grotto.attachPenta(penguin.root);
  penguin.root.rotation.set(0, 0, 0);
  penguin.root.position.copy(PENTA_SPOT);
  flightCloud.hide();
  shopEl.ui.classList.remove('hidden');
  document.body.classList.add('in-shop');
  shopEl.ui.classList.toggle('grim', S.type === 'grim');
  shopEl.title.textContent = tr('shop.title');
  shopEl.text.textContent = '';
  shopEl.balloon.classList.add('hidden');
  updateShopCaption();
  onResize();
}

function leaveGrotto() {
  const S = G.shop;
  S.inside = false;
  scene.add(penguin.root);
  penguin.root.rotation.set(0, 0, 0);
  penguin.root.scale.setScalar(1.22);
  shopEl.ui.classList.add('hidden');
  document.body.classList.remove('in-shop');
  // ROM 01:7012: same DIST, X restored (E0AA), speed 23 (01:62A4), fish / hearts in flight cleared (E280–E3FF)
  G.x = G.prevX = S.entryX;
  G.s = G.prevS = S.entryS;
  G.speedVal = SP.start;
  G.upCount = G.downCount = 0;
  for (const f of [...objects.fish]) objects.removeFish(f);
  for (const c of [...objects.capsules]) objects.removeCapsule(c);
  G.y = G.prevY = -1.9;
  S.phase = 'rise';
  S.riseT = 0;
  sfx('shop_climb'); // ROM 0x95
}

function shopSay(key) {
  const S = G.shop;
  S.text = tr(key);
  S.typed = 0;
  shopEl.text.textContent = '';
  shopEl.balloon.classList.remove('hidden');
}

function shopSelect() {
  const S = G.shop;
  if (S.cursor === 5) {
    S.phase = 'bye';
    S.byeT = 0;
    shopSay(`shop.${S.type}.bye`);
    grotto.keeper.play('bye');
    if (AE && AE.ready) { try { AE.stopShop(0.12); } catch (e) { /* no shop music */ } }
    sfx(S.type === 'grim' ? 'shop_exit_grim' : 'shop_exit_good'); // ROM 0x9B / 0x9E
    updateShopCaption();
    return;
  }
  const id = ITEM_IDS[S.cursor];
  const price = SHOP_PRICES[S.type][S.cursor];
  if (G.items[id]) return;
  if (G.fish < price) {
    // ROM 01:6F57: not enough fish → sound 0x25, nothing else happens
    sfx('shop_refuse');
    grotto.refuse(S.cursor);
    grotto.keeper.play('shake');
    S.refuseT = 75;
    S.refuseN = price - G.fish;
    updateShopCaption();
    return;
  }
  G.fish -= price; // ROM 01:6F86: BCD subtract from E089
  G.items[id] = true;
  sfx('shop_buy'); // ROM 0x24 (+ 0x23 for the cursor auto-advance)
  grotto.setOwned(S.cursor, true);
  grotto.keeper.play('nod');
  S.happyT = 50;
  S.cursor = shopNextFree(S.cursor, 1);
  grotto.setCursor(S.cursor);
  onItemsChanged();
  updateShopCaption();
}

function updateShopCaption() {
  const S = G.shop;
  if (!S) return;
  const c = S.cursor;
  if (c === 5) {
    shopEl.name.textContent = tr('shop.item.end');
    shopEl.desc.textContent = tr('shop.desc.end');
  } else {
    const id = ITEM_IDS[c];
    const price = SHOP_PRICES[S.type][c];
    shopEl.name.innerHTML = `${tr(`shop.item.${id}`)} <span class="price">🐟 ${price}</span>`;
    shopEl.desc.textContent = S.refuseT > 0 ? tr('shop.noFish', { count: S.refuseN, n: S.refuseN }) : tr(`shop.desc.${id}`);
  }
  shopEl.desc.classList.toggle('bad', S.refuseT > 0 && c !== 5);
  shopEl.help.textContent = S.phase === 'bye' ? '' : tr('shop.help');
}

/** One logic tick inside the shop (action 'room'). TIME is frozen by the caller. */
function shopTick(jumpPressed) {
  const S = G.shop;
  S.t += 1;
  if (S.happyT > 0) S.happyT -= 1;
  if (S.refuseT > 0) {
    S.refuseT -= 1;
    if (S.refuseT === 0) updateShopCaption();
  }
  if (S.typed < S.text.length && S.t % 2 === 0) {
    S.typed += 1;
    shopEl.text.textContent = S.text.slice(0, S.typed);
  }
  grotto.keeper.setTalking(S.typed < S.text.length);
  switch (S.phase) {
    case 'sink':
      // ROM E203=0x12: Penta drops into the hole on the road
      G.y = THREE.MathUtils.lerp(G.y, -1.9, 0.12);
      if (S.t >= SHOP_T.sink) {
        S.phase = 'drop';
        enterGrotto();
      }
      break;
    case 'drop': {
      // ROM E203=0x11: falls in from the ceiling hole, lands on 0x1F
      const u = Math.min(1, (S.t - SHOP_T.sink) / (SHOP_T.land - SHOP_T.sink));
      S.pyLast = S.py;
      S.py = SHOP_T.drop * (1 - u * u);
      if (u >= 1) {
        S.py = 0;
        S.phase = 'wait';
      }
      break;
    }
    case 'wait':
      if (S.t >= SHOP_T.greet) {
        S.phase = 'browse';
        shopSay(`shop.${S.type}.greet`);
        grotto.keeper.play('greet');
        if (AE && AE.ready) { try { AE.playShop(S.type); } catch (e) { console.warn('[shop bgm]', e); } }
        input.clearPresses();
      }
      break;
    case 'browse': {
      let moved = 0;
      if (input.takePress('left')) moved = -1;
      else if (input.takePress('right')) moved = 1;
      if (moved) {
        const c = shopNextFree(S.cursor, moved);
        if (c !== S.cursor) {
          S.cursor = c;
          S.refuseT = 0;
          grotto.setCursor(c);
          sfx('shop_cursor'); // ROM 0x23
          updateShopCaption();
        }
      }
      if (jumpPressed || input.takePress('enter')) shopSelect();
      break;
    }
    case 'bye': {
      S.byeT += 1;
      // turn to the ladder, waddle over and climb up (the ROM simply cuts after 154 ticks)
      const foot = new THREE.Vector3(LADDER_SPOT.x - 0.2, 0, LADDER_SPOT.z + 0.4);
      if (S.byeT > 24 && S.byeT <= 74) {
        const u = THREE.MathUtils.smoothstep(S.byeT, 24, 74);
        S.pos.lerpVectors(PENTA_SPOT, foot, u);
        S.walking = true;
      } else if (S.byeT > 74) {
        S.walking = false;
        S.pos.copy(foot);
        S.pyLast = S.py;
        S.py = Math.min(4.6, (S.byeT - 78) * 0.055) * (S.byeT > 78 ? 1 : 0);
      }
      if (S.byeT >= SHOP_T.byeOut) leaveGrotto();
      break;
    }
    case 'rise':
      // ROM E203=0x13: Penta climbs back up into the hole on the road (Y 192 → 151), still frozen in time
      S.riseT += 1;
      G.y = THREE.MathUtils.lerp(-1.9, -0.74, Math.min(1, S.riseT / SHOP_T.rise));
      if (S.riseT >= SHOP_T.rise) {
        G.action = 'fall'; // ROM E203=4: in the hole, SPACE climbs out after the usual wait
        G.fallT = 0;
        G.fallObj = { secret: null, shopExit: true };
        G.shop = null;
        bgm('restart'); // ROM 0x44: the stage music restarts
      }
      break;
    default:
  }
}

/** Leave the grotto view immediately (new game / warp while inside). */
function exitShopView() {
  if (penguin.root.parent !== scene) scene.add(penguin.root);
  penguin.root.scale.setScalar(1.22);
  document.body.classList.remove('in-shop');
  if (shopEl.ui) shopEl.ui.classList.add('hidden');
  if (shopEl.fade) shopEl.fade.style.opacity = '0';
  if (warpLabel) warpLabel.style.display = 'none';
}

function shopFadeAlpha() {
  const S = G.shop;
  if (!S) return 0;
  if (S.phase === 'sink') return THREE.MathUtils.smoothstep(S.t, 28, SHOP_T.sink - 2);
  if (S.phase === 'drop' && S.t < SHOP_T.sink + 18) return 1 - (S.t - SHOP_T.sink) / 18;
  if (S.phase === 'bye') return THREE.MathUtils.smoothstep(S.byeT, 120, SHOP_T.byeOut - 2);
  if (S.phase === 'rise') return Math.max(0, 1 - S.riseT / 16);
  return 0;
}

function renderShop(dt) {
  const S = G.shop;
  grotto.update(dt);
  // Penta: facing the counter, turning a little towards the selected item
  let yaw;
  if (S.phase === 'bye' && S.byeT > 12) {
    const foot = new THREE.Vector3(LADDER_SPOT.x - 0.2, 0, LADDER_SPOT.z + 0.4);
    yaw = S.byeT > 74 ? -0.5 : Math.atan2(-(foot.x - S.pos.x), -(foot.z - S.pos.z));
  } else {
    const tgt = S.cursor === 5 ? END_SPOT : grotto.slots[S.cursor].holder.position;
    yaw = Math.atan2(-(tgt.x - PENTA_SPOT.x), -(tgt.z - PENTA_SPOT.z)) * 0.55;
  }
  let dy = yaw - S.yaw;
  while (dy > Math.PI) dy -= Math.PI * 2;
  while (dy < -Math.PI) dy += Math.PI * 2;
  S.yaw += dy * Math.min(1, dt * 8);
  penguin.root.position.set(S.pos.x, 0, S.pos.z);
  penguin.root.rotation.set(0, S.yaw, 0);
  const airborne = S.phase === 'drop' || (S.phase === 'bye' && S.byeT > 78);
  penguin.update(dt, {
    speed: S.walking ? 4.5 : 0,
    steer: 0,
    onGround: !airborne,
    jumpY: S.py,
    happy: S.happyT > 0 ? 1 : 0,
    still: !S.walking && !airborne, // almost static while browsing; walk/climb/fall keep their motion
  });
  if (pentaHat) animateItem(pentaHat, performance.now() / 1000, { active: false });
  grotto.render(renderer);
  // speech balloon next to the keeper's head
  const head = grotto.project(grotto.keeperHead());
  const W = renderer.domElement.clientWidth, H = renderer.domElement.clientHeight;
  const narrow = W < 700;
  const bx = narrow ? W * 0.5 : Math.min(W - 20, head.x * W + 70);
  const by = narrow ? Math.max(58, head.y * H - 120) : Math.max(70, head.y * H - 40);
  shopEl.balloon.style.left = `${bx}px`;
  shopEl.balloon.style.top = `${by}px`;
  shopEl.balloon.classList.toggle('narrow', narrow);
}


function climbOut() {
  // ROM: new SPACE press after the wait climbs out and resets speed to 23
  G.action = 'jump';
  G.jumpT = 0;
  G.jumpBase = G.y;
  G.jumpSteer = 0; // climbing out of a crevasse goes straight up
  G.prop = null; // the ROM climbs out with the normal jump table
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
  G.score += 10; // ROM 03:B464: DE=0x0010 → add-score 09367h (BCD +10)
  sfx('fish'); // ROM 0x0C
  G.happyT = 40;
  objects.burst(new THREE.Vector3(G.x, G.y + PENTA_HEIGHT * 0.75, 0), 16);
}

function updateFish() {
  for (const f of [...objects.fish]) {
    f.t += 1;
    const p = StageObjects.fishPose(f, f.t, LANE);
    // ROM 03:B3E4: ret if E203 is 3 (stumble), 4 (fall), 8 or 0x0A (room).
    const canCatch = G.action === 'run' || G.action === 'jump' || flying();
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
    // ROM 03:B2D9: ret if E203 is 3 (stumble), 8 or 0x0A (room). Fall (E203=4) is still allowed.
    const canPick = G.action !== 'stumble' && G.action !== 'room';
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
      if (c.colorIndex === HEART_COLOR.GREEN) {
        // ROM 03:B31E: E08B += 0x50 BCD with DAA (TIME +50), sound 0x27. No score, no speed item.
        G.time = Math.min(9999, G.time + 50);
        sfx('green'); // ROM 0x27
        G.happyT = 40;
        objects.burst(new THREE.Vector3(G.x, G.y + PENTA_HEIGHT, 0), 22, 0x8cff9a);
        toast('TIME +50', 1300);
        continue;
      }
      // MAGENTA (ROM 03:B313): sound 0x26, then jp 09367h with DE=0x1000 (BCD +1000). No turbo.
      G.score += 1000;
      sfx('capsule'); // ROM 0x26
      G.happyT = 40;
      objects.burst(new THREE.Vector3(G.x, G.y + PENTA_HEIGHT, 0), 22, 0xff8ad8);
      toast('+1000', 1300);
      continue;
    }
    // Despawn only after a full sideways crossing (ROM: X < 0x08 or X >= 0xE9).
    // Do not despawn on depth: relD is held at HEART_DEPTH so Penta cannot overtake it.
    if (StageObjects.heartOffScreen(p.x, LANE)) objects.removeCapsule(c);
  }
}

// ------------------------------------------------------------------ item effects
// ROM 02:989C propeller jump table (px per step of 4 ticks, negative = up) and 02:9896 release remap.
const PROP_TABLE = [-6, -5, -5, -4, -3, -2, -2, -1, -1, -1, 1, 1, 1, 2, 2, 3, 4, 5, 5, 6];
const PROP_REMAP = [14, 13, 12, 11, 10, 9];
/** One tick of the propeller-hat jump. Returns true when it lands. */
function propStep() {
  const P = G.prop;
  let step = false;
  if (P.phase === 1) {
    // rising: once E208 >= 4, letting go of SPACE mirrors the jump into its descent
    if (P.idx >= 4 && P.idx !== 255 && !input.jump) {
      P.idx = PROP_REMAP[P.idx - 4];
      P.phase = 2;
    } else if (G.tick % 4 === 0) {
      P.idx = (P.idx + 1) & 0xff;
      if (P.idx === 10) {
        P.idx = 9;
        P.phase = 2;
      } else step = true;
    }
  } else if (G.tick % 4 === 0) {
    P.idx += 1;
    if (P.idx >= 20) return true;
    step = true;
  }
  if (step) {
    P.rate = -PROP_TABLE[P.idx] / 4; // spread each ROM step over its 4 ticks (smooth in 3D)
    P.rem = 4;
  }
  if (P.rem > 0) {
    P.px += P.rate;
    P.rem -= 1;
  }
  G.y = Math.max(0, P.px) * JUMP_SCALE;
  return false;
}

function endJump() {
  G.action = 'run';
  G.y = 0;
  G.jumpBase = 0;
  G.prop = null;
  if (objects.capsules.length) sfx('capsule_cycle'); // ROM 0x0D with the colour cycle
  objects.cycleCapsuleColors({ powerActive: G.yellowT > 0 || G.flyT > 0 });
}

function fireGun() {
  // ROM: bullet sprite 0x34 (red) at Penta X+8, Y−10, moving up the screen 1 px/tick for 0x18 ticks, sound 0x0A
  G.bullet = { t: 0, x: G.x + 0.32, y: G.y + PENTA_HEIGHT * 0.55 };
  sfx('gun');
  // Stage 1 has no enemies, so the shot only flies (nothing to hit until later stages)
}

const bulletMesh = (() => {
  const g = new THREE.Group();
  const core = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.22, 6, 12), new THREE.MeshBasicMaterial({ color: 0xff3a2a, toneMapped: false }));
  core.rotation.x = Math.PI / 2;
  g.add(core);
  const glow = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 12), new THREE.MeshBasicMaterial({ color: 0xff6a40, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  g.add(glow);
  const trail = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.07, 1.2, 10, 1, true), new THREE.MeshBasicMaterial({ color: 0xffa060, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  trail.rotation.x = Math.PI / 2;
  trail.position.z = 0.7;
  g.add(trail);
  g.visible = false;
  scene.add(g);
  return g;
})();

/** Owned items: HUD row, Penta's propeller hat, the touch gun button. */
function onItemsChanged() {
  const owned = ITEM_IDS.filter((id) => G.items[id]);
  if (owned.length && !itemIcons) {
    try { itemIcons = grotto.snapshotIcons(renderer); } catch (e) { console.warn('[icons]', e); itemIcons = {}; }
  }
  if (shopEl.items) {
    shopEl.items.innerHTML = owned.map((id) => `<span class="it it-${id}" title="${tr(`shop.item.${id}`)}">${itemIcons && itemIcons[id] ? `<img alt="" src="${itemIcons[id]}">` : id}${id === 'gun' ? '<kbd>M</kbd>' : ''}</span>`).join('');
    shopEl.items.classList.toggle('hidden', !owned.length);
  }
  setPentaHat(G.items.propeller);
  if (window.PENGUIN_TOUCH_API && window.PENGUIN_TOUCH_API.setGun) window.PENGUIN_TOUCH_API.setGun(G.items.gun);
}

function setPentaHat(on) {
  const body = penguin.joints && penguin.joints.BodyPivot;
  if (!body) return;
  if (on && !pentaHat) {
    pentaHat = buildItem('propeller', MOBILE_GFX ? 'low' : 'high');
    pentaHat.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    // place it on the crown of the head, in BodyPivot space (measured from the GLB)
    const inv = new THREE.Matrix4().copy(body.matrixWorld).invert();
    const box = new THREE.Box3();
    penguin.root.updateWorldMatrix(true, true);
    body.traverse((o) => {
      if (!o.isMesh || /Wing|Foot/i.test(o.name) || /Wing|Foot/i.test(o.parent && o.parent.name)) return;
      const b = new THREE.Box3().setFromObject(o).applyMatrix4(inv);
      box.union(b);
    });
    const ws = body.getWorldScale(new THREE.Vector3());
    const top = box.isEmpty() ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3((box.min.x + box.max.x) / 2, box.max.y, (box.min.z + box.max.z) / 2);
    pentaHat.scale.setScalar(0.9 / Math.max(1e-3, ws.x));
    pentaHat.position.copy(top).add(new THREE.Vector3(0, -0.035 / Math.max(1e-3, ws.y), 0));
    pentaHat.rotation.set(-0.12, Math.PI, 0);
    body.add(pentaHat);
  }
  if (pentaHat) pentaHat.visible = !!on;
}

// ------------------------------------------------------------------ fixed tick
function logicTick() {
  input.pollGamepad();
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

  if (G.warpOut > 0) G.warpOut -= 1;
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
    const minV = G.items.shoes || G.boostTicks > 0 ? SP.minWithItem : SP.min; // ROM 02:91D0: E160 shoes → top speed 4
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
    // golden feather (ROM E16F bit 0): the jump states read the live direction (E209) instead of the take-off one (E20A)
    const steer = G.action === 'jump' ? (G.items.feather ? steerIn : G.jumpSteer) : steerIn;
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
    // propeller hat (ROM E161): jump state 2 — taller table, held SPACE keeps rising (02:9809)
    G.prop = G.items.propeller ? { idx: 255, phase: 1, px: 0, rate: 0, rem: 0 } : null;
    sfx('jump'); // ROM 0x03
  }

  // gun (ROM 03:BD8A): M / gamepad B / touch B, one shot at a time (E500), not while stumbling / in a hole / in a room
  const gunPressed = input.takePress('gun');
  if (gunPressed && G.items.gun && !G.bullet && (G.action === 'run' || G.action === 'jump' || flying())) fireGun();
  if (G.bullet) {
    G.bullet.t += 1;
    if (G.bullet.t >= 24) G.bullet = null; // 0x18 ticks, then the slot clears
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
      if (G.prop) {
        if (propStep()) endJump();
        break;
      }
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
      if (G.warp) {
        warpTick();
        break;
      }
      if (G.shop) {
        shopTick(jumpPressed);
        break;
      }
      G.roomT += 1;
      G.y = THREE.MathUtils.lerp(G.y, -1.9, 0.2);
      if (G.roomT >= 110) {
        G.y = -0.95;
        // Shop exit uses bgm('restart') (ROM 0x44). Warp does the same for looping
        // ORIGINAL/REMASTER; REALISTA continues from where it stopped, or stays
        // silent if the one-shot had already ended before entering the hole.
        bgm('resume');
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
  if (G.items.bell && !G.bellRung && d <= BELL_DIST) {
    G.bellRung = true; // once per stage (E166 is cleared at the stage start, 03:B9F9)
    G.bellT = 90;
    sfx('bell');
    toast(tr('toast.bell'), 1300);
    const bi = shopEl.items && shopEl.items.querySelector('.it-bell');
    if (bi) { bi.classList.remove('ring'); void bi.offsetWidth; bi.classList.add('ring'); }
  }
  if (G.bellT > 0) G.bellT -= 1;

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
    if (AE && AE.ready) { try { AE.stopPower(0.05); AE.stopShop(0.05); AE.stopWarp(0.05); } catch (e) { /* overlays */ } }
    // REALISTA: Saulo's stage-clear jingle (one-shot). ORIGINAL/REMASTER (or a missing file) keep the MSX fanfare.
    let clearJingle = false;
    if (AE && AE.ready) {
      try { clearJingle = !!AE.playClear(); } catch (e) { console.warn('[clear jingle]', e); }
    }
    if (!clearJingle) sfx('clear'); // ROM 0x86 goal + 0xB0 fanfare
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
  grotto.resize(w, h);
  warpCave.resize(w, h);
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
    if (!warming && !window.__introHold) render(dt0, 0); // hidden behind the stage map: skip the idle render so the map gets the GPU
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
  if (shopEl.fade) {
    const a = G.warp || G.warpOut > 0 ? warpFadeAlpha() : shopFadeAlpha();
    shopEl.fade.style.opacity = a > 0.001 ? a.toFixed(3) : '0';
  }
  if (G.warp && G.warp.inside) {
    renderWarp(dt);
    updateHud();
    return;
  }
  if (G.shop && G.shop.inside) {
    renderShop(dt);
    updateHud();
    return;
  }
  syncPenguin(dt, alpha);
  // gun shot (relative to Penta: the ROM moves it up the screen, i.e. away down the road)
  if (G.bullet) {
    const bt = G.bullet.t + alpha;
    bulletMesh.visible = true;
    // ROM: 1 px/tick up the screen for 24 ticks and the sprite shrinks → a short shot just ahead of Penta (~8 m)
    bulletMesh.position.set(G.bullet.x, roadSurfaceY(G.bullet.x) + G.bullet.y + 0.05 * Math.sin(bt), -0.8 - bt * 0.32);
    bulletMesh.scale.setScalar(1.7 - 0.8 * Math.min(1, bt / 24));
  } else bulletMesh.visible = false;
  if (pentaHat && pentaHat.visible) animateItem(pentaHat, performance.now() / 1000, { active: G.action === 'jump' && !!G.prop });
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
  warpTo(d, { speedVal = SP.start, x = 0, keepItems = false } = {}) {
    objects.reset();
    flightCloud.hide();
    const god = G.god;
    const items = G.items;
    const fish = G.fish;
    G = newGame();
    G.god = god;
    if (keepItems) { G.items = { ...items }; G.fish = fish; }
    exitShopView();
    if (AE && AE.ready) { try { AE.stopShop(0.03); AE.stopWarp(0.03); AE.stopClear(0.03); } catch (e) { /* none */ } }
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
    if (d < BELL_DIST) G.bellRung = true;
    hideOverlay();
    onItemsChanged();
  },
  setTime(v) {
    G.time = v;
  },
  setFish(n) {
    G.fish = n;
  },
  /** Test hook: own / drop shop items, e.g. setItems({ gun: true }). */
  setItems(obj = {}) {
    for (const k of ITEM_IDS) if (k in obj) G.items[k] = !!obj[k];
    onItemsChanged();
    return { ...G.items };
  },
  get items() {
    return { ...G.items };
  },
  get shop() {
    const S = G.shop;
    if (!S) return null;
    return { type: S.type, phase: S.phase, t: S.t, inside: S.inside, cursor: S.cursor, text: S.text, typed: S.typed, byeT: S.byeT, riseT: S.riseT, refuseT: S.refuseT, prices: SHOP_PRICES[S.type] };
  },
  get warp() {
    const W = G.warp;
    return W ? { phase: W.phase, t: W.t, inside: W.inside, dist: W.dist, py: W.py, pz: W.pz, speed: W.speed, ladder: W.ladder, rise: W.rise } : null;
  },
  /** Test hook: jump straight into the WARP ice cave (as if Penta had fallen into the DIST 250 crevasse and pressed ↓). */
  openWarpRoom() {
    G.fallObj = null;
    openWarp(null);
    return true;
  },
  warpCave,
  get bullet() {
    return G.bullet ? { ...G.bullet } : null;
  },
  get prop() {
    return G.prop ? { ...G.prop } : null;
  },
  get bell() {
    return { rung: G.bellRung, t: G.bellT };
  },
  grotto,
  shopPrices: SHOP_PRICES,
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
  // barter grotto: IBL + shaders compiled now, so the first shop visit does not stutter
  try {
    grotto.buildEnv(renderer);
    if (grotto.iceReady) await grotto.iceReady;
    warpCave.buildEnv(grotto);
    if (warpCave.iceReady) await warpCave.iceReady;
    try { if (renderer.compileAsync) await renderer.compileAsync(warpCave.scene, warpCave.camera); else renderer.compile(warpCave.scene, warpCave.camera); } catch (e) { /* first visit compiles lazily */ }
    grotto.open({ type: 'good', owned: {}, prices: SHOP_PRICES.good, endLabel: tr('shop.endSign') });
    grotto.update(1 / 60);
    if (renderer.compileAsync && renderer.extensions.has('KHR_parallel_shader_compile')) await renderer.compileAsync(grotto.scene, grotto.camera);
    else renderer.compile(grotto.scene, grotto.camera);
    grotto.render(renderer);
    itemIcons = grotto.snapshotIcons(renderer);
    await nextFrame();
  } catch (e) {
    console.warn('[shop warm-up]', e);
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
    // Start screen fades in as a complete picture: wait until the title has rendered a full frame
    // (canvas stays hidden until loader.ready). Don't block forever if the title fails to load.
    {
      const t0 = performance.now();
      while (!window.__titleReady && performance.now() - t0 < 8000) {
        await new Promise((r) => requestAnimationFrame(r));
      }
    }
    const source = await loader.showReady({ autostart });
    startGame(source);
  } catch (error) {
    console.error(error);
    document.getElementById('loader')?.classList.add('gone');
    showFatal('Erro ao iniciar o jogo. Veja o console para detalhes.');
  }
})();
