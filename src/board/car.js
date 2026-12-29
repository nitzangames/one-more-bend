// The car on screen: builds the meshes and the livery once, then each frame draws the body, the four
// wheels (spun, steered and riding on their springs) and the exhaust flame. Reads gd only.
import { MP_HEADLIGHTS, MP_PAINT_R, MP_TAILLIGHTS, PASS_SHADOW } from '../enums.js';
import { bindTexture, createProgram, createTexture, uniform, UNITS } from './gl.js';
import { CAR_FS, CAR_VS } from './glsl/car.js';
import { TERRAIN_SHADOW_FS } from './glsl/terrain.js';
import { AXLE_Z, HALF_TRACK, TYRE_RADIUS, buildBody } from './carMesh.js';
import { STRIDE } from './meshKit.js';
import { buildWhip } from './carParts.js';
import { buildFlame, buildWheel } from './carWheel.js';
import { ATLAS_H, ATLAS_W, drawLivery } from './carLivery.js';

const IDENTITY = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
// position, normal, uv, material, occlusion
const ATTRIBUTES = [[3, 0], [3, 3], [2, 6], [1, 8], [1, 9]];

function upload(gl, data) {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  for (let i = 0; i < ATTRIBUTES.length; i++) {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, ATTRIBUTES[i][0], gl.FLOAT, false, STRIDE * 4, ATTRIBUTES[i][1] * 4);
  }
  gl.bindVertexArray(null);
  return { vao, count: data.length / STRIDE };
}

function livery(gl, scale) {
  const tex = createTexture(gl, gl.TEXTURE_2D, gl.SRGB8_ALPHA8, ATLAS_W * scale, ATLAS_H * scale, 1, { mip: true, aniso: 8 });
  gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, drawLivery(document, scale));
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.bindTexture(gl.TEXTURE_2D, null);
  return tex;
}

export function init(gl, paintScale) {
  return {
    body: upload(gl, buildBody()), wheel: upload(gl, buildWheel()), flame: upload(gl, buildFlame()),
    whip: upload(gl, buildWhip()),
    livery: livery(gl, paintScale),
    main: createProgram(gl, 'car', CAR_VS, CAR_FS),
    shadow: createProgram(gl, 'carShadow', CAR_VS, TERRAIN_SHADOW_FS),
    model: new Float32Array(16), wheelModel: new Float32Array(16), part: new Float32Array(16),
    uModel: null, uPart: null, uModelShadow: null, uPartShadow: null, uLamp: null, uCar: null, uPaint: null, uCamLocal: null,
  };
}

export function link(gl, res) {
  res.uModel = uniform(gl, res.main, 'uModel');
  res.uPart = uniform(gl, res.main, 'uPart');
  res.uModelShadow = uniform(gl, res.shadow, 'uModel');
  res.uPartShadow = uniform(gl, res.shadow, 'uPart');
  res.uLamp = uniform(gl, res.main, 'uLamp');
  res.uCar = uniform(gl, res.main, 'uCar');
  res.uPaint = uniform(gl, res.main, 'uPaint');
  res.uCamLocal = uniform(gl, res.main, 'uCamLocal');
}

function part(gl, location, mesh, matrix) {
  gl.uniformMatrix4fv(location, false, matrix);
  gl.bindVertexArray(mesh.vao);
  gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
}

// wheel i (FL FR RL RR): hub position, then steer about y, spin about the axle, and the left wheels
// turned round so their faces look outwards
function wheelMatrix(m, gd, i) {
  const side = i & 1 ? 1 : -1, front = i < 2;
  const steer = -gd.wheelSteer[i], spin = -gd.wheelSpin[i];
  const ca = Math.cos(steer), sa = Math.sin(steer), cb = Math.cos(spin), sb = Math.sin(spin);
  m[0] = ca * side; m[1] = 0; m[2] = -sa * side; m[3] = 0;
  m[4] = sa * sb; m[5] = cb; m[6] = ca * sb; m[7] = 0;
  m[8] = sa * cb * side; m[9] = -sb * side; m[10] = ca * cb * side; m[11] = 0;
  m[12] = side * HALF_TRACK; m[13] = TYRE_RADIUS + gd.wheelY[i]; m[14] = front ? -AXLE_Z : AXLE_Z; m[15] = 1;
  return m;
}

export function draw(gl, res, gd, balance, pass) {
  const shadow = pass === PASS_SHADOW;
  const uPart = shadow ? res.uPartShadow : res.uPart;
  const uModel = shadow ? res.uModelShadow : res.uModel;
  gl.useProgram(shadow ? res.shadow.p : res.main.p);
  gl.uniformMatrix4fv(uModel, false, res.model);
  if (!shadow) {
    const m = res.model;
    const x = gd.camX - m[12], y = gd.camY - m[13], z = gd.camZ - m[14];
    gl.uniform3f(res.uCamLocal, m[0] * x + m[1] * y + m[2] * z, m[4] * x + m[5] * y + m[6] * z, m[8] * x + m[9] * y + m[10] * z);
    gl.uniform4f(res.uLamp, gd.env[MP_TAILLIGHTS], gd.carBrake, gd.env[MP_HEADLIGHTS], gd.flame);
    const blur = Math.max(0, Math.min(1, (Math.abs(gd.carSpeed) - 14) / 30));
    gl.uniform2f(res.uCar, blur, 1 + 0.35 * gd.carDirt);
    gl.uniform3f(res.uPaint, gd.env[MP_PAINT_R], gd.env[MP_PAINT_R + 1], gd.env[MP_PAINT_R + 2]);
    bindTexture(gl, UNITS.uLivery, gl.TEXTURE_2D, res.livery);
  }
  part(gl, uPart, res.body, IDENTITY);
  if (gd.filmActive && balance.render.looseWhip[gd.filmShot]) part(gl, uPart, res.whip, IDENTITY);
  gl.uniformMatrix4fv(uModel, false, res.wheelModel);
  for (let i = 0; i < 4; i++) part(gl, uPart, res.wheel, wheelMatrix(res.part, gd, i));
  gl.uniformMatrix4fv(uModel, false, res.model);
  if (!shadow && gd.flame > 0.05) {
    // flicker about the tail pipe
    const k = gd.flame * (0.8 + 0.35 * Math.abs(Math.sin(gd.time * 71)));
    const p = res.part;
    p.set(IDENTITY);
    p[0] = k; p[5] = k; p[10] = k;
    p[12] = -0.545 * (1 - k); p[13] = 0.318 * (1 - k); p[14] = 2.0 * (1 - k);
    part(gl, uPart, res.flame, p);
  }
  gl.bindVertexArray(null);
}
