import * as THREE from 'three';

export function hash(n) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

export function hash2(a, b) {
  return hash(a * 13.37 + b * 91.7);
}

export function pulse(s, a, b) {
  if (s <= a || s >= b) return 0;
  const t = (s - a) / (b - a);
  return Math.sin(t * Math.PI);
}

export function mergeColoredGeometries(parts) {
  const pieces = [];
  let vertexCount = 0;

  for (const part of parts) {
    const geometry = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry;
    if (part.matrix) geometry.applyMatrix4(part.matrix);
    pieces.push({ geometry, color: new THREE.Color(part.color) });
    vertexCount += geometry.getAttribute('position').count;
  }

  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const colors = new Float32Array(vertexCount * 3);
  let offset = 0;

  for (const { geometry, color } of pieces) {
    const pos = geometry.getAttribute('position');
    const nrm = geometry.getAttribute('normal');
    for (let i = 0; i < pos.count; i++) {
      const o = (offset + i) * 3;
      positions[o] = pos.getX(i);
      positions[o + 1] = pos.getY(i);
      positions[o + 2] = pos.getZ(i);
      if (nrm) {
        normals[o] = nrm.getX(i);
        normals[o + 1] = nrm.getY(i);
        normals[o + 2] = nrm.getZ(i);
      }
      colors[o] = color.r;
      colors[o + 1] = color.g;
      colors[o + 2] = color.b;
    }
    offset += pos.count;
    geometry.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

export function makeCanvasTexture(width, height, paint, options = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  paint(ctx, width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = options.wrapS ?? THREE.RepeatWrapping;
  texture.wrapT = options.wrapT ?? THREE.RepeatWrapping;
  texture.magFilter = options.magFilter ?? THREE.LinearFilter;
  texture.minFilter = options.minFilter ?? THREE.LinearMipmapLinearFilter;
  texture.anisotropy = options.anisotropy ?? 8;
  texture.needsUpdate = true;
  return texture;
}
