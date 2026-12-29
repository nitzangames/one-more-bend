// Renders one view in headless Chrome on the real GPU and saves a PNG.
//   node tools/shot.mjs <shot|query> [out.png] [width height] [--perf]
// shot: A1..E2. query: e.g. "s=800&v=15", "shot=A1&hide=road", "tex=3".
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { ROOT, serve } from './serve.mjs';

const puppeteer = createRequire(execSync('npm root -g').toString().trim() + '/')('puppeteer');

export async function open(hook = null) {
  const { server, port } = await serve(0, hook);
  const browser = await puppeteer.launch({
    headless: true,
    // CHROME overrides it: where the shell starts Chrome as translated x86, a native launcher goes here
    executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--no-first-run'],
    protocolTimeout: 600000,
  });
  return { server, browser, port, close: async () => { await browser.close(); server.close(); } };
}

// Returns { errors, perf }. query is the URL query string.
export async function capture(session, query, out, width = 1280, height = 720) {
  const page = await session.browser.newPage();
  const errors = [];
  page.on('console', (m) => {
    const type = m.type();
    if (type === 'error' || type === 'warn' || type === 'warning') errors.push(`console ${type}: ${m.text()}`);
    else if (type === 'log') console.log(m.text());
  });
  page.on('pageerror', (e) => errors.push('page error: ' + e.message));
  // WebGL validation messages arrive on the browser log, not the page console
  const cdp = await page.createCDPSession();
  cdp.on('Log.entryAdded', ({ entry }) => {
    if (entry.level === 'error' || entry.level === 'warning') errors.push(`browser ${entry.level}: ${entry.text}`);
  });
  await cdp.send('Log.enable');
  await page.setViewport({ width, height, deviceScaleFactor: 1 });
  await page.goto(`http://127.0.0.1:${session.port}/?${query}`);
  await page.waitForFunction('window.__ready || window.__failed', { timeout: 300000, polling: 50 });
  const perf = await page.evaluate(() => window.__perf);
  if (out) {
    fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
    await page.screenshot({ path: out });
  }
  await page.close();
  return { errors, perf };
}

export function toQuery(arg) {
  return /^[A-E]\d$/.test(arg) ? `shot=${arg}` : arg.replace(/^\?/, '');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const wantPerf = args.includes('--perf');
  const pos = args.filter((a) => a !== '--perf');
  if (!pos.length) {
    console.log('usage: node tools/shot.mjs <shot|query> [out.png] [width height] [--perf]');
    process.exit(2);
  }
  let query = toQuery(pos[0]);
  if (wantPerf) query += '&perf=1&bench=300&frames=180';
  const out = pos[1] || path.join(ROOT, 'shots', pos[0].replace(/[^A-Za-z0-9]+/g, '_') + '.png');
  const session = await open();
  const { errors, perf } = await capture(session, query, out, Number(pos[2] || (wantPerf ? 1600 : 1280)), Number(pos[3] || (wantPerf ? 900 : 720)));
  await session.close();
  console.log(out);
  if (wantPerf && perf) console.log(`frame ${perf.frame} ms (throughput), cpu submit ${perf.cpu} ms, timer queries sum ${perf.gpu} ms`, JSON.stringify(perf.passes));
  if (errors.length) {
    console.error(errors.join('\n'));
    process.exit(1);
  }
}
