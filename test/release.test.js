// The builds for the two sites pass their own checks, and the checks catch what they are for.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { build, check, checkListing, LOADER, TARGETS } from '../tools/release.mjs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'omb-release-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('both builds are complete, relative and clean, and differ only in the page', () => {
  assert.deepEqual(checkListing(), []);
  const pages = TARGETS.map((target) => {
    const dir = build(target, path.join(tmp, target));
    assert.deepEqual(check(dir, target), []);
    return fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
  });
  assert.match(pages[0], /<meta name="platform" content="nitzan">/);
  assert.match(pages[0], /<meta name="game-version" content="\d+\.\d+\.\d+">/);
  assert.ok(!pages[0].includes(LOADER));
  assert.ok(pages[1].indexOf(LOADER) < pages[1].indexOf('<meta charset'), 'the loader is first in <head>');
  assert.ok(fs.existsSync(path.join(tmp, 'nitzan/thumbnail.png')) && !fs.existsSync(path.join(tmp, 'harmony/meta.json')));
});

test('the checks catch absolute addresses, missing files and private paths', () => {
  const dir = build('harmony', path.join(tmp, 'bad'));
  const planted = ["import './gone.js';", "fetch('/api/x');", "const u = 'https://example.com/a';", `// ${['', 'Users', 'someone', 'x'].join('/')}`];
  fs.writeFileSync(path.join(dir, 'src/planted.js'), planted.join('\n'));
  const found = check(dir, 'harmony').join('\n');
  for (const what of [/missing file \.\/gone\.js/, /from the site root/, /absolute address https:\/\/example\.com/, /private text/]) assert.match(found, what);
});
