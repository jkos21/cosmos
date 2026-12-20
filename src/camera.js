/**
 * Smooth damped 3D orbit + multi-scale logarithmic zoom camera controller.
 * Continuously spans ~5+ orders of magnitude from Cosmic Web (distance ≈ 128 Mpc)
 * down through Single Galaxy (distance ≈ 1.92 units ≈ 55 kpc) and H II Molecular
 * Cloud (0.042 units ≈ 1–2 pc) into the Solar Nursery / Planetary System (0.00085 units ≈ 1.5 AU).
 * Uses Float64 camera-relative coordinates to eliminate float32 jitter at pc/AU scales.
 */

export const MIN_DIST = 0.00085;          // ~1.5 AU inner solar system inspection
export const NURSERY_DIST = 0.0055;       // ~10–20 AU default Solar Nursery / planetary system framing
export const NURSERY_CLOUD_DIST = 0.042;  // ~1–2 pc H II molecular cloud framing
export const GALAXY_DIST = 1.92;          // Default comfortable galaxy framing (~55 kpc field)
export const COSMIC_DIST = 82.0;          // Default grand cosmic web framing
export const MAX_DIST = 128.0;            // Deepest cosmic web pullback

const LOG_MIN = Math.log(MIN_DIST);
const LOG_MAX = Math.log(MAX_DIST);

function clamp(x, lo, hi) {
  return x < lo ? lo : x > hi ? hi : x;
}

export function createIdentityMat4() {
  const m = new Float32Array(16);
  m[0] = m[5] = m[10] = m[15] = 1;
  return m;
}

export function multiplyMat4(out, a, b) {
  for (let i = 0; i < 4; i++) {
    const b0 = b[i * 4];
    const b1 = b[i * 4 + 1];
    const b2 = b[i * 4 + 2];
    const b3 = b[i * 4 + 3];
    out[i * 4] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3;
    out[i * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3;
    out[i * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
    out[i * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
  }
  return out;
}

export function buildModelMatrix(out, pos, scale, tiltX, tiltZ) {
  const cx = Math.cos(tiltX);
  const sx = Math.sin(tiltX);
  const cz = Math.cos(tiltZ);
  const sz = Math.sin(tiltZ);

  // R = Rz * Rx, scaled by `scale`
  out[0] = cz * scale;
  out[1] = sz * scale;
  out[2] = 0;
  out[3] = 0;

  out[4] = -sz * cx * scale;
  out[5] = cz * cx * scale;
  out[6] = sx * scale;
  out[7] = 0;

  out[8] = sz * sx * scale;
  out[9] = -cz * sx * scale;
  out[10] = cx * scale;
  out[11] = 0;

  out[12] = pos[0];
  out[13] = pos[1];
  out[14] = pos[2];
  out[15] = 1;
  return out;
}

function perspective(out, fovy, aspect, near, far) {
  const f = 1.0 / Math.tan(fovy * 0.5);
  const nf = 1.0 / (near - far);
  out.fill(0);
  out[0] = f / aspect;
  out[5] = f;
  out[10] = (far + near) * nf;
  out[11] = -1;
  out[14] = 2 * far * near * nf;
  return out;
}

function lookAt(out, eye, target, up) {
  let zx = eye[0] - target[0];
  let zy = eye[1] - target[1];
  let zz = eye[2] - target[2];
  let len = Math.hypot(zx, zy, zz) || 1;
  zx /= len;
  zy /= len;
  zz /= len;

  let xx = up[1] * zz - up[2] * zy;
  let xy = up[2] * zx - up[0] * zz;
  let xz = up[0] * zy - up[1] * zx;
  len = Math.hypot(xx, xy, xz);
  if (len < 1e-6) {
    xx = 1;
    xy = 0;
    xz = 0;
  } else {
    xx /= len;
    xy /= len;
    xz /= len;
  }

  const yx = zy * xz - zz * xy;
  const yy = zz * xx - zx * xz;
  const yz = zx * xy - zy * xx;

  out[0] = xx;
  out[1] = yx;
  out[2] = zx;
  out[3] = 0;

  out[4] = xy;
  out[5] = yy;
  out[6] = zy;
  out[7] = 0;

  out[8] = xz;
  out[9] = yz;
  out[10] = zz;
  out[11] = 0;

  out[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
  out[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
  out[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
  out[15] = 1;
  return out;
}

function invertMat4(out, m) {
  const a00 = m[0], a01 = m[1], a02 = m[2], a03 = m[3];
  const a10 = m[4], a11 = m[5], a12 = m[6], a13 = m[7];
  const a20 = m[8], a21 = m[9], a22 = m[10], a23 = m[11];
  const a30 = m[12], a31 = m[13], a32 = m[14], a33 = m[15];

  const b00 = a00 * a11 - a01 * a10;
  const b01 = a00 * a12 - a02 * a10;
  const b02 = a00 * a13 - a03 * a10;
  const b03 = a01 * a12 - a02 * a11;
  const b04 = a01 * a13 - a03 * a11;
  const b05 = a02 * a13 - a03 * a12;
  const b06 = a20 * a31 - a21 * a30;
  const b07 = a20 * a32 - a22 * a30;
  const b08 = a20 * a33 - a23 * a30;
  const b09 = a21 * a32 - a22 * a31;
  const b10 = a21 * a33 - a23 * a31;
  const b11 = a22 * a33 - a23 * a32;

  let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
  if (Math.abs(det) < 1e-24) return null;
  det = 1.0 / det;

  out[0] = (a11 * b11 - a12 * b10 + a13 * b09) * det;
  out[1] = (a02 * b10 - a01 * b11 - a03 * b09) * det;
  out[2] = (a31 * b05 - a32 * b04 + a33 * b03) * det;
  out[3] = (a22 * b04 - a21 * b05 - a23 * b03) * det;
  out[4] = (a12 * b08 - a10 * b11 - a13 * b07) * det;
  out[5] = (a00 * b11 - a02 * b08 + a03 * b07) * det;
  out[6] = (a32 * b02 - a30 * b05 - a33 * b01) * det;
  out[7] = (a20 * b05 - a22 * b02 + a23 * b01) * det;
  out[8] = (a10 * b10 - a11 * b08 + a13 * b06) * det;
  out[9] = (a01 * b08 - a00 * b10 - a03 * b06) * det;
  out[10] = (a30 * b04 - a31 * b02 + a33 * b00) * det;
  out[11] = (a21 * b02 - a20 * b04 - a23 * b00) * det;
  out[12] = (a11 * b07 - a10 * b09 - a12 * b06) * det;
  out[13] = (a00 * b09 - a01 * b07 + a02 * b06) * det;
  out[14] = (a31 * b01 - a30 * b03 - a32 * b00) * det;
  out[15] = (a20 * b03 - a21 * b01 + a22 * b00) * det;
  return out;
}

export class OrbitZoomCamera {
  constructor() {
    this.fovRad = (48 * Math.PI) / 180;
    this.aspect = 16 / 9;

    this.yaw = 0.52;
    this.pitch = 0.36;
    this.targetYaw = 0.52;
    this.targetPitch = 0.36;

    this.logDist = Math.log(COSMIC_DIST);
    this.targetLogDist = this.logDist;

    this.target = new Float64Array(3);
    this.goalTarget = new Float64Array(3);
    this.eye = new Float64Array([0, 0, COSMIC_DIST]);

    this.view = new Float32Array(16);
    this.proj = new Float32Array(16);
    this.viewProj = new Float32Array(16);
    this.invViewProj = new Float32Array(16);

    // Camera-relative Float32 matrices (origin at eye) + stable sky-ray inverse matrix
    this.viewRel = new Float32Array(16);
    this.viewProjRel = new Float32Array(16);
    this.skyInvViewProj = new Float32Array(16);

    this._skyProj = new Float32Array(16);
    this._skyViewProj = new Float32Array(16);
  }

  get distance() {
    return Math.exp(this.logDist);
  }

  /**
   * Normalized zoom factor: 0.0 = cosmic web (~80+ Mpc), 1.0 = single galaxy (< 2 units).
   */
  get zoomFactor() {
    const d = this.distance;
    const t = (Math.log(24.0) - Math.log(d)) / (Math.log(24.0) - Math.log(0.95));
    return clamp(t, 0, 1);
  }

  /**
   * Normalized nursery zoom factor: 0.0 = galaxy scale (>= 0.38), 1.0 = nursery/system (<= 0.022).
   */
  get nurseryZoomFactor() {
    const t = (Math.log(0.38) - Math.log(this.distance)) / (Math.log(0.38) - Math.log(0.022));
    return clamp(t, 0, 1);
  }

  /**
   * Active zoom scale tier: 'nursery' | 'galaxy' | 'cosmic'.
   */
  get zoomTier() {
    const d = this.distance;
    if (d < 0.18) return 'nursery';
    if (d < 6.5) return 'galaxy';
    return 'cosmic';
  }

  orbitBy(dx, dy) {
    this.targetYaw -= dx * 0.0055;
    this.targetPitch = clamp(this.targetPitch + dy * 0.0055, -1.42, 1.42);
  }

  zoomBy(deltaLog) {
    this.targetLogDist = clamp(this.targetLogDist + deltaLog, LOG_MIN, LOG_MAX);
  }

  focusGalaxy(tiltPitch = 0.48) {
    // Gently pull back on narrower/square viewports so spiral arms never clip UI
    const aspectScale = Math.max(1.0, 1.32 / Math.max(0.65, this.aspect));
    this.targetLogDist = Math.log(GALAXY_DIST * aspectScale);
    this.targetPitch = clamp(tiltPitch, -1.1, 1.1);
  }

  focusNursery(tiltPitch = 0.54) {
    const aspectScale = Math.max(1.0, 1.28 / Math.max(0.65, this.aspect));
    this.targetLogDist = Math.log(NURSERY_DIST * aspectScale);
    this.targetPitch = clamp(tiltPitch, -1.1, 1.1);
  }

  zoomOutToWeb() {
    this.targetLogDist = Math.log(COSMIC_DIST);
    this.goalTarget[0] = 0;
    this.goalTarget[1] = 0;
    this.goalTarget[2] = 0;
  }

  setGoalTarget(pos) {
    this.goalTarget[0] = pos[0];
    this.goalTarget[1] = pos[1];
    this.goalTarget[2] = pos[2];
  }

  /**
   * Shift current damped camera target in Float64 world space (e.g. to co-move
   * in exact lockstep with a tracked galaxy or nursery while scrubbing cosmic time)
   * without disturbing orbit angles, zoom distance, or spatial transition damping.
   */
  shiftTarget(dx, dy, dz) {
    if (Number.isFinite(dx) && Number.isFinite(dy) && Number.isFinite(dz)) {
      this.target[0] += dx;
      this.target[1] += dy;
      this.target[2] += dz;
    }
    return this;
  }

  update(dt, autoDriftSpeed = 0, targetSnapBlend = null) {
    const damp = 1.0 - Math.exp(-dt * 6.5);
    const targetDamp =
      typeof targetSnapBlend === 'number'
        ? clamp(targetSnapBlend, 0, 1)
        : 1.0 - Math.exp(-dt * 7.8);

    this.targetYaw += autoDriftSpeed * dt;

    this.yaw += (this.targetYaw - this.yaw) * damp;
    this.pitch += (this.targetPitch - this.pitch) * damp;
    this.logDist += (this.targetLogDist - this.logDist) * damp;

    this.target[0] += (this.goalTarget[0] - this.target[0]) * targetDamp;
    this.target[1] += (this.goalTarget[1] - this.target[1]) * targetDamp;
    this.target[2] += (this.goalTarget[2] - this.target[2]) * targetDamp;

    const d = this.distance;
    const cp = Math.cos(this.pitch);
    const sp = Math.sin(this.pitch);
    const cy = Math.cos(this.yaw);
    const sy = Math.sin(this.yaw);

    // Spherical offset computed in Float64 before deriving eye
    const offX = d * cp * sy;
    const offY = d * sp;
    const offZ = d * cp * cy;

    this.eye[0] = this.target[0] + offX;
    this.eye[1] = this.target[1] + offY;
    this.eye[2] = this.target[2] + offZ;

    const near = Math.max(1e-6, d * 0.012);
    const far = Math.max(260.0, d * 6.5);

    perspective(this.proj, this.fovRad, this.aspect, near, far);
    lookAt(this.view, this.eye, this.target, [0, 1, 0]);
    multiplyMat4(this.viewProj, this.proj, this.view);
    invertMat4(this.invViewProj, this.viewProj);

    // Rotation-only camera-relative view matrix using Float64 eye->target direction
    const dx = this.target[0] - this.eye[0];
    const dy = this.target[1] - this.eye[1];
    const dz = this.target[2] - this.eye[2];
    const dirLen = Math.hypot(dx, dy, dz) || 1;
    lookAt(this.viewRel, [0, 0, 0], [dx / dirLen, dy / dirLen, dz / dirLen], [0, 1, 0]);
    multiplyMat4(this.viewProjRel, this.proj, this.viewRel);

    // Well-conditioned sky ray unprojection matrix (immune to tiny near planes at AU scale)
    perspective(this._skyProj, this.fovRad, this.aspect, 0.1, 100.0);
    multiplyMat4(this._skyViewProj, this._skyProj, this.viewRel);
    invertMat4(this.skyInvViewProj, this._skyViewProj);
  }

  /**
   * Project world point to CSS screen coordinates (or null if behind camera)
   * using Float64 camera-relative offset + viewProjRel for jitter-free pc/AU projection.
   */
  projectToScreen(worldPos, width, height) {
    const rx = worldPos[0] - this.eye[0];
    const ry = worldPos[1] - this.eye[1];
    const rz = worldPos[2] - this.eye[2];
    const m = this.viewProjRel;
    const cx = m[0] * rx + m[4] * ry + m[8] * rz + m[12];
    const cy = m[1] * rx + m[5] * ry + m[9] * rz + m[13];
    const cw = m[3] * rx + m[7] * ry + m[11] * rz + m[15];
    if (cw <= 1e-6) return null;
    const ndcX = cx / cw;
    const ndcY = cy / cw;
    if (ndcX < -1.08 || ndcX > 1.08 || ndcY < -1.08 || ndcY > 1.08) return null;
    return {
      x: (ndcX * 0.5 + 0.5) * width,
      y: (0.5 - ndcY * 0.5) * height,
      depth: cw,
    };
  }
}
