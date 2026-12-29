// The interface over the picture, as a few DOM elements made once: title, pause menu, readout,
// messages. On a touch screen the words say what to touch (the thumb controls are board/touch.js). Reads gd every frame and touches the DOM only when something it shows has changed; clicks
// are staged into the gd input fields. Never drawn into the canvas, so a recording stays clean.
import {
  FILM_BAKING, MI_AUTOPILOT, MI_CAMERA, MI_COUNT, MI_FILM, MI_FPS, MI_FULLSCREEN, MI_HUD, MI_NEW_WORLD, MI_QUALITY, MI_RECORD, MI_RESET,
  MI_RESUME, MI_SEED, MI_SOUND, MI_VOLUME, NOTE_AUTOPILOT_OFF, NOTE_AUTOPILOT_ON, NOTE_CAMERA,
  NOTE_HOW_TO_DRIVE, NOTE_RECORD_FAILED, NOTE_ROAD_END, NOTE_ROAD_START, NOTE_SOUND_OFF, NOTE_SOUND_ON, NOTE_STUCK,
} from '../enums.js';
import { isFullscreen, setFullscreen } from './fullscreen.js';

const CAMERAS = ['Cinematic', 'Chase', 'Bonnet'];
const NOTE_S = 3, FILM_HINT_S = 5, MOUSE_S = 2.5, HUD_EVERY = 0.2, FPS_EVERY = 500;
const TAP_SLOP = 16; // px a finger may wander and still press a button; further is a drag or a scroll

const NOTES = [];
NOTES[NOTE_SOUND_ON] = 'Sound on';
NOTES[NOTE_SOUND_OFF] = 'Sound off. M turns it back on.';
NOTES[NOTE_AUTOPILOT_ON] = 'Autopilot on. Any drive key takes the wheel.';
NOTES[NOTE_AUTOPILOT_OFF] = 'Autopilot off. You have the wheel.';
NOTES[NOTE_STUCK] = 'Stuck? Press R to put the car back on the road.';
NOTES[NOTE_HOW_TO_DRIVE] = 'Drive with the arrow keys or W A S D.';
NOTES[NOTE_RECORD_FAILED] = 'This browser cannot record video.';
NOTES[NOTE_ROAD_START] = 'The road starts here.';
NOTES[NOTE_ROAD_END] = 'The road ends here.';
// what a touch screen says instead, where the words above name keys
const TOUCH_NOTES = [...NOTES];
TOUCH_NOTES[NOTE_SOUND_OFF] = 'Sound off. The menu turns it back on.';
TOUCH_NOTES[NOTE_AUTOPILOT_ON] = 'Autopilot on. Touch a control to take the wheel.';
TOUCH_NOTES[NOTE_STUCK] = 'Stuck? The menu can put the car back on the road.';
TOUCH_NOTES[NOTE_HOW_TO_DRIVE] = 'Hold Drive to go. Steer with your left thumb.';

// [label, options] for rows of choices; the other rows are built by hand below
const CHOICES = [];
CHOICES[MI_CAMERA] = ['Camera', CAMERAS];
CHOICES[MI_AUTOPILOT] = ['Autopilot', ['Off', 'On']];
CHOICES[MI_QUALITY] = ['Picture quality', ['Low', 'Medium', 'High', 'Auto']];
CHOICES[MI_SOUND] = ['Sound', ['On', 'Off']];
CHOICES[MI_HUD] = ['Speed readout', ['Hidden', 'Shown']];
CHOICES[MI_FPS] = ['FPS counter', ['Hidden', 'Shown']];
CHOICES[MI_FULLSCREEN] = ['Full screen', ['Off', 'On']];
const ACTIONS = [];
ACTIONS[MI_RESUME] = 'Back to the road';
ACTIONS[MI_NEW_WORLD] = 'New random world';
ACTIONS[MI_FILM] = 'Play the film';
ACTIONS[MI_RECORD] = 'Record a video';
ACTIONS[MI_RESET] = 'Put the car back on the road';

const KEYS = [
  ['↑ W', 'drive'], ['↓ S', 'brake, reverse'], ['← → A D', 'steer'], ['Space', 'handbrake'], ['C', 'camera'],
  ['P', 'autopilot'], ['R', 'reset car'], ['H', 'readout'], ['M', 'sound'], ['F', 'film'], ['V', 'record'],
  ['U', 'full screen'], ['Esc', 'menu'],
];
// keys whose menu row may be missing go with it
const KEY_ROW = { V: MI_RECORD, U: MI_FULLSCREEN };

function element(tag, id, cls, html) {
  const el = document.createElement(tag);
  if (id) el.id = id;
  if (cls) el.className = cls;
  if (html !== undefined) el.innerHTML = html;
  return el;
}

// A browser only makes a click of the first finger on the screen, and a thumb is usually resting on
// Drive. So a finger (or pen) presses a button by lifting inside it; a mouse still clicks.
export function button(text, onClick) {
  const b = element('button', '', '', text);
  b.type = 'button';
  b.tabIndex = -1;
  // keys are handled by the menu itself, so a clicked button must not keep the focus
  const press = () => { b.blur(); onClick(); };
  let finger = null, x = 0, y = 0, used = false;
  b.addEventListener('pointerdown', (e) => {
    used = false;
    if (e.pointerType === 'mouse') return;
    finger = e.pointerId;
    x = e.clientX;
    y = e.clientY;
  });
  // a scroll has taken the finger
  b.addEventListener('pointercancel', (e) => { if (e.pointerId === finger) finger = null; });
  b.addEventListener('pointerup', (e) => {
    if (e.pointerId !== finger) return;
    finger = null;
    used = true; // the click that may follow is this same press, or one the finger dragged off
    const r = b.getBoundingClientRect();
    const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    if (inside && Math.hypot(e.clientX - x, e.clientY - y) <= TAP_SLOP) press();
  });
  // and none is made from the touch itself, which would land on whatever the press has just brought up
  b.addEventListener('touchend', (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
  b.addEventListener('click', () => { if (used) used = false; else press(); });
  return b;
}

// rows between the focused one and `item`, hidden ones not counted (menuMove steps over them)
function hops(gd, item) {
  const dir = item > gd.menuFocus ? 1 : -1;
  let n = 0;
  for (let i = gd.menuFocus; i !== item; i += dir) if (!(gd.menuHidden & (1 << (i + dir)))) n += dir;
  return n;
}

function pick(gd, item, value) {
  gd.inMenuPick = item;
  gd.inMenuValue = value;
}

function buildRow(ui, gd, item) {
  const row = element('div', '', 'row');
  row.dataset.item = item;
  if (CHOICES[item]) {
    const [label, options] = CHOICES[item];
    row.append(element('span', '', 'label', label));
    ui.options[item] = options.map((text, k) => {
      const b = button(text, () => {
        if (item === MI_FULLSCREEN) setFullscreen(document, k === 1); // only allowed from in here
        pick(gd, item, k);
      });
      row.append(b);
      return b;
    });
  } else if (item === MI_VOLUME) {
    row.append(element('span', '', 'label', 'Volume'));
    const range = element('input');
    range.type = 'range';
    range.min = 0;
    range.max = 100;
    range.step = 5;
    range.tabIndex = -1;
    range.setAttribute('aria-label', 'Volume');
    range.addEventListener('input', () => pick(gd, item, range.value / 100));
    range.addEventListener('change', () => range.blur());
    ui.volume = range;
    ui.volumeText = element('span', '', 'value');
    row.append(range, ui.volumeText);
  } else if (item === MI_SEED) {
    row.append(element('span', '', 'label', 'World number'));
    const box = element('input');
    box.type = 'number';
    box.min = 0;
    box.tabIndex = -1;
    box.setAttribute('aria-label', 'World number');
    box.addEventListener('input', () => { if (box.value !== '') pick(gd, item, Number(box.value)); });
    box.addEventListener('pointerdown', () => pick(gd, item, Number(box.value)));
    // a second finger gives a box no focus of its own
    box.addEventListener('pointerup', (e) => { if (!e.isPrimary) box.focus(); });
    ui.seedBox = box;
    row.append(box, button('Go', () => pick(gd, item, NaN)));
  } else {
    const b = button(ACTIONS[item], () => pick(gd, item, NaN));
    b.classList.add('wide');
    ui.actions[item] = b;
    row.append(b);
  }
  // the mouse moves the focus with it; a finger scrolling the list must not
  row.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' && gd.menuFocus !== item) gd.inMenuMove = hops(gd, item); });
  row.hidden = !!(gd.menuHidden & (1 << item));
  return row;
}

export function createUi(gd, balance, touch) {
  const ui = {
    touch, notes: touch ? TOUCH_NOTES : NOTES,
    rows: [], options: [], actions: [], volume: null, volumeText: null, seedBox: null,
    title: null, resume: null, menuButton: null, cameraButton: null, menu: null, foot: null, hud: null, note: null, rec: null, busy: null,
    noteT: 0, noteSeq: gd.noteSeq, filmT: 0, mouseT: 0, hudT: 0, wasFilm: 0, fps: 0, frames: 0, fpsFrom: 0,
    // what the DOM shows now
    onTitle: -1, onPause: -1, focus: -1, cam: -1, auto: -1, quality: -1, vol: -1, muted: -1, readout: -1, counter: -1, full: -1, recording: -1, recLabel: -1, draft: -1,
    onHud: -1, hudDist: -1, hudSpeed: -1, hudSeed: -1, hudAuto: -1, hudFps: -1, hudParts: -1, busyPct: -1, onButton: -1, onCamera: -1,
  };
  const body = document.body;
  const keys = KEYS.filter(([k]) => KEY_ROW[k] === undefined || !(gd.menuHidden & (1 << KEY_ROW[k])));
  const chips = (list) => list.map(([k, what]) => `<span><kbd>${k}</kbd>${what}</span>`).join('');

  ui.title = element('div', 'title', 'ui shade');
  ui.title.append(element('h1', '', '', 'ONE MORE BEND'));
  ui.title.append(button(touch ? 'Hold <b>Drive</b> to take the wheel' : 'Press <kbd>↑</kbd> or <kbd>W</kbd> to drive', () => {
    gd.inStart++;
    showNote(ui, ui.notes[NOTE_HOW_TO_DRIVE]);
  }));
  ui.resume = element('div', '', 'resume');
  ui.title.append(ui.resume);
  ui.title.append(touch
    ? element('div', '', 'hints', 'Left thumb steers.<br>Right thumb: Drive, Brake and Hand brake.')
    : element('div', '', 'keys', chips(keys.slice(0, 6)) + '<br>' + chips(keys.slice(6))));

  ui.menuButton = button('Menu <kbd>Esc</kbd>', () => gd.inPause++);
  ui.menuButton.id = 'menubtn';
  ui.menuButton.className = 'ui';
  // shown on touch screens only (ui.css)
  ui.cameraButton = button('Camera', () => gd.inCamera++);
  ui.cameraButton.id = 'cambtn';
  ui.cameraButton.className = 'ui';

  ui.menu = element('div', 'menu', 'ui');
  ui.menu.hidden = true;
  const panel = element('div', '', 'panel');
  panel.setAttribute('role', 'dialog');
  const head = element('div', '', 'head');
  const close = button('Close', () => gd.inPause++);
  close.className = 'close';
  head.append(element('h2', '', '', 'PAUSED'), close);
  panel.append(head);
  const rows = element('div');
  for (let item = 0; item < MI_COUNT; item++) {
    const row = buildRow(ui, gd, item);
    ui.rows.push(row);
    rows.append(row);
  }
  const side = element('div', '', 'side',
    '<table>' + keys.map(([k, what]) => `<tr><td><kbd>${k}</kbd></td><td>${what}</td></tr>`).join('') + '</table>'
    + '<p>In this menu: <kbd>↑ ↓</kbd> move, <kbd>← →</kbd> change, <kbd>Enter</kbd> choose.</p>'
    + '<p>Gamepad: right trigger drive, left trigger brake, stick steer, A handbrake, Y camera, Start menu.</p>');
  ui.foot = element('div', '', 'foot');
  panel.append(rows, side, ui.foot);
  ui.menu.append(panel);

  ui.hud = element('div', 'hud', 'ui shade');
  ui.note = element('div', 'note', 'ui');
  ui.note.setAttribute('role', 'status');
  ui.rec = element('div', 'rec', 'ui shade', touch ? '<i></i>Recording. The menu stops it.' : '<i></i>Recording. <kbd>V</kbd> stops.');
  ui.busy = element('div', 'busy', 'ui');
  ui.hud.hidden = ui.rec.hidden = ui.busy.hidden = true;
  body.append(ui.title, ui.menuButton, ui.cameraButton, ui.menu, ui.hud, ui.note, ui.rec, ui.busy);
  window.addEventListener('pointermove', () => { ui.mouseT = MOUSE_S; });
  window.addEventListener('pointerdown', () => { ui.mouseT = MOUSE_S; });
  return ui;
}

export function showNote(ui, text, seconds = NOTE_S) {
  ui.note.textContent = text;
  ui.note.classList.add('show');
  ui.noteT = seconds;
}

function km(m) {
  return (Math.max(0, m) / 1000).toFixed(1) + ' km';
}

function mark(buttons, on) {
  for (let k = 0; k < buttons.length; k++) buttons[k].classList.toggle('on', k === on);
}

function updateMenu(ui, gd, balance) {
  const open = gd.paused ? 1 : 0;
  if (open !== ui.onPause) {
    ui.onPause = open;
    ui.menu.hidden = !open;
    if (ui.focus >= 0) ui.rows[ui.focus].classList.remove('focus');
    ui.focus = -1;
    ui.draft = -1;
    if (open) ui.foot.textContent = `World ${gd.seed}. Furthest you have driven along a road: ${km(gd.bestM)}. Driven in all: ${km(gd.totalM)}.`;
    else if (document.activeElement) document.activeElement.blur();
  }
  if (!open) return;
  if (gd.seedDraft !== ui.draft) {
    ui.draft = gd.seedDraft;
    if (Number(ui.seedBox.value) !== gd.seedDraft || ui.seedBox.value === '') ui.seedBox.value = gd.seedDraft;
  }
  if (gd.menuFocus !== ui.focus) {
    if (ui.focus >= 0) ui.rows[ui.focus].classList.remove('focus');
    ui.focus = gd.menuFocus;
    ui.rows[ui.focus].classList.add('focus');
    ui.rows[ui.focus].scrollIntoView({ block: 'nearest' });
    // on the number row, typing goes straight into the box (not on a phone, whose keyboard would spring up)
    if (ui.focus === MI_SEED && !ui.touch) ui.seedBox.select();
    else if (document.activeElement) document.activeElement.blur();
  }
  if (gd.camMode !== ui.cam) mark(ui.options[MI_CAMERA], ui.cam = gd.camMode);
  if (gd.autopilot !== ui.auto) mark(ui.options[MI_AUTOPILOT], ui.auto = gd.autopilot);
  if (gd.quality !== ui.quality) mark(ui.options[MI_QUALITY], ui.quality = gd.quality);
  if (gd.muted !== ui.muted) mark(ui.options[MI_SOUND], ui.muted = gd.muted);
  if (gd.showHud !== ui.readout) mark(ui.options[MI_HUD], ui.readout = gd.showHud);
  if (gd.showFps !== ui.counter) mark(ui.options[MI_FPS], ui.counter = gd.showFps);
  const full = isFullscreen(document) ? 1 : 0;
  if (full !== ui.full) mark(ui.options[MI_FULLSCREEN], ui.full = full);
  if (gd.volume !== ui.vol) {
    ui.vol = gd.volume;
    ui.volume.value = Math.round(gd.volume * 100);
    ui.volumeText.textContent = `${Math.round(gd.volume * 100)}%`;
  }
  if (gd.recording !== ui.recLabel) {
    ui.recLabel = gd.recording;
    ui.actions[MI_RECORD].textContent = gd.recording ? 'Stop recording' : ACTIONS[MI_RECORD];
  }
}

function updateHud(ui, gd, balance, dt) {
  const parts = gd.titleOn || gd.paused || gd.filmActive || gd.filmState === FILM_BAKING ? 0 : gd.showHud | (gd.showFps << 1);
  const on = parts ? 1 : 0;
  if (on !== ui.onHud) {
    ui.onHud = on;
    ui.hud.hidden = !on;
    ui.hudT = 0;
    ui.fps = ui.frames = ui.fpsFrom = 0;
  }
  if (!on) return;
  // frames shown per second of real time, so that a player can say how a device does
  const now = performance.now();
  if (!ui.fpsFrom) ui.fpsFrom = now;
  else {
    ui.frames++;
    if (now - ui.fpsFrom >= FPS_EVERY) {
      ui.fps = Math.round((ui.frames * 1000) / (now - ui.fpsFrom));
      ui.frames = 0;
      ui.fpsFrom = now;
    }
  }
  if ((ui.hudT -= dt) > 0) return;
  ui.hudT = HUD_EVERY;
  const dist = Math.round((gd.carS - balance.startS) / 100), speed = Math.round(Math.abs(gd.carSpeed) * 3.6);
  if (dist === ui.hudDist && speed === ui.hudSpeed && gd.seed === ui.hudSeed && gd.autopilot === ui.hudAuto && ui.fps === ui.hudFps && parts === ui.hudParts) return;
  ui.hudFps = ui.fps;
  ui.hudParts = parts;
  ui.hudDist = dist;
  ui.hudSpeed = speed;
  ui.hudSeed = gd.seed;
  ui.hudAuto = gd.autopilot;
  const fps = ui.fps ? `${ui.fps} fps` : '… fps';
  const drive = parts & 1 ? `${km(dist * 100)}  ·  ${speed} km/h  ·  World ${gd.seed}${gd.autopilot ? '  ·  Autopilot' : ''}` : '';
  ui.hud.textContent = parts & 2 ? (drive ? `${drive}  ·  ${fps}` : fps) : drive;
}

// Once per frame, after the tick.
export function updateUi(ui, gd, balance, dt) {
  if (gd.noteSeq !== ui.noteSeq) {
    ui.noteSeq = gd.noteSeq;
    showNote(ui, gd.note === NOTE_CAMERA ? `Camera: ${CAMERAS[gd.camMode]}` : ui.notes[gd.note]);
  }
  if (ui.noteT > 0 && (ui.noteT -= dt) <= 0) ui.note.classList.remove('show');

  const film = gd.filmActive ? 1 : 0;
  if (film !== ui.wasFilm) {
    ui.wasFilm = film;
    ui.menuButton.innerHTML = film ? 'Back to the road <kbd>Esc</kbd>' : 'Menu <kbd>Esc</kbd>';
    ui.filmT = film ? FILM_HINT_S : 0;
    if (film) showNote(ui, ui.touch ? 'The film. The button at the top goes back to the road.' : 'The film. Press Esc to go back to the road.');
    else ui.note.classList.remove('show');
  }

  const title = gd.titleOn && !gd.paused && !gd.filmActive && gd.filmState !== FILM_BAKING ? 1 : 0;
  if (title !== ui.onTitle) {
    ui.onTitle = title;
    ui.title.classList.toggle('show', !!title);
    if (title) {
      ui.resume.textContent = gd.resumeS > balance.startS + 50 ? `Carrying on ${km(gd.resumeS - balance.startS)} along world ${gd.seed}` : '';
    }
  }

  // the way into the menu for the mouse: on the title, and while the mouse is being moved. A touch
  // screen has no other way in, so there it stays; it stays too while the film loads, to leave it by
  if (ui.mouseT > 0) ui.mouseT -= dt;
  const reach = !gd.paused && (title || ui.touch || ui.mouseT > 0) && (gd.filmState !== FILM_BAKING || film) ? 1 : 0;
  if (reach !== ui.onButton) {
    ui.onButton = reach;
    ui.menuButton.classList.toggle('show', !!reach);
  }
  const camera = reach && !film ? 1 : 0;
  if (camera !== ui.onCamera) {
    ui.onCamera = camera;
    ui.cameraButton.classList.toggle('show', !!camera);
  }

  updateMenu(ui, gd, balance);
  updateHud(ui, gd, balance, dt);

  if (gd.recording !== ui.recording) {
    ui.recording = gd.recording;
    ui.rec.hidden = !gd.recording;
  }

  // a world being built: a new one, the way back from the film, or the film being prepared
  let busy = -1;
  if (gd.filmState === FILM_BAKING && (!gd.filmActive || gd.filmPrep >= 0)) {
    busy = gd.filmActive ? Math.floor(gd.bakeProgress * 100) : Math.floor(gd.bakeProgress * 20) * 5;
  }
  if (busy !== ui.busyPct) {
    ui.busyPct = busy;
    ui.busy.hidden = busy < 0;
    if (busy >= 0) ui.busy.textContent = gd.filmActive ? `Loading the film… ${busy}%` : `Building the road… ${busy}%`;
  }
}
