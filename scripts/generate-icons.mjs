/**
 * Generates crisp PNG PWA icons (192x192, 512x512, maskable 512x512, apple-touch 180x180)
 * and SVG icon using pure Node + zlib (zero dependencies).
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const outDir = path.resolve('assets/icons');
fs.mkdirSync(outDir, { recursive: true });

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    raw[y * stride] = 0; // filter none
    rgba.copy(raw, y * stride + 1, y * width * 4, (y + 1) * width * 4);
  }
  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function renderIcon(size, maskable = false) {
  const rgba = Buffer.alloc(size * size * 4);
  const pad = maskable ? 0.16 : 0.06;
  const cx = size * 0.5;
  const cy = size * 0.5;
  const radius = size * (0.5 - pad);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const nx = (x - cx) / radius;
      const ny = (y - cy) / radius;
      const dist = Math.hypot(nx, ny);

      // Adriatic sunset sky -> deep teal sea background
      const ty = y / size;
      let r = Math.round(16 + ty * 12);
      let g = Math.round(28 + (1 - ty) * 32);
      let b = Math.round(44 + (1 - ty) * 28);

      // Sun disc in upper center
      const sunDist = Math.hypot(nx, ny + 0.14);
      if (sunDist < 0.52) {
        const sunMix = Math.max(0, Math.min(1, (0.52 - sunDist) * 18));
        const sr = 238;
        const sg = Math.round(168 - (ny + 0.5) * 40);
        const sb = 58;
        r = Math.round(r * (1 - sunMix) + sr * sunMix);
        g = Math.round(g * (1 - sunMix) + sg * sunMix);
        b = Math.round(b * (1 - sunMix) + sb * sunMix);
      }

      // Stylized lighthouse silhouette + limestone tower
      if (Math.abs(nx) < 0.14 - ny * 0.05 && ny > -0.35 && ny < 0.42) {
        r = 242;
        g = 232;
        b = 210;
      }
      // Lighthouse lantern room
      if (Math.abs(nx) < 0.13 && ny >= -0.48 && ny <= -0.35) {
        r = 255;
        g = 212;
        b = 102;
      }
      // Sea horizon band & waves
      if (ny > 0.35) {
        const wave = Math.sin(nx * 14) * 0.02;
        if (ny + wave > 0.38) {
          r = 20;
          g = 128;
          b = 142;
        }
      }
      // Subtle ring frame if not maskable
      if (!maskable && dist > 0.94 && dist < 1.0) {
        r = 230;
        g = 168;
        b = 50;
      }

      rgba[idx] = r;
      rgba[idx + 1] = g;
      rgba[idx + 2] = b;
      rgba[idx + 3] = 255;
    }
  }
  return encodePng(size, size, rgba);
}

fs.writeFileSync(path.join(outDir, 'pwa-192x192.png'), renderIcon(192, false));
fs.writeFileSync(path.join(outDir, 'pwa-512x512.png'), renderIcon(512, false));
fs.writeFileSync(path.join(outDir, 'pwa-maskable-512x512.png'), renderIcon(512, true));
fs.writeFileSync(path.join(outDir, 'apple-touch-icon.png'), renderIcon(180, false));

const svg = `<svg viewBox="0 0 128 128" width="128" height="128">
  <rect width="128" height="128" rx="24" fill="#12202c"/>
  <circle cx="64" cy="54" r="28" fill="#e6a832"/>
  <path d="M56 88 L59 38 L69 38 L72 88 Z" fill="#f3ead8"/>
  <rect x="57" y="31" width="14" height="8" rx="2" fill="#ffd970"/>
  <path d="M14 88 Q38 82 64 88 T114 88 L114 114 L14 114 Z" fill="#167c8c"/>
</svg>
`;
fs.writeFileSync(path.join(outDir, 'icon.svg'), svg);
console.log('Generated PWA icons in assets/icons/');
