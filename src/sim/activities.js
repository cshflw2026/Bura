/**
 * Daily-Seeded Repeatable Activities:
 * 1. Street Race (circuit checkpoints along Coastal Highway & Bridge)
 * 2. Delivery Run (timed multi-stop drop-off across districts)
 * 3. Store Robbery (hold-in-zone heist with police response)
 * Deterministic from (save.seed, monotonicDay). Cooldowns & diminishing returns enforced.
 */
import { SeededRng, hashString } from './prng.js';
import { addCashCents, computeActivityPayout } from './economy.js';

export const ACTIVITY_DEFS = {
  race: { id: 'race', i18nKey: 'act_race', basePayoutCents: 95000, cooldownSec: 45, startX: -335, startZ: 18 },
  delivery: { id: 'delivery', i18nKey: 'act_delivery', basePayoutCents: 75000, cooldownSec: 35, startX: 350, startZ: -185 },
  robbery: { id: 'robbery', i18nKey: 'act_robbery', basePayoutCents: 85000, cooldownSec: 60, startX: -145, startZ: -128 },
};

const RACE_CIRCUITS = [
  [
    { x: -320, z: 22, r: 14 },
    { x: -460, z: -40, r: 15 },
    { x: -480, z: -265, r: 15 },
    { x: -240, z: -265, r: 15 },
    { x: 240, z: -265, r: 15 },
    { x: 340, z: 22, r: 15 },
    { x: -20, z: 22, r: 15 },
  ],
  [
    { x: 240, z: 22, r: 14 },
    { x: 340, z: 95, r: 15 },
    { x: 340, z: 390, r: 16 },
    { x: 455, z: 585, r: 16 },
    { x: 340, z: 390, r: 16 },
    { x: 340, z: 22, r: 15 },
  ],
  [
    { x: -480, z: -265, r: 15 },
    { x: -480, z: -520, r: 16 },
    { x: -120, z: -520, r: 16 },
    { x: 260, z: -460, r: 16 },
    { x: 340, z: -220, r: 15 },
    { x: 240, z: -120, r: 15 },
    { x: -240, z: -120, r: 15 },
  ],
];

const DELIVERY_STOPS = [
  { x: -45, z: -8 },
  { x: -120, z: 120 },
  { x: 55, z: -8 },
  { x: 420, z: -165 },
  { x: 560, z: -60 },
  { x: -380, z: -380 },
  { x: 380, z: 445 },
];

const ROBBERY_STORES = [
  { x: -145, z: -128 },
  { x: 55, z: -8 },
  { x: -95, z: -155 },
  { x: 340, z: -185 },
];

export function generateDailyActivitySpec(seed, monotonicDay, actId) {
  const day = Math.max(0, Math.floor(monotonicDay));
  const combinedSeed = (seed ^ Math.imul(day + 1, 2654435761) ^ hashString(actId)) >>> 0;
  const rng = new SeededRng(combinedSeed);
  const def = ACTIVITY_DEFS[actId];
  if (!def) throw new Error(`Unknown activity: ${actId}`);

  if (actId === 'race') {
    const circuitIdx = rng.int(0, RACE_CIRCUITS.length - 1);
    const checkpoints = RACE_CIRCUITS[circuitIdx];
    return {
      id: 'race',
      day,
      timeLimitSec: 115 + checkpoints.length * 8,
      checkpoints,
      basePayoutCents: def.basePayoutCents,
    };
  }

  if (actId === 'delivery') {
    const a = rng.pick(DELIVERY_STOPS);
    let b = rng.pick(DELIVERY_STOPS);
    if (b.x === a.x && b.z === a.z) b = DELIVERY_STOPS[(DELIVERY_STOPS.indexOf(a) + 2) % DELIVERY_STOPS.length];
    return {
      id: 'delivery',
      day,
      timeLimitSec: 120,
      checkpoints: [
        { x: a.x, z: a.z, r: 11 },
        { x: b.x, z: b.z, r: 11 },
      ],
      basePayoutCents: def.basePayoutCents,
    };
  }

  // Robbery
  const store = rng.pick(ROBBERY_STORES);
  return {
    id: 'robbery',
    day,
    timeLimitSec: 90,
    holdSec: 8.0,
    wantedLevel: 2,
    checkpoints: [{ x: store.x, z: store.z, r: 9 }],
    basePayoutCents: def.basePayoutCents,
  };
}

export class ActivityRunner {
  constructor(save) {
    this.save = save;
    this.active = null; // { id, spec, stepIndex, timeLeft, holdProgress }
  }

  _syncDay(monotonicDay) {
    const day = Math.max(0, Math.floor(monotonicDay));
    if (day > (this.save.activities.lastDay || 0)) {
      this.save.activities.completionsToday = {};
      this.save.activities.lastDay = day;
    }
  }

  tickCooldowns(dt) {
    const cds = this.save.activities.cooldowns;
    for (const key of Object.keys(cds)) {
      cds[key] = Math.max(0, (cds[key] || 0) - dt);
    }
  }

  getCooldownRemaining(actId) {
    return Math.ceil(this.save.activities.cooldowns?.[actId] || 0);
  }

  start(actId, monotonicDay) {
    if (this.active) return { ok: false, reason: 'ALREADY_ACTIVE' };
    this._syncDay(monotonicDay);
    const cd = this.getCooldownRemaining(actId);
    if (cd > 0) return { ok: false, reason: 'ON_COOLDOWN', remainingSec: cd };

    const spec = generateDailyActivitySpec(this.save.seed, monotonicDay, actId);
    this.active = {
      id: actId,
      spec,
      stepIndex: 0,
      timeLeft: spec.timeLimitSec,
      holdProgress: 0,
    };
    return { ok: true, active: this.active };
  }

  getCurrentTarget() {
    if (!this.active) return null;
    return this.active.spec.checkpoints[this.active.stepIndex] || null;
  }

  step(dt, { playerX, playerZ, inVehicle = false, wantedLevel = 0 }) {
    if (!this.active) return null;
    this.active.timeLeft -= dt;
    if (this.active.timeLeft <= 0) {
      const failedId = this.active.id;
      this.active = null;
      return { event: 'FAILED', id: failedId };
    }

    const tgt = this.getCurrentTarget();
    if (!tgt) return null;
    const dist = Math.hypot(playerX - tgt.x, playerZ - tgt.z);

    if (this.active.id === 'robbery') {
      if (dist <= tgt.r) {
        this.active.holdProgress += dt;
        if (this.active.holdProgress >= this.active.spec.holdSec) {
          return this._completeActive();
        }
      }
      return null;
    }

    if (this.active.id === 'race' && !inVehicle) {
      return null;
    }

    if (dist <= tgt.r) {
      this.active.stepIndex += 1;
      if (this.active.stepIndex >= this.active.spec.checkpoints.length) {
        return this._completeActive();
      }
      return { event: 'CHECKPOINT', stepIndex: this.active.stepIndex, total: this.active.spec.checkpoints.length };
    }

    return null;
  }

  _completeActive() {
    const { id, spec } = this.active;
    const countToday = this.save.activities.completionsToday[id] || 0;
    const payoutCents = computeActivityPayout(spec.basePayoutCents, countToday);
    this.save.activities.completionsToday[id] = countToday + 1;
    this.save.activities.cooldowns[id] = ACTIVITY_DEFS[id].cooldownSec;
    addCashCents(this.save, payoutCents);
    this.active = null;
    return { event: 'COMPLETED', id, payoutCents, wantedTrigger: spec.wantedLevel || 0 };
  }

  cancel() {
    this.active = null;
  }
}
