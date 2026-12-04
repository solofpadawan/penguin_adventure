import * as THREE from 'three';
import { Font } from '../vendor/FontLoader.js';
import { TextGeometry } from '../vendor/TextGeometry.js';
import { Penguin } from './Penguin.js';
import { loadIceMaps, iceMaterial } from './IceMaterial.js';

/*
 * 3D title screen (replaces the old plain loader panel). Recreates the MSX title scene:
 *   black night sky (stars + speckled Milky Way band) · a distant iceberg floating on a wide dark-blue sea with the
 *   3D "PENGUIN ADVENTURE" logo on top of it (salmon-red letters, thin dark outline) · Penko inside a yellow heart on
 *   the right · lower-left ice shelf with a few light-blue ice chunks · Penta (our penta.glb) seen from behind
 *   three-quarters, looking out to sea, with a long blue shadow to the lower-left.
 * The iceberg / logo / heart are mirrored under the water plane (cheap planar reflection).
 * Ice (shelf, iceberg, chunks) uses Poly Haven snow_02 (CC0) albedo/normal/roughness as MeshPhysicalMaterial with a slight blue tint and clearcoat.
 * Own renderer + canvas inside #loader; torn down after the start gesture.
 */

const FONT_URL = new URL('../assets/fonts/alfa_slab_subset.json', import.meta.url).href;
const NIGHT = 0x01030c;

// ---------------------------------------------------------------- helpers
function hash3(x, y, z) {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
}
function vnoise(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
  const L = THREE.MathUtils.lerp;
  const c = (a, b, d) => hash3(xi + a, yi + b, zi + d);
  return L(L(L(c(0, 0, 0), c(1, 0, 0), u), L(c(0, 1, 0), c(1, 1, 0), u), v), L(L(c(0, 0, 1), c(1, 0, 1), u), L(c(0, 1, 1), c(1, 1, 1), u), v), w);
}
function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}
const lerp = THREE.MathUtils.lerp;
const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));

// ---------------------------------------------------------------- sky dome (gradient + speckled Milky Way)
function makeSky() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    fog: false,
    uniforms: { uTime: { value: 0 } },
    vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `
      varying vec3 vD; uniform float uTime;
      float h3(vec3 p){ return fract(sin(dot(p, vec3(127.1,311.7,74.7))) * 43758.5453); }
      float n3(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
        return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x), mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x), f.y),
                   mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x), mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x), f.y), f.z); }
      void main(){
        vec3 d = normalize(vD);
        float up = clamp(d.y, 0.0, 1.0);
        vec3 col = mix(vec3(0.012,0.030,0.110), vec3(0.0,0.0,0.006), pow(up, 0.30));
        col += vec3(0.015,0.04,0.13) * exp(-up*26.0);               // faint glow at the horizon
        // Milky Way: diagonal band rising to the upper right (as on the MSX title)
        vec3 n = normalize(vec3(-0.45, 1.0, 0.22));
        float b = dot(d, n);
        float w = exp(-b*b / (2.0*0.11*0.11));
        float cl = n3(d*7.0) * 0.6 + n3(d*17.0) * 0.4;
        float wc = w * smoothstep(0.35, 0.85, cl + 0.15);
        col += vec3(0.02,0.045,0.17) * wc * 1.1 + vec3(0.03,0.05,0.13) * w * 0.25;
        vec3 cell = floor(d * 420.0);
        float s = h3(cell);
        float dens = 0.0012 + 0.20 * wc * wc;
        float on = step(1.0 - dens, s);
        float tint = h3(cell + 7.0);
        vec3 sp = mix(vec3(0.35,0.55,1.0), vec3(1.0), step(0.55, tint));
        col += on * sp * (0.35 + 0.65 * h3(cell + 3.0)) * (0.55 + 0.45 * sin(uTime * (0.6 + 2.0*h3(cell+1.0)) + 40.0*s));
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(900, 48, 24), mat);
  m.renderOrder = -10;
  m.frustumCulled = false;
  return m;
}

// ---------------------------------------------------------------- twinkling stars
function makeStars(dpr) {
  const R = rng(7);
  const N = 1100;
  const pos = new Float32Array(N * 3), col = new Float32Array(N * 3), prm = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    // upper hemisphere, biased to the forward (-z) view
    let x, y, z;
    do {
      x = R() * 2 - 1; y = R(); z = R() * 2 - 1;
    } while (x * x + y * y + z * z > 1 || x * x + y * y + z * z < 0.1 || (z > 0.2 && R() < 0.8));
    const l = Math.hypot(x, y, z);
    pos.set([(x / l) * 700, (y / l) * 700, (z / l) * 700], i * 3);
    const k = R();
    const c = k < 0.6 ? [1, 1, 1] : k < 0.85 ? [0.7, 0.85, 1] : [1, 0.95, 0.7];
    col.set(c, i * 3);
    prm.set([1.4 + R() * R() * 3.2, R() * 6.28, 0.6 + R() * 2.4], i * 3); // size, phase, speed
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('prm', new THREE.BufferAttribute(prm, 3));
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
    uniforms: { uTime: { value: 0 }, uDpr: { value: dpr } },
    vertexShader: `attribute vec3 prm; attribute vec3 color; uniform float uTime; uniform float uDpr; varying vec3 vC; varying float vA;
      void main(){ vC = color; vA = 0.55 + 0.45 * sin(uTime * prm.z + prm.y);
        gl_PointSize = prm.x * uDpr * (0.85 + 0.25 * vA);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `varying vec3 vC; varying float vA; void main(){ vec2 p = gl_PointCoord - 0.5; float a = smoothstep(0.5, 0.15, length(p)); gl_FragColor = vec4(vC * vA, a * vA); }`,
  });
  const pts = new THREE.Points(g, mat);
  pts.frustumCulled = false;
  pts.renderOrder = -5;
  return pts;
}


function addBoxUVs(geo, scale = 0.08) {
  const p = geo.attributes.position;
  const nrm = geo.attributes.normal;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i += 3) {
    const nx = Math.abs(nrm.getX(i) + nrm.getX(i + 1) + nrm.getX(i + 2));
    const ny = Math.abs(nrm.getY(i) + nrm.getY(i + 1) + nrm.getY(i + 2));
    const nz = Math.abs(nrm.getZ(i) + nrm.getZ(i + 1) + nrm.getZ(i + 2));
    for (let k = 0; k < 3; k++) {
      const x = p.getX(i + k), y = p.getY(i + k), z = p.getZ(i + k);
      let u, v;
      if (ny >= nx && ny >= nz) { u = x; v = z; }
      else if (nx >= nz) { u = z; v = y; }
      else { u = x; v = y; }
      uv[(i + k) * 2] = u * scale;
      uv[(i + k) * 2 + 1] = v * scale;
    }
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

// ---------------------------------------------------------------- sea
function makeSea() {
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: true,
    fog: false,
    uniforms: { uTime: { value: 0 }, uCam: { value: new THREE.Vector3() } },
    vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `
      varying vec3 vW; uniform float uTime; uniform vec3 uCam;
      float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
      float n2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
        return mix(mix(h2(i),h2(i+vec2(1,0)),f.x), mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x), f.y); }
      void main(){
        float dist = length(uCam - vW);
        vec2 q = vW.xz;
        // wide, horizontally stretched swell + small ripples, all slowly drifting
        float sw = n2(vec2(q.x*0.05 + uTime*0.007, q.y*0.4 + uTime*0.04)) * 0.65 + n2(vec2(q.x*0.11 - uTime*0.01, q.y*0.8 + uTime*0.09)) * 0.35;
        vec3 near = vec3(0.030,0.115,0.46), far = vec3(0.012,0.040,0.215);
        vec3 col = mix(near, far, smoothstep(6.0, 140.0, dist));
        col += vec3(0.02,0.06,0.2) * (sw - 0.5) * 0.9;
        col += vec3(0.04,0.09,0.22) * smoothstep(60.0, 420.0, dist);   // horizon haze
        float streak = smoothstep(0.55, 0.92, sw);
        col += vec3(0.25,0.42,0.85) * streak * 0.14 * smoothstep(8.0, 60.0, dist) * smoothstep(260.0, 90.0, dist);
        // soft moon / star glints: a few large, elongated blobs that fade in and out slowly (a pulse every ~6-16 s)
        vec2 gq = q * vec2(0.55, 0.16) * (1.0 + 0.5*smoothstep(10.0,120.0,dist));
        vec2 cell = floor(gq), fc = fract(gq) - 0.5;
        float r = h2(cell);
        float live = step(0.86, h2(cell + 5.0));
        float ph = fract(r*13.0 + uTime*(0.06 + 0.1*h2(cell+3.0)));
        float pulse = smoothstep(0.0, 0.2, ph) * smoothstep(0.5, 0.2, ph);
        float blob = smoothstep(0.5, 0.05, length(fc * vec2(1.0, 2.6)));
        col += vec3(0.6,0.78,1.0) * live * pulse * blob * 0.22 * smoothstep(14.0, 45.0, dist) * smoothstep(300.0, 120.0, dist);
        float a = mix(0.93, 0.58, smoothstep(12.0, 100.0, dist));
        gl_FragColor = vec4(col, a);
      }`,
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400), mat);
  m.rotation.x = -Math.PI / 2;
  m.position.set(0, 0, -500);
  m.renderOrder = 1;
  return m;
}

// ---------------------------------------------------------------- iceberg (tabular, flat top for the logo)
const BERG = { W: 34, D: 15, H: 7.5, TOP: 0.62 };
function makeIceberg(maps) {
  // Polar height-field over an irregular footprint: two asymmetric main peaks + a left shoulder, jagged flanks,
  // everything tapering to the waterline (no flat top, no vertical walls). Faceted via non-indexed geometry.
  const NA = 56, NR = 16;
  const PEAKS = [
    { x: -0.14, z: 0.02, h: 10.5, r: 0.62, sl: 1.35, sr: 0.7, s: 1 }, // main peak: gentle left flank, steep right flank
    { x: 0.5, z: 0.12, h: 6.2, r: 0.42, sl: 0.9, sr: 1.25, s: 2 },
    { x: -0.62, z: -0.1, h: 4.1, r: 0.36, sl: 1.1, sr: 0.8, s: 3 },
    { x: 0.12, z: -0.2, h: 7.2, r: 0.3, sl: 1.0, sr: 1.0, s: 4 }, // small sharp spire behind the main peak
  ];
  const height = (u, v) => {
    let h = 0;
    for (const P of PEAKS) {
      const du = u - P.x, dv = (v - P.z) * 1.7;
      const d = Math.hypot(du * (du < 0 ? P.sl : P.sr), dv);
      const k = Math.max(0, 1 - d / P.r);
      const rough = 0.72 + 0.56 * vnoise(u * 5 + P.s * 7, v * 5, P.s) + 0.3 * (vnoise(u * 13, v * 13 + P.s, 3) - 0.5);
      h = Math.max(h, P.h * Math.pow(k, 0.9) * rough);
    }
    return h;
  };
  const foot = (a) => 0.82 + 0.3 * vnoise(Math.cos(a) * 1.7 + 4, Math.sin(a) * 1.7, 2) + 0.12 * Math.sin(a * 3 + 1);
  const grid = [];
  for (let j = 0; j < NA; j++) {
    const a = (j / NA) * Math.PI * 2;
    const f = foot(a);
    const row = [];
    for (let i = 0; i <= NR; i++) {
      const r = Math.pow(i / NR, 0.9);
      const u = Math.cos(a) * r * f, v = Math.sin(a) * r * f;
      let y = height(u, v);
      if (i === NR) y = 0;
      row.push([u * (BERG.W / 2), y, v * (BERG.D / 2)]);
    }
    grid.push(row);
  }
  const pos = [];
  const tri = (A, B, C) => pos.push(...A, ...B, ...C);
  for (let j = 0; j < NA; j++) {
    const g0 = grid[j], g1 = grid[(j + 1) % NA];
    for (let i = 0; i < NR; i++) {
      // alternate the diagonal for a more organic facet pattern
      if ((i + j) & 1) { tri(g0[i], g1[i], g1[i + 1]); tri(g0[i], g1[i + 1], g0[i + 1]); }
      else { tri(g0[i], g1[i], g0[i + 1]); tri(g1[i], g1[i + 1], g0[i + 1]); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  addBoxUVs(g, 0.07);
  const berg = new THREE.Mesh(g, iceMaterial(maps, { color: 0xd4e8fb, clearcoat: 0.55, roughness: 0.32 }));
  const grp = new THREE.Group();
  grp.name = 'berg';
  grp.add(berg);
  return grp;
}

// ---------------------------------------------------------------- 3D logo
export function makeLogo(font) {
  const grp = new THREE.Group();
  grp.name = 'logo';
  const face = new THREE.MeshStandardMaterial({ color: 0xe9594a, roughness: 0.38, metalness: 0.08, emissive: 0xc83e30, emissiveIntensity: 0.55 });
  const side = new THREE.MeshStandardMaterial({ color: 0xa83a30, roughness: 0.5, metalness: 0.05, emissive: 0x5a1812, emissiveIntensity: 0.6 });
  const outline = new THREE.MeshStandardMaterial({ color: 0x14070a, roughness: 0.7, emissive: 0x050203, emissiveIntensity: 1 });
  const WIDTH = 40;
  const lines = [
    { text: 'PENGUIN', y: 6.6 },
    { text: 'ADVENTURE', y: 0 },
  ];
  const opt = { font, size: 1, depth: 0.34, curveSegments: 6, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.03, bevelOffset: 0, bevelSegments: 2 };
  for (const ln of lines) {
    const gf = new TextGeometry(ln.text, opt);
    gf.computeBoundingBox();
    const bb = gf.boundingBox;
    const s = WIDTH / (bb.max.x - bb.min.x);
    const holder = new THREE.Group();
    holder.scale.setScalar(s);
    holder.position.set(0, ln.y, 0);
    const front = new THREE.Mesh(gf, [face, side]);
    const go = new TextGeometry(ln.text, { ...opt, depth: 0.34, bevelSize: 0.03, bevelOffset: 0.05, bevelThickness: 0.04 });
    const back = new THREE.Mesh(go, outline);
    back.position.z = -0.14;
    for (const m of [front, back]) m.position.x = -(bb.min.x + bb.max.x) / 2;
    front.position.y = back.position.y = -bb.min.y;
    holder.add(back, front);
    grp.add(holder);
    ln.h = (bb.max.y - bb.min.y) * s;
  }
  // stack: second line (ADVENTURE) is shorter than the first -> put PENGUIN above it
  grp.children[0].position.y = grp.children[1].scale.x * 0 + lines[1].h + 1.1;
  grp.userData.height = lines[1].h + 1.1 + lines[0].h;
  return grp;
}

// ---------------------------------------------------------------- Penko (princess penguin) inside a yellow heart
// Penko + heart: Saulo's HD artwork (assets/title/penko_heart.webp, transparent background), shown as a camera-facing plane
const PENKO_URL = new URL('../assets/title/penko_heart.webp', import.meta.url).href;
function penkoTexture() {
  return new Promise((resolve) => {
    new THREE.TextureLoader().load(
      PENKO_URL,
      (t) => {
        t.colorSpace = THREE.SRGBColorSpace;
        t.anisotropy = 8;
        resolve(t);
      },
      undefined,
      () => resolve(null),
    );
  });
}
const HEART_W = 15, HEART_H = (HEART_W * 512) / 491;
function makeHeart(glowTex, penkoTex) {
  const grp = new THREE.Group();
  grp.name = 'heart';
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xffd23a, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending }));
  glow.scale.set(30, 30, 1);
  glow.position.z = -0.4;
  glow.name = 'glow';
  grp.add(glow);
  if (penkoTex) {
    const plane = new THREE.Mesh(
      new THREE.PlaneGeometry(HEART_W, HEART_H),
      new THREE.MeshBasicMaterial({ map: penkoTex, transparent: true, alphaTest: 0.12, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }),
    );
    grp.add(plane);
  }
  return grp;
}

function radialTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(64, 64, 2, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,0.9)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.28)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Unlit twin of a lit object (for the mirror image under the water). */
function basicTwin(src) {
  const cl = src.clone(true);
  const cache = new Map();
  const drop = [];
  cl.traverse((o) => {
    if (o.isSprite) { drop.push(o); return; }
    if (!o.isMesh) return;
    const swap = (m) => {
      if (!cache.has(m)) {
        const tint = m.vertexColors ? 0xffffff : m.color ? m.color.getHex() : 0xffffff;
        const b = new THREE.MeshBasicMaterial({ map: m.map || null, color: tint, vertexColors: !!m.vertexColors, transparent: !!m.transparent, opacity: m.opacity, depthWrite: m.depthWrite, side: m.side });
        if (!m.vertexColors && m.emissive) b.color.add(m.emissive.clone().multiplyScalar(m.emissiveIntensity * 0.6));
        cache.set(m, b);
      }
      return cache.get(m);
    };
    o.material = Array.isArray(o.material) ? o.material.map(swap) : swap(o.material);
  });
  for (const d of drop) d.parent.remove(d);
  return cl;
}

// ---------------------------------------------------------------- foreground ice shelf + chunks
function iceTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const x = c.getContext('2d');
  x.fillStyle = '#eef6ff';
  x.fillRect(0, 0, 256, 256);
  const R = rng(5);
  for (let i = 0; i < 420; i++) {
    x.fillStyle = `rgba(${150 + R() * 60 | 0},${200 + R() * 40 | 0},255,${0.06 + R() * 0.12})`;
    x.fillRect(R() * 256, R() * 256, 2 + R() * 14, 2 + R() * 5);
  }
  x.strokeStyle = 'rgba(120,175,230,0.28)';
  x.lineWidth = 1.2;
  for (let i = 0; i < 7; i++) {
    x.beginPath();
    let px = R() * 256, py = R() * 256;
    x.moveTo(px, py);
    for (let k = 0; k < 4; k++) { px += (R() - 0.5) * 70; py += (R() - 0.5) * 70; x.lineTo(px, py); }
    x.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(0.09, 0.09);
  t.anisotropy = 4;
  return t;
}
const SHELF = [
  [-90, -6], [-30, -4.8], [-18, -3.6], [-8, -2.6], [-3, -1.2], [0.4, 0.6], [1.8, 2.8], [1.0, 4.9], [2.2, 6.9], [0.6, 8.8], [-2.4, 10.2], [-12, 11], [-90, 12],
];
function makeShelf(maps) {
  const sh = new THREE.Shape(SHELF.map(([x, z]) => new THREE.Vector2(x, -z)));
  const geo = new THREE.ExtrudeGeometry(sh, { depth: 1.6, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.16, bevelSegments: 2, curveSegments: 1 });
  const m = new THREE.Mesh(geo, iceMaterial(maps, { color: 0xd8eefc, rx: 0.07, ry: 0.07, clearcoat: 0.32, roughness: 0.42 }));
  m.rotation.x = -Math.PI / 2;
  m.position.y = -1.1; // top face at y ≈ 0.5
  m.receiveShadow = true;
  const grp = new THREE.Group();
  grp.add(m);
  // soft foam ring where the ice meets the water
  const foam = new THREE.Mesh(
    new THREE.ShapeGeometry(new THREE.Shape(SHELF.map(([x, z]) => new THREE.Vector2(x * 1.0 + (x > -60 ? 0.9 : 0), -(z + Math.sign(z) * 0.9))))),
    new THREE.MeshBasicMaterial({ color: 0x9fd0ff, transparent: true, opacity: 0.2, depthWrite: false }),
  );
  foam.rotation.x = -Math.PI / 2;
  foam.position.y = 0.03;
  foam.renderOrder = 2;
  grp.add(foam);
  return grp;
}
const SHELF_TOP = 0.64; // shelf slab top (-1.1 + 1.6 depth + 0.12 bevel) plus a hair so the feet rest ON the ice

// ---------------------------------------------------------------- scene
export async function startTitleScene({ canvas, onReady } = {}) {
  const MOBILE = !!(window.matchMedia && matchMedia('(pointer: coarse)').matches) || /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '');
  const dpr = Math.min(window.devicePixelRatio || 1, MOBILE ? 1.25 : 2);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !MOBILE, alpha: false, powerPreference: MOBILE ? 'low-power' : 'high-performance', preserveDrawingBuffer: true });
  renderer.setPixelRatio(dpr);
  renderer.setClearColor(NIGHT, 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = MOBILE ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 16 / 9, 0.1, 3000);
  const iceMaps = await loadIceMaps();

  // environment (soft blue night IBL, no external files)
  {
    const pm = new THREE.PMREMGenerator(renderer);
    const es = new THREE.Scene();
    es.add(new THREE.Mesh(new THREE.SphereGeometry(50, 24, 12), new THREE.MeshBasicMaterial({ color: 0x1a2e66, side: THREE.BackSide })));
    const top = new THREE.Mesh(new THREE.SphereGeometry(18, 16, 8), new THREE.MeshBasicMaterial({ color: 0xaac4ff }));
    top.position.set(18, 30, -22);
    es.add(top);
    scene.environment = pm.fromScene(es, 0.04).texture;
    scene.environmentIntensity = 0.72;
    pm.dispose();
  }

  const sky = makeSky();
  const stars = makeStars(dpr);
  scene.add(sky, stars);
  // Shooting star: ONE reusable streak quad parented to the camera (screen-space), far behind everything else
  scene.add(camera);
  const shoot = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uA: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `varying vec2 vUv; uniform float uA;
        void main(){ float x = vUv.x, y = abs(vUv.y - 0.5) * 2.0;
          float tail = pow(x, 2.6);
          float core = smoothstep(1.0, 0.0, y * mix(2.2, 0.55, x));
          float head = smoothstep(0.93, 1.0, x) * smoothstep(1.0, 0.2, y);
          vec3 col = mix(vec3(0.55,0.75,1.0), vec3(1.0), x);
          gl_FragColor = vec4(col * (tail * core + head * 1.4), (tail * core + head) * uA); }`,
    }),
  );
  shoot.visible = false;
  shoot.frustumCulled = false;
  shoot.renderOrder = -4;
  shoot.position.z = -500;
  camera.add(shoot);
  const SHOOT = { on: false, t0: 0, dur: 0.7, sx: 0, sy: 0, dx: 0, dy: 0, travel: 0, len: 0, next: 2.5 };
  // lights: moon from the right/behind/low (long shadow to the lower-left) + cool fill from the camera side
  const hemi = new THREE.HemisphereLight(0x6f94e8, 0x1b2f66, 0.95);
  const moon = new THREE.DirectionalLight(0xdbe8ff, 2.75);
  const MOON_DIR = new THREE.Vector3(6.2, 3.2, -3.8).normalize();
  moon.castShadow = true;
  moon.shadow.mapSize.set(MOBILE ? 1024 : 2048, MOBILE ? 1024 : 2048);
  const sc = moon.shadow.camera;
  sc.left = -5; sc.right = 5; sc.top = 5; sc.bottom = -5; sc.near = 1; sc.far = 40;
  sc.updateProjectionMatrix();
  moon.shadow.bias = -0.0004;
  moon.shadow.normalBias = 0.02;
  moon.shadow.radius = 3;
  const fill = new THREE.DirectionalLight(0xa6c4ff, 2.2);
  fill.position.set(-6, 9, 18);
  scene.add(hemi, moon, moon.target, fill);
  const sea = makeSea();
  scene.add(sea);

  // far group: iceberg + logo + heart (mirrored below the water)
  const font = new Font(await (await fetch(FONT_URL)).json());
  const far = new THREE.Group();
  far.name = 'far';
  const berg = makeIceberg(iceMaps);
  berg.position.x = 9; // off-centre so Penta's head does not cover it
  far.add(berg);
  const logo = makeLogo(font);
  const topY = BERG.H * BERG.TOP;
    logo.rotation.x = -0.06;
  far.add(logo);
  const heart = makeHeart(radialTexture(), await penkoTexture());
  const HEART_BASE = new THREE.Vector3(43, 13, 8);
  heart.position.copy(HEART_BASE);
  far.add(heart);
  const FAR_Z = -86;
  far.position.set(0, 0, FAR_Z);
  const mirror = basicTwin(far);
  mirror.scale.y = -1;
  mirror.position.set(0, 0, FAR_Z);
  mirror.getObjectByName('logo').visible = false; // the high logo would reflect far below the frame
  scene.add(far, mirror);

  // foreground
  const shelf = makeShelf(iceMaps);
  scene.add(shelf);
  // Drifting ice chunks in depth layers (parallax): nearer = faster, farther = slower; they wrap from the left edge to the right edge
  const chunks = [];
  const CHUNK_LAYERS = [
    { z: 7.5, v: 0.22, size: 0.4, n: 2, fade: true },
    { z: -12, v: 0.55, size: 0.8, n: 4 },
    { z: -30, v: 0.7, size: 1.3, n: 5 },
    { z: -55, v: 0.8, size: 1.9, n: 5 },
  ];
  {
    const R = rng(21);
    const mat = iceMaterial(iceMaps, { color: 0xcce6fb, rx: 2.2, ry: 2.2, clearcoat: 0.45, roughness: 0.3 });
    for (const L of CHUNK_LAYERS) {
      for (let i = 0; i < L.n; i++) {
        const sz = L.size * (0.7 + R() * 0.7);
        const m = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 0), mat);
        m.scale.set(sz * 1.5, sz * 0.55, sz * 1.05);
        m.position.set(0, -0.05, L.z + (R() - 0.5) * (L.fade ? 3 : 8));
        m.rotation.set((R() - 0.5) * 0.3, R() * 6, (R() - 0.5) * 0.3);
        m.userData = { ph: R() * 6, u: (i + R() * 0.8) / L.n, L, sz, baseS: m.scale.clone() };
        scene.add(m);
        chunks.push(m);
      }
    }
  }

  // Penta (the real game model, idle pose)
  const penta = new Penguin();
  penta.root.scale.setScalar(1.22);
  penta.root.position.set(-3.0, SHELF_TOP, 3.4);
  const PENTA_YAW = -1.3 + (20 * Math.PI) / 180; // +20° CCW from fa7c10d3 (-1.3): 6° more than c8e21a47, a small piece of the beak still visible
  penta.root.rotation.y = PENTA_YAW;
  scene.add(penta.root);
  penta.ready.then(() => {
    penta.root.traverse((o) => { if (o.isMesh && o !== penta.parts.shadow) { o.castShadow = true; o.material.envMapIntensity = 1.5; } });
    // Title only: hide the eye meshes (materials are cloned per Penguin instance, the game's Penta is untouched)
    for (const m of penta.eyeMats || []) m.visible = false;
    penta.squash = 0;
    penta.squashVel = 0;
    penta.update(0, { ride: true }); // rest pose once; never updated again
    penta.parts.shadow.visible = false; // the real cast shadow is used instead
    penta.root.rotation.y = PENTA_YAW;
    try { renderer.compile(scene, camera); } catch (e) { /* ignore */ }
    frame.compiled = true;
  });

  // ---------------------------------------------------------------- layout (any aspect ratio)
  let aspect = 16 / 9;
  let HEART_X = HEART_BASE.x;
  let HEART_Y = HEART_BASE.y;
  // Foreground unit (ice shelf + Penta + his moon shadow) moves together, never the camera. Framing (16:9): Penta's centre at ~32.5% of the
  // width (was 21%; brought back here after a brief left/back nudge), his feet at ~90% of the height. The camera drift only reaches it at FORE_FOLLOW-fold: the unit follows the drift so it stays put.
  const FORE_X = 0.33, PENTA_X = 0.325, PENTA_FEET = 0.90, FORE_FEET = 0.84, FORE_DY = -0.3, FORE_FOLLOW = 0.94;
  const fore = { x: 0, y: 0, z: 0, scale: 1.22, pdx: 0, pdz: 0 };
  const _ray = new THREE.Vector3();
  function rayAtZ(nx, ny, z) {
    _ray.set(nx, ny, 0.5).unproject(camera).sub(camera.position).normalize();
    const k = (z - camera.position.z) / _ray.z;
    return new THREE.Vector3(camera.position.x + _ray.x * k, camera.position.y + _ray.y * k, z);
  }
  function placeFore(aspect) {
    // feet land at FORE_FEET of the height: lower the unit by FORE_DY, then bring it toward the camera until the feet reach that line
    const ny = 1 - 2 * FORE_FEET, y = SHELF_TOP + FORE_DY;
    let lo = 3.4, hi = 9.2;
    for (let i = 0; i < 24; i++) {
      const z = (lo + hi) / 2;
      const v = new THREE.Vector3(0, y, z).project(camera);
      if (v.y > ny) lo = z; else hi = z;
    }
    const z = (lo + hi) / 2;
    const c = rayAtZ(FORE_X * 2 - 1, 0, z);
    const hw0 = (camBase.z - 3.4) * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * aspect;
    fore.x0 = Math.min(0.6, camBase.x - 0.1 * hw0); // Penta's old x (the shelf was modelled around it)
    fore.y = FORE_DY; fore.z = z - 3.4;
    fore.scale = 1.22 * ((camBase.z - z) / (camBase.z - 3.4)); // keep Penta the same size on screen
    fore.cx = c.x;
    fore.pdx = rayAtZ(PENTA_X * 2 - 1, 0, z).x - c.x; // Penta alone, ~32.5% of the width (restored; still on the ice, scale and facing unchanged)
    // and a little toward the camera so his feet sit lower, near the front-left of the shelf (still on the ice)
    const nyP = 1 - 2 * PENTA_FEET;
    let lo2 = z, hi2 = Math.min(9.4, camBase.z - 1.5);
    for (let i = 0; i < 24; i++) {
      const zz = (lo2 + hi2) / 2;
      const v = new THREE.Vector3(0, y, zz).project(camera);
      if (v.y > nyP) lo2 = zz; else hi2 = zz;
    }
    fore.pdz = (lo2 + hi2) / 2 - z;
    updateFore(0, 0, 0);
  }
  function updateFore(dx, dy, dz) {
    const f = FORE_FOLLOW;
    const x = fore.cx + dx * f, y = fore.y + dy * f, z = 3.4 + fore.z + dz * f;
    shelf.position.set(x - fore.x0 - 0.35, y, z - 3.4); // -0.35: shelf front-right edge at ~55% of the width
    penta.root.position.set(x + fore.pdx, SHELF_TOP + y, z + fore.pdz);
    penta.root.scale.setScalar(fore.scale);
    moon.target.position.copy(penta.root.position);
    moon.position.copy(penta.root.position).addScaledVector(MOON_DIR, 18);
    moon.target.updateMatrixWorld();
  }
  const camBase = new THREE.Vector3(0.4, 1.5, 10.6); // closer + lower: Penta is bigger in the frame
  function layout() {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    aspect = w / Math.max(h, 1);
    // keep ~104 m of the far scene in view horizontally on narrow screens
    const baseV = 38;
    const vfov = aspect >= 1.7 ? baseV : Math.min(78, THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(baseV / 2)) * Math.min(2.6, 1.7 / aspect))));
    camera.fov = vfov;
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    const t = Math.tan(THREE.MathUtils.degToRad(vfov / 2));
    // far scene: scale the whole composition to the visible width
    const visW = 2 * (Math.abs(FAR_Z) + camBase.z) * t * aspect;
    const narrow = aspect < 1.2;
    const s = narrow ? Math.min(1, visW / 94) : Math.min(1, visW / 112); // narrow: the whole far composition shrinks together so logo + heart still fit side by side
    far.scale.setScalar(s);
    mirror.scale.set(s, -s, s);
    HEART_X = narrow ? Math.min(HEART_BASE.x, 38) : Math.min(HEART_BASE.x, (visW / 2 / s) * 0.8);
    HEART_Y = (camBase.y + 0.9) / s + 0.49 * HEART_H; // the heart's bottom tip almost touches the horizon line
    for (const r of [far, mirror]) r.getObjectByName('heart').position.x = HEART_X;
    camera.lookAt(0.3, camBase.y + 2.55, -60); // slight upward pitch: horizon a bit below the centre
    baseQuat.copy(camera.quaternion);

    // Logo: anchored to the top of the screen, as wide as fits (never touching the credits box / heart)
    camera.position.copy(camBase);
    camera.updateMatrixWorld(true);
    placeFore(aspect);
    const D = camBase.z - FAR_Z;
    const visH = 2 * D * t;
    const visWd = visH * aspect;
    const nativeW = 40;
    const nativeH = logo.userData.height;
    // Logo size/proportion is LOCKED to the rest of the composition: same scale factor `s` as the iceberg / heart (it is a child of `far`),
    // and its place in far-space is the one it has on a wide 1.81 window (Saulo's reference), so it never rescales on its own.
    if (!logoRef) {
      const rc = new THREE.PerspectiveCamera(baseV, 1.81, 0.1, 600);
      rc.position.copy(camBase);
      rc.lookAt(0.3, camBase.y + 2.55, -60);
      rc.updateMatrixWorld(true);
      const ray = new THREE.Vector3(0, 1 - 2 * 0.04, 0.5).unproject(rc).sub(camBase).normalize();
      const tt = (FAR_Z - camBase.z) / ray.z;
      const sl0 = LOGO_K * nativeW / 40; // local scale (far-space units per native unit)
      logoRef = { x: camBase.x + ray.x * tt, y: camBase.y + ray.y * tt - nativeH * LOGO_K };
      logoRef.k = sl0;
    }
    logo.scale.setScalar(LOGO_K);
    logo.position.set(logoRef.x - far.position.x, logoRef.y, 0);
  }
  let logoRef = null;
  const LOGO_K = 1.565; // far-space scale of the logo (62.6 / 40: 52% of the visible width of the 1.81 reference window)
  const baseQuat = new THREE.Quaternion();
  layout();
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(layout) : null;
  if (ro) ro.observe(canvas);
  window.addEventListener('resize', layout);

  // ---------------------------------------------------------------- animation
  const clock = new THREE.Clock();
  let t = 0;
  let raf = 0;
  let alive = true;
  const animFar = (root, time) => {
    const lg = root.getObjectByName('logo');
    if (lg) lg.rotation.y = Math.sin(time * 0.35) * 0.035;
    const ht = root.getObjectByName('heart');
    if (ht) {
      ht.position.y = HEART_Y + Math.sin(time * 1.1) * 0.35;
      ht.rotation.y = Math.sin(time * 0.6) * 0.18;
      ht.rotation.z = Math.sin(time * 0.8) * 0.05;
    }
    const gl = root.getObjectByName('glow');
    if (gl) gl.material.opacity = 0.5 + Math.sin(time * 2.1) * 0.12;
  };

  function frame() {
    if (!alive) return;
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, clock.getDelta());
    t += dt;
    // camera: slow drift
    camera.position.set(camBase.x + Math.sin(t * 0.13) * 0.9, camBase.y + Math.sin(t * 0.09) * 0.12, camBase.z + Math.sin(t * 0.07) * 0.4);
    updateFore(camera.position.x - camBase.x, camera.position.y - camBase.y, camera.position.z - camBase.z);
    camera.quaternion.copy(baseQuat);
    camera.rotateY(-Math.sin(t * 0.13) * 0.004);
    sky.position.copy(camera.position);
    stars.position.copy(camera.position);
    sky.material.uniforms.uTime.value = t;
    stars.material.uniforms.uTime.value = t;
    sea.material.uniforms.uTime.value = t;
    sea.material.uniforms.uCam.value.copy(camera.position);
    animFar(far, t);
    animFar(mirror, t);
    {
      const tanH = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * aspect;
      for (const c of chunks) {
        const d = c.userData, L = d.L;
        const half = (camBase.z - c.position.z) * tanH;
        const span = half + 2.5 + d.sz * 2;
        d.u -= (L.v * dt) / (2 * span); // drift to the left
        if (d.u < 0) d.u += 1; // left edge -> back in from the right edge, out of view
        c.position.x = camBase.x - span + d.u * 2 * span;
        c.position.y = -0.05 + Math.sin(t * 0.4 + d.ph) * 0.03 * (0.6 + d.sz * 0.4);
        c.rotation.y += dt * 0.02;
        // near chunks melt away before reaching the ice shelf
        const f = L.fade ? THREE.MathUtils.smoothstep(c.position.x, 2.6, 6.5) : 1;
        c.scale.copy(d.baseS).multiplyScalar(Math.max(0.001, f));
        c.visible = f > 0.01;
      }
    }
    // shooting star every ~4-10 s: random start, angle and length, always above the horizon
    if (!SHOOT.on && t > SHOOT.next) {
      const hy = 500 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), hx = hy * aspect;
      const a = THREE.MathUtils.degToRad(18 + Math.random() * 32);
      const sign = Math.random() < 0.5 ? -1 : 1;
      SHOOT.dx = Math.cos(a) * sign;
      SHOOT.dy = -Math.sin(a);
      SHOOT.sx = (Math.random() * 1.7 - 0.85) * hx;
      SHOOT.sy = (0.3 + Math.random() * 0.62) * hy;
      SHOOT.travel = (0.28 + Math.random() * 0.3) * hx;
      const endY = SHOOT.sy + SHOOT.dy * SHOOT.travel;
      if (endY < 0.02 * hy) SHOOT.travel = Math.max(0.08 * hx, (SHOOT.sy - 0.02 * hy) / -SHOOT.dy);
      SHOOT.len = (0.16 + Math.random() * 0.1) * hx;
      SHOOT.dur = 0.5 + Math.random() * 0.35;
      SHOOT.t0 = t;
      SHOOT.on = true;
      shoot.rotation.z = Math.atan2(SHOOT.dy, SHOOT.dx);
      shoot.scale.set(SHOOT.len, hy * 0.02, 1);
      shoot.visible = true;
    }
    if (SHOOT.on) {
      const k = (t - SHOOT.t0) / SHOOT.dur;
      if (k >= 1) {
        SHOOT.on = false;
        shoot.visible = false;
        SHOOT.next = t + 4 + Math.random() * 6;
      } else {
        shoot.position.x = SHOOT.sx + SHOOT.dx * SHOOT.travel * k;
        shoot.position.y = SHOOT.sy + SHOOT.dy * SHOOT.travel * k;
        shoot.material.uniforms.uA.value = Math.sin(Math.PI * Math.min(1, k * 1.15)) ** 0.6;
      }
    }
    // Penta stands still in the rest pose (no idle / breathing / sway). Yaw stays at PENTA_YAW.
    renderer.render(scene, camera);
    if (!frame.once) {
      frame.once = true;
      window.__titleFrames = 1;
    } else window.__titleFrames++;
    if (!frame.ready && penta.loaded && frame.compiled && window.__titleFrames > 3) {
      frame.ready = true;
      window.__titleReady = true;
      if (onReady) onReady();
    }
  }
  frame();

  return {
    renderer,
    scene,
    camera,
    /** Stop rendering and free the GPU context after the start transition. */
    dispose() {
      if (!alive) return;
      alive = false;
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', layout);
      if (ro) ro.disconnect();
      scene.remove(penta.root); // its geometry is shared with the game's Penta: leave it alone
      scene.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
        for (const m of ms) { if (m.map) m.map.dispose(); m.dispose(); }
      });
      renderer.dispose();
      renderer.forceContextLoss();
    },
    setTime(v) { t = v; },
    forceShootingStar() { SHOOT.next = 0; },
    shootState() { return SHOOT.on ? (t - SHOOT.t0) / SHOOT.dur : -1; },
    pause() { cancelAnimationFrame(raf); },
  };
}
