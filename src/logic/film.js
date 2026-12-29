// Film mode: the mockup replayed shot for shot from the solved tracks in balance.film. No physics:
// the tracks drive the car and camera directly, events by frame drive lights, lightning and splashes,
// and particles and birds simulate on top. Everything is a function of the film time, so a seek and a
// straight playback show the same picture.
import {
  FEV_BOLT, FEV_BRAKE, FEV_FLAME, FEV_FLASH, FEV_HEAD, FEV_RAIN, FEV_SPLASH, FILM_BAKING, FILM_PLAY, MP_FOG_BASE,
  MP_HEADLIGHTS, MP_MIST_TOP, MP_WET,
} from '../enums.js';
import { initNoise } from './rng.js';
import { ensureRoad, resetRoad } from './roadgen.js';
import { sampleAtS } from './samples.js';
import { trackQueryFull } from './road.js';
import { bakeItems, bakeSome, placeRoad, tickStream } from './stream.js';
import { tickPaint } from './paint.js';
import { allReady, coverView, covers, loadShot, planShot, prepShot, saveDrive, streamCached } from './filmCache.js';
import { allocateFilmCache } from '../gameData.js';
import { locateCar, spinWheels } from './car.js';
import { setDrift, setSunPatch } from './mood.js';
import { addRidge, addShotVeg, emitProps } from './place.js';
import { resetParticles, tickParticles } from './particles.js';
import { flapBirds } from './birds.js';

const DEG = Math.PI / 180;
export const KEY_STRIDE = 13; // cam x y z yaw pitch roll vfov, car x y z yaw pitch roll
export const MOTION_STRIDE = 3; // car speed and sideways speed m/s, yaw rate rad/s
const EVENT_STRIDE = 5;

function noClock() {
  return 0;
}

export function filmShotOf(film, frame) {
  let i = film.shots.length - 1;
  while (i > 0 && film.shots[i].first > frame) i--;
  return i;
}

// Index of the source (24 fps) key shown on a film frame; a repeated frame shows the one before.
export function sourceIndex(shot, frame) {
  let k = frame - shot.first;
  const d = shot.duplicates;
  for (let i = 0; i < d.length; i++) if (d[i] <= frame) k--;
  return k;
}

// The first film frame showing source key k.
export function frameOfSource(shot, k) {
  let f = shot.first + k;
  const d = shot.duplicates;
  for (let i = 0; i < d.length; i++) if (d[i] <= f) f++;
  return Math.min(f, shot.first + shot.frames - 1);
}

// The 13 track values at source time u (keys), extrapolating positions beyond either end. Angles
// hold at the ends. Writes into out.
export function samplePose(shot, u, out) {
  const keys = shot.keys, n = keys.length / KEY_STRIDE;
  let i = Math.floor(u);
  i = i < 0 ? 0 : i > n - 2 ? n - 2 : i;
  const t = u - i, held = t < 0 ? 0 : t > 1 ? 1 : t;
  const a = i * KEY_STRIDE, b = a + KEY_STRIDE;
  for (let c = 0; c < KEY_STRIDE; c++) {
    const linear = c < 3 || (c >= 7 && c < 10);
    out[c] = keys[a + c] + (keys[b + c] - keys[a + c]) * (linear ? t : held);
  }
  if (u < 0) {
    // run backwards at the speed of the first few keys, which is steadier than the first pair
    const m = Math.min(6, n - 1);
    for (let c = 0; c < KEY_STRIDE; c++) {
      if (c < 3 || (c >= 7 && c < 10)) out[c] = keys[c] + ((keys[m * KEY_STRIDE + c] - keys[c]) / m) * u;
    }
  }
}

// Road and anchor frame of a shot, mood and bolt; the terrain window is left to be baked.
export function setupShot(gd, balance, index) {
  const shot = balance.film.shots[index], mask = balance.road.instCap - 1;
  initNoise(gd, balance.terrainSeed);
  resetRoad(gd, balance);
  let slot = -1;
  while (slot < 0) {
    for (let id = Math.max(0, gd.instHead - balance.road.instCap); id < gd.finalInst && slot < 0; id++) {
      if (gd.instRecipe[id & mask] === shot.recipe) slot = id & mask;
    }
    if (slot < 0) ensureRoad(gd, balance, gd.finalZ - 200);
  }
  // the shot frame sits at a fixed point of the recipe: [x, road height, z, yaw] in recipe coordinates
  const frame = gd.instHeading[slot], sin = Math.sin(frame), cos = Math.cos(frame);
  const [ax, ay, az, yaw] = shot.at;
  const x = gd.instAnchorX[slot] + cos * ax + sin * az, z = gd.instAnchorZ[slot] + sin * ax - cos * az;
  trackQueryFull(gd, balance, x, z);
  const s = gd.qS;
  placeRoad(gd, balance, s);
  sampleAtS(gd, balance, s);
  gd.filmAnchorX = x;
  gd.filmAnchorZ = z;
  gd.filmAnchorH = frame + yaw * DEG;
  gd.filmAnchorY = ay + gd.instY[slot] + balance.road.crown;
  gd.filmShot = index;
  // distant scenery that only this camera looks at: heights as a recipe's, about the anchor's ground
  const far = shot.ranges, lift = gd.instY[slot], c = Math.cos(frame), n = Math.sin(frame);
  const ox = gd.instAnchorX[slot], oz = gd.instAnchorZ[slot];
  for (let k = 0; far && k < far.length; k++) {
    const [x0, z0, h0, x1, z1, h1, width] = far[k];
    addRidge(gd, balance, ox + c * x0 + n * z0, oz + n * x0 - c * z0, h0 + lift,
      ox + c * x1 + n * z1, oz + n * x1 - c * z1, h1 + lift, width);
  }
  addShotVeg(gd, balance, shot, ox, oz, c, n);
  gd.cutCount++;
  setMood(gd, balance, shot);
  setBolt(gd, shot);
  gd.filmState = FILM_BAKING;
}

function setMood(gd, balance, shot) {
  const env = gd.env;
  env.set(balance.filmMoods[shot.mood]);
  gd.envRefY = gd.filmAnchorY + shot.keys[8];
  env[MP_FOG_BASE] += gd.envRefY;
  env[MP_MIST_TOP] += gd.envRefY;
  gd.wetness = env[MP_WET];
  gd.mood.fill(0);
  gd.mood[shot.mood] = 1;
  gd.sunAz = gd.filmAnchorH + shot.sunAz * DEG;
  gd.sunDim = 1;
}

// Shot-local point to world.
function toWorld(gd, out, at, x, y, z) {
  const s = Math.sin(gd.filmAnchorH), c = Math.cos(gd.filmAnchorH);
  out[at] = gd.filmAnchorX + c * x + s * z;
  out[at + 1] = gd.filmAnchorY + y;
  out[at + 2] = gd.filmAnchorZ + s * x - c * z;
}

function setBolt(gd, shot) {
  const b = shot.bolt, n = b.length / 3;
  let at = 0;
  for (let i = 0; i + 1 < n; i++) {
    for (let e = 0; e < 2; e++) {
      const k = (i + e) * 3;
      toWorld(gd, gd.boltPts, at * 3, b[k], b[k + 1], b[k + 2]);
      gd.boltW[at] = 1;
      at++;
    }
  }
  gd.boltCount = 0;
  gd.boltAlpha = 0;
}

function events(gd, shot, frame) {
  const ev = shot.events, ch = gd.filmCh;
  ch.fill(0);
  for (let i = 0; i < ev.length; i += EVENT_STRIDE) {
    if (frame < ev[i + 1] || frame > ev[i + 2]) continue;
    const span = ev[i + 2] - ev[i + 1];
    const value = ev[i + 3] + (ev[i + 4] - ev[i + 3]) * (span > 0 ? (frame - ev[i + 1]) / span : 0);
    if (value > ch[ev[i]]) ch[ev[i]] = value;
  }
}

function placeBirds(gd, shot, at) {
  const b = shot.birds;
  if (!b || at < b.from) { gd.birdCount = 0; return; }
  const keys = b.frames;
  let j = 0;
  while (j < keys.length - 2 && at >= keys[j + 1]) j++;
  const t = (at - keys[j]) / (keys[j + 1] - keys[j]);
  gd.birdCount = at < b.lateFrom ? b.early : b.n;
  const s = Math.sin(gd.filmAnchorH), c = Math.cos(gd.filmAnchorH);
  for (let i = 0; i < gd.birdCount; i++) {
    const p = (j * b.n + i) * 3, q = p + b.n * 3;
    const x = b.pos[p] + (b.pos[q] - b.pos[p]) * t;
    const z = b.pos[p + 2] + (b.pos[q + 2] - b.pos[p + 2]) * t;
    gd.birdX[i] = gd.filmAnchorX + c * x + s * z;
    gd.birdY[i] = gd.filmAnchorY + b.pos[p + 1] + (b.pos[q + 1] - b.pos[p + 1]) * t;
    gd.birdZ[i] = gd.filmAnchorZ + s * x - c * z;
  }
}

function patch(gd, shot, frame) {
  const p = shot.patch;
  if (!p.length) { setSunPatch(gd, 0, 0, 1, 0); return; }
  let i = 0;
  while (i < p.length - 2 && frame >= p[i + 1][0]) i++;
  const a = p[i], b = p[Math.min(i + 1, p.length - 1)];
  const t = b[0] > a[0] ? Math.max(0, Math.min(1, (frame - a[0]) / (b[0] - a[0]))) : 0;
  const x = a[1] + (b[1] - a[1]) * t, z = a[2] + (b[2] - a[2]) * t;
  const s = Math.sin(gd.filmAnchorH), c = Math.cos(gd.filmAnchorH);
  setSunPatch(gd, gd.filmAnchorX + c * x + s * z, gd.filmAnchorZ + s * x - c * z, a[3], a[4]);
}

// Sets everything for `local` seconds into the current shot and simulates dt of weather.
function advance(gd, balance, dt, local) {
  const film = balance.film, shot = film.shots[gd.filmShot];
  const n = shot.keys.length / KEY_STRIDE;
  // Frame-exact shows video frame `shown` as the video has it: where the video repeats a frame, the
  // key before it is held. The lead-in before the shot always runs smoothly, for the spray.
  const exact = gd.filmExact && local >= 0;
  const shown = exact ? Math.min(shot.frames - 1, Math.floor(local * film.fps + 1e-6)) : 0;
  const u = exact ? sourceIndex(shot, shot.first + shown) : local * film.sourceFps;
  const k = Math.max(0, Math.min(n - 1, Math.floor(u + 1e-6)));
  const frame = exact ? shot.first + shown : frameOfSource(shot, k);
  gd.filmFrame = frame;
  gd.time = balance.filmMode.timeBase + (shot.first - 1) / film.fps + local;
  events(gd, shot, frame);
  gd.rainFall = gd.filmCh[FEV_RAIN];
  setDrift(gd, gd.time);

  const pose = gd.filmPose;
  samplePose(shot, u, pose);
  const H = gd.filmAnchorH, sh = Math.sin(H), ch = Math.cos(H);
  gd.camX = gd.filmAnchorX + ch * pose[0] + sh * pose[2];
  gd.camY = gd.filmAnchorY + pose[1];
  gd.camZ = gd.filmAnchorZ + sh * pose[0] - ch * pose[2];
  gd.camYaw = H + pose[3] * DEG;
  gd.camPitch = pose[4] * DEG;
  gd.camRoll = pose[5] * DEG;
  gd.camFov = pose[6] * DEG;
  gd.carX = gd.filmAnchorX + ch * pose[7] + sh * pose[9];
  gd.carY = gd.filmAnchorY + pose[8];
  gd.carZ = gd.filmAnchorZ + sh * pose[7] - ch * pose[9];
  gd.carHeading = H + pose[10] * DEG;
  // the keys hold the attitude of the wheels on the road; the lean holds what the body did on top
  const lean = shot.lean, li = Math.max(0, Math.min(n - 2, Math.floor(u))), lt = Math.max(0, Math.min(1, u - li));
  gd.susPitch = (lean[li * 2] + (lean[li * 2 + 2] - lean[li * 2]) * lt) * DEG;
  gd.susRoll = (lean[li * 2 + 1] + (lean[li * 2 + 3] - lean[li * 2 + 1]) * lt) * DEG;
  gd.carPitch = pose[11] * DEG + gd.susPitch;
  gd.carRoll = pose[12] * DEG + gd.susRoll;

  // motion, smoothed when the film data was built: single key differences of the solve twitch
  const i = Math.max(0, Math.min(n - 2, Math.floor(u))), t = Math.max(0, Math.min(1, u - i));
  const m = shot.motion, a = i * MOTION_STRIDE, b = a + MOTION_STRIDE;
  gd.carSpeed = m[a] + (m[b] - m[a]) * t;
  gd.carLatV = m[a + 1] + (m[b + 1] - m[a + 1]) * t;
  gd.carYawRate = m[a + 2] + (m[b + 2] - m[a + 2]) * t;
  gd.carSteer = Math.atan(((balance.car.cgFront + balance.car.cgRear) * gd.carYawRate) / Math.max(3, gd.carSpeed));
  gd.carBrake = gd.filmCh[FEV_BRAKE];
  gd.carThrottle = gd.carBrake > 0.3 ? 0 : 0.7;
  // no gearbox runs in the film: each shot is heard in one gear, its revs from the car's speed
  const c = balance.car, gear = balance.sound.filmGear[gd.filmShot];
  gd.carGear = gear;
  gd.carRpm = Math.max(c.idleRpm, (Math.max(0, gd.carSpeed) / c.gearTop[gear - 1]) * c.redRpm);
  gd.carOdo += Math.abs(gd.carSpeed) * dt;
  if (gd.filmCh[FEV_FLAME] > 0 && gd.flame === 0 && dt > 0) gd.popCount++;
  gd.flame = gd.filmCh[FEV_FLAME];
  if (gd.filmCh[FEV_SPLASH] > 0 && gd.lastDeep === 0 && dt > 0) gd.splashCount++;
  gd.lastDeep = gd.filmCh[FEV_SPLASH] > 0 ? 1 : 0;

  const lit = gd.flash;
  gd.flash = gd.filmCh[FEV_FLASH];
  gd.boltAlpha = gd.filmCh[FEV_BOLT];
  gd.boltCount = gd.boltAlpha > 0 ? Math.max(0, (shot.bolt.length / 3 - 1) * 2) : 0;
  if (lit === 0 && gd.flash > 0.5 && dt > 0) {
    gd.strikeCount++;
    gd.thunderT = balance.sound.filmThunder[gd.filmShot];
  }
  gd.env[MP_HEADLIGHTS] = gd.filmCh[FEV_HEAD];
  patch(gd, shot, frame);

  // the road under the car, for the renderer's near window; the film car need not be on it
  locateCar(gd, balance);
  gd.carOffroad = 0;
  gd.carScrape = 0;
  gd.wheelWater.fill(balance.filmMode.wetSpray);
  gd.wheelY.fill(0);
  spinWheels(gd, balance, dt);
  placeBirds(gd, shot, exact ? frameOfSource(shot, k) : shot.first + local * film.fps);
  flapBirds(gd, balance);
  tickParticles(gd, balance, dt);
}

function resetSim(gd) {
  resetParticles(gd);
  gd.wheelSpin.fill(0);
  gd.wheelSlip.fill(0);
  gd.carOdo = 0;
  gd.carHandbrake = 0;
  gd.carShift = 0;
  gd.flash = 0;
  gd.flame = 0;
  gd.lastDeep = 0;
  gd.birdCount = 0;
}

// Runs the weather up to `local` seconds into the shot, so the spray trail already exists there.
function preroll(gd, balance, local) {
  const m = balance.filmMode, steps = Math.round(m.preroll / m.step);
  resetSim(gd);
  for (let k = 0; k <= steps; k++) advance(gd, balance, k === 0 ? 0 : m.step, local - (steps - k) * m.step);
}

function shotStart(film, index) {
  return (film.shots[index].first - 1) / film.fps;
}

function enter(gd, balance) {
  // where to come back to; with no drive yet (the film was opened directly) it is the start, self-driving
  if (!gd.filmActive) {
    gd.gameSeed = gd.seed;
    const driving = gd.carS > 0;
    gd.gameS = driving ? gd.carS : gd.resumeS;
    gd.gameAutopilot = driving ? gd.autopilot : 1;
    // stopping a film opened directly comes to the title, so the autopilot's drive is not taken for the player's
    if (!driving) gd.titleOn = 1;
  }
  gd.filmActive = 1;
  gd.seed = balance.defaultSeed; // the film is the same whatever world the player drives
  gd.autopilot = 0;
}

// Starts playback at the top of a shot's first frame (or anywhere). Ticks then prepare the cache (the
// first time, or for a picture of another shape) and show the frame.
export function startFilm(gd, balance, frame = 1) {
  // first of all, while the window still holds the drive: keep it for the way back
  gd.filmCache ??= allocateFilmCache(balance);
  if (!gd.filmActive) saveDrive(gd, balance);
  enter(gd, balance);
  const film = balance.film;
  gd.filmTime = (frame - 1) / film.fps;
  gd.filmFrame = frame;
  // left to tickFilm, even when all is ready: the tick a film starts on must not move it on as well
  gd.filmShot = filmShotOf(film, frame);
  gd.filmCached = -1;
  gd.filmPrep = -1;
  gd.filmState = FILM_BAKING;
}

// Moves to shot `index`, whose time gd.filmTime already holds: from the cache, or after preparing it.
function cut(gd, balance, index) {
  gd.filmCache ??= allocateFilmCache(balance);
  const c = gd.filmCache;
  gd.filmShot = index;
  gd.filmNext = index;
  if (!covers(c, gd) || !allReady(c)) {
    if (!covers(c, gd)) coverView(c, gd, balance);
    gd.filmPrep = c.ready.indexOf(0);
    gd.filmPrepAt = -1;
    gd.bakeProgress = 0;
    gd.filmState = FILM_BAKING;
    return;
  }
  setupShot(gd, balance, index);
  if (loadShot(gd, balance, index) === 0) show(gd, balance);
  // what the cache could not hold is baked by the ticks that follow
  else gd.bakeProgress = 0;
}

// The window is filled: run the weather up to the film's time and play.
function show(gd, balance) {
  emitProps(gd, balance);
  tickPaint(gd, balance);
  preroll(gd, balance, gd.filmTime - shotStart(balance.film, gd.filmShot));
  gd.filmState = FILM_PLAY;
}

// One tick of preparing: a shot's road and list if it has none yet, and some of its blocks.
function prepare(gd, balance) {
  const c = gd.filmCache, shots = balance.film.shots.length, k = gd.filmPrep;
  let budget = balance.filmMode.prepPerTick;
  if (gd.filmPrepAt < 0) {
    setupShot(gd, balance, k);
    planShot(c, gd, balance, k);
    gd.filmPrepAt = 0;
    budget /= 2; // the road and the list took the other half
  }
  const done = prepShot(gd, balance, k, budget);
  gd.bakeProgress = (k + done) / shots;
  if (done < 1) return;
  c.ready[k] = 1;
  gd.filmPrep = c.ready.indexOf(0);
  gd.filmPrepAt = -1;
  if (gd.filmPrep < 0) cut(gd, balance, gd.filmNext);
}

export function tickFilm(gd, balance, dt) {
  const film = balance.film;
  let index = gd.filmShot;
  if (gd.filmState === FILM_BAKING) {
    // the frame counter waits for the world
    if (gd.filmPrep >= 0) prepare(gd, balance);
    else if (gd.filmCached < 0) cut(gd, balance, index);
    else if (bakeItems(gd, balance, balance.filmMode.bakePerTick) >= 1) show(gd, balance);
    return;
  }
  // a picture turned or stretched further than was allowed for would show the blocks left out: the film
  // is prepared again, and goes on from here
  if (gd.filmCached >= 0 && !covers(gd.filmCache, gd)) {
    cut(gd, balance, index);
    return;
  }
  gd.filmTime += dt;
  const local = gd.filmTime - shotStart(film, index);
  if (local >= film.shots[index].frames / film.fps - 1e-9) {
    index = (index + 1) % film.shots.length;
    if (index === 0) {
      gd.filmLoops++;
      if (gd.filmOnce) return; // played through: tick() stops it, so there is no shot to load
    }
    gd.filmTime = shotStart(film, index);
    cut(gd, balance, index);
    return;
  }
  advance(gd, balance, dt, local);
  if (gd.filmCached >= 0) streamCached(gd, balance);
  else tickStream(gd, balance);
}

// For the offline export: the current shot at exactly `local` seconds (negative runs up to the cut),
// with dt of weather. The world must be baked (filmSeek).
export function stepFilm(gd, balance, local, dt) {
  gd.filmTime = shotStart(balance.film, gd.filmShot) + local;
  advance(gd, balance, dt, local);
  tickStream(gd, balance);
}

// Shows film frame `frame` (1-based), or `lead` seconds before it, with the world baked and the
// weather run in. Heavy (load time).
export function filmSeek(gd, balance, frame, lead = 0) {
  enter(gd, balance);
  const film = balance.film;
  const f = Math.max(1, Math.min(film.frames, Math.round(frame)));
  const index = filmShotOf(film, f), shot = film.shots[index];
  gd.filmPrep = -1;
  setupShot(gd, balance, index);
  bakeSome(gd, balance, Infinity, noClock);
  const local = (gd.filmExact ? (f - shot.first) / film.fps : sourceIndex(shot, f) / film.sourceFps) - lead;
  preroll(gd, balance, local);
  gd.filmTime = shotStart(film, index) + local;
  if (lead === 0) gd.filmFrame = f;
  gd.filmState = FILM_PLAY;
}
