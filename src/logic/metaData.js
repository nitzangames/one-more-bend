// What is kept between visits: distances, where you were and the settings. Pure: text in, object out,
// and the copying of those values into and out of gd. board/storage.js does the localStorage.
import { CAM_CINEMATIC, CAM_COUNT, QUALITY_AUTO, QUALITY_COUNT } from '../enums.js';

export const META_VERSION = 1;

export function newMeta(balance) {
  return {
    v: META_VERSION,
    seed: balance.defaultSeed, s: balance.startS, // last world number and road position, m
    best: 0, total: 0,                            // furthest point reached and metres driven
    quality: QUALITY_AUTO, volume: 0.8, muted: 0, camera: CAM_CINEMATIC, hud: 0, fps: 0,
    readOnly: 0, // set for data from a newer version of the game: it must not be overwritten
  };
}

function number(v, lo, hi, fallback) {
  return typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : fallback;
}

function integer(v, lo, hi, fallback) {
  return Number.isInteger(v) && v >= lo && v <= hi ? v : fallback;
}

// Saved text (or null) to a complete, checked record. Anything unreadable or out of range falls back to
// the default for that value; nothing here throws.
export function readMeta(text, balance) {
  const meta = newMeta(balance);
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
    return meta;
  }
  if (!data || typeof data !== 'object' || !Number.isInteger(data.v) || data.v < 1) return meta;
  if (data.v > META_VERSION) {
    meta.readOnly = 1;
    return meta;
  }
  // a later version adds its upgrade from data.v here
  meta.seed = integer(data.seed, 0, balance.ui.maxSeed, meta.seed);
  // too far is brought back to the furthest the road is rebuilt to, not thrown away
  if (typeof data.s === 'number' && data.s >= balance.startS) meta.s = Math.min(data.s, balance.save.maxS);
  meta.best = number(data.best, 0, 1e9, 0);
  meta.total = number(data.total, 0, 1e9, 0);
  meta.quality = integer(data.quality, 0, QUALITY_COUNT - 1, meta.quality);
  meta.volume = number(data.volume, 0, 1, meta.volume);
  meta.muted = integer(data.muted, 0, 1, 0);
  meta.camera = integer(data.camera, 0, CAM_COUNT - 1, meta.camera);
  meta.hud = integer(data.hud, 0, 1, 0);
  meta.fps = integer(data.fps, 0, 1, 0);
  return meta;
}

export function writeMeta(meta) {
  const { readOnly, ...kept } = meta;
  return JSON.stringify(kept);
}

export function applyMeta(gd, meta) {
  gd.seed = meta.seed;
  gd.resumeS = meta.s;
  gd.bestM = meta.best;
  gd.totalM = meta.total;
  gd.quality = meta.quality;
  gd.volume = meta.volume;
  gd.muted = meta.muted;
  gd.camMode = meta.camera;
  gd.showHud = meta.hud;
  gd.showFps = meta.fps;
}

// Copies what gd holds into meta. The position is only taken from the player's own drive: not on the
// title screen, where the autopilot wanders, nor during the film or while a world is being built.
export function captureMeta(meta, gd) {
  meta.best = Math.round(gd.bestM);
  meta.total = Math.round(gd.totalM);
  meta.quality = gd.quality;
  meta.volume = Math.round(gd.volume * 100) / 100;
  meta.muted = gd.muted;
  meta.camera = gd.camMode;
  meta.hud = gd.showHud;
  meta.fps = gd.showFps;
  if (!gd.titleOn && !gd.filmActive && gd.filmState === 0 && !gd.roadPending) {
    meta.seed = gd.seed;
    meta.s = Math.round(gd.carS * 10) / 10;
  }
}
