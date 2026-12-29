// A near terrain block, packed without loss for the film's cache (logic/filmCache.js): the 64x64 heights
// and the four channels of the mask, each predicted from the texels to the left, above and between, and
// what the prediction missed written with as few bits as each run of 16 needs. Reads and writes the
// window's own arrays, so nothing is copied twice.
const SIDE = 64, TEXELS = SIDE * SIDE, GROUP = 16;
const ROW = 2048; // texels across the near window; a block lies whole inside it, never wrapping
const FLAT = 0, PACKED = 1;

// words a block can take at worst: per plane two of head, and every group at full width
export const BLOCK_WORDS = (TEXELS + 2 + Math.ceil((TEXELS / GROUP) * 6 / 32) + 2) * 5;

const residual = new Uint32Array(TEXELS);

// Appends the low w bits of v to the bit stream that starts at word `base`.
function put(out, base, bit, v, w) {
  const i = base + (bit >>> 5), s = bit & 31;
  out[i] = s === 0 ? v : out[i] | (v << s);
  if (s + w > 32) out[i + 1] = v >>> (32 - s);
}

// Writes the plane of residuals held in `residual`; returns the words used.
function pack(out, at, first) {
  let any = 0;
  for (let e = 1; e < TEXELS; e++) any |= residual[e];
  out[at + 1] = first;
  if (any === 0) {
    out[at] = FLAT;
    return 2;
  }
  out[at] = PACKED;
  const base = at + 2;
  let bit = 0;
  for (let g = 0; g < TEXELS; g += GROUP) {
    let top = 0;
    for (let e = g; e < g + GROUP; e++) top |= residual[e];
    const w = 32 - Math.clz32(top);
    put(out, base, bit, w, 6);
    bit += 6;
    if (w === 0) continue;
    for (let e = g; e < g + GROUP; e++) {
      put(out, base, bit, residual[e], w);
      bit += w;
    }
  }
  return 2 + ((bit + 31) >>> 5);
}

// Reads a packed plane's residuals back into `residual`; returns the words used.
function unpack(words, at) {
  const base = at + 2;
  let bit = 0;
  for (let g = 0; g < TEXELS; g += GROUP) {
    let i = base + (bit >>> 5), s = bit & 31;
    let w = words[i] >>> s;
    if (s > 26) w |= words[i + 1] << (32 - s);
    w &= 63;
    bit += 6;
    if (w === 0) {
      residual.fill(0, g, g + GROUP);
      continue;
    }
    const keep = w === 32 ? -1 : (1 << w) - 1;
    for (let e = g; e < g + GROUP; e++) {
      i = base + (bit >>> 5);
      s = bit & 31;
      let v = words[i] >>> s;
      if (s + w > 32) v |= words[i + 1] << (32 - s);
      residual[e] = v & keep;
      bit += w;
    }
  }
  return 2 + ((bit + 31) >>> 5);
}

// Small differences either way become small numbers.
const fold = (d) => ((d << 1) ^ (d >> 31)) >>> 0;
const unfold = (z) => (z >>> 1) ^ -(z & 1);

// The residuals of one plane: the heights (stride 1, whole words) and one channel of the mask (stride 4,
// bytes, so differences wrap at 8 bits). The two loops are kept apart, here and in the reverse, so that
// each only ever meets one kind of array and stays quick.
function predictHeights(data, origin) {
  residual[0] = 0;
  for (let i = 1; i < SIDE; i++) residual[i] = fold((data[origin + i] - data[origin + i - 1]) | 0);
  for (let j = 1; j < SIDE; j++) {
    const row = origin + j * ROW;
    let up = data[row - ROW], left = data[row];
    residual[j * SIDE] = fold((left - up) | 0);
    for (let i = 1; i < SIDE; i++) {
      const above = data[row + i - ROW], here = data[row + i];
      residual[j * SIDE + i] = fold((here - left - above + up) | 0);
      up = above;
      left = here;
    }
  }
}

function predictChannel(data, origin) {
  residual[0] = 0;
  for (let i = 1; i < SIDE; i++) residual[i] = fold(((data[origin + i * 4] - data[origin + i * 4 - 4]) << 24) >> 24);
  for (let j = 1; j < SIDE; j++) {
    const row = origin + j * ROW * 4, over = row - ROW * 4;
    let up = data[over], left = data[row];
    residual[j * SIDE] = fold(((left - up) << 24) >> 24);
    for (let i = 1; i < SIDE; i++) {
      const above = data[over + i * 4], here = data[row + i * 4];
      residual[j * SIDE + i] = fold(((here - left - above + up) << 24) >> 24);
      up = above;
      left = here;
    }
  }
}

// The reverse, out of `residual` and the first value.
function restoreHeights(data, origin, first) {
  data[origin] = first;
  for (let i = 1; i < SIDE; i++) data[origin + i] = data[origin + i - 1] + unfold(residual[i]);
  for (let j = 1; j < SIDE; j++) {
    const row = origin + j * ROW;
    let up = data[row - ROW];
    let left = (data[row] = up + unfold(residual[j * SIDE]));
    for (let i = 1; i < SIDE; i++) {
      const above = data[row + i - ROW];
      // cut to 32 bits as the array keeps it
      left = (left + above - up + unfold(residual[j * SIDE + i])) | 0;
      data[row + i] = left;
      up = above;
    }
  }
}

function restoreChannel(data, origin, first) {
  data[origin] = first;
  for (let i = 1; i < SIDE; i++) data[origin + i * 4] = data[origin + i * 4 - 4] + unfold(residual[i]);
  for (let j = 1; j < SIDE; j++) {
    const row = origin + j * ROW * 4, over = row - ROW * 4;
    let up = data[over];
    let left = (up + unfold(residual[j * SIDE])) & 255;
    data[row] = left;
    for (let i = 1; i < SIDE; i++) {
      const above = data[over + i * 4];
      left = (left + above - up + unfold(residual[j * SIDE + i])) & 255;
      data[row + i * 4] = left;
      up = above;
    }
  }
}

// The texel of the window at which block (bx, bz) starts.
const originOf = (bx, bz) => ((bz * SIDE) & (ROW - 1)) * ROW + ((bx * SIDE) & (ROW - 1));

// heights: the near window's heights seen as Int32Array; mask: its Uint8Array. Returns the words written.
export function packBlock(heights, mask, bx, bz, out) {
  const o = originOf(bx, bz);
  predictHeights(heights, o);
  let n = pack(out, 0, heights[o]);
  for (let c = 0; c < 4; c++) {
    predictChannel(mask, o * 4 + c);
    n += pack(out, n, mask[o * 4 + c]);
  }
  return n;
}

// The block packed at words[at..], back into its place.
export function unpackBlock(words, at, heights, mask, bx, bz) {
  const o = originOf(bx, bz);
  if (words[at] === FLAT) {
    const value = words[at + 1] | 0;
    for (let j = 0; j < SIDE; j++) heights.fill(value, o + j * ROW, o + j * ROW + SIDE);
    at += 2;
  } else {
    const used = unpack(words, at);
    restoreHeights(heights, o, words[at + 1] | 0);
    at += used;
  }
  for (let c = 0; c < 4; c++) {
    if (words[at] === FLAT) {
      const value = words[at + 1];
      for (let j = 0; j < SIDE; j++) {
        const row = (o + j * ROW) * 4 + c;
        for (let i = 0; i < SIDE * 4; i += 4) mask[row + i] = value;
      }
      at += 2;
    } else {
      const used = unpack(words, at);
      restoreChannel(mask, o * 4 + c, words[at + 1]);
      at += used;
    }
  }
}
