// The pause menu as data in gd: which row has the focus and what a press does to it. The board draws
// the rows and stages moves and clicks; the rows that start something raise the same input counters as
// their keys, so there is one path for each action.
import {
  CAM_COUNT, MI_AUTOPILOT, MI_CAMERA, MI_COUNT, MI_FILM, MI_FPS, MI_HUD, MI_NEW_WORLD, MI_QUALITY, MI_RECORD, MI_RESET,
  MI_RESUME, MI_SEED, MI_SOUND, MI_VOLUME, QUALITY_COUNT,
} from '../enums.js';

// A world number out of anything typed or put in the address: whole and in range, NaN if it is no number.
export function worldNumber(balance, value) {
  return Number.isFinite(value) ? Math.min(balance.ui.maxSeed, Math.max(0, Math.floor(value))) : NaN;
}

export function menuMove(gd, dir) {
  const step = dir < 0 ? -1 : 1;
  for (let n = Math.abs(dir) % MI_COUNT; n > 0; n--) {
    do gd.menuFocus = (gd.menuFocus + step + MI_COUNT) % MI_COUNT;
    while (gd.menuHidden & (1 << gd.menuFocus)); // rows that are not offered are stepped over
  }
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

// Puts row `item` to `value` (the option index, or the volume). Returns nothing: gd holds the result.
export function menuSet(gd, item, value) {
  if (item === MI_CAMERA) {
    const next = ((value % CAM_COUNT) + CAM_COUNT) % CAM_COUNT;
    if (next !== gd.camMode) gd.inCamera += (next - gd.camMode + CAM_COUNT) % CAM_COUNT;
  } else if (item === MI_AUTOPILOT) {
    if ((value ? 1 : 0) !== gd.autopilot) gd.inAutopilot++;
  } else if (item === MI_QUALITY) {
    gd.quality = Math.max(0, Math.min(QUALITY_COUNT - 1, value));
  } else if (item === MI_VOLUME) {
    gd.volume = Math.round(clamp01(value) * 100) / 100;
    if (gd.muted && gd.volume > 0) gd.inMute++;
  } else if (item === MI_SOUND) {
    // option 0 is On
    if ((value ? 1 : 0) !== gd.muted) gd.inMute++;
  } else if (item === MI_HUD) {
    if ((value ? 1 : 0) !== gd.showHud) gd.inHide++;
  } else if (item === MI_FPS) {
    gd.showFps = value ? 1 : 0;
  } else if (item === MI_SEED) {
    // the number in the box; nothing happens until it is chosen
    if (Number.isFinite(value)) gd.seedDraft = Math.max(0, Math.floor(value));
  }
}

// Left and right on the focused row.
export function menuAdjust(gd, balance, dir) {
  const item = gd.menuFocus;
  if (item === MI_CAMERA) menuSet(gd, item, gd.camMode + dir);
  else if (item === MI_AUTOPILOT) menuSet(gd, item, dir > 0 ? 1 : 0);
  else if (item === MI_QUALITY) menuSet(gd, item, gd.quality + dir);
  else if (item === MI_VOLUME) menuSet(gd, item, gd.volume + dir * balance.ui.volumeStep);
  else if (item === MI_SOUND) menuSet(gd, item, dir > 0 ? 1 : 0);
  else if (item === MI_HUD) menuSet(gd, item, dir > 0 ? 1 : 0);
  else if (item === MI_FPS) menuSet(gd, item, dir > 0 ? 1 : 0);
  else if (item === MI_SEED) menuSet(gd, item, Math.min(balance.ui.maxSeed, gd.seedDraft + dir));
}

// Enter, the A button or a click on an action row.
export function menuActivate(gd) {
  const item = gd.menuFocus;
  if (item === MI_RESUME) gd.paused = 0;
  else if (item === MI_CAMERA) menuSet(gd, item, gd.camMode + 1);
  else if (item === MI_AUTOPILOT) menuSet(gd, item, gd.autopilot ^ 1);
  else if (item === MI_QUALITY) menuSet(gd, item, (gd.quality + 1) % QUALITY_COUNT);
  else if (item === MI_VOLUME) menuSet(gd, item, gd.volume >= 1 ? 0 : gd.volume + 0.1);
  else if (item === MI_SOUND) menuSet(gd, item, gd.muted ^ 1);
  else if (item === MI_HUD) menuSet(gd, item, gd.showHud ^ 1);
  else if (item === MI_FPS) menuSet(gd, item, gd.showFps ^ 1);
  // MI_FULLSCREEN has no entry: a browser only allows it from inside the click or key press itself,
  // so board/input.js and board/ui.js do it there
  else if (item === MI_SEED) gd.inSeed = gd.seedDraft;
  else if (item === MI_NEW_WORLD) gd.inSeed = -2;
  else if (item === MI_FILM) { gd.paused = 0; gd.inFilm++; }
  else if (item === MI_RECORD) { gd.paused = 0; gd.inRecord++; }
  else if (item === MI_RESET) { gd.paused = 0; gd.inReset++; }
}
