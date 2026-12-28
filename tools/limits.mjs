// Counts what every shader program asks of the graphics chip and compares it with the least a phone
// may offer: 16 textures per stage, 32 in all, 15 vectors between the stages.
//   node tools/limits.mjs
// It draws one view per variant in headless Chrome, then links each stage on its own to see which
// samplers that stage really uses.
import { open } from './shot.mjs';

const LIMIT = { vs: 16, fs: 16, both: 32, varyings: 15 };
// tier 0 full, 1 phone, 2 lowest; SOFT_HEIGHT is compiled in where float textures are not filtered
const RUNS = [['full', 0, []], ['phone', 1, []], ['phone, no float filtering', 1, ['OES_texture_float_linear']], ['lowest', 2, ['OES_texture_float_linear']]];

function watch(hidden) {
  const gl = WebGL2RenderingContext.prototype, programs = (window.__programs = []);
  const { getExtension, shaderSource, attachShader, linkProgram } = gl;
  gl.getExtension = function (n) { return hidden.includes(n) ? null : getExtension.call(this, n); };
  gl.shaderSource = function (s, src) { s.__src = src; return shaderSource.call(this, s, src); };
  gl.attachShader = function (p, s) { (p.__src ??= {})[this.getShaderParameter(s, this.SHADER_TYPE) === this.VERTEX_SHADER ? 'vs' : 'fs'] = s.__src; return attachShader.call(this, p, s); };
  gl.linkProgram = function (p) { programs.push(p); return linkProgram.call(this, p); };
  window.__count = () => {
    const c = document.getElementById('view').getContext('webgl2');
    const SAMPLERS = new Set(['SAMPLER_2D', 'SAMPLER_3D', 'SAMPLER_CUBE', 'SAMPLER_2D_SHADOW', 'SAMPLER_2D_ARRAY', 'SAMPLER_2D_ARRAY_SHADOW',
      'SAMPLER_CUBE_SHADOW', 'INT_SAMPLER_2D', 'UNSIGNED_INT_SAMPLER_2D', 'INT_SAMPLER_2D_ARRAY', 'UNSIGNED_INT_SAMPLER_2D_ARRAY',
      'INT_SAMPLER_3D', 'UNSIGNED_INT_SAMPLER_3D'].map((n) => c[n]));
    const build = (vs, fs) => {
      const p = c.createProgram();
      for (const [type, src] of [[c.VERTEX_SHADER, vs], [c.FRAGMENT_SHADER, fs]]) {
        const s = c.createShader(type);
        c.shaderSource(s, src);
        c.compileShader(s);
        c.attachShader(p, s);
      }
      linkProgram.call(c, p);
      if (!c.getProgramParameter(p, c.LINK_STATUS)) throw new Error(c.getProgramInfoLog(p) || 'a stage did not compile');
      return p;
    };
    const samplers = (p) => {
      let n = 0;
      for (let i = 0; i < c.getProgramParameter(p, c.ACTIVE_UNIFORMS); i++) {
        const u = c.getActiveUniform(p, i);
        if (SAMPLERS.has(u.type)) n += u.size;
      }
      return n;
    };
    const declarations = (src, word) => {
      const seen = new Map();
      const re = new RegExp(`^[ \\t]*((?:(?:flat|smooth|centroid)\\s+)*)${word}\\s+(?:(?:lowp|mediump|highp)\\s+)?(\\w+)\\s+([^;(){}]+);`, 'gm');
      for (const [, qualifier, type, names] of src.matchAll(re)) {
        for (const name of names.split(',')) seen.set(name.trim(), { qualifier, type });
      }
      return seen;
    };
    const rows = ({ type }, name) => (/^mat(\d)/.exec(type)?.[1] ?? 1) * Number(/\[(\d+)\]/.exec(name)?.[1] ?? 1);
    return window.__programs.map((p) => {
      const { vs, fs } = p.__src;
      const empty = '#version 300 es\nprecision mediump float;\nout vec4 nothing;\nvoid main() { nothing = vec4(0.0); }\n';
      const inputs = declarations(fs, 'in');
      const feed = '#version 300 es\nprecision highp float;\nprecision highp int;\n'
        + [...inputs].map(([name, d]) => `${d.qualifier}out ${d.type} ${name};`).join('\n') + '\nvoid main() { gl_Position = vec4(0.0); }\n';
      const a = samplers(build(vs, empty)), b = samplers(build(feed, fs));
      return { vs: a, fs: b, both: a + b, varyings: [...inputs].reduce((n, [name, d]) => n + Number(rows(d, name)), 0) };
    });
  };
}

const session = await open();
const stop = setTimeout(() => { session.browser.process()?.kill('SIGKILL'); console.error('limits: took too long'); process.exit(3); }, 240000);
const problems = [];
try {
  for (const [name, tier, hidden] of RUNS) {
    const page = await session.browser.newPage();
    await page.evaluateOnNewDocument(watch, hidden);
    await page.setViewport({ width: 320, height: 200 });
    await page.goto(`http://127.0.0.1:${session.port}/?s=800&v=15&frames=12&nosave=1&tier=${tier}`);
    await page.waitForFunction('window.__ready || window.__failed', { timeout: 90000, polling: 100 });
    const failed = await page.evaluate(() => window.__failed);
    if (failed) throw new Error(`${name}: ${failed}`);
    const list = await page.evaluate(() => window.__count());
    const most = {};
    for (const key in LIMIT) {
      most[key] = Math.max(...list.map((p) => p[key]));
      if (most[key] > LIMIT[key]) problems.push(`${name}: ${key} ${most[key]} is over ${LIMIT[key]}`);
    }
    console.log(`${name.padEnd(26)} ${list.length} programs; most textures: vertex ${most.vs}, fragment ${most.fs}, both ${most.both}; most varying vectors ${most.varyings}`);
    await page.close();
  }
} finally {
  clearTimeout(stop);
  await session.close();
}
if (problems.length) console.error(problems.join('\n'));
process.exit(problems.length ? 1 : 0);
