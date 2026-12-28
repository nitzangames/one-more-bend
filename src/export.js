// The film rendered offline for tools/film.mjs: frame by frame at a fixed step, never on the clock, so
// two runs give the same pictures. Each shot starts from a fresh seek and runs up to its cut for
// `warm` frames, so that the temporal filter, streaming and spray are settled in its first frame. The
// sound track is the synth's parameters collected frame by frame and rendered offline at the end.
import { filmSeek, stepFilm } from './logic/logic.js';
import { filmShotOf } from './logic/film.js';
import { soundParams } from './audio/params.js';
import { S_COUNT } from './audio/synth.js';
import { renderBoard, resizeBoard } from './board/board.js';
import { renderSoundtrack } from './board/audio.js';

const WARM_S = 1.2;
const STATS_W = 1280, STATS_H = 720;

async function post(url, body) {
  const r = await fetch(url, { method: 'POST', body });
  if (!r.ok) throw new Error(`${url}: ${r.status} ${await r.text()}`);
}

function picture(src, w, h) {
  const c = new OffscreenCanvas(w, h), g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high';
  g.drawImage(src, 0, 0, w, h);
  return g.getImageData(0, 0, w, h).data;
}

// opts: width, height, scale (internal render scale), from, to (film frames), smooth (60 fps),
// stats ({ every, boxes: { frame: box }, module: url of the comparison } or null), stills ({ frame: name } or null)
export async function createExport(board, gd, balance, opts) {
  const film = balance.film;
  const { width, height, from, to, smooth } = opts;
  resizeBoard(board, width, height, 1, opts.scale);
  const gl = board.gl;
  const fps = smooth ? 60 : film.fps;
  const perFrame = fps / film.fps; // output frames per film frame
  const warm = Math.round(WARM_S * fps);
  const pixels = new Uint8Array(width * height * 4);
  const track = new Float32Array((to - from + 1) * perFrame * S_COUNT);
  const vector = new Float32Array(S_COUNT);
  const toneStats = opts.stats ? await import(opts.stats.module) : null; // the tool's own, not shipped
  let out = 0;
  gd.filmExact = smooth ? 0 : 1;

  function draw(index, shotIndex, dt) {
    // the jitter and grain follow the frame's place in its shot, not how many were drawn before
    board.frame.index = shotIndex * 4096 + index;
    renderBoard(board, gd, balance, dt);
  }

  async function mockup(frame) {
    const r = await fetch(`export/mockup/${frame}`);
    return r.ok ? createImageBitmap(await r.blob()) : null;
  }

  // One shot, from its cut to its last wanted frame. Returns its timing and colour difference.
  async function shot(index) {
    const s = film.shots[index];
    const first = s.first, last = Math.min(to, s.first + s.frames - 1);
    if (last < from || first > to) return null;
    const t0 = performance.now();
    filmSeek(gd, balance, first, warm / fps);
    board.frame.reset = true;
    // motion blur spans one source frame between drawn pictures, one output frame at 60 fps
    const dt = smooth ? 1 / 60 : 1 / film.sourceFps;
    for (let k = -warm; k < 0; k++) {
      stepFilm(gd, balance, k / fps, 1 / fps);
      draw(k + warm, index, k === -warm ? 0 : dt);
    }
    const setup = performance.now() - t0;
    let rendered = 0, repeated = 0, diff = 0, compared = 0;
    for (let j = 0; j <= (last - first) * perFrame + perFrame - 1; j++) {
      const frame = first + Math.floor(j / perFrame);
      stepFilm(gd, balance, j / fps + 1e-9, 1 / fps);
      // where the video repeats a frame the picture before is used again, not drawn again
      const same = !smooth && s.duplicates.includes(frame);
      if (!same) {
        draw(j + warm, index, dt);
        if (frame >= from) rendered++;
      }
      if (frame < from) {
        if (!same) gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        continue;
      }
      if (!same) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      } else repeated++;
      const error = gl.getError();
      if (error) console.error('GL error 0x' + error.toString(16));
      soundParams(gd, balance, vector);
      track.set(vector, out * S_COUNT);
      // measured and saved before the await, while the canvas still holds this frame
      let ours = null;
      const wantStats = toneStats && j % perFrame === 0 && (frame - first) % opts.stats.every === 0;
      if (wantStats) ours = picture(board.canvas, STATS_W, STATS_H);
      const still = opts.stills && j % perFrame === 0 ? opts.stills[frame] : undefined;
      if (still) await post(`export/still?name=${still}`, await new Promise((resolve) => board.canvas.toBlob(resolve, 'image/png')));
      await post(`export/frame?n=${out}`, pixels);
      out++;
      if (wantStats) {
        const ref = await mockup(frame);
        if (ref) {
          diff += toneStats.compare(picture(ref, STATS_W, STATS_H), ours, STATS_W, STATS_H, opts.stats.boxes[frame] ?? null, null).mean;
          compared++;
        }
      }
    }
    return {
      shot: index + 1, first: Math.max(from, first), last, rendered, repeated, setupMs: setup,
      totalMs: performance.now() - t0, deltaE: compared ? diff / compared : null, compared,
    };
  }

  // The sound of everything posted, as interleaved 16 bit stereo.
  async function sound() {
    const buffer = await renderSoundtrack(track.subarray(0, out * S_COUNT), fps, out / fps);
    const l = buffer.getChannelData(0), r = buffer.getChannelData(1);
    const pcm = new Int16Array(l.length * 2);
    for (let i = 0; i < l.length; i++) {
      pcm[i * 2] = Math.round(Math.max(-1, Math.min(1, l[i])) * 32767);
      pcm[i * 2 + 1] = Math.round(Math.max(-1, Math.min(1, r[i])) * 32767);
    }
    await post(`export/audio?rate=${buffer.sampleRate}`, pcm);
    return { frames: out, fps };
  }

  return { shot, sound, shots: film.shots.length, firstShot: filmShotOf(film, from) };
}
