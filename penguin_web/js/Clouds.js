import * as THREE from 'three';
import { COLORS } from './config.js';
import { hash } from './utils.js';

/*
 * Realistic sky: gradient dome (cobalt zenith → airy blue → pale horizon haze) + painterly cumulus
 * billboards (sunlit white tops, blue-grey undersides, baked in assets/textures/cloud_*.png) and a few
 * cirrus streaks. Clouds drift sideways on their own (like the MSX title/stage clouds) and approach
 * very slowly with the run (parallax).
 */

const TEX = new URL('../assets/textures/', import.meta.url).href;
const SKY_R = 1200;

function skyDome() {
  const geom = new THREE.SphereGeometry(SKY_R, 48, 24);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      zenith: { value: new THREE.Color(COLORS.skyZenith) },
      mid: { value: new THREE.Color(COLORS.sky) },
      horizon: { value: new THREE.Color(COLORS.skyHorizon) },
      sunDir: { value: new THREE.Vector3(0.55, 0.45, -0.7).normalize() },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 zenith; uniform vec3 mid; uniform vec3 horizon; uniform vec3 sunDir;
      varying vec3 vDir;
      void main() {
        float h = clamp(vDir.y, -0.2, 1.0);
        vec3 c = mix(horizon, mid, smoothstep(0.0, 0.16, h));
        c = mix(c, zenith, smoothstep(0.14, 0.75, h));
        float sun = clamp(dot(normalize(vDir), sunDir), 0.0, 1.0);
        c += vec3(1.0, 0.95, 0.85) * pow(sun, 24.0) * 0.18;
        if (h < 0.0) c = horizon;
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geom, mat);
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;
  mesh.name = 'SkyDome';
  return mesh;
}

export class Clouds {
  constructor(track) {
    this.track = track;
    this.group = new THREE.Group();
    this.group.name = 'Sky';
    this.group.add(skyDome());

    const loader = new THREE.TextureLoader();
    const load = (n) => {
      const t = loader.load(TEX + n);
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    };
    const cumulus = [load('cloud_0.png'), load('cloud_1.png'), load('cloud_2.png')];
    const cirrus = load('cirrus.png');

    this.clouds = [];
    const N = 16;
    for (let i = 0; i < N; i++) {
      const isCirrus = i >= 13;
      const tex = isCirrus ? cirrus : cumulus[i % 3];
      const mat = new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        fog: false,
        opacity: isCirrus ? 0.55 : 1,
      });
      const w = isCirrus ? 260 + hash(i + 5) * 200 : 110 + hash(i + 7) * 120;
      const h = isCirrus ? w * 0.25 : w * 0.625;
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
      plane.renderOrder = -9;
      plane.frustumCulled = false;
      plane.userData = {
        x: (hash(i + 11) - 0.5) * 1400,
        z: -260 - hash(i + 13) * 700,
        y: isCirrus ? 230 + hash(i) * 80 : 55 + hash(i + 17) * 120 + h * 0.3,
        drift: (isCirrus ? 1.2 : 2.2) + hash(i + 19) * 2.2,
        flip: hash(i + 23) > 0.5,
      };
      if (plane.userData.flip) plane.scale.x = -1;
      this.group.add(plane);
      this.clouds.push(plane);
    }
    this._lastS = null;
    this._lastT = performance.now();
    this.time = 0;
  }

  update(playerS) {
    const now = performance.now();
    const dt = Math.min(0.1, (now - this._lastT) / 1000);
    this._lastT = now;
    this.time += dt;
    const ds = this._lastS == null ? 0 : playerS - this._lastS;
    this._lastS = playerS;
    for (const c of this.clouds) {
      const u = c.userData;
      u.x += u.drift * dt; // gentle wind drift (left → right)
      if (Math.abs(ds) < 50) u.z += ds * 0.12; // slow approach with the run
      if (u.x > 760) u.x -= 1520;
      if (u.z > -230) {
        u.z -= 700;
        u.x = (Math.random() - 0.5) * 1400;
      }
      if (u.z < -980) u.z += 700;
      c.position.set(u.x, u.y, u.z);
      c.lookAt(0, u.y * 0.6, 0);
    }
  }
}
