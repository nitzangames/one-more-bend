// The four side planes of the view, for culling tiles and trees. Nothing here allocates.

// planes: Float64Array(16), four (nx, ny, nz, d) with the inside positive. m: column-major view-projection.
export function setFrustum(planes, m) {
  for (let p = 0; p < 4; p++) {
    const row = p >> 1, sign = p & 1 ? -1 : 1, o = p * 4;
    const x = m[3] + sign * m[row], y = m[7] + sign * m[4 + row], z = m[11] + sign * m[8 + row], d = m[15] + sign * m[12 + row];
    const len = Math.sqrt(x * x + y * y + z * z) || 1;
    planes[o] = x / len; planes[o + 1] = y / len; planes[o + 2] = z / len; planes[o + 3] = d / len;
  }
}

export function sphereVisible(planes, x, y, z, r) {
  for (let o = 0; o < 16; o += 4) {
    if (planes[o] * x + planes[o + 1] * y + planes[o + 2] * z + planes[o + 3] < -r) return false;
  }
  return true;
}
