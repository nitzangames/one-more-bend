// Makes the pictures for the two listings from the game itself: headless Chrome draws the same
// views the game draws, the title is laid over the two thumbnails, and the result is scaled down.
//   node tools/release-art.mjs [name ...]     (names as below; none makes all seven)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { open } from './shot.mjs';
import { ROOT } from './serve.mjs';

// render: the size the game draws at; crop: the part kept (x, y, w, h); size: what is saved.
// Drawing taller or wider than the crop puts the car low or to one side, clear of the title.
const PICTURES = {
  'thumbnail-512.png': { query: 'film=100&turntable=28&dist=6.9&h=1.45', render: [1024, 1300], crop: [0, 0, 1024, 1024], size: [512, 512], title: 'square' },
  'thumbnail-1280x720.png': { query: 'film=100&turntable=28&dist=7.2&h=1.5', render: [1800, 810], crop: [0, 45, 1280, 720], size: [1280, 720], title: 'wide' },
  'harmony/01.jpg': { query: 'film=100' }, // dawn, the mist bend above the lake
  'harmony/02.jpg': { query: 'film=172' }, // the valley and the road winding up it
  'harmony/03.jpg': { query: 'film=229' }, // lightning over the stone bridge
  'harmony/04.jpg': { query: 's=9052&v=18&seed=3' }, // a bend of the endless drive
  'harmony/05.jpg': { query: 'film=385' }, // sunrise in the village
};

const TITLE = {
  square: `<div style="position:absolute;left:0;top:0;width:1024px;height:520px;background:linear-gradient(rgba(8,12,16,.82),rgba(8,12,16,.5) 55%,rgba(8,12,16,0))"></div>
    <div style="position:absolute;left:0;top:34px;width:1024px;text-align:center">
      <div class="t" style="font-size:190px">ONE MORE</div><div class="t" style="font-size:262px;margin-top:-20px">BEND</div></div>`,
  wide: `<div style="position:absolute;left:0;top:0;width:800px;height:720px;background:linear-gradient(90deg,rgba(8,12,16,.8),rgba(8,12,16,.45) 55%,rgba(8,12,16,0))"></div>
    <div style="position:absolute;left:56px;top:74px">
      <div class="t" style="font-size:112px">ONE MORE</div><div class="t" style="font-size:208px;margin-top:-8px">BEND</div>
      <div style="width:330px;height:12px;margin-top:22px;background:#c4443a;transform:skewX(-12deg)"></div></div>`,
};
const TITLE_CSS = `.t { font-family: 'Avenir Next Condensed', 'Helvetica Neue', 'Arial Narrow', sans-serif; font-weight: 800; font-style: italic;
  line-height: 0.92; letter-spacing: 0.01em; white-space: nowrap; color: #f6f3ea; text-shadow: 0 6px 24px rgba(0,0,0,.65); }`;

async function make(session, name, { query, render = [1280, 720], crop = [0, 0, ...render], size = render, title }) {
  const page = await session.browser.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warn') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewport({ width: render[0], height: render[1], deviceScaleFactor: 1 });
  await page.goto(`http://127.0.0.1:${session.port}/?${query}&nosave=1`);
  await page.waitForFunction('window.__ready || window.__failed', { timeout: 300000, polling: 50 });
  if (title) {
    // laid out inside the part that is kept
    await page.evaluate((html, css, [x, y, w, h]) => {
      document.head.insertAdjacentHTML('beforeend', `<style>${css}</style>`);
      document.body.insertAdjacentHTML('beforeend', `<div style="position:fixed;left:${x}px;top:${y}px;width:${w}px;height:${h}px">${html}</div>`);
    }, TITLE[title], TITLE_CSS, crop);
  }
  const shot = await page.screenshot({ encoding: 'base64' });
  // cut and scale in the browser, so that no image tool is needed
  const data = await page.evaluate(async (png, [x, y, w, h], [outW, outH], type) => {
    const img = new Image();
    img.src = 'data:image/png;base64,' + png;
    await img.decode();
    const c = Object.assign(document.createElement('canvas'), { width: outW, height: outH });
    const g = c.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, x, y, w, h, 0, 0, outW, outH);
    return c.toDataURL(type, 0.9).split(',')[1];
  }, shot, crop, size, name.endsWith('.jpg') ? 'image/jpeg' : 'image/png');
  const out = path.join(ROOT, 'release', name);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, Buffer.from(data, 'base64'));
  await page.close();
  console.log(`release/${name}  ${size.join('x')}  ${fs.statSync(out).size} bytes${errors.length ? '  ERRORS ' + errors[0] : ''}`);
  return errors.length;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const names = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(PICTURES);
  const session = await open();
  let bad = 0;
  for (const name of names) bad += await make(session, name, PICTURES[name]);
  await session.close();
  process.exit(bad ? 1 : 0);
}
