/**
 * 2D Minimap & Full Map renderer showing districts, coastline, roads, bridge,
 * Lighthouse Island, POIs, police alerts, and active GPS route.
 */
import { BRIDGE_SPAN, DISTRICTS, WORLD_HALF_SIZE, getCoastlineZ } from '../sim/districts.js';

export class MinimapRenderer {
  constructor(canvas, layout) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.layout = layout;
  }

  render({ playerX, playerZ, playerYaw, gpsRoute = [], missionTarget = null, wantedLevel = 0, zoomRadius = 220 }) {
    const { ctx, canvas, layout } = this;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // Sea background
    ctx.fillStyle = '#0e4f5c';
    ctx.fillRect(0, 0, w, h);

    const scale = Math.min(w, h) / (zoomRadius * 2);
    const toScreenX = (wx) => w * 0.5 + (wx - playerX) * scale;
    const toScreenY = (wz) => h * 0.5 + (wz - playerZ) * scale;

    // Mainland land polygon along coastline
    ctx.fillStyle = '#2d3730';
    ctx.beginPath();
    ctx.moveTo(toScreenX(-WORLD_HALF_SIZE), toScreenY(-WORLD_HALF_SIZE));
    ctx.lineTo(toScreenX(WORLD_HALF_SIZE), toScreenY(-WORLD_HALF_SIZE));
    for (let x = WORLD_HALF_SIZE; x >= -WORLD_HALF_SIZE; x -= 40) {
      ctx.lineTo(toScreenX(x), toScreenY(getCoastlineZ(x)));
    }
    ctx.closePath();
    ctx.fill();

    // District tint zones
    ctx.fillStyle = 'rgba(216, 185, 138, 0.25)';
    ctx.fillRect(toScreenX(-300), toScreenY(-290), 560 * scale, 265 * scale); // Old Town
    ctx.fillStyle = 'rgba(143, 107, 86, 0.25)';
    ctx.fillRect(toScreenX(280), toScreenY(-280), 580 * scale, 400 * scale); // Industrial

    // Lighthouse Island
    ctx.fillStyle = '#3a4635';
    ctx.beginPath();
    ctx.ellipse(toScreenX(440), toScreenY(560), 195 * scale, 170 * scale, 0, 0, Math.PI * 2);
    ctx.fill();

    // Roads
    ctx.strokeStyle = '#6f747a';
    ctx.lineWidth = Math.max(2, 7 * scale);
    ctx.lineCap = 'round';
    for (const edge of layout.roadGraph.edges) {
      const a = layout.roadGraph.nodeMap.get(edge.from);
      const b = layout.roadGraph.nodeMap.get(edge.to);
      ctx.strokeStyle = edge.isBridge ? '#d4be98' : edge.highway ? '#8d9299' : '#63686e';
      ctx.beginPath();
      ctx.moveTo(toScreenX(a.x), toScreenY(a.z));
      ctx.lineTo(toScreenX(b.x), toScreenY(b.z));
      ctx.stroke();
    }

    // Active GPS route
    if (gpsRoute.length > 1) {
      ctx.strokeStyle = '#e6a832';
      ctx.lineWidth = Math.max(2.5, 4 * scale);
      ctx.beginPath();
      gpsRoute.forEach((pt, i) => {
        const sx = toScreenX(pt.x);
        const sy = toScreenY(pt.z);
        if (i === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      });
      ctx.stroke();
    }

    // POIs
    for (const poi of layout.pois) {
      const sx = toScreenX(poi.x);
      const sy = toScreenY(poi.z);
      if (sx < -10 || sx > w + 10 || sy < -10 || sy > h + 10) continue;
      ctx.fillStyle =
        poi.type === 'garage'
          ? '#4e9ae6'
          : poi.type.startsWith('shop')
          ? '#e6a832'
          : poi.type === 'property'
          ? '#3fb97c'
          : '#f5f2eb';
      ctx.beginPath();
      ctx.arc(sx, sy, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Mission Objective Marker
    if (missionTarget) {
      const mx = toScreenX(missionTarget.x);
      const my = toScreenY(missionTarget.z);
      ctx.strokeStyle = '#ff4b3e';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(mx, my, 6, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Player Heading Arrow at center
    ctx.save();
    ctx.translate(w * 0.5, h * 0.5);
    ctx.rotate(-playerYaw);
    ctx.fillStyle = wantedLevel > 0 ? '#ff584a' : '#ffffff';
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(5, 6);
    ctx.lineTo(0, 3);
    ctx.lineTo(-5, 6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

export function renderFullMap(canvas, layout, { playerX, playerZ, gpsRoute = [], missionTarget = null, lang = 'hr', labels = {} }) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#0e4f5c';
  ctx.fillRect(0, 0, w, h);

  const toX = (wx) => ((wx + WORLD_HALF_SIZE) / (WORLD_HALF_SIZE * 2)) * w;
  const toY = (wz) => ((wz + WORLD_HALF_SIZE) / (WORLD_HALF_SIZE * 2)) * h;

  // Land
  ctx.fillStyle = '#2d3830';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(w, 0);
  for (let x = WORLD_HALF_SIZE; x >= -WORLD_HALF_SIZE; x -= 40) {
    ctx.lineTo(toX(x), toY(getCoastlineZ(x)));
  }
  ctx.closePath();
  ctx.fill();

  // Island
  ctx.fillStyle = '#3a4635';
  ctx.beginPath();
  ctx.ellipse(toX(440), toY(560), (195 / 2000) * w, (170 / 2000) * h, 0, 0, Math.PI * 2);
  ctx.fill();

  // Roads & Bridge
  for (const edge of layout.roadGraph.edges) {
    const a = layout.roadGraph.nodeMap.get(edge.from);
    const b = layout.roadGraph.nodeMap.get(edge.to);
    ctx.strokeStyle = edge.isBridge ? '#e2cfb0' : edge.highway ? '#9fa5ad' : '#6b7076';
    ctx.lineWidth = edge.highway ? 3 : 2;
    ctx.beginPath();
    ctx.moveTo(toX(a.x), toY(a.z));
    ctx.lineTo(toX(b.x), toY(b.z));
    ctx.stroke();
  }

  // GPS route
  if (gpsRoute.length > 1) {
    ctx.strokeStyle = '#e6a832';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    gpsRoute.forEach((pt, i) => {
      if (i === 0) ctx.moveTo(toX(pt.x), toY(pt.z));
      else ctx.lineTo(toX(pt.x), toY(pt.z));
    });
    ctx.stroke();
  }

  // POIs
  for (const poi of layout.pois) {
    ctx.fillStyle = poi.type === 'garage' ? '#4e9ae6' : poi.type.startsWith('shop') ? '#e6a832' : '#3fb97c';
    ctx.beginPath();
    ctx.arc(toX(poi.x), toY(poi.z), 4.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // District Labels
  ctx.font = '600 11px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f5f2eb';
  for (const d of Object.values(DISTRICTS)) {
    ctx.fillText(labels[d.i18nKey] || d.id, toX(d.centerX), toY(d.centerZ));
  }

  // Mission Target
  if (missionTarget) {
    ctx.strokeStyle = '#ff4b3e';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(toX(missionTarget.x), toY(missionTarget.z), 8, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Player dot
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(toX(playerX), toY(playerZ), 5, 0, Math.PI * 2);
  ctx.fill();

  return {
    screenToWorld(sx, sy) {
      return {
        x: (sx / w) * WORLD_HALF_SIZE * 2 - WORLD_HALF_SIZE,
        z: (sy / h) * WORLD_HALF_SIZE * 2 - WORLD_HALF_SIZE,
      };
    },
    bridgeCenter: { x: BRIDGE_SPAN.x, z: (BRIDGE_SPAN.zStart + BRIDGE_SPAN.zEnd) * 0.5 },
  };
}
