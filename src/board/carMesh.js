// The body shell of the rally hatchback: a lofted lower body with the wheel arches cut into it, the
// bonnet, the hatch, the glasshouse as flat panels with the windows set into them, the boxy arch
// flares and the dark wells behind them. Dimensions were read off the mockup frames through the film
// cameras. Authored with +z forward (see meshKit.js). Pure: no GL, no DOM.

import { createMesh, finishMesh, face, quadV, table, add, scale, normalize, lerp } from './meshKit.js';
import { decalUV } from './carLivery.js';
import {
  MAT, AXLE_Z, TYRE_RADIUS, HATCH_N, HATCH_LEN, HATCH_Y, HATCH_Z, hatchPoint, beltY, roofY, eaveY, glassX, beltX, archY, section, sideX,
  sideUV, rearUV, topUV, frontUV, tailZ, occlusion,
} from './carShape.js';
import { addDetails } from './carParts.js';

export { MAT, AXLE_Z, HALF_TRACK, TYRE_RADIUS } from './carShape.js';

// A section as a list of {y, nx, ny}: two entries per segment, so that neighbouring segments blend
// over a narrow chamfer. Joints listed in `soft` are averaged instead.
function chamfered(pts, soft = []) {
  const segs = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    const dx = pts[i + 1][0] - pts[i][0], dy = pts[i + 1][1] - pts[i][1];
    const len = Math.hypot(dx, dy) || 1e-6;
    segs.push({ dx, dy, len, nx: dy / len, ny: -dx / len });
  }
  const out = [];
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    for (let end = 0; end < 2; end++) {
      const joint = i + end, inner = joint > 0 && joint < segs.length;
      const e = inner ? Math.min(0.012, s.len * 0.35) / s.len : 0;
      const t = end ? 1 - e : e;
      let nx = s.nx, ny = s.ny;
      if (inner && soft.includes(joint)) {
        const o = segs[end ? i + 1 : i - 1];
        const n = normalize([s.nx + o.nx, s.ny + o.ny, 0]);
        nx = n[0]; ny = n[1];
      }
      out.push({ x: pts[i][0] + s.dx * t, y: pts[i][1] + s.dy * t, nx, ny });
    }
  }
  return out;
}

function stations() {
  const zs = [];
  for (let z = -1.86; z < 1.9; z += 0.13) zs.push(z);
  zs.push(1.90, HATCH_Z, -1.55, -0.5, 0.3, 0.80, 0.83);
  for (const zc of [-AXLE_Z, AXLE_Z]) {
    for (const d of [0, 0.09, 0.15, 0.21, 0.27, 0.32, 0.36, 0.395, 0.418, 0.434, 0.45]) zs.push(zc - d, zc + d);
  }
  return zs.filter((z) => z >= -1.86 && z <= 1.90).sort((a, b) => a - b).filter((z, i, all) => i === 0 || z - all[i - 1] > 0.004);
}

// One ring of the lower body on one flank, the points under an arch pushed up to its edge.
function flankRing(z, sign) {
  const s = section(z), a = archY(z);
  const x = s.map((p) => [p[1], p[0]]);
  return chamfered(s).map((v) => {
    const y = Math.max(v.y, Math.min(a, beltY(z) - 0.01));
    const dz = (table(section(z + 0.02).map((p) => [p[1], p[0]]), v.y) - table(section(z - 0.02).map((p) => [p[1], p[0]]), v.y)) / 0.04;
    const p = [sign * table(x, y), y, z];
    return { p, n: normalize([sign * v.nx, v.ny, -dz * v.nx]), uv: sideUV(sign)(p), ao: occlusion(y) };
  });
}

function flanks(mesh) {
  const zs = stations();
  for (const sign of [-1, 1]) {
    let prev = flankRing(zs[0], sign);
    for (let i = 1; i < zs.length; i++) {
      const next = flankRing(zs[i], sign);
      for (let k = 0; k + 1 < next.length; k++) quadV(mesh, prev[k], prev[k + 1], next[k + 1], next[k], MAT.PAINT);
      prev = next;
    }
  }
}

// The closing faces at both ends: a chamfer in from the flank ring, then flat strips across.
function endCap(mesh, z, dir, zAt, top, uv) {
  const ring = flankRing(z, 1);
  const edge = ring.map((v) => {
    const y = Math.min(v.p[1], top);
    return [v.p[0] - 0.022, y, zAt(y)];
  });
  for (const sign of [-1, 1]) {
    const flip = (p) => [sign * p[0], p[1], p[2]];
    for (let k = 0; k + 1 < ring.length; k++) {
      const vert = (i, onEdge) => {
        const p = flip(onEdge ? edge[i] : ring[i].p);
        const n = normalize([sign * ring[i].n[0] * (onEdge ? 0.25 : 1), ring[i].n[1] * 0.4, dir * (onEdge ? 1 : 0.35)]);
        return { p, n, uv: uv(p), ao: occlusion(p[1]) };
      };
      quadV(mesh, vert(k, false), vert(k + 1, false), vert(k + 1, true), vert(k, true), MAT.PAINT);
    }
  }
  for (let k = 0; k + 1 < edge.length; k++) {
    const a = edge[k], b = edge[k + 1];
    face(mesh, [[-a[0], a[1], a[2]], a, b, [-b[0], b[1], b[2]]], [0, 0, dir], MAT.PAINT, uv, occlusion((a[1] + b[1]) / 2));
  }
  return edge;
}

function tailAndNose(mesh) {
  const rear = endCap(mesh, -1.86, -1, tailZ, 0.955, rearUV);
  // the sloping deck under the glass and the hatch up to the roof
  const rows = [rear[rear.length - 1], [beltX(-1.86), beltY(-1.86), -1.86], [glassX(HATCH_Y), HATCH_Y, HATCH_Z], [glassX(eaveY(-1.43)), eaveY(-1.43), -1.43]];
  for (let i = 0; i + 1 < rows.length; i++) {
    const a = rows[i], b = rows[i + 1];
    face(mesh, [[-a[0], a[1], a[2]], a, b, [-b[0], b[1], b[2]]], [0, 1, -1], MAT.PAINT, rearUV);
  }
  const nose = endCap(mesh, 1.90, 1, (y) => table([[0.45, 1.955], [0.77, 1.935]], y), 0.765, frontUV);
  const n = nose[nose.length - 1], w = beltX(1.90);
  face(mesh, [[-w, beltY(1.90), 1.90], [w, beltY(1.90), 1.90], n, [-n[0], n[1], n[2]]], [0, 1, 0.5], MAT.PAINT, topUV);
}

function bonnet(mesh) {
  const rings = [0.80, 0.90, 1.05, 1.2, 1.35, 1.5, 1.65, 1.76, 1.84, 1.90].map((z) => {
    const y = beltY(z), x = beltX(z);
    const crest = table([[0.82, 0], [1.0, 1], [1.7, 1], [1.86, 0]], z);
    // listed from the centre outwards so that the chamfer normals come out on top
    return chamfered([[0, y + 0.022 + 0.032 * crest], [0.40, y + 0.020 + 0.028 * crest], [0.47, y + 0.018],
      [x - 0.035, y + 0.014], [x, y]], [1]).map((v) => ({ ...v, z, dy: (beltY(z + 0.03) - beltY(z - 0.03)) / 0.06 }));
  });
  for (const sign of [-1, 1]) {
    const vert = (v) => {
      const p = [sign * v.x, v.y, v.z];
      // chamfered() turns normals to the right of the direction of travel: here that is down
      return { p, n: normalize([-sign * v.nx, -v.ny, v.ny * v.dy]), uv: topUV(p), ao: 1 };
    };
    for (let i = 0; i + 1 < rings.length; i++) {
      for (let k = 0; k + 1 < rings[i].length; k++) {
        quadV(mesh, vert(rings[i][k]), vert(rings[i][k + 1]), vert(rings[i + 1][k + 1]), vert(rings[i + 1][k]), MAT.PAINT);
      }
    }
  }
}

function roof(mesh) {
  const zs = [-1.43, -1.25, -1.0, -0.65, -0.2, 0.02, 0.21];
  const rings = zs.map((z) => {
    const y = roofY(z), e = eaveY(z), x = glassX(e);
    return chamfered([[x, e], [x - 0.026, y - 0.006], [0.42, y + 0.004], [0, y + 0.013]], [2]);
  });
  for (const sign of [-1, 1]) {
    const vert = (i, k) => {
      const v = rings[i][k], p = [sign * v.x, v.y, zs[i]];
      return { p, n: normalize([sign * v.nx, v.ny, 0]), uv: topUV(p), ao: 1 };
    };
    for (let i = 0; i + 1 < zs.length; i++) {
      for (let k = 0; k + 1 < rings[i].length; k++) quadV(mesh, vert(i, k), vert(i, k + 1), vert(i + 1, k + 1), vert(i + 1, k), MAT.PAINT);
    }
  }
  // the header above the windscreen and the lip above the hatch
  for (const [i, dir, uv] of [[0, -1, rearUV], [zs.length - 1, 1, topUV]]) {
    const half = rings[i].map((v) => [v.x, v.y, zs[i]]);
    face(mesh, [...half, ...half.map((p) => [-p[0], p[1], p[2]]).reverse()], [0, 0.4, dir], MAT.PAINT, uv);
  }
}

function glasshouse(mesh) {
  const hatch = (z) => table([[HATCH_Z, HATCH_Y], [-1.43, eaveY(-1.43)]], z);
  const pillar = (z) => table([[0.21, eaveY(0.21)], [0.80, beltY(0.80)]], z);
  const top = (z) => (z < -1.43 ? hatch(z) : z > 0.21 ? pillar(z) : eaveY(z));
  const zs = [HATCH_Z, -1.55, -1.43, -1.25, -1.0, -0.65, -0.5, -0.2, 0.02, 0.21, 0.3, 0.45, 0.6, 0.80];
  for (const sign of [-1, 1]) {
    const lo = zs.map((z) => [sign * glassX(beltY(z)), beltY(z), z]);
    const hi = zs.map((z) => [sign * glassX(top(z)), top(z), z]);
    const n = normalize([sign, 0.52, 0]);
    const vert = (p) => ({ p, n, uv: sideUV(sign)(p) });
    for (let i = 0; i + 1 < zs.length; i++) quadV(mesh, vert(lo[i]), vert(lo[i + 1]), vert(hi[i + 1]), vert(hi[i]), MAT.PAINT);
  }
  const a = [glassX(beltY(0.80)), beltY(0.80), 0.80], b = [glassX(eaveY(0.21)), eaveY(0.21), 0.21];
  face(mesh, [[-a[0], a[1], a[2]], a, b, [-b[0], b[1], b[2]]], [0, 1, 1], MAT.PAINT, topUV);
}

// A convex outline with rounded corners as points and outward directions, in a plane's (u, v).
function rounded(corners, radius) {
  const area = corners.reduce((s, p, i) => { const q = corners[(i + 1) % corners.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0);
  const pts = area > 0 ? corners : [...corners].reverse();
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], a = pts[(i + pts.length - 1) % pts.length], b = pts[(i + 1) % pts.length];
    const d0 = [p[0] - a[0], p[1] - a[1]], d1 = [b[0] - p[0], b[1] - p[1]];
    const n0 = normalize([d0[1], -d0[0], 0]), n1 = normalize([d1[1], -d1[0], 0]);
    // distance along both edges to where the rounding starts
    const turn = Math.acos(Math.max(-1, Math.min(1, n0[0] * n1[0] + n0[1] * n1[1])));
    const centreBack = radius / Math.cos(turn / 2);
    const bis = normalize([n0[0] + n1[0], n0[1] + n1[1], 0]);
    const c = [p[0] - bis[0] * centreBack, p[1] - bis[1] * centreBack];
    const from = Math.atan2(n0[1], n0[0]);
    let span = Math.atan2(n1[1], n1[0]) - from;
    if (span < 0) span += Math.PI * 2;
    for (let k = 0; k <= 3; k++) {
      const q = from + (span * k) / 3;
      out.push({ u: c[0] + Math.cos(q) * radius, v: c[1] + Math.sin(q) * radius, nu: Math.cos(q), nv: Math.sin(q) });
    }
  }
  return out;
}

// A window in its rubber: place(u, v, lift) puts a plane point into space, `n` is the plane's normal.
function glassUnit(mesh, corners, radius, place, n) {
  const line = rounded(corners, radius);
  const ring = (grow, lift, tilt) => line.map((q) => {
    const p = place(q.u + q.nu * grow, q.v + q.nv * grow, lift);
    const out = add(place(q.u + q.nu, q.v + q.nv, 0), scale(place(q.u, q.v, 0), -1));
    return { p, n: normalize(add(n, scale(normalize(out), tilt))) };
  });
  const rings = [ring(0.022, 0.001, 0.9), ring(0.011, 0.012, 0), ring(0, 0.005, -0.8)];
  for (let r = 0; r + 1 < rings.length; r++) {
    for (let i = 0; i < line.length; i++) {
      const j = (i + 1) % line.length;
      quadV(mesh, rings[r][i], rings[r][j], rings[r + 1][j], rings[r + 1][i], MAT.TRIM);
    }
  }
  face(mesh, line.map((q) => place(q.u, q.v, 0.005)), n, MAT.GLASS, null);
}

function windows(mesh) {
  const lip = HATCH_LEN - 0.012;
  glassUnit(mesh, [[-0.60, 0.018], [0.60, 0.018], [0.53, lip], [-0.53, lip]], 0.02, hatchPoint, HATCH_N);
  // the windscreen lies from the foot of the screen to the roof's front edge
  const foot = [0, beltY(0.80), 0.80], up = [0, eaveY(0.21) - foot[1], 0.21 - foot[2]];
  const length = Math.hypot(up[1], up[2]), dir = normalize(up), screenN = [0, -dir[2], dir[1]];
  const onScreen = (u, v, lift) => [u, foot[1] + dir[1] * v + screenN[1] * lift, foot[2] + dir[2] * v + screenN[2] * lift];
  glassUnit(mesh, [[-0.745, 0.035], [0.745, 0.035], [0.578, length - 0.045], [-0.578, length - 0.045]], 0.05, onScreen, screenN);
  for (const sign of [-1, 1]) {
    const n = normalize([sign, 0.52, 0]);
    const place = (z, y, lift) => [sign * (glassX(y) + n[0] * sign * lift), y + n[1] * lift, z];
    const low = (z) => beltY(z) + 0.028;
    for (const pane of [
      [[-1.288, low(-1.288)], [-1.135, low(-1.135)], [-1.135, 1.303], [-1.255, 1.303]],
      [[-1.075, low(-1.075)], [-0.505, low(-0.505)], [-0.505, 1.315], [-1.075, 1.305]],
      [[-0.395, low(-0.395)], [0.625, low(0.625)], [0.19, 1.306], [-0.395, 1.318]],
    ]) glassUnit(mesh, pane, 0.028, place, n);
    // the crew's names on the rear door glass
    const u = (z) => (sign > 0 ? (z + 0.73) / 0.2 : (-0.53 - z) / 0.2);
    face(mesh, [[-0.73, 1.085], [-0.53, 1.08], [-0.53, 1.15], [-0.73, 1.155]].map(([z, y]) => place(z, y, 0.007)), n, MAT.DECAL,
      (p) => decalUV('crew', u(p[2]), (1.153 - p[1]) / 0.07));
  }
}

// The boxy flares that stand proud round each wheel, and the dark wells behind them.
function arches(mesh) {
  const line = [[-0.437, 0.27], [-0.42, 0.45], [-0.375, 0.565], [-0.29, 0.66], [-0.16, 0.718], [0, 0.73],
    [0.16, 0.718], [0.29, 0.66], [0.375, 0.565], [0.42, 0.45], [0.437, 0.27]];
  for (const zc of [-AXLE_Z, AXLE_Z]) {
    for (const sign of [-1, 1]) {
      // a point `grow` outwards from the opening, at x (mirrored)
      const path = (grow, x) => line.map(([dz, y], i) => {
        const a = line[Math.max(i - 1, 0)], b = line[Math.min(i + 1, line.length - 1)];
        const n = normalize([-(b[1] - a[1]), b[0] - a[0], 0]);
        const py = i === 0 || i === line.length - 1 ? y : y + n[1] * grow;
        const z = zc + dz + n[0] * grow;
        return [sign * (typeof x === 'function' ? x(py, z) : x), py, z];
      });
      // a broad low blister that grows out of the flank, with a thin black lip round the opening
      const body = (y, z) => sideX(y, z) - 0.006;
      const bands = [
        [path(0.085, body), path(0.042, 0.857), [sign, 0.45, 0], MAT.PAINT],
        [path(0.042, 0.857), path(0.012, 0.866), [sign, 0.2, 0], MAT.PAINT],
        [path(0.012, 0.866), path(0, 0.864), [sign, 0, 0], MAT.TRIM],
        [path(0, 0.864), path(0, 0.81), [0, -1, 0], MAT.DARK],
      ];
      for (const [a, b, out, mat] of bands) {
        for (let i = 0; i + 1 < a.length; i++) {
          const up = i === 0 || i === a.length - 2 ? [sign * 0.5, 0, i ? 1 : -1] : [out[0], out[1], 0];
          // smooth across the arc: each corner takes its own outward normal
          const n = (p) => normalize(out[1] < 0 ? out : [out[0] * 0.95, out[1] + (p[1] - TYRE_RADIUS) * 0.9, -(p[2] - zc) * 0.9]);
          const v = [a[i], a[i + 1], b[i + 1], b[i]].map((p) => ({ p, n: i === 0 || i === a.length - 2 ? normalize(up) : n(p), uv: sideUV(sign)(p), ao: occlusion(Math.max(p[1], 0.4)) }));
          quadV(mesh, v[0], v[1], v[2], v[3], mat);
        }
      }
      const rim = path(0, 0.84), back = path(0, 0.46);
      for (let i = 0; i + 1 < rim.length; i++) {
        const mid = lerp(rim[i], rim[i + 1], 0.5);
        face(mesh, [rim[i], rim[i + 1], back[i + 1], back[i]], [0, TYRE_RADIUS - mid[1], zc - mid[2]], MAT.DARK, null, 0.25);
      }
      face(mesh, back, [sign, 0, 0], MAT.DARK, null, 0.15);
    }
  }
}

function floor(mesh) {
  for (const [x, z0, z1] of [[0.48, -1.82, 1.82], [0.78, -0.80, 0.80]]) {
    face(mesh, [[-x, 0.29, z0], [x, 0.29, z0], [x, 0.29, z1], [-x, 0.29, z1]], [0, -1, 0], MAT.DARK, null, 0.15);
  }
  // nothing to be seen through the arches from the far side
  for (const z of [-1.80, 1.80]) face(mesh, [[-0.62, 0.29, z], [0.62, 0.29, z], [0.62, 0.62, z], [-0.62, 0.62, z]], [0, 0, z], MAT.DARK, null, 0.2);
}

export function buildBody() {
  const mesh = createMesh();
  flanks(mesh);
  tailAndNose(mesh);
  bonnet(mesh);
  roof(mesh);
  glasshouse(mesh);
  windows(mesh);
  arches(mesh);
  floor(mesh);
  addDetails(mesh);
  return finishMesh(mesh);
}
