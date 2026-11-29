import * as THREE from 'three';

/*
 * ShopKeeper — procedural 3D Eskimo fisherman keeper (original design for the remake): fur-lined hooded parka with
 * trim bands and a belt, big white beard and moustache, bushy brows, mittens and a curved staff with a little fish charm.
 *   good: green parka, red trim · grim: purple parka, magenta trim (angrier brows)
 * Animations (procedural, per frame): idle (breath, sway, blinks) · talk (jaw/beard + head) · greet (wave) ·
 * angry (staff pounding, lean, red face) · nod (purchase) · shake (refusal) · bye (wave / stomp for grim).
 */

const VARIANTS = {
  good: { parka: 0x2f9a3c, parkaDark: 0x1f6e2a, trim: 0xd8262c, belt: 0xc0262a, brow: 0.0 },
  grim: { parka: 0x6a2fa8, parkaDark: 0x4a1f7a, trim: 0xe0399a, belt: 0x9b1f72, brow: 0.42 },
};

function std(color, o = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.7, ...o });
}
function phys(color, o = {}) {
  return new THREE.MeshPhysicalMaterial({ color, roughness: 0.6, ...o });
}

/** Fluffy displaced sphere (fur / beard). */
function fluffGeo(r, seg, amp, seed = 1) {
  const g = new THREE.SphereGeometry(r, seg, Math.round(seg * 0.7));
  const p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = Math.sin(v.x * 37 * seed + v.y * 23) * Math.cos(v.z * 41 + v.y * 17 * seed) + 0.5 * Math.sin((v.x + v.y + v.z) * 61);
    v.multiplyScalar(1 + amp * n);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

function m(geo, material, x = 0, y = 0, z = 0, sx = 1, sy = sx, sz = sx) {
  const o = new THREE.Mesh(geo, material);
  o.position.set(x, y, z);
  o.scale.set(sx, sy, sz);
  o.castShadow = true;
  o.receiveShadow = true;
  return o;
}

export class ShopKeeper {
  constructor({ quality = 'high' } = {}) {
    const hi = quality === 'high';
    this.hi = hi;
    const S = hi ? 40 : 22;
    this.root = new THREE.Group();
    this.root.name = 'ShopKeeper';
    this.mat = {
      parka: phys(0x2f9a3c, { sheen: 0.8, sheenColor: new THREE.Color(0xd8ffd8), sheenRoughness: 0.6, roughness: 0.78 }),
      parkaDark: std(0x1f6e2a, { roughness: 0.8 }),
      trim: phys(0xd8262c, { sheen: 0.6, sheenColor: new THREE.Color(0xffd0d0), roughness: 0.7 }),
      fur: phys(0xf6f3ec, { roughness: 0.95, sheen: 1, sheenColor: new THREE.Color(0xffffff), sheenRoughness: 0.8 }),
      furShade: std(0xd9d4c8, { roughness: 1 }),
      skin: phys(0xf0be93, { roughness: 0.55, sheen: 0.3, sheenColor: new THREE.Color(0xffd8c0) }),
      cheek: std(0xf08d82, { roughness: 0.6, transparent: true, opacity: 0.75 }),
      nose: phys(0xe89678, { roughness: 0.45 }),
      eye: phys(0x14161c, { roughness: 0.15, clearcoat: 1 }),
      glint: new THREE.MeshBasicMaterial({ color: 0xffffff }),
      beard: phys(0xfbfbf8, { roughness: 0.92, sheen: 1, sheenColor: new THREE.Color(0xffffff), sheenRoughness: 0.5 }),
      boot: phys(0x5a3a26, { roughness: 0.9, sheen: 0.6, sheenColor: new THREE.Color(0xa07a5a) }),
      belt: phys(0xc0262a, { roughness: 0.45, clearcoat: 0.4 }),
      buckle: phys(0xffc845, { metalness: 1, roughness: 0.3 }),
      staff: phys(0x2f6fd0, { roughness: 0.35, clearcoat: 0.7 }),
      staffWood: phys(0x8a5a33, { roughness: 0.6, clearcoat: 0.3 }),
      charm: phys(0xe8f4ff, { metalness: 0.8, roughness: 0.25 }),
    };
    const M = this.mat;
    const R = this.root;

    // boots
    const bootGeo = new THREE.SphereGeometry(0.15, S, S * 0.6);
    for (const sx of [-1, 1]) {
      R.add(m(bootGeo, M.boot, 0.16 * sx, 0.09, 0.05, 1, 0.68, 1.3));
      R.add(m(fluffGeo(0.13, S, 0.05, 1.3 + sx), M.fur, 0.16 * sx, 0.17, 0.0, 1, 0.42, 1));
    }

    // body pivot (lean / breath)
    this.body = new THREE.Group();
    this.body.position.y = 0.2;
    R.add(this.body);
    const B = this.body;
    // parka: lathe profile (hem flare → waist → chest → shoulders)
    const prof = [
      [0.0, 0.0], [0.42, 0.0], [0.45, 0.06], [0.41, 0.22], [0.38, 0.42], [0.39, 0.62], [0.37, 0.82], [0.3, 0.98], [0.17, 1.06], [0.0, 1.08],
    ].map(([r, y]) => new THREE.Vector2(r, y));
    const parkaGeo = new THREE.LatheGeometry(new THREE.SplineCurve(prof).getPoints(hi ? 48 : 24), hi ? 56 : 28);
    this.parkaMesh = m(parkaGeo, M.parka, 0, 0, 0, 1, 1, 0.86);
    B.add(this.parkaMesh);
    // hem fur + trim band
    const hemFur = new THREE.TorusGeometry(0.44, 0.065, hi ? 14 : 8, hi ? 64 : 32);
    hemFur.rotateX(Math.PI / 2);
    B.add(m(hemFur, M.fur, 0, 0.04, 0, 1, 1, 0.86));
    const band = new THREE.CylinderGeometry(0.413, 0.43, 0.08, hi ? 56 : 28, 1, true);
    B.add(m(band, M.trim, 0, 0.15, 0, 1, 1, 0.86));
    // front zip trim (vertical stripe)
    B.add(m(new THREE.BoxGeometry(0.08, 0.8, 0.04), M.trim, 0, 0.55, 0.35));
    // belt + buckle
    const belt = new THREE.CylinderGeometry(0.392, 0.392, 0.085, hi ? 56 : 28, 1, true);
    this.beltMesh = m(belt, M.belt, 0, 0.47, 0, 1, 1, 0.87);
    B.add(this.beltMesh);
    const buckle = new THREE.TorusGeometry(0.05, 0.016, 8, 4);
    buckle.rotateZ(Math.PI / 4);
    B.add(m(buckle, M.buckle, 0, 0.47, 0.345, 1.2, 0.9, 1));

    // head pivot
    this.head = new THREE.Group();
    this.head.position.set(0, 1.12, 0.02);
    B.add(this.head);
    const H = this.head;
    // hood shell + fur ruff
    H.add(m(new THREE.SphereGeometry(0.33, S, S * 0.7), M.parka, 0, 0.07, -0.05, 1, 1.05, 0.95));
    const ruff = fluffGeo(1, hi ? 56 : 28, 0.08, 2.1);
    const ruffMesh = m(ruff, M.fur, 0, 0.08, 0.09, 0.3, 0.32, 0.17);
    H.add(ruffMesh);
    // face
    H.add(m(new THREE.SphereGeometry(0.2, S, S * 0.7), M.skin, 0, 0.08, 0.13, 1, 1.02, 0.85));
    // eyes (with blink pivot), glints
    this.eyes = [];
    for (const sx of [-1, 1]) {
      const e = new THREE.Group();
      e.position.set(0.075 * sx, 0.13, 0.285);
      e.add(m(new THREE.SphereGeometry(0.026, 16, 12), M.eye, 0, 0, 0, 1, 1.25, 0.6));
      const gl = m(new THREE.SphereGeometry(0.007, 8, 6), M.glint, 0.008, 0.012, 0.014);
      gl.castShadow = false;
      e.add(gl);
      H.add(e);
      this.eyes.push(e);
    }
    // brows (bushy fur blobs on pivots)
    this.brows = [];
    for (const sx of [-1, 1]) {
      const b = new THREE.Group();
      b.position.set(0.08 * sx, 0.19, 0.28);
      b.add(m(fluffGeo(0.05, 16, 0.12, 3 + sx), M.beard, 0, 0, 0, 1.25, 0.5, 0.6));
      b.userData.side = sx;
      H.add(b);
      this.brows.push(b);
    }
    // nose + cheeks
    H.add(m(new THREE.SphereGeometry(0.045, 18, 14), M.nose, 0, 0.07, 0.31, 1, 0.9, 0.9));
    for (const sx of [-1, 1]) {
      const c = m(new THREE.SphereGeometry(0.04, 14, 10), M.cheek, 0.12 * sx, 0.05, 0.255, 1, 0.7, 0.4);
      c.castShadow = false;
      H.add(c);
    }
    // moustache
    for (const sx of [-1, 1]) {
      const mo = m(fluffGeo(0.07, 18, 0.1, 4 + sx), M.beard, 0.065 * sx, 0.025, 0.3, 1.3, 0.55, 0.7);
      mo.rotation.z = -0.35 * sx;
      H.add(mo);
    }
    // jaw pivot: lower beard moves when talking
    this.jaw = new THREE.Group();
    this.jaw.position.set(0, 0.03, 0.2);
    H.add(this.jaw);
    this.jaw.add(m(new THREE.SphereGeometry(0.05, 14, 10), std(0x5a2420, { roughness: 0.8 }), 0, -0.005, 0.07, 0.9, 0.4, 0.5));
    this.jaw.add(m(fluffGeo(0.2, hi ? 40 : 22, 0.07, 5.3), M.beard, 0, -0.14, 0.03, 1.05, 1.15, 0.65));
    this.jaw.add(m(fluffGeo(0.12, hi ? 28 : 16, 0.09, 6.1), M.beard, 0, -0.3, 0.03, 0.9, 1.2, 0.7));
    this.jaw.add(m(fluffGeo(0.07, 16, 0.1, 7.7), M.beard, 0, -0.42, 0.04, 0.8, 1.1, 0.7));

    // arms: shoulder pivots, sleeve, cuff fur, mitten
    const sleeveGeo = new THREE.CapsuleGeometry(0.1, 0.38, 8, hi ? 20 : 12);
    sleeveGeo.translate(0, -0.24, 0);
    const cuffGeo = fluffGeo(0.105, 20, 0.07, 8.2);
    const mittGeo = new THREE.SphereGeometry(0.085, 18, 14);
    const thumbGeo = new THREE.SphereGeometry(0.035, 12, 10);
    const mkArm = (sx) => {
      const sh = new THREE.Group();
      sh.position.set(0.37 * sx, 0.93, 0.0);
      const sl = m(sleeveGeo, M.parka, 0, 0, 0);
      sh.add(sl);
      const band2 = m(new THREE.CylinderGeometry(0.106, 0.106, 0.05, 20, 1, true), M.trim, 0, -0.42, 0);
      sh.add(band2);
      sh.add(m(cuffGeo, M.fur, 0, -0.5, 0, 1, 0.5, 1));
      const hand = new THREE.Group();
      hand.position.set(0, -0.6, 0);
      hand.add(m(mittGeo, M.trim, 0, 0, 0, 1, 1.1, 0.85));
      hand.add(m(thumbGeo, M.trim, -0.06 * sx, 0.02, 0.05));
      sh.add(hand);
      sh.userData.hand = hand;
      B.add(sh);
      return sh;
    };
    this.armL = mkArm(1); // keeper's left = +X (screen right as he faces the camera)
    this.armR = mkArm(-1); // holds the staff

    // staff in the right hand
    this.staff = new THREE.Group();
    const st = this.staff;
    st.add(m(new THREE.CylinderGeometry(0.028, 0.032, 2.0, 16), M.staffWood, 0, 0.1, 0));
    // carved crook on top
    const crook = new THREE.TorusGeometry(0.11, 0.03, 12, 32, Math.PI * 1.35);
    const ck = m(crook, M.staff, -0.11, 1.12, 0);
    ck.rotation.z = -0.15;
    st.add(ck);
    st.add(m(new THREE.SphereGeometry(0.04, 16, 12), M.staff, -0.22, 1.08, 0));
    // wraps
    for (const y of [0.55, 0.62, 0.69]) st.add(m(new THREE.TorusGeometry(0.034, 0.008, 8, 20).rotateX(Math.PI / 2), M.trim, 0, y, 0));
    // little fish charm dangling from the crook
    const charm = new THREE.Group();
    charm.position.set(-0.22, 1.03, 0);
    charm.add(m(new THREE.CylinderGeometry(0.003, 0.003, 0.14, 6), M.furShade, 0, -0.07, 0));
    const fishBody = m(new THREE.SphereGeometry(0.045, 16, 10), M.charm, 0, -0.17, 0, 0.45, 1, 0.3);
    charm.add(fishBody);
    const tail = m(new THREE.ConeGeometry(0.03, 0.05, 3), M.charm, 0, -0.235, 0);
    tail.rotation.x = Math.PI;
    charm.add(tail);
    st.add(charm);
    this.charm = charm;
    st.position.set(0, -0.02, 0.05);
    this.armR.userData.hand.add(st);

    this.state = 'idle';
    this.stateT = 0;
    this.talkT = 0;
    this.blinkT = 2;
    this.angry = 0;
    this.variant = 'good';
    this.setVariant('good');
  }

  setVariant(v) {
    const c = VARIANTS[v] || VARIANTS.good;
    this.variant = v;
    this.mat.parka.color.setHex(c.parka);
    this.mat.parka.sheenColor.setHex(v === 'grim' ? 0xf0c8ff : 0xd8ffd8);
    this.mat.parkaDark.color.setHex(c.parkaDark);
    this.mat.trim.color.setHex(c.trim);
    this.mat.belt.color.setHex(c.belt);
    this.browTilt = c.brow;
  }

  /** idle | talk | greet | angry | nod | shake | bye */
  play(state) {
    this.state = state;
    this.stateT = 0;
  }

  setTalking(on) {
    this.talking = !!on;
  }

  update(dt, time) {
    this.stateT += dt;
    const t = time, st = this.state, u = this.stateT;
    const grim = this.variant === 'grim';
    // base pose
    const breath = Math.sin(t * 1.9) * 0.012;
    this.body.scale.set(1 + breath * 0.5, 1 + breath, 1 + breath * 0.5);
    let lean = 0, sway = Math.sin(t * 0.8) * 0.025, headX = Math.sin(t * 0.7) * 0.03, headY = Math.sin(t * 0.45) * 0.08, headZ = 0;
    let armLx = 0.12, armLz = 0.18, armRx = -0.35, armRz = -0.2, hop = 0;
    let angryK = grim ? 0.6 : 0;
    // talk: jaw + head bob
    const talk = this.talking ? (0.5 + 0.5 * Math.sin(t * 22)) * (0.6 + 0.4 * Math.sin(t * 7.3)) : 0;
    this.jaw.rotation.x = talk * 0.22;
    this.jaw.position.y = 0.03 - talk * 0.012;
    if (this.talking) headX += Math.sin(t * 9) * 0.03;
    if (st === 'greet') {
      // good: waves the free mitten; grim: points at Penta and pounds the staff
      const k = Math.min(1, u / 0.3) * Math.max(0, Math.min(1, (2.6 - u) / 0.4));
      if (!grim) {
        armLz = THREE.MathUtils.lerp(armLz, 2.5, k);
        armLx = THREE.MathUtils.lerp(armLx, -0.2, k) + Math.sin(u * 12) * 0.3 * k;
        headZ = -0.08 * k;
      } else {
        angryK = 1;
        armLx = THREE.MathUtils.lerp(armLx, -1.35, k);
        armLz = THREE.MathUtils.lerp(armLz, 0.25, k) + Math.sin(u * 16) * 0.06 * k;
        lean = 0.12 * k;
        hop = Math.abs(Math.sin(u * 6.5)) * 0.06 * k;
        armRx = -0.35 - Math.abs(Math.sin(u * 6.5)) * 0.35 * k;
      }
      if (u > 3) this.play('idle');
    } else if (st === 'nod') {
      const k = Math.max(0, 1 - u / 0.9);
      headX += Math.sin(u * 14) * 0.18 * k;
      lean = (grim ? 0.05 : 0.08) * k;
      if (!grim) { armLz = 0.18 + 0.9 * k; armLx = -0.6 * k; }
      if (u > 1) this.play('idle');
    } else if (st === 'shake') {
      const k = Math.max(0, 1 - u / 0.8);
      headY += Math.sin(u * 22) * 0.35 * k;
      if (grim) { angryK = 1; armRx = -0.35 - Math.abs(Math.sin(u * 14)) * 0.3 * k; }
      if (u > 0.85) this.play('idle');
    } else if (st === 'bye') {
      const k = Math.min(1, u / 0.3);
      if (!grim) {
        armLz = THREE.MathUtils.lerp(armLz, 2.6, k);
        armLx = -0.15 + Math.sin(u * 11) * 0.35 * k;
        lean = -0.03;
      } else {
        angryK = 1;
        lean = 0.15 * k;
        hop = Math.abs(Math.sin(u * 9)) * 0.1 * k;
        armRx = -0.35 - Math.abs(Math.sin(u * 9)) * 0.55 * k;
        armLx = -1.2 * k + Math.sin(u * 18) * 0.2 * k;
        armLz = 0.4;
        headY += Math.sin(u * 13) * 0.12 * k;
      }
    } else if (grim) {
      // grim idle: impatient staff taps
      const tap = Math.max(0, Math.sin(t * 3.2)) ** 6;
      armRx -= tap * 0.18;
      hop = tap * 0.015;
    }
    this.angry += (angryK - this.angry) * Math.min(1, dt * 6);
    this.body.rotation.x = lean;
    this.body.rotation.z = sway;
    this.body.position.y = 0.2 + hop;
    this.head.rotation.set(headX + lean * 0.4, headY, headZ);
    this.armL.rotation.set(armLx, 0, armLz);
    this.armR.rotation.set(armRx, 0, armRz);
    this.staff.rotation.set(-armRx - 0.0, 0, -armRz + 0.02);
    this.charm.rotation.z = Math.sin(t * 2.6) * 0.25;
    // brows: angry = inner ends down
    for (const b of this.brows) {
      const s = b.userData.side;
      b.rotation.z = s * (this.browTilt * 0.5 + this.angry * 0.35);
      b.position.y = 0.19 - this.angry * 0.012;
    }
    // face flush when angry
    this.mat.skin.color.setHex(0xf0be93).lerp(new THREE.Color(0xff8a7a), this.angry * 0.35);
    // blinks
    this.blinkT -= dt;
    let lid = 1;
    if (this.blinkT < 0) {
      lid = Math.max(0.08, Math.abs(this.blinkT + 0.08) / 0.08);
      if (this.blinkT < -0.16) this.blinkT = 2 + Math.random() * 3;
    }
    for (const e of this.eyes) e.scale.y = lid * (1 - this.angry * 0.25);
  }
}
