// The game round the simulation: what was saved last time, the interface, sound, recording and
// autosave. main.js owns the loop and calls frameShell after each tick.
import { applyMeta, captureMeta, readMeta, writeMeta } from './logic/metaData.js';
import { createAudio, startAudio, suspendAudio, updateAudio } from './board/audio.js';
import { initInput } from './board/input.js';
import { createRecorder, syncRecorder } from './board/recorder.js';
import { loadText, saveText } from './board/storage.js';
import { createUi, showNote, updateUi } from './board/ui.js';

// save: false leaves localStorage alone (?nosave).
export function createShell(canvas, gd, balance, save) {
  const meta = readMeta(save ? loadText(balance.save.key) : null, balance);
  applyMeta(gd, meta);
  const audio = createAudio();
  const ui = createUi(gd, balance);
  const shell = {
    meta, audio, ui, save, saveT: balance.save.every, wasPaused: 0,
    input: initInput(window, canvas, gd),
    recorder: createRecorder(canvas, audio, (name) => showNote(ui, `Saved ${name} to your downloads.`)),
  };
  // browsers only let sound start from a key, click or touch
  const wake = () => {
    startAudio(audio).catch((e) => console.info('no sound:', e.message));
  };
  for (const type of ['keydown', 'pointerdown', 'touchstart']) window.addEventListener(type, wake, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => {
    suspendAudio(audio, document.hidden);
    if (document.hidden) saveShell(shell, gd, balance);
  });
  window.addEventListener('pagehide', () => saveShell(shell, gd, balance));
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
  updateAudio(shell.audio, gd, balance);
  // every few seconds, and at once when the menu has just been opened or closed
  if ((shell.saveT -= dt) <= 0 || gd.paused !== shell.wasPaused) {
    shell.wasPaused = gd.paused;
    shell.saveT = balance.save.every;
    saveShell(shell, gd, balance);
  }
}
