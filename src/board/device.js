// What the browser says about the machine, and a memory of starts that failed: the next load then
// takes the lowest settings. logic/device.js makes the choice.
import { countStart, readStarts, startsLow } from '../logic/device.js';
import { loadText, saveText } from './storage.js';

const FAILED = 'glina.failed';     // the game said it failed: context lost or a start that threw
const STARTING = 'glina.starting'; // set while a phone starts; still set at the next load = it was killed
const STARTS = 'glina.starts';     // how many starts of this version have failed
const STEADY = 8000;               // ms of running after which the run counts as a good one

export function isTouch(win) {
  return !!win.matchMedia?.('(pointer: coarse)').matches;
}

export function readDevice(win, gl) {
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  return {
    coarse: isTouch(win),
    screen: Math.min(win.screen.width, win.screen.height),
    gpu: String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)),
    maxTexture: gl.getParameter(gl.MAX_TEXTURE_SIZE),
  };
}

// enabled: false in the tools' captures and with ?nosave, which leave storage alone. A phone that
// runs short of memory has its page killed without a word, so there the start itself is watched, but
// only while the page is in view: a phone clears away hidden pages whether they run well or not.
export function createGuard(win, enabled, version) {
  const watch = enabled && isTouch(win);
  let record = null, steady = false;
  if (enabled) {
    const failed = loadText(FAILED) === '1' || (watch && loadText(STARTING) === '1');
    record = countStart(readStarts(loadText(STARTS)), failed, version);
    saveText(STARTS, JSON.stringify(record));
    saveText(FAILED, '0'); // counted now
  }
  if (watch) {
    const mark = () => saveText(STARTING, win.document.hidden || steady ? '0' : '1');
    mark();
    win.document.addEventListener('visibilitychange', mark);
    // leaving in the ordinary way says goodbye; a killed page does not
    win.addEventListener('pagehide', () => saveText(STARTING, '0'));
  }
  let trusted = 0;
  return {
    failed: !!record && startsLow(record),
    // true when it counts, and the next start is a low one
    fail() {
      if (!enabled || win.document.hidden) return false;
      win.clearTimeout(trusted);
      saveText(FAILED, '1');
      return true;
    },
    running() {
      if (!enabled) return;
      trusted = win.setTimeout(() => {
        steady = true;
        saveText(STARTING, '0');
        saveText(STARTS, JSON.stringify({ ...record, owed: 0 }));
      }, STEADY);
    },
  };
}
