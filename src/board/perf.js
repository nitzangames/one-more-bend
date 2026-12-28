// GPU time per pass with timer queries, only when asked for (?perf=1).

export const PASSES = ['upload', 'skyEnv', 'shadow', 'reflect', 'scene', 'sky', 'fogAo', 'taa', 'motion', 'fx', 'bloom', 'final'];
const FRAMES = 16;

export function createPerf(gl, enabled) {
  const on = enabled && !!gl.timer;
  const queries = [];
  if (on) for (let i = 0; i < FRAMES * PASSES.length; i++) queries.push(gl.createQuery());
  return {
    on, queries,
    busy: new Uint8Array(FRAMES * PASSES.length),
    sum: new Float64Array(PASSES.length), count: new Int32Array(PASSES.length),
    frame: 0, open: false,
  };
}

export function beginPass(gl, perf, pass) {
  if (!perf.on) return;
  const i = (perf.frame % FRAMES) * PASSES.length + pass;
  if (perf.busy[i]) return;
  perf.busy[i] = 1;
  perf.open = true;
  gl.beginQuery(gl.timer.TIME_ELAPSED_EXT, perf.queries[i]);
}

export function endPass(gl, perf) {
  if (!perf.open) return;
  perf.open = false;
  gl.endQuery(gl.timer.TIME_ELAPSED_EXT);
}

export function collect(gl, perf) {
  if (!perf.on) return;
  perf.frame++;
  const disjoint = gl.getParameter(gl.timer.GPU_DISJOINT_EXT);
  for (let i = 0; i < perf.queries.length; i++) {
    if (!perf.busy[i] || !gl.getQueryParameter(perf.queries[i], gl.QUERY_RESULT_AVAILABLE)) continue;
    perf.busy[i] = 0;
    if (disjoint || perf.frame < 8) continue;
    const p = i % PASSES.length;
    perf.sum[p] += gl.getQueryParameter(perf.queries[i], gl.QUERY_RESULT) / 1e6;
    perf.count[p]++;
  }
}

export function perfReport(perf) {
  const passes = {};
  let total = 0;
  for (let p = 0; p < PASSES.length; p++) {
    const ms = perf.count[p] ? perf.sum[p] / perf.count[p] : 0;
    passes[PASSES[p]] = +ms.toFixed(3);
    total += ms;
  }
  return { gpu: +total.toFixed(3), passes };
}
