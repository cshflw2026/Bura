/**
 * Assembles static GitHub Pages output in dist/ and stamps the service worker cache version.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

execSync('node scripts/validate.mjs', { stdio: 'inherit' });

const ROOT = process.cwd();
const DIST = path.join(ROOT, 'dist');
fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(DIST, { recursive: true });

const copyTargets = [
  'index.html',
  'manifest.webmanifest',
  'sw.js',
  'THIRD_PARTY_ASSETS.md',
  'src',
  'styles',
  'vendor',
  'assets',
];

for (const item of copyTargets) {
  const srcPath = path.join(ROOT, item);
  const dstPath = path.join(DIST, item);
  if (fs.existsSync(srcPath)) {
    fs.cpSync(srcPath, dstPath, { recursive: true });
  }
}

const version = process.env.BUILD_SHA || `v1-${Date.now().toString(36)}`;
const swDst = path.join(DIST, 'sw.js');
const swContent = fs.readFileSync(swDst, 'utf8').replaceAll('__CACHE_VERSION__', version);
fs.writeFileSync(swDst, swContent);

console.log(`Built dist/ successfully with SW cache version: ${version}`);
