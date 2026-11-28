import * as THREE from 'three';

/*
 * PAM-30 — the small cloud Penta rides during the cyan-heart flight (ROM 03:B331: two 16×16 grey sprites,
 * patterns 0x70/0x74, colour 0x0E, 32 px wide, drawn 29 px under Penta's Y so his feet stand on it).
 * Same stylised look as the sky clouds (Clouds.js): sunlit white tops, soft blue-grey undersides, rounded lobes.
 * It is a child of Penguin.root, so it follows the road bank, and it sits level — only Penta leans on it.
 */

// lobes: x, y, z, radius, y-squash (model units; Penta's feet are at y = 0, his body is ~0.9 wide)
const LOBES = [
  [0.0, -0.26, 0.0, 0.5, 0.62],
  [-0.52, -0.31, 0.02, 0.38, 0.6],
  [0.52, -0.31, -0.02, 0.38, 0.6],
  [-0.24, -0.33, 0.36, 0.33, 0.6],
  [0.27, -0.33, 0.34, 0.31, 0.6],
  [-0.28, -0.33, -0.34, 0.3, 0.6],
  [0.26, -0.33, -0.36, 0.3, 0.6],
  [-0.86, -0.38, 0.05, 0.2, 0.62],
  [0.86, -0.38, -0.03, 0.21, 0.62],
];

const TOP = new THREE.Color(0xffffff);
const MID = new THREE.Color(0xe3ecf7);
const UNDER = new THREE.Color(0x9fb4d0);

function lobeGeometry() {
  const g = new THREE.IcosahedronGeometry(1, 2);
  const pos = g.attributes.position;
  const col = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const ny = pos.getY(i); // unit sphere → normal.y
    const t = THREE.MathUtils.smoothstep(ny, -0.75, 0.55);
    c.copy(UNDER).lerp(MID, Math.min(1, t * 1.6)).lerp(TOP, Math.max(0, t * 1.6 - 0.6));
    col[i * 3] = c.r;
    col[i * 3 + 1] = c.g;
    col[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

export class FlightCloud {
  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'FlightCloud';
    this.group.visible = false;
    const geom = lobeGeometry();
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0xbfd0e6, emissiveIntensity: 0.35 });
    this.lobes = LOBES.map(([x, y, z, r, sy], i) => {
      const m = new THREE.Mesh(geom, mat);
      m.position.set(x, y, z);
      m.scale.set(r, r * sy, r);
      m.frustumCulled = false;
      m.userData = { base: new THREE.Vector3(r, r * sy, r), phase: i * 1.7 };
      this.group.add(m);
      return m;
    });
    this.age = 0;
    this.visible = false;
  }

  show() {
    this.age = 0;
    this.visible = true;
    this.group.visible = true;
  }

  hide() {
    this.visible = false;
    this.group.visible = false;
  }

  /** y = Penta's height (feet line) in root-local units, age = seconds since take-off (game ticks / 60). */
  update(age, y) {
    if (!this.visible) return;
    this.age = age;
    this.group.position.y = y;
    // pop-in on take-off, then a very gentle breathing of the lobes (Penta himself stays still)
    const pop = THREE.MathUtils.smoothstep(this.age, 0, 0.22);
    const k = 0.35 + 0.65 * pop + 0.18 * Math.sin(this.age * Math.PI) * (1 - pop);
    for (const m of this.lobes) {
      const b = m.userData.base;
      const br = 1 + 0.025 * Math.sin(this.age * 3.1 + m.userData.phase);
      m.scale.set(b.x * k * br, b.y * k * (2 - br), b.z * k * br);
    }
  }
}
