import * as THREE from 'three';
import { mergeGeometries } from '../vendor/BufferGeometryUtils.js';

/*
 * ShopItems — procedural Three.js models of the five Stage 1 shop items (all real 3D meshes, no sprites):
 *   shoes (speed boots, ROM E160) · propeller (propeller hat, E161) · gun (E162) · bell (E166) · feather (E16F bit 0)
 * Each builder returns a THREE.Group about 0.42 m across, resting on y = 0, facing +Z, with `userData.spin`
 * (a part that turns on its own: the propeller) and `userData.swing` (the bell body).
 * `quality` 'high' (desktop) or 'low' (phones) only changes tessellation.
 */

const mats = new Map();
function mat(key, make) {
  if (!mats.has(key)) mats.set(key, make());
  return mats.get(key);
}

const M = {
  green: () => mat('green', () => new THREE.MeshPhysicalMaterial({ color: 0x27a844, roughness: 0.42, clearcoat: 0.55, clearcoatRoughness: 0.25, sheen: 0.3, sheenColor: new THREE.Color(0x9cffb0) })),
  greenDark: () => mat('greenDark', () => new THREE.MeshStandardMaterial({ color: 0x15682a, roughness: 0.6 })),
  rubber: () => mat('rubber', () => new THREE.MeshStandardMaterial({ color: 0xf3f1ea, roughness: 0.75 })),
  lace: () => mat('lace', () => new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 })),
  wing: () => mat('wing', () => new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.5, sheen: 0.6, sheenColor: new THREE.Color(0xcfe8ff), side: THREE.DoubleSide })),
  capBlue: () => mat('capBlue', () => new THREE.MeshPhysicalMaterial({ color: 0x2c63d8, roughness: 0.55, sheen: 0.5, sheenColor: new THREE.Color(0x9cc0ff) })),
  capBlue2: () => mat('capBlue2', () => new THREE.MeshPhysicalMaterial({ color: 0x4f8cff, roughness: 0.55, sheen: 0.5, sheenColor: new THREE.Color(0xc4dcff) })),
  red: () => mat('red', () => new THREE.MeshPhysicalMaterial({ color: 0xd8262c, roughness: 0.28, metalness: 0.1, clearcoat: 0.8, clearcoatRoughness: 0.12 })),
  redMetal: () => mat('redMetal', () => new THREE.MeshPhysicalMaterial({ color: 0xcf1f26, roughness: 0.3, metalness: 0.55, clearcoat: 1, clearcoatRoughness: 0.08 })),
  gold: () => mat('gold', () => new THREE.MeshPhysicalMaterial({ color: 0xffc23a, roughness: 0.26, metalness: 1, clearcoat: 0.4 })),
  yellow: () => mat('yellow', () => new THREE.MeshStandardMaterial({ color: 0xffd23a, roughness: 0.4, metalness: 0.2 })),
  steel: () => mat('steel', () => new THREE.MeshPhysicalMaterial({ color: 0x9aa3ad, roughness: 0.32, metalness: 0.95 })),
  steelDark: () => mat('steelDark', () => new THREE.MeshPhysicalMaterial({ color: 0x3c4149, roughness: 0.4, metalness: 0.9 })),
  wood: () => mat('wood', () => new THREE.MeshPhysicalMaterial({ color: 0x6b3a1e, roughness: 0.55, clearcoat: 0.5, clearcoatRoughness: 0.3 })),
};

function mesh(geo, material, { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = null } = {}) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  if (s) Array.isArray(s) ? m.scale.set(s[0], s[1], s[2]) : m.scale.setScalar(s);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

function roundedShape(points, r = 0.02) {
  // closed shape through `points` with quadratic rounded corners
  const s = new THREE.Shape();
  const n = points.length;
  for (let i = 0; i < n; i++) {
    const p0 = points[(i - 1 + n) % n], p1 = points[i], p2 = points[(i + 1) % n];
    const a = new THREE.Vector2(p0[0] - p1[0], p0[1] - p1[1]).normalize().multiplyScalar(r);
    const b = new THREE.Vector2(p2[0] - p1[0], p2[1] - p1[1]).normalize().multiplyScalar(r);
    const pa = [p1[0] + a.x, p1[1] + a.y], pb = [p1[0] + b.x, p1[1] + b.y];
    if (i === 0) s.moveTo(pa[0], pa[1]); else s.lineTo(pa[0], pa[1]);
    s.quadraticCurveTo(p1[0], p1[1], pb[0], pb[1]);
  }
  s.closePath();
  return s;
}

// ------------------------------------------------------------------ speed boots (pair)
function buildBoot(q) {
  const g = new THREE.Group();
  const seg = q === 'high' ? 1 : 0;
  // sole: rounded foot outline seen from above (x across, y = forward), extruded up
  const outline = new THREE.Shape();
  outline.moveTo(0, -0.085);
  outline.bezierCurveTo(0.055, -0.085, 0.06, -0.02, 0.058, 0.03);
  outline.bezierCurveTo(0.056, 0.1, 0.05, 0.14, 0, 0.145);
  outline.bezierCurveTo(-0.05, 0.14, -0.06, 0.1, -0.06, 0.03);
  outline.bezierCurveTo(-0.062, -0.02, -0.055, -0.085, 0, -0.085);
  const soleGeo = new THREE.ExtrudeGeometry(outline, { depth: 0.022, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 3 + seg * 2, curveSegments: 18 + seg * 10 });
  soleGeo.rotateX(-Math.PI / 2);
  g.add(mesh(soleGeo, M.rubber(), { y: 0.008 }));
  // toe box + vamp: squashed spheres
  const sph = new THREE.SphereGeometry(1, 28 + seg * 12, 18 + seg * 8);
  g.add(mesh(sph, M.green(), { y: 0.05, z: 0.065, s: [0.056, 0.046, 0.085] }));
  // shaft (slightly flared), heel counter
  const shaftGeo = new THREE.CylinderGeometry(0.052, 0.06, 0.15, 28 + seg * 12, 1);
  g.add(mesh(shaftGeo, M.green(), { y: 0.11, z: -0.02 }));
  g.add(mesh(sph, M.green(), { y: 0.05, z: -0.03, s: [0.06, 0.05, 0.065] }));
  // padded collar
  const collar = new THREE.TorusGeometry(0.053, 0.014, 12 + seg * 6, 32 + seg * 16);
  collar.rotateX(Math.PI / 2);
  g.add(mesh(collar, M.rubber(), { y: 0.188, z: -0.02 }));
  // stripe band
  const band = new THREE.CylinderGeometry(0.0565, 0.058, 0.018, 32, 1, true);
  g.add(mesh(band, M.greenDark(), { y: 0.075, z: -0.02 }));
  // laces: little crossed bars on the front of the shaft
  const bar = new THREE.BoxGeometry(0.045, 0.007, 0.007);
  for (let i = 0; i < 4; i++) {
    const y = 0.07 + i * 0.03, z = 0.035 + (i === 0 ? 0.03 : 0);
    g.add(mesh(bar, M.lace(), { y, z, rz: 0.5 }));
    g.add(mesh(bar, M.lace(), { y, z, rz: -0.5 }));
  }
  // wing on the outer side (speed)
  const w = new THREE.Shape();
  w.moveTo(0, 0);
  w.bezierCurveTo(-0.02, 0.03, -0.07, 0.06, -0.11, 0.055);
  w.bezierCurveTo(-0.085, 0.04, -0.09, 0.03, -0.1, 0.02);
  w.bezierCurveTo(-0.075, 0.015, -0.08, 0.005, -0.088, -0.008);
  w.bezierCurveTo(-0.06, -0.01, -0.03, -0.012, 0, 0);
  const wingGeo = new THREE.ExtrudeGeometry(w, { depth: 0.004, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.002, bevelSegments: 2, curveSegments: 14 });
  wingGeo.rotateY(Math.PI / 2);
  g.add(mesh(wingGeo, M.wing(), { x: 0.06, y: 0.12, z: -0.03 }));
  return g;
}

function buildShoes(q) {
  const g = new THREE.Group();
  const a = buildBoot(q);
  const b = buildBoot(q);
  b.scale.x = -1; // mirrored pair (wing on the outer side of each boot)
  a.position.set(0.07, 0, 0.015);
  b.position.set(-0.07, 0, -0.015);
  a.rotation.y = -0.18;
  b.rotation.y = 0.18;
  g.add(a, b);
  g.scale.setScalar(1.25);
  return g;
}

// ------------------------------------------------------------------ propeller hat
function buildPropeller(q) {
  const g = new THREE.Group();
  const seg = q === 'high' ? 1 : 0;
  const R = 0.15;
  const gores = 6;
  for (let i = 0; i < gores; i++) {
    const geo = new THREE.SphereGeometry(R, 8 + seg * 6, 14 + seg * 8, (i / gores) * Math.PI * 2, (Math.PI * 2) / gores, 0, Math.PI / 2);
    g.add(mesh(geo, i % 2 ? M.capBlue2() : M.capBlue(), { y: 0.0 }));
  }
  // inner band (so the cap is not hollow from below)
  const rim = new THREE.TorusGeometry(R, 0.009, 10, 48);
  rim.rotateX(Math.PI / 2);
  g.add(mesh(rim, M.capBlue(), { y: 0.004 }));
  // brim / visor
  const visor = new THREE.CylinderGeometry(R * 1.02, R * 1.02, 0.012, 40 + seg * 24, 1, false, -Math.PI * 0.42, Math.PI * 0.84);
  const vs = mesh(visor, M.capBlue(), { y: 0.006, z: 0.06, rx: 0.12, s: [1, 1, 1.25] });
  g.add(vs);
  // seam buttons
  g.add(mesh(new THREE.SphereGeometry(0.018, 14, 10), M.yellow(), { y: R + 0.003 }));
  // mast + spinner
  g.add(mesh(new THREE.CylinderGeometry(0.008, 0.01, 0.06, 12), M.steel(), { y: R + 0.03 }));
  const spin = new THREE.Group();
  spin.position.y = R + 0.065;
  spin.add(mesh(new THREE.SphereGeometry(0.017, 16, 12), M.red(), {}));
  const blade = new THREE.Shape();
  blade.moveTo(0.012, -0.012);
  blade.bezierCurveTo(0.06, -0.03, 0.15, -0.032, 0.17, -0.004);
  blade.bezierCurveTo(0.175, 0.016, 0.12, 0.03, 0.05, 0.016);
  blade.lineTo(0.012, 0.012);
  blade.closePath();
  const bGeo = new THREE.ExtrudeGeometry(blade, { depth: 0.006, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.003, bevelSegments: 2, curveSegments: 16 });
  bGeo.translate(0, 0, -0.003);
  bGeo.rotateX(-Math.PI / 2);
  for (let i = 0; i < 2; i++) {
    const holder = new THREE.Group();
    holder.rotation.y = i * Math.PI;
    const twist = mesh(bGeo, M.red(), { rx: 0.28 });
    holder.add(twist);
    spin.add(holder);
  }
  g.add(spin);
  g.userData.spin = spin;
  g.position.y = 0;
  g.scale.setScalar(1.15);
  return g;
}

// ------------------------------------------------------------------ gun (revolver, red barrel)
function buildGun(q) {
  const g = new THREE.Group();
  const seg = q === 'high' ? 1 : 0;
  const ext = (shape, depth, bevel = 0.006) => {
    const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 12 + seg * 8 });
    geo.translate(0, 0, -depth / 2);
    return geo;
  };
  // side profile in the XY plane, barrel along +X
  const frame = roundedShape([[-0.07, 0.07], [0.04, 0.07], [0.05, 0.03], [-0.03, 0.02], [-0.07, 0.03]], 0.012);
  g.add(mesh(ext(frame, 0.034), M.steelDark()));
  const grip = new THREE.Shape();
  grip.moveTo(-0.07, 0.035);
  grip.bezierCurveTo(-0.075, 0.0, -0.1, -0.05, -0.11, -0.09);
  grip.bezierCurveTo(-0.1, -0.11, -0.065, -0.11, -0.055, -0.09);
  grip.bezierCurveTo(-0.045, -0.05, -0.03, 0.0, -0.025, 0.025);
  grip.closePath();
  g.add(mesh(ext(grip, 0.038, 0.008), M.wood()));
  // grip medallion
  g.add(mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.05, 16), M.gold(), { x: -0.07, y: -0.04, rx: Math.PI / 2 }));
  // cylinder (drum) with flutes
  const drum = new THREE.CylinderGeometry(0.03, 0.03, 0.05, 24 + seg * 12);
  drum.rotateZ(Math.PI / 2);
  g.add(mesh(drum, M.steel(), { x: 0.005, y: 0.05 }));
  const flute = new THREE.CylinderGeometry(0.006, 0.006, 0.046, 10);
  flute.rotateZ(Math.PI / 2);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    g.add(mesh(flute, M.steelDark(), { x: 0.005, y: 0.05 + Math.cos(a) * 0.028, z: Math.sin(a) * 0.028 }));
  }
  // red barrel + rib + muzzle ring + front sight
  const barrel = new THREE.CylinderGeometry(0.016, 0.017, 0.2, 28 + seg * 12);
  barrel.rotateZ(Math.PI / 2);
  g.add(mesh(barrel, M.redMetal(), { x: 0.13, y: 0.058 }));
  const rib = new THREE.BoxGeometry(0.19, 0.012, 0.012);
  g.add(mesh(rib, M.redMetal(), { x: 0.125, y: 0.076 }));
  const ring = new THREE.TorusGeometry(0.017, 0.005, 10, 28);
  ring.rotateY(Math.PI / 2);
  g.add(mesh(ring, M.gold(), { x: 0.229, y: 0.058 }));
  g.add(mesh(new THREE.BoxGeometry(0.008, 0.018, 0.006), M.steel(), { x: 0.215, y: 0.086 }));
  // hammer
  g.add(mesh(new THREE.BoxGeometry(0.02, 0.03, 0.012), M.steel(), { x: -0.065, y: 0.083, rz: 0.5 }));
  // trigger guard + trigger
  const guard = new THREE.TorusGeometry(0.022, 0.004, 8, 24, Math.PI * 1.25);
  g.add(mesh(guard, M.steel(), { x: -0.02, y: 0.015, rz: Math.PI * 0.95 }));
  g.add(mesh(new THREE.BoxGeometry(0.006, 0.022, 0.008), M.steel(), { x: -0.02, y: 0.008, rz: 0.3 }));
  // seated display pose: grip on the pedestal, barrel along +X (right) and a little toward
  // the camera so the red barrel reads clearly, without standing up at the keeper's chest
  g.rotation.set(-0.12, 0.18, 0.06, 'YXZ');
  const wrap = new THREE.Group();
  wrap.add(g);
  wrap.scale.setScalar(1.32);
  wrap.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(wrap);
  wrap.position.y = -box.min.y;
  return wrap;
}

// ------------------------------------------------------------------ bell (red hand bell)
function buildBell(q) {
  const g = new THREE.Group();
  const seg = q === 'high' ? 1 : 0;
  // lathe profile: inner surface from the crown down to the lip, round the lip, outer surface back up to the crown
  const N = 28;
  const outerR = (u) => 0.032 + 0.1 * Math.pow(1 - u, 1.7) + 0.03 * Math.sin(u * Math.PI) * (1 - u);
  const outer = [], innerP = [];
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    outer.push(new THREE.Vector2(outerR(u) + (i === 0 ? 0.008 : 0), u * 0.2));
    innerP.push(new THREE.Vector2(Math.max(0.003, outerR(u) - 0.011), u * 0.2 - 0.008));
  }
  const pts = [new THREE.Vector2(0.0, 0.19), ...innerP.reverse(), new THREE.Vector2(0.142, -0.006), ...outer, new THREE.Vector2(0.018, 0.206), new THREE.Vector2(0.0, 0.207)];
  const shell = new THREE.LatheGeometry(pts, 48 + seg * 32);
  const swing = new THREE.Group();
  swing.position.y = 0.26;
  const body = mesh(shell, mat('bellRed', () => { const m = M.red().clone(); m.side = THREE.DoubleSide; return m; }), { y: -0.22 });
  swing.add(body);
  // gold bands
  const band = new THREE.TorusGeometry(0.128, 0.008, 12, 56 + seg * 24);
  band.rotateX(Math.PI / 2);
  swing.add(mesh(band, M.gold(), { y: -0.212 }));
  const band2 = new THREE.TorusGeometry(0.06, 0.005, 10, 40);
  band2.rotateX(Math.PI / 2);
  swing.add(mesh(band2, M.gold(), { y: -0.07 }));
  // crown loop
  swing.add(mesh(new THREE.TorusGeometry(0.026, 0.008, 12, 28), M.gold(), { y: 0.0 }));
  swing.add(mesh(new THREE.CylinderGeometry(0.02, 0.03, 0.02, 20), M.gold(), { y: -0.022 }));
  // clapper (visible under the lip)
  const clapper = new THREE.Group();
  clapper.position.y = -0.04;
  clapper.add(mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.16, 8), M.steel(), { y: -0.09 }));
  clapper.add(mesh(new THREE.SphereGeometry(0.022, 18, 14), M.gold(), { y: -0.18 }));
  swing.add(clapper);
  g.add(swing);
  g.userData.swing = swing;
  g.userData.clapper = clapper;
  g.scale.setScalar(1.2);
  return g;
}

// ------------------------------------------------------------------ golden feather
function featherTexture() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 512;
  const x = c.getContext('2d');
  const grd = x.createLinearGradient(0, 0, 0, 512);
  grd.addColorStop(0, '#fff1a8');
  grd.addColorStop(0.5, '#ffd04a');
  grd.addColorStop(1, '#e29a17');
  x.fillStyle = grd;
  x.fillRect(0, 0, 128, 512);
  // barbs: fine diagonal lines away from the rachis (centre column)
  x.lineWidth = 1.2;
  for (let y = -60; y < 560; y += 5) {
    x.strokeStyle = `rgba(150,90,10,${0.25 + 0.2 * Math.random()})`;
    x.beginPath(); x.moveTo(64, y); x.lineTo(0, y + 46); x.stroke();
    x.beginPath(); x.moveTo(64, y); x.lineTo(128, y + 46); x.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  // alpha: a few splits in the vane
  const a = document.createElement('canvas');
  a.width = 128; a.height = 512;
  const y2 = a.getContext('2d');
  y2.fillStyle = '#fff';
  y2.fillRect(0, 0, 128, 512);
  y2.fillStyle = '#000';
  for (const [side, yy] of [[0, 150], [1, 260], [0, 330], [1, 120], [0, 420]]) {
    y2.beginPath();
    const x0 = side ? 128 : 0;
    y2.moveTo(x0, yy);
    y2.lineTo(64 + (side ? 18 : -18), yy - 34);
    y2.lineTo(x0, yy - 8);
    y2.fill();
  }
  const alpha = new THREE.CanvasTexture(a);
  return { tex, alpha };
}

function buildFeather(q) {
  const g = new THREE.Group();
  const seg = q === 'high' ? 1 : 0;
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.01, 0.12, 0.0),
    new THREE.Vector3(0.035, 0.26, 0.01),
    new THREE.Vector3(0.075, 0.38, 0.02),
    new THREE.Vector3(0.13, 0.46, 0.03),
  ]);
  const shaft = new THREE.TubeGeometry(curve, 48, 0.0055, 8, false);
  g.add(mesh(shaft, M.gold()));
  // vane: ribbon on both sides of the rachis, width profile, curled a little
  const NS = 48 + seg * 32, NW = 6;
  const pos = [], uv = [], idx = [];
  const tmp = new THREE.Vector3(), tan = new THREE.Vector3(), side = new THREE.Vector3(), up = new THREE.Vector3(0, 0, 1);
  for (let i = 0; i <= NS; i++) {
    const u = 0.12 + (i / NS) * 0.88;
    curve.getPointAt(u, tmp);
    curve.getTangentAt(u, tan);
    side.crossVectors(tan, up).normalize();
    const w = 0.075 * Math.pow(Math.sin(Math.PI * Math.min(1, (u - 0.12) / 0.9)), 0.55) * (u > 0.9 ? 1 - (u - 0.9) * 6 : 1);
    for (let j = -NW; j <= NW; j++) {
      const k = j / NW;
      const off = k * w * (k < 0 ? 0.85 : 1);
      pos.push(tmp.x + side.x * off, tmp.y + side.y * off - Math.abs(k) * 0.012, tmp.z + side.z * off - k * k * 0.02);
      uv.push((k + 1) / 2, u);
    }
  }
  const row = NW * 2 + 1;
  for (let i = 0; i < NS; i++) for (let j = 0; j < row - 1; j++) {
    const a = i * row + j, b = a + 1, c = a + row, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const vg = new THREE.BufferGeometry();
  vg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  vg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  vg.setIndex(idx);
  vg.computeVertexNormals();
  const { tex, alpha } = featherTexture();
  const vane = new THREE.MeshPhysicalMaterial({ color: 0xffffff, map: tex, alphaMap: alpha, alphaTest: 0.5, metalness: 0.85, roughness: 0.3, sheen: 0.6, sheenColor: new THREE.Color(0xfff0b0), side: THREE.DoubleSide, clearcoat: 0.3 });
  g.add(mesh(vg, vane));
  // downy fluff at the base
  const fluff = new THREE.SphereGeometry(0.018, 12, 10);
  for (let i = 0; i < 5; i++) g.add(mesh(fluff, M.gold(), { x: 0.012 * Math.cos(i * 2.1), y: 0.03 + i * 0.012, z: 0.008 * Math.sin(i * 2.1), s: [1, 1.5, 0.6] }));
  const holder = new THREE.Group();
  g.rotation.z = 0.45;
  g.position.set(-0.08, 0.03, 0);
  holder.add(g);
  holder.scale.setScalar(0.95);
  return holder;
}

const BUILDERS = { shoes: buildShoes, propeller: buildPropeller, gun: buildGun, bell: buildBell, feather: buildFeather };
export const ITEM_IDS = ['shoes', 'propeller', 'gun', 'bell', 'feather'];

/** Build one item model. */
export function buildItem(id, quality = 'high') {
  const g = BUILDERS[id](quality);
  g.name = `item_${id}`;
  g.userData.itemId = id;
  return g;
}

/** Per-frame idle motion of an item (propeller spin, bell swing). */
export function animateItem(g, t, { active = false } = {}) {
  const spin = g.userData.spin;
  if (spin) spin.rotation.y = t * (active ? 18 : 7);
  const sw = g.userData.swing;
  if (sw) {
    const a = active ? 0.32 : 0.06;
    sw.rotation.z = Math.sin(t * (active ? 7 : 2.2)) * a;
    if (g.userData.clapper) g.userData.clapper.rotation.z = -Math.sin(t * (active ? 7 : 2.2) - 0.8) * a * 1.4;
  }
}

/** Merge static meshes by material (cheap clones for HUD snapshots are not needed; kept for completeness). */
export function mergeStatic(group) {
  const byMat = new Map();
  group.updateWorldMatrix(true, true);
  group.traverse((o) => {
    if (!o.isMesh) return;
    const geo = o.geometry.clone().applyMatrix4(o.matrixWorld);
    if (!byMat.has(o.material)) byMat.set(o.material, []);
    byMat.get(o.material).push(geo);
  });
  const out = new THREE.Group();
  for (const [m, list] of byMat) out.add(new THREE.Mesh(mergeGeometries(list), m));
  return out;
}
