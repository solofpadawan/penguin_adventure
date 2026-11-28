import * as THREE from 'three';
import { GLTFLoader } from '../vendor/GLTFLoader.js';
import { hash, makeCanvasTexture } from './utils.js';
import { worldToLocal, worldDirToLocal } from './Track.js';
import { TRACK_CFG, roadSurfaceY } from './config.js';

/**
 * Stage objects for the MSX-faithful Stage 1:
 *  - scripted obstacles from the ROM spawn list (fish craters, cracks, wide crevasses, secret holes)
 *  - 3D jumping fish (assets/models/fish.glb) launched by every crater
 *  - floating capsules (DIST 510 / 300)
 *  - goal arch + checkered line at DIST 0
 *  - catch sparkles
 *
 * Pure presentation + per-object state. The rules (when to collide, what happens) live in main.js,
 * which runs them on a fixed 60 Hz tick like the MSX VBlank loop.
 */

const FISH_URL = new URL('../assets/models/fish.glb', import.meta.url).href;
export const FISH_CLASSIC = { body: 0xc4d9e4, fins: 0x9fd2e6 };
const FISH_SCALE = 1.35;
const CRACK_W = 1.6; // visual crack length (m) ≈ 1.1× Penta's body width (1.31 m)
const CRACK_HIT_HALF = CRACK_W / 2 + 0.55;
const CAPSULE_COLORS = [0xff4fd8, 0x5ee86a, 0x5fd7ff, 0xe8c832]; // MSX 0D magenta → 03 → 07 → 0A

// ---------------------------------------------------------------- textures
function crackTexture(seed) {
  return makeCanvasTexture(256, 128, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const main = [];
    const n = 9;
    for (let i = 0; i <= n; i++) {
      const x = 10 + (i / n) * (w - 20);
      const y = h / 2 + (hash(seed + i * 3.1) - 0.5) * h * 0.55;
      main.push([x, y]);
    }
    const drawPath = (pts, width, color) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.lineJoin = 'miter';
      ctx.lineCap = 'round';
      ctx.beginPath();
      pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.stroke();
    };
    // lighter broken edge, then the deep fissure
    drawPath(main, 44, 'rgba(110, 38, 14, 0.6)');
    drawPath(main, 28, 'rgba(50, 16, 6, 1)');
    drawPath(main, 14, 'rgba(10, 3, 1, 1)');
    // branches
    for (let b = 0; b < 5; b++) {
      const i = 1 + Math.floor(hash(seed + b * 7.7) * (n - 1));
      const [x0, y0] = main[i];
      const dir = hash(seed + b * 1.9) > 0.5 ? 1 : -1;
      const pts = [[x0, y0]];
      let x = x0;
      let y = y0;
      for (let k = 0; k < 3; k++) {
        x += (hash(seed + b * 5 + k) - 0.3) * 26;
        y += dir * (8 + hash(seed + b * 3 + k) * 12);
        pts.push([x, y]);
      }
      drawPath(pts, 9, 'rgba(58, 20, 8, 0.9)');
      drawPath(pts, 4, 'rgba(14, 5, 2, 1)');
    }
  }, { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping });
}

function jaggedBlob(ctx, cx, cy, rx, ry, seed, jag, steps = 36) {
  ctx.beginPath();
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    const r = 1 - jag * hash(seed + (i % steps) * 1.37);
    const x = cx + Math.cos(a) * rx * r;
    const y = cy + Math.sin(a) * ry * r;
    i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
  }
  ctx.closePath();
}

function pitTexture(seed, { glow = false } = {}) {
  return makeCanvasTexture(256, 160, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    // broken rim (road crumbling into the pit)
    jaggedBlob(ctx, w / 2, h / 2, w * 0.49, h * 0.47, seed, 0.12, 44);
    ctx.fillStyle = 'rgba(140, 52, 44, 0.85)';
    ctx.fill();
    // far inner wall (lit, top of texture = far side of the road)
    jaggedBlob(ctx, w / 2, h / 2, w * 0.43, h * 0.4, seed + 9, 0.1, 40);
    const wall = ctx.createLinearGradient(0, h * 0.1, 0, h * 0.9);
    wall.addColorStop(0, '#6a2a22');
    wall.addColorStop(0.35, '#2a0c0a');
    wall.addColorStop(1, '#050101');
    ctx.fillStyle = wall;
    ctx.fill();
    // the void
    jaggedBlob(ctx, w / 2, h * 0.56, w * 0.36, h * 0.3, seed + 21, 0.08, 36);
    ctx.fillStyle = '#030000';
    ctx.fill();
    if (glow) {
      ctx.lineWidth = 5;
      ctx.strokeStyle = 'rgba(255, 214, 90, 0.55)';
      jaggedBlob(ctx, w / 2, h / 2, w * 0.45, h * 0.42, seed + 9, 0.06, 40);
      ctx.stroke();
    }
  }, { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping });
}

function craterHoleTexture() {
  return makeCanvasTexture(128, 128, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const g = ctx.createRadialGradient(w / 2, h * 0.58, 4, w / 2, h / 2, w / 2);
    g.addColorStop(0, '#020000');
    g.addColorStop(0.55, '#140404');
    g.addColorStop(0.8, '#4a1612');
    g.addColorStop(0.92, 'rgba(110, 40, 32, 0.8)');
    g.addColorStop(1, 'rgba(110, 40, 32, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, w / 2, 0, Math.PI * 2);
    ctx.fill();
  }, { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping });
}

function radialTexture(stops) {
  return makeCanvasTexture(128, 128, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    for (const [o, c] of stops) g.addColorStop(o, c);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }, { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping });
}

function starTexture() {
  return makeCanvasTexture(64, 64, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.translate(w / 2, h / 2);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 30);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.25, 'rgba(255,240,150,0.9)');
    g.addColorStop(1, 'rgba(255,200,60,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const r = i % 2 ? 9 : 31;
      ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fill();
  }, { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping });
}

function checkerTexture(n = 16) {
  return makeCanvasTexture(n * 16, 32, (ctx, w, h) => {
    const cw = w / n;
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < n; c++) {
        ctx.fillStyle = (r + c) % 2 ? '#111111' : '#ffffff';
        ctx.fillRect(c * cw, r * (h / 2), cw, h / 2);
      }
    }
  }, { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping, minFilter: THREE.LinearFilter });
}

function bannerTexture(width = 512) {
  return makeCanvasTexture(width, 128, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#ff3b3b');
    g.addColorStop(1, '#b8141c');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 8, w, 6);
    ctx.fillRect(0, h - 14, w, 6);
    ctx.font = 'bold 76px "Courier New", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 8;
    ctx.strokeStyle = '#3a0508';
    ctx.strokeText('GOAL', w / 2, h / 2 + 4);
    ctx.fillStyle = '#fff36a';
    ctx.fillText('GOAL', w / 2, h / 2 + 4);
    // little penguin-ish stars
    ctx.fillStyle = '#ffffff';
    for (const x of [40, w - 40]) {
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i / 10) * Math.PI * 2;
        const r = i % 2 ? 9 : 22;
        ctx.lineTo(x + Math.cos(a) * r, h / 2 + Math.sin(a) * r);
      }
      ctx.fill();
    }
  }, { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping });
}

function stripeTexture() {
  return makeCanvasTexture(32, 128, (ctx, w, h) => {
    for (let i = 0; i < 8; i++) {
      ctx.fillStyle = i % 2 ? '#e8262e' : '#ffffff';
      ctx.fillRect(0, i * (h / 8), w, h / 8);
    }
  });
}


// ---------------------------------------------------------------- 3D hole geometry
const DIRT_TEX = new URL('../assets/textures/', import.meta.url).href;

/**
 * Jagged trench outline in the XZ plane (x across the road, +z toward the camera), counter-clockwise
 * seen from above. Straight broken segments ("bordas retas e irregulares") with pointed ends.
 */
function trenchOutline(width, depth, seed, endPow = 5) {
  const segs = 15;
  const far = [];
  const near = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const x = -width / 2 + t * width + (i > 0 && i < segs ? (hash(seed + i * 1.7) - 0.5) * width * 0.05 : 0);
    const e = Math.abs(t * 2 - 1);
    const taper = i === 0 || i === segs ? 0.12 : Math.pow(1 - Math.pow(e, endPow), 0.6);
    // stepped, angular breaks: neighbouring points share plateaus, then jump
    const jf = 0.7 + Math.round(hash(seed + Math.floor(i / 2) * 3.3) * 3) / 3 * 0.45 + (hash(seed + i * 9.1) - 0.5) * 0.12;
    const jn = 0.7 + Math.round(hash(seed + Math.floor((i + 1) / 2) * 5.9 + 2) * 3) / 3 * 0.45 + (hash(seed + i * 7.3) - 0.5) * 0.12;
    far.push(new THREE.Vector2(x, (-depth / 2) * taper * jf));
    near.push(new THREE.Vector2(x, (depth / 2) * taper * jn));
  }
  // CCW when looking down -Y with x right / z toward the camera: near edge left→right, far edge right→left
  return [...near, ...far.reverse().slice(1, -1)];
}

function shrinkOutline(pts, amount, yScale = 1) {
  const c = pts.reduce((a, p) => a.add(p), new THREE.Vector2()).multiplyScalar(1 / pts.length);
  return pts.map((p) => {
    const d = p.clone().sub(c);
    const len = d.length() || 1;
    const k = Math.max(0.15, 1 - amount / len);
    return new THREE.Vector2(c.x + d.x * k, c.y + d.y * k * yScale);
  });
}

/** Stepped pit walls + floor below the road, coloured from sunlit terracotta lip to a black bottom. */
function trenchInteriorGeometry(outline, levels) {
  const positions = [];
  const colors = [];
  const push = (p, y, c) => {
    positions.push(p.x, y, p.y);
    colors.push(c.r, c.g, c.b);
  };
  for (let l = 0; l < levels.length - 1; l++) {
    const A = levels[l];
    const B = levels[l + 1];
    for (let i = 0; i < outline.length; i++) {
      const j = (i + 1) % outline.length;
      const a0 = A.pts[i], a1 = A.pts[j], b0 = B.pts[i], b1 = B.pts[j];
      push(a0, A.y, A.c); push(b0, B.y, B.c); push(a1, A.y, A.c);
      push(a1, A.y, A.c); push(b0, B.y, B.c); push(b1, B.y, B.c);
    }
  }
  // floor
  const last = levels[levels.length - 1];
  const tri = THREE.ShapeUtils.triangulateShape(last.pts, []);
  for (const [a, b, c] of tri) {
    push(last.pts[a], last.y, last.c); push(last.pts[b], last.y, last.c); push(last.pts[c], last.y, last.c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.computeVertexNormals();
  return g;
}

/** Flat polygon (XZ) from an outline, for the stencil "opening" and for crack tendrils. */
function flatPolygon(pts, y = 0) {
  const shape = new THREE.Shape(pts.map((p) => new THREE.Vector2(p.x, -p.y)));
  const g = new THREE.ShapeGeometry(shape);
  g.rotateX(-Math.PI / 2);
  g.translate(0, y, 0);
  return g;
}

/** Thin jagged tapering crack polygon starting at the origin, running along +x for `len`. */
function crackPolygon(len, width, seed, dir = 1) {
  const n = 6;
  const top = [];
  const bot = [];
  let z = 0;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const x = dir * t * len;
    z += (hash(seed + i * 2.1) - 0.5) * width * 1.6;
    const w = width * (1 - t) * (0.6 + hash(seed + i) * 0.6) + 0.01;
    top.push(new THREE.Vector2(x, z - w));
    bot.push(new THREE.Vector2(x, z + w));
  }
  return dir > 0 ? [...bot, ...top.reverse()] : [...top, ...bot.reverse()];
}

/** Small volcano-lip fish crater (ref-crater-msx.png + the real burrow in ref-dirt-tone.png). */
function craterGeometry(R, seed) {
  const prof = [
    [1.0, -0.02], [0.9, 0.03], [0.78, 0.1], [0.64, 0.2], [0.53, 0.26], [0.45, 0.25], [0.39, 0.18], [0.35, 0.1], [0.3, -0.12],
  ].map(([r, y]) => new THREE.Vector2(r * R, y * R));
  const g = new THREE.LatheGeometry(prof, 30);
  const pos = g.getAttribute('position');
  const colors = new Float32Array(pos.count * 3);
  const base = new THREE.Color(0xffffff);
  const lip = new THREE.Color(0xffd2b0);
  const inner = new THREE.Color(0x3a1408);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const a = Math.atan2(z, x);
    const r = Math.hypot(x, z);
    const k = 1 + 0.07 * Math.sin(a * 3 + seed) + 0.05 * Math.sin(a * 7 + seed * 2.3);
    pos.setXYZ(i, x * k, y * (1 + 0.15 * Math.sin(a * 5 + seed)), z * k);
    const rn = r / R;
    if (rn < 0.42 && y < 0.2 * R) c.copy(lip).lerp(inner, THREE.MathUtils.smoothstep(0.42 - rn, 0, 0.12));
    else c.copy(base).lerp(lip, THREE.MathUtils.smoothstep(1 - rn, 0.1, 0.45) * 0.6);
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  g.computeVertexNormals();
  return g;
}

// ---------------------------------------------------------------- helpers
/**
 * Bend a static obstacle/arch group onto the concave road: every mesh below `root` gets its transform
 * baked into a private geometry copy and each vertex lifted by roadSurfaceY(centerX + x).
 * Rigid parts (posts, balls, banner) are lifted as a whole by the surface height at their own centre.
 */
const _wm = new THREE.Matrix4();
const _wi = new THREE.Matrix4();
function warpToRoad(root, centerX) {
  const rootPos = root.position.clone();
  root.position.set(0, 0, 0);
  root.updateMatrixWorld(true);
  _wi.copy(root.matrixWorld).invert();
  const meshes = [];
  root.traverse((o) => { if (o.isMesh && o !== root) meshes.push(o); });
  for (const m of meshes) {
    _wm.multiplyMatrices(_wi, m.matrixWorld);
    const geom = m.geometry.clone();
    geom.applyMatrix4(_wm);
    const pos = geom.getAttribute('position');
    geom.computeBoundingBox();
    const bb = geom.boundingBox;
    const flat = bb.max.y - bb.min.y < 0.6; // decals, rims, pits: bend per vertex; tall rigid parts: lift whole
    const lift = roadSurfaceY(centerX + (bb.min.x + bb.max.x) / 2);
    for (let i = 0; i < pos.count; i++) pos.setY(i, pos.getY(i) + (flat ? roadSurfaceY(centerX + pos.getX(i)) : lift));
    pos.needsUpdate = true;
    geom.computeBoundingSphere();
    m.geometry = geom;
    // the mesh now lives in root space: cancel its parent chain below root
    const parentRel = new THREE.Matrix4().multiplyMatrices(_wi, m.parent.matrixWorld);
    m.matrixAutoUpdate = false;
    m.matrix.copy(parentRel.invert());
    m.matrix.decompose(m.position, m.quaternion, m.scale);
  }
  root.position.copy(rootPos);
  root.updateMatrixWorld(true);
}

function decal(width, depth, texture, { opacity = 1, color = 0xffffff, additive = false, order = 2, lit = true } = {}) {
  // subdivided across x so the decal can bend with the concave road (warpToRoad)
  const geom = new THREE.PlaneGeometry(width, depth, Math.max(1, Math.ceil(width / 0.75)), 1);
  geom.rotateX(-Math.PI / 2);
  const params = {
    map: texture,
    color,
    transparent: true,
    opacity,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
  };
  if (additive) params.blending = THREE.AdditiveBlending;
  const mat = lit && !additive ? new THREE.MeshLambertMaterial(params) : new THREE.MeshBasicMaterial(params);
  const mesh = new THREE.Mesh(geom, mat);
  mesh.renderOrder = order;
  mesh.frustumCulled = false;
  return mesh;
}

const _m = new THREE.Matrix4();
const _r = new THREE.Vector3();
const _u = new THREE.Vector3();
const _b = new THREE.Vector3();
const _w = new THREE.Vector3();

export class StageObjects {
  /**
   * @param {Track} track
   * @param {object} stage STAGE1 data
   * @param {number} laneHalf metres from the road centre to the penguin's lateral limit (x_norm = ±1)
   */
  constructor(track, stage, laneHalf) {
    this.track = track;
    this.stage = stage;
    this.laneHalf = laneHalf;
    this.group = new THREE.Group();
    this.group.name = 'StageObjects';
    this._frame = track.createFrame();

    this.tex = {
      cracks: [crackTexture(3), crackTexture(17), crackTexture(41)],
      pits: [pitTexture(5), pitTexture(29)],
      secretPit: pitTexture(11, { glow: true }),
      craterHole: craterHoleTexture(),
      shadow: radialTexture([[0, 'rgba(40,12,10,0.75)'], [0.5, 'rgba(40,12,10,0.4)'], [1, 'rgba(40,12,10,0)']]),
      glow: radialTexture([[0, 'rgba(255,230,120,0)'], [0.55, 'rgba(255,214,90,0)'], [0.72, 'rgba(255,214,90,0.85)'], [0.86, 'rgba(255,190,60,0.35)'], [1, 'rgba(255,190,60,0)']]),
      capsuleGlow: radialTexture([[0, 'rgba(255,255,255,0.9)'], [0.3, 'rgba(255,160,240,0.45)'], [1, 'rgba(255,120,220,0)']]),
      star: starTexture(),
    };

    this.rimMat = new THREE.MeshLambertMaterial({ color: 0xb4503c, emissive: 0x5a1a10, emissiveIntensity: 0.25 });
    this.rimGeom = new THREE.TorusGeometry(1, 0.17, 8, 28);
    this.rimGeom.rotateX(Math.PI / 2);
    this.rockGeom = new THREE.DodecahedronGeometry(0.16, 0);
    this.rockMat = new THREE.MeshLambertMaterial({ color: 0x9a4436 });
    this.lumpMat = new THREE.MeshLambertMaterial({ color: 0x7a2c22, emissive: 0x2a0806, emissiveIntensity: 0.3 });
    this.secretLumpMat = new THREE.MeshLambertMaterial({ color: 0xd8a640, emissive: 0x8a5a10, emissiveIntensity: 0.55 });
    // real-hole materials (same red terracotta dirt as the road)
    const dirt = new THREE.TextureLoader().load(DIRT_TEX + 'dirt_albedo.jpg');
    dirt.colorSpace = THREE.SRGBColorSpace;
    dirt.wrapS = dirt.wrapT = THREE.RepeatWrapping;
    dirt.repeat.set(2, 0.5);
    this.craterMat = new THREE.MeshStandardMaterial({ map: dirt, vertexColors: true, roughness: 0.97, metalness: 0 });
    const ldr = (n) => {
      const t = new THREE.TextureLoader().load(DIRT_TEX + n);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(2, 0.5);
      return t;
    };
    this.dirtNormal = ldr('dirt_normal.jpg');
    this.dirtOrm = ldr('dirt_orm.jpg');
    this.cinematic = false;
    // soft grounding AO (cinematic): dark radial blot under craters / around crevasse lips
    this.aoTex = radialTexture([[0, 'rgba(0,0,0,0.9)'], [0.5, 'rgba(0,0,0,0.5)'], [1, 'rgba(0,0,0,0)']]);
    this.clodMat = new THREE.MeshStandardMaterial({ color: 0xb2512c, roughness: 1, metalness: 0, flatShading: true });
    this.holeMat = new THREE.MeshBasicMaterial({ color: 0x0a0302 });
    this.pitMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, side: THREE.DoubleSide, flatShading: true });
    this.lipMat = new THREE.MeshStandardMaterial({ color: 0xd06a3e, roughness: 0.95, metalness: 0, flatShading: true });
    this.crackDarkMat = new THREE.MeshBasicMaterial({ color: 0x1a0904, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
    // writes stencil=1 where a crevasse opens: the road skips those pixels (Road.js) so the 3D pit shows
    this.openingMat = new THREE.MeshBasicMaterial({
      colorWrite: false,
      depthWrite: false,
      stencilWrite: true,
      stencilRef: 1,
      stencilFunc: THREE.AlwaysStencilFunc,
      stencilZPass: THREE.ReplaceStencilOp,
      side: THREE.DoubleSide,
    });

    this.objects = [];
    this.fish = [];
    this.capsules = [];
    this.sparkles = [];
    this.fishTemplate = null;
    this.fishReady = new Promise((resolve, reject) => {
      new GLTFLoader().load(FISH_URL, (gltf) => {
        this.fishTemplate = gltf.scene;
        resolve(gltf.scene);
      }, undefined, reject);
    });

    this._buildGoal();
  }

  // ------------------------------------------------------------ placement
  /** Place an Object3D on the road surface at track position s, lateral offset (m), in the player's local frame. */
  place(obj, s, lateral, playerFrame, lift = 0) {
    const frame = this.track.getFrame(s, this._frame);
    _w.copy(frame.position).addScaledVector(frame.right, lateral).addScaledVector(frame.up, lift + roadSurfaceY(lateral));
    worldToLocal(obj.position, _w, playerFrame);
    worldDirToLocal(_r, frame.right, playerFrame).normalize();
    worldDirToLocal(_u, frame.up, playerFrame).normalize();
    _b.copy(_r).cross(_u).normalize();
    _m.makeBasis(_r, _u, _b);
    obj.quaternion.setFromRotationMatrix(_m);
    return obj;
  }

  // ------------------------------------------------------------ obstacles
  reset() {
    for (const o of this.objects) this.group.remove(o.mesh);
    for (const f of this.fish) this._removeFish(f);
    for (const c of this.capsules) this.group.remove(c.mesh, c.shadow);
    for (const sp of this.sparkles) this.group.remove(sp.sprite);
    this.objects = [];
    this.fish = [];
    this.capsules = [];
    this.sparkles = [];
  }

  /**
   * Spawn an obstacle from a ROM spawn record. `type` is the resolved object type (aimed codes already
   * resolved from the penguin's side at spawn time, as in the ROM table 0A:84A0).
   */
  spawnObstacle(rec, type, spawnTick) {
    const L = this.laneHalf;
    const H = this.stage.hitRangesNorm;
    const side = type === '01' || type === '06' || type === '0A' || type === '0C' ? 0 : 1;
    let cat;
    let range;
    let inner = null;
    if (type === '01' || type === '02') { cat = 'crater'; range = H.fish_crater[side]; }
    else if (type === '06' || type === '07') { cat = 'crack'; range = H.crack[side]; }
    else if (type === '0A' || type === '0B') { cat = 'secret'; range = H.secret_hole[side]; inner = H.secret_hole_inner[side]; }
    else if (type === '0C' || type === '0D') { cat = 'crevasse'; range = H.crevasse[side]; inner = H.crevasse_inner[side]; }
    else return null;

    const s = this.track.sAtDist(rec.hitDist);
    let x0 = range[0] * L;
    let x1 = range[1] * L;
    if (cat === 'crack') {
      // Saulo (ref-cracks-msx.png): the crack is a compact fissure ≈ 1.1× Penta's width, so the hitbox
      // follows the visual: crack half-width + Penta's half body, centred on the ROM lane.
      const c = (x0 + x1) / 2;
      x0 = c - CRACK_HIT_HALF;
      x1 = c + CRACK_HIT_HALF;
    }
    const obj = {
      rec,
      type,
      cat,
      s,
      range: [x0, x1],
      inner: inner ? [inner[0] * L, inner[1] * L] : null,
      secret: rec.secret || null,
      resolved: false,
      spawnTick,
      fishLaunched: false,
      mesh: new THREE.Group(),
      glow: null,
    };
    obj.mesh.name = `obj_${rec.spawnDist}_${type}`;
    obj.holder = new THREE.Group();
    obj.mesh.add(obj.holder);
    this._buildObstacleMesh(obj);
    obj.holder.position.x = obj.center;
    warpToRoad(obj.holder, obj.center);
    this.group.add(obj.mesh);
    this.objects.push(obj);
    return obj;
  }

  _buildObstacleMesh(obj) {
    const id = obj.rec.id;
    if (obj.cat === 'crater') this._buildCrater(obj, id);
    else if (obj.cat === 'crack') this._buildCrack(obj, id);
    else this._buildTrench(obj, id);
  }

  _addAO(obj, w, d, opacity) {
    const ao = decal(w, d, this.aoTex, { order: 1, opacity, color: 0x1a0a04, lit: false });
    ao.position.y = 0.025;
    ao.visible = this.cinematic;
    obj.holder.add(ao);
    (obj.aoDecals ||= []).push(ao);
  }

  _fishLook(mat) {
    // cinematic: wet, slightly metallic scales catching the sky IBL; standard: previous flat look
    const c = this.cinematic;
    if (mat.userData.base == null) mat.userData.base = { m: mat.metalness, r: mat.roughness, e: mat.emissiveIntensity };
    const b = mat.userData.base;
    if (/FishBody|FishFins/.test(mat.name)) {
      mat.metalness = c ? 0.28 : b.m;
      mat.roughness = c ? 0.3 : b.r;
    }
    if (mat.emissive) mat.emissiveIntensity = c ? 0.08 : b.e;
  }

  setCinematic(on) {
    this.cinematic = !!on;
    const m = this.craterMat;
    m.normalMap = on ? this.dirtNormal : null;
    m.roughnessMap = on ? this.dirtOrm : null;
    m.aoMap = on ? this.dirtOrm : null;
    m.needsUpdate = true;
    for (const o of this.objects) for (const a of o.aoDecals || []) a.visible = this.cinematic;
    for (const f of this.fish) {
      f.mesh?.traverse((o) => {
        if (o.isMesh) [].concat(o.material).forEach((mat) => this._fishLook(mat));
      });
    }
  }

  /** Small raised red-dirt mound with a dark burrow (MSX fish crater ≈ 1.45× Penta's width). */
  _buildCrater(obj, id) {
    const cx = (obj.range[0] + obj.range[1]) / 2;
    obj.center = cx;
    const R = 1.0;
    const mound = new THREE.Mesh(craterGeometry(R, id * 1.3), this.craterMat);
    mound.castShadow = true;
    mound.receiveShadow = true;
    // dark burrow sits a little up inside the cone so it still reads over the near lip from afar
    const hole = new THREE.Mesh(new THREE.CircleGeometry(R * 0.36, 22), this.holeMat);
    hole.rotation.x = -Math.PI / 2;
    hole.position.y = R * 0.11;
    obj.holder.add(mound, hole);
    this._addAO(obj, R * 3.0, R * 2.6, 0.55);
    for (let i = 0; i < 5; i++) {
      const a = hash(id * 4 + i) * Math.PI * 2;
      const r = R * (1.05 + hash(id + i * 3) * 0.5);
      const clod = new THREE.Mesh(this.rockGeom, this.clodMat);
      const sc = 0.45 + hash(id * 7 + i) * 0.7;
      clod.scale.set(sc, sc * 0.6, sc);
      clod.position.set(Math.cos(a) * r, 0.02, Math.sin(a) * r);
      clod.rotation.set(hash(i + 1) * 3, hash(i + 2) * 3, 0);
      clod.castShadow = true;
      obj.holder.add(clod);
    }
  }

  /** Smaller jagged dark-earth split (rachadura), distinct from the wide crevasse. */
  _buildCrack(obj, id) {
    const cx = (obj.range[0] + obj.range[1]) / 2;
    obj.center = cx;
    const d = decal(CRACK_W, 0.55, this.tex.cracks[id % 3], { order: 2 });
    d.position.y = 0.03;
    d.rotation.y = (hash(id) - 0.5) * 0.25;
    d.receiveShadow = true;
    obj.holder.add(d);
    for (let i = 0; i < 3; i++) {
      const shard = new THREE.Mesh(this.rockGeom, this.clodMat);
      const sc = 0.3 + hash(id * 9 + i) * 0.3;
      shard.scale.set(sc * 1.3, sc * 0.5, sc);
      shard.position.set((i / 2 - 0.5) * CRACK_W * 0.8, 0.02, (hash(id + i * 2.3) - 0.5) * 0.35);
      shard.rotation.set(hash(i + 5) * 3, hash(i + 6) * 3, 0);
      obj.holder.add(shard);
    }
  }

  /**
   * Wide horizontal crevasse (ref-crevasse-msx.png) / secret hole: a real 3D trench. Its body spans the
   * ROM "fall" range (crevasse_inner ≈ 40% of the road), crack tendrils reach the outer stumble range,
   * front-to-back just deep enough to hold Penta so only his head and shoulders peek over the rim.
   */
  _buildTrench(obj, id) {
    const secret = obj.cat === 'secret' || !!obj.secret;
    const inner = obj.inner || obj.range;
    const cx = (inner[0] + inner[1]) / 2;
    const width = inner[1] - inner[0];
    obj.center = cx;
    // Saulo: the short secret hole is the same horizontal trench as the wide crevasse, just shorter (inner 40 px vs 88 px).
    // A 2.8 m piece with the crevasse's 1.9 m front-to-back + lens taper read as a round pit, so the short one keeps the
    // crevasse's band proportions: shallower front-to-back (1.25 m, still holds Penta) and squarer, jagged ends.
    const depthZ = secret ? 1.25 : 1.9;
    const seed = id * 3.7 + 1;
    const outline = trenchOutline(width, depthZ, seed, secret ? 10 : 5);

    // 1) stencil opening (drawn before the road)
    const opening = new THREE.Mesh(flatPolygon(outline, 0.0), this.openingMat);
    opening.renderOrder = -5;
    opening.frustumCulled = false;
    // 2) stepped walls + floor below the road
    const levels = [
      { pts: outline, y: 0.0, c: new THREE.Color(0xc8623a) },
      { pts: shrinkOutline(outline, 0.06, 0.95), y: -0.32, c: new THREE.Color(0x8a3518) },
      { pts: shrinkOutline(outline, 0.2, 0.8), y: -0.42, c: new THREE.Color(0x5a200c) },
      { pts: shrinkOutline(outline, 0.24, 0.75), y: -1.0, c: new THREE.Color(0x1c0905) },
      { pts: shrinkOutline(outline, 0.3, 0.7), y: -1.45, c: new THREE.Color(0x070201) },
    ];
    const pit = new THREE.Mesh(trenchInteriorGeometry(outline, levels), this.pitMat);
    pit.receiveShadow = true;
    pit.frustumCulled = false;
    // 3) bright broken lip around the rim
    const lipOuter = shrinkOutline(outline, -0.13, 1.15);
    const lipPos = [];
    for (let i = 0; i < outline.length; i++) {
      const j = (i + 1) % outline.length;
      const h0 = 0.05 + hash(seed + i * 1.1) * 0.08;
      const h1 = 0.05 + hash(seed + j * 1.1) * 0.08;
      const o0 = lipOuter[i], o1 = lipOuter[j], n0 = outline[i], n1 = outline[j];
      lipPos.push(o0.x, 0.005, o0.y, n0.x, h0, n0.y, o1.x, 0.005, o1.y);
      lipPos.push(o1.x, 0.005, o1.y, n0.x, h0, n0.y, n1.x, h1, n1.y);
      lipPos.push(n0.x, h0, n0.y, n0.x, -0.08, n0.y, n1.x, h1, n1.y);
      lipPos.push(n1.x, h1, n1.y, n0.x, -0.08, n0.y, n1.x, -0.08, n1.y);
    }
    const lipGeom = new THREE.BufferGeometry();
    lipGeom.setAttribute('position', new THREE.Float32BufferAttribute(lipPos, 3));
    lipGeom.computeVertexNormals();
    const lip = new THREE.Mesh(lipGeom, this.lipMat); // same red/dark cracked lip as the crevasse
    lip.material.side = THREE.DoubleSide;
    lip.castShadow = true;
    lip.receiveShadow = true;
    obj.holder.add(opening, pit, lip);
    this._addAO(obj, width * 1.25, depthZ * 2.4, 0.6);

    // 4) sharp crack tendrils out to the ROM stumble range at both ends
    const leftLen = Math.max(0.6, inner[0] - Math.max(obj.range[0], -TRACK_CFG.roadHalf) + 0.4);
    const rightLen = Math.max(0.6, Math.min(obj.range[1], TRACK_CFG.roadHalf) - inner[1] + 0.4);
    for (const [dir, len] of [[-1, leftLen], [1, rightLen]]) {
      for (let k = 0; k < 2; k++) {
        const pts = crackPolygon(len * (k ? 0.55 : 1), k ? 0.05 : 0.09, seed + dir * 7 + k * 13, dir);
        const g = flatPolygon(pts, 0.012);
        g.translate(dir * width * 0.47, 0, (k ? 0.35 : -0.1) * (hash(seed + k) - 0.5) * depthZ);
        const m = new THREE.Mesh(g, this.crackDarkMat);
        m.renderOrder = 2;
        obj.holder.add(m);
      }
    }
    // a few broken dirt chunks on the lip
    const nL = Math.round(6 + width * 1.2);
    for (let i = 0; i < nL; i++) {
      const p = lipOuter[Math.floor(hash(seed + i * 2.9) * lipOuter.length)];
      const lump = new THREE.Mesh(this.rockGeom, this.clodMat);
      const sc = 0.5 + hash(id * 5 + i) * 0.8;
      lump.scale.set(sc * 1.4, sc * 0.6, sc);
      lump.position.set(p.x * 1.03, 0.03, p.y * 1.08);
      lump.rotation.set(hash(i + 3) * 3, hash(i + 4) * 3, 0);
      lump.castShadow = true;
      obj.holder.add(lump);
    }
    if (secret) {
      // golden glow (Saulo pt97u: clearly visible, pulsing) that follows the trench outline — NOT round:
      // (a) a halo band hugging the rim/lips, fading outward, and (b) a warm glow on the trench floor.
      const inner = shrinkOutline(outline, 0.05, 0.95);
      const outer = shrinkOutline(outline, -0.75, 1.45);
      const pos = [];
      const col = [];
      const gold = new THREE.Color(0xffcf4a);
      for (let i = 0; i < outline.length; i++) {
        const j = (i + 1) % outline.length;
        const a0 = inner[i], a1 = inner[j], b0 = outer[i], b1 = outer[j];
        pos.push(a0.x, 0, a0.y, b0.x, 0, b0.y, a1.x, 0, a1.y, a1.x, 0, a1.y, b0.x, 0, b0.y, b1.x, 0, b1.y);
        for (const c of [1, 0, 1, 1, 0, 0]) col.push(gold.r * c, gold.g * c, gold.b * c);
      }
      const haloGeom = new THREE.BufferGeometry();
      haloGeom.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      haloGeom.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      const halo = new THREE.Mesh(haloGeom, new THREE.MeshBasicMaterial({
        vertexColors: true, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false,
        side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6,
      }));
      halo.position.y = 0.06;
      halo.renderOrder = 4;
      halo.frustumCulled = false;
      const floorGlow = new THREE.Mesh(
        flatPolygon(shrinkOutline(outline, 0.12, 0.85), 0),
        new THREE.MeshBasicMaterial({ color: 0xffb640, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      floorGlow.position.y = -0.4;
      floorGlow.renderOrder = 1;
      floorGlow.frustumCulled = false;
      obj.holder.add(halo, floorGlow);
      obj.glow = halo;
      obj.glowInner = floorGlow;
    }
  }

  // ------------------------------------------------------------ fish
  /**
   * Launch a fish from a crater (ROM 03:BC1B). `dir` = ±1 lateral direction from the ROM rule,
   * `romStartNorm` = the ROM start x (normalised) so the fish ends where the original does.
   */
  launchFish(crater, playerS, dir, romStartNorm) {
    const f = {
      crater,
      t: 0,
      relD0: Math.max(4, crater.s - playerS),
      x0: crater.center,
      romStart: romStartNorm * this.laneHalf,
      dir,
      caught: false,
      relD: 0,
      x: crater.center,
      h: 0,
      mesh: null,
      shadow: decal(1.3, 0.8, this.tex.shadow, { order: 3, opacity: 0.85 }),
      joints: {},
      seed: Math.random() * 10,
    };
    this.group.add(f.shadow);
    if (this.fishTemplate) {
      const m = this.fishTemplate.clone(true);
      m.traverse((o) => {
        if (!o.isMesh) return;
        o.frustumCulled = false;
        o.material = [].concat(o.material).map((mat) => {
          const c = mat.clone();
          if (mat.name === 'FishBody') c.color.setHex(FISH_CLASSIC.body);
          if (mat.name === 'FishFins') c.color.setHex(FISH_CLASSIC.fins);
          if (c.emissive) { c.emissive.setHex(0x223038); c.emissiveIntensity = 0.35; }
          this._fishLook(c);
          return c;
        });
        if (o.material.length === 1) o.material = o.material[0];
      });
      for (const n of ['BodyPivot', 'TailPivot', 'Fin_L_Pivot', 'Fin_R_Pivot']) f.joints[n] = m.getObjectByName(n);
      const holder = new THREE.Group();
      holder.add(m);
      m.scale.setScalar(FISH_SCALE);
      f.mesh = holder;
      f.model = m;
      this.group.add(holder);
    }
    this.fish.push(f);
    return f;
  }

  /** Fish kinematics for tick t (relative to the player, like the MSX sprite). */
  static fishPose(f, t, laneHalf) {
    const T = 68; // reaches the penguin's row at ~tick 68 (ROM arc y≈153..160)
    const relD = f.relD0 * (1 - t / T);
    const h = Math.max(0.05, 0.55 + 3.0 * Math.sin(Math.PI * Math.min(t, 84) / 74));
    // ROM lateral: 1 px per tick toward the chosen side, from the ROM start x; blended out of the crater
    const romX = f.romStart + f.dir * t * (laneHalf / 92);
    const k = THREE.MathUtils.smoothstep(t, 0, 36);
    const x = THREE.MathUtils.lerp(f.x0, romX, k);
    return { relD, h, x };
  }

  _removeFish(f) {
    if (f.mesh) this.group.remove(f.mesh);
    this.group.remove(f.shadow);
  }

  removeFish(f) {
    this._removeFish(f);
    this.fish = this.fish.filter((x) => x !== f);
  }

  // ------------------------------------------------------------ capsules
  spawnCapsule(playerXNorm) {
    const group = new THREE.Group();
    const body = new THREE.Group();
    const capGeom = new THREE.SphereGeometry(0.34, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2);
    const midGeom = new THREE.CylinderGeometry(0.34, 0.34, 0.36, 18, 1, true);
    const colorMat = new THREE.MeshLambertMaterial({ color: CAPSULE_COLORS[0], emissive: CAPSULE_COLORS[0], emissiveIntensity: 0.45 });
    const whiteMat = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x888888, emissiveIntensity: 0.35, side: THREE.DoubleSide });
    const top = new THREE.Mesh(capGeom, colorMat);
    top.position.y = 0.18;
    const bot = new THREE.Mesh(capGeom, whiteMat);
    bot.rotation.x = Math.PI;
    bot.position.y = -0.18;
    const midTop = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.18, 18, 1, true), colorMat);
    midTop.position.y = 0.09;
    const midBot = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.18, 18, 1, true), whiteMat);
    midBot.position.y = -0.09;
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.345, 0.035, 6, 24), new THREE.MeshBasicMaterial({ color: 0xfff3a0 }));
    band.rotation.x = Math.PI / 2;
    body.add(top, bot, midTop, midBot, band);
    midGeom.dispose();
    body.rotation.z = 0.5;
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tex.capsuleGlow, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    glow.scale.set(1.8, 1.8, 1);
    group.add(glow, body);
    const shadow = decal(0.9, 0.6, this.tex.shadow, { order: 3, opacity: 0.6 });
    const cap = {
      t: 0,
      mesh: group,
      body,
      colorMat,
      glow,
      shadow,
      colorIndex: 0,
      // ROM: appears at the screen edge opposite to the penguin and drifts across with a bob
      side: playerXNorm < 0 ? 1 : -1,
      relD: 0,
      x: 0,
      h: 0,
      collected: false,
    };
    this.group.add(group, shadow);
    this.capsules.push(cap);
    return cap;
  }

  static capsulePose(c, t, laneHalf) {
    const T = 420; // ~7 s floating toward Penta
    const relD = 46 * (1 - t / T);
    const x = c.side * laneHalf * (0.95 - 1.9 * THREE.MathUtils.smoothstep(t, 0, T * 0.55)) + Math.sin(t * 0.045) * 0.6;
    const h = 2.45 + Math.sin(t * 0.11) * 0.25; // above Penta's head: jump to grab it
    return { relD, x, h };
  }

  cycleCapsuleColors() {
    for (const c of this.capsules) {
      c.colorIndex = (c.colorIndex + 1) % CAPSULE_COLORS.length;
      c.colorMat.color.setHex(CAPSULE_COLORS[c.colorIndex]);
      c.colorMat.emissive.setHex(CAPSULE_COLORS[c.colorIndex]);
    }
  }

  removeCapsule(c) {
    this.group.remove(c.mesh, c.shadow);
    this.capsules = this.capsules.filter((x) => x !== c);
  }

  // ------------------------------------------------------------ sparkles
  burst(localPos, count = 14, color = 0xfff2a0) {
    for (let i = 0; i < count; i++) {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
        map: this.tex.star, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      }));
      sprite.position.copy(localPos);
      const a = (i / count) * Math.PI * 2;
      const up = 0.5 + Math.random() * 0.8;
      this.sparkles.push({
        sprite,
        life: 0,
        max: 0.55 + Math.random() * 0.35,
        v: new THREE.Vector3(Math.cos(a) * (2 + Math.random() * 1.8), 2.4 * up + 1.2, Math.sin(a) * 1.4),
        size: 0.35 + Math.random() * 0.3,
      });
      this.group.add(sprite);
    }
  }

  // ------------------------------------------------------------ goal
  _buildGoal() {
    const g = new THREE.Group();
    g.name = 'GoalArch';
    const half = TRACK_CFG.roadHalf + 0.5;
    const postMat = new THREE.MeshLambertMaterial({ map: stripeTexture(), emissive: 0x330808, emissiveIntensity: 0.3 });
    const postGeom = new THREE.CylinderGeometry(0.22, 0.26, 6.2, 12);
    // banner canvas follows the arch width (≈ 31 px per metre, as with the old 16 m arch) so GOAL isn't stretched
    const bannerTex = bannerTexture(Math.round(((half * 2 + 0.2) * 512) / 16.4 / 4) * 4);
    for (const sx of [-1, 1]) {
      const post = new THREE.Mesh(postGeom, postMat);
      post.position.set(sx * half, 3.1, 0);
      g.add(post);
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.34, 14, 10), new THREE.MeshLambertMaterial({ color: 0xffd640, emissive: 0x664400, emissiveIntensity: 0.4 }));
      ball.position.set(sx * half, 6.45, 0);
      g.add(ball);
    }
    const banner = new THREE.Mesh(
      new THREE.BoxGeometry(half * 2 + 0.2, 1.5, 0.18),
      [
        new THREE.MeshLambertMaterial({ color: 0xb8141c }),
        new THREE.MeshLambertMaterial({ color: 0xb8141c }),
        new THREE.MeshLambertMaterial({ color: 0xb8141c }),
        new THREE.MeshLambertMaterial({ color: 0xb8141c }),
        new THREE.MeshLambertMaterial({ map: bannerTex, emissive: 0x401010, emissiveIntensity: 0.35 }),
        new THREE.MeshLambertMaterial({ map: bannerTex }),
      ]
    );
    banner.position.y = 5.35;
    g.add(banner);
    // pennant string
    const flagColors = [0xff3b3b, 0xffe14a, 0x3bd16f, 0x3ba7ff, 0xffffff];
    const flagGeom = new THREE.BufferGeometry();
    flagGeom.setAttribute('position', new THREE.Float32BufferAttribute([-0.22, 0, 0, 0.22, 0, 0, 0, -0.45, 0], 3));
    flagGeom.computeVertexNormals();
    const nFlags = Math.max(15, Math.round(half * 2 / 1.1));
    for (let i = 0; i < nFlags; i++) {
      const t = i / (nFlags - 1);
      const x = -half + t * half * 2;
      const y = 4.45 - Math.sin(t * Math.PI) * 0.5;
      const flag = new THREE.Mesh(flagGeom, new THREE.MeshBasicMaterial({ color: flagColors[i % flagColors.length], side: THREE.DoubleSide }));
      flag.position.set(x, y, 0.05);
      g.add(flag);
    }
    const checker = decal(TRACK_CFG.roadHalf * 2, 1.8, checkerTexture(Math.round(TRACK_CFG.roadHalf * 2 / 0.95)), { order: 2 });
    checker.position.y = 0.03;
    g.add(checker);
    warpToRoad(g, 0); // posts, banner and checker line follow the concave road
    this.goal = g;
    this.goalS = this.track.sAtDist(this.stage.endOfStage.goalDist);
    this.group.add(g);
  }

  // ------------------------------------------------------------ per-frame visuals
  /**
   * @param playerS   interpolated player track position (m)
   * @param frame     player track frame
   * @param tickF     fractional tick clock (for animation)
   * @param dt        frame dt (s)
   */
  render(playerS, frame, tickF, dt) {
    const L = this.laneHalf;
    // obstacles
    for (const o of this.objects) {
      const rel = o.s - playerS;
      const vis = rel > -14 && rel < 230;
      o.mesh.visible = vis;
      if (!vis) continue;
      this.place(o.mesh, o.s, 0, frame);
      // pop-in from the horizon (the ROM draws them from step 1 = horizon row)
      const age = Math.max(0, tickF - o.spawnTick);
      const k = THREE.MathUtils.smoothstep(age, 0, 14);
      o.holder.scale.set(0.6 + 0.4 * k, 1, 0.6 + 0.4 * k);
      if (o.glow) {
        // same pulse as the old ring (0.45–0.8), now shaped like the trench
        const pulse = 0.45 + 0.35 * Math.sin(tickF * 0.12);
        o.glow.material.opacity = pulse;
        if (o.glowInner) o.glowInner.material.opacity = pulse * 0.7;
      }
    }

    // fish
    for (const f of this.fish) {
      const p = StageObjects.fishPose(f, f.tFrac ?? f.t, L);
      f.relD = p.relD; f.x = p.x; f.h = p.h;
      const s = playerS + p.relD;
      if (f.mesh) {
        this.place(f.mesh, s, p.x, frame, p.h);
        // heading: toward the camera (+Z local), turned sideways so the MSX side profile reads, pitched along the arc
        const p2 = StageObjects.fishPose(f, (f.tFrac ?? f.t) + 1, L);
        const vy = p2.h - p.h;
        const vz = -(p2.relD - p.relD);
        const vx = p2.x - p.x;
        const yaw = Math.atan2(vx * 6, vz) * 0.4 + f.dir * 1.15;
        f.mesh.rotateY(yaw);
        f.mesh.rotateX(-Math.atan2(vy, Math.hypot(vz, vx)) * 1.2);
        const tt = (f.tFrac ?? f.t) / 60;
        const J = f.joints;
        if (J.TailPivot) J.TailPivot.rotation.y = Math.sin(tt * Math.PI * 2 * 19 + f.seed) * 0.7;
        if (J.Fin_L_Pivot) J.Fin_L_Pivot.rotation.y = 0.35 + Math.sin(tt * Math.PI * 2 * 14 + f.seed) * 0.55;
        if (J.Fin_R_Pivot) J.Fin_R_Pivot.rotation.y = -0.35 - Math.sin(tt * Math.PI * 2 * 14 + f.seed + 1) * 0.55;
        if (J.BodyPivot) {
          J.BodyPivot.rotation.z = Math.sin(tt * Math.PI * 2 * 4.5 + f.seed) * 0.55;
          J.BodyPivot.rotation.y = Math.sin(tt * Math.PI * 2 * 9 + f.seed) * 0.28;
          J.BodyPivot.rotation.x = Math.sin(tt * Math.PI * 2 * 6) * 0.12;
        }
        // emerge from the crater
        const grow = THREE.MathUtils.smoothstep(f.tFrac ?? f.t, 0, 6);
        f.model.scale.setScalar(FISH_SCALE * (0.4 + 0.6 * grow));
      }
      this.place(f.shadow, s, p.x, frame, 0.035);
      const air = THREE.MathUtils.clamp(p.h / 3.5, 0, 1);
      f.shadow.scale.setScalar(1.1 - air * 0.5);
      f.shadow.material.opacity = 0.8 - air * 0.45;
    }

    // capsules
    for (const c of this.capsules) {
      const p = StageObjects.capsulePose(c, c.tFrac ?? c.t, L);
      c.relD = p.relD; c.x = p.x; c.h = p.h;
      const s = playerS + p.relD;
      this.place(c.mesh, s, p.x, frame, p.h);
      c.body.rotation.y = tickF * 0.12;
      c.glow.material.opacity = 0.6 + 0.3 * Math.sin(tickF * 0.2);
      this.place(c.shadow, s, p.x, frame, 0.035);
    }

    // goal arch
    const relGoal = this.goalS - playerS;
    this.goal.visible = relGoal > -20 && relGoal < 240;
    if (this.goal.visible) this.place(this.goal, this.goalS, 0, frame);

    // sparkles (already in local space around Penta)
    for (const sp of this.sparkles) {
      sp.life += dt;
      sp.v.y -= 6 * dt;
      sp.sprite.position.addScaledVector(sp.v, dt);
      const k = sp.life / sp.max;
      sp.sprite.material.opacity = Math.max(0, 1 - k);
      const sz = sp.size * (1 + k * 0.6);
      sp.sprite.scale.set(sz, sz, 1);
      sp.sprite.material.rotation += dt * 4;
    }
    const dead = this.sparkles.filter((sp) => sp.life >= sp.max);
    for (const sp of dead) this.group.remove(sp.sprite);
    if (dead.length) this.sparkles = this.sparkles.filter((sp) => sp.life < sp.max);
  }
}
