// The game loop: owns balance and gameData, and each frame runs input, Logic.tick, Board.render.
// Query parameters: ?film=<1..419>|play  ?shot=A1  ?s=800&v=15  ?tex=3  plus seed, rs, frames,
// cam=cine|chase|hood, hide=a,b, perf=1, bench=n, debug=1, proxy=1 (layout stand-ins)
import { balance, validate } from './balance.js';
import { allocateGameData } from './gameData.js';
import { CAM_CHASE, CAM_CINEMATIC, CAM_HOOD, FILM_BAKING } from './enums.js';
import { bakeSome, beginWorld, filmSeek, startAt, startFilm, startGame, tick } from './logic/logic.js';
import { SHOT_FRAMES } from './film.js';
import { orbitCamera } from './logic/camera.js';
import { initBoard, renderBoard, resizeBoard, showTexture } from './board/board.js';
import { initInput, pollInput } from './board/input.js';
import { collect, perfReport } from './board/perf.js';

const STEP = 1 / 60;
const MAX_DT = 1 / 20;
const WARMUP = 120; // ticks simulated before a ?s= capture
const CAMERAS = { cine: CAM_CINEMATIC, chase: CAM_CHASE, hood: CAM_HOOD };

const params = new URLSearchParams(location.search);
const num = (name, fallback) => (params.has(name) ? Number(params.get(name)) : fallback);
// ?turntable=<deg>&dist=<m>&h=<m> looks at the car from any side, in the mood of the current shot
const orbitDeg = num('turntable', NaN), orbitDist = num('dist', 7), orbitH = num('h', 1.7);
const playFilm = params.get('film') === 'play';
const filmFrame = SHOT_FRAMES[params.get('shot')] ?? (playFilm ? 0 : num('film', 0));
const warpTo = num('s', -1);
const speed = num('v', 14);
const capture = filmFrame > 0 || warpTo >= 0;
const frames = num('frames', 40);
const renderScale = num('rs', 1);
const canvas = document.getElementById('view');
let loading = document.getElementById('loading');

const gd = {};
let board = null, input = null, last = 0, n = 0, settle = 6, cpuSum = 0, cpuCount = 0;

function resize() {
  resizeBoard(board, window.innerWidth, window.innerHeight, capture ? 1 : Math.min(window.devicePixelRatio || 1, 2), renderScale);
}

function loaded() {
  if (!loading) return;
  loading.remove();
  loading = null;
}

function finish() {
  if (settle-- > 0) {
    collect(board.gl, board.perf);
    requestAnimationFrame(finish);
    return;
  }
  const gl = board.gl;
  const err = gl.getError();
  if (err) console.error('GL error 0x' + err.toString(16));
  window.__perf = perfReport(board.perf);
  if (params.has('bench')) window.__perf.frame = bench(num('bench', 240) || 240);
  window.__perf.cpu = cpuCount ? +(cpuSum / cpuCount).toFixed(3) : 0;
  window.__ready = true;
}

// Real cost of a frame: draw many back to back and wait for the GPU once at the end. Timer queries
// split the frame into separate command buffers, so their sum reads high.
function bench(count) {
  const gl = board.gl, pixel = new Uint8Array(4);
  const on = board.perf.on;
  board.perf.on = false;
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
  const start = performance.now();
  for (let i = 0; i < count; i++) renderBoard(board, gd, balance, STEP);
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
  board.perf.on = on;
  return +((performance.now() - start) / count).toFixed(3);
}

function orbit() {
  if (!Number.isNaN(orbitDeg)) orbitCamera(gd, orbitDeg, orbitDist, orbitH);
}

// A fixed number of fixed steps, so the same query always draws the same picture.
function captureFrame() {
  const start = performance.now();
  const dt = n === 0 ? 0 : STEP;
  tick(gd, balance, dt);
  orbit();
  renderBoard(board, gd, balance, dt);
  if (n > 10) { cpuSum += performance.now() - start; cpuCount++; }
  if (++n < frames) requestAnimationFrame(captureFrame);
  else requestAnimationFrame(finish);
}

function playFrame(now) {
  const dt = Math.min((now - last) / 1000, MAX_DT);
  last = now;
  pollInput(input, gd);
  tick(gd, balance, dt);
  orbit();
  // while a world bakes the last picture stays up
  if (gd.filmState !== FILM_BAKING) {
    loaded();
    renderBoard(board, gd, balance, dt);
  }
  requestAnimationFrame(playFrame);
}

function play() {
  last = performance.now();
  requestAnimationFrame(playFrame);
}

function bakeFrame() {
  const done = bakeSome(gd, balance, 40, () => performance.now());
  loading.textContent = `Loading ${Math.round(done * 100)}%`;
  if (done < 1) {
    requestAnimationFrame(bakeFrame);
    return;
  }
  loaded();
  startGame(gd, balance);
  setCamera();
  play();
}

function setCamera() {
  if (params.has('cam')) gd.camMode = CAMERAS[params.get('cam')] ?? num('cam', CAM_CINEMATIC);
}

function start() {
  setCamera();
  if (filmFrame > 0) {
    // start early by the frames the capture will step through, to land exactly on the frame
    filmSeek(gd, balance, filmFrame, (frames - 1) * STEP);
    loaded();
    requestAnimationFrame(captureFrame);
  } else if (playFilm) {
    startFilm(gd, balance);
    play();
  } else if (warpTo >= 0) {
    beginWorld(gd, balance);
    startAt(gd, balance, Math.max(20, warpTo - speed * WARMUP * STEP), speed);
    for (let i = 0; i < WARMUP; i++) tick(gd, balance, STEP);
    loaded();
    requestAnimationFrame(captureFrame);
  } else {
    beginWorld(gd, balance);
    requestAnimationFrame(bakeFrame);
  }
}

async function main() {
  validate(balance);
  allocateGameData(gd, balance);
  gd.seed = num('seed', balance.defaultSeed);
  const hide = new Set((params.get('hide') ?? '').split(','));
  board = await initBoard(canvas, gd, balance, { perf: params.has('perf'), hide, proxy: params.has('proxy') });
  resize();
  window.addEventListener('resize', resize);
  if (params.has('debug')) window.__gd = gd;
  if (params.has('tex')) {
    loaded();
    showTexture(board, num('tex', 0));
    window.__ready = true;
    return;
  }
  if (!capture) input = initInput(window, canvas, gd);
  loading.textContent = 'Building the road';
  setTimeout(start, 0);
}

main().catch((e) => {
  if (loading) loading.textContent = e.message;
  window.__failed = e.message;
  console.error(e);
});
