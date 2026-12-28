// The game loop: owns balance and gameData, moves the world, asks the board to draw it.
// Query parameters: ?shot=A1  ?s=800&v=15  ?tex=3  plus seed, rs, frames, hide=a,b, perf=1
import { balance, validate } from './balance.js';
import { allocateGameData } from './gameData.js';
import { bakeSome, beginWorld, tick, warp } from './logic/logic.js';
import { tickMood } from './logic/mood.js';
import { findShotAnchor, poseChase, poseShot, shotLights } from './logic/shotCam.js';
import { shots } from './shots.js';
import { initBoard, renderBoard, resizeBoard, showTexture } from './board/board.js';
import { collect, perfReport } from './board/perf.js';

const STEP = 1 / 60;
const WARMUP = 120; // ticks simulated before a ?s= capture

const params = new URLSearchParams(location.search);
const num = (name, fallback) => (params.has(name) ? Number(params.get(name)) : fallback);
const shot = shots[params.get('shot')] ?? null;
const startAt = num('s', -1);
const speed = num('v', 14);
const capture = shot !== null || startAt >= 0;
const frames = num('frames', 40);
const renderScale = num('rs', 1);
const canvas = document.getElementById('view');
const loading = document.getElementById('loading');

const gd = {};
let board = null, last = 0, n = 0, s = 0, settle = 6, cpuSum = 0, cpuCount = 0;

function resize() {
  resizeBoard(board, window.innerWidth, window.innerHeight, capture ? 1 : Math.min(window.devicePixelRatio || 1, 2), renderScale);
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

function captureFrame() {
  const start = performance.now();
  if (shot) {
    const t = (n - (frames - 1)) * STEP;
    gd.time = 20 + n * STEP;
    poseShot(gd, balance, shot, t);
    tickMood(gd, balance, n === 0 ? 0 : STEP);
    shotLights(gd, shot);
  } else {
    s += speed * STEP;
    poseChase(gd, balance, s, speed);
    tick(gd, balance, STEP);
    tickMood(gd, balance, STEP);
  }
  renderBoard(board, gd, balance, n === 0 ? 0 : STEP);
  if (n > 10) { cpuSum += performance.now() - start; cpuCount++; }
  if (++n < frames) requestAnimationFrame(captureFrame);
  else requestAnimationFrame(finish);
}

// Free running: a chase view gliding along the endless road.
function driveFrame(now) {
  const dt = Math.min((now - last) / 1000, 0.033);
  last = now;
  s += speed * dt;
  poseChase(gd, balance, s, speed);
  tick(gd, balance, dt);
  tickMood(gd, balance, dt);
  renderBoard(board, gd, balance, dt);
  requestAnimationFrame(driveFrame);
}

function bakeFrame() {
  const done = bakeSome(gd, balance, 40, () => performance.now());
  loading.textContent = `Loading ${Math.round(done * 100)}%`;
  if (done < 1) {
    requestAnimationFrame(bakeFrame);
    return;
  }
  loading.remove();
  board.terrain.full = true;
  s = gd.carS;
  last = performance.now();
  requestAnimationFrame(driveFrame);
}

function start() {
  if (shot) {
    findShotAnchor(gd, balance, shot);
    loading.remove();
    requestAnimationFrame(captureFrame);
  } else if (startAt >= 0) {
    beginWorld(gd, balance);
    warp(gd, balance, Math.max(20, startAt - speed * WARMUP * STEP));
    s = gd.carS;
    for (let i = 0; i < WARMUP; i++) {
      s += speed * STEP;
      poseChase(gd, balance, s, speed);
      tick(gd, balance, STEP);
      tickMood(gd, balance, STEP);
    }
    loading.remove();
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
  board = await initBoard(canvas, gd, balance, { perf: params.has('perf'), hide });
  resize();
  window.addEventListener('resize', resize);
  if (params.has('tex')) {
    loading.remove();
    showTexture(board, num('tex', 0));
    window.__ready = true;
    return;
  }
  loading.textContent = 'Building the road';
  setTimeout(start, 0);
}

main().catch((e) => {
  loading.textContent = e.message;
  window.__failed = e.message;
  console.error(e);
});
