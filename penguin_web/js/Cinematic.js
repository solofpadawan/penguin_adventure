import * as THREE from 'three';
import { COLORS, TRACK_CFG } from './config.js';

/*
 * "Near-ray-tracing" cinematic lighting for Stage 1 — all cheap, all toggleable (key L):
 *  1. Procedural HDR environment (sky gradient + hot sun disc + green forest walls + terracotta ground)
 *     baked ONCE through PMREMGenerator → scene.environment (image-based lighting / reflections).
 *  2. ACES Filmic tone mapping done natively by WebGLRenderer (direct render to the canvas, native MSAA + stencil).
 *     BUGFIX 2026-11-27: the old EffectComposer + UnrealBloomPass chain (4× MSAA half-float target) is GONE. On
 *     Windows Chrome (ANGLE/D3D11) the sun-shaft shader produced NaN (pow() of a slightly negative base is NaN in
 *     HLSL); the separable bloom blur smeared those NaNs over its low-res mips and OutputPass turned them into a
 *     giant black rectangle across the middle of the screen. Direct rendering cannot propagate a NaN beyond its own
 *     pixel, and the shaft shader is now NaN-safe anyway.
 *  3. Additive volumetric sun shafts slanting in from the right-hand tree line (a few textured quads).
 * Surface-level extras (dirt ORM/normal maps, grounding AO decals, fish wet sheen, Penta contact
 * shadow) are switched by the owners (Road / Forest / StageObjects / Penguin) through setCinematic().
 */

function envScene(sunDir) {
  const scene = new THREE.Scene();
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      zenith: { value: new THREE.Color(COLORS.skyZenith) },
      mid: { value: new THREE.Color(COLORS.sky) },
      horizon: { value: new THREE.Color(COLORS.skyHorizon) },
      forest: { value: new THREE.Color(0x2c4a16) },
      ground: { value: new THREE.Color(0x8a3a1e) },
      sunDir: { value: sunDir.clone().normalize() },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform vec3 zenith, mid, horizon, forest, ground, sunDir;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 sky = mix(horizon, mid, smoothstep(0.0, 0.2, h));
        sky = mix(sky, zenith, smoothstep(0.2, 0.8, h));
        // tall spruce walls on both sides of the corridor (|x| large, low elevation)
        float wall = smoothstep(0.35, 0.85, abs(d.x)) * (1.0 - smoothstep(0.15, 0.6, h));
        vec3 c = mix(sky, forest * 0.9, wall);
        // ground: sunlit terracotta road bounce + forest floor at the sides
        if (h < 0.0) c = mix(mix(ground * 0.9, forest * 0.6, smoothstep(0.3, 0.8, abs(d.x))), c, smoothstep(-0.25, 0.0, h) * 0.4);
        // hot sun disc + glow (HDR)
        float s = clamp(dot(d, sunDir), 0.0, 1.0);
        c += vec3(1.0, 0.92, 0.78) * (pow(s, 900.0) * 60.0 + pow(s, 12.0) * 0.6);
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(100, 64, 32), mat));
  return scene;
}

function shaftMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: { time: { value: 0 }, strength: { value: 0.16 }, seed: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv; varying float vDepth;
      void main() { vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); vDepth = -mv.z; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: /* glsl */ `
      uniform float time, strength, seed; varying vec2 vUv; varying float vDepth;
      void main() {
        float across = sin(3.14159 * vUv.x); across *= across;
        float t = clamp(1.0 - vUv.y, 0.0, 1.0); // 0 at the source (tree gap) → 1 on the ground
        float along = smoothstep(0.0, 0.18, t) * pow(max(1.0 - t, 0.0), 1.3); // max(): pow(<0) is NaN on D3D
        float flicker = 0.75 + 0.25 * sin(time * 0.6 + seed * 7.0 + t * 3.0);
        float streak = 0.7 + 0.3 * sin(vUv.x * 19.0 + seed * 3.0 + t * 2.0);
        float fade = 1.0 - smoothstep(60.0, 160.0, vDepth); // fog-like fade with distance
        float a = clamp(across * along * flicker * streak * fade * strength, 0.0, 4.0);
        gl_FragColor = vec4(vec3(1.0, 0.88, 0.66) * a, 1.0);
      }`,
  });
}

export class Cinematic {
  constructor(renderer, scene, camera, sunDir) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.sunDir = sunDir.clone().normalize();
    this.enabled = false;

    // 1) IBL — baked once
    const pmrem = new THREE.PMREMGenerator(renderer);
    const t0 = performance.now();
    this.envMap = pmrem.fromScene(envScene(this.sunDir), 0.035).texture;
    this.envBakeMs = performance.now() - t0;
    pmrem.dispose();

    // 3) sun shafts from the right tree line.
    // Origins were authored for roadHalf 7.6 (first tree row at 12.8 m). After the road was
    // widened to 12 m the trees moved out by 4.4 m, so without a shift the beams started over
    // the asphalt. Travel uses the ORIGINAL sun height (y=0.74), not the lower lighting sun
    // (y=0.5): that flatter direction sent the near beams almost into the camera and collapsed
    // them into a tight streak at the vanishing point.
    this.shafts = new THREE.Group();
    this.shafts.name = 'SunShafts';
    this.shafts.visible = false;
    this.beams = [];
    const tree0Orig = 7.6 + 2.2 + 3.0; // first tree row when the specs were authored
    const tree0 = TRACK_CFG.roadHalf + TRACK_CFG.vergeWidth + 3.0;
    const dx = tree0 - tree0Orig;
    const specs = [
      [12.5, 17, -7, 2.6], [14.0, 19, -15, 3.4], [11.8, 16, -24, 2.2], [13.5, 20, -33, 3.8],
      [12.2, 18, -45, 2.8], [14.5, 21, -58, 4.2], [12.8, 18, -74, 3.2], [13.6, 20, -92, 4.0],
    ].map(([x, y, z, w]) => [x + dx, y, z, w]);
    const SHAFT_SUN = new THREE.Vector3(0.55, 0.74, -0.4).normalize();
    const travel = SHAFT_SUN.clone().multiplyScalar(-1);
    specs.forEach(([x, y, z, w], i) => {
      const start = new THREE.Vector3(x, y, z);
      const len = y / -travel.y; // reach the ground
      const geom = new THREE.PlaneGeometry(1, 1);
      geom.translate(0, -0.5, 0); // origin at the source end, extends along −Y
      const mat = shaftMaterial();
      mat.uniforms.seed.value = i * 1.37;
      mat.uniforms.strength.value = 0.5 + (i % 3) * 0.16;
      const mesh = new THREE.Mesh(geom, mat);
      mesh.frustumCulled = false;
      mesh.renderOrder = 8;
      mesh.userData = { start, len, width: w };
      this.shafts.add(mesh);
      this.beams.push(mesh);
    });
    this._travel = travel;
    scene.add(this.shafts);
    this._a = new THREE.Vector3();
    this._b = new THREE.Vector3();
    this._c = new THREE.Vector3();
    this._m = new THREE.Matrix4();
  }

  setSize() {
    // nothing to resize: everything renders straight into the canvas
  }

  /** Orient each beam along the sun direction, turned to face the camera (cylindrical billboard). */
  update(time) {
    if (!this.enabled) return;
    const cam = this.camera.position;
    for (const b of this.beams) {
      const { start, len, width } = b.userData;
      const axis = this._a.copy(this._travel); // beam runs along -sunDir
      const toCam = this._b.copy(cam).sub(start).normalize();
      const side = this._c.copy(axis).cross(toCam).normalize();
      const normal = new THREE.Vector3().copy(side).cross(axis).normalize();
      // local X = side (width), local −Y = axis (length)
      this._m.makeBasis(side.multiplyScalar(width), axis.clone().multiplyScalar(-len), normal);
      this._m.setPosition(start);
      b.matrixAutoUpdate = false;
      b.matrix.copy(this._m);
      b.material.uniforms.time.value = time;
    }
  }

  apply(on) {
    this.enabled = !!on;
    const r = this.renderer;
    this.scene.environment = on ? this.envMap : null;
    this.scene.environmentIntensity = 0.85;
    r.toneMapping = on ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping;
    r.toneMappingExposure = 1.05;
    this.shafts.visible = this.enabled;
  }

  render() {
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.scene, this.camera);
  }
}
