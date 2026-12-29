// The game loop: owns balance and gameData, and each frame runs input, Logic.tick, Board.render.
// Query parameters: ?film=<1..419>|play  ?shot=A1  ?s=800&v=15  ?tex=3  plus seed, rs, frames,
// cam=cine|chase|hood, mood=dawn|..., hide=a,b (board/board.js, and fog, grade, whip), perf=1, bench=n, debug=1, proxy=1 (layout stand-ins), nosave=1,
// export=1 (tools/film.mjs drives the page), tier=0|1|2 (force a class of device, logic/device.js)
import { balance as full, validate } from './balance.js';
import { allocateGameData } from './gameData.js';
import { CAM_CHASE, CAM_CINEMATIC, CAM_HOOD, FILM_BAKING, TIER_FULL } from './enums.js';
import { forTier, pickTier } from './logic/device.js';
import { worldNumber } from './logic/menu.js';
import { bakeSome, beginWorld, filmSeek, openTitle, startAt, startFilm, startGame, tick } from './logic/logic.js';
import { studyMoods } from './logic/mood.js';
import { settleQuality, tickQuality } from './logic/quality.js';
import { SHOT_FRAMES } from './film.js';
import { orbitCamera } from './logic/camera.js';
import { canvasWillChange, initBoard, renderBoard, resizeBoard, showTexture } from './board/board.js';
import { createContext } from './board/gl.js';
import { createGuard, isTouch, readDevice } from './board/device.js';
import { showNotice } from './board/notice.js';
import { suspendAudio } from './board/audio.js';
import { platformOf } from './platform.js';
import { pollInput } from './board/input.js';
import { collect, perfReport } from './board/perf.js';
import { cutRecording } from './board/recorder.js';
import { createShell, frameShell } from './shell.js';
import { createExport } from './export.js';

const STEP = 1 / 60;
const MAX_DT = 1 / 20;
const WARMUP = 120; // ticks simulated before a ?s= capture
const MOODS = ['dawn', 'grey', 'storm', 'rain', 'sunrise']; // ?mood=, in the order of MOOD_*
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
const exporting = params.has('export');
const frames = num('frames', 40);
const fixedScale = params.has('rs') ? num('rs', 1) : 0; // ?rs= overrides the quality setting
const canvas = document.getElementById('view');
let loading = document.getElementById('loading');

const gd = {};
let balance = full; // the device's own once it is known (logic/device.js)
let guard = null, lost = false;
let board = null, shell = null, last = 0, n = 0, settle = 6, cpuSum = 0, cpuCount = 0, scale = 1;

function resize() {
  scale = fixedScale || (capture ? 1 : gd.renderScale);
  const dpr = capture ? 1 : Math.min(window.devicePixelRatio || 1, balance.render.maxDpr);
  gd.viewAspect = window.innerWidth / Math.max(1, window.innerHeight);
  // before the canvas changes: a recording cannot go on across a new picture size
  if (shell && canvasWillChange(board, window.innerWidth, window.innerHeight, dpr)) cutRecording(shell.recorder, 'resized');
  resizeBoard(board, window.innerWidth, window.innerHeight, dpr, scale);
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
  if (lost) return;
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
  if (lost) return;
  const elapsed = (now - last) / 1000, dt = Math.min(elapsed, MAX_DT);
  last = now;
  pollInput(shell.input, gd, dt);
  tick(gd, balance, dt);
  orbit();
  if (!fixedScale) {
    tickQuality(gd, balance, elapsed);
    if (gd.renderScale !== scale) resize();
  }
  // while a world bakes the last picture stays up
  if (gd.filmState !== FILM_BAKING) {
    loaded();
    renderBoard(board, gd, balance, dt);
  } else if (loading) loading.textContent = ''; // ?film=play: the film's own message has the percentage
  frameShell(shell, gd, balance, dt);
  if (window.__gd) window.__frames = (window.__frames || 0) + 1;
  requestAnimationFrame(playFrame);
}

function play() {
  guard.running();
  settleQuality(gd, balance);
  last = performance.now();
  requestAnimationFrame(playFrame);
}

function bakeFrame() {
  if (lost) return;
  const done = bakeSome(gd, balance, 40, () => performance.now());
  loading.textContent = `Loading ${Math.round(done * 100)}%`;
  if (done < 1) {
    requestAnimationFrame(bakeFrame);
    return;
  }
  loaded();
  startGame(gd, balance, gd.resumeS);
  openTitle(gd);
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
    beginWorld(gd, balance, gd.resumeS, true);
    requestAnimationFrame(bakeFrame);
  }
}

function contextLost(e) {
  e.preventDefault();
  lost = true;
  const low = guard.fail();
  gd.filmCache = null; // nothing will be drawn from it again
  if (shell) {
    cutRecording(shell.recorder, 'ended'); // what was recorded up to here is saved
    shell.ui.rec.hidden = true;
    suspendAudio(shell.audio, true);
  }
  showNotice(document, low
    ? 'The graphics were reset, often because the device ran short of memory. Reload to carry on; the game then starts with its lowest settings.'
    : 'The graphics were reset while the game was in the background. Reload to carry on.', true);
}

async function main() {
  const platform = platformOf(document);
  // a window a player signed in through only finishes signing in
  if (platform.harmony && window.__MANTICORE_AUTH_RETURN__) return;
  validate(full);
  const live = !capture && !exporting && !params.has('tex');
  guard = createGuard(window, live && !params.has('nosave'), full.version);
  canvas.addEventListener('webglcontextlost', contextLost);
  const gl = createContext(canvas, !isTouch(window));
  // the tools' pictures are always the full ones
  balance = forTier(full, num('tier', live ? pickTier({ ...readDevice(window, gl), failed: guard.failed }) : TIER_FULL));
  allocateGameData(gd, balance);
  const hide = new Set((params.get('hide') ?? '').split(','));
  if (hide.has('whip')) balance.render.looseWhip.fill(0);
  const only = MOODS.indexOf(params.get('mood'));
  if (only >= 0 || hide.has('fog') || hide.has('grade')) {
    const study = (moods) => studyMoods(moods, only, hide.has('fog'), hide.has('grade'));
    balance = { ...balance, moods: study(balance.moods), filmMoods: study(balance.filmMoods) };
  }
  board = await initBoard(canvas, gd, balance, { gl, perf: params.has('perf'), hide, proxy: params.has('proxy') });
  if (params.has('debug')) window.__gd = gd;
  if (exporting) {
    loaded();
    window.__makeExport = (opts) => createExport(board, gd, balance, opts);
    window.__ready = true;
    return;
  }
  if (live) shell = createShell(canvas, gd, balance, !params.has('nosave'), platform);
  // ?seed= picks a world; a saved drive only carries on in its own
  const asked = worldNumber(balance, params.get('seed') ? num('seed', NaN) : NaN);
  const seed = Number.isNaN(asked) ? gd.seed : asked;
  if (seed !== gd.seed) gd.resumeS = balance.startS;
  gd.seed = seed;
  resize();
  window.addEventListener('resize', resize);
  if (params.has('tex')) {
    loaded();
    showTexture(board, num('tex', 0));
    window.__ready = true;
    return;
  }
  loading.textContent = 'Building the road';
  setTimeout(start, 0);
}

main().catch((e) => {
  window.__failed = e.message;
  // e.plain: the device cannot run the game, and the message says so to the player
  if (e.plain) console.info(e.message);
  else {
    guard?.fail();
    console.error(e);
  }
  showNotice(document, e.plain ? e.message : 'The game could not start on this device. Reload to try again with the lowest settings.', !e.plain);
});
