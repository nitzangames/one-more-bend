// The meadow round the camera: each frame the visible tiles of every plant layer are listed into
// preallocated arrays and drawn instanced; the plants inside a tile are made up in the vertex shader.
import { PASS_MAIN } from '../enums.js';
import { sampleHeight } from '../logic/terrain.js';
import { bindTexture, createProgram, uniform, UNITS } from './gl.js';
import { setFrustum, sphereVisible } from './frustum.js';
import * as vegMap from './vegMap.js';
import { BLADE_FS, bladeVS, CARD_FS, CARD_VS, FERN_FS, FERN_VS } from './glsl/grass.js';

const MAX_TILES = 768;
const BLADE_INDICES = 21;

function indexBuffer(gl, items, verts, tris) {
  const data = new Uint16Array(items * tris.length);
  for (let i = 0; i < items; i++) for (let k = 0; k < tris.length; k++) data[i * tris.length + k] = i * verts + tris[k];
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buf);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, data, gl.STATIC_DRAW);
  return buf;
}

// a tile list and the vertex array that draws one patch per listed tile
function layer(gl, tile, items, verts, tris) {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const tiles = new Float32Array(MAX_TILES * 2);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, tiles.byteLength, gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.vertexAttribDivisor(0, 1);
  indexBuffer(gl, items, verts, tris);
  gl.bindVertexArray(null);
  return { vao, buf, tiles, count: 0, tile, indices: items * tris.length };
}

const BLADE_TRIS = [0, 1, 2, 1, 3, 2, 2, 3, 4, 3, 5, 4, 4, 5, 6, 5, 7, 6, 6, 7, 8];
const CARD_TRIS = [0, 1, 2, 1, 3, 2, 2, 3, 4, 3, 5, 4];

function fernTris() {
  const out = [];
  for (let f = 0; f < 6; f++) for (let r = 0; r < 3; r++) {
    const a = f * 8 + r * 2;
    out.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  return out;
}

export function init(gl, gd, balance) {
  const m = balance.meadow, b = m.blades;
  const blades = b.tuftSide * b.tuftSide * b.perTuft;
  const card = (c) => layer(gl, c.tile, c.side * c.side, 6, CARD_TRIS);
  return {
    vegMap: vegMap.init(gl, balance.textures.vegMap),
    planes: new Float64Array(16),
    // one tile list per blade band
    blades: b.bands.map((share) => {
      const l = layer(gl, b.tile, blades, 9, BLADE_TRIS);
      l.indices = Math.ceil(blades * share) * BLADE_INDICES;
      return l;
    }),
    mid: card(m.mid), far: card(m.far), flowers: card(m.flowers),
    ferns: layer(gl, m.ferns.tile, m.ferns.side * m.ferns.side, 48, fernTris()),
    bladeProg: createProgram(gl, 'blades', bladeVS(b), BLADE_FS),
    cardProg: createProgram(gl, 'cards', CARD_VS, CARD_FS),
    fernProg: createProgram(gl, 'ferns', FERN_VS, FERN_FS),
    u: { blade: null, card: null, range: null, cardWin: null, fern: null, fernWin: null },
  };
}

export function link(gl, res) {
  vegMap.link(gl, res.vegMap);
  res.u.blade = uniform(gl, res.bladeProg, 'uVegWin');
  res.u.card = uniform(gl, res.cardProg, 'uCard');
  res.u.range = uniform(gl, res.cardProg, 'uRange');
  res.u.cardWin = uniform(gl, res.cardProg, 'uVegWin');
  res.u.fern = uniform(gl, res.fernProg, 'uCard');
  res.u.fernWin = uniform(gl, res.fernProg, 'uVegWin');
}

function push(l, x, z) {
  if (l.count >= MAX_TILES) return;
  l.tiles[l.count * 2] = x;
  l.tiles[l.count * 2 + 1] = z;
  l.count++;
}

// Share of a tile's blades that can show at distance d (the same curve as in the shader).
export function bladeDensity(b, d) {
  let t = (d - b.fullDist) / (b.thinDist - b.fullDist);
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  let e = (d - (b.thinDist - 2)) / (b.end - b.thinDist + 2);
  e = e < 0 ? 0 : e > 1 ? 1 : e;
  return (1 + (b.thin - 1) * t * t * (3 - 2 * t)) * (1 - e * e * (3 - 2 * e));
}

// Every tile of the given size that reaches into [rMin, rMax] of the camera and is in view goes into
// `list`, or, for blades, into the band that holds enough of them for its nearest point.
function listTiles(res, gd, balance, list, rMin, rMax) {
  const bands = list === res.blades ? list : null;
  const tile = bands ? bands[0].tile : list.tile;
  const cx = gd.camX, cy = gd.camY, cz = gd.camZ;
  const i0 = Math.floor((cx - rMax) / tile), i1 = Math.floor((cx + rMax) / tile);
  const j1 = Math.floor((cz + rMax) / tile);
  for (let j = Math.floor((cz - rMax) / tile); j <= j1; j++) {
    for (let i = i0; i <= i1; i++) {
      const x0 = i * tile, z0 = j * tile;
      const nx = Math.max(x0 - cx, 0, cx - x0 - tile), nz = Math.max(z0 - cz, 0, cz - z0 - tile);
      const near2 = nx * nx + nz * nz;
      if (near2 > rMax * rMax) continue;
      const a = sampleHeight(gd, balance, x0, z0), b = sampleHeight(gd, balance, x0 + tile, z0);
      const c = sampleHeight(gd, balance, x0, z0 + tile), d = sampleHeight(gd, balance, x0 + tile, z0 + tile);
      const e = sampleHeight(gd, balance, x0 + tile / 2, z0 + tile / 2);
      const lo = Math.min(a, b, c, d, e), hi = Math.max(a, b, c, d, e);
      if (hi < 0.2) continue; // under water
      const ny = Math.max(lo - cy, 0, cy - hi - 1.5);
      const near = Math.sqrt(near2 + ny * ny);
      if (near > rMax) continue;
      const fx = Math.max(Math.abs(cx - x0), Math.abs(cx - x0 - tile)), fz = Math.max(Math.abs(cz - z0), Math.abs(cz - z0 - tile));
      const fy = Math.max(Math.abs(cy - lo), Math.abs(cy - hi));
      if (fx * fx + fz * fz + fy * fy < rMin * rMin) continue;
      const half = (hi - lo) / 2;
      if (!sphereVisible(res.planes, x0 + tile / 2, lo + half, z0 + tile / 2, Math.sqrt(tile * tile * 0.5 + half * half) + 1.5)) continue;
      if (!bands) {
        push(list, x0, z0);
        continue;
      }
      const b0 = balance.meadow.blades;
      const need = near < b0.end ? Math.max(bladeDensity(b0, near), b0.tall) : b0.tallFar;
      let k = bands.length - 1;
      while (k > 0 && balance.meadow.blades.bands[k] < need) k--;
      push(bands[k], x0, z0);
    }
  }
}

function upload(gl, l) {
  if (!l.count) return;
  gl.bindBuffer(gl.ARRAY_BUFFER, l.buf);
  gl.bufferSubData(gl.ARRAY_BUFFER, 0, l.tiles, 0, l.count * 2);
}

export function update(gl, res, gd, balance, fr) {
  const m = balance.meadow;
  vegMap.update(gl, res.vegMap, gd, balance);
  setFrustum(res.planes, fr.viewProjNJ);
  for (let k = 0; k < res.blades.length; k++) res.blades[k].count = 0;
  res.mid.count = res.far.count = res.flowers.count = res.ferns.count = 0;
  listTiles(res, gd, balance, res.blades, 0, m.blades.tallEnd);
  listTiles(res, gd, balance, res.mid, m.mid.range[0], m.mid.range[3]);
  listTiles(res, gd, balance, res.far, m.far.range[0], m.far.range[3]);
  listTiles(res, gd, balance, res.flowers, 0, m.flowers.range[3]);
  listTiles(res, gd, balance, res.ferns, 0, m.ferns.range);
  for (let k = 0; k < res.blades.length; k++) upload(gl, res.blades[k]);
  upload(gl, res.mid);
  upload(gl, res.far);
  upload(gl, res.flowers);
  upload(gl, res.ferns);
}

function drawLayer(gl, l) {
  if (!l.count) return;
  gl.bindVertexArray(l.vao);
  gl.drawElementsInstanced(gl.TRIANGLES, l.indices, gl.UNSIGNED_SHORT, 0, l.count);
}

function drawCards(gl, res, l, c, kind) {
  if (!l.count) return;
  gl.uniform4f(res.u.card, c.tile, c.side, c.width, kind);
  gl.uniform4f(res.u.range, c.range[0], c.range[1], c.range[2], c.range[3]);
  drawLayer(gl, l);
}

export function draw(gl, res, gd, balance, pass, atlas) {
  if (pass !== PASS_MAIN) return; // grass is too fine for the shadow maps; its own shading darkens it
  const m = balance.meadow, map = res.vegMap;
  gl.disable(gl.CULL_FACE);
  bindTexture(gl, UNITS.uTex0, gl.TEXTURE_2D, map.tex);
  bindTexture(gl, UNITS.uFoliageAlbedo, gl.TEXTURE_2D, atlas.albedo);

  gl.useProgram(res.bladeProg.p);
  gl.uniform4f(res.u.blade, map.x0, map.z0, 1 / vegMap.VEG_METRES, 1);
  for (let k = 0; k < res.blades.length; k++) drawLayer(gl, res.blades[k]);

  gl.useProgram(res.fernProg.p);
  gl.uniform4f(res.u.fernWin, map.x0, map.z0, 1 / vegMap.VEG_METRES, 1);
  gl.uniform4f(res.u.fern, m.ferns.tile, m.ferns.side, m.ferns.range, 0);
  drawLayer(gl, res.ferns);

  gl.useProgram(res.cardProg.p);
  gl.uniform4f(res.u.cardWin, map.x0, map.z0, 1 / vegMap.VEG_METRES, 1);
  drawCards(gl, res, res.flowers, m.flowers, 2);
  drawCards(gl, res, res.mid, m.mid, 0);
  drawCards(gl, res, res.far, m.far, 1);
  gl.bindVertexArray(null);
  gl.enable(gl.CULL_FACE);
}
