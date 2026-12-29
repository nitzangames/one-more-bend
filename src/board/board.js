// The renderer: owns the targets and calls every scene module in a fixed order.
// Reads gd; the only fields it touches are the upload flags the logic sets for it.
import { PASS_MAIN, PASS_REFLECT, PASS_SHADOW } from '../enums.js';
import { createContext, createFramebuffer, createTarget, finishPrograms, bindTexture, UNITS } from './gl.js';
import { createFrame, uploadFrame, uploadPass, writeFrame } from './frame.js';
import { generateTextures, initTextures, bindMaterialTextures, viewTexture } from './textures.js';
import { drawSky, drawSkyEnv, initSky, linkSky } from './sky.js';
import * as terrain from './terrain.js';
import * as road from './road.js';
import * as car from './car.js';
import * as proxy from './proxy.js';
import * as foliage from './foliageTex.js';
import * as grass from './grass.js';
import * as trees from './trees.js';
import * as walls from './walls.js';
import * as props from './props.js';
import * as wires from './wires.js';
import * as fx from './fx.js';
import { beginReflection, bindReflection, endReflection, initWater, resizeWater, waterInView } from './water.js';
import { beginCascade, beginShadows, endShadows, initShadows, updateShadows } from './shadows.js';
import { drawFog, initFog, linkFog, resizeFog } from './fog.js';
import { drawBloom, drawFinal, drawMotionBlur, drawTaa, initPost, linkPost, resizePost } from './post.js';
import { beginPass, collect, createPerf, endPass, PASSES } from './perf.js';

const P = Object.fromEntries(PASSES.map((n, i) => [n, i]));

// opts: perf (bool), hide (set of module names), proxy (bool, draw the layout stand-ins),
// gl (a context already made, so the device could be judged by it)
export async function initBoard(canvas, gd, balance, opts) {
  const gl = opts.gl ?? createContext(canvas);
  const hide = opts.hide;
  const res = {
    gl, canvas, reflect: balance.render.reflect, motionBlur: balance.render.motionBlur, rw: 0, rh: 0, color: null, depth: null, sceneFbo: null,
    show: { water: !hide.has('water'), walls: !opts.proxy && !hide.has('walls'), props: !opts.proxy && !hide.has('props'), grass: !hide.has('grass'), trees: !hide.has('trees'), terrain: !hide.has('terrain'), road: !hide.has('road'), car: !hide.has('car'), sky: !hide.has('sky'), shadow: !hide.has('shadow'), taa: !hide.has('taa'), blur: !hide.has('blur'), fx: !hide.has('fx') },
    frame: createFrame(gl),
    water: initWater(), textures: initTextures(gl), sky: initSky(gl), terrain: terrain.init(gl, gd, balance), road: road.init(gl, gd, balance),
    car: car.init(gl, balance.textures.livery), foliage: foliage.init(gl), grass: grass.init(gl, gd, balance), trees: trees.init(gl, gd, balance), walls: walls.init(gl, gd, balance), props: props.init(gl, gd, balance), wires: wires.init(gl, gd, balance), fx: fx.init(gl, balance), proxy: opts.proxy ? proxy.init(gl) : null, shadows: initShadows(gl, balance), fog: initFog(gl), post: initPost(gl),
    perf: createPerf(gl, opts.perf),
  };
  await finishPrograms(gl);
  linkSky(gl, res.sky);
  terrain.link(gl, res.terrain);
  road.link(gl, res.road, balance);
  car.link(gl, res.car);
  grass.link(gl, res.grass);
  walls.link(gl, res.walls);
  linkFog(gl, res.fog, balance);
  linkPost(gl, res.post);
  fx.link(gl, res.fx, balance);
  const sizes = balance.textures;
  generateTextures(gl, res.textures, sizes.material);
  foliage.generate(gl, res.foliage, sizes.foliage);
  trees.prepare(gl, res.trees, res.foliage, sizes.impostor);
  return res;
}

const canvasPixels = (css, dpr) => Math.max(2, Math.round(css * dpr));

// Whether resizeBoard would give the canvas another size (which a running video recording cannot take).
export function canvasWillChange(res, cssW, cssH, dpr) {
  return res.canvas.width !== canvasPixels(cssW, dpr) || res.canvas.height !== canvasPixels(cssH, dpr);
}

export function resizeBoard(res, cssW, cssH, dpr, renderScale) {
  const gl = res.gl;
  const cw = canvasPixels(cssW, dpr), ch = canvasPixels(cssH, dpr);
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
  fx.resize(gl, res.fx, res.post.blurred);
  // without reflections the mirror is kept tiny and empty, and the lakes read the sky
  resizeWater(gl, res.water, res.reflect ? w : 4, res.reflect ? h : 4);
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
  if (show.car) car.draw(gl, res.car, gd, balance, PASS_MAIN);
  if (res.proxy) proxy.draw(gl, res.proxy, PASS_MAIN);
  if (show.road) road.draw(gl, res.road, gd, balance, PASS_MAIN);
  if (show.walls) walls.draw(gl, res.walls, gd, balance, PASS_MAIN, 0);
  if (show.props) props.draw(gl, res.props, gd, balance, PASS_MAIN, 0);
  if (show.trees) trees.draw(gl, res.trees, gd, balance, PASS_MAIN, 0, res.foliage);
  if (show.grass) grass.draw(gl, res.grass, gd, balance, PASS_MAIN, res.foliage);
  if (show.terrain) {
    bindReflection(gl, res.water);
    terrain.draw(gl, res.terrain, gd, balance, PASS_MAIN);
  }
}

// What the lakes mirror. The mirror is cleared even when no water shows, so that a lake coming
// into view never reads a stale picture.
function reflectPass(res, gd, balance) {
  const gl = res.gl;
  beginReflection(gl, res.water, res.frame);
  if (res.reflect && res.show.water && waterInView(res.water, gd, balance, res.frame.viewProjNJ)) {
    if (res.show.car) car.draw(gl, res.car, gd, balance, PASS_REFLECT);
    if (res.show.trees) trees.draw(gl, res.trees, gd, balance, PASS_REFLECT, 0, res.foliage);
    if (res.show.terrain) terrain.draw(gl, res.terrain, gd, balance, PASS_REFLECT);
  }
  endReflection(gl);
}

function shadowPass(res, gd, balance) {
  const gl = res.gl;
  beginShadows(gl, res.shadows);
  for (let c = 0; c < res.shadows.count; c++) {
    beginCascade(gl, res.shadows, c);
    if (!res.show.shadow) continue;
    uploadPass(gl, res.frame, res.shadows.render[c], PASS_SHADOW, c);
    if (res.show.terrain) terrain.draw(gl, res.terrain, gd, balance, PASS_SHADOW, c);
    if (res.show.trees) trees.draw(gl, res.trees, gd, balance, PASS_SHADOW, c, res.foliage);
    if (res.show.car) car.draw(gl, res.car, gd, balance, PASS_SHADOW);
    if (res.show.walls) walls.draw(gl, res.walls, gd, balance, PASS_SHADOW, c);
    if (res.show.props) props.draw(gl, res.props, gd, balance, PASS_SHADOW, c);
    if (res.proxy) proxy.draw(gl, res.proxy, PASS_SHADOW);
  }
  endShadows(gl, res.shadows);
}

// dt is the time since the last rendered frame (0 on the first).
export function renderBoard(res, gd, balance, dt) {
  const gl = res.gl, fr = res.frame, perf = res.perf;

  beginPass(gl, perf, P.upload);
  terrain.update(gl, res.terrain, gd, balance);
  road.update(gl, res.road, gd, balance);
  if (res.proxy) proxy.update(gl, res.proxy, gd, balance);
  writeFrame(fr, gd, balance, res.rw, res.rh, gl.zeroToOne);
  updateShadows(res.shadows, fr, gd, balance, res.rw / res.rh, gl.zeroToOne);
  uploadFrame(gl, fr);
  if (res.show.grass) grass.update(gl, res.grass, gd, balance, fr);
  if (res.show.trees) trees.update(gl, res.trees, gd, balance, fr);
  if (res.show.walls) walls.update(gl, res.walls, gd, balance, fr);
  if (res.show.props) {
    props.update(gl, res.props, gd, balance, fr);
    wires.update(gl, res.wires, gd, balance, fr);
  }
  res.car.model.set(fr.car);
  res.car.wheelModel.set(fr.carWheels);
  bindMaterialTextures(gl, res.textures);
  terrain.bindTextures(gl, res.terrain);
  endPass(gl, perf);

  beginPass(gl, perf, P.skyEnv);
  gl.disable(gl.BLEND);
  bindTexture(gl, UNITS.uShadowMap, gl.TEXTURE_2D_ARRAY, res.shadows.tex);
  drawSkyEnv(gl, res.sky);
  endPass(gl, perf);

  beginPass(gl, perf, P.shadow);
  shadowPass(res, gd, balance);
  endPass(gl, perf);

  beginPass(gl, perf, P.reflect);
  reflectPass(res, gd, balance);
  endPass(gl, perf);

  beginPass(gl, perf, P.scene);
  scenePass(res, gd, balance);
  endPass(gl, perf);

  beginPass(gl, perf, P.sky);
  if (res.show.sky) drawSky(gl, res.sky);
  // over the sky, before the fog takes their depth
  if (res.show.props) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, res.sceneFbo);
    wires.draw(gl, res.wires);
  }
  endPass(gl, perf);

  beginPass(gl, perf, P.fogAo);
  drawFog(gl, res.fog, res.color, res.depth);
  endPass(gl, perf);

  beginPass(gl, perf, P.taa);
  let img = res.fog.hdr;
  if (res.show.taa) img = drawTaa(gl, res.post, img, res.depth, balance, fr.reset);
  endPass(gl, perf);

  // the effects draw over the blurred image, never into the history: with the blur off (or nothing
  // moving) it is a plain copy
  beginPass(gl, perf, P.motion);
  img = drawMotionBlur(gl, res.post, img, res.depth, balance, fr.reset || !res.show.blur || !res.motionBlur ? 0 : dt);
  endPass(gl, perf);

  beginPass(gl, perf, P.fx);
  if (res.show.fx) fx.draw(gl, res.fx, gd, balance, res.depth, res.rw, res.rh);
  endPass(gl, perf);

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
  if (layer === 20) foliage.view(res.gl, res.foliage, UNITS.uFoliageAlbedo);
  else viewTexture(res.gl, res.textures, layer);
}
