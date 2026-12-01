/**
 * Pure Integer-Cent Economy & Progression Module.
 * Zero DOM, zero WebGL, zero floating-point currency math.
 */
import { WEAPONS } from './combat.js';

export const OUTFIT_CATALOG = {
  default: { id: 'default', priceCents: 0, i18nKey: 'outfit_default' },
  riviera: { id: 'riviera', priceCents: 12000, i18nKey: 'outfit_riviera' },
  enforcer: { id: 'enforcer', priceCents: 25000, i18nKey: 'outfit_enforcer' },
};

export const VEHICLE_CATALOG = {
  hatchback: { id: 'hatchback', priceCents: 0, i18nKey: 'veh_hatchback' },
  motorcycle: { id: 'motorcycle', priceCents: 390000, i18nKey: 'veh_motorcycle' },
  sedan: { id: 'sedan', priceCents: 450000, i18nKey: 'veh_sedan' },
  van: { id: 'van', priceCents: 520000, i18nKey: 'veh_van' },
  suv: { id: 'suv', priceCents: 680000, i18nKey: 'veh_suv' },
  sports: { id: 'sports', priceCents: 1250000, i18nKey: 'veh_sports' },
  speedboat: { id: 'speedboat', priceCents: 1400000, i18nKey: 'veh_speedboat' },
};

export const PROPERTY_CATALOG = {
  kiosk: { id: 'kiosk', i18nKey: 'prop_kiosk', priceCents: 180000, dailyIncomeCents: 35000, maxStoredCents: 105000 },
  warehouse: { id: 'warehouse', i18nKey: 'prop_warehouse', priceCents: 480000, dailyIncomeCents: 90000, maxStoredCents: 270000 },
  marina: { id: 'marina', i18nKey: 'prop_marina', priceCents: 750000, dailyIncomeCents: 135000, maxStoredCents: 405000 },
  villa: { id: 'villa', i18nKey: 'prop_villa', priceCents: 1200000, dailyIncomeCents: 210000, maxStoredCents: 630000 },
};

export const ARMOR_REFILL_CENTS = 15000;
export const REPAIR_COST_CENTS = 5000;

export function addCashCents(save, cents) {
  const safe = Math.max(0, Math.round(Number.isFinite(cents) ? cents : 0));
  save.player.cashCents = Math.max(0, Math.round(save.player.cashCents) + safe);
  if (save.stats) {
    save.stats.totalEarnedCents = Math.max(0, Math.round(save.stats.totalEarnedCents || 0) + safe);
  }
  return save.player.cashCents;
}

export function spendCashCents(save, cents) {
  const cost = Math.max(0, Math.round(Number.isFinite(cents) ? cents : 0));
  if (save.player.cashCents < cost) {
    return { ok: false, reason: 'INSUFFICIENT_FUNDS', remainingCents: save.player.cashCents };
  }
  save.player.cashCents -= cost;
  return { ok: true, remainingCents: save.player.cashCents };
}

export function buyWeaponOrAmmo(save, weaponId) {
  const spec = WEAPONS[weaponId];
  const slot = save.player.weapons[weaponId];
  if (!spec || !slot || weaponId === 'fists') {
    return { ok: false, reason: 'INVALID_WEAPON' };
  }
  if (!slot.owned) {
    const res = spendCashCents(save, spec.priceCents);
    if (!res.ok) return res;
    slot.owned = true;
    slot.ammo = spec.magSize;
    slot.reserve = spec.magSize * 2;
    save.player.equippedWeapon = weaponId;
    return { ok: true, action: 'BOUGHT_WEAPON', costCents: spec.priceCents };
  }
  const res = spendCashCents(save, spec.ammoPriceCents);
  if (!res.ok) return res;
  slot.reserve += Math.max(2, spec.magSize * 2);
  return { ok: true, action: 'BOUGHT_AMMO', costCents: spec.ammoPriceCents };
}

export function buyArmor(save) {
  if (save.player.armor >= 100) return { ok: false, reason: 'ALREADY_FULL' };
  const res = spendCashCents(save, ARMOR_REFILL_CENTS);
  if (!res.ok) return res;
  save.player.armor = 100;
  return { ok: true, costCents: ARMOR_REFILL_CENTS };
}

export function buyOrEquipOutfit(save, outfitId) {
  const cat = OUTFIT_CATALOG[outfitId];
  if (!cat) return { ok: false, reason: 'INVALID_OUTFIT' };
  if (!save.player.unlockedOutfits.includes(outfitId)) {
    const res = spendCashCents(save, cat.priceCents);
    if (!res.ok) return res;
    save.player.unlockedOutfits.push(outfitId);
  }
  save.player.outfit = outfitId;
  return { ok: true, outfit: outfitId };
}

export function buyOrSelectVehicle(save, vehicleId) {
  const cat = VEHICLE_CATALOG[vehicleId];
  if (!cat) return { ok: false, reason: 'INVALID_VEHICLE' };
  if (!save.garage.ownedVehicles.includes(vehicleId)) {
    const res = spendCashCents(save, cat.priceCents);
    if (!res.ok) return res;
    save.garage.ownedVehicles.push(vehicleId);
  }
  save.garage.activeVehicle = vehicleId;
  return { ok: true, vehicleId };
}

export function buyProperty(save, propId, monotonicDay) {
  const spec = PROPERTY_CATALOG[propId];
  const state = save.properties?.[propId];
  if (!spec || !state) return { ok: false, reason: 'INVALID_PROPERTY' };
  if (state.owned) return { ok: false, reason: 'ALREADY_OWNED' };
  const res = spendCashCents(save, spec.priceCents);
  if (!res.ok) return res;
  state.owned = true;
  state.storedCents = 0;
  state.lastClaimDay = Math.max(0, Math.floor(monotonicDay));
  return { ok: true, propId, costCents: spec.priceCents };
}

/**
 * Accrue passive property income using strictly monotonic calendar day.
 * Clock manipulation backwards cannot yield negative or extra income.
 * Income waits in storedCents until manually claimed.
 */
export function accruePropertyIncome(save, monotonicDay) {
  const safeDay = Math.max(0, Math.floor(monotonicDay));
  let totalAdded = 0;
  for (const [id, spec] of Object.entries(PROPERTY_CATALOG)) {
    const st = save.properties?.[id];
    if (!st || !st.owned) continue;
    const elapsedDays = Math.max(0, safeDay - (st.lastClaimDay || 0));
    if (elapsedDays > 0) {
      const gained = elapsedDays * spec.dailyIncomeCents;
      const nextStored = Math.min(spec.maxStoredCents, st.storedCents + gained);
      totalAdded += nextStored - st.storedCents;
      st.storedCents = nextStored;
      st.lastClaimDay = safeDay;
    }
  }
  return totalAdded;
}

export function claimPropertyIncome(save, propId) {
  const st = save.properties?.[propId];
  if (!st || !st.owned || st.storedCents <= 0) {
    return { ok: false, claimedCents: 0 };
  }
  const claimed = st.storedCents;
  st.storedCents = 0;
  addCashCents(save, claimed);
  return { ok: true, claimedCents: claimed };
}

export function applyBustedOrWastedFine(save, kind = 'wasted') {
  const rate = kind === 'busted' ? 0.12 : 0.08;
  const targetFee = Math.max(5000, Math.round(save.player.cashCents * rate));
  const actualFee = Math.min(save.player.cashCents, targetFee);
  save.player.cashCents = Math.max(0, save.player.cashCents - actualFee);
  save.player.health = 100;
  if (kind === 'wasted') {
    save.player.armor = 0;
    if (save.stats) save.stats.timesWasted = (save.stats.timesWasted || 0) + 1;
  } else {
    if (save.stats) save.stats.timesBusted = (save.stats.timesBusted || 0) + 1;
  }
  return actualFee;
}

export function computeActivityPayout(baseCents, completionsToday = 0) {
  const factor = Math.max(0.25, 1 / (1 + Math.max(0, completionsToday) * 0.45));
  return Math.max(1000, Math.round(baseCents * factor));
}
