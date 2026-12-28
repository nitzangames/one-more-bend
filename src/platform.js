// Which site this copy is built for and what that site allows. tools/release.mjs writes
// <meta name="platform"> into the copy for each site; a checkout has none.
export const HOTKEY = 'F2';             // Harmony's own default is Shift+Tab
export const BADGE_CORNER = 'top-left'; // the one corner none of our buttons use
const ATTACH_WAIT = 30000, POLL = 100;

export function platformOf(doc) {
  const name = doc.querySelector('meta[name="platform"]')?.content ?? '';
  return {
    name,
    harmony: name === 'harmony',
    record: name !== 'nitzan', // nitzan.games frames a game without permission to download
  };
}

// Attaches Harmony's overlay when its loader arrives. The game never waits for it and plays on if it
// never comes. onOpen and onClose follow the overlay.
export function attachHarmony(win, onOpen, onClose) {
  let left = ATTACH_WAIT / POLL;
  const failed = (error) => win.console.info('Harmony is not available:', error?.code ?? error?.message ?? error);
  const poll = () => {
    if (!win.PlayHarmony) {
      if (--left > 0) win.setTimeout(poll, POLL);
      return;
    }
    new Promise((resolve) => resolve(win.PlayHarmony.attach({ hotkey: { key: HOTKEY }, badgeCorner: BADGE_CORNER })))
      .then((harmony) => {
        harmony.on('open', onOpen);
        harmony.on('close', onClose);
        if (harmony.isOpen()) onOpen();
      })
      .catch(failed);
  };
  poll();
}
