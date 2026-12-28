// The car's paint, drawn once on a 2D canvas: an atlas with one flat projection per face of the car
// and a few decals. Positions are given in car metres (+x right, +y up, +z forward), so a line drawn
// at z = 0.3 sits exactly where the model has that point. Text is drawn the right way round on every
// face. The layout is shared with the mesh, which needs no canvas.

export const ATLAS_W = 2048, ATLAS_H = 2560;

// px = x0 + (a0 + sa * a) * k, py = y0 + (top - b) * k
const SIDE_K = 512, END_K = 2048 / 1.8 / 2, TOP_K = 320, FRONT_K = 400;
export const REGIONS = {
  left: (x, y, z) => [(2 - z) * SIDE_K, (1.45 - y) * SIDE_K],
  right: (x, y, z) => [(z + 2) * SIDE_K, 640 + (1.45 - y) * SIDE_K],
  rear: (x, y) => [(x + 0.9) * END_K, 1280 + (1.4 - y) * END_K],
  top: (x, y, z) => [1024 + (x + 0.9) * TOP_K, 1280 + (2 - z) * TOP_K],
  front: (x, y) => [(0.9 - x) * FRONT_K, 1920 + (1 - y) * FRONT_K],
};

// atlas rectangles [x, y, w, h] of the parts that are not projections
export const DECALS = {
  plate: [1600, 1280, 448, 104],
  wing: [1600, 1408, 448, 96],
  flap: [1600, 1536, 256, 192],
  crew: [1600, 1760, 192, 72],
  green: [1600, 1856, 64, 64],
  white: [1680, 1856, 64, 64],
  black: [1760, 1856, 64, 64],
  grey: [1840, 1856, 64, 64],
  red: [1920, 1856, 64, 64],
  wingGreen: [1600, 1936, 64, 64],
};

export function regionUV(name, p) {
  const q = REGIONS[name](p[0], p[1], p[2]);
  return [q[0] / ATLAS_W, q[1] / ATLAS_H];
}

// u, v in 0..1 across a decal (v down)
export function decalUV(name, u, v) {
  const r = DECALS[name];
  return [(r[0] + u * r[2]) / ATLAS_W, (r[1] + v * r[3]) / ATLAS_H];
}

export const COLOURS = {
  white: '#dedcd4', green: '#19483a', red: '#de4a2c', cream: '#e8e4d0', black: '#101010',
  skirt: '#aeaea6', blue: '#3f6172', roof17: '#4c675e', gap: 'rgba(20,20,20,0.78)',
};

const FONT = '"Arial", "Helvetica Neue", "Liberation Sans", sans-serif';

// Text centred on (px, py), stretched to exactly w x h pixels of capital height.
function label(g, str, px, py, w, h, colour, opts = {}) {
  g.save();
  g.translate(px, py);
  if (opts.turn) g.rotate(opts.turn);
  g.font = `${opts.italic ? 'italic ' : ''}${opts.weight ?? 900} 100px ${FONT}`;
  const m = g.measureText(str);
  const up = m.actualBoundingBoxAscent, down = m.actualBoundingBoxDescent;
  g.scale(w / (m.actualBoundingBoxLeft + m.actualBoundingBoxRight), h / (up + down));
  g.fillStyle = colour;
  const x = (m.actualBoundingBoxLeft - m.actualBoundingBoxRight) / 2, y = (up - down) / 2;
  if (opts.bold) {
    g.strokeStyle = colour;
    g.lineWidth = opts.bold;
    g.lineJoin = 'miter';
    g.strokeText(str, x, y);
  }
  g.fillText(str, x, y);
  g.restore();
}

// Drawing helpers for one projected region; (a, b) are the region's two car coordinates.
function painter(g, project) {
  const path = (pts) => {
    g.beginPath();
    pts.forEach((p, i) => { const q = project(p[0], p[1]); if (i) g.lineTo(q[0], q[1]); else g.moveTo(q[0], q[1]); });
  };
  return {
    fill(colour, pts) { path(pts); g.closePath(); g.fillStyle = colour; g.fill(); },
    line(colour, width, pts) { path(pts); g.strokeStyle = colour; g.lineWidth = width; g.lineCap = 'round'; g.lineJoin = 'round'; g.stroke(); },
    // a panel gap: the dark slot and the lit edge below it
    gap(pts) { this.line('rgba(255,255,255,0.28)', 7, pts); this.line(COLOURS.gap, 4.5, pts); },
    dot(colour, a, b, r) { const q = project(a, b); g.beginPath(); g.arc(q[0], q[1], r, 0, Math.PI * 2); g.fillStyle = colour; g.fill(); },
    text(str, a, b, w, h, k, colour, opts) { const q = project(a, b); label(g, str, q[0], q[1], w * k, h * k, colour, opts); },
    rect(colour, a, b, w, h, k, r = 0) {
      const q = project(a, b);
      g.beginPath();
      g.roundRect(q[0] - (w * k) / 2, q[1] - (h * k) / 2, w * k, h * k, r);
      g.fillStyle = colour;
      g.fill();
    },
  };
}

// One flank, in (z, y). side is 'left' or 'right'; text reads correctly on both.
function paintSide(g, side) {
  const c = COLOURS, k = SIDE_K;
  const s = painter(g, (z, y) => REGIONS[side](0, y, z));
  s.fill(c.white, [[-2, 1.45], [2, 1.45], [2, 0.2], [-2, 0.2]]);

  // green lower body, rising towards the front doors
  const top = [[-2, 0.622], [-1.0, 0.622], [-0.3, 0.645], [0.3, 0.662], [2, 0.662]];
  s.fill(c.green, [...top, [2, 0.2], [-2, 0.2]]);
  // the pale skirt between the arches
  s.fill(c.skirt, [[-0.82, 0.392], [0.82, 0.392], [0.82, 0.27], [-0.82, 0.27]]);
  s.gap([[-0.82, 0.394], [0.82, 0.394]]);
  s.line(c.red, 0.036 * k, top.map(([z, y]) => [z, y]));
  s.line('rgba(240,236,220,0.85)', 0.008 * k, top.map(([z, y]) => [z, y - 0.027]));

  // C pillar: the pale green triangle and the red flash under it
  s.fill('#3d6450', [[-1.76, 1.085], [-1.34, 1.07], [-1.33, 1.33], [-1.43, 1.335]]);
  s.fill(c.red, [[-1.79, 1.068], [-1.34, 1.056], [-1.34, 1.02], [-1.80, 1.032]]);

  // black window surround
  s.fill('#141414', [[-1.345, 1.03], [0.74, 0.975], [0.20, 1.322], [-1.30, 1.325]]);
  s.gap([[0.20, 1.325], [-1.45, 1.335]]); // drip rail

  // doors, wing and bonnet shut lines
  s.gap([[0.765, 0.975], [0.775, 0.66], [0.74, 0.40]]);
  s.gap([[-0.452, 1.32], [-0.452, 0.40]]);
  s.gap([[-1.345, 1.03], [-1.36, 0.93], [-1.33, 0.80], [-1.02, 0.66], [-0.93, 0.56], [-0.90, 0.40]]);
  s.gap([[0.79, 0.93], [1.2, 0.877], [1.5, 0.833], [1.80, 0.775]]);
  s.gap([[-1.93, 0.905], [-1.72, 1.035], [-1.55, 1.04]]);

  // recessed handles
  for (const [z, y] of [[-0.33, 0.93], [-1.22, 0.968]]) {
    s.rect('#0b0b0b', z, y, 0.13, 0.062, k, 8);
    s.rect('rgba(255,255,255,0.22)', z, y - 0.04, 0.13, 0.007, k);
    s.dot('#777', z + 0.085, y, 5); // lock
  }

  // lettering
  s.text('GLINA', 0.16, 0.50, 0.82, 0.19, k, c.cream, { italic: true, bold: 3 });
  s.text('17', 0.10, 0.815, 0.23, 0.20, k, c.black, { bold: 5 });
  s.rect('#3d6450', 0.03, 0.952, 0.40, 0.048, k, 3);
  s.text('GLINA RALLY', 0.03, 0.952, 0.34, 0.026, k, c.cream, { weight: 700 });
  s.text('ZIEMIA', -0.86, 0.80, 0.30, 0.068, k, c.blue, { italic: true, bold: 3 });
  s.text('KOLEINA', -1.58, 0.82, 0.34, 0.062, k, c.blue, { italic: true, bold: 2 });
  s.text('SMAR', 1.55, 0.805, 0.18, 0.04, k, '#44564c', { italic: true });
  // red emblem ahead of the rear wheel
  s.fill(c.red, [[-0.80, 0.585], [-0.71, 0.585], [-0.71, 0.47], [-0.755, 0.425], [-0.80, 0.47]]);
  s.text('G', -0.755, 0.515, 0.045, 0.07, k, c.cream);

  if (side === 'left') {
    s.dot('#1a1a1a', -1.64, 0.93, 0.062 * k);
    s.dot('#3a3a38', -1.64, 0.93, 0.043 * k);
    s.dot('#101010', -1.64, 0.93, 0.012 * k);
  }
  // rivets along the arches
  for (const zc of [-1.24, 1.24]) {
    for (let i = 0; i <= 10; i++) {
      const a = Math.PI * (0.06 + 0.88 * (i / 10));
      const z = zc - Math.cos(a) * 0.50, y = 0.30 + Math.sin(a) * 0.50;
      s.dot('rgba(30,30,30,0.6)', z, y, 3.2);
    }
  }
  // marker lamps and tow points
  s.rect('#c86414', 1.80, 0.70, 0.07, 0.035, k, 4);
  s.rect('#8c1410', -1.86, 0.56, 0.03, 0.03, k, 3);
}

// The tail and the bumper below it, in (x, y).
function paintRear(g) {
  const c = COLOURS, k = END_K;
  const s = painter(g, (x, y) => REGIONS.rear(x, y, 0));
  s.fill(c.white, [[-0.9, 1.4], [0.9, 1.4], [0.9, 0.2], [-0.9, 0.2]]);
  s.fill(c.green, [[-0.9, 0.622], [0.9, 0.622], [0.9, 0.2], [-0.9, 0.2]]);
  s.line(c.red, 0.036 * k, [[-0.9, 0.624], [0.9, 0.624]]);
  s.line('rgba(240,236,220,0.85)', 0.007 * k, [[-0.9, 0.598], [0.9, 0.598]]);
  s.text('ROWEK', -0.40, 0.515, 0.29, 0.068, k, c.cream, { bold: 3 });
  s.text('KOLEINA', 0.40, 0.515, 0.36, 0.068, k, c.cream, { bold: 3 });
  // tailgate outline, shelf crease and the hatch's side gaps
  s.gap([[-0.565, 0.945], [-0.565, 0.68], [-0.52, 0.645], [0.52, 0.645], [0.565, 0.68], [0.565, 0.945]]);
  s.gap([[-0.755, 0.952], [0.755, 0.952]]);
  s.gap([[-0.68, 0.96], [-0.665, 1.05], [-0.562, 1.33]]);
  s.gap([[0.68, 0.96], [0.665, 1.05], [0.562, 1.33]]);
  s.dot('#222', 0.44, 0.71, 5);
  for (const x of [-0.52, -0.42, 0.42, 0.52]) s.dot('rgba(30,30,30,0.55)', x, 0.93, 3);
}

// Roof, bonnet and decks seen from above, in (x, z) with the nose at the top of the canvas.
function paintTop(g) {
  const c = COLOURS, k = TOP_K;
  const s = painter(g, (x, z) => REGIONS.top(x, 0, z));
  s.fill(c.white, [[-0.9, 2], [0.9, 2], [0.9, -2], [-0.9, -2]]);
  s.text('17', -0.06, -0.12, 0.62, 0.50, k, c.roof17, { bold: 4 });
  // the bonnet name reads from the front
  s.text('GLINA', 0.08, 1.40, 0.68, 0.17, k, '#1d2b26', { italic: true, bold: 3, turn: Math.PI });
  s.text('ROWEK', -0.46, 1.40, 0.2, 0.06, k, c.blue, { turn: Math.PI });
  for (const [z, w] of [[1.12, 0.94], [1.67, 0.82]]) {
    s.rect('#0a0a0a', 0, z, w, 0.10, k, 5);
    for (let i = -1; i <= 1; i += 2) s.rect('#2c2c2c', 0, z + i * 0.016, w - 0.05, 0.008, k);
    s.rect('rgba(255,255,255,0.4)', 0, z - 0.062, w, 0.012, k);
  }
  s.gap([[-0.70, 0.84], [0.70, 0.84]]);
  for (const x of [-0.70, 0.70]) s.gap([[x, 0.84], [x * 0.95, 1.85]]);
  s.gap([[-0.66, 1.85], [0.66, 1.85]]);
  for (const x of [-0.55, 0.55]) { s.dot('#161616', x, 1.76, 9); s.dot('#161616', x * 0.75, 0.95, 6); }
}

function paintFront(g) {
  const c = COLOURS, k = FRONT_K;
  const s = painter(g, (x, y) => REGIONS.front(x, y, 0));
  s.fill(c.white, [[-0.9, 1], [0.9, 1], [0.9, 0.2], [-0.9, 0.2]]);
  s.fill(c.green, [[-0.9, 0.46], [0.9, 0.46], [0.9, 0.2], [-0.9, 0.2]]);
  s.line(c.red, 0.03 * k, [[-0.9, 0.475], [0.9, 0.475]]);
  s.rect('#0c0c0c', 0, 0.625, 0.62, 0.15, k, 6);
  for (let y = 0.57; y < 0.69; y += 0.03) s.rect('#3b3b3b', 0, y, 0.60, 0.007, k);
  s.rect('#0c0c0c', 0, 0.37, 0.9, 0.09, k, 10);
  s.text('GLINA', 0, 0.442, 0.34, 0.06, k, c.cream, { italic: true });
}

// the wing is nearly black-green in the video and only shows its colour in low sun
const WING_GREEN = '#143322';

function paintDecals(g) {
  const c = COLOURS;
  const fill = (name, colour) => { const r = DECALS[name]; g.fillStyle = colour; g.fillRect(r[0] - 6, r[1] - 6, r[2] + 12, r[3] + 12); };
  fill('green', c.green);
  fill('white', c.white);
  fill('black', c.black);
  fill('grey', '#8d8e8a');
  fill('red', '#a81a12');
  fill('wingGreen', WING_GREEN);

  // number plate
  let [x, y, w, h] = DECALS.plate;
  fill('plate', '#121212');
  g.fillStyle = '#e6e5de';
  g.beginPath();
  g.roundRect(x + 9, y + 8, w - 18, h - 16, 8);
  g.fill();
  label(g, 'HL', x + w * 0.265, y + h / 2, w * 0.21, h * 0.55, '#111', { bold: 2 });
  label(g, '017', x + w * 0.685, y + h / 2, w * 0.31, h * 0.55, '#111', { bold: 2 });
  g.fillStyle = '#8a7a50';
  g.beginPath();
  g.arc(x + w * 0.455, y + h / 2, 8, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#111';
  for (const u of [0.065, 0.935]) g.fillRect(x + w * u - 4, y + h / 2 - 4, 8, 8);

  [x, y, w, h] = DECALS.wing;
  fill('wing', WING_GREEN);
  label(g, 'GLINA', x + w * 0.5, y + h * 0.5, w * 0.37, h * 0.72, '#c6c2a6', { italic: true, bold: 4 });

  [x, y, w, h] = DECALS.flap;
  fill('flap', '#0e0e0e');
  label(g, 'GLINA', x + w * 0.5, y + h * 0.66, w * 0.76, h * 0.22, '#77736a', { italic: true, bold: 3 });

  [x, y, w, h] = DECALS.crew;
  fill('crew', '#2f5a45');
  label(g, 'J. KORA', x + w * 0.5, y + h * 0.29, w * 0.78, h * 0.27, c.cream, { weight: 700 });
  label(g, 'M. PIOTR', x + w * 0.5, y + h * 0.71, w * 0.82, h * 0.27, c.cream, { weight: 700 });
}

// Returns the atlas canvas.
// scale: the share of the full size to draw at (the mesh's coordinates do not change)
export function drawLivery(doc, scale = 1) {
  const canvas = doc.createElement('canvas');
  canvas.width = ATLAS_W * scale;
  canvas.height = ATLAS_H * scale;
  const g = canvas.getContext('2d');
  g.scale(scale, scale);
  g.fillStyle = COLOURS.white;
  g.fillRect(0, 0, ATLAS_W, ATLAS_H);
  const clip = (x, y, w, h, fn) => { g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); fn(); g.restore(); };
  clip(0, 0, 2048, 640, () => paintSide(g, 'left'));
  clip(0, 640, 2048, 640, () => paintSide(g, 'right'));
  clip(0, 1280, 1024, 640, () => paintRear(g));
  clip(1024, 1280, 576, 1280, () => paintTop(g));
  clip(0, 1920, 720, 320, () => paintFront(g));
  paintDecals(g);
  return canvas;
}
