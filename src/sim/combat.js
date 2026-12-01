/**
 * Pure Combat & Ballistics Module:
 * 6 generic original weapons + fists melee, spread, recoil, reload,
 * aim-assist cone snap, and cover mitigation. Zero DOM, zero WebGL.
 */

export const WEAPONS = {
  fists: { id: 'fists', i18nKey: 'weapon_fists', damage: 22, range: 2.3, cooldown: 0.45, magSize: 0, reloadSec: 0, pellets: 1, spread: 0, recoil: 0, auto: false, priceCents: 0, ammoPriceCents: 0 },
  pistol: { id: 'pistol', i18nKey: 'weapon_pistol', damage: 28, range: 65, cooldown: 0.28, magSize: 12, reloadSec: 1.2, pellets: 1, spread: 0.018, recoil: 0.03, auto: false, priceCents: 25000, ammoPriceCents: 1800 },
  smg: { id: 'smg', i18nKey: 'weapon_smg', damage: 17, range: 55, cooldown: 0.10, magSize: 30, reloadSec: 1.5, pellets: 1, spread: 0.042, recoil: 0.02, auto: true, priceCents: 65000, ammoPriceCents: 3000 },
  shotgun: { id: 'shotgun', i18nKey: 'weapon_shotgun', damage: 18, range: 30, cooldown: 0.78, magSize: 6, reloadSec: 1.8, pellets: 6, spread: 0.095, recoil: 0.08, auto: false, priceCents: 90000, ammoPriceCents: 3500 },
  rifle: { id: 'rifle', i18nKey: 'weapon_rifle', damage: 26, range: 95, cooldown: 0.12, magSize: 30, reloadSec: 1.7, pellets: 1, spread: 0.024, recoil: 0.032, auto: true, priceCents: 145000, ammoPriceCents: 4500 },
  sniper: { id: 'sniper', i18nKey: 'weapon_sniper', damage: 95, range: 180, cooldown: 1.15, magSize: 5, reloadSec: 2.1, pellets: 1, spread: 0.003, recoil: 0.11, auto: false, priceCents: 220000, ammoPriceCents: 6000 },
  grenade: { id: 'grenade', i18nKey: 'weapon_grenade', damage: 140, range: 28, cooldown: 1.1, magSize: 1, reloadSec: 0.6, pellets: 1, spread: 0.02, recoil: 0.02, auto: false, priceCents: 45000, ammoPriceCents: 12000 },
};

export const WEAPON_ORDER = ['fists', 'pistol', 'smg', 'shotgun', 'rifle', 'sniper', 'grenade'];

export function computeAimAssistTarget(origin, forwardDir, targets, maxRange = 65, coneCos = 0.92) {
  let best = null;
  let bestScore = coneCos;
  for (const tgt of targets) {
    if (tgt.dead) continue;
    const dx = tgt.x - origin.x;
    const dy = (tgt.y + 1.15) - origin.y;
    const dz = tgt.z - origin.z;
    const dist = Math.hypot(dx, dy, dz);
    if (dist < 0.5 || dist > maxRange) continue;
    const dot = (dx * forwardDir.x + dy * forwardDir.y + dz * forwardDir.z) / dist;
    if (dot > bestScore) {
      bestScore = dot;
      best = { target: tgt, dirX: dx / dist, dirY: dy / dist, dirZ: dz / dist, dist };
    }
  }
  return best;
}

export function applyCoverMitigation(damage, targetInCover) {
  return targetInCover ? Math.round(damage * 0.45) : damage;
}

export function tryReloadWeapon(weaponSlot, spec) {
  if (!weaponSlot || spec.magSize <= 0) return false;
  if (weaponSlot.ammo >= spec.magSize || weaponSlot.reserve <= 0) return false;
  const needed = spec.magSize - weaponSlot.ammo;
  const take = Math.min(needed, weaponSlot.reserve);
  weaponSlot.ammo += take;
  weaponSlot.reserve -= take;
  return true;
}
