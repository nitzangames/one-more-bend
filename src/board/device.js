// What the browser says about the machine, and a memory of a start that failed: the next load then
// takes the lowest settings. logic/device.js makes the choice.
import { loadText, saveText } from './storage.js';

const FAILED = 'glina.failed';     // the game said it failed: context lost or a start that threw
const STARTING = 'glina.starting'; // set while a phone starts; still set at the next load = it was killed
const STEADY = 8000;               // ms of running after which the device is trusted again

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
// runs short of memory has its page killed without a word, so there the start itself is watched.
export function createGuard(win, enabled) {
  const watch = enabled && isTouch(win);
  const failed = enabled && (loadText(FAILED) === '1' || (watch && loadText(STARTING) === '1'));
  if (watch) {
    saveText(STARTING, '1');
    // leaving in the ordinary way says goodbye; a killed page does not
    win.addEventListener('pagehide', () => saveText(STARTING, '0'));
  }
  let trusted = 0;
  return {
    failed,
    fail() {
      if (!enabled) return;
      win.clearTimeout(trusted);
      saveText(FAILED, '1');
    },
    running() {
      if (!enabled) return;
      trusted = win.setTimeout(() => {
        saveText(STARTING, '0');
        saveText(FAILED, '0');
      }, STEADY);
    },
  };
}
