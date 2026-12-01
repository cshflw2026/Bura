/**
 * Pure Verlet 14-Joint Ragdoll Skeleton Solver.
 * - 14 joints matching the 14-bone skinned humanoid in characters.js
 * - Distance constraints + spine/limb anti-collapse bracing
 * - Ground height collision with friction & velocity damping
 * - Energy-threshold sleep state so bodies rest stably without exploding
 * - Fixed timestep (1/60s) with capped accumulator & pool cap (12)
 */

export const RAGDOLL_JOINTS = [
  'hips',        // 0
  'spine',       // 1
  'chest',       // 2
  'head',        // 3
  'shoulderL',   // 4
  'upperArmL',   // 5
  'forearmL',    // 6
  'shoulderR',   // 7
  'upperArmR',   // 8
  'forearmR',    // 9
  'thighL',      // 10
  'shinL',       // 11
  'thighR',      // 12
  'shinR',       // 13
];

const BIND_OFFSETS = [
  [0, 0.96, 0],     // 0 hips
  [0, 1.12, 0],     // 1 spine
  [0, 1.36, 0],     // 2 chest
  [0, 1.66, 0],     // 3 head
  [0.18, 1.48, 0],  // 4 shoulderL
  [0.26, 1.34, 0],  // 5 upperArmL
  [0.26, 1.04, 0],  // 6 forearmL
  [-0.18, 1.48, 0], // 7 shoulderR
  [-0.26, 1.34, 0], // 8 upperArmR
  [-0.26, 1.04, 0], // 9 forearmR
  [0.11, 0.92, 0],  // 10 thighL
  [0.11, 0.48, 0],  // 11 shinL
  [-0.11, 0.92, 0], // 12 thighR
  [-0.11, 0.48, 0], // 13 shinR
];

const BONE_EDGES = [
  [0, 1], [1, 2], [2, 3],
  [2, 4], [4, 5], [5, 6],
  [2, 7], [7, 8], [8, 9],
  [0, 10], [10, 11],
  [0, 12], [12, 13],
  // Structural braces to prevent unnatural folding
  [0, 2], [4, 7], [10, 12], [1, 3], [4, 10], [7, 12],
];

export class VerletRagdoll {
  constructor() {
    this.active = false;
    this.sleeping = false;
    this.sleepTimer = 0;
    this.age = 0;
    this.accumulator = 0;

    this.pos = Array.from({ length: 14 }, () => ({ x: 0, y: 0, z: 0 }));
    this.prev = Array.from({ length: 14 }, () => ({ x: 0, y: 0, z: 0 }));
    this.constraints = BONE_EDGES.map(([a, b]) => {
      const pa = BIND_OFFSETS[a];
      const pb = BIND_OFFSETS[b];
      return { a, b, rest: Math.hypot(pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]) };
    });
  }

  spawn(x, y, z, yaw = 0, impulse = { x: 0, y: 2, z: -4 }, hitJoint = 2) {
    this.active = true;
    this.sleeping = false;
    this.sleepTimer = 0;
    this.age = 0;
    this.accumulator = 0;

    const sinY = Math.sin(yaw);
    const cosY = Math.cos(yaw);

    for (let i = 0; i < 14; i++) {
      const [ox, oy, oz] = BIND_OFFSETS[i];
      const wx = x + ox * cosY + oz * sinY;
      const wy = y + oy;
      const wz = z - ox * sinY + oz * cosY;
      this.pos[i].x = wx;
      this.pos[i].y = wy;
      this.pos[i].z = wz;
      this.prev[i].x = wx;
      this.prev[i].y = wy;
      this.prev[i].z = wz;
    }

    // Apply clamped impulse at impact joint & neighbors
    const maxImp = 14;
    const impLen = Math.hypot(impulse.x, impulse.y, impulse.z);
    const scale = impLen > maxImp ? maxImp / impLen : 1;
    const dt = 1 / 60;
    for (let i = 0; i < 14; i++) {
      const falloff = i === hitJoint ? 1.0 : 0.45;
      this.prev[i].x -= impulse.x * scale * falloff * dt;
      this.prev[i].y -= impulse.y * scale * falloff * dt;
      this.prev[i].z -= impulse.z * scale * falloff * dt;
    }
  }

  step(dt, groundHeightFn) {
    if (!this.active || this.sleeping) return;

    this.age += dt;
    this.accumulator = Math.min(this.accumulator + Math.max(0, dt), 4 / 60);
    const fixedDt = 1 / 60;

    while (this.accumulator >= fixedDt) {
      this.accumulator -= fixedDt;
      this._integrateAndSolve(fixedDt, groundHeightFn);
    }
  }

  _integrateAndSolve(dt, groundHeightFn) {
    const damping = 0.985;
    const gravity = -18.0 * dt * dt;

    let totalKinetic = 0;
    for (let i = 0; i < 14; i++) {
      const p = this.pos[i];
      const pv = this.prev[i];
      const vx = Math.max(-0.5, Math.min(0.5, (p.x - pv.x) * damping));
      const vy = Math.max(-0.5, Math.min(0.5, (p.y - pv.y) * damping));
      const vz = Math.max(-0.5, Math.min(0.5, (p.z - pv.z) * damping));
      pv.x = p.x;
      pv.y = p.y;
      pv.z = p.z;
      p.x += vx;
      p.y += vy + gravity;
      p.z += vz;
      totalKinetic += vx * vx + vy * vy + vz * vz;
    }

    // 6 constraint relaxation iterations
    for (let iter = 0; iter < 6; iter++) {
      for (let c = 0; c < this.constraints.length; c++) {
        const { a, b, rest } = this.constraints[c];
        const pa = this.pos[a];
        const pb = this.pos[b];
        const dx = pb.x - pa.x;
        const dy = pb.y - pa.y;
        const dz = pb.z - pa.z;
        const dist = Math.hypot(dx, dy, dz) || 1e-6;
        const diff = (dist - rest) / dist * 0.5;
        pa.x += dx * diff;
        pa.y += dy * diff;
        pa.z += dz * diff;
        pb.x -= dx * diff;
        pb.y -= dy * diff;
        pb.z -= dz * diff;
      }

      // Ground plane collision + friction
      for (let i = 0; i < 14; i++) {
        const p = this.pos[i];
        const gy = groundHeightFn(p.x, p.z) + 0.08;
        if (p.y < gy) {
          p.y = gy;
          // Apply ground friction on horizontal motion
          const pv = this.prev[i];
          pv.x = p.x - (p.x - pv.x) * 0.72;
          pv.z = p.z - (p.z - pv.z) * 0.72;
        }
      }
    }

    // Sleep check once kinetic energy settles
    if (totalKinetic < 0.00025 && this.age > 0.6) {
      this.sleepTimer += dt;
      if (this.sleepTimer > 0.45) {
        this.sleeping = true;
      }
    } else {
      this.sleepTimer = 0;
    }
  }

  getConstraintError() {
    let maxErr = 0;
    for (const { a, b, rest } of this.constraints) {
      const pa = this.pos[a];
      const pb = this.pos[b];
      const d = Math.hypot(pb.x - pa.x, pb.y - pa.y, pb.z - pa.z);
      maxErr = Math.max(maxErr, Math.abs(d - rest));
    }
    return maxErr;
  }
}

export class RagdollPool {
  constructor(maxActive = 12) {
    this.maxActive = maxActive;
    this.pool = Array.from({ length: maxActive }, () => new VerletRagdoll());
    this.cursor = 0;
  }

  spawn(x, y, z, yaw, impulse, hitJoint = 2) {
    const rag = this.pool[this.cursor];
    this.cursor = (this.cursor + 1) % this.maxActive;
    rag.spawn(x, y, z, yaw, impulse, hitJoint);
    return rag;
  }

  stepAll(dt, groundHeightFn) {
    for (let i = 0; i < this.pool.length; i++) {
      if (this.pool[i].active) {
        this.pool[i].step(dt, groundHeightFn);
      }
    }
  }

  activeCount() {
    let n = 0;
    for (const r of this.pool) if (r.active) n++;
    return n;
  }
}
