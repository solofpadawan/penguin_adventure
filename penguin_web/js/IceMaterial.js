import * as THREE from 'three';

/*
 * Shared Snow 02 (Poly Haven, CC0) ice/snow material used by the title screen and the shop grotto.
 * Albedo is mid-grey (~0.38 linear); a moderate color lift keeps a mid-bright white/light-blue ice
 * so the grain and normals stay readable. No emissive (it washed the texture out).
 */

const ICE_ALBEDO = new URL('../assets/title/ice_albedo.webp', import.meta.url).href;
const ICE_NORMAL = new URL('../assets/title/ice_normal.webp', import.meta.url).href;
const ICE_ROUGH = new URL('../assets/title/ice_roughness.webp', import.meta.url).href;

function loadTex(url, colorSpace) {
  return new Promise((resolve) => {
    new THREE.TextureLoader().load(
      url,
      (t) => {
        t.colorSpace = colorSpace;
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.anisotropy = 8;
        resolve(t);
      },
      undefined,
      () => resolve(null),
    );
  });
}

let _maps = null;
export function loadIceMaps() {
  if (!_maps) {
    _maps = Promise.all([
      loadTex(ICE_ALBEDO, THREE.SRGBColorSpace),
      loadTex(ICE_NORMAL, THREE.NoColorSpace),
      loadTex(ICE_ROUGH, THREE.NoColorSpace),
    ]).then(([albedo, normal, roughness]) => ({ albedo, normal, roughness }));
  }
  return _maps;
}

function texRepeat(tex, rx, ry) {
  if (!tex) return null;
  const t = tex.clone();
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.needsUpdate = true;
  return t;
}

export function iceMaterial(maps, { color = 0xd4e8fb, rx = 1, ry = 1, clearcoat = 0.38, roughness = 0.36, side = THREE.FrontSide, envMapIntensity = 1.08 } = {}) {
  const tint = new THREE.Color(color);
  tint.multiplyScalar(1.75);
  tint.r *= 1.01; tint.g *= 1.04; tint.b *= 1.08;
  return new THREE.MeshPhysicalMaterial({
    map: texRepeat(maps && maps.albedo, rx, ry),
    normalMap: texRepeat(maps && maps.normal, rx, ry),
    roughnessMap: texRepeat(maps && maps.roughness, rx, ry),
    color: tint,
    roughness,
    metalness: 0,
    clearcoat,
    clearcoatRoughness: 0.22,
    sheen: 0.2,
    sheenColor: new THREE.Color(0xc8dcff),
    sheenRoughness: 0.5,
    envMapIntensity,
    normalScale: new THREE.Vector2(0.7, 0.7),
    side,
  });
}
