/**
 * Pure Pedestrian Planner: sidewalk strolling, cafe/shop scenery actors,
 * panic reactions to shots/explosions, and behavior LOD. Zero DOM, zero WebGL.
 */
import { SeededRng } from './prng.js';
import { getGroundHeight, isWaterAt } from './districts.js';

const PED_OUTFITS = ['civilian_a', 'civilian_b', 'riviera'];

export class PedestrianPlanner {
  constructor(seed, roadGraph) {
    this.seed = seed;
    this.rng = new SeededRng(seed + 202);
    this.graph = roadGraph;
    this.peds = [];
    this.nextId = 1;
  }

  _spawnNear(playerX, playerZ) {
    const edge = this.rng.pick(this.graph.edges);
    if (edge.isBridge) return null;
    const a = this.graph.nodeMap.get(edge.from);
    const b = this.graph.nodeMap.get(edge.to);
    const t = this.rng.next();
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.max(1, Math.hypot(dx, dz));
    const side = this.rng.chance(0.5) ? 1 : -1;
    const sidewalkOffset = (edge.width * 0.5 + 1.4) * side;

    const x = a.x + dx * t + (dz / len) * sidewalkOffset;
    const z = a.z + dz * t - (dx / len) * sidewalkOffset;
    if (isWaterAt(this.seed, x, z)) return null;
    if (Math.hypot(x - playerX, z - playerZ) < 18) return null;

    const isCafeActor = this.rng.chance(0.2);
    return {
      id: `ped_${this.nextId++}`,
      outfit: this.rng.pick(PED_OUTFITS),
      x,
      y: getGroundHeight(this.seed, x, z),
      z,
      yaw: Math.atan2(dx, dz) + (side > 0 ? 0 : Math.PI),
      speed: isCafeActor ? 0 : this.rng.range(1.2, 1.8),
      baseSpeed: isCafeActor ? 0 : 1.5,
      state: isCafeActor ? 'idle' : 'walk', // 'idle' | 'walk' | 'panic' | 'dead'
      panicTimer: 0,
      hp: 50,
      turnTimer: this.rng.range(3, 9),
      lod: 'near',
    };
  }

  triggerPanic(originX, originZ, radius = 45) {
    for (const p of this.peds) {
      if (p.state === 'dead') continue;
      const d = Math.hypot(p.x - originX, p.z - originZ);
      if (d < radius) {
        p.state = 'panic';
        p.panicTimer = 7.5;
        p.yaw = Math.atan2(p.x - originX, p.z - originZ);
      }
    }
  }

  step(dt, playerX, playerZ, maxPeds = 32) {
    this.peds = this.peds.filter((p) => {
      if (p.state === 'dead') return p.panicTimer > -12; // keep briefly for ragdoll
      return Math.hypot(p.x - playerX, p.z - playerZ) < 190;
    });

    let attempts = 0;
    while (this.peds.length < maxPeds && attempts < 20) {
      attempts++;
      const p = this._spawnNear(playerX, playerZ);
      if (p) this.peds.push(p);
    }

    for (const p of this.peds) {
      const d = Math.hypot(p.x - playerX, p.z - playerZ);
      p.lod = d < 105 ? 'near' : 'far';

      if (p.state === 'dead') {
        p.panicTimer -= dt;
        continue;
      }

      if (p.state === 'panic') {
        p.panicTimer -= dt;
        p.speed = 5.4;
        if (p.panicTimer <= 0) {
          p.state = p.baseSpeed > 0 ? 'walk' : 'idle';
          p.speed = p.baseSpeed;
        }
      } else {
        p.turnTimer -= dt;
        if (p.turnTimer <= 0) {
          p.turnTimer = this.rng.range(4, 10);
          if (p.baseSpeed > 0) p.yaw += this.rng.range(-0.9, 0.9);
        }
      }

      if (p.speed > 0.05) {
        const nx = p.x + Math.sin(p.yaw) * p.speed * dt;
        const nz = p.z + Math.cos(p.yaw) * p.speed * dt;
        if (!isWaterAt(this.seed, nx, nz)) {
          p.x = nx;
          p.z = nz;
          p.y = getGroundHeight(this.seed, p.x, p.z);
        } else {
          p.yaw += Math.PI * 0.75;
        }
      }
    }
    return this.peds;
  }
}
