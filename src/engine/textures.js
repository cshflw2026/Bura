/**
 * Fast Procedural PBR textures (1024px crisp albedo, 512px normal/roughness maps)
 * generated on 2D Canvas. Zero external files, <120ms cold boot on mobile.
 */
import * as THREE from 'three';

function hash2d(x, y, seed = 1337) {
  let h = (seed ^ Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return (h ^ (h >>> 16)) / 4294967295;
}

function buildNormalFromHeight(heightBuf, size, strength = 2.4) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const data = img.data;
  const mask = size - 1; // power of 2 wrap

  for (let y = 0; y < size; y++) {
    const ym = (y - 1) & mask;
    const yp = (y + 1) & mask;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1) & mask;
      const xp = (x + 1) & mask;
      const dx = (heightBuf[y * size + xp] - heightBuf[y * size + xm]) * strength;
      const dy = (heightBuf[yp * size + x] - heightBuf[ym * size + x]) * strength;
      let nx = -dx;
      let ny = -dy;
      let nz = 1.0;
      const invLen = 1 / Math.hypot(nx, ny, nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;
      const idx = (y * size + x) * 4;
      data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

function makeTexture(canvas, { srgb = true, maxAnisotropy = 4 }) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

function generateLimestone(maxAnisotropy) {
  const size = 1024;
  const mapSize = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');

  const rCanvas = document.createElement('canvas');
  rCanvas.width = mapSize;
  rCanvas.height = mapSize;
  const rCtx = rCanvas.getContext('2d');

  const rows = 8;
  const rowH = size / rows;
  ctx.fillStyle = '#8b7b63';
  ctx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#e0e0e0';
  rCtx.fillRect(0, 0, mapSize, mapSize);

  for (let row = 0; row < rows; row++) {
    const cols = 4 + (row % 2);
    const colW = size / cols;
    const offset = (row % 2) * (colW * 0.45);
    for (let col = -1; col <= cols; col++) {
      const bx = col * colW + offset;
      const by = row * rowH;
      const tone = hash2d(col + 10, row + 20, 71);
      const r = Math.round(212 + tone * 24);
      const g = Math.round(189 + tone * 22);
      const b = Math.round(150 + tone * 18);
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(bx + 4, by + 4, colW - 8, rowH - 8);

      // Subtle mineral speckles
      for (let s = 0; s < 14; s++) {
        const sx = bx + 6 + hash2d(col * 17 + s, row, 31) * (colW - 14);
        const sy = by + 6 + hash2d(col, row * 19 + s, 37) * (rowH - 14);
        ctx.fillStyle = s % 2 === 0 ? 'rgba(255,248,232,0.16)' : 'rgba(110,92,68,0.12)';
        ctx.fillRect(sx, sy, 10, 6);
      }

      const rv = Math.round(182 + tone * 45);
      rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rCtx.fillRect((bx + 4) * 0.5, (by + 4) * 0.5, (colW - 8) * 0.5, (rowH - 8) * 0.5);
    }
  }

  const hBuf = new Float32Array(mapSize * mapSize);
  const rStep = mapSize / rows;
  for (let y = 0; y < mapSize; y++) {
    const inMortarY = (y % Math.floor(rStep)) < 3;
    for (let x = 0; x < mapSize; x++) {
      hBuf[y * mapSize + x] = (inMortarY ? 0.2 : 0.85) + (hash2d(x >> 2, y >> 2, 911) - 0.5) * 0.1;
    }
  }

  return {
    map: makeTexture(c, { srgb: true, maxAnisotropy }),
    normalMap: makeTexture(buildNormalFromHeight(hBuf, mapSize, 2.2), { srgb: false, maxAnisotropy }),
    roughnessMap: makeTexture(rCanvas, { srgb: false, maxAnisotropy }),
  };
}

function generateTerracotta(maxAnisotropy) {
  const size = 1024;
  const mapSize = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');

  const cols = 12;
  const rows = 10;
  const colW = size / cols;
  const rowH = size / rows;

  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const x = col * colW;
      const y = row * rowH;
      const v = hash2d(col, row, 409);
      const grad = ctx.createLinearGradient(x, y, x + colW, y);
      const baseR = Math.round(166 + v * 34);
      const baseG = Math.round(76 + v * 20);
      const baseB = Math.round(46 + v * 14);
      grad.addColorStop(0, `rgb(${baseR - 35},${baseG - 22},${baseB - 14})`);
      grad.addColorStop(0.45, `rgb(${baseR + 18},${baseG + 10},${baseB + 6})`);
      grad.addColorStop(1, `rgb(${baseR - 42},${baseG - 25},${baseB - 16})`);
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, colW, rowH);
      ctx.fillStyle = 'rgba(40,18,10,0.42)';
      ctx.fillRect(x, y + rowH - 4, colW, 4);
    }
  }

  const hBuf = new Float32Array(mapSize * mapSize);
  const mc = mapSize / cols;
  const mr = mapSize / rows;
  for (let y = 0; y < mapSize; y++) {
    const ry = (y % mr) / mr;
    for (let x = 0; x < mapSize; x++) {
      const rx = (x % mc) / mc;
      hBuf[y * mapSize + x] = Math.sin(rx * Math.PI) * 0.7 + (1 - ry) * 0.3;
    }
  }

  return {
    map: makeTexture(c, { srgb: true, maxAnisotropy }),
    normalMap: makeTexture(buildNormalFromHeight(hBuf, mapSize, 2.8), { srgb: false, maxAnisotropy }),
  };
}

function generateAsphalt(maxAnisotropy) {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const rCanvas = document.createElement('canvas');
  rCanvas.width = size;
  rCanvas.height = size;
  const rCtx = rCanvas.getContext('2d');

  const img = ctx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const hBuf = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n = hash2d(x, y, 55);
      const coarse = hash2d(x >> 3, y >> 3, 77);
      const base = 54 + n * 22 + coarse * 12;
      const idx = (y * size + x) * 4;
      img.data[idx] = base;
      img.data[idx + 1] = base + 2;
      img.data[idx + 2] = base + 5;
      img.data[idx + 3] = 255;

      const rv = Math.round(170 + coarse * 65);
      rImg.data[idx] = rv;
      rImg.data[idx + 1] = rv;
      rImg.data[idx + 2] = rv;
      rImg.data[idx + 3] = 255;
      hBuf[y * size + x] = n * 0.4 + coarse * 0.6;
    }
  }
  ctx.putImageData(img, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  ctx.fillStyle = '#e5dcc4';
  for (let y = 16; y < size; y += 128) {
    ctx.fillRect(size * 0.5 - 4, y, 8, 58);
  }

  return {
    map: makeTexture(c, { srgb: true, maxAnisotropy }),
    normalMap: makeTexture(buildNormalFromHeight(hBuf, size, 1.4), { srgb: false, maxAnisotropy }),
    roughnessMap: makeTexture(rCanvas, { srgb: false, maxAnisotropy }),
  };
}

function generateCobble(maxAnisotropy) {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const hBuf = new Float32Array(size * size);
  ctx.fillStyle = '#8b7e6b';
  ctx.fillRect(0, 0, size, size);

  const grid = 12;
  const step = size / grid;
  for (let gy = 0; gy < grid; gy++) {
    for (let gx = 0; gx < grid; gx++) {
      const v = hash2d(gx, gy, 303);
      const shade = Math.round(178 + v * 36);
      ctx.fillStyle = `rgb(${shade},${shade - 8},${shade - 22})`;
      ctx.fillRect(gx * step + 2, gy * step + 2, step - 4, step - 4);
    }
  }
  for (let y = 0; y < size; y++) {
    const edgeY = (y % step) < 3 || (y % step) > step - 3;
    for (let x = 0; x < size; x++) {
      const edgeX = (x % step) < 3 || (x % step) > step - 3;
      hBuf[y * size + x] = edgeX || edgeY ? 0.15 : 0.8 + hash2d(x >> 1, y >> 1, 99) * 0.1;
    }
  }
  return {
    map: makeTexture(c, { srgb: true, maxAnisotropy }),
    normalMap: makeTexture(buildNormalFromHeight(hBuf, size, 2.0), { srgb: false, maxAnisotropy }),
  };
}

function generatePlaster(maxAnisotropy) {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  const hBuf = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const macro = hash2d(x >> 3, y >> 3, 211);
      const fine = hash2d(x, y, 212);
      const val = 224 + (macro - 0.5) * 18 + (fine - 0.5) * 10;
      const idx = (y * size + x) * 4;
      img.data[idx] = Math.min(255, val + 6);
      img.data[idx + 1] = Math.min(255, val);
      img.data[idx + 2] = Math.min(255, val - 14);
      img.data[idx + 3] = 255;
      hBuf[y * size + x] = macro * 0.6 + fine * 0.4;
    }
  }
  ctx.putImageData(img, 0, 0);
  return {
    map: makeTexture(c, { srgb: true, maxAnisotropy }),
    normalMap: makeTexture(buildNormalFromHeight(hBuf, size, 1.1), { srgb: false, maxAnisotropy }),
  };
}

function generateWood(maxAnisotropy) {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#c8bca6';
  ctx.fillRect(0, 0, size, size);
  const slats = 16;
  const slatH = size / slats;
  for (let i = 0; i < slats; i++) {
    const shade = 200 + Math.round(hash2d(i, 1, 88) * 35);
    ctx.fillStyle = `rgb(${shade},${shade - 6},${shade - 12})`;
    ctx.fillRect(0, i * slatH + 2, size, slatH - 4);
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.fillRect(0, i * slatH, size, 2);
  }
  return {
    map: makeTexture(c, { srgb: true, maxAnisotropy }),
  };
}

function generateFoliageCard(size) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  const cx = size * 0.5;
  ctx.strokeStyle = '#4e3c2c';
  ctx.lineWidth = size * 0.03;
  ctx.beginPath();
  ctx.moveTo(cx, size * 0.96);
  ctx.lineTo(cx, size * 0.16);
  ctx.stroke();

  for (let i = 0; i < 64; i++) {
    const t = i / 64;
    const py = size * (0.14 + t * 0.78);
    const spread = Math.sin(t * Math.PI) * size * 0.34;
    const px = cx + (hash2d(i, 3, 51) - 0.5) * spread * 1.4;
    const rx = size * (0.07 + hash2d(i, 7, 52) * 0.06);
    const ry = rx * 0.58;
    const g = Math.round(92 + hash2d(i, 9, 53) * 48);
    ctx.fillStyle = `rgb(${Math.round(g * 0.65)},${g},${Math.round(g * 0.54)})`;
    ctx.beginPath();
    ctx.ellipse(px, py, rx, ry, (hash2d(i, 11, 54) - 0.5) * 1.6, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createProceduralTextures(renderer) {
  const maxAniso = renderer ? Math.min(8, renderer.capabilities.getMaxAnisotropy()) : 4;
  const limestone = generateLimestone(maxAniso);
  const terracotta = generateTerracotta(maxAniso);
  const asphalt = generateAsphalt(maxAniso);
  const cobble = generateCobble(maxAniso);
  const plaster = generatePlaster(maxAniso);
  const wood = generateWood(maxAniso);
  const foliage = generateFoliageCard(256);

  return {
    limestone,
    terracotta,
    asphalt,
    cobble,
    plaster,
    wood,
    foliage,
    dispose() {
      const groups = [limestone, terracotta, asphalt, cobble, plaster, wood];
      for (const g of groups) {
        g.map?.dispose();
        g.normalMap?.dispose();
        g.roughnessMap?.dispose();
      }
      foliage.dispose();
    },
  };
}
