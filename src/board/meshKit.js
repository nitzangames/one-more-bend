// Load-time mesh building: polygons, lofts, bevelled boxes, tubes and lathes into one vertex list.
// Authored space is +x right, +y up, +z FORWARD. It is mirrored into render space (-z forward) as
// each vertex is written, and every triangle is wound to agree with its normals, so callers never
// have to think about winding: they only have to say which way is out.

export const STRIDE = 10; // floats per vertex: position 3, normal 3, uv 2, material, occlusion

export function createMesh() {
  return { data: [] };
}

export function finishMesh(mesh) {
  return new Float32Array(mesh.data);
}

export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const scale = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export function normalize(a) {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
}

// piecewise linear y(x) through [[x, y], ...], clamped at both ends
export function table(t, x) {
  if (x <= t[0][0]) return t[0][1];
  for (let i = 1; i < t.length; i++) {
    if (x <= t[i][0]) return t[i - 1][1] + (t[i][1] - t[i - 1][1]) * ((x - t[i - 1][0]) / (t[i][0] - t[i - 1][0]));
  }
  return t[t.length - 1][1];
}

const NO_UV = [0, 0];

// A vertex is { p, n, uv }. Degenerate triangles are dropped.
export function triangle(mesh, a, b, c, mat, ao = 1) {
  const g = cross(sub(b.p, a.p), sub(c.p, a.p));
  if (dot(g, g) < 1e-13) return;
  // mirroring z turns a triangle inside out: decide the winding in render space
  const m = [-g[0], -g[1], g[2]];
  const n = [a.n[0] + b.n[0] + c.n[0], a.n[1] + b.n[1] + c.n[1], -(a.n[2] + b.n[2] + c.n[2])];
  const flip = dot(m, n) < 0;
  for (const v of flip ? [a, c, b] : [a, b, c]) {
    const uv = v.uv ?? NO_UV;
    mesh.data.push(v.p[0], v.p[1], -v.p[2], v.n[0], v.n[1], -v.n[2], uv[0], uv[1], mat, v.ao ?? ao);
  }
}

export function quadV(mesh, a, b, c, d, mat, ao = 1) {
  triangle(mesh, a, b, c, mat, ao);
  triangle(mesh, a, c, d, mat, ao);
}

// normal of a planar polygon (Newell), turned to agree with `out`
export function polyNormal(pts, out) {
  let x = 0, y = 0, z = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    x += (a[1] - b[1]) * (a[2] + b[2]);
    y += (a[2] - b[2]) * (a[0] + b[0]);
    z += (a[0] - b[0]) * (a[1] + b[1]);
  }
  const n = normalize([x, y, z]);
  return dot(n, out) < 0 ? scale(n, -1) : n;
}

// A flat polygon, star shaped about its centroid. uv: (p) => [u, v]
export function face(mesh, pts, out, mat, uv, ao = 1) {
  const n = polyNormal(pts, out);
  const vert = (p) => ({ p, n, uv: uv ? uv(p) : NO_UV });
  if (pts.length <= 4) {
    for (let i = 1; i + 1 < pts.length; i++) triangle(mesh, vert(pts[0]), vert(pts[i]), vert(pts[i + 1]), mat, ao);
    return;
  }
  const c = scale(pts.reduce(add, [0, 0, 0]), 1 / pts.length);
  for (let i = 0; i < pts.length; i++) triangle(mesh, vert(c), vert(pts[i]), vert(pts[(i + 1) % pts.length]), mat, ao);
}

// Flat quads between two polylines of equal length, each facing `out(i)` or a fixed vector.
export function strip(mesh, a, b, out, mat, uv, ao = 1) {
  for (let i = 0; i + 1 < a.length; i++) {
    face(mesh, [a[i], a[i + 1], b[i + 1], b[i]], typeof out === 'function' ? out(i) : out, mat, uv, ao);
  }
}

// A box with chamfered edges and corners and soft normals across them.
// centre c, half sizes h, chamfer r, optional axes [ax, ay, az] (unit), uv(p, faceNormal)
export function bevelBox(mesh, c, h, r, mat, uv, ao = 1, axes = [[1, 0, 0], [0, 1, 0], [0, 0, 1]]) {
  r = Math.min(r, h[0] * 0.9, h[1] * 0.9, h[2] * 0.9);
  const world = (l) => add(add(add(c, scale(axes[0], l[0])), scale(axes[1], l[1])), scale(axes[2], l[2]));
  const dir = (l) => normalize(add(add(scale(axes[0], l[0]), scale(axes[1], l[1])), scale(axes[2], l[2])));
  // the corner point of face `axis` near signs s
  const corner = (axis, s) => {
    const p = [s[0] * (h[0] - r), s[1] * (h[1] - r), s[2] * (h[2] - r)];
    p[axis] = s[axis] * h[axis];
    return p;
  };
  const vert = (axis, s) => {
    const n = [0, 0, 0];
    n[axis] = s[axis];
    const p = world(corner(axis, s)), nw = dir(n);
    return { p, n: nw, uv: uv ? uv(p, nw) : NO_UV };
  };
  const sg = [-1, 1];
  for (let axis = 0; axis < 3; axis++) {
    const u = (axis + 1) % 3, v = (axis + 2) % 3;
    for (const s of sg) {
      const at = (su, sv) => { const q = [0, 0, 0]; q[axis] = s; q[u] = su; q[v] = sv; return vert(axis, q); };
      quadV(mesh, at(-1, -1), at(1, -1), at(1, 1), at(-1, 1), mat, ao);
    }
    // the four edges running along `axis`
    for (const su of sg) {
      for (const sv of sg) {
        const q = (end) => { const x = [0, 0, 0]; x[axis] = end; x[u] = su; x[v] = sv; return x; };
        quadV(mesh, vert(u, q(-1)), vert(u, q(1)), vert(v, q(1)), vert(v, q(-1)), mat, ao);
      }
    }
  }
  for (const x of sg) {
    for (const y of sg) {
      for (const z of sg) triangle(mesh, vert(0, [x, y, z]), vert(1, [x, y, z]), vert(2, [x, y, z]), mat, ao);
    }
  }
}

// A round rod through the points.
export function tube(mesh, pts, radius, sides, mat, ao = 1) {
  let prev = null;
  for (let i = 0; i < pts.length; i++) {
    const t = normalize(sub(pts[Math.min(i + 1, pts.length - 1)], pts[Math.max(i - 1, 0)]));
    const a = normalize(cross(t, Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), b = cross(t, a);
    const ring = [];
    const r = typeof radius === 'function' ? radius(i) : radius;
    for (let k = 0; k <= sides; k++) {
      const q = (k / sides) * Math.PI * 2;
      const n = add(scale(a, Math.cos(q)), scale(b, Math.sin(q)));
      ring.push({ p: add(pts[i], scale(n, r)), n });
    }
    if (prev) for (let k = 0; k < sides; k++) quadV(mesh, prev[k], prev[k + 1], ring[k + 1], ring[k], mat, ao);
    prev = ring;
  }
}

// A disc or ring facing `axis` (unit), from radius r0 to r1.
export function disc(mesh, centre, axis, r0, r1, sides, mat, uv, ao = 1) {
  const a = normalize(cross(axis, Math.abs(axis[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), b = cross(axis, a);
  const at = (r, k) => {
    const q = (k / sides) * Math.PI * 2;
    const p = add(centre, add(scale(a, Math.cos(q) * r), scale(b, Math.sin(q) * r)));
    return { p, n: axis, uv: uv ? uv(r / r1, q) : NO_UV };
  };
  for (let k = 0; k < sides; k++) quadV(mesh, at(r0, k), at(r1, k), at(r1, k + 1), at(r0, k + 1), mat, ao);
}

// A surface of revolution about the x axis. profile: [[x, r, outX, outR], ...] with its normals.
// radiusAt(i, k, r) may roughen it; uv is (angle 0..1, profile 0..1).
export function lathe(mesh, profile, sides, mat, radiusAt, ao = 1) {
  const ring = (i, k) => {
    const [x, r, nx, nr] = profile[i];
    const q = (k / sides) * Math.PI * 2, c = Math.cos(q), s = Math.sin(q);
    const rr = radiusAt ? radiusAt(i, k % sides, r) : r;
    return { p: [x, c * rr, s * rr], n: normalize([nx, c * nr, s * nr]), uv: [k / sides, i / (profile.length - 1)] };
  };
  for (let i = 0; i + 1 < profile.length; i++) {
    for (let k = 0; k < sides; k++) quadV(mesh, ring(i, k), ring(i, k + 1), ring(i + 1, k + 1), ring(i + 1, k), mat, ao);
  }
}

// normals of a lathe profile [[x, r], ...]: perpendicular to the neighbours, on the outer side
export function profileNormals(points, outward = 1) {
  return points.map((p, i) => {
    const a = points[Math.max(i - 1, 0)], b = points[Math.min(i + 1, points.length - 1)];
    const dx = b[0] - a[0], dr = b[1] - a[1];
    const l = Math.hypot(dx, dr) || 1;
    return [p[0], p[1], (-dr / l) * outward, (dx / l) * outward];
  });
}
