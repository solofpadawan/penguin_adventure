import * as THREE from 'three';
import { GLTFLoader } from '../vendor/GLTFLoader.js';
import { COLORS } from './config.js';

/**
 * Penta — rigged 3D model loaded from ./assets/models/penta.glb
 *
 * Node hierarchy inside the .glb (character faces +Z in model space):
 *   PentaRoot
 *     BodyPivot        – waddle roll, lean, squash & stretch (pivot at the base of the body)
 *       TorsoMesh      – seamless pear body + belly/face mask + eyes + beak
 *       TailPivot      – base of the little tail (wag)
 *       Wing_L_Pivot   – left shoulder joint (+X)
 *       Wing_R_Pivot   – right shoulder joint (-X)
 *       LowerBeakPivot – lower bill hinge inside the face (rotate +X to open the tip)
 *     Foot_L_Pivot     – left hip/ankle joint
 *     Foot_R_Pivot     – right hip/ankle joint
 *
 * Multiplayer: only the `PentaFeathers` (+ `PentaFeathersInner`) materials are
 * recolored by `setColorTheme()`; belly, face, eyes, beak and feet stay intact.
 */

const MODEL_URL = new URL('../assets/models/penta.glb', import.meta.url).href;
const MODEL_HEIGHT = 1.38; // world units before main.js applies root scale
// Run/waddle cycle rate is locked to the normal start speed (speedVal 23 → 10 m/s).
// The ROM advances the penguin walk on a fixed VBlank cadence, not with his velocity.
const WADDLE_RATE = 3.2 + 10 * 0.42; // 7.4 rad/s — was 3.2 + speed*0.42

const BASE = {
  belly: 0xf5f3ef,
  beak: 0xf7b318,
  beakLower: 0xf09d0c,
  feet: 0xf5ae14,
};

export const PENGUIN_THEMES = {
  classic: { ...BASE, body: 0x1e2126 },
  blue: { ...BASE, body: 0x1d4aa6 },
  red: { ...BASE, body: 0x9a1f2c },
  green: { ...BASE, body: 0x1d7a3a },
  gold: { ...BASE, body: 0x9a7414, belly: 0xfff6df },
  pink: { ...BASE, body: 0xa0447a, belly: 0xfff0f4 },
  purple: { ...BASE, body: 0x55309a },
};

function resolveTheme(colorTheme, bodyColor) {
  let theme;
  if (typeof colorTheme === 'string' && PENGUIN_THEMES[colorTheme]) {
    theme = { ...PENGUIN_THEMES[colorTheme] };
  } else if (colorTheme && typeof colorTheme === 'object') {
    theme = { ...PENGUIN_THEMES.classic, ...colorTheme };
  } else {
    theme = { ...PENGUIN_THEMES.classic };
  }
  if (bodyColor != null) theme.body = new THREE.Color(bodyColor).getHex();
  return theme;
}

let templatePromise = null;
function loadTemplate() {
  if (!templatePromise) {
    templatePromise = new Promise((resolve, reject) => {
      new GLTFLoader().load(MODEL_URL, (gltf) => resolve(gltf.scene), undefined, reject);
    });
  }
  return templatePromise;
}

const damp = (current, target, lambda, dt) => {
  const c = Number.isFinite(current) ? current : (Number.isFinite(target) ? target : 0);
  const t = Number.isFinite(target) ? target : 0;
  const d = Number.isFinite(dt) ? Math.max(0, dt) : 0;
  const k = Number.isFinite(lambda) ? lambda : 0;
  return THREE.MathUtils.lerp(c, t, 1 - Math.exp(-k * d));
};

export class Penguin {
  constructor({ colorTheme = 'classic', bodyColor } = {}) {
    this.colorTheme = resolveTheme(colorTheme, bodyColor);
    this.root = new THREE.Group();
    this.root.name = 'Penguin';

    // steering / jump container
    this.pivot = new THREE.Group();
    this.pivot.rotation.order = 'YXZ'; // yaw first, then the backwards tip (PAM-17 knocked-down pose)
    this.root.add(this.pivot);

    // the glb faces +Z; the game runs toward -Z, so turn the model around
    this.modelHolder = new THREE.Group();
    this.modelHolder.rotation.y = Math.PI;
    this.modelHolder.scale.setScalar(MODEL_HEIGHT);
    this.pivot.add(this.modelHolder);

    this.materials = {};
    this.joints = {};
    this.rest = {};
    this.parts = {};
    this.loaded = false;

    this.cycle = 0;
    this.flapTime = 0;
    this.airTime = 0;
    this.squash = 0;
    this.squashVel = 0;
    this.wasOnGround = true;
    this.prevJumpY = 0;
    this.lean = 0;
    this.steerRoll = 0;
    this.steerYaw = 0;
    this.hopIndex = -1;
    this.stillTime = 0;
    this._holdLadder = false;

    this._addShadow();
    this.ready = loadTemplate()
      .then((template) => this._attach(template))
      .catch((err) => {
        console.error('Falha ao carregar penta.glb', err);
        throw err;
      });
  }

  static themes = PENGUIN_THEMES;

  _attach(template) {
    const model = template.clone(true);
    const matCache = new Map();
    model.traverse((obj) => {
      if (!obj.isMesh) return;
      const swap = (m) => {
        if (!matCache.has(m)) {
          const c = m.clone();
          matCache.set(m, c);
          if (c.name) this.materials[c.name] = c;
        }
        return matCache.get(m);
      };
      obj.material = Array.isArray(obj.material) ? obj.material.map(swap) : swap(obj.material);
      obj.frustumCulled = false;
    });

    for (const name of ['BodyPivot', 'TailPivot', 'Wing_L_Pivot', 'Wing_R_Pivot', 'Foot_L_Pivot', 'Foot_R_Pivot']) {
      const node = model.getObjectByName(name);
      if (!node) throw new Error(`penta.glb sem o nó ${name}`);
      this.joints[name] = node;
      this.rest[name] = { position: node.position.clone(), rotation: node.rotation.clone(), scale: node.scale.clone() };
    }
    // optional: lower bill hinge (opens only the beak tip)
    const beakPivot = model.getObjectByName('LowerBeakPivot');
    if (beakPivot) {
      this.joints.LowerBeakPivot = beakPivot;
      this.rest.LowerBeakPivot = { rotation: beakPivot.rotation.clone() };
    }
    this.mouthOpen = 0;
    this.modelHolder.add(model);
    this.model = model;
    this.loaded = true;
    this._applyColors();
    this._bindEyes();
    return this;
  }

  setColorTheme(colorTheme, bodyColor) {
    this.colorTheme = resolveTheme(colorTheme, bodyColor);
    this._applyColors();
  }

  _applyColors() {
    if (!this.loaded) return;
    const t = this.colorTheme;
    const body = new THREE.Color(t.body);
    const m = this.materials;
    if (m.PentaFeathers) {
      m.PentaFeathers.color.copy(body);
      if (m.PentaFeathers.sheenColor) m.PentaFeathers.sheenColor.copy(body).lerp(new THREE.Color(0xb8c0cc), 0.32);
    }
    if (m.PentaFeathersInner) {
      m.PentaFeathersInner.color.copy(body).lerp(new THREE.Color(0xffffff), 0.1);
      if (m.PentaFeathersInner.sheenColor) m.PentaFeathersInner.sheenColor.copy(body).lerp(new THREE.Color(0xb8c0cc), 0.25);
    }
    if (m.PentaBelly && t.belly != null) m.PentaBelly.color.setHex(t.belly);
    if (m.PentaBeak && t.beak != null) m.PentaBeak.color.setHex(t.beak);
    if (m.PentaBeakLower && t.beakLower != null) m.PentaBeakLower.color.setHex(t.beakLower);
    if (m.PentaFeet && t.feet != null) m.PentaFeet.color.setHex(t.feet);
  }

  /**
   * Power-up tint (yellow heart, ROM 02:929F). The MSX recolours Penta's black outline sprites every tick;
   * here the dark feathers take that colour (plus a soft glow). null restores the theme colours.
   */
  setPowerTint(color) {
    if (!this.loaded) return;
    const m = this.materials;
    const mats = [m.PentaFeathers, m.PentaFeathersInner].filter(Boolean);
    if (!color) {
      if (this._tinted) {
        this._tinted = false;
        for (const mt of mats) mt.emissive.setHex(0x000000);
        this._applyColors();
      }
      return;
    }
    this._tinted = true;
    for (const mt of mats) {
      mt.color.copy(color);
      mt.emissive.copy(color).multiplyScalar(0.18);
      if (mt.sheenColor) mt.sheenColor.copy(color);
    }
  }

  _bindEyes() {
    this.eyeMats = [];
    this._eyeMatOrig = new Map();
    for (const name of ['PentaEyeWhite', 'PentaIrisRing', 'PentaIris', 'PentaPupil', 'PentaCatchlight']) {
      const m = this.materials[name];
      if (!m) continue;
      this.eyeMats.push(m);
      this._eyeMatOrig.set(m, { transparent: !!m.transparent, opacity: m.opacity, depthWrite: m.depthWrite !== false });
    }
    this._addEyeCrosses();
    this._eyesClosed = false;
  }

  /**
   * TIME OVER "KO" marks: hide the open-eye materials and place a crisp black X
   * (two thin bars) on the face at each eye. Centres from PentaEyeWhite in penta.glb.
   */
  _addEyeCrosses() {
    const body = this.joints.BodyPivot;
    if (!body) return;
    const group = new THREE.Group();
    group.name = 'EyeCrosses';
    group.visible = false;
    // Unlit so the X stays a flat, crisp black from the camera, not washed by the sun.
    const mat = new THREE.MeshBasicMaterial({
      color: 0x000000,
      depthWrite: true,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const eyes = [
      { x: 0.1039, y: 0.7315, z: 0.2486 },
      { x: -0.1058, y: 0.7315, z: 0.2484 },
    ];
    // Eye whites are ~0.13 × 0.17; a 0.13-long, thin bar sits on the face just in front of the socket.
    const len = 0.126, thick = 0.016, depth = 0.012;
    const barGeo = new THREE.BoxGeometry(len, thick, depth);
    for (const e of eyes) {
      const xMark = new THREE.Group();
      xMark.position.set(e.x, e.y, 0.286);
      for (const rot of [Math.PI / 4, -Math.PI / 4]) {
        const bar = new THREE.Mesh(barGeo, mat);
        bar.rotation.z = rot;
        xMark.add(bar);
      }
      group.add(xMark);
    }
    body.add(group);
    this.parts.eyeCrosses = group;
  }

  _setEyesClosed(closed) {
    closed = !!closed;
    if (this._eyesClosed === closed) return;
    this._eyesClosed = closed;
    for (const m of this.eyeMats || []) {
      const orig = this._eyeMatOrig.get(m) || { transparent: false, opacity: 1, depthWrite: true };
      m.transparent = closed || orig.transparent;
      m.opacity = closed ? 0 : orig.opacity;
      m.depthWrite = closed ? false : orig.depthWrite;
      m.needsUpdate = true;
    }
    if (this.parts.eyeCrosses) this.parts.eyeCrosses.visible = closed;
    if (this.parts.eyelids) this.parts.eyelids.visible = false;
  }

  _addShadow() {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    const g = ctx.createRadialGradient(64, 64, 8, 64, 64, 60);
    g.addColorStop(0, 'rgba(42, 16, 14, 0.7)');
    g.addColorStop(0.45, 'rgba(42, 16, 14, 0.38)');
    g.addColorStop(1, 'rgba(42, 16, 14, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.55, 1.1),
      new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, color: COLORS.shadow })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.02;
    shadow.renderOrder = 1;
    this.root.add(shadow);
    this.parts.shadow = shadow;
  }

  /**
   * Animate Penta. `speed` = forward world speed, `steer` = lateral velocity,
   * `onGround` / `jumpY` describe the hop. All joint motion below is in the
   * model's own space (forward = +Z, left = +X).
   */
  /** Restore every rigged limb to the GLB rest pose (position, rotation, scale). Used when the WARP hug ends. */
  resetHoldPose() {
    if (!this.loaded) return;
    const J = this.joints, R = this.rest;
    for (const name of Object.keys(R)) {
      const node = J[name], rest = R[name];
      if (!node || !rest) continue;
      if (rest.position) node.position.copy(rest.position);
      if (rest.rotation) node.rotation.copy(rest.rotation);
      if (rest.scale) node.scale.copy(rest.scale);
    }
    this.lean = 0;
    this.squash = 0;
    this.squashVel = 0;
    this._holdLadder = false;
  }

  update(dt, { speed = 0, steer = 0, onGround = true, jumpY = 0, stumble = 0, stumbleTick = 0, stumbleDir = 1, fallen = false, celebrate = 0, happy = 0, knocked = -1, ride = false, still = false, holdLadder = false, holdBlend = 0 } = {}) {
    if (knocked >= 0) {
      this._updateKnocked(dt, knocked);
      return;
    }
    this.knockLanded = false;
    this._setEyesClosed(false);
    this.pivot.rotation.x = 0;
    // A non-finite speed (or leftover lean/squash) would NaN BodyPivot and hide the torso, leaving only the feet.
    if (!Number.isFinite(this.lean)) this.lean = 0;
    if (!Number.isFinite(this.squash)) this.squash = 0;
    if (!Number.isFinite(this.squashVel)) this.squashVel = 0;
    if (!Number.isFinite(this.cycle)) this.cycle = 0;
    if (!Number.isFinite(this.steerYaw)) this.steerYaw = 0;
    if (!Number.isFinite(this.steerRoll)) this.steerRoll = 0;
    const spd = Number.isFinite(speed) ? Math.max(0, speed) : 0;
    const vy = dt > 0 ? (jumpY - this.prevJumpY) / dt : 0;
    this.prevJumpY = jumpY;

    // takeoff / landing → squash & stretch impulses
    if (this.wasOnGround && !onGround && !ride && !holdLadder) {
      this.squash = 0.16;
      this.squashVel = 0;
      this.flapTime = 0;
      this.airTime = 0;
    } else if (!this.wasOnGround && onGround && !ride && !holdLadder) {
      this.squash = -0.22;
      this.squashVel = 0;
    }
    this.wasOnGround = onGround || ride || holdLadder;
    this.squashVel += (-180 * this.squash - 13 * this.squashVel) * dt;
    this.squash += this.squashVel * dt;

    // whole-character steering lean + hop height
    // Saulo: "inclinando demais" → subtle, damped lean: max 0.10 rad (5.7°) roll, 0.08 rad yaw at full steer
    // (was 0.188 rad here + 0.126 rad on the root ≈ 0.31 rad / 18°, snapping on/off)
    if (celebrate > 0) {
      this.steerYaw = damp(this.steerYaw, 0, 8, dt);
      this.steerRoll = damp(this.steerRoll, 0, 8, dt);
    } else if (ride) {
      // PAM-30 cyan flight (MSX frames 0/1/2): standing still on the cloud, only leaning toward the steering side
      const dir = Math.abs(steer) > 1e-3 ? Math.sign(steer) : 0;
      this.steerYaw = damp(this.steerYaw, -dir * 0.12, 11, dt);
      this.steerRoll = damp(this.steerRoll, -dir * 0.22, 11, dt);
    } else {
      this.steerYaw = damp(this.steerYaw, -THREE.MathUtils.clamp(steer * 0.019, -0.08, 0.08), 12, dt);
      this.steerRoll = damp(this.steerRoll, -THREE.MathUtils.clamp(steer * 0.024, -0.1, 0.1), 12, dt);
    }
    const yaw = this.steerYaw;
    this.pivot.position.y = jumpY;
    this.pivot.rotation.y = yaw;
    this.pivot.rotation.z = this.steerRoll;

    this._updateShadow(jumpY, ride);
    if (!this.loaded) return;

    const J = this.joints;
    const R = this.rest;
    const body = J.BodyPivot;
    const wingL = J.Wing_L_Pivot;
    const wingR = J.Wing_R_Pivot;
    const footL = J.Foot_L_Pivot;
    const footR = J.Foot_R_Pivot;
    const tail = J.TailPivot;

    // The run / jump cycles only write wing *rotation*. If a hug translated the pivots,
    // that offset would leak into Stage 1. Always restore rest position+scale off the ladder.
    if (!holdLadder) {
      if (this._holdLadder) this.resetHoldPose();
      this._holdLadder = false;
      for (const key of ['Wing_L_Pivot', 'Wing_R_Pivot']) {
        const n = J[key], r = R[key];
        if (n && r) {
          n.position.copy(r.position);
          if (r.scale) n.scale.copy(r.scale);
        }
      }
    } else {
      this._holdLadder = true;
    }

    let roll;
    let bob;
    let pitchTarget;

    if (ride) {
      // ---------- riding the cloud: no walk cycle, no waddle, no flapping — everything at rest ----------
      for (const [node, key] of [[footL, 'Foot_L_Pivot'], [footR, 'Foot_R_Pivot'], [wingL, 'Wing_L_Pivot'], [wingR, 'Wing_R_Pivot'], [tail, 'TailPivot']]) {
        node.position.copy(R[key].position);
        node.rotation.copy(R[key].rotation);
      }
      roll = 0;
      bob = 0;
      pitchTarget = 0.02;
    } else if (celebrate > 0) {
      // ---------- goal celebration: planted on the platform, no walk cycle (wings / bob set below) ----------
      for (const [foot, key] of [[footL, 'Foot_L_Pivot'], [footR, 'Foot_R_Pivot']]) {
        foot.position.copy(R[key].position);
        foot.rotation.copy(R[key].rotation);
      }
      roll = 0;
      bob = 0;
      pitchTarget = 0;
    } else if (holdLadder) {
      // ---------- hug the WARP ladder on the FAR side (into the tunnel, world −Z = model +Z) ----------
      // Grab (holdBlend=0): flippers stay attached at the shoulders, at chest/shoulder
      // height, reaching out to the wider WARP rails. Lift (holdBlend=1) raises that
      // wrap onto the rails; both poses rotate around the rest pivot (no translation).
      this.squash = 0;
      this.squashVel = 0;
      footL.position.set(R.Foot_L_Pivot.position.x * 0.45, R.Foot_L_Pivot.position.y, R.Foot_L_Pivot.position.z + 0.04);
      footR.position.set(R.Foot_R_Pivot.position.x * 0.45, R.Foot_R_Pivot.position.y, R.Foot_R_Pivot.position.z + 0.04);
      footL.rotation.set(0.1, 0.15, 0.12);
      footR.rotation.set(0.1, -0.15, -0.12);
      const u = THREE.MathUtils.clamp(holdBlend, 0, 1);
      const lerp = THREE.MathUtils.lerp;
      // Rotation only, so the paddles stay on the body. Wider rails sit near the silhouette edges.
      const gdx = 0, gdy = 0, gdz = 0, grx = 0.70, gry = 1.10, grz = 1.40;
      const ldx = 0, ldy = 0, ldz = 0, lrx = 0.7, lry = 1.35, lrz = 1.45;
      wingL.position.copy(R.Wing_L_Pivot.position);
      wingR.position.copy(R.Wing_R_Pivot.position);
      wingL.position.x += lerp(gdx, ldx, u);
      wingR.position.x -= lerp(gdx, ldx, u);
      wingL.position.y += lerp(gdy, ldy, u);
      wingR.position.y += lerp(gdy, ldy, u);
      wingL.position.z += lerp(gdz, ldz, u);
      wingR.position.z += lerp(gdz, ldz, u);
      wingL.rotation.set(lerp(grx, lrx, u), lerp(gry, lry, u), lerp(grz, lrz, u));
      wingR.rotation.set(lerp(grx, lrx, u), -lerp(gry, lry, u), -lerp(grz, lrz, u));
      if (R.Wing_L_Pivot.scale) wingL.scale.copy(R.Wing_L_Pivot.scale);
      if (R.Wing_R_Pivot.scale) wingR.scale.copy(R.Wing_R_Pivot.scale);
      tail.rotation.set(-0.12, 0, 0);
      roll = 0;
      bob = 0;
      pitchTarget = 0.08; // slight lean into the ladder (into the tunnel)
      this.lean = 0.08;
    } else if (still && onGround) {
      // ---------- almost static (shop idle): planted pose, tiny slow breath / sway ----------
      this.stillTime += dt;
      const b = Math.sin(this.stillTime * 1.25); // ~5 s period
      for (const [node, key] of [[footL, 'Foot_L_Pivot'], [footR, 'Foot_R_Pivot'], [wingL, 'Wing_L_Pivot'], [wingR, 'Wing_R_Pivot'], [tail, 'TailPivot']]) {
        node.position.copy(R[key].position);
        node.rotation.copy(R[key].rotation);
      }
      roll = b * 0.012;
      bob = (0.5 + 0.5 * b) * 0.007;
      pitchTarget = 0.02 + b * 0.008;
      tail.rotation.set(R.TailPivot.rotation.x, R.TailPivot.rotation.y + b * 0.04, R.TailPivot.rotation.z);
    } else if (onGround) {
      // ---------- walking / running ----------
      this.cycle += dt * WADDLE_RATE;
      const p = this.cycle;
      const run = THREE.MathUtils.clamp(spd / 24, 0.35, 1.3);
      const stride = 0.06 + 0.035 * run;
      const lift = 0.03 + 0.03 * run;

      const legs = [
        [footL, R.Foot_L_Pivot, p],
        [footR, R.Foot_R_Pivot, p + Math.PI],
      ];
      for (const [foot, rest, ph] of legs) {
        const s = Math.sin(ph);
        const c = Math.cos(ph);
        foot.position.set(rest.position.x, rest.position.y + Math.max(0, c) * lift, rest.position.z + s * stride);
        foot.rotation.set(-c * 0.38 * run, 0, 0); // toes up while swinging forward, push off behind
      }

      roll = Math.sin(p) * (0.08 + 0.03 * run); // lean over the planted foot
      bob = Math.abs(Math.cos(p)) * 0.022 * run;
      pitchTarget = 0.05 + 0.05 * run;

      // Flippers: at normal/slow speed, pump forward/back like a human runner (opposite the same-side leg,
      // synced to the step cycle). As speed rises, blend into the high-speed pose Saulo likes — flippers
      // held out slightly to the sides and back, with only a small balance motion.
      // Thresholds in m/s: start/slow ≈ 9–10, top ≈ 34, boost ≈ 48. Full pump below ~13, full aero by ~26.
      const sw = Math.sin(p);
      this.flapTime = 0;
      const aero = THREE.MathUtils.smoothstep(spd, 13, 26);
      const lerp = THREE.MathUtils.lerp;
      // runner pump (slow): big sagittal swing, arms kept fairly close to the body
      const pump = 1.1;
      // opposite the same-side leg: left foot forward (sw>0) → left flipper back (negative x)
      const pxL = -sw * pump, pyL = -sw * 0.08, pzL = 0.26 + Math.max(0, sw) * 0.22;
      const pxR =  sw * pump, pyR =  sw * 0.08, pzR = -(0.26 + Math.max(0, -sw) * 0.22);
      // high-speed (unchanged look): slight side/back hold + small counter-swing
      const hxL = sw * 0.22, hyL = 0, hzL = 0.14 + Math.max(0, -sw) * 0.18 + 0.05 * run;
      const hxR = -sw * 0.22, hyR = 0, hzR = -(0.14 + Math.max(0, sw) * 0.18 + 0.05 * run);
      wingL.rotation.set(lerp(pxL, hxL, aero), lerp(pyL, hyL, aero), lerp(pzL, hzL, aero));
      wingR.rotation.set(lerp(pxR, hxR, aero), lerp(pyR, hyR, aero), lerp(pzR, hzR, aero));

      tail.rotation.set(0, Math.sin(p) * 0.35, 0);
    } else {
      // ---------- jumping: "querendo voar" ----------
      this.airTime += dt;
      this.flapTime += dt;
      this.cycle += dt * 2;
      const f = Math.sin(this.flapTime * 28); // ~4.5 flaps per second
      const wide = Math.min(1, this.airTime * 8); // ramps in on takeoff
      const up = 1.15 + 0.85 * f; // 0.3 → 2.0 rad: from hanging to raised high above the shoulders
      const flapZ = THREE.MathUtils.lerp(0.2, up, wide);
      const flapX = (-0.65 + Math.cos(this.flapTime * 28) * 0.3) * wide; // pronate + figure-eight flutter so the broad flipper faces show
      wingL.rotation.set(flapX, -0.25 * wide, flapZ);
      wingR.rotation.set(flapX, 0.25 * wide, -flapZ);

      // happy dangling / kicking feet
      const k = this.airTime * 15;
      const legs = [
        [footL, R.Foot_L_Pivot, k],
        [footR, R.Foot_R_Pivot, k + Math.PI],
      ];
      for (const [foot, rest, ph] of legs) {
        foot.position.set(rest.position.x, rest.position.y - 0.02, rest.position.z + Math.sin(ph) * 0.045);
        foot.rotation.set(0.45 + Math.sin(ph) * 0.35, 0, 0);
      }

      roll = Math.sin(this.flapTime * 9) * 0.05;
      bob = 0;
      pitchTarget = vy > 0 ? -0.16 : 0.06; // nose up on takeoff, tips forward when falling
      tail.rotation.set(-0.25, Math.sin(this.flapTime * 18) * 0.25, 0);
    }

    // ---------- special states (stumble / crevasse / goal celebration) ----------
    let yawExtra = 0;
    if (!(stumble > 0)) this.hopIndex = -1;
    if (stumble > 0) {
      // MSX stumble (ROM 02:98B0, sprite 5/6): "ouch!" — 3 hops on ONE leg, the other foot raised and kicked out.
      // side = +1: pushed right → stands on the RIGHT foot, LEFT foot up/out to the left (mirrored when pushed left)
      const side = stumbleDir >= 0 ? 1 : -1;
      const t = stumbleTick;
      const hops = [[0, 32], [32, 56], [56, 80]];
      let hi = 2;
      for (let i = 0; i < 3; i++) if (t < hops[i][1]) { hi = i; break; }
      const u = THREE.MathUtils.clamp((t - hops[hi][0]) / (hops[hi][1] - hops[hi][0]), 0, 1);
      const arc = Math.sin(u * Math.PI); // 0 on the ground, 1 at the apex
      if (hi !== this.hopIndex) {
        if (this.hopIndex >= 0) { this.squash = -0.12; this.squashVel = 0; } // landing thump on each SFX beat
        this.hopIndex = hi;
      }
      const k = THREE.MathUtils.smoothstep(t, 0, 4) * (1 - THREE.MathUtils.smoothstep(t, 76, 80));
      const stand = side > 0 ? footR : footL;
      const standRest = side > 0 ? R.Foot_R_Pivot : R.Foot_L_Pivot;
      const lifted = side > 0 ? footL : footR;
      const liftRest = side > 0 ? R.Foot_L_Pivot : R.Foot_R_Pivot;
      // standing foot planted under the body; toes point down a little in the air (push-off / landing)
      stand.position.set(standRest.position.x - side * 0.012 * k, standRest.position.y, standRest.position.z);
      stand.rotation.set((0.1 + 0.35 * arc) * k, 0, 0);
      // raised foot: up and kicked out to its own side (model +X = Penta's left), sole turned outward
      lifted.position.set(
        liftRest.position.x + side * (0.22 + 0.02 * arc) * k,
        liftRest.position.y + (0.11 + 0.03 * arc) * k,
        liftRest.position.z + 0.02 * k
      );
      lifted.rotation.set(-0.3 * k, side * 0.5 * k, side * (0.9 + 0.15 * arc) * k);
      // body leans over the standing leg, bounces on each hop; small forward wince at each landing
      roll = side * (0.16 + 0.05 * (1 - arc)) * k;
      bob = 0.012 * arc * k;
      pitchTarget = (0.12 + 0.12 * (1 - arc)) * k;
      // flippers out for balance: raised-leg side up/out, standing side angled down/out
      const flap = Math.sin(u * Math.PI * 2) * 0.18;
      const upWing = side > 0 ? wingL : wingR;
      const downWing = side > 0 ? wingR : wingL;
      upWing.rotation.set(-0.25 * k, 0, side * (0.95 + 0.25 * arc + flap) * k);
      downWing.rotation.set(-0.15 * k, 0, -side * (0.5 + 0.12 * arc - flap * 0.5) * k);
      tail.rotation.set(0.2 * arc * k, side * 0.3 * k, 0);
    } else if (fallen) {
      // stuck in the crevasse: flippers up, flapping to climb out
      const fl = Math.sin(this.cycle * 3 + performance.now() * 0.018);
      pitchTarget = -0.12;
      roll = fl * 0.06;
      wingL.rotation.set(-0.5, 0, 1.75 + fl * 0.35);
      wingR.rotation.set(-0.5, 0, -(1.75 - fl * 0.35));
    }
    if (celebrate > 0) {
      // PAM-32: after he stops on the goal platform he turns 180° to face the camera, then a looping celebration
      // (MSX finish still: Penta stands between the statues with his belly and beak toward the player).
      // `celebrate` is ticks since the goal (fractional). Turn starts at 80 (end of the slide).
      const TURN_START = 80;
      const TURN_LEN = 48;
      const u = THREE.MathUtils.clamp((celebrate - TURN_START) / TURN_LEN, 0, 1);
      const ease = u * u * (3 - 2 * u);
      yawExtra = Math.PI * ease; // modelHolder is already at π (faces −Z); +π turns him toward the camera
      const dance = Math.max(0, celebrate - TURN_START - TURN_LEN * 0.65);
      const flap = Math.sin(dance * 0.42);
      const nod = Math.sin(dance * 0.42);
      // both flippers raised, flapping together; small head bob in time with the hops
      const raise = THREE.MathUtils.smoothstep(dance, 0, 10);
      wingL.rotation.set(-0.35 * raise, 0.08 * raise, (1.7 + 0.5 * raise) + flap * 0.4 * raise);
      wingR.rotation.set(-0.35 * raise, -0.08 * raise, -((1.7 + 0.5 * raise) + flap * 0.4 * raise));
      pitchTarget = -0.04 - 0.12 * nod * raise;
      roll = 0;
      bob = 0;
      if (jumpY < 0.05 && vy < -0.3) { this.squash = -0.14; this.squashVel = 0; }
      tail.rotation.set(-0.08 * raise, flap * 0.2 * raise, 0);
    }
    this.pivot.rotation.y = yaw + yawExtra;

    // beak: closed while walking, tip opens happily while airborne (hinge keeps the corners joined)
    if (J.LowerBeakPivot) {
      let mouthTarget = onGround ? 0 : 0.22;
      if (happy > 0 || celebrate > 0) mouthTarget = 0.42;
      if (fallen || stumble > 0) mouthTarget = 0.3;
      this.mouthOpen = damp(this.mouthOpen, mouthTarget, 12, dt);
      J.LowerBeakPivot.rotation.x = R.LowerBeakPivot.rotation.x + this.mouthOpen;
    }

    this.lean = damp(this.lean, pitchTarget, stumble > 0 ? 22 : 10, dt);
    body.position.set(R.BodyPivot.position.x, R.BodyPivot.position.y + bob, R.BodyPivot.position.z);
    body.rotation.set(this.lean, 0, roll);
    const sq = THREE.MathUtils.clamp(this.squash, -0.3, 0.3);
    body.scale.set(1 - sq * 0.5, 1 + sq, 1 - sq * 0.5);
  }

  /**
   * PAM-17 — TIME OVER / "miss": still facing down the road (no turn), Penta tips straight over BACKWARDS
   * (~0.43 s, accelerating), bounces once, then lies flat on his back, feet splayed in a V, kicking
   * a little ("he only fell, he's fine"). A black X covers each eye; after the bounce, only the feet move.
   * `t` = ticks since the scene started (fractional).
   */
  _updateKnocked(dt, t) {
    const S = THREE.MathUtils.smoothstep;
    const yaw = 0;
    const u = THREE.MathUtils.clamp(t / 26, 0, 1);
    let tip = (Math.PI / 2) * u * u; // gravity-like: slow start, fast finish
    let lift = 0;
    if (t >= 26 && t < 40) {
      const b = (t - 26) / 14;
      tip = Math.PI / 2 - 0.16 * Math.sin(Math.PI * b);
      lift = 0.09 * Math.sin(Math.PI * b);
    } else if (t >= 40) tip = Math.PI / 2;
    if (t >= 26 && !this.knockLanded) {
      this.knockLanded = true;
      this.squash = -0.18;
      this.squashVel = 0;
    }
    this.squashVel += (-180 * this.squash - 13 * this.squashVel) * dt;
    this.squash += this.squashVel * dt;
    // keep the back (≈0.44 model units behind the feet line) on the road while tipping
    this.pivot.position.set(0, 0.44 * Math.sin(tip) + lift, 0);
    this.pivot.rotation.set(tip, yaw, 0);
    this.steerRoll = 0;
    this.steerYaw = 0;
    this.hopIndex = -1;
    this.wasOnGround = true;

    const sh = this.parts.shadow;
    const k = Math.sin(tip);
    sh.visible = true;
    sh.position.set(0, 0.02, 0.04 + 0.62 * k); // stretches toward his head (toward the camera)
    sh.scale.set(1.15 + 0.2 * k, 1 + 0.95 * k, 1);
    sh.material.opacity = Math.min(1, 0.85 * (this.contactOpacity ?? 1));
    if (!this.loaded) return;

    const J = this.joints;
    const R = this.rest;
    const lie = S(t, 8, 28);
    const secs = t / 60;
    const settled = t >= 40; // bounce is over: body completely still, only the feet keep wiggling
    // Eyes hidden + black X on first contact (t ≥ 26), until a normal update() restores the open eyes.
    this._setEyesClosed(t >= 26);
    // flippers: flail on the way down, then spread out sideways and freeze
    const flail = settled ? 0 : Math.sin(secs * 30) * 0.35 * (1 - lie);
    J.Wing_L_Pivot.rotation.set(-0.25 * lie, 0, 1.0 + 0.4 * lie + flail);
    J.Wing_R_Pivot.rotation.set(-0.25 * lie, 0, -(1.0 + 0.4 * lie - flail));
    // feet: still attached at the hips / tail (no gap); splayed a little outward in a V,
    // toes pointing up, little alternating kicks
    const wig = S(t, 34, 46);
    const legs = [
      [J.Foot_L_Pivot, R.Foot_L_Pivot, 0],
      [J.Foot_R_Pivot, R.Foot_R_Pivot, Math.PI],
    ];
    for (const [foot, rest, ph] of legs) {
      const w = Math.sin(secs * 11 + ph);
      const side = ph ? -1 : 1; // +X left, −X right: yaw opens the toes into a modest V
      foot.position.set(
        rest.position.x,
        rest.position.y - 0.025 * lie,
        rest.position.z + 0.12 * lie + Math.max(0, w) * 0.01 * wig,
      );
      foot.rotation.set(
        0.20 * lie + w * 0.28 * wig,
        side * 0.32 * lie,
        side * 0.12 * lie,
      );
    }
    this.lean = 0;
    const body = J.BodyPivot;
    body.position.copy(R.BodyPivot.position);
    if (settled) {
      this.squash = 0;
      this.squashVel = 0;
      body.rotation.set(0, 0, 0);
      body.scale.set(1, 1, 1);
      J.TailPivot.rotation.copy(R.TailPivot.rotation);
      if (J.LowerBeakPivot) {
        this.mouthOpen = 0;
        J.LowerBeakPivot.rotation.x = R.LowerBeakPivot.rotation.x;
      }
    } else {
      J.TailPivot.rotation.set(0, Math.sin(secs * 6) * 0.15 * wig, 0);
      if (J.LowerBeakPivot) {
        this.mouthOpen = damp(this.mouthOpen, 0.25, 10, dt);
        J.LowerBeakPivot.rotation.x = R.LowerBeakPivot.rotation.x + this.mouthOpen;
      }
      body.rotation.set(0, 0, Math.sin(secs * 5.5) * 0.03 * wig);
      const sq = THREE.MathUtils.clamp(this.squash, -0.3, 0.3);
      body.scale.set(1 - sq * 0.5, 1 + sq, 1 - sq * 0.5);
    }
  }

  _updateShadow(jumpY, ride = false) {
    const shadow = this.parts.shadow;
    const air = THREE.MathUtils.clamp(jumpY / 2.2, 0, 1);
    const cs = this.contactScale ?? 1; // cinematic: tighter, darker contact shadow under the feet
    if (ride) {
      // the cloud's shadow on the road: wider, soft, fading slowly with height
      const h = THREE.MathUtils.clamp(jumpY / 4.2, 0, 1);
      shadow.scale.set((1.55 - 0.25 * h) * cs, (1.25 - 0.2 * h) * cs, 1);
      shadow.material.opacity = Math.min(1, (0.62 - 0.22 * h) * (this.contactOpacity ?? 1));
      shadow.position.x = 0;
      shadow.position.z = 0.04;
      shadow.visible = true;
      return;
    }
    shadow.scale.set((1 - air * 0.45) * cs, (1 - air * 0.45) * cs, 1);
    shadow.material.opacity = Math.min(1, (0.95 - air * 0.7) * (this.contactOpacity ?? 1));
    shadow.position.x = 0;
    shadow.position.z = 0.04;
    shadow.visible = jumpY > -0.15;
  }
}
