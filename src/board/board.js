// The renderer: owns the targets and calls every scene module in a fixed order.
// Reads gd; the only fields it touches are the upload flags the logic sets for it.
import { PASS_MAIN, PASS_SHADOW } from '../enums.js';
import { createContext, createFramebuffer, createTarget, finishPrograms, bindTexture, UNITS } from './gl.js';
import { createFrame, uploadFrame, uploadPass, writeFrame } from './frame.js';
import { generateTextures, initTextures, bindMaterialTextures, viewTexture } from './textures.js';
import { drawSky, drawSkyEnv, initSky, linkSky } from './sky.js';
import { bindTerrainTextures, drawTerrain, initTerrain, linkTerrain, updateTerrain } from './terrain.js';
import { drawRoad, initRoad, linkRoad, updateRoad } from './road.js';
import { drawCar, initCar, linkCar } from './car.js';
import { beginCascade, beginShadows, endShadows, initShadows, updateShadows } from './shadows.js';
import { drawFog, initFog, linkFog, resizeFog } from './fog.js';
import { drawBloom, drawFinal, drawMotionBlur, drawTaa, initPost, linkPost, resizePost } from './post.js';
import { beginPass, collect, createPerf, endPass, PASSES } from './perf.js';

const P = Object.fromEntries(PASSES.map((n, i) => [n, i]));

// opts: perf (bool), hide (set of module names)
export async function initBoard(canvas, gd, balance, opts) {
  const gl = createContext(canvas);
  const hide = opts.hide;
  const res = {
    gl, canvas, rw: 0, rh: 0, color: null, depth: null, sceneFbo: null,
    show: { terrain: !hide.has('terrain'), road: !hide.has('road'), car: !hide.has('car'), sky: !hide.has('sky'), shadow: !hide.has('shadow'), taa: !hide.has('taa'), blur: !hide.has('blur') },
    frame: createFrame(gl),
    textures: initTextures(gl), sky: initSky(gl), terrain: initTerrain(gl, gd, balance), road: initRoad(gl, gd, balance),
    car: initCar(gl), shadows: initShadows(gl, balance), fog: initFog(gl), post: initPost(gl),
    perf: createPerf(gl, opts.perf),
  };
  await finishPrograms(gl);
  linkSky(gl, res.sky);
  linkTerrain(gl, res.terrain);
  linkRoad(gl, res.road, balance);
  linkCar(gl, res.car);
  linkFog(gl, res.fog, balance);
  linkPost(gl, res.post);
  generateTextures(gl, res.textures);
  return res;
}

export function resizeBoard(res, cssW, cssH, dpr, renderScale) {
  const gl = res.gl;
  const cw = Math.max(2, Math.round(cssW * dpr)), ch = Math.max(2, Math.round(cssH * dpr));
  if (res.canvas.width !== cw || res.canvas.height !== ch) {
    res.canvas.width = cw;
    res.canvas.height = ch;
  }
  const w = Math.max(2, Math.round(cssW * renderScale) & ~1), h = Math.max(2, Math.round(cssH * renderScale) & ~1);
  if (w === res.rw && h === res.rh) return;
  res.rw = w; res.rh = h;
  if (res.color) {
    gl.deleteTexture(res.color);
    gl.deleteTexture(res.depth);
    gl.deleteFramebuffer(res.sceneFbo);
  }
  res.color = createTarget(gl, gl.RGBA16F, w, h);
  res.depth = createTarget(gl, gl.DEPTH_COMPONENT32F, w, h, { filter: gl.NEAREST });
  res.sceneFbo = createFramebuffer(gl, [res.color], res.depth);
  resizeFog(gl, res.fog, w, h);
  resizePost(gl, res.post, w, h);
  res.frame.reset = true;
}

function scenePass(res, gd, balance) {
  const gl = res.gl, show = res.show;
  gl.bindFramebuffer(gl.FRAMEBUFFER, res.sceneFbo);
  gl.viewport(0, 0, res.rw, res.rh);
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.GREATER);
  gl.depthMask(true);
  gl.clearDepth(0);
  gl.clearColor(0, 0, 0, 1);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.enable(gl.CULL_FACE);
  uploadPass(gl, res.frame, res.frame.viewProj, PASS_MAIN, 0);
  if (show.car) drawCar(gl, res.car, gd, balance, PASS_MAIN);
  if (show.road) drawRoad(gl, res.road, gd, balance, PASS_MAIN);
  if (show.terrain) drawTerrain(gl, res.terrain, gd, balance, PASS_MAIN);
}

function shadowPass(res, gd, balance) {
  const gl = res.gl;
  beginShadows(gl, res.shadows);
  for (let c = 0; c < res.shadows.count; c++) {
    beginCascade(gl, res.shadows, c);
    if (!res.show.shadow) continue;
    uploadPass(gl, res.frame, res.shadows.render[c], PASS_SHADOW, c);
    if (res.show.terrain) drawTerrain(gl, res.terrain, gd, balance, PASS_SHADOW, c);
    if (res.show.car) drawCar(gl, res.car, gd, balance, PASS_SHADOW);
  }
  endShadows(gl, res.shadows);
}

// dt is the time since the last rendered frame (0 on the first).
export function renderBoard(res, gd, balance, dt) {
  const gl = res.gl, fr = res.frame, perf = res.perf;

  beginPass(gl, perf, P.upload);
  updateTerrain(gl, res.terrain, gd, balance);
  updateRoad(gl, res.road, gd, balance);
  writeFrame(fr, gd, balance, res.rw, res.rh, gl.zeroToOne);
  updateShadows(res.shadows, fr, gd, balance, res.rw / res.rh, gl.zeroToOne);
  uploadFrame(gl, fr);
  res.car.model.set(fr.car);
  bindMaterialTextures(gl, res.textures);
  bindTerrainTextures(gl, res.terrain);
  endPass(gl, perf);

  beginPass(gl, perf, P.skyEnv);
  gl.disable(gl.BLEND);
  bindTexture(gl, UNITS.uShadowMap, gl.TEXTURE_2D_ARRAY, res.shadows.tex);
  drawSkyEnv(gl, res.sky);
  endPass(gl, perf);

  beginPass(gl, perf, P.shadow);
  shadowPass(res, gd, balance);
  endPass(gl, perf);

  beginPass(gl, perf, P.scene);
  scenePass(res, gd, balance);
  endPass(gl, perf);

  beginPass(gl, perf, P.sky);
  if (res.show.sky) drawSky(gl, res.sky);
  endPass(gl, perf);

  beginPass(gl, perf, P.fogAo);
  drawFog(gl, res.fog, res.color, res.depth);
  endPass(gl, perf);

  beginPass(gl, perf, P.taa);
  let img = res.fog.hdr;
  if (res.show.taa) img = drawTaa(gl, res.post, img, res.depth, balance, fr.reset);
  endPass(gl, perf);

  beginPass(gl, perf, P.motion);
  if (res.show.blur) img = drawMotionBlur(gl, res.post, img, res.depth, balance, fr.reset ? 0 : dt);
  endPass(gl, perf);

  // transparents (spray, rain, bolt) will draw here, over the blurred image

  beginPass(gl, perf, P.bloom);
  drawBloom(gl, res.post, img);
  endPass(gl, perf);

  beginPass(gl, perf, P.final);
  drawFinal(gl, res.post, img, gl.drawingBufferWidth, gl.drawingBufferHeight);
  endPass(gl, perf);

  fr.reset = false;
  fr.index++;
  collect(gl, perf);
}

export function showTexture(res, layer) {
  viewTexture(res.gl, res.textures, layer);
}
