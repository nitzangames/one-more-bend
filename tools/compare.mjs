// Reference frame on the left, our render on the right: shots/cmp_<shot>.png.
//   node tools/compare.mjs <shot...|all> [--stats]
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './serve.mjs';
import { capture, open } from './shot.mjs';

const ALL = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2', 'C3', 'C4', 'D1', 'D2', 'E1', 'E2'];
const args = process.argv.slice(2);
const stats = args.includes('--stats');
let names = args.filter((a) => a !== '--stats');
if (!names.length) {
  console.log('usage: node tools/compare.mjs <shot...|all> [--stats]');
  process.exit(2);
}
if (names[0] === 'all') names = ALL;

const session = await open();
const page = await session.browser.newPage();
await page.goto(`http://127.0.0.1:${session.port}/tools/blank.html`);
let failed = false;
for (const name of names) {
  const ours = path.join(ROOT, 'shots', `${name}.png`);
  const { errors } = await capture(session, `shot=${name}`, ours, 1280, 720);
  if (errors.length) {
    console.error(name, errors.join('\n'));
    failed = true;
  }
  const result = await page.evaluate(async (ref, data) => {
    const load = (src) => new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = src;
    });
    const a = await load(ref), b = await load(data);
    const c = document.createElement('canvas');
    c.width = 2560; c.height = 720;
    const g = c.getContext('2d');
    g.drawImage(a, 0, 0, 1280, 720);
    g.drawImage(b, 1280, 0, 1280, 720);
    // mean colour of a 6 x 4 grid, to tune by numbers as well as by eye
    const rows = [];
    const small = document.createElement('canvas');
    small.width = 6; small.height = 4;
    const sg = small.getContext('2d');
    const means = [a, b].map((img) => {
      sg.drawImage(img, 0, 0, 6, 4);
      return sg.getImageData(0, 0, 6, 4).data;
    });
    for (let j = 0; j < 4; j++) {
      let row = '';
      for (let k = 0; k < 2; k++) {
        for (let i = 0; i < 6; i++) {
          const o = (j * 6 + i) * 4;
          row += ' ' + [0, 1, 2].map((q) => means[k][o + q].toString(16).padStart(2, '0')).join('');
        }
        if (k === 0) row += '  |';
      }
      rows.push(row);
    }
    return { png: c.toDataURL('image/png'), rows };
  }, `/docs/ref/${name}.jpg`, 'data:image/png;base64,' + fs.readFileSync(ours).toString('base64'));
  const out = path.join(ROOT, 'shots', `cmp_${name}.png`);
  fs.writeFileSync(out, Buffer.from(result.png.split(',')[1], 'base64'));
  console.log(out);
  if (stats) console.log(`${name}  reference | ours\n` + result.rows.join('\n'));
}
await session.close();
if (failed) process.exit(1);
