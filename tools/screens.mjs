// Takes the README's pictures of the game and saves them in docs/images.
//   node tools/screens.mjs [name...] [--out dir]
import path from 'node:path';
import { ROOT } from './serve.mjs';
import { capture, open } from './shot.mjs';

const BEND = 's=9052&v=18&seed=3';
// name, page query, width, height
const PICTURES = [
  ['village-sunrise', 'film=385', 1600, 900],
  ['lakeside-dawn', 'film=100', 1280, 720],
  ['valley-bridge', 'film=172', 1280, 720],
  ['storm-bridge', 'film=235', 1280, 720],
  ['rain-ridge', 'film=310&hide=whip', 1280, 720],
  ['endless-lake', 's=9052&v=18&seed=3', 1280, 720],
  ['endless-storm', 's=21052&v=18&seed=2', 1280, 720],
  // how the look is made: one bend, layer by layer, then in the other moods
  ...[
    ['1-land', 'mood=sunrise&hide=walls,props,trees,grass,shadow,fog,grade,fx,blur'],
    ['2-things', 'mood=sunrise&hide=grass,shadow,fog,grade,fx,blur'],
    ['3-grass', 'mood=sunrise&hide=shadow,fog,grade,fx,blur'],
    ['4-shadow', 'mood=sunrise&hide=fog,grade,fx,blur'],
    ['5-air', 'mood=sunrise&hide=grade,fx,blur'],
    ['6-lens', 'mood=sunrise'],
    ...['dawn', 'grey', 'storm', 'rain'].map((mood) => ['mood-' + mood, 'mood=' + mood]),
  ].map(([name, query]) => ['how/' + name, `${BEND}&${query}`, 960, 540]),
];
const BROWSERS = 2;

const args = process.argv.slice(2);
const at = args.indexOf('--out');
const out = path.resolve(at >= 0 ? args.splice(at, 2)[1] : path.join(ROOT, 'docs/images'));
const unknown = args.filter((a) => !PICTURES.some(([name]) => name === a));
if (unknown.length) {
  console.error(`no picture called ${unknown.join(', ')}; there are ${PICTURES.map(([name]) => name).join(', ')}`);
  process.exit(2);
}

const queue = PICTURES.filter(([name]) => !args.length || args.includes(name));
const problems = [];
await Promise.all(Array.from({ length: Math.min(BROWSERS, queue.length) }, async () => {
  const session = await open();
  for (let next; (next = queue.shift());) {
    const [name, query, width, height] = next, file = path.join(out, name + '.jpg');
    const { errors } = await capture(session, query + '&nosave=1', file, width, height);
    problems.push(...errors.map((e) => `${name}: ${e}`));
    console.log(file);
  }
  await session.close();
}));
if (problems.length) console.error(problems.join('\n'));
process.exit(problems.length ? 1 : 0);
