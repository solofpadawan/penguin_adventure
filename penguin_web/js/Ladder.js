import * as THREE from 'three';

/**
 * The underground shop exit ladder (ShopGrotto._buildLadder). Shared so the WARP room
 * uses the exact same builder and size — no separate warp ladder object.
 */
export const SHOP_LADDER_LEN = 5.1;

export function makeShopLadder() {
  const g = new THREE.Group();
  g.name = 'ShopLadder';
  const wood = new THREE.MeshPhysicalMaterial({ color: 0xc9902f, roughness: 0.55, clearcoat: 0.3 });
  const rope = new THREE.MeshStandardMaterial({ color: 0xe8d9b0, roughness: 0.95 });
  const L = SHOP_LADDER_LEN;
  const rail = new THREE.CylinderGeometry(0.045, 0.05, L, 10);
  rail.translate(0, L / 2, 0);
  for (const sx of [-1, 1]) {
    const r = new THREE.Mesh(rail, wood);
    r.position.x = 0.27 * sx;
    r.castShadow = true;
    g.add(r);
  }
  const rung = new THREE.CylinderGeometry(0.03, 0.03, 0.6, 8);
  rung.rotateZ(Math.PI / 2);
  const tie = new THREE.TorusGeometry(0.055, 0.014, 6, 12);
  for (let y = 0.35; y < L - 0.1; y += 0.36) {
    const r = new THREE.Mesh(rung, wood);
    r.position.y = y;
    r.castShadow = true;
    g.add(r);
    for (const sx of [-1, 1]) {
      const t = new THREE.Mesh(tie, rope);
      t.position.set(0.27 * sx, y, 0);
      t.rotation.y = Math.PI / 2;
      g.add(t);
    }
  }
  return g;
}
