/**
 * Build & repository validator.
 * Fails if:
 *  - Any file referenced by manifest.webmanifest, index.html, or sw.js precache is missing
 *  - First load > 15 MB or total repo assets > 80 MB or individual pack > 12 MB
 *  - THIRD_PARTY_ASSETS.md lacks an entry for any vendored directory
 *  - Any runtime code references an external URL (http:// or https://)
 *  - Any CSS animates width, height, top, or left
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const errors = [];

function walk(dir, filterFn = null) {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (['node_modules', '.git', 'dist', 'docs'].includes(entry.name)) continue;
      results.push(...walk(full, filterFn));
    } else if (!filterFn || filterFn(full)) {
      results.push(full);
    }
  }
  return results;
}

function checkExists(relPath, source) {
  const clean = relPath.split('?')[0].split('#')[0].replace(/^\.\//, '').replace(/^\//, '');
  if (!clean) return;
  const full = path.join(ROOT, clean);
  if (!fs.existsSync(full)) {
    errors.push(`Missing file referenced in ${source}: ${relPath} (resolved ${clean})`);
  }
}

// 1. Validate manifest.webmanifest
const manifestPath = path.join(ROOT, 'manifest.webmanifest');
if (!fs.existsSync(manifestPath)) {
  errors.push('Missing manifest.webmanifest');
} else {
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  for (const icon of manifest.icons || []) {
    if (icon.src) checkExists(icon.src, 'manifest.webmanifest');
  }
}

// 2. Validate index.html local asset refs
const indexPath = path.join(ROOT, 'index.html');
if (!fs.existsSync(indexPath)) {
  errors.push('Missing index.html');
} else {
  const html = fs.readFileSync(indexPath, 'utf8');
  const attrRe = /(?:href|src)=["']([^"']+)["']/g;
  let m;
  while ((m = attrRe.exec(html)) !== null) {
    const val = m[1];
    if (val.startsWith('#') || val.startsWith('data:')) continue;
    checkExists(val, 'index.html');
  }
  const importMapMatch = html.match(/<script\s+type=["']importmap["'][^>]*>([\s\S]*?)<\/script>/i);
  if (importMapMatch) {
    try {
      const map = JSON.parse(importMapMatch[1]);
      for (const target of Object.values(map.imports || {})) {
        if (typeof target === 'string' && !target.endsWith('/')) {
          checkExists(target, 'index.html importmap');
        }
      }
    } catch (e) {
      errors.push(`Invalid importmap JSON in index.html: ${e.message}`);
    }
  }
}

// 3. Validate sw.js precache list
const swPath = path.join(ROOT, 'sw.js');
if (!fs.existsSync(swPath)) {
  errors.push('Missing sw.js');
} else {
  const swText = fs.readFileSync(swPath, 'utf8');
  const match = swText.match(/const\s+PRECACHE_ASSETS\s*=\s*\[([\s\S]*?)\];/);
  if (!match) {
    errors.push('sw.js must define const PRECACHE_ASSETS = [...]');
  } else {
    const itemRe = /['"]([^'"]+)['"]/g;
    let im;
    while ((im = itemRe.exec(match[1])) !== null) {
      const item = im[1];
      if (item === './' || item === '/') continue;
      checkExists(item, 'sw.js PRECACHE_ASSETS');
    }
  }
}

// 4. Validate THIRD_PARTY_ASSETS.md covers every vendored folder
const tpaPath = path.join(ROOT, 'THIRD_PARTY_ASSETS.md');
const tpaText = fs.existsSync(tpaPath) ? fs.readFileSync(tpaPath, 'utf8') : '';
if (!tpaText) {
  errors.push('Missing THIRD_PARTY_ASSETS.md');
} else if (fs.existsSync(path.join(ROOT, 'vendor'))) {
  for (const dir of fs.readdirSync(path.join(ROOT, 'vendor'), { withFileTypes: true })) {
    if (dir.isDirectory()) {
      const token = `vendor/${dir.name}`;
      if (!tpaText.includes(token)) {
        errors.push(`THIRD_PARTY_ASSETS.md lacks an entry for ${token}`);
      }
    }
  }
}

// 5. External URL ban in runtime code (exclude vendor LICENSE comments or vendor/ docs if any; scan src/, styles/, index.html, sw.js, manifest.webmanifest)
const runtimeFiles = [
  ...walk(path.join(ROOT, 'src'), (f) => /\.(js|mjs|ts|json)$/.test(f)),
  ...walk(path.join(ROOT, 'styles'), (f) => /\.css$/.test(f)),
  indexPath,
  swPath,
  manifestPath,
].filter((f) => fs.existsSync(f));

const urlRe = /https?:\/\/[^\s"'`)>]+/gi;
for (const file of runtimeFiles) {
  const content = fs.readFileSync(file, 'utf8');
  const matches = content.match(urlRe);
  if (matches) {
    errors.push(`External URL found in runtime file ${path.relative(ROOT, file)}: ${matches[0]}`);
  }
}

// 6. CSS animation safety (forbid animating width, height, top, left)
const cssFiles = walk(path.join(ROOT, 'styles'), (f) => /\.css$/.test(f));
for (const file of cssFiles) {
  const css = fs.readFileSync(file, 'utf8');
  // Check @keyframes blocks
  const kfRe = /@keyframes\s+[^{]+\{([\s\S]*?\}\s*)\}/g;
  let km;
  while ((km = kfRe.exec(css)) !== null) {
    if (/\b(?:width|height|top|left)\s*:/i.test(km[1])) {
      errors.push(`Forbidden CSS keyframe animating width/height/top/left in ${path.relative(ROOT, file)}`);
    }
  }
  // Check transition properties
  const trRe = /transition(?:-property)?\s*:([^;]+);/gi;
  let tm;
  while ((tm = trRe.exec(css)) !== null) {
    if (/\b(?:width|height|top|left|all)\b/i.test(tm[1])) {
      errors.push(`Forbidden CSS transition property (${tm[1].trim()}) in ${path.relative(ROOT, file)}`);
    }
  }
}

// 7. Size budgets: first load <= 15 MB, stage/asset packs <= 12 MB, whole repo assets <= 80 MB
let firstLoadBytes = 0;
let totalRepoAssetBytes = 0;

const allRuntimeAssets = [
  ...walk(path.join(ROOT, 'src')),
  ...walk(path.join(ROOT, 'styles')),
  ...walk(path.join(ROOT, 'vendor')),
  ...walk(path.join(ROOT, 'assets')),
  indexPath,
  swPath,
  manifestPath,
].filter((f) => fs.existsSync(f));

for (const f of allRuntimeAssets) {
  const size = fs.statSync(f).size;
  totalRepoAssetBytes += size;
  firstLoadBytes += size;
  if (size > 12 * 1024 * 1024) {
    errors.push(`File exceeds 12 MB cap: ${path.relative(ROOT, f)} (${(size / 1048576).toFixed(2)} MB)`);
  }
}

if (firstLoadBytes > 15 * 1024 * 1024) {
  errors.push(`First-load payload exceeds 15 MB cap: ${(firstLoadBytes / 1048576).toFixed(2)} MB`);
}
if (totalRepoAssetBytes > 80 * 1024 * 1024) {
  errors.push(`Total repo assets exceed 80 MB cap: ${(totalRepoAssetBytes / 1048576).toFixed(2)} MB`);
}

if (errors.length > 0) {
  console.error('VALIDATION FAILED:');
  for (const e of errors) console.error(' -', e);
  process.exit(1);
}

console.log(
  `Validation passed. First-load size: ${(firstLoadBytes / 1048576).toFixed(2)} MB / 15.00 MB. Total assets: ${(totalRepoAssetBytes / 1048576).toFixed(2)} MB / 80.00 MB.`
);
