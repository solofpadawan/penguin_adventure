// Procedural MSX Penguin Adventure jumping fish — Pixar-style sculpt, same pipeline as penta-model.js.
// Helpers (lines 4-222) copied from penta-model.js.
import * as THREE from 'three';
import { mergeGeometries } from '../penguin_web/vendor/BufferGeometryUtils.js';

const TAU = Math.PI * 2;

// ---------- helpers ----------
function curve(points) {
  // points: [[x, y], ...] sorted by x. Cubic Hermite with finite-difference tangents.
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const n = xs.length;
  const m = ys.map((_, i) => {
    if (i === 0) return (ys[1] - ys[0]) / (xs[1] - xs[0]);
    if (i === n - 1) return (ys[n - 1] - ys[n - 2]) / (xs[n - 1] - xs[n - 2]);
    return (ys[i + 1] - ys[i - 1]) / (xs[i + 1] - xs[i - 1]);
  });
  return (x) => {
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let i = 0;
    while (x > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i];
    const t = (x - xs[i]) / h;
    const t2 = t * t;
    const t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * m[i + 1];
  };
}
const spow = (v, e) => Math.sign(v) * Math.pow(Math.abs(v), e);
const smoothstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
function smax(a, b, k) {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.max(a, b) + h * h * k * 0.25;
}

// Modulated "spherical" profile: desired dimension at interior yn, divided by
// the pole factor 2*sqrt(yn(1-yn)) so ends are always smoothly rounded.
function poleModulated(endLo, interior, endHi) {
  const pts = [[0, endLo]];
  for (const [yn, d] of interior) pts.push([yn, d / (2 * Math.sqrt(yn * (1 - yn)))]);
  pts.push([1, endHi]);
  return curve(pts);
}

/**
 * Build an indexed parametric surface.
 * fn(s, theta, out) writes the point; s in [0,1] (pole to pole), theta in [t0,t1].
 * groupFn(sMid, thetaMid) -> group index (optional).
 */
function paramSurface(fn, { ns, nu, t0 = 0, t1 = TAU, s0 = 0, s1 = 1, uv = (s, t, u) => [u, s], groupFn = null, groups = 1, offset = 0, normalFn = null }) {
  const P = new THREE.Vector3();
  const A = new THREE.Vector3();
  const B = new THREE.Vector3();
  const C = new THREE.Vector3();
  const D = new THREE.Vector3();
  const N = new THREE.Vector3();
  const pos = [];
  const nor = [];
  const uvs = [];
  const eps = 1e-4;

  const ringCenter = (s) => {
    const c = new THREE.Vector3();
    const tmp = new THREE.Vector3();
    for (let k = 0; k < 24; k++) {
      fn(s, (k / 24) * TAU, tmp);
      c.add(tmp);
    }
    return c.multiplyScalar(1 / 24);
  };

  const normalAt = (s, t, out) => {
    const sc = Math.min(1 - 2e-3, Math.max(2e-3, s));
    fn(Math.min(1, sc + eps), t, A);
    fn(Math.max(0, sc - eps), t, B);
    fn(sc, t + eps, C);
    fn(sc, t - eps, D);
    A.sub(B);
    C.sub(D);
    out.crossVectors(C, A).normalize();
    fn(sc, t, P);
    const rc = ringCenter(sc);
    if (out.dot(P.clone().sub(rc)) < 0) out.negate();
    return out;
  };

  for (let i = 0; i <= ns; i++) {
    const s = s0 + ((s1 - s0) * i) / ns;
    const isPole = s <= 1e-6 || s >= 1 - 1e-6;
    let poleN = null;
    if (isPole) {
      poleN = new THREE.Vector3();
      const sn = s <= 1e-6 ? 0.004 : 0.996;
      for (let k = 0; k < 32; k++) poleN.add(normalAt(sn, (k / 32) * TAU, N));
      poleN.normalize();
    }
    for (let j = 0; j <= nu; j++) {
      const u = j / nu;
      const t = t0 + (t1 - t0) * u;
      fn(s, t, P);
      if (isPole) N.copy(poleN);
      else normalAt(s, t, N);
      if (normalFn) normalFn(s, t, N);
      if (offset) P.addScaledVector(N, offset);
      pos.push(P.x, P.y, P.z);
      nor.push(N.x, N.y, N.z);
      uvs.push(...uv(s, t, u));
    }
  }

  const buckets = Array.from({ length: groups }, () => []);
  const v = (i, j) => i * (nu + 1) + j;
  const pa = new THREE.Vector3();
  const pb = new THREE.Vector3();
  const pc = new THREE.Vector3();
  const tri = (a, b, c, out) => {
    pa.fromArray(pos, a * 3);
    pb.fromArray(pos, b * 3);
    pc.fromArray(pos, c * 3);
    const cr = new THREE.Vector3().subVectors(pb, pa).cross(new THREE.Vector3().subVectors(pc, pa));
    if (cr.lengthSq() < 1e-14) return; // degenerate (pole)
    const avg = new THREE.Vector3().fromArray(nor, a * 3).add(new THREE.Vector3().fromArray(nor, b * 3)).add(new THREE.Vector3().fromArray(nor, c * 3));
    if (cr.dot(avg) < 0) out.push(a, c, b);
    else out.push(a, b, c);
  };
  for (let i = 0; i < ns; i++) {
    for (let j = 0; j < nu; j++) {
      const g = groupFn ? groupFn(s0 + ((s1 - s0) * (i + 0.5)) / ns, t0 + ((t1 - t0) * (j + 0.5)) / nu) : 0;
      const out = buckets[g];
      tri(v(i, j), v(i + 1, j), v(i + 1, j + 1), out);
      tri(v(i, j), v(i + 1, j + 1), v(i, j + 1), out);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  const index = [];
  buckets.forEach((b, gi) => {
    if (groups > 1) geo.addGroup(index.length, b.length, gi);
    for (const k of b) index.push(k);
  });
  geo.setIndex(index);
  return geo;
}

// ---------- procedural tileable textures ----------
function hash2(x, y, seed) {
  let h = (x * 374761393 + y * 668265263 + seed * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
function periodicNoise(x, y, px, py, seed) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const w = (a) => ((a % px) + px) % px;
  const h = (a) => ((a % py) + py) % py;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash2(w(xi), h(yi), seed);
  const b = hash2(w(xi + 1), h(yi), seed);
  const c = hash2(w(xi), h(yi + 1), seed);
  const d = hash2(w(xi + 1), h(yi + 1), seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x, y, px, py, seed, oct = 4) {
  let s = 0;
  let amp = 0.5;
  let f = 1;
  for (let o = 0; o < oct; o++) {
    s += amp * periodicNoise(x * f, y * f, px * f, py * f, seed + o * 17);
    amp *= 0.5;
    f *= 2;
  }
  return s;
}

function heightToNormalCanvas(height, W, Hh, strength, wrap = true) {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = Hh;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(W, Hh);
  const at = (x, y) => {
    if (wrap) {
      x = (x + W) % W;
      y = (y + Hh) % Hh;
    } else {
      x = Math.min(W - 1, Math.max(0, x));
      y = Math.min(Hh - 1, Math.max(0, y));
    }
    return height[y * W + x];
  };
  for (let y = 0; y < Hh; y++) {
    for (let x = 0; x < W; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
      const dy = (at(x, y + 1) - at(x, y - 1)) * strength; // canvas y is down; flipY makes it +v up
      let nx = -dx;
      let ny = dy;
      let nz = 1;
      const l = Math.hypot(nx, ny, nz);
      nx /= l;
      ny /= l;
      nz /= l;
      const o = (y * W + x) * 4;
      img.data[o] = Math.round((nx * 0.5 + 0.5) * 255);
      img.data[o + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      img.data[o + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      img.data[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

// =====================================================================
// FISH. Faces +Z (head), Y up, left side = +X. Body length ~0.9 (snout->peduncle),
// total with tail ~1.18. Origin = body centre (BodyPivot).
// Reference: MSX sprite pattern 0x94 (colour 14 grey / colour 6 red): big round
// head with a single dark eye, notch mouth, gill gap, pointed dorsal fin swept back,
// small ray fins under the head, curved forked tail.
// =====================================================================
const Z_FRONT = 0.47;
const Z_BACK = -0.43;
const LEN = Z_FRONT - Z_BACK;
const hTopM = poleModulated(0.40, [[0.06, 0.165], [0.16, 0.235], [0.3, 0.272], [0.45, 0.258], [0.6, 0.205], [0.75, 0.13], [0.86, 0.085], [0.93, 0.068]], 0.11);
const hBotM = poleModulated(0.40, [[0.06, 0.17], [0.16, 0.245], [0.3, 0.288], [0.45, 0.272], [0.6, 0.2], [0.75, 0.118], [0.86, 0.078], [0.93, 0.064]], 0.10);
const wM = poleModulated(0.30, [[0.06, 0.125], [0.16, 0.158], [0.3, 0.168], [0.45, 0.152], [0.6, 0.118], [0.75, 0.075], [0.86, 0.048], [0.93, 0.038]], 0.06);
const cM = curve([[0, -0.03], [0.3, 0.0], [0.7, 0.015], [1, 0.03]]);
const SEXP = 0.9;
const zToYn = (z) => (Z_FRONT - z) / LEN;
const ynToS = (yn) => Math.acos(1 - 2 * Math.min(1, Math.max(0, yn))) / Math.PI;

function gillSg(ct) { return 0.335 - 0.05 * ct * ct; }
function fishPoint(s, t, out) {
  const yn = (1 - Math.cos(Math.PI * s)) / 2;
  const f = Math.sin(Math.PI * s);
  const st = Math.sin(t);
  const ct = Math.cos(t);
  let ht = hTopM(yn) * f;
  let hb = hBotM(yn) * f;
  let w = wM(yn) * f;
  // sculpted gill groove (curved arc) + soft operculum lip in front of it
  const side = smoothstep(0.2, 0.55, Math.abs(st)) * (1 - smoothstep(0.82, 0.95, Math.abs(ct)));
  const d = yn - gillSg(ct);
  const groove = Math.exp(-((d / 0.011) ** 2));
  const lip = Math.exp(-(((d + 0.022) / 0.018) ** 2));
  const k = 1 - side * (0.045 * groove - 0.018 * lip);
  // little cheek puff under the eye
  const cheek = 1 + 0.035 * Math.exp(-(((yn - 0.2) / 0.08) ** 2)) * smoothstep(0.1, 0.6, -ct + 0.6) * smoothstep(0.2, 0.7, Math.abs(st));
  w *= k * cheek;
  ht *= k;
  hb *= k * cheek;
  const x = w * spow(st, SEXP);
  const y = cM(yn) + (ct >= 0 ? ht : hb) * spow(ct, SEXP);
  return out.set(x, y, Z_FRONT - yn * LEN);
}
function surface(s, t) {
  const P = new THREE.Vector3();
  const A = new THREE.Vector3();
  const B = new THREE.Vector3();
  const C = new THREE.Vector3();
  const D = new THREE.Vector3();
  fishPoint(s, t, P);
  fishPoint(s + 1e-4, t, A);
  fishPoint(s - 1e-4, t, B);
  fishPoint(s, t + 1e-4, C);
  fishPoint(s, t - 1e-4, D);
  const N = new THREE.Vector3().crossVectors(C.sub(D), A.sub(B)).normalize();
  const axis = new THREE.Vector3(0, cM((1 - Math.cos(Math.PI * s)) / 2), P.z);
  if (N.dot(P.clone().sub(axis)) < 0) N.negate();
  return { P, N };
}

// ---------- textures ----------
function scaleTextures() {
  const S = 512;
  const CX = 12;
  const CY = 12;
  const height = new Float32Array(S * S);
  const tone = new Float32Array(S * S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const fx = (x / S) * CX;
      const fy = (y / S) * CY;
      let best = null;
      // rows with larger j overlap: scales point toward +v (toward the tail)
      for (let dj = 1; dj >= -1; dj--) {
        const j = Math.floor(fy) + dj;
        const off = (((j % 2) + 2) % 2) * 0.5;
        for (let di = -1; di <= 1; di++) {
          const i = Math.floor(fx - off) + di;
          const cx = i + 0.5 + off;
          const cy = j - 0.15;
          const ex = (fx - cx) / 0.66;
          const ey = (fy - cy) / 0.82;
          const val = 1 - ex * ex - ey * ey;
          if (val > 0 && fy > cy - 0.05) {
            if (!best || j > best.j || (j === best.j && val > best.val)) best = { val, i, j, ey };
          }
        }
      }
      let h = 0;
      let tn = 1;
      if (best) {
        h = Math.pow(best.val, 0.35) * (0.55 + 0.45 * best.ey);
        const ii = ((best.i % CX) + CX) % CX;
        const jj = ((best.j % CY) + CY) % CY;
        tn = 0.95 + 0.05 * hash2(ii, jj, 5);
        tn *= 0.93 + 0.07 * Math.min(1, best.val * 3); // darker scale rim
      }
      const fuzz = fbm((x / S) * 32, (y / S) * 32, 32, 32, 9, 2);
      height[y * S + x] = h * 0.8 + fuzz * 0.12;
      const low = fbm((x / S) * 4, (y / S) * 4, 4, 4, 21, 3);
      tone[y * S + x] = tn * (0.92 + 0.08 * low);
    }
  }
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = S;
  colorCanvas.height = S;
  const ctx = colorCanvas.getContext('2d');
  const img = ctx.createImageData(S, S);
  for (let k = 0; k < S * S; k++) {
    const g = Math.round(Math.min(1, tone[k]) * 255);
    img.data[k * 4] = g;
    img.data[k * 4 + 1] = g;
    img.data[k * 4 + 2] = g;
    img.data[k * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const normalCanvas = heightToNormalCanvas(height, S, S, 1.6, true);
  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.name = 'FishScales_color';
  map.userData.mimeType = 'image/jpeg';
  const normalMap = new THREE.CanvasTexture(normalCanvas);
  normalMap.wrapS = normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.name = 'FishScales_normal';
  normalMap.userData.mimeType = 'image/jpeg';
  return { map, normalMap };
}

// ---------- geometry helpers ----------
function withColor(geo, fn = () => 1) {
  const n = geo.attributes.position.count;
  const c = new Float32Array(n * 3);
  const uv = geo.attributes.uv;
  const nor = geo.attributes.normal;
  const pos = geo.attributes.position;
  for (let i = 0; i < n; i++) {
    const v = fn(i, { uv, nor, pos });
    c[i * 3] = c[i * 3 + 1] = c[i * 3 + 2] = v;
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  return geo;
}
function basisMatrix(origin, ax, ay) {
  const X = ax.clone().normalize();
  const Y = ay.clone().addScaledVector(X, -ay.dot(X)).normalize();
  const Z = new THREE.Vector3().crossVectors(X, Y);
  return new THREE.Matrix4().makeBasis(X, Y, Z).setPosition(origin);
}
function ellipsoid(r, sx, sy, sz, seg = 32) {
  const g = new THREE.SphereGeometry(r, seg, Math.round(seg * 0.75));
  g.scale(sx, sy, sz);
  return g;
}
function orientTo(geo, dir, center) {
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir.clone().normalize());
  geo.applyQuaternion(q);
  geo.translate(center.x, center.y, center.z);
  return geo;
}

/**
 * Fin membrane: base along local X (len), grows along local +Y (ext(s)), thickness ±Z.
 * Ray ridges + scalloped edge. Closed lens-shaped surface, base buried in the body.
 */
function finGeo({ len, ext, thick = 0.02, sweep = () => 0, rays = 7, scallop = 0.05, curl = 0, ns = 64, nu = 40 }) {
  const fn = (s, t, out) => {
    const r = (1 - Math.cos(t)) / 2;
    const sd = Math.sin(t);
    const e = ext(s) * (1 - scallop * (0.5 + 0.5 * Math.cos(TAU * rays * s)) * r * r);
    const rayMod = 0.6 + 0.4 * Math.abs(Math.cos(Math.PI * rays * s));
    const close = Math.pow(Math.sin(Math.PI * s), 0.5);
    const th = thick * close * (1 - 0.8 * r) * (0.7 + 0.3 * rayMod) + 0.0015 * close;
    const x = (s - 0.5) * len + sweep(s) * r * e;
    const y = r * e;
    const z = th * sd + curl * r * r * e;
    return out.set(x, y, z);
  };
  const g = paramSurface(fn, { ns, nu, uv: (s, t) => [s, (1 - Math.cos(t)) / 2] });
  return withColor(g, (i, { uv }) => 0.8 + 0.2 * uv.getY(i));
}

function buildEye(side) {
  const ynE = 0.215;
  const { P, N } = surface(ynToS(ynE), side * 0.86);
  const dir = N.clone().add(new THREE.Vector3(0, 0.05, 0.62)).normalize();
  const R = 0.098;
  const flat = 0.66;
  const center = P.clone().addScaledVector(N, -0.026);
  const white = orientTo(ellipsoid(R, 1, 1.08, flat, 40), dir, center);
  const irisC = center.clone().addScaledVector(dir, R * flat - 0.012);
  const iris = orientTo(ellipsoid(0.056, 1, 1.06, 0.34, 32), dir, irisC);
  const pupilC = center.clone().addScaledVector(dir, R * flat - 0.004);
  const pupil = orientTo(ellipsoid(0.037, 1, 1.06, 0.3, 28), dir, pupilC);
  // catchlights (big + small), toward the upper-front
  const up = new THREE.Vector3(0, 1, 0).addScaledVector(dir, -dir.y).normalize();
  const right = new THREE.Vector3().crossVectors(dir, up).normalize();
  const c1 = center.clone().addScaledVector(dir, R * flat + 0.002).addScaledVector(up, 0.024).addScaledVector(right, -side * 0.016);
  const c2 = center.clone().addScaledVector(dir, R * flat - 0.002).addScaledVector(up, -0.02).addScaledVector(right, side * 0.02);
  const catchG = mergeGeometries([orientTo(ellipsoid(0.0125, 1, 1, 0.5, 16), dir, c1), orientTo(ellipsoid(0.0062, 1, 1, 0.5, 12), dir, c2)]);
  // soft socket / lid ring blending the eye into the body
  const lid = new THREE.TorusGeometry(R * 0.98, 0.014, 14, 64);
  lid.scale(1, 1.08, 1);
  orientTo(lid, dir, P.clone().addScaledVector(N, -0.004));
  return { white, iris, pupil, catch: catchG, lid };
}

function buildMouth() {
  // find front surface point slightly below the snout centre
  const targetY = cM(0) - 0.04;
  let best = null;
  for (let i = 1; i < 400; i++) {
    const s = (i / 400) * 0.3;
    const { P, N } = surface(s, Math.PI);
    if (!best || Math.abs(P.y - targetY) < Math.abs(best.P.y - targetY)) best = { P, N };
  }
  const { P, N } = best;
  const dir = N.clone().add(new THREE.Vector3(0, 0, 0.9)).normalize();
  const inner = orientTo(ellipsoid(0.034, 1.25, 0.72, 0.55, 28), dir, P.clone().addScaledVector(dir, -0.004));
  const lips = new THREE.TorusGeometry(0.036, 0.0135, 16, 56);
  lips.scale(1.28, 0.78, 1);
  orientTo(lips, dir, P.clone().addScaledVector(dir, 0.004));
  const tongue = orientTo(ellipsoid(0.02, 1.2, 0.5, 0.6, 16), dir, P.clone().addScaledVector(dir, 0.0).add(new THREE.Vector3(0, -0.012, 0)));
  return { inner, lips, tongue };
}

function topY(z) { const yn = zToYn(z); const f = Math.sin(Math.PI * ynToS(yn)); return cM(yn) + hTopM(yn) * f; }
function botY(z) { const yn = zToYn(z); const f = Math.sin(Math.PI * ynToS(yn)); return cM(yn) - hBotM(yn) * f; }
function halfW(z) { const yn = zToYn(z); const f = Math.sin(Math.PI * ynToS(yn)); return wM(yn) * f; }

// ---------- assembly ----------
export function buildFish() {
  const scales = scaleTextures();
  const M = {};
  M.body = new THREE.MeshPhysicalMaterial({
    name: 'FishBody', color: 0xc4d9e4, roughness: 0.46, metalness: 0.05, vertexColors: true,
    map: scales.map, normalMap: scales.normalMap, normalScale: new THREE.Vector2(0.38, 0.38),
    clearcoat: 0.3, clearcoatRoughness: 0.38, iridescence: 0.35, iridescenceIOR: 1.35, iridescenceThicknessRange: [180, 420],
    sheen: 0.35, sheenColor: new THREE.Color(0xdff4ff), sheenRoughness: 0.5,
  });
  M.fins = new THREE.MeshPhysicalMaterial({
    name: 'FishFins', color: 0x9fd2e6, roughness: 0.5, metalness: 0, vertexColors: true,
    clearcoat: 0.2, clearcoatRoughness: 0.4, sheen: 0.4, sheenColor: new THREE.Color(0xe8fbff), sheenRoughness: 0.5,
    iridescence: 0.25, iridescenceIOR: 1.3, iridescenceThicknessRange: [200, 400],
  });
  M.lips = new THREE.MeshStandardMaterial({ name: 'FishLips', color: 0xf09a9a, roughness: 0.45, metalness: 0, vertexColors: true });
  M.mouth = new THREE.MeshStandardMaterial({ name: 'FishMouth', color: 0x4a1420, roughness: 0.7, metalness: 0, vertexColors: true });
  M.tongue = new THREE.MeshStandardMaterial({ name: 'FishTongue', color: 0xe5606a, roughness: 0.55, metalness: 0, vertexColors: true });
  M.eyeWhite = new THREE.MeshStandardMaterial({ name: 'FishEyeWhite', color: 0xfbfbf7, roughness: 0.25, metalness: 0, vertexColors: true });
  M.iris = new THREE.MeshStandardMaterial({ name: 'FishIris', color: 0x1d3f6e, roughness: 0.2, metalness: 0, vertexColors: true });
  M.pupil = new THREE.MeshStandardMaterial({ name: 'FishPupil', color: 0x06070b, roughness: 0.1, metalness: 0, vertexColors: true });
  M.catch = new THREE.MeshStandardMaterial({ name: 'FishCatchlight', color: 0xffffff, emissive: 0xeaf6ff, emissiveIntensity: 1, roughness: 0.2, metalness: 0, vertexColors: true });

  // body (vertex colour = back-to-belly shading that survives colour swaps)
  const body = paramSurface(fishPoint, { ns: 120, nu: 140, uv: (s, t, u) => [u * 2, s * 2] });
  withColor(body, (i, { pos }) => {
    const z = pos.getZ(i);
    const yn = zToYn(z);
    const f = Math.sin(Math.PI * ynToS(yn));
    const c = cM(yn);
    const h = Math.max(1e-3, (pos.getY(i) - c) / ((pos.getY(i) > c ? hTopM(yn) : hBotM(yn)) * f + 1e-4));
    const v = Math.max(-1, Math.min(1, h));
    return 0.62 + 0.38 * smoothstep(0.75, -0.55, v);
  });

  // fins (medial: dorsal, pelvic pair, anal) — part of BodyMesh
  const dz1 = 0.2, dz2 = -0.16;
  const dorsal = finGeo({ len: dz1 - dz2, thick: 0.024, rays: 7, scallop: 0.06, ext: (s) => 0.205 * Math.pow(Math.sin(Math.PI * Math.min(1, s * 1.05)), 0.75) * (0.45 + 0.75 * s), sweep: () => 0.75 });
  dorsal.applyMatrix4(basisMatrix(new THREE.Vector3(0, (topY(dz1) + topY(dz2)) / 2 - 0.045, (dz1 + dz2) / 2), new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, 1, 0)));
  const fins = [dorsal];
  for (const side of [1, -1]) {
    const pz = -0.02;
    const pel = finGeo({ len: 0.11, thick: 0.016, rays: 5, scallop: 0.07, ext: (s) => 0.12 * Math.pow(Math.sin(Math.PI * s), 0.7) * (0.5 + 0.6 * s), sweep: () => 0.9 });
    pel.applyMatrix4(basisMatrix(new THREE.Vector3(side * 0.055, botY(pz) + 0.035, pz), new THREE.Vector3(0, 0.15, -1), new THREE.Vector3(side * 0.55, -1, 0)));
    fins.push(pel);
  }
  const az1 = -0.15, az2 = -0.31;
  const anal = finGeo({ len: az1 - az2, thick: 0.016, rays: 6, scallop: 0.06, ext: (s) => 0.09 * Math.pow(Math.sin(Math.PI * s), 0.7) * (0.6 + 0.5 * s), sweep: () => 0.7 });
  anal.applyMatrix4(basisMatrix(new THREE.Vector3(0, (botY(az1) + botY(az2)) / 2 + 0.03, (az1 + az2) / 2), new THREE.Vector3(0, -0.2, -1), new THREE.Vector3(0, -1, 0)));
  fins.push(anal);

  const eL = buildEye(1);
  const eR = buildEye(-1);
  const mouth = buildMouth();
  const W = (g) => (g.attributes.color ? g : withColor(g));
  const parts = [
    [mergeGeometries([body, W(eL.lid), W(eR.lid)].map((g) => g)), M.body],
    [mergeGeometries(fins), M.fins],
    [mergeGeometries([W(eL.white), W(eR.white)]), M.eyeWhite],
    [mergeGeometries([W(eL.iris), W(eR.iris)]), M.iris],
    [mergeGeometries([W(eL.pupil), W(eR.pupil)]), M.pupil],
    [mergeGeometries([W(eL.catch), W(eR.catch)]), M.catch],
    [W(mouth.lips), M.lips],
    [W(mouth.inner), M.mouth],
    [W(mouth.tongue), M.tongue],
  ];
  const bodyGeo = mergeGeometries(parts.map(([g]) => { g.clearGroups(); return g; }), true);
  bodyGeo.computeBoundingSphere();
  const bodyMesh = new THREE.Mesh(bodyGeo, parts.map(([, m]) => m));
  bodyMesh.name = 'BodyMesh';

  const root = new THREE.Group();
  root.name = 'FishRoot';
  const bodyPivot = new THREE.Group();
  bodyPivot.name = 'BodyPivot';
  root.add(bodyPivot);
  bodyPivot.add(bodyMesh);

  // Tail: peduncle bridge (FishBody) + forked caudal fin (FishFins); pivot at the tail base
  const TZ = -0.34;
  const tailPivot = new THREE.Group();
  tailPivot.name = 'TailPivot';
  const tcy = (topY(TZ) + botY(TZ)) / 2;
  tailPivot.position.set(0, tcy, TZ);
  const bridge = withColor(ellipsoid(1, 0.036, 0.062, 0.1, 32), (i, { pos }) => 0.62 + 0.38 * smoothstep(0.04, -0.05, pos.getY(i)));
  bridge.translate(0, 0, -0.045);
  const caudal = finGeo({
    len: 0.2, thick: 0.022, rays: 10, scallop: 0.035, ns: 96,
    ext: (s) => 0.34 * (0.4 + 0.6 * Math.pow(Math.abs(2 * s - 1), 1.4)) * Math.pow(Math.sin(Math.PI * s), 0.22),
    sweep: (s) => (2 * s - 1) * 0.9,
  });
  caudal.applyMatrix4(basisMatrix(new THREE.Vector3(0, 0, -0.085), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, -1)));
  const tailGeo = mergeGeometries([bridge, caudal], true);
  const tail = new THREE.Mesh(tailGeo, [M.body, M.fins]);
  tail.name = 'TailMesh';
  tailPivot.add(tail);
  bodyPivot.add(tailPivot);

  // Pectoral fins: pivot at the fin root on each side, just behind the gill
  for (const [side, tag] of [[1, 'L'], [-1, 'R']]) {
    const yn = 0.4;
    const { P, N } = surface(ynToS(yn), side * 1.85);
    const pivot = new THREE.Group();
    pivot.name = `Fin_${tag}_Pivot`;
    pivot.position.copy(P).addScaledVector(N, -0.012);
    const pec = finGeo({ len: 0.075, thick: 0.017, rays: 5, scallop: 0.06, ext: (s) => 0.19 * Math.pow(Math.sin(Math.PI * s), 0.55) * (0.75 + 0.35 * s), sweep: () => 0.25 });
    pec.applyMatrix4(basisMatrix(new THREE.Vector3(), new THREE.Vector3(0, 1, 0.25), new THREE.Vector3(side * 0.5, -0.1, -1)));
    const fin = new THREE.Mesh(pec, M.fins);
    fin.name = `Fin_${tag}`;
    pivot.add(fin);
    bodyPivot.add(pivot);
  }
  return root;
}
