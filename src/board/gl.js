// Thin helpers over raw WebGL2: context, programs, textures, framebuffers. Everything here runs at
// load time; the frame loop only binds what these created.

// Texture units are fixed for every program that declares one of these samplers.
export const UNITS = {
  uHeightNear: 0, uHeightFar: 1, uMaskNear: 2, uShadowMap: 3, uSkyEnv: 4, uNoise2D: 5, uNoise3D: 6,
  uMatAlbedo: 7, uMatNormal: 8, uFoliageAlbedo: 9, uFoliageNormal: 10, uImpostorAlbedo: 11,
  uImpostorNormal: 12, uLivery: 13, uTex0: 14, uTex1: 15, uPaintMap: 16,
  // post passes own the upper units between passes; scene modules rebind theirs every draw
  uTex2: 13, uTex3: 12, uTex4: 11,
};
export const BLOCKS = { Frame: 0, Pass: 1 };

// An error whose message is meant for the player: the device cannot run the game.
function unsupported(message) {
  const error = new Error(message);
  error.plain = true;
  return error;
}

// preserve: keep the drawn picture readable after it is shown (the tools need it; a phone pays for it)
export function createContext(canvas, preserve = true) {
  const gl = canvas.getContext('webgl2', {
    antialias: false, alpha: false, depth: false, stencil: false,
    powerPreference: 'high-performance', preserveDrawingBuffer: preserve,
  });
  if (!gl) throw unsupported('This game needs WebGL 2, which this browser does not offer here. An up-to-date browser usually does.');
  // the game draws into floating point pictures: full floats where it can, else half floats
  gl.fullFloat = !!gl.getExtension('EXT_color_buffer_float');
  if (!gl.fullFloat && !gl.getExtension('EXT_color_buffer_half_float')) {
    throw unsupported('This graphics chip cannot draw the game: it has no floating point pictures.');
  }
  // the ground heights are full float textures; many phones cannot filter those (see SOFT_HEIGHT)
  gl.floatLinear = !!gl.getExtension('OES_texture_float_linear');
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  gl.aniso = aniso ? aniso.TEXTURE_MAX_ANISOTROPY_EXT : 0;
  gl.parallel = gl.getExtension('KHR_parallel_shader_compile');
  gl.timer = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  // reverse-Z needs a 0..1 clip range to keep its precision; without it depth is remapped
  const clip = gl.getExtension('EXT_clip_control');
  gl.zeroToOne = !!clip;
  if (clip) clip.clipControlEXT(clip.LOWER_LEFT_EXT, clip.ZERO_TO_ONE_EXT);
  return gl;
}

const pending = [];

function shader(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  return s;
}

// Starts compiling and linking; finishPrograms waits for all of them and reports errors.
export function createProgram(gl, name, vsSource, fsSource) {
  // without float filtering the shaders blend the height texels themselves (glsl/common.js)
  const soft = (src) => (gl.floatLinear ? src : src.replace('\n', '\n#define SOFT_HEIGHT\n'));
  const vs = soft(vsSource), fs = soft(fsSource);
  const p = gl.createProgram();
  const v = shader(gl, gl.VERTEX_SHADER, vs);
  const f = shader(gl, gl.FRAGMENT_SHADER, fs);
  gl.attachShader(p, v);
  gl.attachShader(p, f);
  gl.linkProgram(p);
  const prog = { name, p, v, f, vs, fs };
  pending.push(prog);
  return prog;
}

function numbered(src) {
  return src.split('\n').map((l, i) => `${i + 1}: ${l}`).join('\n');
}

export async function finishPrograms(gl) {
  if (gl.parallel) {
    for (const prog of pending) {
      while (!gl.getProgramParameter(prog.p, gl.parallel.COMPLETION_STATUS_KHR)) {
        await new Promise((r) => setTimeout(r, 4));
      }
    }
  }
  for (const prog of pending) {
    if (!gl.getProgramParameter(prog.p, gl.LINK_STATUS)) {
      for (const [sh, src] of [[prog.v, prog.vs], [prog.f, prog.fs]]) {
        if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
          const log = gl.getShaderInfoLog(sh);
          const at = Number(/0:(\d+)/.exec(log)?.[1] || 0);
          const lines = numbered(src).split('\n').slice(Math.max(0, at - 4), at + 3).join('\n');
          throw new Error(`shader ${prog.name}: ${log}\n${lines}`);
        }
      }
      throw new Error(`link ${prog.name}: ${gl.getProgramInfoLog(prog.p)}`);
    }
    gl.useProgram(prog.p);
    for (const block in BLOCKS) {
      const i = gl.getUniformBlockIndex(prog.p, block);
      if (i !== gl.INVALID_INDEX) gl.uniformBlockBinding(prog.p, i, BLOCKS[block]);
    }
    for (const sampler in UNITS) {
      const loc = gl.getUniformLocation(prog.p, sampler);
      if (loc) gl.uniform1i(loc, UNITS[sampler]);
    }
    gl.deleteShader(prog.v);
    gl.deleteShader(prog.f);
    prog.vs = prog.fs = '';
  }
  pending.length = 0;
}

export function uniform(gl, prog, name) {
  return gl.getUniformLocation(prog.p, name);
}

// opts: filter (LINEAR), mip (bool), wrap (CLAMP_TO_EDGE), aniso, levels
export function createTexture(gl, target, internal, w, h, depth, opts = {}) {
  const t = gl.createTexture();
  gl.activeTexture(gl.TEXTURE15);
  gl.bindTexture(target, t);
  const levels = opts.mip ? 1 + Math.floor(Math.log2(Math.max(w, h))) : 1;
  if (target === gl.TEXTURE_3D || target === gl.TEXTURE_2D_ARRAY) gl.texStorage3D(target, levels, internal, w, h, depth);
  else gl.texStorage2D(target, levels, internal, w, h);
  const filter = opts.filter ?? gl.LINEAR;
  const min = !opts.mip ? filter : filter === gl.LINEAR ? gl.LINEAR_MIPMAP_LINEAR : gl.NEAREST_MIPMAP_NEAREST;
  const wrap = opts.wrap ?? gl.CLAMP_TO_EDGE;
  gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, min);
  gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, filter);
  gl.texParameteri(target, gl.TEXTURE_WRAP_S, wrap);
  gl.texParameteri(target, gl.TEXTURE_WRAP_T, wrap);
  if (target === gl.TEXTURE_3D) gl.texParameteri(target, gl.TEXTURE_WRAP_R, wrap);
  if (opts.aniso && gl.aniso) gl.texParameterf(target, gl.aniso, opts.aniso);
  return t;
}

export function createTarget(gl, internal, w, h, opts) {
  return createTexture(gl, gl.TEXTURE_2D, internal, w, h, 1, opts);
}

// colors: textures for attachments 0..n-1; depth: optional depth texture.
export function createFramebuffer(gl, colors, depth) {
  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  const bufs = [];
  for (let i = 0; i < colors.length; i++) {
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, colors[i], 0);
    bufs.push(gl.COLOR_ATTACHMENT0 + i);
  }
  if (depth) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0);
  if (bufs.length) gl.drawBuffers(bufs);
  const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
  if (status !== gl.FRAMEBUFFER_COMPLETE) throw new Error('framebuffer incomplete 0x' + status.toString(16));
  return fbo;
}

export function bindTexture(gl, unit, target, tex) {
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(target, tex);
}
