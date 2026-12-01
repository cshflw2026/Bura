/**
 * Rapier 3D Physics World wrapper using vendored @dimforge/rapier3d-compat.
 * Builds per-chunk heightfield & building/bridge static colliders and disposes them cleanly on unload.
 */
import RAPIER_MOD from '../../vendor/rapier/rapier.mjs';
import { BRIDGE_SPAN, getBridgeDeckHeight, getGroundHeight } from '../sim/districts.js';
import { CHUNK_SIZE, parseChunkKey } from '../sim/chunks.js';

let rapierPromise = null;
export function ensureRapier() {
  if (!rapierPromise) {
    const mod = RAPIER_MOD.default || RAPIER_MOD;
    rapierPromise = mod.init().then(() => mod);
  }
  return rapierPromise;
}

export class PhysicsWorld {
  constructor(RAPIER, seed) {
    this.RAPIER = RAPIER;
    this.seed = seed;
    this.world = new RAPIER.World({ x: 0.0, y: -14.5, z: 0.0 });
    this.chunkColliders = new Map(); // chunkKey -> Collider[]
    this.staticColliders = [];
    this._buildGlobalBridgeAndQuayColliders();
  }

  _buildGlobalBridgeAndQuayColliders() {
    const { RAPIER, world } = this;
    // South Bridge segmented arched deck colliders so vehicles/player drive smoothly over water
    const segs = 12;
    const spanLen = BRIDGE_SPAN.zEnd - BRIDGE_SPAN.zStart;
    const segLen = spanLen / segs;
    for (let i = 0; i < segs; i++) {
      const z0 = BRIDGE_SPAN.zStart + i * segLen;
      const z1 = z0 + segLen;
      const zMid = (z0 + z1) * 0.5;
      const h0 = getBridgeDeckHeight(BRIDGE_SPAN.x, z0) ?? 1.8;
      const h1 = getBridgeDeckHeight(BRIDGE_SPAN.x, z1) ?? 1.8;
      const hMid = (h0 + h1) * 0.5;
      const pitch = -Math.atan2(h1 - h0, segLen);
      const qx = Math.sin(pitch * 0.5);
      const qw = Math.cos(pitch * 0.5);

      const desc = RAPIER.ColliderDesc.cuboid(BRIDGE_SPAN.halfWidth, 0.35, segLen * 0.52)
        .setTranslation(BRIDGE_SPAN.x, hMid - 0.35, zMid)
        .setRotation({ x: qx, y: 0, z: 0, w: qw })
        .setFriction(0.95);
      this.staticColliders.push(world.createCollider(desc));

      // Guardrails
      for (const side of [-1, 1]) {
        const railDesc = RAPIER.ColliderDesc.cuboid(0.28, 0.65, segLen * 0.52)
          .setTranslation(BRIDGE_SPAN.x + side * (BRIDGE_SPAN.halfWidth - 0.25), hMid + 0.55, zMid)
          .setRotation({ x: qx, y: 0, z: 0, w: qw });
        this.staticColliders.push(world.createCollider(railDesc));
      }
    }

    // Ferry Pier & Marina Pier deck colliders
    for (const px of [-120, 140]) {
      const pierDesc = RAPIER.ColliderDesc.cuboid(4.5, 0.4, 24)
        .setTranslation(px, 1.35, 134)
        .setFriction(0.9);
      this.staticColliders.push(world.createCollider(pierDesc));
    }
  }

  loadChunk(chunkKey, buildings = [], props = []) {
    if (this.chunkColliders.has(chunkKey)) return;
    const { RAPIER, world, seed } = this;
    const cols = [];
    const { centerX, centerZ } = parseChunkKey(chunkKey);

    // 1. Chunk Terrain Heightfield (8x8 cells = 9x9 vertices)
    const cells = 8;
    const rows = cells;
    const heights = new Float32Array((rows + 1) * (rows + 1));
    const xStart = centerX - CHUNK_SIZE * 0.5;
    const zStart = centerZ - CHUNK_SIZE * 0.5;
    const step = CHUNK_SIZE / cells;

    // Rapier heightfield indexes column-major [x * (ncols + 1) + z]
    for (let ix = 0; ix <= cells; ix++) {
      const wx = xStart + ix * step;
      for (let iz = 0; iz <= cells; iz++) {
        const wz = zStart + iz * step;
        heights[ix * (cells + 1) + iz] = getGroundHeight(seed, wx, wz);
      }
    }

    const hfDesc = RAPIER.ColliderDesc.heightfield(
      cells,
      cells,
      heights,
      { x: CHUNK_SIZE, y: 1.0, z: CHUNK_SIZE }
    )
      .setTranslation(centerX, 0, centerZ)
      .setFriction(0.95);
    cols.push(world.createCollider(hfDesc));

    // 2. Building Box Colliders
    for (const b of buildings) {
      const floorH = b.style === 'warehouse' ? 4.8 : 3.35;
      const h = b.floors * floorH;
      const halfYaw = (b.rotY || 0) * 0.5;
      const cDesc = RAPIER.ColliderDesc.cuboid(b.width * 0.5, h * 0.5, b.depth * 0.5)
        .setTranslation(b.x, b.y + h * 0.5, b.z)
        .setRotation({ x: 0, y: Math.sin(halfYaw), z: 0, w: Math.cos(halfYaw) });
      cols.push(world.createCollider(cDesc));
    }

    // 3. Container Colliders
    for (const p of props) {
      if (p.type !== 'container') continue;
      const halfYaw = (p.rotY || 0) * 0.5;
      const cDesc = RAPIER.ColliderDesc.cuboid(3.05, 1.3, 1.22)
        .setTranslation(p.x, p.y + 1.3, p.z)
        .setRotation({ x: 0, y: Math.sin(halfYaw), z: 0, w: Math.cos(halfYaw) });
      cols.push(world.createCollider(cDesc));
    }

    this.chunkColliders.set(chunkKey, cols);
  }

  unloadChunk(chunkKey) {
    const cols = this.chunkColliders.get(chunkKey);
    if (!cols) return;
    for (const c of cols) {
      this.world.removeCollider(c, false);
    }
    this.chunkColliders.delete(chunkKey);
  }

  getColliderCount() {
    return this.world.colliders.len();
  }

  step(dt) {
    this.world.timestep = Math.max(1 / 120, Math.min(1 / 20, dt));
    this.world.step();
  }

  castRay(ox, oy, oz, dx, dy, dz, maxToi = 100, excludeCollider = null) {
    const ray = new this.RAPIER.Ray({ x: ox, y: oy, z: oz }, { x: dx, y: dy, z: dz });
    const hit = this.world.castRay(
      ray,
      maxToi,
      true,
      undefined,
      undefined,
      excludeCollider || undefined
    );
    if (!hit) return null;
    return {
      toi: hit.timeOfImpact,
      x: ox + dx * hit.timeOfImpact,
      y: oy + dy * hit.timeOfImpact,
      z: oz + dz * hit.timeOfImpact,
      collider: hit.collider,
    };
  }

  sampleWalkableHeight(x, z) {
    const bridgeH = getBridgeDeckHeight(x, z);
    const groundH = getGroundHeight(this.seed, x, z);
    if (bridgeH !== null) return Math.max(bridgeH, groundH);
    return groundH;
  }

  dispose() {
    for (const k of [...this.chunkColliders.keys()]) {
      this.unloadChunk(k);
    }
    for (const c of this.staticColliders) {
      this.world.removeCollider(c, false);
    }
    this.staticColliders.length = 0;
    this.world.free();
  }
}
