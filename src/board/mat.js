// Column-major 4x4 matrices in preallocated Float64Arrays. Nothing here allocates except mat4().

export function mat4() {
  const m = new Float64Array(16);
  m[0] = m[5] = m[10] = m[15] = 1;
  return m;
}

// out = a * b; out must not be a or b.
export function multiply(out, a, b) {
  for (let c = 0; c < 4; c++) {
    const b0 = b[c * 4], b1 = b[c * 4 + 1], b2 = b[c * 4 + 2], b3 = b[c * 4 + 3];
    for (let r = 0; r < 4; r++) out[c * 4 + r] = a[r] * b0 + a[4 + r] * b1 + a[8 + r] * b2 + a[12 + r] * b3;
  }
  return out;
}

export function invert(out, m) {
  const a00 = m[0], a01 = m[1], a02 = m[2], a03 = m[3], a10 = m[4], a11 = m[5], a12 = m[6], a13 = m[7];
  const a20 = m[8], a21 = m[9], a22 = m[10], a23 = m[11], a30 = m[12], a31 = m[13], a32 = m[14], a33 = m[15];
  const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10;
  const b03 = a01 * a12 - a02 * a11, b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12;
  const b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30, b08 = a20 * a33 - a23 * a30;
  const b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
  const d = 1 / (b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06);
  out[0] = (a11 * b11 - a12 * b10 + a13 * b09) * d;
  out[1] = (a02 * b10 - a01 * b11 - a03 * b09) * d;
  out[2] = (a31 * b05 - a32 * b04 + a33 * b03) * d;
  out[3] = (a22 * b04 - a21 * b05 - a23 * b03) * d;
  out[4] = (a12 * b08 - a10 * b11 - a13 * b07) * d;
  out[5] = (a00 * b11 - a02 * b08 + a03 * b07) * d;
  out[6] = (a32 * b02 - a30 * b05 - a33 * b01) * d;
  out[7] = (a20 * b05 - a22 * b02 + a23 * b01) * d;
  out[8] = (a10 * b10 - a11 * b08 + a13 * b06) * d;
  out[9] = (a01 * b08 - a00 * b10 - a03 * b06) * d;
  out[10] = (a30 * b04 - a31 * b02 + a33 * b00) * d;
  out[11] = (a21 * b02 - a20 * b04 - a23 * b00) * d;
  out[12] = (a11 * b07 - a10 * b09 - a12 * b06) * d;
  out[13] = (a00 * b09 - a01 * b07 + a02 * b06) * d;
  out[14] = (a31 * b01 - a30 * b03 - a32 * b00) * d;
  out[15] = (a20 * b03 - a21 * b01 + a22 * b00) * d;
  return out;
}

// Orthonormal basis of a yaw/pitch/roll pose into b[0..8] = right, up, forward. Yaw is a compass
// heading (0 = -z, positive to the right), positive roll dips the right side.
export function basis(b, yaw, pitch, roll) {
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  const fx = sy * cp, fy = sp, fz = -cy * cp;
  const rx = cy, rz = sy; // level right
  const ux = -rz * fy, uy = rz * fx - rx * fz, uz = rx * fy; // right x forward
  const c = Math.cos(roll), s = Math.sin(roll);
  b[0] = rx * c - ux * s; b[1] = -uy * s; b[2] = rz * c - uz * s;
  b[3] = ux * c + rx * s; b[4] = uy * c; b[5] = uz * c + rz * s;
  b[6] = fx; b[7] = fy; b[8] = fz;
  return b;
}

// Model matrix of an object at (x, y, z) with basis b; its local -z is forward.
export function model(out, b, x, y, z) {
  out[0] = b[0]; out[1] = b[1]; out[2] = b[2]; out[3] = 0;
  out[4] = b[3]; out[5] = b[4]; out[6] = b[5]; out[7] = 0;
  out[8] = -b[6]; out[9] = -b[7]; out[10] = -b[8]; out[11] = 0;
  out[12] = x; out[13] = y; out[14] = z; out[15] = 1;
  return out;
}

export function view(out, b, x, y, z) {
  out[0] = b[0]; out[4] = b[1]; out[8] = b[2]; out[12] = -(b[0] * x + b[1] * y + b[2] * z);
  out[1] = b[3]; out[5] = b[4]; out[9] = b[5]; out[13] = -(b[3] * x + b[4] * y + b[5] * z);
  out[2] = -b[6]; out[6] = -b[7]; out[10] = -b[8]; out[14] = b[6] * x + b[7] * y + b[8] * z;
  out[3] = 0; out[7] = 0; out[11] = 0; out[15] = 1;
  return out;
}

// Reverse-Z perspective: depth 1 at near, 0 at far. zeroToOne false remaps for a -1..1 clip range.
export function perspective(out, fovy, aspect, near, far, zeroToOne) {
  const t = 1 / Math.tan(fovy / 2);
  out.fill(0);
  out[0] = t / aspect;
  out[5] = t;
  out[10] = near / (far - near);
  out[14] = (far * near) / (far - near);
  out[11] = -1;
  if (!zeroToOne) { out[10] = 2 * out[10] + 1; out[14] = 2 * out[14]; }
  return out;
}

// Orthographic with ordinary depth (0 at near, 1 at far), for shadow maps.
export function ortho(out, half, near, far, zeroToOne) {
  out.fill(0);
  out[0] = 1 / half;
  out[5] = 1 / half;
  out[10] = -1 / (far - near);
  out[14] = -near / (far - near);
  out[15] = 1;
  if (!zeroToOne) { out[10] *= 2; out[14] = out[14] * 2 - 1; }
  return out;
}
