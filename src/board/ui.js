// The interface over the picture, as a few DOM elements made once: title, pause menu, readout,
// messages. Reads gd every frame and touches the DOM only when something it shows has changed; clicks
// are staged into the gd input fields. Never drawn into the canvas, so a recording stays clean.
import {
  FILM_BAKING, MI_AUTOPILOT, MI_CAMERA, MI_COUNT, MI_FILM, MI_HUD, MI_NEW_WORLD, MI_QUALITY, MI_RECORD, MI_RESET,
  MI_RESUME, MI_SEED, MI_SOUND, MI_VOLUME, NOTE_AUTOPILOT_OFF, NOTE_AUTOPILOT_ON, NOTE_CAMERA,
  NOTE_HOW_TO_DRIVE, NOTE_RECORD_FAILED, NOTE_SOUND_OFF, NOTE_SOUND_ON, NOTE_STUCK,
} from '../enums.js';

const CAMERAS = ['Cinematic', 'Chase', 'Bonnet'];
const NOTE_S = 3, FILM_HINT_S = 5, MOUSE_S = 2.5, HUD_EVERY = 0.2;

const NOTES = [];
NOTES[NOTE_SOUND_ON] = 'Sound on';
NOTES[NOTE_SOUND_OFF] = 'Sound off. M turns it back on.';
NOTES[NOTE_AUTOPILOT_ON] = 'Autopilot on. Any drive key takes the wheel.';
NOTES[NOTE_AUTOPILOT_OFF] = 'Autopilot off. You have the wheel.';
NOTES[NOTE_STUCK] = 'Stuck? Press R to put the car back on the road.';
NOTES[NOTE_HOW_TO_DRIVE] = 'Drive with the arrow keys or W A S D.';
NOTES[NOTE_RECORD_FAILED] = 'This browser cannot record video.';

// [label, options] for rows of choices; the other rows are built by hand below
const CHOICES = [];
CHOICES[MI_CAMERA] = ['Camera', CAMERAS];
CHOICES[MI_AUTOPILOT] = ['Autopilot', ['Off', 'On']];
CHOICES[MI_QUALITY] = ['Picture quality', ['Low', 'Medium', 'High', 'Auto']];
CHOICES[MI_SOUND] = ['Sound', ['On', 'Off']];
CHOICES[MI_HUD] = ['Speed readout', ['Hidden', 'Shown']];
const ACTIONS = [];
ACTIONS[MI_RESUME] = 'Back to the road';
ACTIONS[MI_NEW_WORLD] = 'New random world';
ACTIONS[MI_FILM] = 'Play the film';
ACTIONS[MI_RECORD] = 'Record a video';
ACTIONS[MI_RESET] = 'Put the car back on the road';

const KEYS = [
  ['↑ W', 'drive'], ['↓ S', 'brake, reverse'], ['← → A D', 'steer'], ['Space', 'handbrake'], ['C', 'camera'],
  ['P', 'autopilot'], ['R', 'reset car'], ['H', 'readout'], ['M', 'sound'], ['F', 'film'], ['V', 'record'], ['Esc', 'menu'],
];

function element(tag, id, cls, html) {
  const el = document.createElement(tag);
  if (id) el.id = id;
  if (cls) el.className = cls;
  if (html !== undefined) el.innerHTML = html;
  return el;
}

function button(text, onClick) {
  const b = element('button', '', '', text);
  b.type = 'button';
  b.tabIndex = -1;
  // keys are handled by the menu itself, so a clicked button must not keep the focus
  b.addEventListener('click', () => { b.blur(); onClick(); });
  return b;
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
      const b = button(text, () => pick(gd, item, k));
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
    ui.seedBox = box;
    row.append(box, button('Go', () => pick(gd, item, NaN)));
  } else {
    const b = button(ACTIONS[item], () => pick(gd, item, NaN));
    b.classList.add('wide');
    ui.actions[item] = b;
    row.append(b);
  }
  row.addEventListener('pointermove', () => { if (gd.menuFocus !== item) gd.inMenuMove = item - gd.menuFocus; });
  return row;
}

export function createUi(gd, balance) {
  const ui = {
    rows: [], options: [], actions: [], volume: null, volumeText: null, seedBox: null,
    title: null, resume: null, menuButton: null, menu: null, foot: null, hud: null, note: null, rec: null, busy: null,
    noteT: 0, noteSeq: gd.noteSeq, filmT: 0, mouseT: 0, hudT: 0, wasFilm: 0,
    // what the DOM shows now
    onTitle: -1, onPause: -1, focus: -1, cam: -1, auto: -1, quality: -1, vol: -1, muted: -1, readout: -1, recording: -1, recLabel: -1, draft: -1,
    onHud: -1, hudDist: -1, hudSpeed: -1, hudSeed: -1, hudAuto: -1, busyPct: -1, onButton: -1,
  };
  const body = document.body;

  ui.title = element('div', 'title', 'ui shade');
  ui.title.append(element('h1', '', '', 'ONE MORE BEND'));
  ui.title.append(button('Press <kbd>↑</kbd> or <kbd>W</kbd> to drive', () => {
    gd.inStart++;
    showNote(ui, NOTES[NOTE_HOW_TO_DRIVE]);
  }));
  ui.resume = element('div', '', 'resume');
  ui.title.append(ui.resume);
  ui.title.append(element('div', '', 'keys',
    KEYS.slice(0, 6).map(([k, what]) => `<span><kbd>${k}</kbd>${what}</span>`).join('') + '<br>'
    + KEYS.slice(6).map(([k, what]) => `<span><kbd>${k}</kbd>${what}</span>`).join('')));

  ui.menuButton = button('Menu <kbd>Esc</kbd>', () => gd.inPause++);
  ui.menuButton.id = 'menubtn';
  ui.menuButton.className = 'ui';

  ui.menu = element('div', 'menu', 'ui');
  ui.menu.hidden = true;
  const panel = element('div', '', 'panel');
  panel.setAttribute('role', 'dialog');
  panel.append(element('h2', '', '', 'PAUSED'));
  const rows = element('div');
  for (let item = 0; item < MI_COUNT; item++) {
    const row = buildRow(ui, gd, item);
    ui.rows.push(row);
    rows.append(row);
  }
  const side = element('div', '', 'side',
    '<table>' + KEYS.map(([k, what]) => `<tr><td><kbd>${k}</kbd></td><td>${what}</td></tr>`).join('') + '</table>'
    + '<p>In this menu: <kbd>↑ ↓</kbd> move, <kbd>← →</kbd> change, <kbd>Enter</kbd> choose.</p>'
    + '<p>Gamepad: right trigger drive, left trigger brake, stick steer, A handbrake, Y camera, Start menu.</p>');
  ui.foot = element('div', '', 'foot');
  panel.append(rows, side, ui.foot);
  ui.menu.append(panel);

  ui.hud = element('div', 'hud', 'ui shade');
  ui.note = element('div', 'note', 'ui');
  ui.note.setAttribute('role', 'status');
  ui.rec = element('div', 'rec', 'ui shade', '<i></i>Recording. <kbd>V</kbd> stops.');
  ui.busy = element('div', 'busy', 'ui');
  ui.hud.hidden = ui.rec.hidden = ui.busy.hidden = true;
  body.append(ui.title, ui.menuButton, ui.menu, ui.hud, ui.note, ui.rec, ui.busy);
  window.addEventListener('pointermove', () => { ui.mouseT = MOUSE_S; });
  window.addEventListener('pointerdown', () => { ui.mouseT = MOUSE_S; });
  return ui;
}

export function showNote(ui, text) {
  ui.note.textContent = text;
  ui.note.classList.add('show');
  ui.noteT = NOTE_S;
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
    // on the number row, typing goes straight into the box
    if (ui.focus === MI_SEED) ui.seedBox.select();
    else if (document.activeElement) document.activeElement.blur();
  }
  if (gd.camMode !== ui.cam) mark(ui.options[MI_CAMERA], ui.cam = gd.camMode);
  if (gd.autopilot !== ui.auto) mark(ui.options[MI_AUTOPILOT], ui.auto = gd.autopilot);
  if (gd.quality !== ui.quality) mark(ui.options[MI_QUALITY], ui.quality = gd.quality);
  if (gd.muted !== ui.muted) mark(ui.options[MI_SOUND], ui.muted = gd.muted);
  if (gd.showHud !== ui.readout) mark(ui.options[MI_HUD], ui.readout = gd.showHud);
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
  const on = gd.showHud && !gd.titleOn && !gd.paused && !gd.filmActive && gd.filmState !== FILM_BAKING ? 1 : 0;
  if (on !== ui.onHud) {
    ui.onHud = on;
    ui.hud.hidden = !on;
    ui.hudT = 0;
  }
  if (!on || (ui.hudT -= dt) > 0) return;
  ui.hudT = HUD_EVERY;
  const dist = Math.round((gd.carS - balance.startS) / 100), speed = Math.round(Math.abs(gd.carSpeed) * 3.6);
  if (dist === ui.hudDist && speed === ui.hudSpeed && gd.seed === ui.hudSeed && gd.autopilot === ui.hudAuto) return;
  ui.hudDist = dist;
  ui.hudSpeed = speed;
  ui.hudSeed = gd.seed;
  ui.hudAuto = gd.autopilot;
  ui.hud.textContent = `${km(dist * 100)}  ·  ${speed} km/h  ·  World ${gd.seed}${gd.autopilot ? '  ·  Autopilot' : ''}`;
}

// Once per frame, after the tick.
export function updateUi(ui, gd, balance, dt) {
  if (gd.noteSeq !== ui.noteSeq) {
    ui.noteSeq = gd.noteSeq;
    showNote(ui, gd.note === NOTE_CAMERA ? `Camera: ${CAMERAS[gd.camMode]}` : NOTES[gd.note]);
  }
  if (ui.noteT > 0 && (ui.noteT -= dt) <= 0) ui.note.classList.remove('show');

  const film = gd.filmActive ? 1 : 0;
  if (film !== ui.wasFilm) {
    ui.wasFilm = film;
    ui.menuButton.innerHTML = film ? 'Back to the road <kbd>Esc</kbd>' : 'Menu <kbd>Esc</kbd>';
    ui.filmT = film ? FILM_HINT_S : 0;
    if (film) showNote(ui, 'The film. Press Esc to go back to the road.');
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

  // the way into the menu for the mouse: on the title, and while the mouse is being moved
  if (ui.mouseT > 0) ui.mouseT -= dt;
  const reach = !gd.paused && (title || ui.mouseT > 0) && gd.filmState !== FILM_BAKING ? 1 : 0;
  if (reach !== ui.onButton) {
    ui.onButton = reach;
    ui.menuButton.classList.toggle('show', !!reach);
  }

  updateMenu(ui, gd, balance);
  updateHud(ui, gd, balance, dt);

  if (gd.recording !== ui.recording) {
    ui.recording = gd.recording;
    ui.rec.hidden = !gd.recording;
  }

  // a world being built: a new one, the way back from the film, or the film's first shot
  const busy = gd.filmState === FILM_BAKING && (!gd.filmActive || gd.filmShot === 0) ? Math.floor((gd.filmActive ? 0 : gd.bakeProgress) * 20) * 5 : -1;
  if (busy !== ui.busyPct) {
    ui.busyPct = busy;
    ui.busy.hidden = busy < 0;
    if (busy >= 0) ui.busy.textContent = gd.filmActive ? 'Loading the film…' : `Building the road… ${busy}%`;
  }
}
