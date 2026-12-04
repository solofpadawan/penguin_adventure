import * as THREE from 'three';
import { Font } from '../vendor/FontLoader.js';
import { Penguin } from './Penguin.js';
import { makeLogo } from './TitleScene.js';

/*
 * 3D stage map (shown after the MSX level-select jingle, before Stage 1): a parchment scroll with wooden rollers and
 * brass caps. It starts closed (a rolled-up pair of rollers) off-screen at the bottom-left, rises to the middle of the
 * screen, unrolls (rollers move apart, the sheet grows, curved bend at the roll edges), then Penta (our penta.glb)
 * runs in place at the upper left and the game's 3D logo drops in at the top centre.
 * The illustration inside the sheet is a flat texture (assets/title/map_scroll.webp); the scroll, rollers and paper are real geometry.
 * Own renderer + canvas; transparent canvas over the opaque dark #stagemap background (never lets the stage show through).
 */

const TEX_URL = new URL('../assets/title/map_scroll.webp', import.meta.url).href;
const FONT_URL = new URL('../assets/fonts/alfa_slab_subset.json', import.meta.url).href;

export const MAP_DURATION = 6.87; // seconds (MSX: the map stays up 412 frames)
// timeline (s)
const T_RISE0 = 0.1, T_RISE1 = 1.1; // travels in from the bottom-left, closed (~2× faster than 0.1–2.2)
const T_OPEN0 = 1.1, T_OPEN1 = 2.9; // unrolls as soon as it arrives (same 1.8 s window, shifted earlier)
const T_PENTA = 2.75, T_LOGO = 3.05;

const W = 14; // sheet width (world units)
const HS = (W * 764) / 1280; // sheet height (texture aspect)
const RP_CLOSED = 0.85, RP_OPEN = 0.5; // paper-roll radius on each roller
const OVERLAP = 0.1;

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (x) => { x = clamp01(x); return x * x * (3 - 2 * x); };
const easeOutCubic = (x) => 1 - Math.pow(1 - clamp01(x), 3);
const easeOutQuart = (x) => 1 - Math.pow(1 - clamp01(x), 4); // snappy arrival for the rise
const easeOutBack = (x) => { x = clamp01(x); const c1 = 1.9, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); };

function paperRollTexture() {
  // parchment tone with a few darker vertical streaks, so the roll visibly turns while it unwinds
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createLinearGradient(0, 0, 0, 64);
  grd.addColorStop(0, '#d9b06a'); grd.addColorStop(1, '#bf9150');
  g.fillStyle = grd; g.fillRect(0, 0, 256, 64);
  for (let i = 0; i < 26; i++) {
    const x = (i * 97) % 256;
    g.fillStyle = `rgba(120,78,28,${0.1 + ((i * 37) % 10) / 60})`;
    g.fillRect(x, 0, 1 + (i % 3), 64);
  }
  g.fillStyle = 'rgba(90,55,20,0.5)'; g.fillRect(0, 0, 3, 64); // the paper edge
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

export async function createMapScroll({ canvas } = {}) {
  const coarse = !!(window.matchMedia && matchMedia('(pointer: coarse)').matches);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !coarse, alpha: true, powerPreference: coarse ? 'low-power' : 'high-performance' });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const maxPR = coarse ? 1.5 : 2;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(20, 16 / 9, 1, 400);
  scene.add(new THREE.AmbientLight(0xfff0dc, 1.15));
  const key = new THREE.DirectionalLight(0xffe2b8, 1.9);
  key.position.set(-7, 10, 12);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x9ec4ff, 0.5);
  rim.position.set(9, -3, 6);
  scene.add(rim);

  // ---- assets (texture + font + Penta's glb are small / already cached by the title)
  const tex = await new Promise((res, rej) => new THREE.TextureLoader().load(TEX_URL, res, undefined, rej));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const font = new Font(await (await fetch(FONT_URL)).json());
  const penta = new Penguin();
  await penta.ready;

  // ---- scroll
  const scroll = new THREE.Group();
  scene.add(scroll);

  const sheetMat = new THREE.MeshStandardMaterial({
    map: tex, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.92, metalness: 0,
    color: 0x9a9a9a, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.62,
  });
  const N = 48;
  const sheetGeo = new THREE.BufferGeometry();
  const pos = new Float32Array((N + 1) * 2 * 3);
  const uv = new Float32Array((N + 1) * 2 * 2);
  const idx = [];
  for (let i = 0; i < N; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  sheetGeo.setIndex(idx);
  sheetGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  sheetGeo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  const sheet = new THREE.Mesh(sheetGeo, sheetMat);
  sheet.frustumCulled = false;
  scroll.add(sheet);

  const rollTex = paperRollTexture();
  const paperMat = new THREE.MeshStandardMaterial({ map: rollTex, roughness: 0.85, metalness: 0, emissive: 0x4a3010, emissiveIntensity: 0.35 });
  const brass = new THREE.MeshStandardMaterial({ color: 0xc99a3c, roughness: 0.35, metalness: 0.55, emissive: 0x4a3208, emissiveIntensity: 0.6 });
  const wood = new THREE.MeshStandardMaterial({ color: 0x6b3f1c, roughness: 0.6, metalness: 0.05, emissive: 0x24120a, emissiveIntensity: 0.6 });
  const cylG = new THREE.CylinderGeometry(1, 1, 1, 40, 1, false);
  const sphG = new THREE.SphereGeometry(0.24, 20, 14);
  const knobG = new THREE.CylinderGeometry(0.15, 0.2, 0.3, 16);
  const rods = [];
  for (const side of [-1, 1]) {
    const g = new THREE.Group();
    const rod = new THREE.Mesh(cylG, wood); rod.scale.set(0.14, HS + 1.5, 0.14); g.add(rod);
    const paper = new THREE.Mesh(cylG, paperMat); paper.scale.set(RP_CLOSED, HS + 0.1, RP_CLOSED); g.add(paper);
    const caps = [];
    for (const s of [-1, 1]) {
      const cap = new THREE.Mesh(cylG, brass); cap.scale.set(RP_CLOSED + 0.1, 0.2, RP_CLOSED + 0.1); cap.position.y = s * (HS / 2 + 0.15); g.add(cap);
      const knob = new THREE.Mesh(knobG, brass); knob.position.y = s * (HS / 2 + 0.43); g.add(knob);
      const ball = new THREE.Mesh(sphG, brass); ball.position.y = s * (HS / 2 + 0.7); g.add(ball);
      caps.push(cap);
    }
    scroll.add(g);
    rods.push({ g, paper, caps, side });
  }

  // ---- Penta (runs in place) + title logo, both parented to the scroll so they travel with it
  const deco = new THREE.Group();
  deco.position.z = 0.35;
  scroll.add(deco);
  penta.root.rotation.y = -2.0; // runs toward the right, three-quarter view to the camera
  penta.parts.shadow.visible = false;
  deco.add(penta.root);
  penta.root.updateMatrixWorld(true);
  const bb = new THREE.Box3().setFromObject(penta.root);
  const pH = bb.max.y - bb.min.y;
  const pScale = (0.148 * HS) / pH; // ~72% of the first 3D-scroll size
  const pSize = bb.getSize(new THREE.Vector3());
  penta.root.scale.setScalar(pScale);
  const pBase = new THREE.Vector3(-W / 2 + 0.15 * W, HS / 2 - 0.17 * HS - (bb.min.y + pH / 2) * pScale, 0);
  const logo = makeLogo(font);
  const logoS = (0.31 * W) / 40;
  const logoBaseY = HS / 2 - 0.1 * HS;
  logo.position.set(0, logoBaseY, 0.5);
  deco.add(logo);
  logo.traverse((o) => { if (o.isMesh) o.frustumCulled = false; });

  // ---- layout
  const view = { w: 1, h: 1 };
  const TOTAL_W = W + 4 * RP_OPEN;
  const CONTENT_H = HS + 1.9;
  const camTarget = new THREE.Vector3();
  function resize() {
    const w = Math.max(2, canvas.clientWidth || window.innerWidth);
    const h = Math.max(2, canvas.clientHeight || window.innerHeight);
    view.w = w; view.h = h;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxPR));
    renderer.setSize(w, h, false);
    const aspect = w / h;
    const visH = Math.max(CONTENT_H * 1.14, (TOTAL_W * 1.07) / aspect);
    const dist = visH / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    camTarget.set(0, visH * 0.035, 0); // scroll sits a bit below the middle (room for the HUD strip on top)
    camera.position.set(0, camTarget.y, dist);
    camera.lookAt(camTarget);
    view.visH = visH; view.visW = visH * aspect;
  }

  // ---- timeline
  let lastT = 0;
  function frame(t, dt) {
    const rise = easeOutQuart((t - T_RISE0) / (T_RISE1 - T_RISE0));
    const open = smooth((t - T_OPEN0) / (T_OPEN1 - T_OPEN0));
    // closed scroll travels in from off-screen bottom-left; leans, then straightens as it arrives at the middle
    const sx = -view.visW * 0.72, sy = -view.visH * 0.9;
    const e = easeOutQuart((t - T_RISE0) / (T_RISE1 - T_RISE0));
    const ey = easeOutQuart((t - T_RISE0) / (T_RISE1 - T_RISE0));
    scroll.position.set(THREE.MathUtils.lerp(sx, 0, e), THREE.MathUtils.lerp(sy, 0, ey) + Math.sin(rise * Math.PI) * view.visH * 0.04, 0);
    scroll.rotation.z = (1 - rise) * 0.55;
    scroll.rotation.y = (1 - rise) * 0.5 + Math.sin(t * 0.9) * 0.012 * rise;
    scroll.visible = t >= T_RISE0 - 0.05;

    const w = W * open;
    const rp = THREE.MathUtils.lerp(RP_CLOSED, RP_OPEN, open);
    for (const r of rods) {
      r.g.position.x = r.side * (w / 2 + rp - OVERLAP);
      r.paper.scale.set(rp, HS + 0.1, rp);
      for (const c of r.caps) c.scale.set(rp + 0.1, 0.2, rp + 0.1);
      // paper leaves each roller at the back (sheet edges curl to -Z); +Y is CCW looking down +Y,
      // so front (+Z) moves +X. Unwinding off the back means left (side -1) goes negative, right positive.
      r.paper.rotation.y = r.side * open * 9;
    }
    // sheet (curved at the roll edges)
    const half = w / 2 + OVERLAP;
    const sheetOn = w > 0.06;
    sheet.visible = sheetOn;
    if (sheetOn) {
      const k = 0.2 + 0.75 * (1 - open) * (1 - open);
      const cl = 1.4 + 1.6 * (1 - open);
      for (let i = 0; i <= N; i++) {
        const x = -half + (2 * half * i) / N;
        const d = half - Math.abs(x);
        const b = 1 - smooth(d / cl);
        const z = -k * b * b;
        for (let j = 0; j < 2; j++) {
          const o = (i * 2 + j) * 3;
          pos[o] = x; pos[o + 1] = (j ? -1 : 1) * HS / 2; pos[o + 2] = z;
          const q = (i * 2 + j) * 2;
          uv[q] = THREE.MathUtils.clamp(0.5 + x / W, 0, 1); uv[q + 1] = j ? 0 : 1;
        }
      }
      sheetGeo.attributes.position.needsUpdate = true;
      sheetGeo.attributes.uv.needsUpdate = true;
      sheetGeo.computeVertexNormals();
    }
    // Penta pops in once the map is open, then runs in place
    const pp = (t - T_PENTA) / 0.45;
    penta.root.visible = pp > 0;
    if (pp > 0) {
      const s = pScale * Math.max(0.001, easeOutBack(pp));
      penta.root.scale.setScalar(s);
      penta.root.position.copy(pBase);
      // a bit faster than the in-game cycle; legs take a long stride, then we override the flippers
      // so they pump like a runner (the gameplay clip blends into a tucked "aero" pose at this speed)
      penta.update(Math.min(dt, 0.05) * 1.55, { speed: 18, onGround: true });
      penta.parts.shadow.visible = false;
      const J = penta.joints, R = penta.rest;
      if (J && J.Wing_L_Pivot && R && R.BodyPivot) {
        const ph = penta.cycle, sw = Math.sin(ph), c = Math.cos(ph);
        const pump = 1.45;
        // x = forward/back pump, z = lift the flipper out so the swing reads from the three-quarter camera
        J.Wing_L_Pivot.rotation.set(-sw * pump, -sw * 0.16, 0.7 + Math.max(0, sw) * 0.85);
        J.Wing_R_Pivot.rotation.set( sw * pump,  sw * 0.16, -(0.7 + Math.max(0, -sw) * 0.85));
        const body = J.BodyPivot;
        body.position.y = R.BodyPivot.position.y + Math.abs(c) * 0.08;
        body.rotation.x = (penta.lean || 0) + 0.12 + Math.abs(sw) * 0.06;
        body.rotation.z = sw * 0.2;
      }
    }
    // title drops in at the top centre
    const lp = (t - T_LOGO) / 0.55;
    logo.visible = lp > 0;
    if (lp > 0) {
      const s = logoS * Math.max(0.001, easeOutBack(lp));
      logo.scale.setScalar(s);
      logo.position.y = logoBaseY + (1 - easeOutCubic(lp)) * 1.2;
      logo.rotation.z = Math.sin(t * 1.3) * 0.012 * clamp01(lp);
    }
    renderer.render(scene, camera);
  }

  resize();
  frame(0, 0.016);
  renderer.compile(scene, camera);
  scroll.visible = true; sheet.visible = true; penta.root.visible = true; logo.visible = true;
  renderer.render(scene, camera); // warm every program/texture once, then reset to the first frame
  frame(0, 0.016);

  let raf = 0, t0 = 0, running = false, disposed = false;
  const onResize = () => { resize(); };
  window.addEventListener('resize', onResize);
  const loop = () => {
    if (!running || disposed) return;
    raf = requestAnimationFrame(loop);
    const now = performance.now();
    const t = (now - t0) / 1000;
    const dt = t - lastT; lastT = t;
    frame(t, dt);
  };
  return {
    duration: MAP_DURATION,
    start() { if (running || disposed) return; resize(); running = true; t0 = performance.now(); lastT = 0; loop(); },
    /** deterministic frame at timeline time t (tests / screenshots) */
    seek(t) { frame(t, 0.016); },
    stop() { running = false; cancelAnimationFrame(raf); },
    dispose() {
      if (disposed) return;
      disposed = true; running = false; cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
      scene.remove(deco);
      deco.remove(penta.root); // its geometry is shared with the game's Penta: leave it alone
      logo.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); } });
      for (const m of [sheetMat, paperMat, brass, wood]) m.dispose();
      for (const g of [sheetGeo, cylG, sphG, knobG]) g.dispose();
      tex.dispose(); rollTex.dispose();
      renderer.dispose();
      try { renderer.forceContextLoss(); } catch (e) { /* ignore */ }
    },
  };
}
