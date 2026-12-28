// Draws every prop of the ring gd.prop*, instanced by type, and the bridges under the road.
import { PASS_MAIN, PASS_SHADOW, PROP_COUNT } from '../enums.js';
import { createProgram, createTexture, bindTexture, UNITS } from './gl.js';
import { setFrustum, sphereVisible } from './frustum.js';
import { propMeshes } from './propMesh.js';
import { STRIDE } from './meshKit.js';
import { drawSignAtlas } from './signs.js';
import * as bridge from './bridge.js';
import { PROP_FS, PROP_VS } from './glsl/props.js';
import { TERRAIN_SHADOW_FS } from './glsl/terrain.js';

const INSTANCE = 8;
const REACH = 2200, SHADOW_REACH = 340;
const SMALL = 700; // things under 3 m tall are dropped beyond this

function layout(gl, buffer) {
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  for (const [at, size, offset] of [[0, 3, 0], [1, 3, 3], [2, 2, 6], [3, 2, 8]]) {
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, size, gl.FLOAT, false, STRIDE * 4, offset * 4);
  }
  for (const at of [4, 5]) {
    gl.enableVertexAttribArray(at);
    gl.vertexAttribDivisor(at, 1);
  }
}

export function init(gl, gd, balance) {
  const meshes = propMeshes();
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const vertices = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vertices);
  gl.bufferData(gl.ARRAY_BUFFER, meshes.data, gl.STATIC_DRAW);
  layout(gl, vertices);
  gl.bindVertexArray(null);
  const cap = balance.props.cap;
  const data = new Float32Array(cap * 2 * INSTANCE);
  const instances = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, instances);
  gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
  const atlas = createTexture(gl, gl.TEXTURE_2D, gl.SRGB8_ALPHA8, 1024, 1024, 1, { mip: true, aniso: 8 });
  drawSignAtlas(gl, atlas);
  return {
    meshes, vao, instances, data, atlas,
    // two sets of lists: in view, and near enough to cast a shadow
    count: new Int32Array(PROP_COUNT * 2), start: new Int32Array(PROP_COUNT * 2), pick: new Uint8Array(cap),
    planes: new Float32Array(24),
    bridges: bridge.init(gl, layout),
    main: createProgram(gl, 'props', PROP_VS, PROP_FS),
    shadow: createProgram(gl, 'propsShadow', PROP_VS, TERRAIN_SHADOW_FS),
  };
}

export function update(gl, res, gd, balance, fr) {
  const cap = balance.props.cap - 1, { radius, height } = res.meshes, stretch = balance.props.stretch;
  setFrustum(res.planes, fr.viewProjNJ);
  res.count.fill(0);
  // which lists each prop belongs to, then where each list starts, then the instances
  for (let id = gd.propTail; id < gd.propHead; id++) {
    const i = id & cap, type = gd.propType[i], k = gd.propScale[i];
    const dx = gd.propX[i] - gd.camX, dz = gd.propZ[i] - gd.camZ, d = Math.sqrt(dx * dx + dz * dz);
    const reach = height[type] * k < 3 ? SMALL : REACH;
    let pick = 0;
    if (d < reach && sphereVisible(res.planes, gd.propX[i], gd.propY[i] + height[type] * k * 0.5, gd.propZ[i], radius[type] * k)) {
      pick = 1;
      res.count[type]++;
    }
    if (d < SHADOW_REACH) {
      pick |= 2;
      res.count[PROP_COUNT + type]++;
    }
    res.pick[id - gd.propTail] = pick;
  }
  let total = 0;
  for (let l = 0; l < PROP_COUNT * 2; l++) {
    res.start[l] = total;
    total += res.count[l];
    res.count[l] = 0;
  }
  const data = res.data;
  for (let id = gd.propTail; id < gd.propHead; id++) {
    const pick = res.pick[id - gd.propTail];
    if (!pick) continue;
    const i = id & cap, type = gd.propType[i];
    for (let half = 0; half < 2; half++) {
      if (!(pick & (1 << half))) continue;
      const list = half * PROP_COUNT + type, o = (res.start[list] + res.count[list]++) * INSTANCE;
      data[o] = gd.propX[i]; data[o + 1] = gd.propY[i]; data[o + 2] = gd.propZ[i]; data[o + 3] = gd.propYaw[i];
      data[o + 4] = gd.propScale[i]; data[o + 5] = gd.propHScale[i]; data[o + 6] = stretch[type];
      // a seed that survives a rebase of the world
      data[o + 7] = (Math.floor(gd.propS[i] * 7.31) % 97) / 97;
    }
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, res.instances);
  if (total) gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, total * INSTANCE);
  bridge.update(gl, res.bridges, gd, balance);
}

export function draw(gl, res, gd, balance, pass, cascade) {
  const prog = pass === PASS_MAIN ? res.main : res.shadow;
  gl.useProgram(prog.p);
  bindTexture(gl, UNITS.uTex0, gl.TEXTURE_2D, res.atlas);
  gl.disable(gl.CULL_FACE);
  gl.bindVertexArray(res.vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, res.instances);
  const half = pass === PASS_SHADOW ? 1 : 0;
  for (let type = 0; type < PROP_COUNT; type++) {
    const list = half * PROP_COUNT + type;
    if (!res.count[list]) continue;
    const at = res.start[list] * INSTANCE * 4;
    gl.vertexAttribPointer(4, 4, gl.FLOAT, false, INSTANCE * 4, at);
    gl.vertexAttribPointer(5, 4, gl.FLOAT, false, INSTANCE * 4, at + 16);
    gl.drawArraysInstanced(gl.TRIANGLES, res.meshes.first[type], res.meshes.count[type], res.count[list]);
  }
  if (pass === PASS_MAIN || cascade < 3) bridge.draw(gl, res.bridges, gd, balance);
  gl.bindVertexArray(null);
  gl.enable(gl.CULL_FACE);
}
