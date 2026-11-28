import * as THREE from 'three';
import { GLTFLoader } from '../vendor/GLTFLoader.js';
import { TRACK_CFG, roadSurfaceY } from './config.js';
import { hash2 } from './utils.js';
import { worldToLocal, worldDirToLocal } from './Track.js';

/*
 * Realistic spruce forest (ref-realistic-forest.png):
 *  - assets/models/spruce.glb (built in Blender from CC0 Poly Haven fir twig/bark photo textures):
 *    two spruce variants, each = textured bark trunk + layered alpha-tested needle-bough cards.
 *  - every variant/side/part is one InstancedMesh, re-laid out each frame in the player's local frame.
 *  - right-side trees cast real shadows across the road (sun from +X); left side doesn't need to.
 *  - no backdrop wall: the jagged treetops sit directly against the sky.
 *  - undergrowth: young spruces + mossy boulders along the verges.
 */

const SPRUCE_URL = new URL('../assets/models/spruce.glb', import.meta.url).href;
const H = TRACK_CFG.roadHalf + TRACK_CFG.vergeWidth;

// side, lateral offset from road edge+verge (m), spacing (m), scale, variant mix, phase
// tall towering spruces (MSX: trees ≈ 5–7× Penta's height): base models are 9.5–12 m, rows scale them to ~14–26 m
const TREE_ROWS = [
  { side: -1, offset: H + 3.0, spacing: 3.6, scale: 1.45, phase: 0.0 },
  { side: -1, offset: H + 6.2, spacing: 4.2, scale: 1.65, phase: 1.7 },
  { side: -1, offset: H + 9.8, spacing: 4.8, scale: 1.85, phase: 0.6 },
  { side: -1, offset: H + 13.8, spacing: 5.4, scale: 2.0, phase: 2.9 },
  { side: 1, offset: H + 3.0, spacing: 3.6, scale: 1.45, phase: 1.2 },
  { side: 1, offset: H + 6.2, spacing: 4.2, scale: 1.65, phase: 0.3 },
  { side: 1, offset: H + 9.8, spacing: 4.8, scale: 1.85, phase: 2.2 },
  { side: 1, offset: H + 13.8, spacing: 5.4, scale: 2.0, phase: 0.9 },
];
// young spruces / bushes on the verge
const SAPLING_ROWS = [
  { side: -1, offset: H - 0.2, spacing: 6.5, scale: 0.16, phase: 2.0 },
  { side: 1, offset: H - 0.2, spacing: 6.5, scale: 0.16, phase: 4.5 },
  { side: -1, offset: H + 0.9, spacing: 9.0, scale: 0.3, phase: 0.5 },
  { side: 1, offset: H + 0.9, spacing: 9.0, scale: 0.3, phase: 6.0 },
];
const ROCK_ROWS = [
  { side: -1, offset: TRACK_CFG.roadHalf + 0.9, spacing: 7.0, scale: 1, phase: 1.0 },
  { side: 1, offset: TRACK_CFG.roadHalf + 0.9, spacing: 7.0, scale: 1, phase: 3.3 },
  { side: -1, offset: H + 0.4, spacing: 11.0, scale: 1.6, phase: 5.0 },
  { side: 1, offset: H + 0.4, spacing: 11.0, scale: 1.6, phase: 8.0 },
];

/** Card foliage looks flat with its face normals: point them outward from the trunk (+ up) for soft, round lighting. */
function rounderNormals(geometry) {
  const pos = geometry.getAttribute('position');
  const nrm = geometry.getAttribute('normal');
  geometry.computeBoundingBox();
  const top = geometry.boundingBox.max.y;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.set(pos.getX(i), 0, pos.getZ(i));
    const r = v.length();
    if (r < 1e-4) v.set(0, 1, 0);
    else v.multiplyScalar(1 / r);
    v.y = 0.45 + 0.4 * (pos.getY(i) / top);
    v.normalize();
    nrm.setXYZ(i, v.x, v.y, v.z);
  }
  nrm.needsUpdate = true;
}

function makeRockGeometry() {
  const g = new THREE.IcosahedronGeometry(0.5, 1);
  const pos = g.getAttribute('position');
  const colors = new Float32Array(pos.count * 3);
  const grey = new THREE.Color(0x8d8b84);
  const dark = new THREE.Color(0x5f5d57);
  const moss = new THREE.Color(0x5b7a2a);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n = Math.sin(x * 9.1 + z * 4.3) * 0.5 + Math.sin(y * 7.7 - x * 3.1) * 0.5;
    const k = 1 + 0.18 * n;
    pos.setXYZ(i, x * k * 1.25, Math.max(-0.12, y * k * 0.7), z * k);
    c.copy(dark).lerp(grey, 0.5 + 0.5 * n);
    if (y > 0.18 + 0.1 * n) c.lerp(moss, 0.75);
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  g.computeVertexNormals();
  return g;
}

export class Forest {
  constructor(track) {
    this.track = track;
    this.group = new THREE.Group();
    this.group.name = 'Forest';

    this._frame = track.createFrame();
    this._world = new THREE.Vector3();
    this._local = new THREE.Vector3();
    this._up = new THREE.Vector3();
    this._dummy = new THREE.Object3D();
    this._yAxis = new THREE.Vector3(0, 1, 0);
    this._scale = new THREE.Vector3(1, 1, 1);
    this._ao = 0;
    this._aoM = new THREE.Matrix4();
    this._aoP = new THREE.Vector3();
    this._aoQ = new THREE.Quaternion();
    this._aoS = new THREE.Vector3();

    this.variants = []; // [{ parts: [{ left: InstancedMesh, right: InstancedMesh }] }]
    this.maxPerSide = 520;

    this.rockMesh = new THREE.InstancedMesh(
      makeRockGeometry(),
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 }),
      220
    );
    this.rockMesh.frustumCulled = false;
    this.rockMesh.castShadow = true;
    this.rockMesh.receiveShadow = true;
    this.rockMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.group.add(this.rockMesh);

    // grounding AO: soft dark radial decals under trunks and boulders (cinematic only)
    const aoCanvas = document.createElement('canvas');
    aoCanvas.width = aoCanvas.height = 128;
    const actx = aoCanvas.getContext('2d');
    const grad = actx.createRadialGradient(64, 64, 4, 64, 64, 62);
    grad.addColorStop(0, 'rgba(0,0,0,0.85)');
    grad.addColorStop(0.45, 'rgba(0,0,0,0.45)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    actx.fillStyle = grad;
    actx.fillRect(0, 0, 128, 128);
    const aoTex = new THREE.CanvasTexture(aoCanvas);
    const aoGeom = new THREE.PlaneGeometry(1, 1);
    aoGeom.rotateX(-Math.PI / 2);
    this.aoMesh = new THREE.InstancedMesh(
      aoGeom,
      new THREE.MeshBasicMaterial({
        map: aoTex,
        color: 0x1a1006,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
      700
    );
    this.aoMesh.frustumCulled = false;
    this.aoMesh.renderOrder = 1;
    this.aoMesh.visible = false;
    this.aoMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.group.add(this.aoMesh);
    this.cinematic = false;

    this.ready = new Promise((resolve, reject) => {
      new GLTFLoader().load(
        SPRUCE_URL,
        (gltf) => {
          this._buildFromGltf(gltf.scene);
          resolve(this);
        },
        undefined,
        reject
      );
    });
  }

  _buildFromGltf(scene) {
    scene.updateMatrixWorld(true);
    for (const name of ['SpruceA', 'SpruceB']) {
      const root = scene.getObjectByName(name);
      if (!root) throw new Error(`spruce.glb sem o nó ${name}`);
      // keep the root's orientation (Blender Z-up → glTF Y-up), drop only its placement offset
      const rootPos = new THREE.Vector3().setFromMatrixPosition(root.matrixWorld);
      const inv = new THREE.Matrix4().makeTranslation(-rootPos.x, -rootPos.y, -rootPos.z);
      const parts = [];
      root.traverse((o) => {
        if (!o.isMesh) return;
        const geom = o.geometry.clone();
        // bake the mesh transform relative to the variant root (trunk base at the origin)
        geom.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
        const foliage = /Foliage/.test(o.name) || /Needles/.test(o.material.name);
        const src = o.material;
        let mat;
        if (foliage) {
          rounderNormals(geom);
          mat = new THREE.MeshStandardMaterial({
            map: src.map,
            alphaTest: 0.5,
            side: THREE.DoubleSide,
            roughness: 0.92,
            metalness: 0,
          });
          mat.color.setRGB(1.4, 1.5, 1.05); // lift the photo twig albedo toward sunlit spruce green
        } else {
          mat = new THREE.MeshStandardMaterial({ map: src.map, roughness: 1, metalness: 0, color: 0xc8b8a8 });
        }
        if (mat.map) {
          mat.map.colorSpace = THREE.SRGBColorSpace;
          mat.map.anisotropy = 8;
        }
        const make = (castShadow) => {
          const m = new THREE.InstancedMesh(geom, mat, this.maxPerSide);
          m.frustumCulled = false;
          m.castShadow = castShadow;
          m.receiveShadow = foliage;
          m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
          m.count = 0;
          this.group.add(m);
          return m;
        };
        // sun comes from +X: only the right-hand trees can throw shadows onto the road
        parts.push({ left: make(false), right: make(true) });
      });
      this.variants.push({ parts, counts: { left: 0, right: 0 } });
    }
    this.loaded = true;
  }

  setCinematic(on) {
    this.cinematic = !!on;
    this.aoMesh.visible = this.cinematic;
  }

  _pushAO(matrix, radius) {
    if (!this.cinematic || this._ao >= 700) return;
    this._aoM.copy(matrix);
    // keep position + orientation, replace the scale by a flat disc of the given radius
    this._aoM.decompose(this._aoP, this._aoQ, this._aoS);
    this._aoP.addScaledVector(this._up.set(0, 1, 0), 0.03);
    this._aoS.set(radius * 2, 1, radius * 2);
    this._aoM.compose(this._aoP, this._aoQ, this._aoS);
    this.aoMesh.setMatrixAt(this._ao++, this._aoM);
  }

  _place(s, lateral, scale, yaw, sink = 0) {
    const frame = this.track.getFrame(s, this._frame);
    this._world.copy(frame.position).addScaledVector(frame.right, lateral).addScaledVector(frame.up, roadSurfaceY(lateral) - sink); // sit on the dished ground
    worldToLocal(this._local, this._world, this._pf);
    worldDirToLocal(this._up, frame.up, this._pf);
    if (this._up.lengthSq() < 1e-8) this._up.set(0, 1, 0);
    else this._up.normalize();
    this._dummy.position.copy(this._local);
    this._dummy.quaternion.setFromUnitVectors(this._yAxis, this._up);
    this._dummy.rotateY(yaw);
    if (typeof scale === 'number') this._dummy.scale.setScalar(scale);
    else this._dummy.scale.copy(scale);
    this._dummy.updateMatrix();
    return this._dummy.matrix;
  }

  _pushTree(variantIndex, side, matrix) {
    const v = this.variants[variantIndex];
    const key = side > 0 ? 'right' : 'left';
    const i = v.counts[key];
    if (i >= this.maxPerSide) return;
    for (const p of v.parts) p[key].setMatrixAt(i, matrix);
    v.counts[key] = i + 1;
  }

  _rows(rows, salt, startS, endS, fn) {
    for (let rowIndex = 0; rowIndex < rows.length; rowIndex++) {
      const row = rows[rowIndex];
      const first = Math.floor((startS - row.phase) / row.spacing);
      const last = Math.ceil((endS - row.phase) / row.spacing);
      for (let i = first; i <= last; i++) {
        const s = i * row.spacing + row.phase;
        if (s < startS || s > endS) continue;
        fn(row, i, rowIndex + salt, s);
      }
    }
  }

  update(playerS, playerFrame) {
    this._pf = playerFrame;
    const startS = playerS - TRACK_CFG.backPad;
    const endS = playerS + TRACK_CFG.drawDistance;

    this._ao = 0;
    // rocks
    let rocks = 0;
    this._rows(ROCK_ROWS, 50, startS, endS, (row, i, r, s) => {
      if (hash2(i, r + 2) < 0.35 || rocks >= 220) return;
      const sc = row.scale * (0.35 + hash2(i, r + 5) * 0.75);
      const lat = row.side * (row.offset + (hash2(i, r + 7) - 0.3) * 0.9);
      const rm = this._place(s + (hash2(i, r + 9) - 0.5) * 2, lat, sc, hash2(i, r) * 6.28, 0.05 * sc);
      this.rockMesh.setMatrixAt(rocks++, rm);
      this._pushAO(rm, sc * 0.95);
    });
    this.rockMesh.count = rocks;
    this.rockMesh.instanceMatrix.needsUpdate = true;

    if (!this.loaded) return;
    for (const v of this.variants) v.counts.left = v.counts.right = 0;

    this._rows(TREE_ROWS, 0, startS, endS, (row, i, r, s) => {
      const jitter = (hash2(i, r) - 0.5) * 1.6;
      const along = (hash2(i, r + 17) - 0.5) * row.spacing * 0.5;
      const k = row.scale * (0.78 + hash2(i, r + 3) * 0.45);
      // tall and slender like real spruces: height grows more than the bough spread
      this._scale.set(k * 0.62, k, k * 0.62);
      const yaw = hash2(i, r + 9) * Math.PI * 2;
      const variant = hash2(i, r + 21) > 0.5 ? 1 : 0;
      const tm = this._place(s + along, row.side * (row.offset + jitter), this._scale, yaw);
      this._pushTree(variant, row.side, tm);
      if (r < 2 || (r >= 4 && r < 6)) this._pushAO(tm, 2.4 * k);
    });
    this._rows(SAPLING_ROWS, 30, startS, endS, (row, i, r, s) => {
      if (hash2(i, r + 1) < 0.3) return;
      const scale = row.scale * (0.7 + hash2(i, r + 3) * 0.7);
      const jitter = (hash2(i, r) - 0.5) * 0.8;
      this._pushTree(1, row.side, this._place(s + (hash2(i, r + 4) - 0.5) * 3, row.side * (row.offset + jitter), scale, hash2(i, r + 9) * 6.28));
    });

    this.aoMesh.count = this._ao;
    this.aoMesh.instanceMatrix.needsUpdate = true;
    for (const v of this.variants) {
      for (const p of v.parts) {
        p.left.count = v.counts.left;
        p.right.count = v.counts.right;
        p.left.instanceMatrix.needsUpdate = true;
        p.right.instanceMatrix.needsUpdate = true;
      }
    }
  }
}
