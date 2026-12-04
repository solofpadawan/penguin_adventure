import * as THREE from 'three';
import { buildItem, animateItem, ITEM_IDS } from './ShopItems.js';
import { ShopKeeper } from './ShopKeeper.js';
import { loadIceMaps, iceMaterial } from './IceMaterial.js';
import { makeShopLadder } from './Ladder.js';

/*
 * ShopGrotto — the Stage 1 barter room (ROM rooms 3 and 4) as a compact 3D ice grotto with a locked mid-shot camera.
 *   keeper behind a curved ice counter · 5 items on ice pedestals with their fish price on the counter front ·
 *   END sign by the exit ladder · Penta in the foreground facing the counter · a non-interactive slot cabinet.
 * Own scene + camera; main.js renders it instead of the road while Penta is inside, and moves Penta's root in/out.
 */

const KEEPER_POS = new THREE.Vector3(0, 0, -2.5);
// Shallow, large-radius arc facing the camera, centred on the keeper (midpoint at the keeper's x).
// A flatter front keeps items side-by-side (no depth stacking) with generous even spacing.
const COUNTER_POS = new THREE.Vector3(0, 0, -4.85);
const COUNTER = {
  ri: 3.95, ro: 4.65, h: 0.92,
  a0: THREE.MathUtils.degToRad(-16), // left cheek: visible gap to the slot machine
  a1: THREE.MathUtils.degToRad(16),  // right end stays on the front, short of the ladder
};
// 6° at r≈4.5 m ≈ 0.47 m between centres, symmetric about the keeper
const ANGLES = [-12, -6, 0, 6, 12].map((d) => THREE.MathUtils.degToRad(d));
export const PENTA_SPOT = new THREE.Vector3(1.42, 0, 1.62);
export const PENTA_SCALE = 0.70; // lower-right foreground, off the price plaques and the caption
export const LADDER_SPOT = new THREE.Vector3(2.55, 0, 0.45);
export const END_SPOT = new THREE.Vector3(); // filled in _buildEndSign once the board is on the ladder

function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

function noise3(x, y, z) {
  return Math.sin(x * 1.7 + y * 2.3) * Math.cos(z * 1.9 - x * 0.7) + 0.5 * Math.sin(x * 3.9 + z * 4.1 + y * 1.3) + 0.25 * Math.sin((x - y + z) * 8.3);
}

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function drawFish(x, cx, cy, s, color) {
  x.save();
  x.translate(cx, cy);
  x.scale(s, s);
  x.fillStyle = color;
  x.beginPath();
  x.ellipse(0, 0, 18, 9, 0, 0, Math.PI * 2);
  x.fill();
  x.beginPath();
  x.moveTo(14, 0); x.lineTo(28, -10); x.lineTo(28, 10); x.closePath();
  x.fill();
  x.fillStyle = '#10213a';
  x.beginPath(); x.arc(-9, -2, 2.4, 0, Math.PI * 2); x.fill();
  x.restore();
}

export class ShopGrotto {
  constructor({ mobile = false } = {}) {
    this.mobile = mobile;
    const hi = !mobile;
    this.hi = hi;
    const q = hi ? 'high' : 'low';
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x06142a);
    this.scene.fog = new THREE.Fog(0x0a2140, 7, 15);
    this.camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 60);
    this.camPos = new THREE.Vector3(0.0, 3.12, 6.35);
    this.camLook = new THREE.Vector3(0.12, 1.02, -0.95);
    this.time = 0;
    this.cursor = 0;
    this.type = 'good';
    this.owned = {};
    this.refuseT = new Array(5).fill(-1);
    this.flyT = new Array(5).fill(-1);
    this._buildLights();
    this._buildCave(hi);
    this._buildCounter(hi);
    this._buildItems(q);
    this._buildLadder();
    this._buildEndSign();
    this._buildSlot(hi);
    this._buildCursor();
    this.keeper = new ShopKeeper({ quality: q });
    this.keeper.root.position.copy(KEEPER_POS).add(new THREE.Vector3(0, 0, -0.62));
    this.keeper.root.scale.setScalar(1.08); // a little behind the counter so the middle item does not sit on his chest
    this.scene.add(this.keeper.root);
    this.penta = null;
    this.iceReady = loadIceMaps().then((maps) => this._applyIceMaps(maps)).catch((e) => console.warn('[shop ice]', e));
  }

  _applyIceMaps(maps) {
    const ice = (opts) => iceMaterial(maps, opts);
    if (this.floorMesh) this.floorMesh.material = ice({ color: 0xb9d0e0, rx: 6, ry: 6, roughness: 0.55, clearcoat: 0.14, envMapIntensity: 0.7 });
    if (this.domeMesh) {
      this.domeMesh.material = ice({ color: 0xc5d8ee, rx: 4, ry: 2, roughness: 0.4, clearcoat: 0.28, side: THREE.BackSide });
    }
    if (this.icicles) this.icicles.material = ice({ color: 0xd4e8fb, rx: 1.4, ry: 2.2, clearcoat: 0.5, roughness: 0.28 });
    if (this.crystalMeshes) {
      const a = ice({ color: 0xc8e6f8, rx: 1.6, ry: 1.6, clearcoat: 0.45, roughness: 0.3 });
      const b = ice({ color: 0xd4d0f0, rx: 1.6, ry: 1.6, clearcoat: 0.45, roughness: 0.3 });
      this.crystalMeshes.forEach((m, i) => { m.material = i & 1 ? b : a; });
    }
    if (this.holeRim) this.holeRim.material = ice({ color: 0xd4e8fb, rx: 1.2, ry: 1.2, roughness: 0.36 });
    if (this.counterBody) this.counterBody.material = ice({ color: 0xd4e8fb, rx: 2.4, ry: 1.6, clearcoat: 0.4, roughness: 0.34 });
    if (this.counterTop) this.counterTop.material = ice({ color: 0xdceefc, rx: 2.4, ry: 1.6, clearcoat: 0.42, roughness: 0.32 });
    if (this.counterBase) this.counterBase.material = ice({ color: 0xd8eefc, rx: 2.4, ry: 1.2, roughness: 0.44, clearcoat: 0.28 });
    if (this.pedestals) {
      const ped = ice({ color: 0xd4e8fb, rx: 1.5, ry: 1.2, clearcoat: 0.4, roughness: 0.34 });
      const cap = ice({ color: 0xdceefc, rx: 1.2, ry: 1.2, clearcoat: 0.4, roughness: 0.32 });
      for (const p of this.pedestals) p.material = ped;
      for (const c of this.caps) c.material = cap;
    }
  }

  // ---------------------------------------------------------------- build
  _buildLights() {
    const S = this.scene;
    this.hemi = new THREE.HemisphereLight(0xa8dcff, 0x1a2a48, 0.7);
    S.add(this.hemi);
    // cold daylight through the entrance hole in the ceiling (shadow caster)
    const key = new THREE.DirectionalLight(0xe4f4ff, 0.85);
    key.position.set(2.6, 9, 4.2);
    key.target.position.set(0, 0.6, -1.0);
    key.castShadow = true;
    key.shadow.mapSize.set(this.hi ? 2048 : 1024, this.hi ? 2048 : 1024);
    Object.assign(key.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 1, far: 20 });
    key.shadow.bias = -0.0005;
    key.shadow.normalBias = 0.02;
    key.shadow.radius = 4;
    S.add(key, key.target);
    this.key = key;
    // warm fill that used to come from the hanging lantern (mesh removed; light stays in the same place)
    this.lantern = new THREE.PointLight(0xffa24f, 5.2, 9, 1.6);
    this.lantern.position.set(-1.45, 2.35, -1.9);
    S.add(this.lantern);
    // cool rim from the back wall (separates keeper and items from the ice)
    const rim = new THREE.PointLight(0x5fb8ff, 7.5, 12, 1.4);
    rim.position.set(0.5, 3.2, -5.2);
    S.add(rim);
    // ice glow under the counter
    this.counterGlow = new THREE.PointLight(0x6fe0ff, 0.7, 4, 2);
    this.counterGlow.position.set(0, 0.35, -0.2);
    S.add(this.counterGlow);
    // item spotlight follows the cursor
    this.itemSpot = new THREE.SpotLight(0xfff6e0, 14, 6, 0.32, 0.6, 1.5);
    this.itemSpot.position.set(0, 4.3, 0.4);
    S.add(this.itemSpot, this.itemSpot.target);
  }

  _buildCave(hi) {
    const S = this.scene;
    const rand = rng(7);
    // dome: displaced sphere, faceted ice
    const dome = new THREE.SphereGeometry(8, hi ? 96 : 48, hi ? 64 : 32, 0, Math.PI * 2, 0, Math.PI * 0.56);
    const p = dome.attributes.position, v = new THREE.Vector3();
    const col = [];
    const deep = new THREE.Color(0x1d4f8f), mid = new THREE.Color(0x5aa6dc), pale = new THREE.Color(0xc9f1ff), tmp = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const n = noise3(v.x * 0.5, v.y * 0.5, v.z * 0.5);
      v.multiplyScalar(1 + 0.07 * n);
      v.y *= 0.72;
      p.setXYZ(i, v.x, v.y, v.z);
      const h = THREE.MathUtils.clamp(v.y / 5.5, 0, 1);
      tmp.copy(deep).lerp(mid, Math.min(1, h * 1.6)).lerp(pale, Math.max(0, h - 0.45) * 1.4);
      tmp.offsetHSL(0, 0, (n * 0.04) + (rand() - 0.5) * 0.04);
      col.push(tmp.r, tmp.g, tmp.b);
    }
    dome.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    const domeG = dome.toNonIndexed();
    domeG.computeVertexNormals();
    const domeMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.22, metalness: 0.05, side: THREE.BackSide, flatShading: true, envMapIntensity: 0.9, emissive: 0x0b2a52, emissiveIntensity: 0.55 });
    const domeMesh = new THREE.Mesh(domeG, domeMat);
    domeMesh.receiveShadow = true;
    S.add(domeMesh);
    this.domeMesh = domeMesh;
    // floor: packed snow / ice, slightly uneven, vertex-coloured
    const floor = new THREE.CircleGeometry(8.2, hi ? 96 : 48, 0, Math.PI * 2);
    floor.rotateX(-Math.PI / 2);
    const fp = floor.attributes.position, fc = [];
    const snow = new THREE.Color(0xe8f6ff), iceBlue = new THREE.Color(0x9fd2ee);
    for (let i = 0; i < fp.count; i++) {
      v.fromBufferAttribute(fp, i);
      const n = noise3(v.x * 0.8, 0, v.z * 0.8);
      const r = Math.hypot(v.x, v.z);
      fp.setY(i, 0.03 * n + Math.max(0, r - 5.5) * 0.12);
      tmp.copy(snow).lerp(iceBlue, 0.35 + 0.25 * n);
      fc.push(tmp.r, tmp.g, tmp.b);
    }
    floor.setAttribute('color', new THREE.Float32BufferAttribute(fc, 3));
    floor.computeVertexNormals();
    const floorMesh = new THREE.Mesh(floor, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0, envMapIntensity: 0.5 }));
    floorMesh.receiveShadow = true;
    S.add(floorMesh);
    this.floorMesh = floorMesh;
    // icicles (instanced)
    const n = hi ? 90 : 40;
    const ic = new THREE.ConeGeometry(0.09, 1, 7);
    ic.translate(0, -0.5, 0);
    const icMat = new THREE.MeshPhysicalMaterial({ color: 0xcdf2ff, roughness: 0.08, metalness: 0, transparent: true, opacity: 0.85, clearcoat: 1, envMapIntensity: 1.4 });
    const icicles = new THREE.InstancedMesh(ic, icMat, n);
    const mtx = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      const a = rand() * Math.PI * 2, r = 2.2 + rand() * 5.2;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (Math.hypot(x - 1.3, z - 2.3) < 1.3) { i--; continue; } // keep the entrance hole clear
      const y = 5.75 * Math.sqrt(Math.max(0, 1 - (r / 8.3) ** 2)) * 1.0 + 0.1;
      const len = 0.35 + rand() * (r < 5 ? 1.1 : 0.7);
      sc.set(0.6 + rand() * 0.8, len, 0.6 + rand() * 0.8);
      q.setFromEuler(new THREE.Euler((rand() - 0.5) * 0.15, 0, (rand() - 0.5) * 0.15));
      mtx.compose(new THREE.Vector3(x, y, z), q, sc);
      icicles.setMatrixAt(i, mtx);
    }
    icicles.castShadow = false;
    S.add(icicles);
    this.icicles = icicles;
    // crystal clusters glowing around the walls
    const crystalGeo = new THREE.OctahedronGeometry(1, 0);
    crystalGeo.scale(0.18, 1, 0.18);
    const cMats = [
      new THREE.MeshPhysicalMaterial({ color: 0x8fe6ff, emissive: 0x2bb8ff, emissiveIntensity: 0.9, roughness: 0.1, clearcoat: 1, transparent: true, opacity: 0.9 }),
      new THREE.MeshPhysicalMaterial({ color: 0xc9b5ff, emissive: 0x7a52ff, emissiveIntensity: 0.7, roughness: 0.1, clearcoat: 1, transparent: true, opacity: 0.9 }),
    ];
    const spots = [[-4.6, -2.4], [-5.2, 0.6], [4.8, -2.0], [5.4, 0.9], [-2.6, -5.0], [2.9, -5.1], [-3.8, 2.9], [0.1, -5.7]];
    this.crystalMeshes = [];
    for (const [x, z] of spots) {
      const g = new THREE.Group();
      const k = 3 + Math.floor(rand() * 4);
      for (let i = 0; i < k; i++) {
        const c = new THREE.Mesh(crystalGeo, cMats[(i + Math.round(x)) & 1 ? 1 : 0]);
        this.crystalMeshes.push(c);
        const s = 0.35 + rand() * 0.6;
        c.scale.set(s, s * (0.8 + rand() * 0.9), s);
        c.position.set((rand() - 0.5) * 0.6, c.scale.y * 0.45, (rand() - 0.5) * 0.6);
        c.rotation.set((rand() - 0.5) * 0.7, rand() * 3, (rand() - 0.5) * 0.7);
        g.add(c);
      }
      g.position.set(x, 0, z);
      S.add(g);
    }
    // entrance hole: bright opening + light shaft
    const holeMat = new THREE.MeshBasicMaterial({ color: 0xf2fbff, fog: false });
    const hole = new THREE.Mesh(new THREE.CircleGeometry(0.85, 40), holeMat);
    hole.rotation.x = Math.PI / 2;
    hole.position.set(1.3, 5.05, 2.3);
    S.add(hole);
    const rimG = new THREE.TorusGeometry(0.88, 0.16, 10, 40);
    rimG.rotateX(Math.PI / 2);
    const rimMesh = new THREE.Mesh(rimG, new THREE.MeshStandardMaterial({ color: 0xbfe6ff, roughness: 0.3 }));
    rimMesh.position.copy(hole.position);
    S.add(rimMesh);
    this.holeRim = rimMesh;
    const shaftGeo = new THREE.CylinderGeometry(0.8, 1.35, 5.0, 32, 1, true);
    shaftGeo.translate(0, -2.5, 0);
    const shaftMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
      uniforms: { uTime: { value: 0 } },
      vertexShader: 'varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ vUv=uv; vec4 mv=modelViewMatrix*vec4(position,1.); vN=normalize(normalMatrix*normal); vV=normalize(-mv.xyz); gl_Position=projectionMatrix*mv; }',
      fragmentShader: 'uniform float uTime; varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ float edge=pow(abs(dot(vN,vV)),1.6); float fade=smoothstep(0.,0.9,vUv.y); float rays=0.75+0.25*sin(vUv.x*40.+uTime*0.6)*sin(vUv.x*17.-uTime*0.4); gl_FragColor=vec4(vec3(0.75,0.9,1.)*edge*fade*rays*0.16,1.); }',
    });
    this.shaft = new THREE.Mesh(shaftGeo, shaftMat);
    this.shaft.position.copy(hole.position);
    S.add(this.shaft);
    // a few snow flakes drifting down the shaft
    const fl = hi ? 160 : 60;
    const fg = new THREE.BufferGeometry();
    const fpos = new Float32Array(fl * 3);
    for (let i = 0; i < fl; i++) {
      fpos[i * 3] = 1.3 + (rand() - 0.5) * 2.0;
      fpos[i * 3 + 1] = rand() * 5;
      fpos[i * 3 + 2] = 2.3 + (rand() - 0.5) * 2.0;
    }
    fg.setAttribute('position', new THREE.BufferAttribute(fpos, 3));
    this.flakes = new THREE.Points(fg, new THREE.PointsMaterial({ color: 0xffffff, size: 0.045, transparent: true, opacity: 0.85, depthWrite: false }));
    S.add(this.flakes);
    // hanging lantern mesh removed (Saulo); the warm point light `this.lantern` stays so the grotto does not go darker
  }

  _iceMaterial(tint = 0xbfe9ff) {
    if (this.hi) {
      return new THREE.MeshPhysicalMaterial({
        color: tint, roughness: 0.1, metalness: 0, transmission: 0.55, thickness: 0.8, ior: 1.31,
        attenuationColor: new THREE.Color(0x4fb4ff), attenuationDistance: 1.6, clearcoat: 1, clearcoatRoughness: 0.06,
        envMapIntensity: 1.3, specularIntensity: 1,
      });
    }
    return new THREE.MeshPhysicalMaterial({ color: tint, roughness: 0.12, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.1, transparent: true, opacity: 0.9, envMapIntensity: 1.3 });
  }

  _sector(ri, ro, a0, a1, depth, bevel) {
    const s = new THREE.Shape();
    const N = 48;
    for (let i = 0; i <= N; i++) {
      const a = a0 + (a1 - a0) * (i / N);
      const x = Math.sin(a) * ro, y = -Math.cos(a) * ro;
      if (i === 0) s.moveTo(x, y); else s.lineTo(x, y);
    }
    for (let i = N; i >= 0; i--) {
      const a = a0 + (a1 - a0) * (i / N);
      s.lineTo(Math.sin(a) * ri, -Math.cos(a) * ri);
    }
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: this.hi ? 4 : 2, curveSegments: 8 });
    g.rotateX(-Math.PI / 2);
    return g;
  }

  _buildCounter() {
    const S = this.scene;
    const C = COUNTER;
    const body = new THREE.Mesh(this._sector(C.ri + 0.05, C.ro - 0.05, C.a0, C.a1, C.h - 0.1, 0.05), this._iceMaterial(0xb6e6ff));
    body.position.copy(COUNTER_POS);
    body.castShadow = true;
    body.receiveShadow = true;
    S.add(body);
    this.counterBody = body;
    // frosted top slab
    const top = new THREE.Mesh(this._sector(C.ri - 0.02, C.ro + 0.05, C.a0 - 0.03, C.a1 + 0.03, 0.07, 0.025),
      new THREE.MeshPhysicalMaterial({ color: 0xeefaff, roughness: 0.35, clearcoat: 0.8, clearcoatRoughness: 0.2, sheen: 0.5, sheenColor: new THREE.Color(0xffffff) }));
    top.position.copy(COUNTER_POS).setY(C.h - 0.07);
    top.castShadow = true;
    top.receiveShadow = true;
    S.add(top);
    this.counterTop = top;
    // snow piled along the base
    const base = new THREE.Mesh(this._sector(C.ri, C.ro + 0.12, C.a0 - 0.05, C.a1 + 0.05, 0.06, 0.05), new THREE.MeshStandardMaterial({ color: 0xf1f9ff, roughness: 0.9 }));
    base.position.copy(COUNTER_POS);
    base.receiveShadow = true;
    S.add(base);
    this.counterBase = base;
  }

  _plaqueTexture(price, state = 'price') {
    return canvasTex(256, 96, (x, w, h) => {
      x.clearRect(0, 0, w, h);
      const r = 22;
      x.fillStyle = state === 'refuse' ? 'rgba(150,20,30,0.92)' : 'rgba(9,22,48,0.9)';
      x.strokeStyle = state === 'owned' ? '#7cf29a' : '#bfe8ff';
      x.lineWidth = 6;
      x.beginPath();
      x.roundRect(6, 6, w - 12, h - 12, r);
      x.fill();
      x.stroke();
      if (state === 'owned') {
        x.strokeStyle = '#7cf29a';
        x.lineWidth = 12;
        x.lineCap = 'round';
        x.beginPath(); x.moveTo(92, 50); x.lineTo(118, 72); x.lineTo(166, 24); x.stroke();
        return;
      }
      drawFish(x, 72, 48, 1.55, '#ff8a6a');
      x.fillStyle = '#ffffff';
      x.font = 'bold 60px "Courier New", monospace';
      x.textAlign = 'left';
      x.textBaseline = 'middle';
      x.fillText(String(price), 120, 52);
    });
  }

  _buildItems(q) {
    const S = this.scene;
    const C = COUNTER;
    const pedGeo = new THREE.CylinderGeometry(0.145, 0.18, 0.24, this.hi ? 10 : 8, 1);
    const pedMat = this._iceMaterial(0xd0f0ff);
    const capGeo = new THREE.CylinderGeometry(0.175, 0.175, 0.03, this.hi ? 10 : 8);
    const capMat = new THREE.MeshPhysicalMaterial({ color: 0xf4fcff, roughness: 0.3, clearcoat: 1 });
    this.slots = ITEM_IDS.map((id, i) => {
      const a = ANGLES[i];
      const rm = C.ro - 0.14; // near the front edge, clearly off the keeper
      const x = COUNTER_POS.x + Math.sin(a) * rm, z = COUNTER_POS.z + Math.cos(a) * rm;
      const ped = new THREE.Mesh(pedGeo, pedMat);
      ped.position.set(x, C.h + 0.12, z);
      ped.castShadow = ped.receiveShadow = true;
      S.add(ped);
      const cap = new THREE.Mesh(capGeo, capMat);
      cap.position.set(x, C.h + 0.25, z);
      cap.receiveShadow = true;
      S.add(cap);
      (this.pedestals || (this.pedestals = [])).push(ped);
      (this.caps || (this.caps = [])).push(cap);
      const holder = new THREE.Group();
      holder.position.set(x, C.h + 0.27, z);
      const model = buildItem(id, q);
      // the gun already sits on its plane at a display scale; the others get a modest shop boost
      model.scale.multiplyScalar(id === 'gun' ? 1.0 : 1.22);
      model.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.userData.mat0 = o.material; } });
      holder.add(model);
      S.add(holder);
      // price plaque on the counter front, facing out
      const plaqueMat = new THREE.MeshBasicMaterial({ map: this._plaqueTexture(0), transparent: true, toneMapped: false });
      const plaque = new THREE.Mesh(new THREE.PlaneGeometry(0.40, 0.18), plaqueMat);
      plaque.position.set(COUNTER_POS.x + Math.sin(a) * (C.ro + 0.035), C.h * 0.62, COUNTER_POS.z + Math.cos(a) * (C.ro + 0.035));
      // mostly face the camera, with a slight follow of the curve
      plaque.rotation.set(-0.18, a * 0.22, 0, 'YXZ');
      S.add(plaque);
      return { id, i, x, z, a, holder, model, plaque, price: 0, ped };
    });
    this.ghostMat = new THREE.MeshStandardMaterial({ color: 0x9fc4dc, roughness: 0.4, transparent: true, opacity: 0.22, depthWrite: false });
  }

  _buildLadder() {
    const g = makeShopLadder();
    g.position.copy(LADDER_SPOT);
    g.rotation.set(-0.08, -0.5, 0.04);
    this.scene.add(g);
    this.ladder = g;
  }

  _buildEndSign() {
    // SAIR/END is mounted on the ladder: centred between the rails, parented so it stays aligned
    // and parallel with the ladder. No separate post. Lowered ~12% of the previous height off the
    // ground (was 1.79 on the fifth rung) so it sits a bit lower, still readable next to the ladder.
    const RUNG_Y = 0.35 + 3.4 * 0.36; // 1.574 — ~12% below the fifth rung (1.79)
    const face = [
      new THREE.MeshStandardMaterial({ color: 0x9ad8f5, roughness: 0.2 }), new THREE.MeshStandardMaterial({ color: 0x9ad8f5, roughness: 0.2 }),
      new THREE.MeshStandardMaterial({ color: 0xc9eeff, roughness: 0.2 }), new THREE.MeshStandardMaterial({ color: 0x9ad8f5, roughness: 0.2 }),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35, emissive: 0xffffff, emissiveIntensity: 0.35 }), new THREE.MeshStandardMaterial({ color: 0x9ad8f5, roughness: 0.2 }),
    ];
    // ~30% larger than the first mounted size, still centred on the rung and parallel with the ladder
    this.endBoard = new THREE.Mesh(new THREE.BoxGeometry(0.73, 0.39, 0.055), face);
    this.endBoard.position.set(0, RUNG_Y, 0.09); // in front of the rung
    this.endBoard.castShadow = true;
    this.ladder.add(this.endBoard);
    this.endSign = this.endBoard;
    this.ladder.updateMatrixWorld(true);
    this.endBoard.getWorldPosition(END_SPOT);
  }

  setEndLabel(text) {
    const tex = canvasTex(256, 120, (x, w, h) => {
      const grd = x.createLinearGradient(0, 0, 0, h);
      grd.addColorStop(0, '#e9f8ff'); grd.addColorStop(1, '#a9dcf6');
      x.fillStyle = grd; x.fillRect(0, 0, w, h);
      x.strokeStyle = '#2a6aa8'; x.lineWidth = 8; x.strokeRect(6, 6, w - 12, h - 12);
      x.fillStyle = '#123a6a';
      x.font = 'bold 64px "Courier New", monospace';
      x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillText(text, w / 2 + 10, h / 2 + 4);
      // arrow up (ladder)
      x.beginPath(); x.moveTo(30, 78); x.lineTo(46, 46); x.lineTo(62, 78); x.closePath(); x.fill();
    });
    const face = this.endBoard.material[4];
    face.map = tex;
    face.emissiveMap = tex;
    face.needsUpdate = true;
  }

  _buildSlot(hi) {
    // non-interactive slot cabinet in the back-left corner (ROM slot machine: not playable in this build)
    const S = this.scene;
    const g = new THREE.Group();
    const red = new THREE.MeshPhysicalMaterial({ color: 0xc7202a, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.1 });
    const chrome = new THREE.MeshPhysicalMaterial({ color: 0xdfe6ee, metalness: 1, roughness: 0.18 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x15161c, roughness: 0.5 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.55, 0.7), red);
    body.position.y = 0.78;
    body.castShadow = body.receiveShadow = true;
    g.add(body);
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.95, 24, 1, false, 0, Math.PI), red);
    top.rotation.z = Math.PI / 2;
    top.rotation.y = Math.PI / 2;
    top.position.y = 1.55;
    top.castShadow = true;
    g.add(top);
    const panel = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.46, 0.05), dark);
    panel.position.set(0, 1.12, 0.35);
    g.add(panel);
    const reelTex = canvasTex(128, 512, (x, w, h) => {
      x.fillStyle = '#fffdf4'; x.fillRect(0, 0, w, h);
      const sy = ['7', '🐟', '♥', 'BAR', '🐟', '★', '♥', '7'];
      x.textAlign = 'center'; x.textBaseline = 'middle';
      sy.forEach((s, i) => { x.fillStyle = i % 2 ? '#d8262c' : '#1f5fbf'; x.font = s.length > 1 && s !== '🐟' ? 'bold 34px sans-serif' : 'bold 52px sans-serif'; x.fillText(s, w / 2, (i + 0.5) * (h / sy.length)); });
    });
    reelTex.wrapT = THREE.RepeatWrapping;
    this.reels = [];
    for (let i = 0; i < 3; i++) {
      const tex = reelTex.clone();
      tex.needsUpdate = true;
      tex.wrapT = THREE.RepeatWrapping;
      const reel = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.2, 24, 1, true), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.4 }));
      reel.rotation.z = Math.PI / 2;
      reel.position.set(-0.24 + i * 0.24, 1.12, 0.26);
      g.add(reel);
      this.reels.push(reel);
    }
    // glass front + chrome trim + lever
    g.add(new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.44, 0.02), new THREE.MeshPhysicalMaterial({ color: 0xffffff, transmission: hi ? 0.9 : 0, transparent: !hi, opacity: 0.25, roughness: 0.05 })).translateY(1.12).translateZ(0.385));
    const trim = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.06, 0.74), chrome);
    trim.position.y = 0.82;
    g.add(trim);
    const lever = new THREE.Group();
    lever.add(new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.6, 10), chrome).translateY(0.3));
    lever.add(new THREE.Mesh(new THREE.SphereGeometry(0.07, 16, 12), red).translateY(0.62));
    lever.position.set(0.52, 1.0, 0);
    lever.rotation.z = -0.15;
    g.add(lever);
    // marquee lights
    this.bulbs = [];
    for (let i = 0; i < 7; i++) {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), new THREE.MeshStandardMaterial({ color: 0xffe9a0, emissive: 0xffc040, emissiveIntensity: 1 }));
      const a = Math.PI * (i / 6);
      b.position.set(Math.cos(a) * 0.36, 1.55 + Math.sin(a) * 0.36, 0.36);
      g.add(b);
      this.bulbs.push(b);
    }
    // coin tray
    g.add(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.08, 0.16), chrome).translateY(0.45).translateZ(0.38));
    g.position.set(-2.55, 0, -0.15);
    g.rotation.y = 0.42;
    S.add(g);
    this.slot = g;
  }

  _buildCursor() {
    const S = this.scene;
    const ringGeo = new THREE.TorusGeometry(0.24, 0.018, 12, 48);
    ringGeo.rotateX(Math.PI / 2);
    this.ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xfff3a0, transparent: true, opacity: 0.9, toneMapped: false }));
    S.add(this.ring);
    const arrow = new THREE.Group();
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.2, 4), new THREE.MeshStandardMaterial({ color: 0xffe04a, emissive: 0xffb000, emissiveIntensity: 0.9, roughness: 0.3, metalness: 0.3 }));
    cone.rotation.x = Math.PI;
    arrow.add(cone);
    this.arrow = arrow;
    S.add(arrow);
  }

  // ---------------------------------------------------------------- state
  open({ type = 'good', owned = {}, prices = [], lang = 'pt-BR', endLabel = 'END' } = {}) {
    this.type = type;
    this.keeper.setVariant(type);
    this.setEndLabel(endLabel);
    this.refuseT.fill(-1);
    this.flyT.fill(-1);
    this.slots.forEach((s, i) => {
      s.price = prices[i];
      this.setOwned(i, !!owned[s.id], { silent: true });
      s.holder.visible = true;
      s.holder.position.set(s.x, COUNTER.h + 0.27, s.z);
      s.holder.scale.setScalar(1);
    });
    this.keeper.play('idle');
    this.cursor = 0;
  }

  setOwned(i, on, { silent = false } = {}) {
    const s = this.slots[i];
    s.owned = on;
    s.model.traverse((o) => { if (o.isMesh) o.material = on ? this.ghostMat : o.userData.mat0; });
    const old = s.plaque.material.map;
    s.plaque.material.map = this._plaqueTexture(s.price, on ? 'owned' : 'price');
    s.plaque.material.needsUpdate = true;
    if (old) old.dispose();
    if (on && !silent) this.flyT[i] = 0;
  }

  refuse(i) {
    this.refuseT[i] = 0;
    const s = this.slots[i];
    const old = s.plaque.material.map;
    s.plaque.material.map = this._plaqueTexture(s.price, 'refuse');
    s.plaque.material.needsUpdate = true;
    if (old) old.dispose();
  }

  setCursor(i) {
    this.cursor = i;
  }

  attachPenta(root) {
    this.penta = root;
    this.scene.add(root);
    root.scale.setScalar(PENTA_SCALE);
  }

  /** Screen position (0..1, y down) of a world point, for the HTML balloon. */
  project(v) {
    const p = v.clone().project(this.camera);
    return { x: (p.x + 1) / 2, y: (1 - p.y) / 2 };
  }

  keeperHead() {
    return new THREE.Vector3().setFromMatrixPosition(this.keeper.head.matrixWorld).add(new THREE.Vector3(0, 0.25, 0));
  }

  /** Ice-cave image-based lighting: blue gradient dome, white entrance hole, warm lantern patch (PMREM, built once). */
  buildEnv(renderer) {
    if (this.envMap) return this.envMap;
    const es = new THREE.Scene();
    const sph = new THREE.SphereGeometry(10, 48, 24);
    const col = [], p = sph.attributes.position, c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const h = (p.getY(i) / 10 + 1) / 2;
      c.setHex(0x0b2448).lerp(new THREE.Color(0x4f9fd8), Math.min(1, h * 1.3)).lerp(new THREE.Color(0xd8f4ff), Math.max(0, h - 0.6) * 2);
      col.push(c.r, c.g, c.b);
    }
    sph.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    es.add(new THREE.Mesh(sph, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
    const hole = new THREE.Mesh(new THREE.CircleGeometry(2.2, 32), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.0, 2.3, 2.6) }));
    hole.position.set(2, 9, 4); hole.lookAt(0, 0, 0);
    es.add(hole);
    const warm = new THREE.Mesh(new THREE.CircleGeometry(1.2, 24), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.2, 0.5) }));
    warm.position.set(-6, 3, -5); warm.lookAt(0, 0, 0);
    es.add(warm);
    const pm = new THREE.PMREMGenerator(renderer);
    this.envMap = pm.fromScene(es, 0.03).texture;
    pm.dispose();
    this.scene.environment = this.envMap;
    return this.envMap;
  }

  resize(w, h) {
    const aspect = w / Math.max(1, h);
    this.camera.aspect = aspect;
    // keep ±2.75 m visible at the counter/Penta depth on any aspect (portrait phones get a wider vertical fov)
    const dz = this.camPos.z - 0.6;
    const hHalf = Math.atan(2.85 / dz);
    const vfov = 2 * Math.atan(Math.tan(hHalf) / aspect);
    this.camera.fov = THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(vfov), 38, 66);
    // portrait: pull back a little and look slightly lower so the counter stays in frame
    const port = aspect < 1.25;
    this.camera.position.copy(this.camPos).add(new THREE.Vector3(0, port ? 0.35 : 0, port ? 0.6 : 0));
    this.camera.lookAt(this.camLook.x, this.camLook.y - (port ? 0.1 : 0), this.camLook.z);
    this.camera.updateProjectionMatrix();
  }

  update(dt) {
    this.time += dt;
    const t = this.time;
    this.keeper.update(dt, t);
    this.shaft.material.uniforms.uTime.value = t;
    // flakes drift
    const fp = this.flakes.geometry.attributes.position;
    for (let i = 0; i < fp.count; i++) {
      let y = fp.getY(i) - dt * (0.25 + (i % 7) * 0.05);
      if (y < 0) y += 5;
      fp.setY(i, y);
      fp.setX(i, fp.getX(i) + Math.sin(t * 0.8 + i) * dt * 0.05);
    }
    fp.needsUpdate = true;
    // keep the hidden lantern light's flicker, so losing the mesh does not flatten the warm bounce
    this.lantern.intensity = 5.2 * (0.92 + 0.08 * Math.sin(t * 13) * Math.sin(t * 7.1));
    // slot cabinet idle blink + slow reel drift
    this.bulbs.forEach((b, i) => { b.material.emissiveIntensity = ((Math.floor(t * 4) + i) % 2) ? 1.6 : 0.25; });
    this.reels.forEach((r, i) => { r.material.map.offset.y = (t * 0.03 * (i + 1)) % 1; });
    // items: slow turntable, selected one lifts and turns faster
    this.slots.forEach((s, i) => {
      const sel = this.cursor === i && !s.owned;
      const lift = sel ? 0.06 + Math.sin(t * 3) * 0.02 : 0;
      s.holder.rotation.y += dt * (s.owned ? 0.0 : sel ? 1.6 : 0.45);
      let sx = 0;
      if (this.refuseT[i] >= 0) {
        this.refuseT[i] += dt;
        const k = Math.max(0, 1 - this.refuseT[i] / 0.5);
        sx = Math.sin(this.refuseT[i] * 60) * 0.035 * k;
        if (this.refuseT[i] > 0.9) {
          this.refuseT[i] = -1;
          this.setOwned(i, s.owned, { silent: true });
        }
      }
      if (this.flyT[i] >= 0) {
        // bought: the real model hops up and spins, then settles back as a claimed ghost
        this.flyT[i] += dt;
        const u = Math.min(1, this.flyT[i] / 0.7);
        s.holder.position.y = COUNTER.h + 0.27 + Math.sin(u * Math.PI) * 0.55;
        s.holder.rotation.y += dt * 14 * (1 - u);
        s.holder.scale.setScalar(1 + Math.sin(u * Math.PI) * 0.35);
        if (u >= 1) this.flyT[i] = -1;
      } else {
        s.holder.position.y = COUNTER.h + 0.27 + lift;
      }
      s.holder.position.x = s.x + sx;
      animateItem(s.model, t, { active: sel });
    });
    // cursor ring + arrow
    const onEnd = this.cursor >= 5;
    let target;
    if (onEnd) target = END_SPOT.clone().add(new THREE.Vector3(0, 0.36, 0));
    else {
      const s = this.slots[this.cursor];
      target = new THREE.Vector3(s.x, COUNTER.h + 0.95, s.z);
      this.ring.position.set(s.x, COUNTER.h + 0.275, s.z);
    }
    this.ring.visible = !onEnd;
    this.ring.scale.setScalar(1 + Math.sin(t * 5) * 0.06);
    this.ring.material.opacity = 0.65 + 0.3 * Math.sin(t * 5);
    this.arrow.position.lerp(target.clone().add(new THREE.Vector3(0, Math.sin(t * 4) * 0.05, 0)), Math.min(1, dt * 14));
    this.arrow.rotation.y = t * 2;
    this.itemSpot.target.position.lerp(onEnd ? END_SPOT.clone() : new THREE.Vector3(target.x, COUNTER.h + 0.3, target.z), Math.min(1, dt * 10));
    this.itemSpot.position.set(this.itemSpot.target.position.x * 0.6, 4.3, this.itemSpot.target.position.z + 1.4);
    this.endBoard.material[4].emissiveIntensity = onEnd ? 0.75 + 0.25 * Math.sin(t * 6) : 0.3;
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

  /** 3D snapshots of each item for the HUD row (data URLs), rendered once with the same models. */
  snapshotIcons(renderer, size = 96) {
    const out = {};
    const scene = new THREE.Scene();
    scene.environment = this.scene.environment;
    scene.add(new THREE.HemisphereLight(0xffffff, 0x445566, 1.6));
    const d = new THREE.DirectionalLight(0xffffff, 2.4);
    d.position.set(1, 2, 3);
    scene.add(d);
    const cam = new THREE.PerspectiveCamera(30, 1, 0.05, 10);
    const rt = new THREE.WebGLRenderTarget(size, size, { samples: 4, colorSpace: THREE.SRGBColorSpace });
    const px = new Uint8Array(size * size * 4);
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const x = c.getContext('2d');
    const prevClear = renderer.getClearColor(new THREE.Color()), prevAlpha = renderer.getClearAlpha();
    for (const id of ITEM_IDS) {
      const m = buildItem(id, 'high');
      m.rotation.y = id === 'gun' ? 0.2 : id === 'feather' ? 0 : 0.5;
      scene.add(m);
      const box = new THREE.Box3().setFromObject(m);
      const ctr = box.getCenter(new THREE.Vector3());
      const r = box.getSize(new THREE.Vector3()).length() / 2;
      cam.position.set(ctr.x + r * 0.9, ctr.y + r * 1.4, ctr.z + r * 3.4);
      cam.lookAt(ctr);
      renderer.setRenderTarget(rt);
      renderer.setClearColor(0x000000, 0);
      renderer.clear();
      renderer.render(scene, cam);
      renderer.readRenderTargetPixels(rt, 0, 0, size, size, px);
      const img = x.createImageData(size, size);
      for (let yy = 0; yy < size; yy++) img.data.set(px.subarray((size - 1 - yy) * size * 4, (size - yy) * size * 4), yy * size * 4);
      x.putImageData(img, 0, 0);
      out[id] = c.toDataURL('image/png');
      scene.remove(m);
    }
    renderer.setRenderTarget(null);
    renderer.setClearColor(prevClear, prevAlpha);
    rt.dispose();
    return out;
  }
}
