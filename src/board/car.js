// Placeholder car (the real model replaces this file): boxes in car space, -z forward.
import { PASS_SHADOW } from '../enums.js';
import { createProgram, uniform } from './gl.js';
import { CAR_FS, CAR_VS } from './glsl/car.js';
import { TERRAIN_SHADOW_FS } from './glsl/terrain.js';

// centre x, y, z, half size x, y, z, material
const BOXES = [
  [0, 0.66, 0, 0.84, 0.23, 1.95, 0], [0, 0.34, 0, 0.85, 0.1, 1.9, 1], [0, 1.13, 0.42, 0.74, 0.25, 1.12, 0],
  [0, 1.14, 0.42, 0.75, 0.17, 0.98, 2], [0, 1.14, 0.43, 0.6, 0.18, 1.13, 2], [0, 1.43, 1.36, 0.72, 0.03, 0.2, 3],
  [-0.76, 0.31, -1.25, 0.11, 0.31, 0.31, 3], [0.76, 0.31, -1.25, 0.11, 0.31, 0.31, 3],
  [-0.76, 0.31, 1.25, 0.11, 0.31, 0.31, 3], [0.76, 0.31, 1.25, 0.11, 0.31, 0.31, 3],
  [-0.68, 0.73, 1.96, 0.09, 0.19, 0.02, 4], [0.68, 0.73, 1.96, 0.09, 0.19, 0.02, 4],
];

function buildBoxes() {
  const out = [];
  for (const [cx, cy, cz, hx, hy, hz, m] of BOXES) {
    for (let axis = 0; axis < 3; axis++) {
      for (const sign of [-1, 1]) {
        const n = [0, 0, 0];
        n[axis] = sign;
        const u = (axis + 1) % 3, v = (axis + 2) % 3;
        const corner = (a, b) => {
          const p = [0, 0, 0];
          p[axis] = sign; p[u] = a; p[v] = b;
          out.push(cx + p[0] * hx, cy + p[1] * hy, cz + p[2] * hz, n[0], n[1], n[2], m);
        };
        const s = sign;
        corner(-1, -1); corner(s, -s); corner(1, 1);
        corner(-1, -1); corner(1, 1); corner(-s, s);
      }
    }
  }
  return new Float32Array(out);
}

export function initCar(gl) {
  const data = buildBoxes();
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 28, 12);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 28, 24);
  gl.bindVertexArray(null);
  return {
    vao, count: data.length / 7, model: new Float32Array(16),
    main: createProgram(gl, 'car', CAR_VS, CAR_FS),
    shadow: createProgram(gl, 'carShadow', CAR_VS, TERRAIN_SHADOW_FS),
    uModel: null, uModelShadow: null,
  };
}

export function linkCar(gl, res) {
  res.uModel = uniform(gl, res.main, 'uModel');
  res.uModelShadow = uniform(gl, res.shadow, 'uModel');
}

export function drawCar(gl, res, gd, balance, pass) {
  const shadow = pass === PASS_SHADOW;
  gl.useProgram(shadow ? res.shadow.p : res.main.p);
  gl.uniformMatrix4fv(shadow ? res.uModelShadow : res.uModel, false, res.model);
  gl.bindVertexArray(res.vao);
  gl.drawArrays(gl.TRIANGLES, 0, res.count);
  gl.bindVertexArray(null);
}
