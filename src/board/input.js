// Keyboard, gamepad and touch staged into the gd input fields. Held controls are written every
// frame by pollInput; presses are counted into gd.in* and consumed by logic. While the pause menu is
// open the same keys and pad move about in it. The thumb controls (board/touch.js) write the touch*
// values here.
import { MI_FULLSCREEN } from '../enums.js';
import { canFullscreen, isFullscreen, setFullscreen } from './fullscreen.js';

// one slot per physical key, two keys to a control, so releasing one of a pair leaves the other held
const HELD = {
  KeyW: 0, ArrowUp: 1, KeyS: 2, ArrowDown: 3, KeyA: 4, ArrowLeft: 5, KeyD: 6, ArrowRight: 7, Space: 8,
};
const UP = 0, DOWN = 2, LEFT = 4, RIGHT = 6, HAND = 8;
const PRESS = {
  KeyC: 'inCamera', KeyP: 'inAutopilot', KeyR: 'inReset', KeyF: 'inFilm', KeyH: 'inHide', KeyM: 'inMute',
  KeyV: 'inRecord', Escape: 'inPause',
};
const FULLSCREEN_KEY = 'KeyU';
// on the menu's full screen row
const CHOOSE = { Enter: 0, NumpadEnter: 0, Space: 0, ArrowLeft: -1, KeyA: -1, ArrowRight: 1, KeyD: 1 };
const DEADZONE = 0.12;
// standard mapping
const PAD_A = 0, PAD_B = 1, PAD_Y = 3, PAD_BRAKE = 6, PAD_THROTTLE = 7, PAD_START = 9,
  PAD_UP = 12, PAD_DOWN = 13, PAD_LEFT = 14, PAD_RIGHT = 15;
const PAD_BUTTONS = 17;
const STICK_PUSH = 0.6, REPEAT_FIRST = 0.4, REPEAT = 0.14; // menu moves by a held stick or d-pad, s

// A key press while the pause menu is open. Returns true if the menu took it.
function menuKey(gd, e, typing) {
  const code = e.code;
  if (code === 'ArrowUp' || (code === 'KeyW' && !typing)) gd.inMenuMove--;
  else if (code === 'ArrowDown' || (code === 'KeyS' && !typing)) gd.inMenuMove++;
  else if (code === 'Tab') gd.inMenuMove += e.shiftKey ? -1 : 1;
  else if (code === 'Escape') gd.inPause++;
  else if (code === 'Enter' || code === 'NumpadEnter' || (code === 'Space' && !typing)) { if (!e.repeat) gd.inMenuActivate++; }
  // in the number box the arrows move the text cursor
  else if (!typing && (code === 'ArrowLeft' || code === 'KeyA')) gd.inMenuAdjust--;
  else if (!typing && (code === 'ArrowRight' || code === 'KeyD')) gd.inMenuAdjust++;
  else return false;
  return true;
}

// Full screen is asked for here and not in the logic: a browser only grants it during the press.
function fullscreenKey(doc, gd, e) {
  if (!canFullscreen(doc)) return false;
  if (e.code === FULLSCREEN_KEY) {
    if (!e.repeat) setFullscreen(doc, !isFullscreen(doc));
    return true;
  }
  if (!gd.paused || gd.menuFocus !== MI_FULLSCREEN || CHOOSE[e.code] === undefined) return false;
  if (!e.repeat) setFullscreen(doc, CHOOSE[e.code] ? CHOOSE[e.code] > 0 : !isFullscreen(doc));
  return true;
}

export function initInput(win, gd) {
  const res = {
    held: new Uint8Array(9), pads: 0, prev: new Uint8Array(PAD_BUTTONS), navX: 0, navY: 0, navWait: 0,
    touchSteer: 0, touchThrottle: 0, touchBrake: 0, touchHand: 0,
  };
  win.addEventListener('keydown', (e) => {
    // while an overlay holds the game the keys are its own, to type with
    if (gd.hold || e.metaKey || e.ctrlKey || e.altKey) return;
    const typing = !!e.target && e.target.tagName === 'INPUT' && e.target.type !== 'range';
    if (!typing && fullscreenKey(win.document, gd, e)) {
      e.preventDefault();
      return;
    }
    if (gd.paused) {
      if (menuKey(gd, e, typing)) {
        e.preventDefault();
        return;
      }
      if (typing) return;
    } else if (e.code === 'Enter' || e.code === 'NumpadEnter') {
      // on the title screen Enter puts the title away
      if (!e.repeat) gd.inStart++;
      e.preventDefault();
      return;
    }
    const h = HELD[e.code];
    if (h !== undefined) {
      if (!gd.paused) res.held[h] = 1;
    } else if (PRESS[e.code] !== undefined) {
      if (!e.repeat) gd[PRESS[e.code]]++;
    } else return;
    e.preventDefault();
  });
  win.addEventListener('keyup', (e) => {
    const h = HELD[e.code];
    if (h !== undefined) res.held[h] = 0;
  });
  // a window that loses focus never hears the release: let go of everything
  win.addEventListener('blur', () => {
    res.held.fill(0);
    res.touchSteer = res.touchThrottle = res.touchBrake = res.touchHand = 0;
  });
  win.addEventListener('gamepadconnected', () => { res.pads++; });
  win.addEventListener('gamepaddisconnected', () => { res.pads = Math.max(0, res.pads - 1); });
  return res;
}

function dead(v) {
  return Math.abs(v) < DEADZONE ? 0 : (v - Math.sign(v) * DEADZONE) / (1 - DEADZONE);
}

// 1 on the frame a button goes down.
function pressed(res, pad, i) {
  const down = i < pad.buttons.length && pad.buttons[i].pressed ? 1 : 0;
  const hit = down && !res.prev[i] ? 1 : 0;
  res.prev[i] = down;
  return hit;
}

// Menu movement from the d-pad or the left stick, with auto repeat.
function padNavigate(res, pad, gd, dt) {
  const b = pad.buttons;
  const x = (b[PAD_RIGHT]?.pressed || pad.axes[0] > STICK_PUSH ? 1 : 0) - (b[PAD_LEFT]?.pressed || pad.axes[0] < -STICK_PUSH ? 1 : 0);
  const y = (b[PAD_DOWN]?.pressed || pad.axes[1] > STICK_PUSH ? 1 : 0) - (b[PAD_UP]?.pressed || pad.axes[1] < -STICK_PUSH ? 1 : 0);
  if (x !== res.navX || y !== res.navY) {
    res.navX = x;
    res.navY = y;
    res.navWait = REPEAT_FIRST;
  } else if ((res.navWait -= dt) > 0) return;
  else res.navWait = REPEAT;
  if (y) gd.inMenuMove += y;
  else if (x) gd.inMenuAdjust += x;
}

export function pollInput(res, gd, dt) {
  const h = res.held;
  let throttle = Math.max(h[UP], h[UP + 1], res.touchThrottle), brake = Math.max(h[DOWN], h[DOWN + 1], res.touchBrake);
  let hand = Math.max(h[HAND], res.touchHand);
  let steer = (h[RIGHT] | h[RIGHT + 1]) - (h[LEFT] | h[LEFT + 1]) || res.touchSteer;
  if (res.pads > 0) {
    // the Gamepad API hands out a fresh list each call; only asked for when a pad is plugged in
    const pads = navigator.getGamepads();
    for (let i = 0; i < pads.length; i++) {
      const p = pads[i];
      if (!p || !p.connected || p.buttons.length <= PAD_THROTTLE) continue;
      const a = pressed(res, p, PAD_A), back = pressed(res, p, PAD_B), camera = pressed(res, p, PAD_Y), start = pressed(res, p, PAD_START);
      // an overlay holds the game: the pad is its own, and only remembered here
      if (gd.hold) break;
      if (start) gd.inPause++;
      if (gd.paused) {
        padNavigate(res, p, gd, dt);
        if (a) gd.inMenuActivate++;
        // a pad press may or may not count for the browser: ask, and take no for an answer
        if (a && gd.menuFocus === MI_FULLSCREEN) setFullscreen(document, !isFullscreen(document));
        if (back) gd.inPause++;
      } else {
        res.navX = res.navY = 0;
        throttle = Math.max(throttle, p.buttons[PAD_THROTTLE].value);
        brake = Math.max(brake, p.buttons[PAD_BRAKE].value);
        hand = Math.max(hand, p.buttons[PAD_A].pressed ? 1 : 0);
        const stick = dead(p.axes[0]);
        // a stick resting just past its dead zone must not outvote a held key
        if (Math.abs(stick) > Math.abs(steer)) steer = stick;
        if (camera) gd.inCamera++;
        if (a && gd.titleOn) gd.inStart++;
        if (back && gd.filmActive) gd.inPause++;
      }
      break;
    }
  }
  gd.inThrottle = throttle;
  gd.inBrake = brake;
  gd.inSteer = steer;
  gd.inHandbrake = hand;
}
