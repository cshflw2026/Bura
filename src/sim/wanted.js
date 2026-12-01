/**
 * Wanted System (Levels 0-5): crime reporting, witness checks, dispatch scaling,
 * search & evasion cooldown, and busted/wasted resolution. Pure module.
 */

export const WANTED_DISPATCH_TABLE = {
  0: { cruisers: 0, officers: 0, roadblocks: 0, boats: 0, evadeSec: 0 },
  1: { cruisers: 1, officers: 2, roadblocks: 0, boats: 0, evadeSec: 16 },
  2: { cruisers: 2, officers: 4, roadblocks: 0, boats: 0, evadeSec: 22 },
  3: { cruisers: 3, officers: 6, roadblocks: 1, boats: 0, evadeSec: 28 },
  4: { cruisers: 4, officers: 8, roadblocks: 2, boats: 1, evadeSec: 36 },
  5: { cruisers: 5, officers: 10, roadblocks: 3, boats: 1, evadeSec: 45 },
};

const CRIME_HEAT = {
  weapon_fire: 30,
  vehicle_theft: 45,
  assault: 40,
  robbery: 75,
  explosion: 80,
  officer_hit: 110,
};

export class WantedSystem {
  constructor() {
    this.level = 0; // 0..5
    this.heat = 0;
    this.evadeTimer = 0;
    this.searching = false;
    this.bustedProgress = 0;
    this.lastKnownPos = { x: 0, z: 0 };
  }

  reportCrime(crimeType, pos, witnessed = true) {
    if (!witnessed && crimeType !== 'explosion' && crimeType !== 'robbery') {
      return this.level;
    }
    const delta = CRIME_HEAT[crimeType] ?? 30;
    this.heat = Math.min(500, this.heat + delta);
    this.lastKnownPos = { x: pos.x, z: pos.z };

    const targetLevel =
      this.heat >= 420
        ? 5
        : this.heat >= 300
        ? 4
        : this.heat >= 190
        ? 3
        : this.heat >= 95
        ? 2
        : this.heat >= 30
        ? 1
        : 0;

    if (targetLevel > this.level) {
      this.level = targetLevel;
    }
    if (this.level > 0) {
      this.evadeTimer = WANTED_DISPATCH_TABLE[this.level].evadeSec;
      this.searching = false;
    }
    return this.level;
  }

  forceLevel(level) {
    this.level = Math.max(0, Math.min(5, Math.floor(level)));
    this.heat = this.level * 95;
    this.evadeTimer = WANTED_DISPATCH_TABLE[this.level].evadeSec;
    this.searching = false;
    this.bustedProgress = 0;
  }

  getDispatchBudget() {
    return WANTED_DISPATCH_TABLE[this.level] || WANTED_DISPATCH_TABLE[0];
  }

  /**
   * Update evasion cooldown and busted proximity check.
   * Returns { cleared: boolean, busted: boolean }.
   */
  step(dt, { playerX, playerZ, playerSpeed = 0, anyOfficerHasLOS = false, nearestOfficerDist = Infinity }) {
    if (this.level === 0) {
      this.heat = Math.max(0, this.heat - dt * 8);
      this.bustedProgress = 0;
      return { cleared: false, busted: false };
    }

    // Busted check: slow/pinned near an officer for >= 2.2s
    if (nearestOfficerDist < 4.5 && Math.abs(playerSpeed) < 1.8) {
      this.bustedProgress += dt;
      if (this.bustedProgress >= 2.2) {
        return { cleared: false, busted: true };
      }
    } else {
      this.bustedProgress = Math.max(0, this.bustedProgress - dt * 1.5);
    }

    if (anyOfficerHasLOS) {
      this.lastKnownPos = { x: playerX, z: playerZ };
      this.searching = false;
      this.evadeTimer = WANTED_DISPATCH_TABLE[this.level].evadeSec;
    } else {
      this.searching = true;
      this.evadeTimer -= dt;
      if (this.evadeTimer <= 0) {
        this.clear();
        return { cleared: true, busted: false };
      }
    }

    return { cleared: false, busted: false };
  }

  clear() {
    this.level = 0;
    this.heat = 0;
    this.evadeTimer = 0;
    this.searching = false;
    this.bustedProgress = 0;
  }
}
