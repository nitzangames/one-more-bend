// Clipmap terrain: textures mirroring gd's height and mask windows, and the nested grid meshes.
import { PASS_REFLECT, PASS_SHADOW } from '../enums.js';
import { bindTexture, createProgram, createTexture, uniform, UNITS } from './gl.js';
import { TERRAIN_FS, TERRAIN_REFLECT_FS, TERRAIN_SHADOW_FS, TERRAIN_VS } from './glsl/terrain.js';

// levels drawn into each shadow cascade
const SHADOW_LEVELS = [1, 2, 4];

// index ranges: [full grid, ring with hole offset (0,0), (1,0), (0,1), (1,1)]
function buildIndices(n) {
  const h = n / 4; // the hole is half as wide as the grid and starts at a quarter, or one cell later
  const list = [];
  const starts = new Int32Array(5), counts = new Int32Array(5);
  for (let v = 0; v < 5; v++) {
    starts[v] = list.length;
    const hx = h + ((v - 1) & 1), hz = h + ((v - 1) >> 1);
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        if (v > 0 && i >= hx && i < hx + n / 2 && j >= hz && j < hz + n / 2) continue;
        const a = j * (n + 1) + i, b = a + n + 1;
        list.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
    counts[v] = list.length - starts[v];
  }
  return { data: new Uint16Array(list), starts, counts };
}

export function init(gl, gd, balance) {
  const n = balance.render.clipCells, t = balance.terrain;
  const verts = new Float32Array((n + 1) * (n + 1) * 2);
  for (let j = 0; j <= n; j++) {
    for (let i = 0; i <= n; i++) {
      verts[(j * (n + 1) + i) * 2] = i;
      verts[(j * (n + 1) + i) * 2 + 1] = j;
    }
  }
  const idx = buildIndices(n);
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx.data, gl.STATIC_DRAW);
  gl.bindVertexArray(null);

  const opts = { wrap: gl.REPEAT };
  // a float texture asked to filter where it cannot reads as zero: flat ground
  const heights = { wrap: gl.REPEAT, filter: gl.floatLinear ? gl.LINEAR : gl.NEAREST };
  return {
    vao, starts: idx.starts, counts: idx.counts,
    heightNear: createTexture(gl, gl.TEXTURE_2D, gl.R32F, t.nearSize, t.nearSize, 1, heights),
    maskNear: createTexture(gl, gl.TEXTURE_2D, gl.RGBA8, t.nearSize, t.nearSize, 1, opts),
    heightFar: createTexture(gl, gl.TEXTURE_2D, gl.R32F, t.farSize, t.farSize, 1, heights),
    main: createProgram(gl, 'terrain', TERRAIN_VS, TERRAIN_FS),
    shadow: createProgram(gl, 'terrainShadow', TERRAIN_VS, TERRAIN_SHADOW_FS),
    mirror: createProgram(gl, 'terrainReflect', TERRAIN_VS, TERRAIN_REFLECT_FS),
    uLevel: [null, null, null], uWindow: [null, null, null], // by PASS_*
    epoch: -1, // gd.terrainEpoch of the last full upload
    rebase: 0, // gd.rebaseCount the far texture was sent at
    paint: createTexture(gl, gl.TEXTURE_2D, gl.RGBA8, balance.features.paintSize, balance.features.paintSize, 1),
    paintRev: -1,
  };
}

export function link(gl, res) {
  const programs = [res.main, res.shadow, res.mirror];
  for (let p = 0; p < 3; p++) {
    res.uLevel[p] = uniform(gl, programs[p], 'uLevel');
    res.uWindow[p] = uniform(gl, programs[p], 'uWindow');
  }
}

function uploadBlock(gl, tex, size, texels, x, y, format, type, data) {
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_ROW_LENGTH, size);
  gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, x);
  gl.pixelStorei(gl.UNPACK_SKIP_ROWS, y);
  gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, texels, texels, format, type, data);
}

// Sends freshly baked blocks to the GPU, a few per frame.
export function update(gl, res, gd, balance) {
  const t = balance.terrain, r = balance.render;
  gl.activeTexture(gl.TEXTURE15);
  if (res.paintRev !== gd.paintRev) {
    res.paintRev = gd.paintRev;
    const n = balance.features.paintSize;
    gl.bindTexture(gl.TEXTURE_2D, res.paint);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, n, n, gl.RGBA, gl.UNSIGNED_BYTE, gd.paintMap);
  }
  // the window was emptied: everything goes up, unless a cut of the film filled it from its cache, when
  // only what changed does (a slot that is not dirty holds what the texture holds)
  const emptied = res.epoch !== gd.terrainEpoch, cached = emptied && gd.terrainCut === gd.terrainEpoch;
  res.epoch = gd.terrainEpoch;
  if (emptied && !cached) {
    gl.bindTexture(gl.TEXTURE_2D, res.heightNear);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, t.nearSize, t.nearSize, gl.RED, gl.FLOAT, gd.heightNear);
    gl.bindTexture(gl.TEXTURE_2D, res.maskNear);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, t.nearSize, t.nearSize, gl.RGBA, gl.UNSIGNED_BYTE, gd.maskNear);
    gd.blockDirty.fill(0);
  }
  // the far rows are swapped when the world is shifted back: that small texture goes again whole, the near
  // one keeps its texels
  if (emptied || res.rebase !== gd.rebaseCount) {
    res.rebase = gd.rebaseCount;
    gl.bindTexture(gl.TEXTURE_2D, res.heightFar);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, t.farSize, t.farSize, gl.RED, gl.FLOAT, gd.heightFar);
    gd.farBlockDirty.fill(0);
    if (emptied && !cached) return;
  }
  // a cut sends all it changed at once
  let budget = cached ? 1024 : r.blocksPerFrame;
  for (let s = 0; s < 1024 && budget > 0; s++) {
    if (!gd.blockDirty[s]) continue;
    const x = (s & 31) * t.blockTexels, y = (s >> 5) * t.blockTexels;
    uploadBlock(gl, res.heightNear, t.nearSize, t.blockTexels, x, y, gl.RED, gl.FLOAT, gd.heightNear);
    uploadBlock(gl, res.maskNear, t.nearSize, t.blockTexels, x, y, gl.RGBA, gl.UNSIGNED_BYTE, gd.maskNear);
    gd.blockDirty[s] = 0;
    budget--;
  }
  budget = r.farBlocksPerFrame;
  for (let s = 0; s < 256 && budget > 0; s++) {
    if (!gd.farBlockDirty[s]) continue;
    const x = (s & 15) * t.farBlockTexels, y = (s >> 4) * t.farBlockTexels;
    uploadBlock(gl, res.heightFar, t.farSize, t.farBlockTexels, x, y, gl.RED, gl.FLOAT, gd.heightFar);
    gd.farBlockDirty[s] = 0;
    budget--;
  }
  gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0);
  gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0);
  gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
}

export function bindTextures(gl, res) {
  bindTexture(gl, UNITS.uHeightNear, gl.TEXTURE_2D, res.heightNear);
  bindTexture(gl, UNITS.uHeightFar, gl.TEXTURE_2D, res.heightFar);
  bindTexture(gl, UNITS.uMaskNear, gl.TEXTURE_2D, res.maskNear);
  bindTexture(gl, UNITS.uPaintMap, gl.TEXTURE_2D, res.paint);
}

export function draw(gl, res, gd, balance, pass, cascade = 0) {
  const r = balance.render, shadow = pass === PASS_SHADOW;
  gl.useProgram(shadow ? res.shadow.p : pass === PASS_REFLECT ? res.mirror.p : res.main.p);
  gl.uniform4f(res.uWindow[pass], gd.carX, gd.carZ, r.nearFadeStart, r.nearFadeEnd);
  const uLevel = res.uLevel[pass];
  gl.bindVertexArray(res.vao);
  const levels = shadow ? SHADOW_LEVELS[cascade] : r.clipLevels;
  const half = r.clipCells / 2;
  for (let L = 0; L < levels; L++) {
    const c = r.clipCell * (1 << L);
    const cx = Math.floor(gd.camX / (2 * c)) * 2 * c, cz = Math.floor(gd.camZ / (2 * c)) * 2 * c;
    let v = 0;
    if (L > 0) {
      // where the finer level (snapped to this level's cells) sits inside this one
      const ox = Math.floor(gd.camX / c) - cx / c, oz = Math.floor(gd.camZ / c) - cz / c;
      v = 1 + ox + 2 * oz;
    }
    gl.uniform4f(uLevel, cx - half * c, cz - half * c, c, L);
    gl.drawElements(gl.TRIANGLES, res.counts[v], gl.UNSIGNED_SHORT, res.starts[v] * 2);
  }
  gl.bindVertexArray(null);
}
