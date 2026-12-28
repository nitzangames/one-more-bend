// A plain message over everything, for when the game cannot run. Made without the interface, which
// may not exist yet.
export function showNotice(doc, text, offerReload) {
  doc.getElementById('loading')?.remove();
  if (doc.getElementById('notice')) return;
  const box = doc.createElement('div');
  box.id = 'notice';
  box.setAttribute('role', 'alert');
  box.style.cssText = 'position:fixed;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;'
    + 'padding:24px;box-sizing:border-box;text-align:center;background:#0d1114;color:#eef2f4;font:400 17px/1.6 system-ui,sans-serif;z-index:10';
  const words = doc.createElement('p');
  words.textContent = text;
  words.style.cssText = 'max-width:34em;margin:0';
  box.append(words);
  if (offerReload) {
    const again = doc.createElement('button');
    again.type = 'button';
    again.textContent = 'Reload';
    again.style.cssText = 'font:inherit;color:#eef2f4;background:#1c2730;border:1px solid #8a99a3;border-radius:6px;padding:10px 26px;min-height:48px';
    again.addEventListener('click', () => doc.defaultView.location.reload());
    box.append(again);
  }
  doc.body.append(box);
}
