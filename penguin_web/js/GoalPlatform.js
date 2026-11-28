import * as THREE from 'three';
import { GLTFLoader } from '../vendor/GLTFLoader.js';
import { MeshoptDecoder } from '../vendor/meshopt_decoder.module.js';

/*
 * PAM-34 — the two statues are now Saulo's own marble winged-penguin model (assets/models/winged_penguin_statue.glb:
 * 120k triangles, 2048 webp textures, meshopt-compressed, decoder bundled in vendor/). It is loaded ONCE; the second statue
 * is a mirrored clone sharing geometry + materials. The procedural statue below (makeStatue) stays only as a fallback
 * if the model fails to load. The platform marble is tuned to the model's look (cool grey stone, dark crack-like veins).
 *
 * PAM-31/33 — the Stage 1 goal piece (MSX finish scene, E0A5 = 2): ONE low hexagonal platform with TWO winged penguin
 * statues facing each other, Penta stopping between them. PAM-33 remakes both in polished marble (light grey stone, darker
 * grey veins, thin gold/brown veins, glossy clearcoat) — the texture is generated procedurally on a canvas (periodic fbm
 * ridge noise, no external assets) and mapped triplanar in object space, so no UVs are needed.
 *
 * ONE statue is modelled (makeStatue); the second is a mirrored clone sharing its geometry and materials
 * (parent scale.x = -1). Chubby sitting penguin: rounded head, slot eyes under a heavy brow, wide duck-like bill (a little
 * open), V marking on the belly, short flippers, big feet with thick toes on a low plinth, and a big fan of layered curved
 * feathers rising behind and above the body.
 *
 * Local frame (like every placed object): +x = left, +z = towards the player/camera, y up, origin at the platform centre.
 */

export const GOAL_PLATFORM = {
  // PAM-36: a low, wide, shallow flattened hexagon — only a little larger than the two statue
  // bases plus Penta between them, matching the MSX finish platform (stacked thin ledges).
  centerOffset: 6.5, // metres past the goal line (DIST 0) to the platform centre
  // PAM-36c: a little past the geometric centre (towards the back, −z) so Penta
  // reads as standing in the middle between the statues, with a clear margin of
  // top in front of his feet (the follow camera looks down the road).
  stopBias: 0.18,
  halfWidth: 4.95, // outer (bottom ledge) x extent of the hexagon points
  halfDepth: 1.82, // outer z half-depth of the flat front/back edges
  topHalfWidth: 4.32, // walking surface (goalLift / statue sit here)
  topHalfDepth: 1.36,
  height: 0.42, // top surface above the road (PAM-36b: ledges ~2× thicker, 0.42 m total)
  statueX: 3.05, // one modest Penta-width of floor on each side of Penta (plinth inward ~1.33)
  frontEdge: 1.82,
};

// ---------------------------------------------------------------------------------------------- marble texture
function hash2(x, y, seed) {
  let h = (x * 374761393 + y * 668265263 + seed * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}

/** Periodic value noise: `period` lattice cells wrap around, so the finished texture tiles seamlessly. */
function pnoise(u, v, period, seed) {
  const x = u * period;
  const y = v * period;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const x0 = ((ix % period) + period) % period;
  const y0 = ((iy % period) + period) % period;
  const x1 = (x0 + 1) % period;
  const y1 = (y0 + 1) % period;
  const a = hash2(x0, y0, seed);
  const b = hash2(x1, y0, seed);
  const c = hash2(x0, y1, seed);
  const d = hash2(x1, y1, seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

function fbm(u, v, base, oct, seed) {
  let s = 0;
  let amp = 0.5;
  let norm = 0;
  let per = base;
  for (let i = 0; i < oct; i++) {
    s += amp * pnoise(u, v, per, seed + i * 17);
    norm += amp;
    amp *= 0.5;
    per *= 2;
  }
  return s / norm;
}

let marbleTexCache = null;
export function makeMarbleTexture(size = 512) {
  if (marbleTexCache) return marbleTexCache;
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const ctx = cv.getContext('2d');
  const img = ctx.createImageData(size, size);
  const px = img.data;
  const mix = (a, b, t) => a + (b - a) * t;
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const u = i / size;
      const v = j / size;
      // cool light-grey stone base with soft large-scale clouds (matches the statue model's marble)
      const cloud = fbm(u, v, 2, 4, 3);
      const fine = fbm(u, v, 32, 3, 9);
      let r = mix(200, 160, cloud) + (fine - 0.5) * 12;
      let g = mix(199, 160, cloud) + (fine - 0.5) * 12;
      let b = mix(197, 158, cloud) + (fine - 0.5) * 12;
      // domain warp for the veins
      const wu = u + (fbm(u, v, 4, 4, 21) - 0.5) * 0.22;
      const wv = v + (fbm(u, v, 4, 4, 33) - 0.5) * 0.22;
      const ridge = (x, y, per, oct, seed) => 1 - Math.abs(2 * fbm(x, y, per, oct, seed) - 1);
      // crack-like dark grey veins: several thin cross-cutting systems (sharp core + soft halo), a few broader stains
      const r1 = ridge(wu, wv, 4, 5, 45);
      const crack1 = THREE_smooth(0.955, 0.99, r1) * 0.92;
      const halo = THREE_smooth(0.82, 0.96, r1) * 0.16;
      const r2 = ridge(wu * 1.9 + 0.31, wv * 1.9 + 0.17, 6, 4, 57);
      const crack2 = THREE_smooth(0.962, 0.992, r2) * 0.8;
      const r4 = ridge(wu * 3.1 + 0.7, wv * 3.1 + 0.4, 8, 3, 93);
      const crack3 = THREE_smooth(0.968, 0.993, r4) * 0.62;
      const dark = Math.min(1, crack1 + crack2 + crack3 + halo);
      r = mix(r, 74, dark * 0.82);
      g = mix(g, 74, dark * 0.82);
      b = mix(b, 78, dark * 0.82);
      // very faint warm sandy stain in the cloudiest parts (the model has a touch of warm stone)
      const warm = THREE_smooth(0.55, 0.9, cloud) * 0.1;
      r = mix(r, 196, warm); g = mix(g, 180, warm); b = mix(b, 160, warm);
      const k = (j * size + i) * 4;
      px[k] = Math.max(0, Math.min(255, r));
      px[k + 1] = Math.max(0, Math.min(255, g));
      px[k + 2] = Math.max(0, Math.min(255, b));
      px[k + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  marbleTexCache = tex;
  return tex;
}
function THREE_smooth(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** Polished marble: procedural map (triplanar, object space) + clearcoat. `scale` = texture tiles per model unit. */
function marbleMaterial(scale, tint = 0xffffff, key = 'm') {
  const m = new THREE.MeshPhysicalMaterial({
    color: tint,
    map: makeMarbleTexture(),
    roughness: 0.3,
    metalness: 0,
    clearcoat: 0.45,
    clearcoatRoughness: 0.14,
    specularIntensity: 0.6,
    envMapIntensity: 0.42,
    ior: 1.5,
  });
  m.customProgramCacheKey = () => `marble-${key}-${scale}`;
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vOP;\nvarying vec3 vON;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvOP = position;\nvON = normal;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vOP;\nvarying vec3 vON;\n#define TRI_SCALE ${scale.toFixed(4)}`)
      .replace(
        '#include <map_fragment>',
        `vec3 bw = pow(abs(normalize(vON)), vec3(4.0));
        bw /= (bw.x + bw.y + bw.z);
        vec3 tp = vOP * TRI_SCALE;
        vec4 tx = texture2D(map, tp.yz) * bw.x + texture2D(map, tp.xz) * bw.y + texture2D(map, tp.xy) * bw.z;
        diffuseColor *= tx;`
      );
  };
  return m;
}

export function makeMaterials() {
  const marble = marbleMaterial(0.26, 0xfff7f0, 'statue');
  const marbleBase = marbleMaterial(0.26, 0xe2e2e6, 'plinth');
  // eyes / mouth slits: polished dark stone
  const dark = new THREE.MeshPhysicalMaterial({ color: 0x23242a, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.05 });
  return { marble, marbleBase, dark };
}

// ---------------------------------------------------------------------------------------------- statue
function ell(mats, parent, mat, seg, x, y, z, rx, ry, rz, rot = null) {
  const m = new THREE.Mesh(ELL_GEO[seg] || (ELL_GEO[seg] = new THREE.SphereGeometry(1, seg, Math.round(seg * 0.7))), mat);
  m.position.set(x, y, z);
  m.scale.set(rx, ry, rz);
  if (rot) m.rotation.set(rot[0] || 0, rot[1] || 0, rot[2] || 0);
  m.castShadow = true;
  m.receiveShadow = true;
  m.frustumCulled = false;
  parent.add(m);
  return m;
}
const ELL_GEO = {};

/**
 * Thick carved-stone slab in the 2D plane (X = along the slab, Y = across), extruded along Z with rounded bevels.
 * kind 'blade': pointed crescent/scimitar; 'scallop': rounded shingle with a scalloped tip. `curl` bends the slab
 * (y += curl·len·t²) so it arcs; negative curls clockwise (up and forward in the statue's side view).
 */
function slabGeometry(kind, len, wid, curl, depth) {
  const s = new THREE.Shape();
  const N = 28;
  const top = [];
  const bot = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    let w;
    if (kind === 'blade') w = Math.pow(Math.sin(Math.PI * Math.pow(t, 0.62)), 0.8) * (1 - 0.25 * t);
    else w = Math.pow(Math.sin(Math.PI * Math.pow(t, 0.55) * 0.5 + 0.0001), 0.5) * (1 - Math.pow(t, 6) * 0.2) * Math.sqrt(Math.max(0, 1 - Math.pow(t, 7)));
    if (kind === 'blade') {
      top.push([t * len, w * wid * 0.62]);
      bot.push([t * len, -w * wid * 0.38]);
    } else {
      top.push([t * len, w * wid * 0.5]);
      bot.push([t * len, -w * wid * 0.5]);
    }
  }
  s.moveTo(top[0][0], top[0][1]);
  for (const p of top) s.lineTo(p[0], p[1]);
  for (let i = bot.length - 1; i >= 0; i--) s.lineTo(bot[i][0], bot[i][1]);
  const bev = Math.min(0.07, depth * 0.3);
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: bev, bevelThickness: bev, bevelSegments: 3, curveSegments: 8 });
  g.translate(0, 0, -depth / 2);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const t = Math.max(0, pos.getX(i) / len);
    pos.setY(i, pos.getY(i) + curl * len * t * t);
  }
  g.computeVertexNormals();
  return g;
}

/** One chubby sitting penguin statue (marble), looking towards +z; the caller turns it to face its partner. */
export function makeStatue(mats = makeMaterials()) {
  const g = new THREE.Group();
  g.name = 'MarbleStatue';
  const T = 0.26; // plinth top
  // low base the big feet rest on
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 1.92, T, 36), mats.marbleBase);
  plinth.position.y = T / 2;
  plinth.castShadow = plinth.receiveShadow = true;
  g.add(plinth);

  // body: pear-shaped chubby seated torso = egg + heavy rump + neck blend, rounded head on top
  ell(mats, g, mats.marble, 40, 0, T + 1.52, 0, 1.18, 1.52, 1.08); // main torso
  ell(mats, g, mats.marble, 36, 0, T + 0.86, -0.04, 1.28, 0.88, 1.2); // seated rump
  ell(mats, g, mats.marble, 32, 0, T + 2.7, 0.04, 0.98, 0.6, 0.94); // neck blend
  const headY = T + 3.15;
  ell(mats, g, mats.marble, 40, 0, headY, 0.1, 0.98, 0.88, 0.94); // head

  // heavy brow ridge (two slanted halves, inner ends lower) with slot eyes tucked underneath
  for (const sx of [-1, 1]) {
    ell(mats, g, mats.marble, 20, sx * 0.4, headY + 0.27, 0.84, 0.5, 0.12, 0.22, [-0.12, 0, -sx * 0.22]);
    ell(mats, g, mats.dark, 14, sx * 0.4, headY + 0.1, 0.985, 0.055, 0.17, 0.05, [0, 0, 0]);
  }
  // large, wide, duck-like bill, slightly open
  ell(mats, g, mats.marble, 28, 0, headY - 0.11, 1.18, 0.64, 0.17, 0.72, [0.1, 0, 0]); // upper
  ell(mats, g, mats.marble, 24, 0, headY - 0.34, 1.06, 0.54, 0.12, 0.56, [-0.14, 0, 0]); // lower
  ell(mats, g, mats.dark, 16, 0, headY - 0.22, 1.08, 0.5, 0.05, 0.5); // mouth gap
  ell(mats, g, mats.marble, 12, 0.2, headY - 0.02, 1.62, 0.07, 0.04, 0.05); // nostril ridge
  ell(mats, g, mats.marble, 12, -0.2, headY - 0.02, 1.62, 0.07, 0.04, 0.05);

  // carved raised bib running from the throat down the chest (same marble, subtle)
  ell(mats, g, mats.marble, 32, 0, T + 2.05, 0.82, 0.6, 1.2, 0.34, [-0.06, 0, 0]);
  ell(mats, g, mats.marble, 24, 0, T + 2.78, 0.82, 0.74, 0.2, 0.34, [0.34, 0, 0]); // collar fold at the throat

  // small flippers hanging at the sides (thick, rounded, leaf-shaped)
  for (const sx of [-1, 1]) ell(mats, g, mats.marble, 24, sx * 1.24, T + 1.8, 0.22, 0.23, 0.86, 0.34, [-0.1, 0, sx * 0.3]);

  // big feet with thick rounded toes
  for (const sx of [-1, 1]) {
    ell(mats, g, mats.marble, 24, sx * 0.55, T + 0.2, 1.0, 0.5, 0.2, 0.62);
    for (const k of [-1, 0, 1]) ell(mats, g, mats.marble, 16, sx * 0.55 + k * 0.3, T + 0.17, 1.52 - Math.abs(k) * 0.05, 0.17, 0.15, 0.3, [0, k * 0.2, 0]);
  }

  // wing: ONE big wing behind the back made of thick carved slabs, drawn in the statue's side plane
  // (group turned so shape X -> +z (forward), shape Y -> up, shape Z -> outwards (-x))
  const wing = new THREE.Group();
  wing.rotation.y = -Math.PI / 2 + 0.22; // broad faces turned a little towards the front
  wing.position.set(-0.1, T, -0.8);
  const add = (geo, x2, y2, z2, ang) => {
    const m = new THREE.Mesh(geo, mats.marble);
    m.position.set(x2, y2, z2);
    m.rotation.z = ang;
    m.castShadow = m.receiveShadow = true;
    m.frustumCulled = false;
    wing.add(m);
    return m;
  };
  // (a) outer scalloped feathers stacked down the back edge, fanned from the shoulder pivot
  const pv = { x: -0.55, y: 1.75 };
  const scallopN = 11;
  const scallop = [slabGeometry('scallop', 1.75, 0.66, -0.16, 0.24), slabGeometry('scallop', 1.95, 0.7, -0.16, 0.24)];
  for (let i = 0; i < scallopN; i++) {
    const u = i / (scallopN - 1);
    const ang = THREE.MathUtils.degToRad(212 - u * 112); // back/down -> up
    const r0 = 0.5;
    add(scallop[i % 2], pv.x + Math.cos(ang) * r0, pv.y + Math.sin(ang) * r0, 0.35 + i * 0.012, ang);
  }
  // (b) inner large curved primaries arching over the top, up and forward over the head
  const prim = [slabGeometry('blade', 2.7, 0.78, -0.5, 0.3), slabGeometry('blade', 2.9, 0.8, -0.5, 0.3), slabGeometry('blade', 2.5, 0.72, -0.48, 0.3)];
  [[94, 0.0], [74, 0.16], [54, 0.3]].forEach(([deg, dz], i) => {
    const ang = THREE.MathUtils.degToRad(deg);
    add(prim[i], pv.x + Math.cos(ang) * 0.6 + 0.1 * i, pv.y + 0.4 + Math.sin(ang) * 0.5, 0.55 + dz, ang);
  });
  // (c) the big crescent slab in front of the fan, from the top of the shoulder round the back down to the waist
  {
    const R = 2.05;
    const cx = 0.75;
    const cy = 2.15;
    const N = 40;
    const s = new THREE.Shape();
    const a0 = THREE.MathUtils.degToRad(98);
    const a1 = THREE.MathUtils.degToRad(252);
    const outer = [];
    const inner = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const an = a0 + (a1 - a0) * t;
      const wd = 0.78 * Math.pow(Math.sin(Math.PI * t), 0.75);
      outer.push([cx + Math.cos(an) * R, cy + Math.sin(an) * R]);
      inner.push([cx + Math.cos(an) * (R - wd), cy + Math.sin(an) * (R - wd)]);
    }
    s.moveTo(outer[0][0], outer[0][1]);
    for (const q of outer) s.lineTo(q[0], q[1]);
    for (let i = inner.length - 1; i >= 0; i--) s.lineTo(inner[i][0], inner[i][1]);
    const cg = new THREE.ExtrudeGeometry(s, { depth: 0.34, bevelEnabled: true, bevelSize: 0.08, bevelThickness: 0.08, bevelSegments: 3, curveSegments: 8 });
    cg.translate(0, 0, -0.17);
    cg.computeVertexNormals();
    const m = new THREE.Mesh(cg, mats.marble);
    m.position.set(0, 0, 0.8);
    m.castShadow = m.receiveShadow = true;
    m.frustumCulled = false;
    wing.add(m);
  }
  wing.scale.setScalar(0.92);
  g.add(wing);
  g.userData.height = T + 4.1;
  return g;
}

/** Whole goal piece: marble hexagonal platform + the two statues (second one mirrored), origin at the platform centre. */
export function buildGoalPlatform() {
  const P = GOAL_PLATFORM;
  const root = new THREE.Group();
  root.name = 'GoalPlatform';
  // three thin stepped ledges (MSX white / light / dark bands), all marble, slightly darker as they step down
  const slab = (hw, hd, h, y, mat, name, shadow = true) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(hw, hw, h, 6, 1), mat);
    m.rotation.y = Math.PI / 6; // points left/right, flat edges front/back
    const w = new THREE.Group(); // rotate first, then squash z so the scale acts in world axes
    w.add(m);
    w.scale.set(1, 1, hd / (hw * 0.8660254));
    w.position.y = y;
    w.name = name;
    m.castShadow = shadow;
    m.receiveShadow = true;
    root.add(w);
    return m;
  };
  const top = marbleMaterial(0.22, 0xf3f3f6, 'top');
  const mid = marbleMaterial(0.22, 0xc8c8d0, 'mid');
  const low = marbleMaterial(0.22, 0xa4a4ae, 'low');
  // top face at P.height; a couple of centimetres of the bottom ledge sit in the road so nothing floats
  const hTop = 0.14, hMid = 0.10, hBot = 0.20;
  const yBot = P.height - hTop - hMid - hBot / 2;
  const yMid = P.height - hTop - hMid / 2;
  const yTop = P.height - hTop / 2;
  slab(P.halfWidth, P.halfDepth, hBot, yBot, low, 'foot');
  slab((P.halfWidth + P.topHalfWidth) / 2, (P.halfDepth + P.topHalfDepth) / 2, hMid, yMid, mid, 'rim');
  slab(P.topHalfWidth, P.topHalfDepth, hTop, yTop, top, 'slab');

  // statues: the GLB model (loaded once, async); the procedural pair is only the fallback if loading fails
  root.userData.statuesReady = loadStatueModel().then(
    (model) => {
      addStatuePair(root, model, STATUE_GLB);
      root.userData.statueSource = 'glb';
    },
    (err) => {
      console.warn('[GoalPlatform] statue model failed, using the procedural statues', err);
      const mats = makeMaterials();
      addStatuePair(root, makeStatue(mats), STATUE_PROC);
      root.userData.mats = mats;
      root.userData.statueSource = 'procedural';
    }
  );
  return root;
}

// ---------------------------------------------------------------------------------------------- GLB statue
const STATUE_URL = new URL('../assets/models/winged_penguin_statue.glb', import.meta.url).href;
// placement: GLB is 3.7 tall (base at y 0, centred on its round plinth, faces +z), ~2.3 wide; same height as the old statue
const STATUE_LOOK = { gamma: 0.7, gain: 1.04, saturation: 0.85 };
const STATUE_GLB = { scale: 1.0, turn: 0.88, z: -0.12 }; // 3.7 tall ≈ 1.56× Penta; slight inward/camera tilt, faces stay visible
const STATUE_PROC = { scale: 0.80, turn: 0.88, z: -0.12 };

let statueModelPromise = null;
/** Load + prepare the statue model once; every caller gets the same Group (clone it, geometry/materials are shared). */
export function loadStatueModel() {
  if (statueModelPromise) return statueModelPromise;
  statueModelPromise = new Promise((resolve, reject) => {
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    loader.load(
      STATUE_URL,
      (gltf) => {
        try {
          resolve(prepareStatueModel(gltf.scene));
        } catch (e) {
          reject(e);
        }
      },
      undefined,
      reject
    );
  });
  return statueModelPromise;
}

function prepareStatueModel(scene) {
  const g = new THREE.Group();
  g.name = 'MarbleStatueGLB';
  scene.traverse((o) => {
    if (!o.isMesh) return;
    const src = o.material;
    // polished marble: the model's own colour / normal / occlusion maps, a little glossier than the baked roughness
    const m = new THREE.MeshPhysicalMaterial({
      map: src.map,
      normalMap: src.normalMap,
      aoMap: src.aoMap,
      roughnessMap: src.roughnessMap,
      roughness: 1.0, // the model's roughness map (~0.17, polished) decides
      metalness: 0,
      clearcoat: 0.12,
      clearcoatRoughness: 0.2,
      specularIntensity: 0.55,
      envMapIntensity: 0.45,
    });
    for (const t of [m.map, m.normalMap, m.aoMap, m.roughnessMap]) if (t) t.anisotropy = 8;
    m.aoMapIntensity = 0.8;
    m.normalScale.set(0.85, 0.85);
    // the baked colour is dark-ish (it was made for a bright studio light): lift the mid-tones and calm the saturation so
    // it reads as light grey marble under the game's sun, with the veins/cracks still dark
    m.customProgramCacheKey = () => 'statue-marble-lift';
    m.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        {
          float lum = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
          vec3 c = mix(vec3(lum), diffuseColor.rgb, ${STATUE_LOOK.saturation.toFixed(2)});
          diffuseColor.rgb = min(vec3(1.0), pow(c, vec3(${STATUE_LOOK.gamma.toFixed(2)})) * ${STATUE_LOOK.gain.toFixed(2)});
        }`
      );
    };
    m.name = 'StatueMarble';
    o.material = m;
    o.castShadow = true;
    o.receiveShadow = true;
    o.frustumCulled = false;
    g.add(o.clone ? o.clone() : o);
  });
  g.userData.height = 3.7;
  return g;
}

/** Left statue + its mirror image across x = 0 (parent scale.x = -1) so the two face each other. */
function addStatuePair(root, statue, cfg) {
  const P = GOAL_PLATFORM;
  const left = statue;
  left.position.set(-P.statueX, P.height - 0.01, cfg.z);
  left.rotation.y = cfg.turn;
  left.scale.setScalar(cfg.scale);
  root.add(left);
  const mirror = new THREE.Group(); // second statue: the same object cloned and mirrored across x = 0
  const right = statue.clone(true); // clone shares geometry + materials
  right.position.copy(left.position);
  right.rotation.copy(left.rotation);
  mirror.add(right);
  mirror.scale.x = -1;
  root.add(mirror);
}

loadStatueModel().catch(() => {}); // start fetching at import time; buildGoalPlatform() handles a failure
