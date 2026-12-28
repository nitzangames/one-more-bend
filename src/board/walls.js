// Draws the dry-stone walls the logic has built: gd.stoneData (one instance per stone) and gd.wallLine
// (the foot of each wall every metre). Slots are road chunks, then pieces of field wall.
import { PASS_MAIN, PASS_SHADOW, WALL_NONE } from '../enums.js';
import { createProgram, uniform } from './gl.js';
import { setFrustum, sphereVisible } from './frustum.js';
import { STONE_STRIDE, stoneMesh } from './stoneMesh.js';
import { RIBBON_FAR, RIBBON_FS, RIBBON_NEAR, RIBBON_VS, STONE_FS, STONE_VS } from './glsl/walls.js';
import { TERRAIN_SHADOW_FS } from './glsl/terrain.js';

const NEAR_LOD = 34;      // rounded stones up to here
const SHADOW_STONES = 90; // beyond, the ribbon alone casts the wall's shadow
const REACH = 1900;
const RIB_STRIDE = 8, CORNERS = 4;

export function init(gl, gd, balance) {
  const points = balance.walls.chunkLen + 1;
  const slots = gd.stoneCount.length;
  const stones = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, stones);
  gl.bufferData(gl.ARRAY_BUFFER, gd.stoneData.byteLength, gl.DYNAMIC_DRAW);
  const meshes = [stoneMesh([-2, -1, 0, 1, 2], true), stoneMesh([-1, 1], false)].map((mesh) => {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, mesh.data, gl.STATIC_DRAW);
    for (let at = 0; at < 2; at++) {
      gl.enableVertexAttribArray(at);
      gl.vertexAttribPointer(at, 3, gl.FLOAT, false, STONE_STRIDE * 4, at * 12);
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.index, gl.STATIC_DRAW);
    for (const at of [2, 3]) {
      gl.enableVertexAttribArray(at);
      gl.vertexAttribDivisor(at, 1);
    }
    return { vao, count: mesh.index.length };
  });
  // the ribbon: per slot, two sides of a strip of left foot, left top, right top, right foot
  const perSlot = 2 * points * CORNERS, index = [];
  for (let side = 0; side < 2; side++) {
    for (let m = 0; m + 1 < points; m++) {
      const a = (side * points + m) * CORNERS, b = a + CORNERS;
      for (let c = 0; c < 3; c++) index.push(a + c, b + c, b + c + 1, a + c, b + c + 1, a + c + 1);
    }
  }
  const ribbonVao = gl.createVertexArray();
  gl.bindVertexArray(ribbonVao);
  const ribbon = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, ribbon);
  gl.bufferData(gl.ARRAY_BUFFER, slots * perSlot * RIB_STRIDE * 4, gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.enableVertexAttribArray(1);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(index), gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  return {
    stones, meshes, ribbon, ribbonVao, ribbonCount: index.length, perSlot,
    scratch: new Float32Array(perSlot * RIB_STRIDE),
    box: new Float32Array(slots * 4), // centre and radius; radius 0 = no wall
    near: new Float32Array(slots), far: new Float32Array(slots),
    seen: new Uint8Array(slots),
    planes: new Float32Array(24),
    main: createProgram(gl, 'stones', STONE_VS, STONE_FS),
    shadow: createProgram(gl, 'stonesShadow', STONE_VS, TERRAIN_SHADOW_FS),
    strip: createProgram(gl, 'wallRibbon', RIBBON_VS, RIBBON_FS),
    stripShadow: createProgram(gl, 'wallRibbonShadow', RIBBON_VS, TERRAIN_SHADOW_FS),
    uLod: null, uShadowLod: null,
  };
}

export function link(gl, res) {
  res.uLod = uniform(gl, res.main, 'uLod');
  res.uShadowLod = uniform(gl, res.shadow, 'uLod');
  for (const prog of [res.strip, res.stripShadow]) {
    gl.useProgram(prog.p);
    gl.uniform1f(uniform(gl, prog, 'uStyleScale'), 0.02);
  }
}

// ribbon vertices and the bounding sphere of one slot
function rebuild(gl, res, gd, balance, slot) {
  const points = balance.walls.chunkLen + 1, line = gd.wallLine, out = res.scratch;
  let x0 = 1e9, z0 = 1e9, y0 = 1e9, x1 = -1e9, z1 = -1e9, y1 = -1e9;
  for (let side = 0; side < 2; side++) {
    const base = (slot * 2 + side) * points * 5;
    for (let m = 0; m < points; m++) {
      const o = base + m * 5, a = base + Math.max(m - 1, 0) * 5, b = base + Math.min(m + 1, points - 1) * 5;
      let dx = line[b] - line[a], dz = line[b + 2] - line[a + 2];
      const l = Math.sqrt(dx * dx + dz * dz) || 1;
      dx /= l; dz /= l;
      const style = line[o + 4];
      if (style !== WALL_NONE) {
        x0 = Math.min(x0, line[o]); x1 = Math.max(x1, line[o]);
        y0 = Math.min(y0, line[o + 1]); y1 = Math.max(y1, line[o + 1] + line[o + 3]);
        z0 = Math.min(z0, line[o + 2]); z1 = Math.max(z1, line[o + 2]);
      }
      for (let c = 0; c < CORNERS; c++) {
        const v = ((side * points + m) * CORNERS + c) * RIB_STRIDE;
        out[v] = line[o]; out[v + 1] = line[o + 1]; out[v + 2] = line[o + 2]; out[v + 3] = line[o + 3];
        out[v + 4] = -dz; out[v + 5] = dx; out[v + 6] = m;
        out[v + 7] = c + (style === WALL_NONE ? 4 : 0) + style * 8;
      }
    }
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, res.ribbon);
  gl.bufferSubData(gl.ARRAY_BUFFER, slot * res.perSlot * RIB_STRIDE * 4, out);
  const count = gd.stoneCount[slot], max = balance.walls.maxStones;
  if (count > 0) {
    gl.bindBuffer(gl.ARRAY_BUFFER, res.stones);
    gl.bufferSubData(gl.ARRAY_BUFFER, slot * max * 32, gd.stoneData, slot * max * 8, count * 8);
  }
  const box = res.box, o = slot * 4;
  if (x1 < x0) {
    box[o + 3] = 0;
    return;
  }
  box[o] = (x0 + x1) / 2; box[o + 1] = (y0 + y1) / 2; box[o + 2] = (z0 + z1) / 2;
  box[o + 3] = Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2 + 1;
}

export function update(gl, res, gd, balance, fr) {
  setFrustum(res.planes, fr.viewProjNJ);
  const box = res.box;
  for (let slot = 0; slot < gd.stoneCount.length; slot++) {
    if (gd.chunkDirty[slot]) {
      rebuild(gl, res, gd, balance, slot);
      gd.chunkDirty[slot] = 0;
    }
    res.seen[slot] = 0;
    const o = slot * 4, r = box[o + 3];
    if (gd.stoneCount[slot] === 0 || r === 0) continue;
    const dx = box[o] - gd.camX, dz = box[o + 2] - gd.camZ, d = Math.sqrt(dx * dx + dz * dz);
    if (d > REACH) continue;
    res.near[slot] = d - r;
    res.far[slot] = d + r;
    res.seen[slot] = 1 + (sphereVisible(res.planes, box[o], box[o + 1], box[o + 2], r) ? 1 : 0);
  }
}

function drawStones(gl, res, gd, balance, mesh, uLod, from, to, rounded, needVisible) {
  const max = balance.walls.maxStones;
  gl.bindVertexArray(mesh.vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, res.stones);
  gl.uniform4f(uLod, from, to, rounded, 0);
  for (let slot = 0; slot < gd.stoneCount.length; slot++) {
    if (res.seen[slot] < needVisible) continue;
    // stones choose their own distance within 7 m of the threshold
    if (res.near[slot] >= to + 7 || res.far[slot] < from - 7) continue;
    const at = slot * max * 32;
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 32, at);
    gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 32, at + 16);
    gl.drawElementsInstanced(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0, gd.stoneCount[slot]);
  }
}

function drawRibbons(gl, res, gd, needVisible, maxNear) {
  gl.bindVertexArray(res.ribbonVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, res.ribbon);
  for (let slot = 0; slot < gd.stoneCount.length; slot++) {
    if (res.seen[slot] < needVisible || res.near[slot] > maxNear) continue;
    const at = slot * res.perSlot * RIB_STRIDE * 4;
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, RIB_STRIDE * 4, at);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, RIB_STRIDE * 4, at + 16);
    gl.drawElements(gl.TRIANGLES, res.ribbonCount, gl.UNSIGNED_SHORT, 0);
  }
}

export function draw(gl, res, gd, balance, pass, cascade) {
  if (pass === PASS_MAIN) {
    gl.useProgram(res.main.p);
    drawStones(gl, res, gd, balance, res.meshes[0], res.uLod, 0, NEAR_LOD, 1, 2);
    drawStones(gl, res, gd, balance, res.meshes[1], res.uLod, NEAR_LOD, (RIBBON_NEAR + RIBBON_FAR) / 2, 0, 2);
    gl.useProgram(res.strip.p);
    gl.disable(gl.CULL_FACE);
    drawRibbons(gl, res, gd, 2, REACH);
    gl.enable(gl.CULL_FACE);
  } else if (pass === PASS_SHADOW) {
    if (cascade < 2) {
      gl.useProgram(res.shadow.p);
      drawStones(gl, res, gd, balance, res.meshes[1], res.uShadowLod, 0, SHADOW_STONES, 0, 1);
    }
    gl.useProgram(res.stripShadow.p);
    gl.disable(gl.CULL_FACE);
    drawRibbons(gl, res, gd, 1, cascade < 2 ? SHADOW_STONES : 340);
    gl.enable(gl.CULL_FACE);
  }
  gl.bindVertexArray(null);
}
