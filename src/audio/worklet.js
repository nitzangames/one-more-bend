// The synth on the audio thread. Live, the parameters arrive as AudioParams set each frame. For the
// offline film soundtrack the whole track (one vector per picture frame) is handed over at
// construction, so the render is the same every time.
import { createSynth, renderSynth, S_COUNT } from './synth.js';

const NAMES = [];
for (let i = 0; i < S_COUNT; i++) NAMES.push('p' + i);

class RallySynth extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return NAMES.map((name) => ({ name, defaultValue: 0, automationRate: 'k-rate' }));
  }

  constructor(options) {
    super();
    const o = options.processorOptions || {};
    this.synth = createSynth(sampleRate);
    this.p = new Float32Array(S_COUNT);
    this.track = o.track || null;
    this.rate = o.rate || 30;
    this.at = 0;
  }

  process(inputs, outputs, parameters) {
    const p = this.p, track = this.track;
    const left = outputs[0][0], right = outputs[0][1], send = outputs[1][0];
    if (track) {
      const frame = Math.min(track.length / S_COUNT - 1, Math.floor((this.at * this.rate) / sampleRate + 1e-6));
      const base = frame * S_COUNT;
      for (let i = 0; i < S_COUNT; i++) p[i] = track[base + i];
    } else {
      for (let i = 0; i < S_COUNT; i++) p[i] = parameters[NAMES[i]][0];
    }
    renderSynth(this.synth, p, left, right, send, left.length);
    this.at += left.length;
    return true;
  }
}

registerProcessor('rally-synth', RallySynth);
