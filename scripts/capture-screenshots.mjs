/**
 * Automated Playwright Chromium screenshot & verification runner.
 * Captures 844x390 landscape screenshots (and 390x844 portrait check) from dist/ or live server,
 * tests offline Service Worker reload, and logs console/page errors.
 */
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire('/usr/local/share/bun-global/node_modules/playwright/index.js');
const { chromium } = require('/usr/local/share/bun-global/node_modules/playwright/index.js');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.wasm': 'application/wasm',
};

function startStaticServer(rootDir, port = 3411) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = (req.url || '/').split('?')[0];
      let rel = decodeURIComponent(urlPath);
      if (rel === '/') rel = '/index.html';
      const target = path.join(rootDir, rel);
      if (!fs.existsSync(target) || fs.statSync(target).isDirectory()) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const ext = path.extname(target);
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(target).pipe(res);
    });
    server.listen(port, '127.0.0.1', () => resolve(server));
  });
}

const distDir = path.resolve('dist');
const server = await startStaticServer(distDir, 3411);
const outDir = path.resolve('docs/screenshots');
fs.mkdirSync(outDir, { recursive: true });

const errors = [];
const browser = await chromium.launch({
  headless: true,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
});

try {
  const context = await browser.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(`PAGEERROR: ${e.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`CONSOLE_ERR: ${msg.text()}`);
  });

  // 1. High quality Golden Hour
  await page.goto('http://127.0.0.1:3411/?quality=high', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__BURA_READY === true, { timeout: 15000 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(outDir, 'phase1_high_golden.png') });

  // 2. Low quality Golden Hour
  await page.goto('http://127.0.0.1:3411/?quality=low', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__BURA_READY === true, { timeout: 15000 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(outDir, 'phase1_low_golden.png') });

  // 3. High quality Night toggle
  await page.goto('http://127.0.0.1:3411/?quality=high&tod=night', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__BURA_READY === true, { timeout: 15000 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(outDir, 'phase1_high_night.png') });

  // 4. Portrait orientation blocker check (390x844)
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(outDir, 'phase1_portrait_guard.png') });

  // 5. Offline SW reload check
  await page.setViewportSize({ width: 844, height: 390 });
  const swReady = await page.evaluate(async () => {
    if (!('serviceWorker' in navigator)) return false;
    const reg = await navigator.serviceWorker.ready;
    return Boolean(reg && reg.active);
  });
  console.log('SW_READY:', swReady);
  if (swReady) {
    await context.setOffline(true);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(1200);
    const titleOffline = await page.title();
    console.log('OFFLINE_RELOAD_TITLE:', titleOffline);
    await context.setOffline(false);
  }
} finally {
  await browser.close();
  server.close();
}

if (errors.length > 0) {
  console.error('RUNTIME_ERRORS:', errors);
  process.exit(1);
}
console.log('Playwright Gate 1 capture completed cleanly with 0 runtime errors.');
