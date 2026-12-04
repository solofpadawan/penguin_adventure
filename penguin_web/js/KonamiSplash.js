import * as THREE from 'three';

/*
 * 3D Konami boot logo for the first screen. Paths are the hand-built Hinotori
 * vector (`/workspace/hinotori/web/konami.js`: two S-bands, sheared KONAMI, ®),
 * extruded with a slight bevel, painted white on the MSX1 palette blue (#5455ed).
 */

export const KONAMI_BG = 0x5455ed;

const EL = [[68.73, 64], [65.45, 72.54], [65.8, 78.59], [55.18, 80.04], [44.02, 81.57], [44.22, 87.4], [40.84, 96]];
const ER = [[85.27, 64], [82.52, 71.69], [81.45, 77.8], [73.55, 79.45], [66.37, 80.95], [62.14, 78.69], [57.58, 96]];
const SHEAR = 5 / 16;
const SHEAR_PIVOT = 95.5;
const K = 0.5523;

const xy = (x, y) => [x, -y];
const sh = (x, y) => [x + (SHEAR_PIVOT - y) * SHEAR, y];

function addBez(s, a, b, c) {
  s.bezierCurveTo(a[0], a[1], b[0], b[1], c[0], c[1]);
}

function bandShape(dx, dy) {
  const t = (E) => E.map(([x, y]) => xy(x + dx, y + dy));
  const e = t(EL), r = t(ER);
  const s = new THREE.Shape();
  s.moveTo(e[0][0], e[0][1]);
  addBez(s, e[1], e[2], e[3]);
  addBez(s, e[4], e[5], e[6]);
  s.lineTo(r[6][0], r[6][1]);
  addBez(s, r[5], r[4], r[3]);
  addBez(s, r[2], r[1], r[0]);
  s.closePath();
  return s;
}

function polyShape(pts, map = (x, y) => [x, y]) {
  const s = new THREE.Shape();
  const q = pts.map(([x, y]) => xy(...map(x, y)));
  s.moveTo(q[0][0], q[0][1]);
  for (let i = 1; i < q.length; i++) s.lineTo(q[i][0], q[i][1]);
  s.closePath();
  return s;
}

function pathFromPts(pts, map = (x, y) => [x, y]) {
  const p = new THREE.Path();
  const q = pts.map(([x, y]) => xy(...map(x, y)));
  p.moveTo(q[0][0], q[0][1]);
  for (let i = 1; i < q.length; i++) p.lineTo(q[i][0], q[i][1]);
  p.closePath();
  return p;
}

/** Rounded rect in MSX pixels (y down). `map` is applied before Y-flip (shear for letters). */
function rrectShape(x0, y0, x1, y1, rx, ry, map = (x, y) => [x, y]) {
  const P = (x, y) => xy(...map(x, y));
  const s = new THREE.Shape();
  const a = P(x0 + rx, y0);
  s.moveTo(a[0], a[1]);
  s.lineTo(...P(x1 - rx, y0));
  addBez(s, P(x1 - rx + K * rx, y0), P(x1, y0 + ry - K * ry), P(x1, y0 + ry));
  s.lineTo(...P(x1, y1 - ry));
  addBez(s, P(x1, y1 - ry + K * ry), P(x1 - rx + K * rx, y1), P(x1 - rx, y1));
  s.lineTo(...P(x0 + rx, y1));
  addBez(s, P(x0 + rx - K * rx, y1), P(x0, y1 - ry + K * ry), P(x0, y1 - ry));
  s.lineTo(...P(x0, y0 + ry));
  addBez(s, P(x0, y0 + ry - K * ry), P(x0 + rx - K * rx, y0), P(x0 + rx, y0));
  s.closePath();
  return s;
}

function rrectHole(x0, y0, x1, y1, rx, ry, map) {
  const P = (x, y) => xy(...map(x, y));
  const p = new THREE.Path();
  p.moveTo(...P(x0 + rx, y0));
  p.bezierCurveTo(...P(x0 + rx - K * rx, y0), ...P(x0, y0 + ry - K * ry), ...P(x0, y0 + ry));
  p.lineTo(...P(x0, y1 - ry));
  p.bezierCurveTo(...P(x0, y1 - ry + K * ry), ...P(x0 + rx - K * rx, y1), ...P(x0 + rx, y1));
  p.lineTo(...P(x1 - rx, y1));
  p.bezierCurveTo(...P(x1 - rx + K * rx, y1), ...P(x1, y1 - ry + K * ry), ...P(x1, y1 - ry));
  p.lineTo(...P(x1, y0 + ry));
  p.bezierCurveTo(...P(x1, y0 + ry - K * ry), ...P(x1 - rx + K * rx, y0), ...P(x1 - rx, y0));
  p.closePath();
  return p;
}

function letterShapes() {
  const m = (x, y) => sh(x, y);
  const rect = (x0, x1, y0 = 80, y1 = 96) => polyShape([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], m);
  const out = [];
  // K
  out.push(rect(101, 105.2));
  out.push(polyShape([[110.3, 80], [115.4, 80], [110.6, 87.2], [115.2, 96], [110, 96], [105.6, 88.6], [104.6, 88.6], [104.6, 86.8], [105.8, 86.8]], m));
  // O
  const O = rrectShape(114.7, 80, 130.5, 96, 6.2, 5.6, m);
  O.holes.push(rrectHole(119.7, 82.2, 125.6, 93.8, 2.9, 3.4, m));
  out.push(O);
  // N
  out.push(rect(131.9, 136.2));
  out.push(rect(143.1, 147.4));
  out.push(polyShape([[134, 80], [139.4, 80], [144.2, 96], [140.8, 96]], m));
  // A
  const A = polyShape([[153.2, 80], [158.5, 80], [163.1, 96], [159.6, 96], [158.6, 92.5], [152.6, 92.5], [151.8, 96], [147.8, 96]], m);
  A.holes.push(pathFromPts([[155.8, 82.6], [153.8, 89.6], [158.4, 89.6]], m));
  out.push(A);
  // M
  out.push(polyShape([[164.2, 80], [169, 80], [173.8, 88.4], [178.6, 80], [183.4, 80], [183.4, 96], [178.9, 96], [178.9, 87], [173.8, 96], [168.4, 86.5], [168.4, 96], [164.2, 96]], m));
  // I
  out.push(rect(185.9, 190.4));
  return out;
}

/** ® as a filled ring + a small R (Hinotori draws these as strokes; we thicken them for extrusion). */
function regShapes() {
  const cx = 199, cy = 92, ro = 4.025, ri = 2.975;
  const ring = new THREE.Shape();
  ring.absarc(cx, -cy, ro, 0, Math.PI * 2, false);
  const hole = new THREE.Path();
  hole.absarc(cx, -cy, ri, 0, Math.PI * 2, true);
  ring.holes.push(hole);

  const w = 0.48; // half of ~0.9 stroke
  // stem
  const stem = polyShape([
    [197.6 - w, 89.7], [197.6 + w, 89.7], [197.6 + w, 94.4], [197.6 - w, 94.4],
  ]);
  // bowl (solid D with a small counter, readable when extruded)
    const bowlSolid = new THREE.Shape();
  bowlSolid.moveTo(...xy(197.6 + w, 89.8));
  bowlSolid.lineTo(...xy(199.4, 89.8));
  bowlSolid.bezierCurveTo(...xy(201.35, 89.8), ...xy(201.35, 92.1), ...xy(199.4, 92.1));
  bowlSolid.lineTo(...xy(197.6 + w, 92.1));
  bowlSolid.closePath();
  const bowlHole = new THREE.Path();
  bowlHole.moveTo(...xy(197.6 + w, 90.55));
  bowlHole.lineTo(...xy(197.6 + w, 91.35));
  bowlHole.lineTo(...xy(199.25, 91.35));
  bowlHole.bezierCurveTo(...xy(200.25, 91.35), ...xy(200.25, 90.55), ...xy(199.25, 90.55));
  bowlHole.closePath();
  bowlSolid.holes.push(bowlHole);

  // leg
  const ang = Math.atan2(94.3 - 92.1, 200.7 - 199.2);
  const nx = Math.sin(ang) * w, ny = Math.cos(ang) * w;
  const leg = polyShape([
    [199.15 - nx, 92.05 + ny],
    [199.15 + nx, 92.05 - ny],
    [200.75 + nx, 94.35 - ny],
    [200.75 - nx, 94.35 + ny],
  ]);

  return [ring, stem, bowlSolid, leg];
}

function allShapes() {
  return [bandShape(0, 0), bandShape(12, 16), ...letterShapes(), ...regShapes()];
}

function centerShapes(shapes) {
  const box = new THREE.Box2();
  const bump = (x, y) => box.expandByPoint(new THREE.Vector2(x, y));
  const walk = (path) => {
    const pts = path.getPoints(24);
    for (const p of pts) bump(p.x, p.y);
  };
  for (const s of shapes) {
    walk(s);
    for (const h of s.holes) walk(h);
  }
  const c = new THREE.Vector2();
  box.getCenter(c);
  const shift = (path) => {
    const pts = path.curves?.length != null ? null : null;
    path.curves.forEach((cv) => {
      if (cv.v1) { cv.v1.x -= c.x; cv.v1.y -= c.y; }
      if (cv.v2) { cv.v2.x -= c.x; cv.v2.y -= c.y; }
      if (cv.v0) { cv.v0.x -= c.x; cv.v0.y -= c.y; }
      if (cv.aX != null) { cv.aX -= c.x; cv.aY -= c.y; }
    });
    if (path.currentPoint) { path.currentPoint.x -= c.x; path.currentPoint.y -= c.y; }
  };
  // Curve shifting is fragile. Translate the finished mesh group instead.
  return { shapes, center: c, size: box.getSize(new THREE.Vector2()) };
}

function extrudeLogo() {
  const { shapes, center, size } = centerShapes(allShapes());
  const params = {
    depth: 7.2,
    bevelEnabled: true,
    bevelThickness: 0.32,
    bevelSize: 0.26,
    bevelSegments: 2,
    curveSegments: 18,
  };
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.34,
    metalness: 0.06,
    envMapIntensity: 0.4,
  });
  const group = new THREE.Group();
  shapes.forEach((s, i) => {
    const geo = new THREE.ExtrudeGeometry(s, params);
    geo.translate(-center.x, -center.y, -params.depth / 2);
    const mesh = new THREE.Mesh(geo, mat);
    if (i === 1) { // second band overlaps the first; avoid z-fighting
      mesh.material = mat.clone();
      mesh.material.polygonOffset = true;
      mesh.material.polygonOffsetFactor = -1;
      mesh.material.polygonOffsetUnits = -1;
    }
    group.add(mesh);
  });
  group.userData.size = size;
  return { group, mat, size };
}


function flakeTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 30);
  grd.addColorStop(0, 'rgba(255,255,255,0.95)');
  grd.addColorStop(0.35, 'rgba(255,255,255,0.5)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** One cheap Points cloud. `front` sits closer to the camera than the logo; otherwise behind. */
function makeSnow(n, { size, front, tex, flakeSize }) {
  const pos = new Float32Array(n * 3);
  const speed = new Float32Array(n);
  const drift = new Float32Array(n);
  const wind = new Float32Array(n);
  const phase = new Float32Array(n);
  const sizes = new Float32Array(n);
  const spanX = size.x * 3.2, spanY = size.y * 5.5;
  for (let i = 0; i < n; i++) {
    pos[i * 3] = (Math.random() - 0.5) * spanX * 2;
    pos[i * 3 + 1] = (Math.random() - 0.5) * spanY * 2;
    pos[i * 3 + 2] = front ? 9 + Math.random() * 16 : -8 - Math.random() * 22;
    speed[i] = 22.4 + Math.random() * 45.6; // ~2× the already-fast 11.2–34.0, ~7× the first snow
    drift[i] = 0.8 + Math.random() * 1.6;
    wind[i] = Math.tan((22 + Math.random() * 8) * Math.PI / 180); // 22–30° from vertical, to the right
    phase[i] = Math.random() * Math.PI * 2;
    sizes[i] = (front ? 1.15 : 0.75) * (0.9 + Math.random() * 2.1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  const mat = new THREE.PointsMaterial({
    map: tex,
    color: 0xffffff,
    transparent: true,
    opacity: front ? 0.82 : 0.5,
    depthWrite: false,
    depthTest: true,
    size: flakeSize,
    sizeAttenuation: true,
    blending: THREE.NormalBlending,
  });
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('uniform float size;', 'uniform float size;\nattribute float aSize;')
      .replace('gl_PointSize = size;', 'gl_PointSize = size * aSize;');
  };
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  pts.renderOrder = front ? 2 : 0;
  pts.userData = { n, pos, speed, drift, wind, phase, front };
  return pts;
}

function scatterSnow(cloud, vol) {
  const { n, pos } = cloud.userData;
  const spanX = vol.x * 2, spanY = vol.y1 - vol.y0;
  for (let i = 0; i < n; i++) {
    pos[i * 3] = -vol.x + Math.random() * spanX;
    pos[i * 3 + 1] = vol.y0 + Math.random() * spanY;
  }
  cloud.geometry.attributes.position.needsUpdate = true;
}

function stepSnow(cloud, dt, t, vol) {
  const { n, pos, speed, drift, wind, phase } = cloud.userData;
  const x0 = -vol.x, x1 = vol.x, y0 = vol.y0, y1 = vol.y1, spanX = x1 - x0, spanY = y1 - y0;
  for (let i = 0; i < n; i++) {
    const o = i * 3;
    pos[o + 1] -= speed[i] * dt;
    pos[o] += speed[i] * wind[i] * dt + Math.sin(t * 0.55 + phase[i]) * drift[i] * dt;
    if (pos[o + 1] < y0) {
      pos[o + 1] += spanY;
      pos[o] = x0 + Math.random() * spanX;
    } else if (pos[o] < x0) pos[o] += spanX;
    else if (pos[o] > x1) pos[o] -= spanX;
  }
  cloud.geometry.attributes.position.needsUpdate = true;
}

export function startKonamiSplash(canvas) {
  if (!canvas) return { dispose() {} };
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(KONAMI_BG);
  const camera = new THREE.PerspectiveCamera(28, 2, 1, 600);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
  renderer.setClearColor(KONAMI_BG, 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;

  const { group, mat, size } = extrudeLogo();
  group.renderOrder = 1;
  scene.add(group);

  const hemi = new THREE.HemisphereLight(0xffffff, 0x3a3caa, 0.95);
  scene.add(hemi);
  const key = new THREE.DirectionalLight(0xffffff, 1.45);
  key.position.set(-18, 28, 90);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xffffff, 0.45);
  fill.position.set(55, 12, 50);
  scene.add(fill);
  const rim = new THREE.DirectionalLight(0xffffff, 0.35);
  rim.position.set(20, 25, -50);
  scene.add(rim);

  const reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const mobile = !!(window.matchMedia && window.matchMedia('(max-width: 760px), (pointer: coarse)').matches);
  const snowTex = flakeTexture();
  const flakeSize = mobile ? 4.6 : 6.2;
  const backN = mobile ? 18 : 30;
  const frontN = mobile ? 10 : 14;
  const snowBack = makeSnow(backN, { size, front: false, tex: snowTex, flakeSize });
  const snowFront = makeSnow(frontN, { size, front: true, tex: snowTex, flakeSize });
  scene.add(snowBack);
  scene.add(snowFront);
  const vol = { x: 200, y0: -80, y1: 80 };

  const slot = (canvas.parentElement && canvas.parentElement.querySelector('#splash-logo-slot')) || null;
  let t0 = 0, last = 0, raf = 0, disposed = false, snowSeeded = false, running = false;
  const baseX = -0.14, baseY = 0.12;

  function poseLogo(t) {
    if (reduced) {
      group.rotation.x = baseX;
      group.rotation.y = baseY;
      group.position.y = 0;
    } else {
      group.rotation.x = baseX + Math.sin(t * 0.23) * 0.018;
      group.rotation.y = baseY + Math.sin(t * 0.17) * 0.028;
      group.position.y = Math.sin(t * 0.19) * 0.65;
    }
  }

  function resize() {
    const w = Math.max(2, canvas.clientWidth || canvas.width || 2);
    const h = Math.max(2, canvas.clientHeight || canvas.height || 2);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.5 : 2));
    renderer.setSize(w, h, false);
    const cr = canvas.getBoundingClientRect();
    const sr = slot && slot.getBoundingClientRect();
    const sw = (sr && sr.width > 8) ? sr.width : w;
    const sh = (sr && sr.height > 8) ? sr.height : h;
    const sx = sr ? (sr.left - cr.left) : 0;
    const sy = sr ? (sr.top - cr.top) : 0;
    const slotAspect = sw / sh;
    const halfH = Math.max(size.y * 0.95, (size.x * 1.12) / slotAspect / 2);
    // Frame the logo as if the camera were looking through the layout slot; show more world around it on the full canvas.
    const worldH = (2 * halfH) * (h / sh);
    const worldW = worldH * (w / h);
    const dist = (worldH / 2) / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const worldX = ((sx + sw / 2) - w / 2) / w * worldW;
    const worldY = (h / 2 - (sy + sh / 2)) / h * worldH;
    camera.aspect = w / h;
    camera.position.set(-worldX, 1.2 - worldY, dist);
    camera.lookAt(-worldX, -worldY, 0);
    camera.updateProjectionMatrix();
    vol.x = worldW * 0.62;
    vol.y0 = -worldY - worldH * 0.58;
    vol.y1 = -worldY + worldH * 0.58;
    if (!snowSeeded) {
      scatterSnow(snowBack, vol);
      scatterSnow(snowFront, vol);
      snowSeeded = true;
    }
  }

  function frame(now) {
    if (disposed || !running) return;
    const raw = (now - last) / 1000;
    last = now;
    // After a hitch, skip the gap entirely (no 50 ms catch-up teleport). Cap normal frames too.
    const dt = (raw <= 0 || raw > 0.05) ? 0 : Math.min(raw, 1 / 30);
    const t = (now - t0) / 1000;
    poseLogo(t);
    const snowDt = reduced ? dt * 0.35 : dt;
    if (snowDt > 0) {
      stepSnow(snowBack, snowDt, t, vol);
      stepSnow(snowFront, snowDt, t, vol);
    }
    renderer.render(scene, camera);
    raf = requestAnimationFrame(frame);
  }

  function startLoop() {
    if (disposed || running) return;
    running = true;
    t0 = performance.now();
    last = t0;
    window.__konamiReady = true;
    raf = requestAnimationFrame(frame);
  }

  async function warm() {
    resize();
    poseLogo(0);
    try {
      if (typeof renderer.initTexture === 'function') renderer.initTexture(snowTex);
    } catch (e) { /* ignore */ }
    try {
      if (typeof renderer.compileAsync === 'function') await renderer.compileAsync(scene, camera);
      else renderer.compile(scene, camera);
    } catch (e) {
      try { renderer.compile(scene, camera); } catch (e2) { /* ignore */ }
    }
    if (disposed) return;
    // One still present: all programs + the flake texture actually used, then animation may start.
    renderer.render(scene, camera);
    try { const gl = renderer.getContext(); if (gl && gl.flush) gl.flush(); } catch (e) { /* ignore */ }
    startLoop();
  }

  const onResize = () => { resize(); };
  window.addEventListener('resize', onResize);
  warm();

  return {
    dispose() {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
      group.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material && o.material !== mat) o.material.dispose();
      });
      mat.dispose();
      for (const cloud of [snowBack, snowFront]) {
        cloud.geometry.dispose();
        cloud.material.dispose();
      }
      snowTex.dispose();
      renderer.dispose();
      try { renderer.forceContextLoss(); } catch (e) { /* ignore */ }
    },
  };
}
