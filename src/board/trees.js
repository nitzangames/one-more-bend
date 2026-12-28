// Draws the trees of the block arrays. Each frame the visible blocks are walked and every tree goes,
// by distance, into a preallocated instance list: full mesh, lighter mesh or impostor, plus the lists
// the shadow cascades draw. Nothing here allocates after init.
import { PASS_MAIN, PASS_REFLECT, PASS_SHADOW, TREE_GORSE, TREE_JUNIPER } from '../enums.js';
import * as understorey from './understorey.js';
import { createProgram, uniform, UNITS } from './gl.js';
import { setFrustum, sphereVisible } from './frustum.js';
import * as impostors from './impostors.js';
import { buildTree, FIRST_KIND, KIND_COUNT, LOD_MID, LOD_NEAR, VARIANTS, VERT } from './treeMesh.js';
import { IMPOSTOR_FS, IMPOSTOR_SHADOW_FS, IMPOSTOR_VS, TREE_FS, TREE_SHADOW_FS, TREE_VS } from './glsl/trees.js';

const BLOCK = 96, NO_BLOCK = -2147483648;
const STRIDE = 8; // x, y, z, scale, yaw, tint, fade, kind
// lists: for each mesh kind near and mid, main and shadow; then the two impostor lists
const NEAR = 0, MID = 1, SHADOW0 = 2, SHADOW1 = 3, GROUPS = 4;
const CAPS = [192, 1024, 80, 384];
const IMP = GROUPS * KIND_COUNT, IMP_SHADOW = IMP + 1, LISTS = IMP + 2;
const IMP_CAP = 65536, IMP_SHADOW_CAP = 16384;

// mean leaf colour per species, behind the impostor views
const MEAN = [[0.07, 0.12, 0.022], [0.13, 0.2, 0.04], [0.026, 0.058, 0.022], [0.04, 0.078, 0.03], [0.06, 0.085, 0.02], [0.058, 0.098, 0.02]];

function buildMeshes(gl, balance) {
  const parts = [];
  let vertexCount = 0, indexCount = 0;
  const size = new Float32Array(KIND_COUNT * 2), colour = new Float32Array(KIND_COUNT * 3);
  for (let s = 0; s < VARIANTS.length; s++) {
    for (let v = 0; v < VARIANTS[s]; v++) {
      const kind = FIRST_KIND[s] + v;
      colour.set(MEAN[s], kind * 3);
      for (const lod of [LOD_NEAR, LOD_MID]) {
        const m = buildTree(s, v, lod, balance.trees.height[s], balance.trees.radius[s]);
        parts.push({ kind, lod, m, base: vertexCount, first: indexCount });
        vertexCount += m.vertices.length / VERT;
        indexCount += m.indices.length;
        if (lod === LOD_NEAR) {
          let top = 0, wide = 0;
          for (let i = 0; i < m.vertices.length; i += VERT) {
            top = Math.max(top, m.vertices[i + 1]);
            wide = Math.max(wide, Math.hypot(m.vertices[i], m.vertices[i + 2]));
          }
          // the views keep a clear margin, or their small mips bleed into one another
          size[kind * 2] = top * 1.12;
          size[kind * 2 + 1] = wide * 1.14;
        }
      }
    }
  }
  const vertices = new Float32Array(vertexCount * VERT), indices = new Uint32Array(indexCount);
  const ranges = [[], []];
  for (const p of parts) {
    vertices.set(p.m.vertices, p.base * VERT);
    for (let i = 0; i < p.m.indices.length; i++) indices[p.first + i] = p.m.indices[i] + p.base;
    ranges[p.lod][p.kind] = { first: p.first, count: p.m.indices.length };
  }
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
  [[0, 3, 0], [1, 3, 12], [2, 2, 24], [3, 4, 32]].forEach(([at, n, off]) => {
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, n, gl.FLOAT, false, VERT * 4, off);
  });
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
  for (const at of [4, 5]) {
    gl.enableVertexAttribArray(at);
    gl.vertexAttribDivisor(at, 1);
  }
  gl.bindVertexArray(null);
  return { vao, ranges, size, colour };
}

export function init(gl, gd, balance) {
  const offset = new Int32Array(LISTS), cap = new Int32Array(LISTS);
  let total = 0;
  for (let l = 0; l < LISTS; l++) {
    cap[l] = l === IMP ? IMP_CAP : l === IMP_SHADOW ? IMP_SHADOW_CAP : CAPS[Math.floor(l / KIND_COUNT)];
    offset[l] = total;
    total += cap[l];
  }
  const data = new Float32Array(total * STRIDE);
  const instances = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, instances);
  gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
  const impostorVao = gl.createVertexArray();
  gl.bindVertexArray(impostorVao);
  for (const at of [4, 5]) {
    gl.enableVertexAttribArray(at);
    gl.vertexAttribDivisor(at, 1);
  }
  // the mesh array needs a buffer behind its instance attributes even for the plain draws of the bake
  const meshes = buildMeshes(gl, balance);
  gl.bindVertexArray(meshes.vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, instances);
  for (const at of [4, 5]) gl.vertexAttribPointer(at, 4, gl.FLOAT, false, STRIDE * 4, 0);
  gl.bindVertexArray(null);
  return {
    meshes, impostorVao,
    data, instances, offset, cap, count: new Int32Array(LISTS), start: new Int32Array(LISTS), planes: new Float64Array(16),
    under: understorey.create(balance),
    impostors: impostors.init(gl),
    main: createProgram(gl, 'tree', TREE_VS, TREE_FS),
    shadow: createProgram(gl, 'treeShadow', TREE_VS, TREE_SHADOW_FS),
    far: createProgram(gl, 'impostor', IMPOSTOR_VS, IMPOSTOR_FS),
    farShadow: createProgram(gl, 'impostorShadow', IMPOSTOR_VS, IMPOSTOR_SHADOW_FS),
  };
}

// once, after the programs are linked and the foliage atlas drawn
export function prepare(gl, res, atlas, cell) {
  impostors.render(gl, res.impostors, { vao: res.meshes.vao, ranges: res.meshes.ranges[LOD_NEAR], size: res.meshes.size, colour: res.meshes.colour }, atlas, cell);
  for (const prog of [res.far, res.farShadow]) {
    gl.useProgram(prog.p);
    gl.uniform2fv(uniform(gl, prog, 'uKind'), res.meshes.size);
  }
}

function push(res, list, x, y, z, scale, yaw, tint, fade, kind) {
  const n = res.count[list];
  if (n >= res.cap[list]) return;
  const o = (res.offset[list] + n) * STRIDE, d = res.data;
  d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = scale;
  d[o + 4] = yaw; d[o + 5] = tint; d[o + 6] = fade; d[o + 7] = kind;
  res.count[list] = n + 1;
}

// one visible tree into the level its distance asks for, or two of them while they cross-fade
function place(res, lod, reach, d, x, y, z, scale, yaw, tint, kind, species) {
  const near = lod.near * reach, mid = lod.mid * reach, far = lod.far * reach;
  const nf = lod.nearFade * reach, mf = lod.midFade * reach;
  const far8 = kind + species / 8;
  if (d < near - nf) push(res, NEAR * KIND_COUNT + kind, x, y, z, scale, yaw, tint, 1, species);
  else if (d < near + nf) {
    const t = (d - near + nf) / (2 * nf);
    push(res, NEAR * KIND_COUNT + kind, x, y, z, scale, yaw, tint, 1 - t, species);
    push(res, MID * KIND_COUNT + kind, x, y, z, scale, yaw, tint, -t, species);
  } else if (d < mid - mf) push(res, MID * KIND_COUNT + kind, x, y, z, scale, yaw, tint, 1, species);
  else if (d < mid + mf) {
    const t = (d - mid + mf) / (2 * mf);
    push(res, MID * KIND_COUNT + kind, x, y, z, scale, yaw, tint, 1 - t, species);
    push(res, IMP, x, y, z, scale, yaw, tint, -t, far8);
  } else if (d < far) {
    const out = (far - d) / (lod.farFade * reach);
    push(res, IMP, x, y, z, scale, yaw, tint, out < 1 ? out : 1, far8);
  }
}

// one tree into the main lists and the shadow lists
function addTree(res, lod, visible, cx, cy, cz, x, y, z, scale, yaw, tint, type, height, radius) {
  const h = height[type] * scale, r = radius[type] * scale;
  const dx = x - cx, dy = y + h * 0.5 - cy, dz = z - cz;
  const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
  const kind = FIRST_KIND[type] + (Math.floor(tint * 997) % VARIANTS[type]);
  const reach = type === TREE_JUNIPER || type === TREE_GORSE ? lod.bushReach : 1;
  if (visible && sphereVisible(res.planes, x, y + h * 0.5, z, h * 0.6 + r)) {
    place(res, lod, reach, d, x, y, z, scale, yaw, tint, kind, type);
  }
  if (d < lod.shadowNear) push(res, SHADOW0 * KIND_COUNT + kind, x, y, z, scale, yaw, tint, 1, type);
  if (d < lod.shadowMid) push(res, SHADOW1 * KIND_COUNT + kind, x, y, z, scale, yaw, tint, 1, type);
  if (d < lod.shadowFar) push(res, IMP_SHADOW, x, y, z, scale, yaw, tint, 1, kind + type / 8);
}

function cullBlock(res, gd, balance, slot, visible) {
  const lod = balance.treeLod, per = balance.trees.perBlock;
  const height = balance.trees.height, radius = balance.trees.radius;
  const cx = gd.camX, cy = gd.camY, cz = gd.camZ;
  const under = res.under;
  understorey.refresh(under, gd, balance, slot);
  const end = slot * per + gd.treeBlockCount[slot];
  for (let t = slot * per; t < end; t++) {
    addTree(res, lod, visible, cx, cy, cz, gd.treeX[t], gd.treeY[t], gd.treeZ[t], gd.treeScale[t], gd.treeRot[t], gd.treeTint[t],
      gd.treeType[t], height, radius);
    for (let k = t * understorey.PER_TREE; k < (t + 1) * understorey.PER_TREE; k++) {
      if (under.scale[k] === 0) continue;
      addTree(res, lod, visible, cx, cy, cz, under.x[k], under.y[k], under.z[k], under.scale[k], gd.treeRot[t] + k, under.tint[k],
        under.type[k], height, radius);
    }
  }
}

export function update(gl, res, gd, balance, fr) {
  const lod = balance.treeLod;
  res.count.fill(0);
  setFrustum(res.planes, fr.viewProjNJ);
  for (let slot = 0; slot < 1024; slot++) {
    if (gd.treeBlockCount[slot] === 0 || gd.blockX[slot] === NO_BLOCK) continue;
    const x0 = gd.blockX[slot] * BLOCK, z0 = gd.blockZ[slot] * BLOCK;
    const nx = Math.max(x0 - gd.camX, 0, gd.camX - x0 - BLOCK), nz = Math.max(z0 - gd.camZ, 0, gd.camZ - z0 - BLOCK);
    const d2 = nx * nx + nz * nz;
    if (d2 > lod.far * lod.far) continue;
    const half = (gd.blockMaxY[slot] - gd.blockMinY[slot]) / 2 + 10;
    const visible = sphereVisible(res.planes, x0 + BLOCK / 2, gd.blockMinY[slot] + half, z0 + BLOCK / 2, Math.sqrt(BLOCK * BLOCK / 2 + half * half) + 8);
    if (visible || d2 < lod.shadowFar * lod.shadowFar) cullBlock(res, gd, balance, slot, visible);
  }
  // pack the used parts end to end into fresh storage: writing into a buffer the GPU still reads
  // makes the driver copy all of it, once per write
  let total = 0;
  for (let l = 0; l < LISTS; l++) {
    res.start[l] = total;
    total += res.count[l];
  }
  if (!total) return;
  gl.bindBuffer(gl.ARRAY_BUFFER, res.instances);
  gl.bufferData(gl.ARRAY_BUFFER, total * STRIDE * 4, gl.STREAM_DRAW);
  for (let l = 0; l < LISTS; l++) {
    if (res.count[l]) gl.bufferSubData(gl.ARRAY_BUFFER, res.start[l] * STRIDE * 4, res.data, res.offset[l] * STRIDE, res.count[l] * STRIDE);
  }
}

function point(gl, res, list) {
  const at = res.start[list] * STRIDE * 4;
  gl.vertexAttribPointer(4, 4, gl.FLOAT, false, STRIDE * 4, at);
  gl.vertexAttribPointer(5, 4, gl.FLOAT, false, STRIDE * 4, at + 16);
}

function drawMeshes(gl, res, group, lodIndex) {
  const ranges = res.meshes.ranges[lodIndex];
  for (let k = 0; k < KIND_COUNT; k++) {
    const list = group * KIND_COUNT + k;
    if (!res.count[list]) continue;
    point(gl, res, list);
    gl.drawElementsInstanced(gl.TRIANGLES, ranges[k].count, gl.UNSIGNED_INT, ranges[k].first * 4, res.count[list]);
  }
}

function drawImpostors(gl, res, list, prog) {
  if (!res.count[list]) return;
  gl.useProgram(prog.p);
  gl.bindVertexArray(res.impostorVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, res.instances);
  point(gl, res, list);
  gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, res.count[list]);
}

export function draw(gl, res, gd, balance, pass, cascade, atlas) {
  gl.disable(gl.CULL_FACE);
  gl.activeTexture(gl.TEXTURE0 + UNITS.uFoliageAlbedo);
  gl.bindTexture(gl.TEXTURE_2D, atlas.albedo);
  gl.activeTexture(gl.TEXTURE0 + UNITS.uFoliageNormal);
  gl.bindTexture(gl.TEXTURE_2D, atlas.normal);
  // the fog composite borrows these two units, so they are bound again every time
  gl.activeTexture(gl.TEXTURE0 + UNITS.uImpostorAlbedo);
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, res.impostors.albedo);
  gl.activeTexture(gl.TEXTURE0 + UNITS.uImpostorNormal);
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, res.impostors.normal);
  if (pass === PASS_MAIN) {
    gl.useProgram(res.main.p);
    gl.bindVertexArray(res.meshes.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, res.instances);
    drawMeshes(gl, res, NEAR, LOD_NEAR);
    drawMeshes(gl, res, MID, LOD_MID);
    drawImpostors(gl, res, IMP, res.far);
  } else if (pass === PASS_REFLECT) {
    // the near trees are mirrored with the lighter mesh
    gl.useProgram(res.main.p);
    gl.bindVertexArray(res.meshes.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, res.instances);
    drawMeshes(gl, res, NEAR, LOD_MID);
    drawMeshes(gl, res, MID, LOD_MID);
    drawImpostors(gl, res, IMP, res.far);
  } else if (pass === PASS_SHADOW) {
    if (cascade < 2) {
      gl.useProgram(res.shadow.p);
      gl.bindVertexArray(res.meshes.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, res.instances);
      drawMeshes(gl, res, cascade === 0 ? SHADOW0 : SHADOW1, cascade === 0 ? LOD_NEAR : LOD_MID);
    } else drawImpostors(gl, res, IMP_SHADOW, res.farShadow);
  }
  gl.bindVertexArray(null);
  if (pass !== PASS_SHADOW) gl.enable(gl.CULL_FACE);
}
