import * as THREE from 'three';
import { pulse } from './utils.js';
import { TRACK_CFG } from './config.js';

const _fwdFlat = new THREE.Vector3();
const _worldUp = new THREE.Vector3(0, 1, 0);
const _bankQ = new THREE.Quaternion();
// curvature (1/m) applied to a ROM curve segment; sign = direction (state 1 vs 2)
const CURVE_K = 0.012;

/**
 * Track = sampled 3D centre line (x, y, z, heading) indexed by arc length `s` (metres from the start line).
 *
 * Stage-driven:
 *  - `curves`: ROM curve segments `{ fromDist, toDist, state }` (state 1/2 = the two curve directions,
 *    0 = straight). Stage 1 has none (ROM pointer 0D:AE18 = FFFF), stages 3–24 will feed theirs here.
 *  - `elevation`: `[[DIST, height_m], ...]` control points, joined with cosine easing (our own design —
 *    the MSX original is flat).
 */
export class Track {
  constructor(stage = {}) {
    this.step = TRACK_CFG.sampleStep;
    this.metersPerDist = stage.metersPerDist ?? 4;
    this.stageDist = stage.dist ?? 600;
    this.stageLength = this.stageDist * this.metersPerDist;
    this.length = Math.max(TRACK_CFG.length, this.stageLength + TRACK_CFG.drawDistance + 200);
    this.curves = (stage.curves || []).map((c) => ({
      s0: (this.stageDist - c.fromDist) * this.metersPerDist,
      s1: (this.stageDist - c.toDist) * this.metersPerDist,
      k: c.state === 1 ? CURVE_K : c.state === 2 ? -CURVE_K : 0,
    }));
    this.elevationPoints = (stage.elevation || [])
      .map(([dist, h]) => [(this.stageDist - dist) * this.metersPerDist, h])
      .sort((a, b) => a[0] - b[0]);
    this.n = Math.floor(this.length / this.step) + 1;
    this.x = new Float32Array(this.n);
    this.y = new Float32Array(this.n);
    this.z = new Float32Array(this.n);
    this.heading = new Float32Array(this.n);
    this.curvature = new Float32Array(this.n);
    this._build();
  }

  /** DIST counter (ROM units) for a track position. */
  distAt(s) {
    return this.stageDist - s / this.metersPerDist;
  }

  sAtDist(dist) {
    return (this.stageDist - dist) * this.metersPerDist;
  }

  curvatureAt(s) {
    let k = 0;
    for (const c of this.curves) {
      if (c.k !== 0) k += c.k * pulse(s, c.s0, c.s1);
    }
    return k;
  }

  elevationAt(s) {
    const pts = this.elevationPoints;
    if (pts.length === 0) return 0;
    if (s <= pts[0][0]) return pts[0][1];
    const last = pts[pts.length - 1];
    if (s >= last[0]) return last[1];
    for (let i = 0; i < pts.length - 1; i++) {
      const [s0, h0] = pts[i];
      const [s1, h1] = pts[i + 1];
      if (s >= s0 && s <= s1) {
        const t = (s - s0) / Math.max(1e-6, s1 - s0);
        const e = (1 - Math.cos(t * Math.PI)) * 0.5;
        return h0 + (h1 - h0) * e;
      }
    }
    return 0;
  }

  _build() {
    let x = 0;
    let z = 0;
    let heading = 0;
    for (let i = 0; i < this.n; i++) {
      const s = i * this.step;
      this.x[i] = x;
      this.y[i] = this.elevationAt(s);
      this.z[i] = z;
      this.heading[i] = heading;
      const k = this.curvatureAt(s);
      this.curvature[i] = k;
      heading += k * this.step;
      x += Math.sin(heading) * this.step;
      z += Math.cos(heading) * this.step;
    }
  }

  _sampleIndex(s) {
    const maxS = this.length - this.step * 2;
    const clamped = THREE.MathUtils.clamp(s, 0, maxS);
    const t = clamped / this.step;
    const i = Math.min(Math.floor(t), this.n - 2);
    return { i, f: t - i, s: clamped };
  }

  _writeFrame(i, f, target) {
    const i2 = i + 1;
    const nf = 1 - f;

    const px = this.x[i] * nf + this.x[i2] * f;
    const py = this.y[i] * nf + this.y[i2] * f;
    const pz = this.z[i] * nf + this.z[i2] * f;
    const heading = this.heading[i] * nf + this.heading[i2] * f;
    const curvature = this.curvature[i] * nf + this.curvature[i2] * f;
    const slope = (this.y[i2] - this.y[i]) / this.step;

    target.position.set(px, py, pz);
    target.heading = heading;
    target.curvature = curvature;
    target.slope = slope;

    _fwdFlat.set(Math.sin(heading), 0, Math.cos(heading));
    target.forward.set(_fwdFlat.x, slope, _fwdFlat.z).normalize();
    target.right.copy(_worldUp).cross(target.forward);
    if (target.right.lengthSq() < 1e-8) {
      target.right.set(1, 0, 0);
    } else {
      target.right.normalize();
    }
    target.up.copy(target.forward).cross(target.right).normalize();

    const bank = THREE.MathUtils.clamp(-curvature * 16, -0.32, 0.32);
    if (Math.abs(bank) > 1e-5) {
      _bankQ.setFromAxisAngle(target.forward, bank);
      target.right.applyQuaternion(_bankQ);
      target.up.copy(target.forward).cross(target.right).normalize();
      target.right.copy(target.up).cross(target.forward).normalize();
    }

    target.bank = bank;
    return target;
  }

  getFrame(s, target) {
    if (s < 0) {
      this._writeFrame(0, 0, target);
      target.position.addScaledVector(target.forward, s);
      return target;
    }
    const { i, f } = this._sampleIndex(s);
    return this._writeFrame(i, f, target);
  }

  createFrame() {
    return {
      position: new THREE.Vector3(),
      forward: new THREE.Vector3(),
      right: new THREE.Vector3(),
      up: new THREE.Vector3(),
      heading: 0,
      curvature: 0,
      slope: 0,
      bank: 0,
    };
  }
}

export function worldToLocal(out, worldPoint, playerFrame) {
  const dx = worldPoint.x - playerFrame.position.x;
  const dy = worldPoint.y - playerFrame.position.y;
  const dz = worldPoint.z - playerFrame.position.z;
  out.set(
    dx * playerFrame.right.x + dy * playerFrame.right.y + dz * playerFrame.right.z,
    dx * playerFrame.up.x + dy * playerFrame.up.y + dz * playerFrame.up.z,
    -(dx * playerFrame.forward.x + dy * playerFrame.forward.y + dz * playerFrame.forward.z)
  );
  return out;
}

export function worldDirToLocal(out, worldDir, playerFrame) {
  out.set(
    worldDir.dot(playerFrame.right),
    worldDir.dot(playerFrame.up),
    -worldDir.dot(playerFrame.forward)
  );
  return out;
}
