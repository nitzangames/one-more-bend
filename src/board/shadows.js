// Three cascaded shadow maps, each fitted to a slice of the view and snapped to its texels.
import { viewFov } from '../logic/camera.js';
import { F } from './frame.js';
import { mat4, multiply, ortho, view } from './mat.js';
import { bindTexture, UNITS } from './gl.js';

const CASCADES = 3;
const BACK = 700, DEPTH = 1100; // m towards the sun from the slice centre, and total depth range

export function initShadows(gl, balance) {
  const size = balance.render.shadowSize;
  const tex = gl.createTexture();
  gl.activeTexture(gl.TEXTURE15);
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
  gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.DEPTH_COMPONENT32F, size, size, CASCADES);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
  const fbos = [];
  for (let c = 0; c < CASCADES; c++) {
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, tex, 0, c);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    fbos.push(fbo);
  }
  return {
    tex, fbos, size, count: CASCADES,
    render: [mat4(), mat4(), mat4()], // world -> shadow clip space
    lightBasis: new Float64Array(9), lightView: mat4(), proj: mat4(), bias: mat4(), sample: mat4(),
  };
}

// Fits the cascades to the camera and writes the sampling matrices into the Frame block.
export function updateShadows(res, fr, gd, balance, aspect, zeroToOne) {
  const d = fr.data, splits = balance.render.shadowSplits, near = balance.render.near;
  const sx = d[F.uSunDir], sy = d[F.uSunDir + 1], sz = d[F.uSunDir + 2];
  const b = res.lightBasis; // right, up, forward (= away from the sun)
  let rx = sz, rz = -sx;
  const rl = Math.hypot(rx, rz) || 1;
  rx /= rl; rz /= rl;
  b[0] = rx; b[1] = 0; b[2] = rz;
  b[6] = -sx; b[7] = -sy; b[8] = -sz;
  b[3] = rz * sy; b[4] = rx * sz - rz * sx; b[5] = -rx * sy; // right x forward

  const ty = Math.tan(viewFov(gd.camFov, aspect, balance.render.portraitFov) / 2), tx = ty * aspect, k = tx * tx + ty * ty;
  const fx = d[F.uCamFwd], fy = d[F.uCamFwd + 1], fz = d[F.uCamFwd + 2];
  for (let c = 0; c < CASCADES; c++) {
    const n = c === 0 ? near : splits[c - 1], f = splits[c];
    // bounding sphere of the slice: its size does not change as the camera turns
    const at = Math.min(f, 0.5 * (f + n) * (1 + k));
    const radius = Math.sqrt((f - at) * (f - at) + f * f * k);
    let cx = gd.camX + fx * at, cy = gd.camY + fy * at, cz = gd.camZ + fz * at;
    const texel = (2 * radius) / res.size;
    // snap in light space so shadow edges do not crawl
    let u = cx * b[0] + cy * b[1] + cz * b[2], v = cx * b[3] + cy * b[4] + cz * b[5];
    const du = Math.floor(u / texel) * texel - u, dv = Math.floor(v / texel) * texel - v;
    cx += b[0] * du + b[3] * dv;
    cy += b[1] * du + b[4] * dv;
    cz += b[2] * du + b[5] * dv;
    view(res.lightView, b, cx + sx * BACK, cy + sy * BACK, cz + sz * BACK);
    ortho(res.proj, radius, 0, DEPTH, zeroToOne);
    multiply(res.render[c], res.proj, res.lightView);
    res.bias.fill(0);
    res.bias[0] = 0.5; res.bias[5] = 0.5; res.bias[10] = zeroToOne ? 1 : 0.5;
    res.bias[12] = 0.5; res.bias[13] = 0.5; res.bias[14] = zeroToOne ? 0 : 0.5; res.bias[15] = 1;
    multiply(res.sample, res.bias, res.render[c]);
    d.set(res.sample, F.uShadowMat + c * 16);
    d[F.uShadowTexel + c] = texel;
  }
  d[F.uShadowSplits] = splits[0];
  d[F.uShadowSplits + 1] = splits[1];
  d[F.uShadowSplits + 2] = splits[2];
  d[F.uShadowSplits + 3] = 1 / res.size;
}

export function beginShadows(gl, res) {
  bindTexture(gl, UNITS.uShadowMap, gl.TEXTURE_2D_ARRAY, null);
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LESS);
  gl.depthMask(true);
  gl.clearDepth(1);
  gl.disable(gl.CULL_FACE);
  gl.enable(gl.POLYGON_OFFSET_FILL);
  gl.polygonOffset(1.5, 3);
  gl.viewport(0, 0, res.size, res.size);
}

export function beginCascade(gl, res, c) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, res.fbos[c]);
  gl.clear(gl.DEPTH_BUFFER_BIT);
}

export function endShadows(gl, res) {
  gl.disable(gl.POLYGON_OFFSET_FILL);
  bindTexture(gl, UNITS.uShadowMap, gl.TEXTURE_2D_ARRAY, res.tex);
}
