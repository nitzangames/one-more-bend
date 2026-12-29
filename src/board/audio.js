// Sound out: the synth worklet, a reverb for the thunder (its impulse made here), the master level and
// a tap for the recorder. Live it starts on the first key or click; renderSoundtrack runs the same
// graph offline for the film. Reads gd only.
import { soundParams } from '../audio/params.js';
import { S_COUNT } from '../audio/synth.js';

const WORKLET = new URL('../audio/worklet.js', import.meta.url).href;

// A valley's echo: stereo noise dying away over `seconds`, duller as it goes. Seeded.
function impulse(ctx, seconds) {
  const n = Math.round(seconds * ctx.sampleRate);
  const buffer = ctx.createBuffer(2, n, ctx.sampleRate);
  let x = 1234567;
  for (let c = 0; c < 2; c++) {
    const data = buffer.getChannelData(c);
    let low = 0;
    for (let i = 0; i < n; i++) {
      x ^= x << 13;
      x ^= x >>> 17;
      x ^= x << 5;
      const t = i / n;
      low += ((x >>> 0) / 2147483648 - 1 - low) * (0.5 - 0.42 * t);
      // a few hundredths of silence, then the walls of the valley answer
      data[i] = i < ctx.sampleRate * 0.06 ? 0 : low * Math.exp(-t * 5.5) * 0.45;
    }
  }
  return buffer;
}

// synth -> master, and its second output (thunder) -> reverb -> master
function graph(ctx, options) {
  const node = new AudioWorkletNode(ctx, 'rally-synth', {
    numberOfInputs: 0, numberOfOutputs: 2, outputChannelCount: [2, 1], processorOptions: options,
  });
  const reverb = ctx.createConvolver();
  reverb.normalize = false;
  reverb.buffer = impulse(ctx, 3.2);
  const wet = ctx.createGain();
  wet.gain.value = 0.16;
  const master = ctx.createGain();
  node.connect(master, 0);
  node.connect(reverb, 1);
  reverb.connect(wet).connect(master);
  return { node, master };
}

export function createAudio() {
  return {
    ctx: null, node: null, master: null, tap: null, params: null, ready: false, level: -1,
    values: new Float32Array(S_COUNT), sent: new Float32Array(S_COUNT).fill(NaN),
  };
}

// Call from a key or pointer press. Safe to call again: it only resumes.
export async function startAudio(audio) {
  if (audio.ctx) {
    // 'suspended', or 'interrupted' on a phone after a call or another app
    if (audio.ctx.state !== 'running' && !document.hidden) audio.ctx.resume().catch(() => {});
    return;
  }
  const Ctx = window.AudioContext;
  // a finger coming down is not yet a gesture to the browser, only its lifting: wait for that
  if (!Ctx || navigator.userActivation?.hasBeenActive === false) return;
  const ctx = new Ctx({ latencyHint: 'interactive' });
  audio.ctx = ctx;
  // made before the worklet loads, so that a recording started by this same press has the track
  audio.tap = ctx.createMediaStreamDestination();
  try {
    await ctx.audioWorklet.addModule(WORKLET);
  } catch (e) {
    // the file did not arrive: put everything back, so that the next key press or touch asks again
    audio.ctx = null;
    audio.tap = null;
    ctx.close().catch(() => {});
    throw e;
  }
  const g = graph(ctx, {});
  g.master.gain.value = 0;
  g.master.connect(ctx.destination);
  g.master.connect(audio.tap);
  audio.params = [];
  for (let i = 0; i < S_COUNT; i++) audio.params.push(g.node.parameters.get('p' + i));
  audio.node = g.node;
  audio.master = g.master;
  audio.ready = true;
}

// Once per frame. Silent while paused, muted or covered by a site's overlay.
export function updateAudio(audio, gd, balance) {
  if (!audio.ready) return;
  soundParams(gd, balance, audio.values);
  for (let i = 0; i < S_COUNT; i++) {
    if (audio.values[i] === audio.sent[i]) continue;
    audio.sent[i] = audio.values[i];
    audio.params[i].value = audio.values[i];
  }
  const level = gd.muted || gd.paused || gd.hold || gd.filmPrep >= 0 ? 0 : gd.volume * gd.volume * 1.5625; // 0.8 plays at full level
  if (level !== audio.level) {
    audio.level = level;
    audio.master.gain.setTargetAtTime(level, audio.ctx.currentTime, 0.08);
  }
}

export function suspendAudio(audio, hidden) {
  if (!audio.ctx) return;
  if (hidden) audio.ctx.suspend().catch(() => {});
  else audio.ctx.resume().catch(() => {}); // a phone may want a touch first; the next one wakes it
}

// The film's soundtrack from its parameter track (rate vectors per second): a stereo AudioBuffer.
export async function renderSoundtrack(track, rate, seconds, sampleRate = 48000) {
  const ctx = new OfflineAudioContext(2, Math.round(seconds * sampleRate), sampleRate);
  await ctx.audioWorklet.addModule(WORKLET);
  const g = graph(ctx, { track, rate });
  // short fades, so the file neither starts nor ends on a click
  g.master.gain.setValueAtTime(0, 0);
  g.master.gain.linearRampToValueAtTime(1, 0.12);
  g.master.gain.setValueAtTime(1, Math.max(0.12, seconds - 0.25));
  g.master.gain.linearRampToValueAtTime(0, seconds);
  g.master.connect(ctx.destination);
  return ctx.startRendering();
}
