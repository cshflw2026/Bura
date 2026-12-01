/**
 * 128m Spatial Chunk Grid & Streaming Diff Planner.
 * Pure module: zero DOM, zero WebGL.
 */
import { WORLD_HALF_SIZE } from './districts.js';

export const CHUNK_SIZE = 128;
export const GRID_MIN = Math.floor(-WORLD_HALF_SIZE / CHUNK_SIZE); // -8
export const GRID_MAX = Math.ceil(WORLD_HALF_SIZE / CHUNK_SIZE) - 1; // +7

export function worldToChunkCoord(val) {
  return Math.floor(val / CHUNK_SIZE);
}

export function getChunkKey(x, z) {
  const cx = worldToChunkCoord(x);
  const cz = worldToChunkCoord(z);
  return `${cx},${cz}`;
}

export function parseChunkKey(key) {
  const [cx, cz] = key.split(',').map(Number);
  return { cx, cz, centerX: (cx + 0.5) * CHUNK_SIZE, centerZ: (cz + 0.5) * CHUNK_SIZE };
}

export class ChunkPlanner {
  constructor() {
    this.loaded = new Set();
  }

  /**
   * Given focus position (x, z) and viewDistance (m), returns { toLoad, toUnload, active }.
   */
  update(x, z, viewDistance = 260) {
    const fcx = worldToChunkCoord(x);
    const fcz = worldToChunkCoord(z);
    const radiusChunks = Math.ceil(viewDistance / CHUNK_SIZE);
    const desired = new Set();

    for (let dz = -radiusChunks; dz <= radiusChunks; dz++) {
      for (let dx = -radiusChunks; dx <= radiusChunks; dx++) {
        const cx = fcx + dx;
        const cz = fcz + dz;
        if (cx < GRID_MIN || cx > GRID_MAX || cz < GRID_MIN || cz > GRID_MAX) continue;
        const dist = Math.hypot(dx * CHUNK_SIZE, dz * CHUNK_SIZE);
        if (dist <= viewDistance + CHUNK_SIZE * 0.75) {
          desired.add(`${cx},${cz}`);
        }
      }
    }

    const toLoad = [];
    const toUnload = [];

    for (const k of desired) {
      if (!this.loaded.has(k)) {
        toLoad.push(k);
        this.loaded.add(k);
      }
    }
    for (const k of this.loaded) {
      if (!desired.has(k)) {
        toUnload.push(k);
        this.loaded.delete(k);
      }
    }

    return { toLoad, toUnload, activeCount: this.loaded.size };
  }
}
