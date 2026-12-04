import * as THREE from 'three';
import { loadIceMaps, iceMaterial } from './IceMaterial.js';
import { CAMERA_CFG, TRACK_CFG } from './config.js';
import { makeShopLadder, SHOP_LADDER_LEN } from './Ladder.js';

/*
 * WarpCave — Stage 1 secret WARP room (ROM room E0A2 = 2, modes E000 = 10/11).
 *
 * Banks: bluish earth/dirt (Stage 1 dirt textures), lumpy and irregular — no colour stripes.
 * Floor: same width as the Stage 1 road (TRACK_CFG.roadHalf). Framing matches CAMERA_CFG
 * so Penta is the same on-screen size as on the road (scale 1.22).
 *
 * Lighting (mood: work/refs/warp_tunnel_mood.png): dark tunnel, warm hanging lamps.
 * The vault is noticeably higher than the road framing; lamps hang from that ceiling
 * and also wash it with a wide upward light, so the roof is not a black band.
 * Each lamp has an emissive bulb + sprite halo and a faded irregular floor pool.
 * Recycled SpotLights (and a short fill PointLight on desktop) with falloff light the
 * walls, banks and Penta. Fog gives depth. Cheap enough for mobile. No visible beam mesh.
 *
 * Ending (MSX): stacked shop-ladder segments (same builder, shop itself unchanged) lower
 * on the FAR side of Penta (farther from the camera, just past his belly). His body is
 * drawn in front of the rails; flippers reach forward and out so the grab reads from behind.
 * He is parented to the ladder so the hoist has zero relative drift.
 */

const RING = 40;
const SPACING = 1.5;
export const PERIOD = RING * SPACING; // 60 m
const SEG = 64;
// Far side of Penta (lower Z than the root), just past his belly (~0.70 m into the tunnel with a small lean).
export const LADDER_Z = -0.82;
/** How far toward the camera Penta stands from the rails, so his body draws in front with a small gap. */
export const LADDER_HOLD = 0.82;
const LADDER_STACK = 3; // stacked shop segments so the top goes past the frame
export const WARP_LADDER_SCALE = 2; // WARP only: same shop model, twice as wide/tall; shop itself is unchanged
const FLOOR_W = TRACK_CFG.roadHalf;
const ARCH_H = 10.8; // noticeably higher vault (was 6.6); nearby frustum top is ~8.9 m
const RISE_H = 7.2;
const COL_FLOOR = 0x42ebf5;

const LAMP_SPACING = 20; // metres between hanging lamps (well separated)
const LAMP_HANG = 1.8; // drop from the vault so the ceiling stays visible above the fixture
const LAMP_Y = ARCH_H - LAMP_HANG;
const LAMP_COUNT = Math.round(PERIOD / LAMP_SPACING); // 3 per period
const TEX_BASE = new URL('../assets/textures/', import.meta.url).href;

function hash(n) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/** World-space shaft in the ceiling so the stacked ladder is visible up past the top of the frame. */
function punchCeilingHole(mat) {
  if (!mat || mat.userData.warpHole) return mat;
  mat.userData.warpHole = true;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uHole = { value: new THREE.Vector3(0, ARCH_H - 1.55, LADDER_Z) };
    shader.uniforms.uHoleR = { value: 1.65 };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vHoleWorld;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvHoleWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vHoleWorld;\nuniform vec3 uHole;\nuniform float uHoleR;')
      .replace('#include <dithering_fragment>',
        'vec2 hd = vHoleWorld.xz - uHole.xz;\n'
        + 'if (vHoleWorld.y > uHole.y && dot(hd, hd) < uHoleR * uHoleR) discard;\n'
        + '#include <dithering_fragment>');
  };
  mat.customProgramCacheKey = () => 'warp-ceiling-hole';
  mat.needsUpdate = true;
  return mat;
}

/** Lumpy dirt/rock bank: irregular surface, no repeating colour bands. */
function bankProfile(k, i) {
  const t = i / SEG;
  const th = Math.PI * t;
  const kk = ((k % RING) + RING) % RING;

  const rx = FLOOR_W;
  const ry = ARCH_H;
  const flatten = 0.88 + 0.12 * Math.sin(th);
  const x = Math.cos(th) * rx;
  const y = Math.pow(Math.sin(th), flatten) * ry;

  const lump = 0.11 * (hash(kk * 2.1 + Math.floor(i / 3) * 0.7) - 0.5)
    + 0.07 * (hash(kk * 5.3 + i * 0.31) - 0.5)
    + 0.04 * Math.sin(th * 3.5 + hash(kk * 1.1) * 6);
  const lip = Math.pow(1 - Math.sin(th), 2.2);
  const jag = lip * 0.12 * (hash(kk * 8.1 + Math.floor(i / 2) * 1.7) - 0.5);
  const n = 1 + lump + jag;

  return new THREE.Vector3(x * n, Math.max(0, y * n), 0);
}

function buildBanks() {
  const pos = [], uv = [], idx = [];
  for (let k = 0; k <= RING; k++) {
    for (let i = 0; i <= SEG; i++) {
      const p = bankProfile(k % RING, i);
      pos.push(p.x, p.y, -k * SPACING);
      uv.push((i / SEG) * 5, k * 0.28);
    }
  }
  const row = SEG + 1;
  for (let k = 0; k < RING; k++) {
    for (let i = 0; i < SEG; i++) {
      const a = k * row + i, b = a + 1, c = a + row, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  const ng = g.toNonIndexed();
  ng.computeVertexNormals();
  ng.setAttribute('uv2', ng.getAttribute('uv').clone());
  return ng;
}

function loadDirtMaps() {
  const loader = new THREE.TextureLoader();
  const one = (name, srgb) => new Promise((resolve) => {
    loader.load(TEX_BASE + name, (t) => {
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = 8;
      resolve(t);
    }, undefined, () => resolve(null));
  });
  return Promise.all([
    one('dirt_albedo.jpg', true),
    one('dirt_normal.jpg', false),
    one('dirt_orm.jpg', false),
  ]).then(([albedo, normal, orm]) => ({ albedo, normal, orm }));
}

function repeat(tex, rx, ry) {
  if (!tex) return null;
  const t = tex.clone();
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.needsUpdate = true;
  return t;
}

let _lampTex = null;
function lampTextures() {
  if (_lampTex) return _lampTex;
  const haloC = document.createElement('canvas');
  haloC.width = haloC.height = 128;
  const hctx = haloC.getContext('2d');
  const hg = hctx.createRadialGradient(64, 64, 2, 64, 64, 64);
  hg.addColorStop(0, 'rgba(255,240,200,1)');
  hg.addColorStop(0.25, 'rgba(255,200,110,0.7)');
  hg.addColorStop(0.55, 'rgba(255,140,50,0.22)');
  hg.addColorStop(1, 'rgba(255,100,20,0)');
  hctx.fillStyle = hg;
  hctx.fillRect(0, 0, 128, 128);
  const halo = new THREE.CanvasTexture(haloC);
  halo.colorSpace = THREE.SRGBColorSpace;

  const poolC = document.createElement('canvas');
  poolC.width = poolC.height = 256;
  const pctx = poolC.getContext('2d');
  const img = pctx.createImageData(256, 256);
  const cx = 128, cy = 128;
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      const dx = (x - cx) / 128, dy = (y - cy) / 128;
      // slightly oval + low-frequency wobble so the edge is not a hard circle
      const wob = 1 + 0.16 * Math.sin(Math.atan2(dy, dx) * 3.0 + 0.7) + 0.08 * Math.sin(dx * 9 + dy * 7);
      const r = Math.sqrt(dx * dx * 0.85 + dy * dy) / wob;
      const a = Math.max(0, 1 - r);
      const fall = a * a * (3 - 2 * a); // smoothstep
      const grain = 0.85 + 0.15 * hash(x * 0.37 + y * 1.13);
      const alpha = fall * grain * 0.85;
      const i = (y * 256 + x) * 4;
      img.data[i] = 255;
      img.data[i + 1] = 180;
      img.data[i + 2] = 80;
      img.data[i + 3] = Math.round(alpha * 255);
    }
  }
  pctx.putImageData(img, 0, 0);
  const pool = new THREE.CanvasTexture(poolC);
  pool.colorSpace = THREE.SRGBColorSpace;
  _lampTex = { halo, pool };
  return _lampTex;
}

function makeLamp(mobile = false) {
  const g = new THREE.Group();
  const tex = lampTextures();
  const metal = new THREE.MeshStandardMaterial({ color: 0x2a2418, roughness: 0.55, metalness: 0.6 });
  const glow = new THREE.MeshStandardMaterial({
    color: 0xffe4b0,
    emissive: 0xffc878,
    emissiveIntensity: 3.2,
    roughness: 0.35,
  });
  const cableLen = Math.max(0.55, ARCH_H - LAMP_Y - 0.08);
  const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, cableLen, 6), metal);
  cable.position.y = cableLen / 2;
  const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 0.16, 10, 1, true), metal);
  shade.position.y = -0.02;
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), glow);
  bulb.position.y = -0.06;
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: tex.halo,
    color: 0xffe2a8,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: true,
  }));
  halo.position.y = -0.06;
  halo.scale.set(1.35, 1.35, 1);
  halo.renderOrder = 3;

  const poolGeo = new THREE.PlaneGeometry(9.2, 10.5);
  poolGeo.rotateX(-Math.PI / 2);
  const pool = new THREE.Mesh(poolGeo, new THREE.MeshBasicMaterial({
    map: tex.pool,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: true,
  }));
  pool.position.y = 0.025 - LAMP_Y; // world y ≈ 0.025 once the lamp is at LAMP_Y
  pool.renderOrder = 2;

  g.add(cable, shade, bulb, halo, pool);
  return g;
}

function makeEdgeStones(mobile) {
  const rock = new THREE.DodecahedronGeometry(1, 0);
  const mats = [];
  const n = mobile ? 10 : 16;
  for (let i = 0; i < n; i++) {
    const z = -((i + 0.4) / n) * PERIOD;
    for (const side of [-1, 1]) {
      const m = new THREE.Mesh(rock);
      const s = 0.18 + hash(i * 3.1 + side) * 0.28;
      m.scale.set(s * (0.8 + hash(i + 2) * 0.5), s * (0.45 + hash(i + 5) * 0.4), s * (0.7 + hash(i + 8) * 0.5));
      m.position.set(side * (FLOOR_W - 0.2 - hash(i * 1.7) * 0.35), m.scale.y * 0.45, z + (hash(i * 4.2) - 0.5) * 1.2);
      m.rotation.set(hash(i) * 2, hash(i + 1) * 3, hash(i + 2) * 2);
      mats.push(m);
    }
  }
  const g = new THREE.Group();
  for (const m of mats) g.add(m);
  return g;
}

export class WarpCave {
  constructor({ mobile = false } = {}) {
    this.mobile = mobile;
    this.time = 0;
    this.scroll = 0;
    this.speed = 0;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x05040a);
    this.scene.fog = new THREE.Fog(0x0a0912, 14, 48);
    this.camera = new THREE.PerspectiveCamera(CAMERA_CFG.fov, 16 / 9, CAMERA_CFG.near, CAMERA_CFG.far);
    this._lights();
    this._tunnel();
    this._ladder();
    this.penta = null;
    this.rise = 0;
    this.iceReady = Promise.all([loadIceMaps(), loadDirtMaps()])
      .then(([ice, dirt]) => this._skin(ice, dirt))
      .catch((e) => console.warn('[warp maps]', e));
    this.setCamera(0);
  }

  _lights() {
    const S = this.scene;
    // Cool fill so banks, floor and ceiling stay readable between lamps, still moody.
    S.add(new THREE.HemisphereLight(0x5a6a8c, 0x0c0c16, 0.50));
    this.amb = new THREE.AmbientLight(0x2a2e44, 0.24);
    S.add(this.amb);
    // Recycled warm spots (plus a short bulb fill on desktop) snapped to the nearest lamps.
    const n = this.mobile ? 2 : 3;
    this.lampSpots = [];
    this.lampFills = [];
    this.lampUps = [];
    for (let i = 0; i < n; i++) {
      const s = new THREE.SpotLight(0xffc070, 0, 32, 0.64, 0.78, 1.4);
      s.position.set(0, LAMP_Y - 0.12, 0);
      s.target.position.set(0, 0, 0);
      S.add(s);
      S.add(s.target);
      this.lampSpots.push(s);
      const up = new THREE.SpotLight(0xffd090, 0, 24, 1.15, 0.8, 1.2);
      up.position.set(0, LAMP_Y, 0);
      up.target.position.set(0, ARCH_H + 1.2, 0);
      S.add(up);
      S.add(up.target);
      this.lampUps.push(up);
      if (!this.mobile) {
        const p = new THREE.PointLight(0xffd090, 0, 20, 1.8);
        p.position.set(0, LAMP_Y, 0);
        S.add(p);
        this.lampFills.push(p);
      }
    }
    this.lampsLights = this.lampSpots; // alias if anything still looks this up
    this.key = { target: { position: new THREE.Vector3() } }; // attachPenta still pokes key.target
  }

  _tunnel() {
    const geo = buildBanks();
    this.wallMat = punchCeilingHole(new THREE.MeshStandardMaterial({
      color: 0x5a6a88,
      roughness: 0.92,
      side: THREE.BackSide,
    }));
    this.floorMat = new THREE.MeshStandardMaterial({ color: 0x16383e, roughness: 0.65 });
    this.stoneMat = new THREE.MeshStandardMaterial({ color: 0x4a5a74, roughness: 0.95 });
    const floorGeo = new THREE.PlaneGeometry(FLOOR_W * 2, PERIOD, 1, 1);
    floorGeo.rotateX(-Math.PI / 2);
    floorGeo.translate(0, 0.0, -PERIOD / 2);
    this.copies = [];
    this.group = new THREE.Group();
    this.scene.add(this.group);
    for (let c = 0; c < 3; c++) {
      const g = new THREE.Group();
      const walls = new THREE.Mesh(geo, this.wallMat);
      walls.receiveShadow = true;
      const floor = new THREE.Mesh(floorGeo, this.floorMat);
      floor.receiveShadow = true;
      const stones = makeEdgeStones(this.mobile);
      stones.traverse((o) => { if (o.isMesh) o.material = this.stoneMat; });
      const lampSlots = [];
      for (let i = 0; i < LAMP_COUNT; i++) {
        const z = -((i + 0.5) / LAMP_COUNT) * PERIOD;
        const lamp = makeLamp(this.mobile);
        lamp.position.set(0, LAMP_Y, z);
        g.add(lamp);
        lampSlots.push({ z, lamp });
      }
      g.add(walls, floor, stones);
      this.group.add(g);
      this.copies.push({ g, walls, floor, stones, lamps: lampSlots });
    }
    this._place();
  }

  _place() {
    const off = ((this.scroll % PERIOD) + PERIOD) % PERIOD;
    this.copies[0].g.position.z = off;
    this.copies[1].g.position.z = off - PERIOD;
    this.copies[2].g.position.z = off + PERIOD;
  }

  /** Snap the recycled point lights to the hanging lamps nearest Penta so he is lit as they pass. */
  _assignLights() {
    const targetZ = this.penta ? this.penta.getWorldPosition(this._lightTarget || (this._lightTarget = new THREE.Vector3())).z : 0;
    const zs = [];
    for (const c of this.copies) {
      for (const lamp of c.lamps) zs.push(c.g.position.z + lamp.z);
    }
    zs.sort((a, b) => Math.abs(a - targetZ) - Math.abs(b - targetZ));
    const n = this.lampSpots.length;
    for (let i = 0; i < n; i++) {
      const z = zs[i];
      const lit = z != null && Math.abs(z - targetZ) < 24;
      const s = this.lampSpots[i];
      if (lit) {
        s.position.set(0, LAMP_Y - 0.12, z);
        s.target.position.set(0, 0, z);
        s.target.updateMatrixWorld();
        s.intensity = this.mobile ? 72 : 110;
        s.visible = true;
      } else {
        s.intensity = 0;
        s.visible = false;
      }
      const up = this.lampUps[i];
      if (up) {
        if (lit) {
          up.position.set(0, LAMP_Y, z);
          up.target.position.set(0, ARCH_H + 1.2, z);
          up.target.updateMatrixWorld();
          up.intensity = this.mobile ? 32 : 52;
          up.visible = true;
        } else {
          up.intensity = 0;
          up.visible = false;
        }
      }
      const p = this.lampFills[i];
      if (p) {
        if (lit) {
          p.position.set(0, LAMP_Y, z);
          p.intensity = 16;
          p.visible = true;
        } else {
          p.intensity = 0;
          p.visible = false;
        }
      }
    }
  }

  _skin(ice, dirt) {
    const wall = new THREE.MeshStandardMaterial({
      map: repeat(dirt.albedo, 6, 5),
      normalMap: repeat(dirt.normal, 6, 5),
      roughnessMap: repeat(dirt.orm, 6, 5),
      aoMap: repeat(dirt.orm, 6, 5),
      color: 0x7a8caa, // bluish dirt, lifted so the vault reads under the fill
      roughness: 0.95,
      metalness: 0,
      emissive: new THREE.Color(0x121a2c),
      emissiveIntensity: 0.42,
      envMapIntensity: 0.28,
      normalScale: new THREE.Vector2(1.1, 1.1),
      side: THREE.BackSide,
    });
    // Dark cyan floor (not the bright 0x42ebf5 ice boost) so only the lamp pools read as lit.
    const floor = new THREE.MeshStandardMaterial({
      map: ice && ice.albedo,
      normalMap: ice && ice.normal,
      roughnessMap: ice && ice.roughness,
      color: 0x1a4a52,
      roughness: 0.7,
      metalness: 0,
      envMapIntensity: 0.12,
    });
    if (floor.map) { floor.map = floor.map.clone(); floor.map.wrapS = floor.map.wrapT = THREE.RepeatWrapping; floor.map.repeat.set(5, 10); floor.map.needsUpdate = true; }

    const stone = new THREE.MeshStandardMaterial({
      map: repeat(dirt.albedo, 2, 2),
      normalMap: repeat(dirt.normal, 2, 2),
      color: 0x586878,
      roughness: 0.96,
      envMapIntensity: 0.12,
    });
    for (const c of this.copies) {
      c.walls.material = wall;
      c.floor.material = floor;
      c.stones.traverse((o) => { if (o.isMesh) o.material = stone; });
    }
    this.wallMat = punchCeilingHole(wall);
    this.floorMat = floor;
    this.stoneMat = stone;
  }

  _ladder() {
    // Stack shop-ladder pieces at WARP_LADDER_SCALE so the rails go past the top of the frame.
    // Each segment is scaled in place; the group stays at scale 1 so holdPenta local Z is unchanged.
    // The shop itself still uses a single unscaled makeShopLadder().
    const g = new THREE.Group();
    g.name = 'WarpLadder';
    const segLen = SHOP_LADDER_LEN * WARP_LADDER_SCALE;
    for (let i = 0; i < LADDER_STACK; i++) {
      const seg = makeShopLadder();
      seg.scale.setScalar(WARP_LADDER_SCALE);
      seg.position.y = i * segLen;
      // Upper segments start above the first scaled piece. Draw them without depth so any
      // remaining vault around the shaft does not hide the rails going off the top of the frame.
      if (i > 0) {
        seg.traverse((o) => {
          if (!o.isMesh) return;
          o.material = o.material.clone();
          o.material.depthTest = false;
          o.material.depthWrite = false;
          o.renderOrder = 4;
        });
      }
      g.add(seg);
    }
    const retract = ARCH_H + 0.8;
    g.position.set(0, retract, LADDER_Z);
    g.visible = false;
    this.scene.add(g);
    this.ladder = g;
    this._retractY = retract;
  }

  /**
   * drop: 0 = retracted above the ceiling, 1 = bottom rung on the floor.
   * rise: 0..1 after the grab — the whole ladder lifts, carrying Penta (MSX).
   */
  setLadder(drop, rise = 0, x = 0) {
    this.ladder.visible = drop > 0.001;
    const down = THREE.MathUtils.lerp(this._retractY, 0, THREE.MathUtils.smoothstep(drop, 0, 1));
    this.ladder.position.y = down + rise * RISE_H;
    this.ladder.position.x = x;
    this.ladder.position.z = LADDER_Z;
  }

  attachPenta(root) {
    this.penta = root;
    this.scene.add(root);
    root.scale.setScalar(1.22);
    if (this.key && this.key.target) this.key.target.position.set(0, 0.4, -2);
  }

  /** Parent Penta to the ladder at a fixed local offset so the hoist cannot drift. */
  holdPenta(root, localZ) {
    if (root.parent !== this.ladder) this.ladder.add(root);
    root.position.set(0, 0, localZ);
    root.rotation.set(0, 0, 0);
    root.scale.setScalar(1.22);
    this.penta = root;
  }

  releasePenta(root) {
    if (root.parent === this.ladder) this.scene.add(root);
  }

  /** Camera stays on the pre-lift road framing. During the hoist, Penta and the ladder rise out of frame (no follow, so the ceiling is not pierced). */
  setCamera(_rise = 0) {
    this.rise = 0;
    this.camera.position.set(0, CAMERA_CFG.height, CAMERA_CFG.back);
    this.camera.lookAt(0, CAMERA_CFG.lookHeight, -CAMERA_CFG.lookAhead);
  }

  resize(w, h) {
    const a = w / Math.max(h, 1);
    this.camera.aspect = a;
    this.camera.fov = CAMERA_CFG.fov;
    this.camera.updateProjectionMatrix();
  }

  update(dt, speed) {
    this.time += dt;
    this.scroll += speed * dt;
    this._place();
    this._assignLights();
  }

  buildEnv(grotto) {
    if (grotto && grotto.envMap) this.scene.environment = grotto.envMap;
  }

  render(renderer) {
    const tm = renderer.toneMapping, ex = renderer.toneMappingExposure;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.setRenderTarget(null);
    renderer.render(this.scene, this.camera);
    renderer.toneMapping = tm;
    renderer.toneMappingExposure = ex;
  }
}

export { RISE_H };
