// The thumb controls of a touch screen: a steering pad on the left, drive, brake and handbrake on
// the right. Every finger is followed on its own, so they all work at once; a thumb may slide from
// drive to brake without lifting. Held values are staged in the input state, pollInput passes them on.
import { FILM_BAKING } from '../enums.js';

const FINGERS = 10;
const STEER_REACH = 0.7;  // of half the pad's width: a thumb this far out is full lock
const STEER_DEAD = 0.08;
const SLACK = 34;         // px a thumb may miss a button by and still press it
const PEDALS = ['drive', 'brake', 'hand'];
const PEDAL_TEXT = ['Drive', 'Brake', 'Hand<br>brake'];
const STEER = 1, PEDAL = 2;

export function createTouch(win, input) {
  const doc = win.document;
  const root = doc.createElement('div');
  root.id = 'touch';
  root.className = 'ui';
  const steer = doc.createElement('div');
  steer.id = 'steer';
  steer.setAttribute('aria-label', 'Steer');
  steer.innerHTML = '<span>&#9664;</span><i></i><span>&#9654;</span>';
  root.append(steer);
  const pedals = PEDALS.map((id, k) => {
    const d = doc.createElement('div');
    d.id = id;
    d.innerHTML = PEDAL_TEXT[k];
    root.append(d);
    return d;
  });
  doc.body.append(root);
  const knob = steer.querySelector('i');
  // one slot per finger: what it is doing (0 = free), which finger, where
  const role = new Uint8Array(FINGERS), ident = new Float64Array(FINGERS), x = new Float32Array(FINGERS), y = new Float32Array(FINGERS);

  // Which pedal is under (px, py): the one it is inside, else the nearest within reach, else -1.
  function pedalAt(px, py) {
    let best = -1, bestD = SLACK;
    for (let k = 0; k < pedals.length; k++) {
      const r = pedals[k].getBoundingClientRect();
      const dx = Math.max(r.left - px, 0, px - r.right), dy = Math.max(r.top - py, 0, py - r.bottom);
      const d = Math.hypot(dx, dy);
      if (d < bestD) { best = k; bestD = d; }
    }
    return best;
  }

  function apply() {
    let turn = 0, throttle = 0, brake = 0, hand = 0, steering = false;
    for (let i = 0; i < FINGERS; i++) {
      if (role[i] === STEER && !steering) {
        steering = true;
        const r = steer.getBoundingClientRect();
        const v = Math.max(-1, Math.min(1, (x[i] - (r.left + r.right) / 2) / ((r.width / 2) * STEER_REACH)));
        turn = Math.abs(v) < STEER_DEAD ? 0 : v;
      } else if (role[i] === PEDAL) {
        const k = pedalAt(x[i], y[i]);
        if (k === 0) throttle = 1;
        else if (k === 1) brake = 1;
        else if (k === 2) hand = 1;
      }
    }
    input.touchSteer = turn;
    input.touchThrottle = throttle;
    input.touchBrake = brake;
    input.touchHand = hand;
    knob.style.transform = `translateX(${Math.round(turn * 40)}px)`;
    steer.classList.toggle('down', steering);
    pedals[0].classList.toggle('down', !!throttle);
    pedals[1].classList.toggle('down', !!brake);
    pedals[2].classList.toggle('down', !!hand);
  }

  function find(id) {
    for (let i = 0; i < FINGERS; i++) if (role[i] && ident[i] === id) return i;
    return -1;
  }

  function handle(e) {
    let mine = false;
    for (let t = 0; t < e.changedTouches.length; t++) {
      const touch = e.changedTouches[t];
      let i = find(touch.identifier);
      if (e.type === 'touchstart') {
        if (!root.contains(touch.target)) continue;
        if (i < 0) i = role.indexOf(0);
        if (i < 0) continue;
        role[i] = steer.contains(touch.target) ? STEER : PEDAL;
        ident[i] = touch.identifier;
      }
      if (i < 0) continue;
      mine = true;
      x[i] = touch.clientX;
      y[i] = touch.clientY;
      if (e.type === 'touchend' || e.type === 'touchcancel') role[i] = 0;
    }
    if (!mine) return;
    if (e.cancelable) e.preventDefault(); // no scrolling, zooming, selecting or long press menu
    apply();
  }
  for (const type of ['touchstart', 'touchmove', 'touchend', 'touchcancel']) win.addEventListener(type, handle, { passive: false });
  root.addEventListener('contextmenu', (e) => e.preventDefault());
  win.addEventListener('blur', () => { role.fill(0); apply(); });

  let shown = -1, faint = -1;
  return {
    release() {
      role.fill(0);
      apply();
    },
    // once per frame: away while there is no road to drive, faint while driving
    update(gd) {
      const on = !gd.paused && !gd.filmActive && gd.filmState !== FILM_BAKING ? 1 : 0;
      if (on !== shown) {
        shown = on;
        root.classList.toggle('show', !!on);
        if (!on) this.release();
      }
      const driving = !gd.titleOn && !gd.autopilot ? 1 : 0;
      if (driving !== faint) {
        faint = driving;
        root.classList.toggle('faint', !!driving);
      }
    },
  };
}
