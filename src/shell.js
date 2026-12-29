// The game round the simulation: what was saved last time, the interface and thumb controls, sound,
// recording, autosave and the site it runs on. main.js owns the loop and calls frameShell after each
// tick.
import { FILM_OFF, MI_FULLSCREEN, MI_RECORD } from './enums.js';
import { applyMeta, captureMeta, readMeta, writeMeta } from './logic/metaData.js';
import { createAudio, startAudio, suspendAudio, updateAudio } from './board/audio.js';
import { isTouch } from './board/device.js';
import { canFullscreen } from './board/fullscreen.js';
import { initInput } from './board/input.js';
import { createRecorder, syncRecorder } from './board/recorder.js';
import { loadText, saveText } from './board/storage.js';
import { createTouch } from './board/touch.js';
import { createUi, showNote, updateUi } from './board/ui.js';
import { attachHarmony } from './platform.js';

// what is said when a recording stops without being asked to
const RECORD_ENDED = { resized: 'The window changed size, so the recording stopped.', ended: 'The recording stopped early.' };

// save: false leaves localStorage alone (?nosave). platform: platformOf(document).
export function createShell(canvas, gd, balance, save, platform) {
  const meta = readMeta(save ? loadText(balance.save.key) : null, balance);
  applyMeta(gd, meta);
  // before the interface, which leaves these rows and keys out
  gd.menuHidden = (platform.record ? 0 : 1 << MI_RECORD) | (canFullscreen(document) ? 0 : 1 << MI_FULLSCREEN);
  const touch = isTouch(window);
  document.body.classList.toggle('touch', touch);
  document.body.classList.toggle('harmony', platform.harmony);
  const audio = createAudio();
  const ui = createUi(gd, balance, touch);
  const input = initInput(window, gd);
  const thumbs = createTouch(window, input);
  const shell = {
    meta, audio, ui, save, input, thumbs, saveT: balance.save.every, wasPaused: 0,
    recorder: createRecorder(canvas, audio, (name, why) => {
      const saved = name ? `Saved ${name} to your downloads.` : 'Nothing could be saved.';
      // a message with a reason in it takes longer to read
      showNote(ui, why ? `${RECORD_ENDED[why]} ${saved}` : saved, why ? 7 : undefined);
    }),
  };
  // a finger on a screen whose main pointer is something else (a laptop's) brings the controls too
  window.addEventListener('touchstart', () => document.body.classList.add('touch'), { once: true, passive: true });
  // inside a frame the keys only arrive once the frame has the focus. A mouse takes it on the way
  // down; a finger may not until it lifts, and the browser logs an error for trying earlier
  window.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse') window.focus(); }, { passive: true });
  window.addEventListener('pointerup', (e) => { if (e.pointerType !== 'mouse') window.focus(); }, { passive: true });
  // browsers only let sound start from a key, click or touch; some only once the finger has lifted
  const wake = (e) => {
    if (gd.hold || e.repeat) return; // the key or touch is the overlay's
    startAudio(audio).catch((e) => console.info('no sound:', e.message));
  };
  for (const type of ['keydown', 'pointerdown', 'pointerup', 'touchstart', 'touchend', 'click']) {
    window.addEventListener(type, wake, { capture: true, passive: true });
  }
  document.addEventListener('visibilitychange', () => {
    suspendAudio(audio, document.hidden);
    if (!document.hidden) return;
    saveShell(shell, gd, balance);
    thumbs.release();
    // coming back to a phone should not find the car already rolling: it waits in the menu
    if (touch && !gd.titleOn && !gd.paused && !gd.filmActive && gd.filmState === FILM_OFF) gd.inPause++;
  });
  window.addEventListener('pagehide', () => saveShell(shell, gd, balance));
  // iOS zooms on a two finger pinch whatever the page says
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  if (platform.harmony) {
    attachHarmony(window, () => {
      gd.hold = 1;
      thumbs.release();
      input.held.fill(0);
    }, () => {
      gd.hold = 0;
      window.focus();
    });
  }
  return shell;
}

export function saveShell(shell, gd, balance) {
  if (!shell.save || shell.meta.readOnly) return;
  captureMeta(shell.meta, gd);
  saveText(balance.save.key, writeMeta(shell.meta));
}

export function frameShell(shell, gd, balance, dt) {
  syncRecorder(shell.recorder, gd);
  updateUi(shell.ui, gd, balance, dt);
  shell.thumbs.update(gd);
  updateAudio(shell.audio, gd, balance);
  // every few seconds, and at once when the menu has just been opened or closed
  if ((shell.saveT -= dt) <= 0 || gd.paused !== shell.wasPaused) {
    shell.wasPaused = gd.paused;
    shell.saveT = balance.save.every;
    saveShell(shell, gd, balance);
  }
}
