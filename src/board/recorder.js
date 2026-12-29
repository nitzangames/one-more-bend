// V: the canvas and the sound captured with MediaRecorder and handed to the browser as a download.
// Follows gd.recording; a failure is staged back as gd.inRecordFail, and a recording that ends for any
// other reason than the player's (cutRecording, or by itself) as gd.inRecordEnd.
const TYPES = [
  'video/mp4;codecs=avc1.640033,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a', 'video/webm;codecs=vp9,opus', 'video/webm',
];
const VIDEO_BITS = 24e6, AUDIO_BITS = 192e3, FPS = 60;
const SHORTEST = 200; // ms; a file stopped sooner may hold no picture at all

// onSaved(name, why): why is '' when the player stopped it; name is null when there was nothing to save.
export function createRecorder(canvas, audio, onSaved) {
  return { canvas, audio, onSaved, media: null, cut: false };
}

function pad(n) {
  return String(n).padStart(2, '0');
}

function save(rec, chunks, type, why) {
  const d = new Date();
  const name = `one-more-bend-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`
    + (type.startsWith('video/mp4') ? '.mp4' : '.webm');
  const url = URL.createObjectURL(new Blob(chunks, { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  rec.onSaved(name, why);
}

function start(rec) {
  if (!window.MediaRecorder || !rec.canvas.captureStream) return false;
  const type = TYPES.find((t) => MediaRecorder.isTypeSupported(t));
  if (!type) return false;
  try {
    const stream = rec.canvas.captureStream(FPS);
    if (rec.audio.tap) for (const track of rec.audio.tap.stream.getAudioTracks()) stream.addTrack(track);
    const media = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: VIDEO_BITS, audioBitsPerSecond: AUDIO_BITS });
    const chunks = [];
    let began = 0;
    media.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    media.onerror = (e) => console.info('recording failed:', e.error?.message ?? e.type);
    media.onstop = () => {
      for (const track of stream.getVideoTracks()) track.stop();
      if (rec.media === media) cutRecording(rec, 'ended'); // nobody asked it to
      const why = media.why ?? '';
      if (chunks.length && (media.stopped ?? performance.now()) - began >= SHORTEST) save(rec, chunks, type, why);
      else rec.onSaved(null, why);
    };
    media.start(1000);
    began = performance.now();
    rec.media = media;
    return true;
  } catch (e) {
    console.info('recording failed:', e.message);
    return false;
  }
}

// Ends a recording the player has not asked to end; what there is still gets saved. The recording
// takes in nothing drawn after this, so it is safe to resize the canvas right away.
export function cutRecording(rec, why) {
  const media = rec.media;
  if (!media) return;
  rec.media = null;
  rec.cut = true;
  media.why = why;
  media.stopped = performance.now();
  if (media.state !== 'inactive') media.stop();
  for (const track of media.stream.getVideoTracks()) track.stop();
}

export function syncRecorder(rec, gd) {
  if (rec.cut) {
    // the game hears of it first, or it would start another
    rec.cut = false;
    gd.inRecordEnd = 1;
  } else if (gd.recording && !rec.media) {
    if (!start(rec)) gd.inRecordFail = 1;
  } else if (!gd.recording && rec.media) {
    rec.media.stopped = performance.now();
    rec.media.stop();
    rec.media = null;
  }
}
