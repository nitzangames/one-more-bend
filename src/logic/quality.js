// Picture quality: a fixed render scale per preset, or one that follows the frame time. Under auto it
// steps down as soon as frames run long, and tries a step up only after a good while; each step down
// bars the next step up for twice as long, so a machine on the edge does not pump. If even the lowest
// scale is no faster than where the descent began, pixels are not what holds the frame rate back (a
// browser saving power draws 30 a second whatever is drawn): full scale returns and stays a while.
import { FILM_OFF, QUALITY_AUTO } from '../enums.js';

function clearWindow(gd) {
  gd.qSum = 0;
  gd.qCount = 0;
}

// After a start, a resume or a resize: ignore the first frames, which pay for set-up.
export function settleQuality(gd, balance) {
  gd.qSettle = balance.quality.settle;
  gd.qGood = 0;
  clearWindow(gd);
}

// frame: seconds since the previous frame as the display showed it. Writes gd.renderScale.
export function tickQuality(gd, balance, frame) {
  const q = balance.quality;
  if (gd.quality !== QUALITY_AUTO) {
    gd.renderScale = q.preset[gd.quality];
    gd.qStep = q.steps.length - 1;
    gd.qHold = 0;
    gd.qBackoff = 0;
    gd.qFrom = 0;
    gd.qCapped = 0;
    settleQuality(gd, balance);
    return;
  }
  // the film keeps the scale it started with, so no shot changes sharpness half way
  if (gd.filmActive || gd.filmState !== FILM_OFF) {
    clearWindow(gd);
    return;
  }
  gd.renderScale = q.steps[gd.qStep];
  if (gd.paused || !(frame > 0) || frame > q.maxFrame) return;
  if (gd.qSettle > 0) {
    gd.qSettle -= frame;
    return;
  }
  if (gd.qHold > 0) gd.qHold -= frame;
  if (gd.qCapped > 0) {
    gd.qCapped -= frame;
    return;
  }
  gd.qSum += frame;
  gd.qCount++;
  if (gd.qSum < q.window) return;
  const mean = gd.qSum / gd.qCount, window = gd.qSum, tried = gd.qTried;
  clearWindow(gd);
  gd.qTried = 0;
  if (mean <= q.downAbove) gd.qFrom = 0;
  if (mean > q.downAbove) {
    gd.qGood = 0;
    if (gd.qStep === 0) {
      if (gd.qFrom > 0 && mean > 0.95 * gd.qFrom) {
        gd.qStep = q.steps.length - 1;
        gd.renderScale = q.steps[gd.qStep];
        gd.qCapped = q.holdMax;
        gd.qFrom = 0;
      }
      return;
    }
    if (gd.qFrom === 0) gd.qFrom = mean;
    // two steps at once when well short of the target, but a failed try only goes back where it came from
    gd.qStep = Math.max(0, gd.qStep - (!tried && mean > 1.5 * q.downAbove ? 2 : 1));
    gd.qBackoff = gd.qBackoff > 0 ? Math.min(q.holdMax, gd.qBackoff * 2) : q.holdMin;
    gd.qHold = gd.qBackoff;
  } else if (mean < q.upBelow) {
    gd.qGood += window;
    if (gd.qGood < q.upAfter || gd.qHold > 0 || gd.qStep === q.steps.length - 1) return;
    gd.qStep++;
    gd.qGood = 0;
    gd.qTried = 1;
  } else {
    gd.qGood = 0;
    return;
  }
  gd.renderScale = q.steps[gd.qStep];
}
