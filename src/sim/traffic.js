/**
 * Pure Traffic Planner & Behavior LOD (30-60 active vehicles around player).
 * Lane-following on RoadGraph with intersection yielding, forward braking,
 * honk triggers, and deterministic recycling. Zero DOM, zero WebGL.
 */
import { SeededRng } from './prng.js';
import { getGroundHeight, getBridgeDeckHeight } from './districts.js';

const TRAFFIC_TYPES = ['hatchback', 'sedan', 'suv', 'sports', 'van', 'motorcycle'];

export class TrafficPlanner {
  constructor(seed, roadGraph) {
    this.seed = seed;
    this.rng = new SeededRng(seed + 101);
    this.graph = roadGraph;
    this.agents = [];
    this.nextId = 1;
  }

  _spawnAgentNear(playerX, playerZ) {
    // Pick an edge within 70m..240m of player
    const candidates = [];
    for (const edge of this.graph.edges) {
      const a = this.graph.nodeMap.get(edge.from);
      const b = this.graph.nodeMap.get(edge.to);
      const mx = (a.x + b.x) * 0.5;
      const mz = (a.z + b.z) * 0.5;
      const d = Math.hypot(mx - playerX, mz - playerZ);
      if (d > 55 && d < 320) candidates.push(edge);
    }
    const edge = candidates.length > 0 ? this.rng.pick(candidates) : this.rng.pick(this.graph.edges);
    const reverse = !edge.oneWay && this.rng.chance(0.5);
    const fromId = reverse ? edge.to : edge.from;
    const toId = reverse ? edge.from : edge.to;
    const a = this.graph.nodeMap.get(fromId);
    const b = this.graph.nodeMap.get(toId);
    const t = this.rng.range(0.1, 0.9);
    const x = a.x + (b.x - a.x) * t;
    const z = a.z + (b.z - a.z) * t;
    if (Math.hypot(x - playerX, z - playerZ) < 35) return null;

    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.max(1, Math.hypot(dx, dz));
    // Right-hand lane offset
    const laneOffset = 2.1;
    const rx = (dz / len) * laneOffset;
    const rz = (-dx / len) * laneOffset;

    const type = this.rng.pick(TRAFFIC_TYPES);
    return {
      id: `tr_${this.nextId++}`,
      type,
      fromId,
      toId,
      edgeId: edge.id,
      t,
      x: x + rx,
      y: Math.max(getBridgeDeckHeight(x, z) ?? -99, getGroundHeight(this.seed, x, z)) + 0.05,
      z: z + rz,
      yaw: Math.atan2(dx, dz),
      speed: edge.highway ? 18 : 11,
      targetSpeed: edge.highway ? 20 : 12,
      braking: false,
      honking: false,
      yieldTimer: 0,
      lod: 'near',
      hijacked: false,
    };
  }

  step(dt, playerX, playerZ, maxAgents = 38, panicOrigin = null) {
    // Recycle far agents or hijacked
    this.agents = this.agents.filter((ag) => {
      if (ag.hijacked) return false;
      return Math.hypot(ag.x - playerX, ag.z - playerZ) < 300;
    });

    while (this.agents.length < maxAgents) {
      const spawned = this._spawnAgentNear(playerX, playerZ);
      if (!spawned) break;
      this.agents.push(spawned);
    }

    for (let i = 0; i < this.agents.length; i++) {
      const ag = this.agents[i];
      const distPlayer = Math.hypot(ag.x - playerX, ag.z - playerZ);
      ag.lod = distPlayer < 140 ? 'near' : 'far';

      const a = this.graph.nodeMap.get(ag.fromId);
      const b = this.graph.nodeMap.get(ag.toId);
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const edgeLen = Math.max(1, Math.hypot(dx, dz));
      const fwdX = dx / edgeLen;
      const fwdZ = dz / edgeLen;

      let desiredSpeed = ag.targetSpeed;
      ag.braking = false;
      ag.honking = false;

      if (ag.lod === 'near') {
        // Yield to player if directly in front
        const toPlX = playerX - ag.x;
        const toPlZ = playerZ - ag.z;
        const plDist = Math.hypot(toPlX, toPlZ);
        if (plDist < 12 && (toPlX * fwdX + toPlZ * fwdZ) / Math.max(0.1, plDist) > 0.72) {
          desiredSpeed = 0;
          ag.braking = true;
          if (plDist < 8) ag.honking = true;
        }

        // Yield to leading vehicle on same direction
        for (let j = 0; j < this.agents.length; j++) {
          if (i === j) continue;
          const other = this.agents[j];
          const odx = other.x - ag.x;
          const odz = other.z - ag.z;
          const od = Math.hypot(odx, odz);
          if (od < 11 && od > 0.1) {
            const dotFwd = (odx * fwdX + odz * fwdZ) / od;
            const dotHeading = Math.sin(ag.yaw) * Math.sin(other.yaw) + Math.cos(ag.yaw) * Math.cos(other.yaw);
            if (dotFwd > 0.78 && dotHeading > 0.5) {
              desiredSpeed = 0;
              ag.braking = true;
              break;
            }
          }
        }

        // Intersection brief yield near node end (with tie-breaker timer so never deadlocks)
        if (ag.t > 0.92 && ag.yieldTimer < 0.8) {
          ag.yieldTimer += dt;
        }

        if (panicOrigin && Math.hypot(ag.x - panicOrigin.x, ag.z - panicOrigin.z) < 40) {
          desiredSpeed = 24;
        }
      }

      ag.speed += (desiredSpeed - ag.speed) * Math.min(1, dt * 4.0);
      ag.t += (ag.speed * dt) / edgeLen;

      if (ag.t >= 1.0) {
        // Advance to connected next node
        const options = (this.graph.adj.get(ag.toId) || []).filter((n) => n.to !== ag.fromId);
        const pickList = options.length > 0 ? options : this.graph.adj.get(ag.toId) || [];
        if (pickList.length > 0) {
          const next = this.rng.pick(pickList);
          ag.fromId = ag.toId;
          ag.toId = next.to;
          ag.edgeId = next.edge.id;
          ag.t = 0;
          ag.yieldTimer = 0;
          ag.targetSpeed = next.edge.highway ? 20 : 12;
        } else {
          ag.t = 0;
        }
      }

      const na = this.graph.nodeMap.get(ag.fromId);
      const nb = this.graph.nodeMap.get(ag.toId);
      const ndx = nb.x - na.x;
      const ndz = nb.z - na.z;
      const nLen = Math.max(1, Math.hypot(ndx, ndz));
      const rx = (ndz / nLen) * 2.1;
      const rz = (-ndx / nLen) * 2.1;

      ag.x = na.x + ndx * ag.t + rx;
      ag.z = na.z + ndz * ag.t + rz;
      const bridgeH = getBridgeDeckHeight(ag.x, ag.z);
      ag.y = (bridgeH !== null ? bridgeH : getGroundHeight(this.seed, ag.x, ag.z)) + 0.05;
      ag.yaw = Math.atan2(ndx, ndz);
    }

    return this.agents;
  }
}
