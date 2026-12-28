// Fullscreen, where the browser and the frame round us allow it (an iPhone has none for a page).
export function canFullscreen(doc) {
  const el = doc.documentElement;
  return !!((doc.fullscreenEnabled || doc.webkitFullscreenEnabled) && (el.requestFullscreen || el.webkitRequestFullscreen));
}

export function isFullscreen(doc) {
  return !!(doc.fullscreenElement || doc.webkitFullscreenElement);
}

// Must be called from inside a click or key press, or the browser refuses.
export function setFullscreen(doc, on) {
  if (!canFullscreen(doc) || on === isFullscreen(doc)) return;
  const el = doc.documentElement;
  const run = on ? (el.requestFullscreen || el.webkitRequestFullscreen).bind(el) : (doc.exitFullscreen || doc.webkitExitFullscreen).bind(doc);
  try {
    run()?.catch?.((e) => console.info('full screen refused:', e.message));
  } catch (e) {
    console.info('full screen refused:', e.message);
  }
}
