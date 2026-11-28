import * as THREE from 'three';
import { COLORS, TRACK_CFG, roadSurfaceY, roadSurfaceSlope } from './config.js';
import { worldToLocal, worldDirToLocal } from './Track.js';

const ROAD_COLS = 20; // enough cross-section segments for the concave dish to curve smoothly
const VERGE_COLS = 4;
const FLOOR_COLS = 3;

const TEX_BASE = new URL('../assets/textures/', import.meta.url).href;
const loader = new THREE.TextureLoader();

function loadTex(name, { srgb = true, repeatU = 1, aniso = 8 } = {}) {
  const t = loader.load(TEX_BASE + name);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeatU, 1);
  t.anisotropy = aniso;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}


/** Lift tree (and other) shadows on the dirt road only, as a fraction of their darkness.
 *  0.25 ≈ 25% less dark (Saulo: slightly lighter, 20–30% — holes must read, shadows must still be visible).
 *  The grass verge, forest floor, and Penta's contact-shadow blob are left alone. */
export const ROAD_SHADOW_LIGHTEN = 0.25;

function applyRoadShadowFloor(material, lighten = ROAD_SHADOW_LIGHTEN) {
  material.userData.roadShadowLighten = lighten;
  const prev = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    if (typeof prev === 'function') prev(shader, renderer);
    shader.uniforms.roadShadowLighten = { value: material.userData.roadShadowLighten };
    shader.fragmentShader =
      'uniform float roadShadowLighten;\n' +
      shader.fragmentShader.replace(
        '#include <shadowmap_pars_fragment>',
        THREE.ShaderChunk.shadowmap_pars_fragment.replaceAll(
          'return mix( 1.0, shadow, shadowIntensity );',
          'return mix( 1.0, shadow, shadowIntensity * (1.0 - roadShadowLighten) );',
        ),
      );
  };
  // Keep this variant out of the shared MeshStandardMaterial program cache.
  const prevKey = material.customProgramCacheKey.bind(material);
  material.customProgramCacheKey = () => `${prevKey()}|roadShadowLighten:${material.userData.roadShadowLighten}`;
}

function allocMesh(rows, cols, material, yOffset = 0) {
  const vertexCount = (rows + 1) * (cols + 1);
  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const uvs = new Float32Array(vertexCount * 2);
  const colors = new Float32Array(vertexCount * 3);
  const indexCount = rows * cols * 6;
  const indices = vertexCount > 65535 ? new Uint32Array(indexCount) : new Uint16Array(indexCount);

  let ioff = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a = r * (cols + 1) + c;
      const b = a + 1;
      const d = a + (cols + 1);
      const e = d + 1;
      indices[ioff++] = a;
      indices[ioff++] = b;
      indices[ioff++] = d;
      indices[ioff++] = b;
      indices[ioff++] = e;
      indices[ioff++] = d;
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));

  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.y = yOffset;
  mesh.frustumCulled = false;
  return mesh;
}

export class Road {
  constructor(track) {
    this.track = track;
    this.rows = Math.ceil((TRACK_CFG.drawDistance + TRACK_CFG.backPad) / TRACK_CFG.segmentLength);
    this.group = new THREE.Group();
    this.group.name = 'RoadSystem';

    this._tmpWorld = new THREE.Vector3();
    this._tmpLocal = new THREE.Vector3();
    this._tmpNrm = new THREE.Vector3();
    this._tmpRight = new THREE.Vector3();
    this._tmpN = new THREE.Vector3();
    this._scratchFrame = track.createFrame();

    // Red terracotta dirt (ref-dirt-tone.png): baked seamless albedo + normal map (assets/textures/)
    this.roadTex = loadTex('dirt_albedo.jpg', { aniso: 16 });
    this.roadNormal = loadTex('dirt_normal.jpg', { srgb: false, aniso: 16 });
    this.floorTex = loadTex('forest_floor.jpg', { repeatU: 4 });
    this.vergeTex = loadTex('verge_albedo.jpg');
    // cinematic PBR extras: R = AO, G = roughness (dirt_orm.jpg) + grass normal map
    this.roadOrm = loadTex('dirt_orm.jpg', { srgb: false, aniso: 16 });
    this.vergeNormal = loadTex('verge_normal.jpg', { srgb: false });

    const common = {
      vertexColors: true,
      dithering: true,
    };

    this.roadMesh = allocMesh(
      this.rows,
      ROAD_COLS,
      new THREE.MeshStandardMaterial({
        ...common,
        map: this.roadTex,
        normalMap: this.roadNormal,
        normalScale: new THREE.Vector2(0.9, 0.9),
        roughness: 0.96,
        metalness: 0,
      })
    );
    this.leftVerge = allocMesh(
      this.rows,
      VERGE_COLS,
      new THREE.MeshStandardMaterial({
        ...common,
        map: this.vergeTex,
        roughness: 1,
        metalness: 0,
      })
    );
    this.rightVerge = allocMesh(
      this.rows,
      VERGE_COLS,
      new THREE.MeshStandardMaterial({
        ...common,
        map: this.vergeTex,
        roughness: 1,
        metalness: 0,
      })
    );
    this.leftFloor = allocMesh(
      this.rows,
      FLOOR_COLS,
      new THREE.MeshStandardMaterial({
        ...common,
        map: this.floorTex,
        roughness: 1,
        metalness: 0,
      })
    );
    this.rightFloor = allocMesh(
      this.rows,
      FLOOR_COLS,
      new THREE.MeshStandardMaterial({
        ...common,
        map: this.floorTex,
        roughness: 1,
        metalness: 0,
      })
    );

    for (const m of [this.roadMesh, this.leftVerge, this.rightVerge, this.leftFloor, this.rightFloor]) m.receiveShadow = true;
    applyRoadShadowFloor(this.roadMesh.material);
    // the road skips pixels marked by a crevasse "opening" (stencil 1), so the 3D trench below shows through
    const rm = this.roadMesh.material;
    rm.stencilWrite = true;
    rm.stencilRef = 1;
    rm.stencilFunc = THREE.NotEqualStencilFunc;
    rm.stencilFail = THREE.KeepStencilOp;
    rm.stencilZFail = THREE.KeepStencilOp;
    rm.stencilZPass = THREE.KeepStencilOp;
    this.group.add(this.leftFloor, this.rightFloor, this.leftVerge, this.rightVerge, this.roadMesh);
  }

  setCinematic(on) {
    const rm = this.roadMesh.material;
    rm.aoMap = on ? this.roadOrm : null;
    rm.aoMapIntensity = 0.9;
    rm.roughnessMap = on ? this.roadOrm : null;
    rm.roughness = on ? 1.0 : 0.96;
    rm.normalScale.setScalar(on ? 1.35 : 0.9);
    rm.needsUpdate = true;
    for (const v of [this.leftVerge, this.rightVerge]) {
      v.material.normalMap = on ? this.vergeNormal : null;
      v.material.normalScale = new THREE.Vector2(0.8, 0.8);
      v.material.needsUpdate = true;
    }
  }

  _writeStrip(mesh, playerS, playerFrame, cols, xStartFn, xEndFn, uvScale, colorFn, flipU = false, uRepeat = 1) {
    const pos = mesh.geometry.getAttribute('position');
    const nrm = mesh.geometry.getAttribute('normal');
    const uv = mesh.geometry.getAttribute('uv');
    const col = mesh.geometry.getAttribute('color');
    const rows = this.rows;

    for (let r = 0; r <= rows; r++) {
      const s = playerS + r * TRACK_CFG.segmentLength;
      const frame = this.track.getFrame(s, this._scratchFrame);
      const x0 = xStartFn(s);
      const x1 = xEndFn(s);

      worldDirToLocal(this._tmpNrm, frame.up, playerFrame);
      worldDirToLocal(this._tmpRight, frame.right, playerFrame);

      for (let c = 0; c <= cols; c++) {
        const u = c / cols;
        const lateral = x0 + (x1 - x0) * u;
        this._tmpWorld
          .copy(frame.position)
          .addScaledVector(frame.right, lateral)
          .addScaledVector(frame.up, roadSurfaceY(lateral));
        worldToLocal(this._tmpLocal, this._tmpWorld, playerFrame);
        // dished cross-section normal: up tilted against the lateral slope
        this._tmpN.copy(this._tmpNrm).addScaledVector(this._tmpRight, -roadSurfaceSlope(lateral)).normalize();

        const idx = r * (cols + 1) + c;
        pos.setXYZ(idx, this._tmpLocal.x, this._tmpLocal.y, this._tmpLocal.z);
        nrm.setXYZ(idx, this._tmpN.x, this._tmpN.y, this._tmpN.z);
        uv.setXY(idx, (flipU ? 1 - u : u) * uRepeat, s * uvScale);
        const color = colorFn(u, s);
        col.setXYZ(idx, color.r, color.g, color.b);
      }
    }

    pos.needsUpdate = true;
    nrm.needsUpdate = true;
    uv.needsUpdate = true;
    col.needsUpdate = true;
    mesh.geometry.computeBoundingSphere();
  }

  update(playerS, playerFrame) {
    const startS = playerS - TRACK_CFG.backPad;
    const half = TRACK_CFG.roadHalf;
    const verge = TRACK_CFG.vergeWidth;
    const floor = TRACK_CFG.floorWidth;
    const roadColor = new THREE.Color();
    const white = new THREE.Color(1, 1, 1);
    const a = new THREE.Color(COLORS.roadA);
    const b = new THREE.Color(COLORS.roadB);
    const shade = new THREE.Color(COLORS.roadShade);
    const vergeA = new THREE.Color(COLORS.vergeA);
    const vergeB = new THREE.Color(COLORS.vergeB);
    const floorA = new THREE.Color(COLORS.forestFloor);
    const floorB = new THREE.Color(COLORS.forestFloorLit);

    const jag = (s, side) => 0.25 * Math.sin(s * 0.9 + side) + 0.12 * Math.sin(s * 2.7 + side * 2);

    this._writeStrip(
      this.roadMesh,
      startS,
      playerFrame,
      ROAD_COLS,
      () => -half,
      () => half,
      1 / TRACK_CFG.roadTile,
      (u, s) => {
        const edge = Math.abs(u - 0.5) * 2;
        const band = 0.94 + 0.06 * Math.sin(s * 0.37) * Math.sin(s * 0.11 + 1.7);
        roadColor.setRGB(band, band, band);
        if (edge > 0.92) roadColor.multiplyScalar(1 - (edge - 0.92) * 2.0);
        return roadColor;
      },
      false,
      (2 * half) / TRACK_CFG.roadTile
    );

    this._writeStrip(
      this.leftVerge,
      startS,
      playerFrame,
      VERGE_COLS,
      (s) => -half - verge + jag(s, -1),
      () => -half,
      0.11,
      () => white
    );
    this._writeStrip(
      this.rightVerge,
      startS,
      playerFrame,
      VERGE_COLS,
      () => half,
      (s) => half + verge - jag(s, 1),
      0.11,
      () => white,
      true
    );

    this._writeStrip(
      this.leftFloor,
      startS,
      playerFrame,
      FLOOR_COLS,
      () => -half - verge - floor,
      (s) => -half - verge + jag(s, -1),
      1 / 8,
      () => white
    );
    this._writeStrip(
      this.rightFloor,
      startS,
      playerFrame,
      FLOOR_COLS,
      (s) => half + verge - jag(s, 1),
      () => half + verge + floor,
      1 / 8,
      () => white
    );
  }
}
