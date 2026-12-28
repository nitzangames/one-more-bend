// Unit geometry of one dry stone: a rounded block with its under side left off. A vertex is a core
// (-1..1 per axis, a point of the inner box) and a normal that rounds it off, so the shader can give
// every stone its own size with a bevel of the same few centimetres.

export const STONE_STRIDE = 6; // floats per vertex: core 3, normal 3

// +x, -x, +y, +z, -z as [axis, sign]
const FACES = [[0, 1], [0, -1], [1, 1], [2, 1], [2, -1]];

// grid: parameters across a face; beyond -1 and 1 they turn the corner into the bevel. With rounded
// false the normals point out of the corners, so that neighbouring faces share their corner vertices.
export function stoneMesh(grid, rounded) {
  const data = [], index = [];
  const n = grid.length;
  for (const [a, s] of FACES) {
    const u = (a + 1) % 3, v = (a + 2) % 3, first = data.length / STONE_STRIDE, nominal = [];
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const core = [0, 0, 0], normal = [0, 0, 0];
        core[a] = s; core[u] = Math.max(-1, Math.min(1, grid[i])); core[v] = Math.max(-1, Math.min(1, grid[j]));
        if (rounded) {
          normal[a] = s; normal[u] = grid[i] - core[u]; normal[v] = grid[j] - core[v];
        } else {
          normal[0] = core[0]; normal[1] = core[1]; normal[2] = core[2];
        }
        const l = Math.hypot(...normal) || 1;
        data.push(...core, normal[0] / l, normal[1] / l, normal[2] / l);
        nominal.push(core.map((c, k) => c * 0.4 + (rounded ? normal[k] / l * 0.1 : c * 0.1)));
      }
    }
    for (let j = 0; j + 1 < n; j++) {
      for (let i = 0; i + 1 < n; i++) {
        const q = [j * n + i, j * n + i + 1, (j + 1) * n + i + 1, (j + 1) * n + i];
        for (const t of [[q[0], q[1], q[2]], [q[0], q[2], q[3]]]) {
          const [p0, p1, p2] = t.map((k) => nominal[k]);
          const e = p1.map((c, k) => c - p0[k]), f = p2.map((c, k) => c - p0[k]);
          const out = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]][a] * s > 0;
          index.push(first + t[0], first + t[out ? 1 : 2], first + t[out ? 2 : 1]);
        }
      }
    }
  }
  return { data: new Float32Array(data), index: new Uint16Array(index) };
}
