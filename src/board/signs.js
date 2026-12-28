// The painted faces of the signs, drawn once onto a canvas and uploaded as the sign atlas.
import { ATLAS } from './propMesh.js';

const RED = '#b8231c', WHITE = '#e9e7df', BLACK = '#141414';

function triangleSign(g, x, y, s, picture) {
  const tri = (inset, colour) => {
    g.fillStyle = colour;
    g.beginPath();
    g.moveTo(x + s / 2, y + inset * 2);
    g.lineTo(x + s - inset * 1.73, y + s - inset);
    g.lineTo(x + inset * 1.73, y + s - inset);
    g.fill();
  };
  g.fillStyle = WHITE;
  g.fillRect(x, y, s, s);
  tri(0, WHITE);
  tri(s * 0.025, RED);
  tri(s * 0.13, WHITE);
  g.save();
  g.translate(x, y);
  g.fillStyle = BLACK;
  g.strokeStyle = BLACK;
  picture(g, s);
  g.restore();
}

const bump = (g, s) => {
  g.beginPath();
  g.moveTo(s * 0.26, s * 0.78);
  g.bezierCurveTo(s * 0.36, s * 0.78, s * 0.36, s * 0.62, s * 0.43, s * 0.62);
  g.bezierCurveTo(s * 0.5, s * 0.62, s * 0.46, s * 0.73, s * 0.5, s * 0.73);
  g.bezierCurveTo(s * 0.54, s * 0.73, s * 0.5, s * 0.62, s * 0.57, s * 0.62);
  g.bezierCurveTo(s * 0.64, s * 0.62, s * 0.64, s * 0.78, s * 0.74, s * 0.78);
  g.fill();
};

const bend = (g, s) => {
  g.lineWidth = s * 0.085;
  g.beginPath();
  g.moveTo(s * 0.56, s * 0.81);
  g.lineTo(s * 0.56, s * 0.68);
  g.quadraticCurveTo(s * 0.56, s * 0.55, s * 0.44, s * 0.53);
  g.stroke();
  g.beginPath();
  g.moveTo(s * 0.33, s * 0.52);
  g.lineTo(s * 0.48, s * 0.43);
  g.lineTo(s * 0.47, s * 0.62);
  g.fill();
};

const chippings = (g, s) => {
  // a car's tail at the left, throwing stones back and up
  g.fillRect(s * 0.19, s * 0.64, s * 0.2, s * 0.055);
  g.fillRect(s * 0.22, s * 0.71, s * 0.22, s * 0.055);
  g.beginPath();
  g.arc(s * 0.38, s * 0.775, s * 0.038, 0, Math.PI * 2);
  g.fill();
  for (const [x, y, r] of [[0.5, 0.75, 0.034], [0.57, 0.66, 0.04], [0.5, 0.58, 0.028], [0.62, 0.75, 0.03],
    [0.68, 0.68, 0.026], [0.56, 0.5, 0.024], [0.49, 0.67, 0.02], [0.72, 0.77, 0.022], [0.46, 0.48, 0.018]]) {
    g.beginPath();
    g.moveTo(s * (x - r), s * y);
    g.lineTo(s * x, s * (y - r * 1.2));
    g.lineTo(s * (x + r * 1.1), s * (y - r * 0.2));
    g.lineTo(s * (x + r * 0.2), s * (y + r));
    g.fill();
  }
};

export function drawSignAtlas(gl, texture) {
  const size = ATLAS.size, canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d');
  g.fillStyle = WHITE;
  g.fillRect(0, 0, size, size);
  const cell = size / 4;
  triangleSign(g, 0, 0, cell, bump);
  triangleSign(g, cell, 0, cell, bend);
  triangleSign(g, cell * 2, 0, cell, chippings);

  // the village sign: a mark, the name, a red strip. The cell is stretched over a board 4.3 times as
  // wide as it is high, so draw in a frame that shape
  g.save();
  g.translate(0, cell);
  g.scale(size / 1100, cell / 256);
  g.fillStyle = WHITE;
  g.fillRect(0, 0, 1100, 256);
  g.fillStyle = BLACK;
  g.fillRect(70, 62, 130, 34);
  g.fillRect(112, 90, 46, 74);
  g.fillRect(96, 160, 78, 24);
  g.font = 'bold 168px "Helvetica Neue", Arial, sans-serif';
  g.textBaseline = 'middle';
  g.fillText('ROWEK', 260, 120, 770);
  g.fillStyle = RED;
  g.fillRect(0, 222, 1100, 34);
  g.restore();

  // advertising boards
  const ads = [['#c62a1d', WHITE, 'GLINA'], ['#e3b21a', BLACK, 'KOLEINA'], ['#c62a1d', WHITE, 'ROWEK'], ['#e3b21a', BLACK, 'GLINA']];
  for (let k = 0; k < ads.length; k++) {
    const [bg, fg, word] = ads[k], x = k * cell, y = cell * 2;
    g.fillStyle = bg;
    g.fillRect(x, y, cell, cell);
    g.fillStyle = fg;
    g.fillRect(x + 12, y + 30, cell - 24, 10);
    g.fillRect(x + 12, y + cell - 40, cell - 24, 10);
    g.font = 'bold 62px "Helvetica Neue", Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(word, x + cell / 2, y + cell / 2, cell - 26);
  }

  gl.activeTexture(gl.TEXTURE15);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.bindTexture(gl.TEXTURE_2D, null);
}
