// Procedural "Penta" (Penguin Adventure) — Pixar-style sculpt built from smooth
// parametric surfaces, baked into a clean pivot hierarchy for glTF export.
// Character faces +Z (glTF convention), Y up, left side = +X. Height = 1.0.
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
    index.push(...b);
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

function featherTextures() {
  const S = 512;
  const CX = 10; // feathers per tile horizontally
  const CY = 9; // rows per tile
  const height = new Float32Array(S * S);
  const tone = new Float32Array(S * S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const fx = (x / S) * CX;
      const fy = (y / S) * CY;
      let best = null;
      // upper rows (smaller j) overlap lower rows: feather tips hang downward
      for (let dj = -1; dj <= 1 && !best; dj++) {
        const j = Math.floor(fy) + dj;
        const off = (((j % 2) + 2) % 2) * 0.5;
        for (let di = -1; di <= 1; di++) {
          const i = Math.floor(fx - off) + di;
          const cx = i + 0.5 + off;
          const cy = j + 0.25;
          const ex = (fx - cx) / 0.62;
          const ey = (fy - cy) / 0.95;
          const val = 1 - ex * ex - ey * ey;
          if (val > 0 && fy > cy - 0.2) {
            if (!best || val > best.val) best = { val, i, j, ey };
          }
        }
      }
      // pick the highest (smallest j) covering feather explicitly
      let h = 0;
      let tn = 1;
      if (best) {
        h = Math.sqrt(best.val) * 0.8 + 0.2 * Math.max(0, best.ey);
        const ii = ((best.i % CX) + CX) % CX;
        const jj = ((best.j % CY) + CY) % CY;
        tn = 0.94 + 0.06 * hash2(ii, jj, 7);
      }
      const fuzz = fbm((x / S) * 64, (y / S) * 64, 64, 64, 3, 2);
      const barbs = Math.sin(((x / S) * CX * 2 + (y / S) * 3) * Math.PI * 7) * 0.04;
      height[y * S + x] = h + fuzz * 0.35 + barbs;
      const low = fbm((x / S) * 4, (y / S) * 4, 4, 4, 11, 3);
      tone[y * S + x] = tn * (0.86 + 0.14 * low) * (0.95 + 0.05 * h);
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
  const normalCanvas = heightToNormalCanvas(height, S, S, 2.2, true);
  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.name = 'PentaFeathers_color';
  map.userData.mimeType = 'image/jpeg';
  const normalMap = new THREE.CanvasTexture(normalCanvas);
  normalMap.wrapS = normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.name = 'PentaFeathers_normal';
  normalMap.userData.mimeType = 'image/jpeg';
  return { map, normalMap };
}

// ---------- body definition ----------
const Y0 = 0.035;
const H = 1.0 - Y0;
const widthM = poleModulated(0.56, [[0.05, 0.23], [0.12, 0.29], [0.25, 0.33], [0.38, 0.325], [0.5, 0.297], [0.57, 0.275], [0.63, 0.272], [0.72, 0.298], [0.8, 0.293], [0.88, 0.258], [0.94, 0.2]], 0.43);
const frontM = poleModulated(0.5, [[0.05, 0.2], [0.12, 0.282], [0.25, 0.338], [0.38, 0.328], [0.5, 0.282], [0.57, 0.248], [0.63, 0.243], [0.72, 0.27], [0.8, 0.268], [0.88, 0.23], [0.94, 0.172]], 0.38);
const backM = poleModulated(0.44, [[0.05, 0.172], [0.12, 0.238], [0.25, 0.278], [0.38, 0.27], [0.5, 0.242], [0.57, 0.226], [0.63, 0.226], [0.72, 0.242], [0.8, 0.24], [0.88, 0.21], [0.94, 0.16]], 0.35);
const XEXP = 2 / 2.25;

function bodyPoint(s, t, out) {
  const yn = (1 - Math.cos(Math.PI * s)) / 2;
  const f = Math.sin(Math.PI * s);
  const w = widthM(yn) * f;
  const zf = frontM(yn) * f;
  const zb = backM(yn) * f;
  const st = Math.sin(t);
  const ct = Math.cos(t);
  const x = w * spow(st, XEXP);
  const z = (ct >= 0 ? zf : zb) * spow(ct, XEXP);
  return out.set(x, Y0 + H * yn, z);
}
function sForY(y) {
  const yn = Math.min(1, Math.max(0, (y - Y0) / H));
  return Math.acos(1 - 2 * yn) / Math.PI;
}
// Surface point on the front of the body at projected (x, y).
function frontSurface(x, y) {
  const s = sForY(y);
  let lo = 0;
  let hi = Math.PI / 2;
  const P = new THREE.Vector3();
  for (let k = 0; k < 40; k++) {
    const mid = (lo + hi) / 2;
    bodyPoint(s, mid, P);
    if (P.x < Math.abs(x)) lo = mid;
    else hi = mid;
  }
  const t = Math.sign(x) * ((lo + hi) / 2);
  bodyPoint(s, t, P);
  // numeric normal
  const e = 1e-3;
  const a = bodyPoint(Math.min(1, s + e), t, new THREE.Vector3()).sub(bodyPoint(s - e, t, new THREE.Vector3()));
  const b = bodyPoint(s, t + e, new THREE.Vector3()).sub(bodyPoint(s, t - e, new THREE.Vector3()));
  const n = new THREE.Vector3().crossVectors(b, a).normalize();
  if (n.z < 0) n.negate();
  return { p: P, n, s, t };
}

// White plumage (belly + throat + twin-lobed face mask). >0 = white.
const bellyTheta = curve([[0.0, 1.28], [0.1, 1.4], [0.22, 1.45], [0.34, 1.32], [0.44, 1.06], [0.51, 0.8], [0.56, 0.6], [0.62, 0.5], [0.67, 0.34], [0.72, -0.6]]);
const EYE = { x: 0.108, y: 0.772 };
function whiteField(t, y, P) {
  let tt = Math.atan2(Math.sin(t), Math.cos(t));
  const belly = (bellyTheta(y) - Math.abs(tt)) * 0.3;
  let face = -1;
  if (Math.cos(tt) > 0.05) {
    const lobe = (cx) => 0.134 - Math.hypot(P.x - cx, (P.y - 0.77) * 0.95);
    const low = 1 - Math.hypot(P.x / 0.215, (P.y - 0.668) / 0.1);
    face = smax(smax(lobe(0.112), lobe(-0.112), 0.012), low * 0.07, 0.03);
    face -= smoothstep(0.3, 0.05, Math.cos(tt)) * 0.2;
  }
  return smax(belly, face, 0.04);
}

function bellyTexture(thetaS, sTop) {
  const S = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(S, S);
  const height = new Float32Array(S * S);
  const P = new THREE.Vector3();
  for (let y = 0; y < S; y++) {
    const v = 1 - (y + 0.5) / S; // flipY
    const s = v * sTop;
    for (let x = 0; x < S; x++) {
      const u = (x + 0.5) / S;
      const t = -thetaS + u * 2 * thetaS;
      bodyPoint(s, t, P);
      const f = whiteField(t, P.y, P);
      const a = smoothstep(-0.0015, 0.0015, f);
      const fuzz = fbm(u * 48, v * 48, 48, 48, 21, 3);
      const tone = 0.955 + 0.045 * fbm(u * 6, v * 6, 6, 6, 5, 3);
      const edge = smoothstep(0.0, 0.02, f); // slightly shaded rim where white meets black
      const g = Math.round(Math.min(1, tone * (0.9 + 0.1 * edge)) * 255);
      const o = (y * S + x) * 4;
      img.data[o] = g;
      img.data[o + 1] = g;
      img.data[o + 2] = g;
      img.data[o + 3] = Math.round(a * 255);
      height[y * S + x] = fuzz;
    }
  }
  ctx.putImageData(img, 0, 0);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.name = 'PentaBelly_color_mask';
  const normalMap = new THREE.CanvasTexture(heightToNormalCanvas(height, S, S, 3.0, false));
  normalMap.name = 'PentaBelly_normal';
  normalMap.userData.mimeType = 'image/jpeg';
  return { map, normalMap };
}

// ---------- parts ----------
function ellipsoid(rx, ry, rz, ws = 32, hs = 20) {
  const g = new THREE.SphereGeometry(1, ws, hs);
  g.scale(rx, ry, rz);
  return g;
}
function cap(radius, angle, ws = 40, hs = 10) {
  const g = new THREE.SphereGeometry(radius, ws, hs, 0, TAU, 0, angle);
  g.rotateX(Math.PI / 2); // cap points +Z
  return g;
}

function buildEyes(side) {
  const fs = frontSurface(side * EYE.x, EYE.y);
  const forward = fs.n.clone().lerp(new THREE.Vector3(0, 0, 1), 0.55).normalize();
  const center = fs.p.clone().addScaledVector(fs.n, -0.012);
  const scale = new THREE.Vector3(0.064, 0.084, 0.046);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), forward);
  // slight outward cant so the eyes sit on the curved face
  const m = new THREE.Matrix4().compose(center, q, scale);
  const look = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.05, side * -0.1, 0));
  const parts = {};
  parts.white = ellipsoid(1, 1, 1, 40, 28).applyMatrix4(m);
  const iris = cap(1.006, 0.64).applyQuaternion(look);
  parts.irisRing = iris.applyMatrix4(m);
  parts.iris = cap(1.011, 0.56).applyQuaternion(look).applyMatrix4(m);
  parts.pupil = cap(1.016, 0.43).applyQuaternion(look).applyMatrix4(m);
  const hl1 = cap(1.022, 0.12, 20, 4).applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.32, side * -0.1 + 0.26, 0)));
  const hl2 = cap(1.022, 0.06, 16, 3).applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(0.16, side * -0.1 - 0.2, 0)));
  parts.catch = mergeGeometries([hl1, hl2]).applyMatrix4(m);
  return parts;
}

// Beak: upper + lower bills share one hinge line (y = HINGE_Y) at the face, so the
// root and the corners (commissures) stay sealed; only the outer tip can open by
// rotating LowerBeakPivot (hinge sits inside the face, behind the beak root).
const BEAK_SMILE = (x, rx) => 0.018 * Math.pow(Math.min(1, Math.abs(x) / rx), 2);
function buildBeak() {
  const fs = frontSurface(0, 0.66);
  const z0 = fs.p.z;
  const HINGE_Y = 0.652;
  const rootZ = z0 - 0.035;

  // Upper bill: flat underside sitting exactly on the hinge line (+ shared smile curve)
  const URX = 0.116;
  const URY = 0.058;
  const URZ = 0.13;
  const upper = ellipsoid(URX, URY, URZ, 48, 28);
  const p = upper.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    let y = p.getY(i);
    let z = p.getZ(i);
    if (y < 0) y *= 0.22; // flat bite plane
    const zn = Math.max(0, z / URZ);
    y -= 0.03 * Math.pow(zn, 3); // soft rounded hook only at the very tip
    y += BEAK_SMILE(x, URX); // corners rise in a smile
    z *= 1 - 0.18 * Math.pow(Math.abs(x) / URX, 2);
    p.setXYZ(i, x, y + URY * 0.22 - 0.002, z); // bottom ≈ hinge line (tiny overlap)
  }
  upper.computeVertexNormals();
  upper.translate(0, HINGE_Y, rootZ);

  // Lower bill: flat top on the same hinge line, nearly as wide so the corners meet
  const LRX = 0.106;
  const LRY = 0.04;
  const LRZ = 0.1;
  const lower = ellipsoid(LRX, LRY, LRZ, 44, 24);
  const lp = lower.attributes.position;
  for (let i = 0; i < lp.count; i++) {
    const x = lp.getX(i);
    let y = lp.getY(i);
    let z = lp.getZ(i);
    if (y > 0) y *= 0.2;
    y += BEAK_SMILE(x, URX);
    z *= 1 - 0.15 * Math.pow(Math.abs(x) / LRX, 2);
    lp.setXYZ(i, x, y - LRY * 0.2 + 0.002, z); // top ≈ hinge line, overlaps the upper bill
  }
  lower.computeVertexNormals();
  lower.translate(0, HINGE_Y, rootZ - 0.006);

  // Mouth interior: fully enclosed by the two closed bills; only seen when the tip opens
  const mouth = ellipsoid(0.07, 0.022, 0.07, 28, 16);
  mouth.translate(0, HINGE_Y - 0.006, rootZ + 0.012);

  // Hinge: on the bite line through the commissures (beak corners), which sit inside
  // the face surface — rotating about it keeps the root/corners sealed, only the tip opens.
  const hinge = new THREE.Vector3(0, HINGE_Y, rootZ - 0.006);
  return { upper, lower, mouth, hinge };
}

function buildWing(side, feathersUv) {
  const L = 0.34;
  const widthW = poleModulated(0.14, [[0.08, 0.056], [0.25, 0.084], [0.45, 0.083], [0.65, 0.069], [0.82, 0.049], [0.93, 0.029]], 0.07);
  const thickW = poleModulated(0.06, [[0.1, 0.026], [0.4, 0.03], [0.7, 0.023], [0.9, 0.014]], 0.03);
  const fn = (s, t, out) => {
    const yn = (1 - Math.cos(Math.PI * s)) / 2;
    const f = Math.sin(Math.PI * s);
    const w = widthW(yn) * f;
    const th = thickW(yn) * f;
    const ct = Math.cos(t);
    const x = (ct >= 0 ? th * 1.15 : th * 0.75) * spow(ct, 0.95); // outer side fuller
    const z = w * spow(Math.sin(t), 0.92);
    const y = 0.04 - L * yn;
    out.set(side * (x + 0.045 * yn * yn), y, z - 0.03 * yn);
    return out;
  };
  // theta 0 = outward face; group 0 = outer (|theta| < pi/2), 1 = inner
  return paramSurface(fn, {
    ns: 48,
    nu: 48,
    t0: -Math.PI,
    t1: Math.PI,
    groups: 2,
    groupFn: (s, t) => (Math.abs(t) < Math.PI / 2 ? 0 : 1),
    uv: (s, t, u) => [u * feathersUv, s * 0.7],
  });
}

function buildTail() {
  const L = 0.16;
  const rx = poleModulated(0.11, [[0.15, 0.06], [0.4, 0.058], [0.7, 0.04], [0.9, 0.02]], 0.02);
  const ry = poleModulated(0.07, [[0.15, 0.04], [0.4, 0.036], [0.7, 0.024], [0.9, 0.012]], 0.015);
  const fn = (s, t, out) => {
    const yn = (1 - Math.cos(Math.PI * s)) / 2;
    const f = Math.sin(Math.PI * s);
    out.set(rx(yn) * f * Math.cos(t), ry(yn) * f * Math.sin(t) - 0.012 * yn * yn, -L * yn + 0.02);
    return out;
  };
  return paramSurface(fn, { ns: 24, nu: 32, uv: (s, t, u) => [u, s * 0.4] });
}

function buildFoot() {
  const parts = [];
  const leg = ellipsoid(0.05, 0.06, 0.05, 20, 14);
  leg.translate(0, 0.03, -0.005);
  parts.push(leg);
  const palm = ellipsoid(0.082, 0.036, 0.085, 32, 18);
  palm.translate(0, -0.038, 0.03);
  parts.push(palm);
  const toeAngles = [-0.5, 0, 0.5];
  for (const a of toeAngles) {
    const toe = ellipsoid(0.038, 0.033, 0.058, 24, 14);
    toe.translate(0, 0, 0.0);
    toe.rotateY(a);
    const d = a === 0 ? 0.105 : 0.092;
    toe.translate(Math.sin(a) * d, -0.044, 0.02 + Math.cos(a) * d);
    parts.push(toe);
  }
  const g = mergeGeometries(parts.map((p) => p.toNonIndexed()));
  const floor = -0.068;
  const p = g.attributes.position;
  const n = g.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    if (p.getY(i) < floor) {
      p.setY(i, floor);
      n.setXYZ(i, 0, -1, 0);
    }
  }
  return g;
}

// ---------- assembly ----------
export function buildPenta() {
  const feathers = featherTextures();
  const belly = bellyTexture(1.95, sForY(0.93));

  const M = {};
  M.feathers = new THREE.MeshPhysicalMaterial({ name: 'PentaFeathers', color: 0x1e2126, roughness: 0.86, metalness: 0, sheen: 1, sheenColor: new THREE.Color(0x59606d), sheenRoughness: 0.55, map: feathers.map, normalMap: feathers.normalMap, normalScale: new THREE.Vector2(0.45, 0.45) });
  M.feathersInner = new THREE.MeshPhysicalMaterial({ name: 'PentaFeathersInner', color: 0x34373e, roughness: 0.88, metalness: 0, sheen: 1, sheenColor: new THREE.Color(0x4a505b), sheenRoughness: 0.6, map: feathers.map, normalMap: feathers.normalMap, normalScale: new THREE.Vector2(0.3, 0.3) });
  M.belly = new THREE.MeshPhysicalMaterial({ name: 'PentaBelly', color: 0xf5f3ef, roughness: 0.86, metalness: 0, sheen: 0.6, sheenColor: new THREE.Color(0xffffff), sheenRoughness: 0.6, map: belly.map, normalMap: belly.normalMap, normalScale: new THREE.Vector2(0.25, 0.25), alphaTest: 0.5, transparent: false });
  M.eyeWhite = new THREE.MeshStandardMaterial({ name: 'PentaEyeWhite', color: 0xfbfbf7, roughness: 0.28, metalness: 0 });
  M.irisRing = new THREE.MeshStandardMaterial({ name: 'PentaIrisRing', color: 0x173f78, roughness: 0.2, metalness: 0 });
  M.iris = new THREE.MeshStandardMaterial({ name: 'PentaIris', color: 0x3a86cf, roughness: 0.18, metalness: 0 });
  M.pupil = new THREE.MeshStandardMaterial({ name: 'PentaPupil', color: 0x07080c, roughness: 0.1, metalness: 0 });
  M.catch = new THREE.MeshStandardMaterial({ name: 'PentaCatchlight', color: 0xffffff, emissive: 0xeaf6ff, emissiveIntensity: 1, roughness: 0.2, metalness: 0 });
  M.beak = new THREE.MeshStandardMaterial({ name: 'PentaBeak', color: 0xf7b318, roughness: 0.42, metalness: 0 });
  M.beakLower = new THREE.MeshStandardMaterial({ name: 'PentaBeakLower', color: 0xf09d0c, roughness: 0.44, metalness: 0 });
  M.mouth = new THREE.MeshStandardMaterial({ name: 'PentaMouth', color: 0xc8402a, roughness: 0.62, metalness: 0 });
  M.feet = new THREE.MeshStandardMaterial({ name: 'PentaFeet', color: 0xf5ae14, roughness: 0.48, metalness: 0 });

  const BODY_PIVOT_Y = 0.04;

  // Torso: seamless pear body + white plumage shell + eyes + beak (one mesh, multiple primitives)
  const body = paramSurface(bodyPoint, { ns: 110, nu: 140, uv: (s, t, u) => [u * 4, s * 3] });
  const sTop = sForY(0.93);
  const shell = paramSurface(bodyPoint, { ns: 90, nu: 110, t0: -1.95, t1: 1.95, s0: 0, s1: sTop, offset: 0.0022, uv: (s, t, u) => [u, s / sTop] });
  const eL = buildEyes(1);
  const eR = buildEyes(-1);
  const beak = buildBeak();
  const torsoParts = [
    [body, M.feathers],
    [shell, M.belly],
    [mergeGeometries([eL.white, eR.white]), M.eyeWhite],
    [mergeGeometries([eL.irisRing, eR.irisRing]), M.irisRing],
    [mergeGeometries([eL.iris, eR.iris]), M.iris],
    [mergeGeometries([eL.pupil, eR.pupil]), M.pupil],
    [mergeGeometries([eL.catch, eR.catch]), M.catch],
    [beak.upper, M.beak],
    [beak.mouth, M.mouth],
  ];
  const torsoGeo = mergeGeometries(torsoParts.map(([g]) => {
    const c = g.index ? g : g;
    c.clearGroups();
    return c;
  }), true);
  torsoGeo.translate(0, -BODY_PIVOT_Y, 0);
  torsoGeo.computeBoundingSphere();
  const torso = new THREE.Mesh(torsoGeo, torsoParts.map(([, m]) => m));
  torso.name = 'TorsoMesh';

  const root = new THREE.Group();
  root.name = 'PentaRoot';
  const bodyPivot = new THREE.Group();
  bodyPivot.name = 'BodyPivot';
  bodyPivot.position.set(0, BODY_PIVOT_Y, 0);
  root.add(bodyPivot);
  bodyPivot.add(torso);

  // Lower bill on its own hinge so future poses (victory / fish / surprise) open only the tip
  const beakPivot = new THREE.Group();
  beakPivot.name = 'LowerBeakPivot';
  beakPivot.position.set(beak.hinge.x, beak.hinge.y - BODY_PIVOT_Y, beak.hinge.z);
  beak.lower.translate(-beak.hinge.x, -beak.hinge.y, -beak.hinge.z);
  const lowerBeak = new THREE.Mesh(beak.lower, M.beakLower);
  lowerBeak.name = 'LowerBeak';
  beakPivot.add(lowerBeak);
  bodyPivot.add(beakPivot);

  // Tail
  const tailPivot = new THREE.Group();
  tailPivot.name = 'TailPivot';
  tailPivot.position.set(0, 0.135 - BODY_PIVOT_Y, -0.175);
  const tail = new THREE.Mesh(buildTail(), M.feathers);
  tail.name = 'Tail';
  tail.rotation.x = 0.32; // points back and slightly down
  tailPivot.add(tail);
  bodyPivot.add(tailPivot);

  // Wings (left = +X)
  for (const [side, tag] of [[1, 'L'], [-1, 'R']]) {
    const pivot = new THREE.Group();
    pivot.name = `Wing_${tag}_Pivot`;
    pivot.position.set(side * 0.25, 0.575 - BODY_PIVOT_Y, -0.015);
    const wing = new THREE.Mesh(buildWing(side, 1), [M.feathers, M.feathersInner]);
    wing.name = `Wing_${tag}`;
    wing.rotation.set(0.12, side * -0.35, side * 0.43); // rest pose baked on the mesh: down, slightly out & back
    pivot.add(wing);
    bodyPivot.add(pivot);
  }

  // Feet
  const footGeo = buildFoot();
  for (const [side, tag] of [[1, 'L'], [-1, 'R']]) {
    const pivot = new THREE.Group();
    pivot.name = `Foot_${tag}_Pivot`;
    pivot.position.set(side * 0.118, 0.073, 0.03);
    const foot = new THREE.Mesh(footGeo.clone(), M.feet);
    foot.name = `Foot_${tag}`;
    foot.rotation.y = side * 0.28; // splayed outward
    pivot.add(foot);
    root.add(pivot);
  }
  return root;
}
