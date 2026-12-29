// Builds the copies that go to the two sites from index.html, src/ and release/:
//   dist-nitzan/   for nitzan.games/play (also zipped), with its meta.json and thumbnail
//   dist-harmony/  for playharmony.ai, described by hm.json
//   node tools/release.mjs
// Nothing is bundled or changed but the page: the version and the site go into <meta> tags
// (src/platform.js reads them), the stylesheet is put into the page so that the first paint does not
// wait for it, and the Harmony copy gets that site's loader. It publishes nothing.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import os from 'node:os';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const TARGETS = ['nitzan', 'harmony'];
export const LOADER = 'https://cdn.playharmony.ai/v1/loader.js';
const MAX_BYTES = 50 * 1024 * 1024, MAX_FILES = 10000;
const TEXT = /\.(html|js|mjs|css|json|md|txt|svg)$/;

const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

// Replaces the one place in the page that matches, and complains if there is not exactly one.
function once(html, find, put) {
  const n = html.split(find).length - 1;
  if (n !== 1) throw new Error(`index.html: expected one ${find}, found ${n}`);
  return html.replace(find, () => put);
}

export function page(target, version) {
  let html = read('index.html');
  html = once(html, '<meta charset="utf-8">',
    `<meta charset="utf-8">\n<meta name="game-version" content="${version}">\n<meta name="platform" content="${target}">`);
  html = once(html, '<link rel="stylesheet" href="src/board/ui.css">', `<style>\n${read('src/board/ui.css')}</style>`);
  // async and first in <head>, as Harmony asks: a slow or unreachable CDN never holds up the game
  if (target === 'harmony') html = once(html, '<head>', `<head>\n<script async src="${LOADER}"></script>`);
  return html;
}

export function walk(dir, base = dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const file = path.join(dir, e.name);
    return e.isDirectory() ? walk(file, base) : [path.relative(base, file).split(path.sep).join('/')];
  });
}

export function build(target, out = path.join(ROOT, `dist-${target}`)) {
  const version = JSON.parse(read('package.json')).version;
  if (!/^\d+\.\d+\.\d+$/.test(version ?? '')) throw new Error('package.json needs a version like 1.0.0');
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  for (const file of walk(path.join(ROOT, 'src'))) {
    if (!file.endsWith('.js')) continue; // the stylesheet is in the page
    fs.mkdirSync(path.dirname(path.join(out, 'src', file)), { recursive: true });
    fs.copyFileSync(path.join(ROOT, 'src', file), path.join(out, 'src', file));
  }
  fs.writeFileSync(path.join(out, 'index.html'), page(target, version));
  if (target === 'nitzan') {
    fs.copyFileSync(path.join(ROOT, 'release/meta.json'), path.join(out, 'meta.json'));
    fs.copyFileSync(path.join(ROOT, 'release/thumbnail-512.png'), path.join(out, 'thumbnail.png'));
  }
  return out;
}

export function measure(dir) {
  const files = walk(dir);
  return { files: files.length, bytes: files.reduce((n, f) => n + fs.statSync(path.join(dir, f)).size, 0) };
}

const PRIVATE = [
  /\/Users\/\w/, /\/home\/\w/, /\/private\/tmp/, /[A-Z]:\\Users/i, /scratchpad/i,
  // the account name of whoever builds, read here so that it is written nowhere
  new RegExp(os.userInfo().username.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'),
  /[\w.+-]+@[\w-]+\.[a-z]{2,}/i, // an e-mail address
];
// an address from the root of a site: both sites serve a game from a folder of its own
const ROOTED = /(?:from\s*|import\s*\(\s*|import\s+|fetch\(\s*|new URL\(\s*|addModule\(\s*|\b(?:src|href)=|url\(\s*)["'`]\/(?!\/)/;
const ABSOLUTE = /\b(?:https?|wss?):\/\/[^\s"'`)<]+|["'(=]\/\/[a-z0-9-]+\.[a-z]{2,}/gi;
const SCRIPT_REFS = [
  /(?:\bfrom\s*|\bimport\s*\(\s*|^\s*import\s+)["']([^"'\n]+)["']/gm,
  /new URL\(\s*["']([^"'\n]+)["']\s*,\s*import\.meta\.url/g,
];
const PAGE_REFS = [/<(?:script|link|img|source)\b[^>]*?\s(?:src|href)=["']([^"']+)["']/g, /url\(\s*["']?([^"')]+)["']?\s*\)/g];

// Everything wrong with a built folder, as a list of sentences.
export function check(dir, target) {
  const problems = [], files = walk(dir), have = new Set(files);
  if (!have.has('index.html')) problems.push('no index.html at the top');
  const { bytes } = measure(dir);
  if (bytes > MAX_BYTES) problems.push(`${(bytes / 1048576).toFixed(1)} MB is over 50 MB`);
  if (files.length > MAX_FILES) problems.push(`${files.length} files is over ${MAX_FILES}`);
  for (const file of files) {
    if (!TEXT.test(file)) continue;
    const text = fs.readFileSync(path.join(dir, file), 'utf8');
    for (const [url] of text.matchAll(ABSOLUTE)) {
      if (!(target === 'harmony' && file === 'index.html' && url === LOADER)) problems.push(`${file}: absolute address ${url}`);
    }
    if (ROOTED.test(text)) problems.push(`${file}: address from the site root: ${text.match(ROOTED)[0]}`);
    for (const pattern of PRIVATE) {
      if (pattern.test(text)) problems.push(`${file}: private text ${text.match(pattern)[0]}`);
    }
    const isPage = file.endsWith('.html'), isScript = /\.m?js$/.test(file);
    for (const pattern of isPage ? PAGE_REFS : isScript ? SCRIPT_REFS : []) {
      for (const [, ref] of text.matchAll(pattern)) {
        if (/^(data:|blob:|https?:|#|\/)/.test(ref)) continue; // inline, or reported above
        if (isScript && !/^\.{1,2}\//.test(ref)) {
          problems.push(`${file}: import of '${ref}' cannot load without a bundler`);
          continue;
        }
        const target_ = path.posix.join(path.posix.dirname(file), ref.split(/[?#]/)[0]);
        if (!have.has(target_)) problems.push(`${file}: missing file ${ref}`);
      }
    }
  }
  return problems;
}

// The listing files, as far as the two sites' rules go.
export function checkListing() {
  const problems = [];
  const meta = JSON.parse(read('release/meta.json')), hm = JSON.parse(read('hm.json'));
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(meta.slug)) problems.push('meta.json: slug');
  if (!meta.title || meta.title.length > 100) problems.push('meta.json: title');
  if (!meta.description || meta.description.length > 2000) problems.push('meta.json: description');
  if (!(meta.tags.length <= 10 && meta.tags.every((t) => t.length <= 30))) problems.push('meta.json: tags');
  if (meta.thumbnail !== 'thumbnail.png') problems.push('meta.json: thumbnail must be thumbnail.png');
  if (hm.build !== './dist-harmony' || !hm.description || hm.description.length > 2000) problems.push('hm.json: build or description');
  for (const file of ['release/thumbnail-512.png', hm.media.thumbnail, ...hm.media.screenshots]) {
    if (!fs.existsSync(path.join(ROOT, file))) problems.push(`missing picture ${file}`);
  }
  return problems;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const problems = checkListing();
  if (!problems.length) {
    for (const target of TARGETS) {
      const dir = build(target);
      problems.push(...check(dir, target).map((p) => `dist-${target}: ${p}`));
      const { files, bytes } = measure(dir);
      console.log(`dist-${target}/  ${files} files, ${bytes} bytes (${(bytes / 1048576).toFixed(2)} MB)`);
    }
    const zip = path.join(ROOT, 'one-more-bend-nitzan.zip');
    fs.rmSync(zip, { force: true });
    execFileSync('zip', ['-qrX', zip, '.'], { cwd: path.join(ROOT, 'dist-nitzan') });
    console.log(`one-more-bend-nitzan.zip  ${fs.statSync(zip).size} bytes`);
  }
  if (JSON.parse(read('hm.json')).game_id === 'TO-BE-SET') console.log('note: hm.json game_id is not set yet (needed before the Harmony upload)');
  if (problems.length) {
    console.error(`${problems.length} problem(s):\n${problems.join('\n')}`);
    process.exit(1);
  }
}
