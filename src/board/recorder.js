// V: the canvas and the sound captured with MediaRecorder and handed to the browser as a download.
// Follows gd.recording; a failure is staged back as gd.inRecordFail.
const TYPES = [
  'video/mp4;codecs=avc1.640033,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a', 'video/webm;codecs=vp9,opus', 'video/webm',
];
const VIDEO_BITS = 24e6, AUDIO_BITS = 192e3, FPS = 60;

export function createRecorder(canvas, audio, onSaved) {
  return { canvas, audio, onSaved, media: null };
}

function pad(n) {
  return String(n).padStart(2, '0');
}

function save(rec, chunks, type) {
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
  rec.onSaved(name);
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
    media.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    media.onstop = () => {
      for (const track of stream.getVideoTracks()) track.stop();
      if (chunks.length) save(rec, chunks, type);
    };
    media.start(1000);
    rec.media = media;
    return true;
  } catch (e) {
    console.info('recording failed:', e.message);
    return false;
  }
}

export function syncRecorder(rec, gd) {
  if (gd.recording && !rec.media) {
    if (!start(rec)) gd.inRecordFail = 1;
  } else if (!gd.recording && rec.media) {
    rec.media.stop();
    rec.media = null;
  }
}
