/**
 * Versioned Save System with migrations (v1 -> v2 -> v3), strict JSON import validation,
 * integer-cent money invariants, and deterministic save seed.
 */

export const SAVE_VERSION = 3;

export function createDefaultSettings() {
  return {
    lang: 'hr',
    quality: 'auto',
    sound: false, // OFF by default per brief
    haptics: true,
    blood: 'reduced', // 'off' | 'reduced' | 'full'
    aimAssist: true,
    leftHanded: false,
    tiltSteer: false,
    textScale: 'normal', // 'normal' | 'large'
    colorblindHud: false,
  };
}

export function createDefaultSave(seed = 20260714) {
  return {
    version: SAVE_VERSION,
    seed: Number.isInteger(seed) && seed > 0 ? seed : 20260714,
    savedAtMs: 0,
    highestDay: 0,
    settings: createDefaultSettings(),
    player: {
      x: -42,
      y: 2.0,
      z: 36,
      rotY: 0,
      health: 100,
      armor: 25,
      cashCents: 25000, // 250,00 € starting cash
      outfit: 'default',
      unlockedOutfits: ['default'],
      equippedWeapon: 'pistol',
      weapons: {
        fists: { owned: true, ammo: 0, reserve: 0 },
        pistol: { owned: true, ammo: 12, reserve: 48 },
        smg: { owned: false, ammo: 0, reserve: 0 },
        shotgun: { owned: false, ammo: 0, reserve: 0 },
        rifle: { owned: false, ammo: 0, reserve: 0 },
        sniper: { owned: false, ammo: 0, reserve: 0 },
        grenade: { owned: false, ammo: 0, reserve: 0 },
      },
    },
    garage: {
      ownedVehicles: ['hatchback'],
      activeVehicle: 'hatchback',
    },
    properties: {
      kiosk: { owned: false, storedCents: 0, lastClaimDay: 0 },
      warehouse: { owned: false, storedCents: 0, lastClaimDay: 0 },
      villa: { owned: false, storedCents: 0, lastClaimDay: 0 },
      marina: { owned: false, storedCents: 0, lastClaimDay: 0 },
    },
    missions: {
      completed: [],
      activeMissionId: null,
      activeStepIndex: 0,
    },
    activities: {
      cooldowns: {},
      completionsToday: {},
      lastDay: 0,
    },
    stats: {
      crimesCommitted: 0,
      missionsCleared: 0,
      totalEarnedCents: 25000,
      timesBusted: 0,
      timesWasted: 0,
    },
  };
}

const VALID_LANGS = new Set(['hr', 'en']);
const VALID_QUALITIES = new Set(['auto', 'low', 'medium', 'high']);
const VALID_BLOOD = new Set(['off', 'reduced', 'full']);
const VALID_TEXT_SCALE = new Set(['normal', 'large']);

function sanitizeSettings(raw) {
  const def = createDefaultSettings();
  if (!raw || typeof raw !== 'object') return def;
  return {
    lang: VALID_LANGS.has(raw.lang) ? raw.lang : def.lang,
    quality: VALID_QUALITIES.has(raw.quality) ? raw.quality : def.quality,
    sound: typeof raw.sound === 'boolean' ? raw.sound : def.sound,
    haptics: typeof raw.haptics === 'boolean' ? raw.haptics : def.haptics,
    blood: VALID_BLOOD.has(raw.blood) ? raw.blood : def.blood,
    aimAssist: typeof raw.aimAssist === 'boolean' ? raw.aimAssist : def.aimAssist,
    leftHanded: typeof raw.leftHanded === 'boolean' ? raw.leftHanded : def.leftHanded,
    tiltSteer: typeof raw.tiltSteer === 'boolean' ? raw.tiltSteer : def.tiltSteer,
    textScale: VALID_TEXT_SCALE.has(raw.textScale) ? raw.textScale : def.textScale,
    colorblindHud: typeof raw.colorblindHud === 'boolean' ? raw.colorblindHud : def.colorblindHud,
  };
}

/**
 * Migrate any older save (v1 or v2) to SAVE_VERSION (v3).
 */
export function migrateSave(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Save root must be an object');
  }
  const ver = Number(raw.version);
  if (!Number.isInteger(ver) || ver < 1 || ver > SAVE_VERSION) {
    throw new Error(`Unsupported save version: ${raw.version}`);
  }

  let data = structuredClone(raw);

  // v1 -> v2: convert legacy float euros to integer cents, add garage/properties
  if (data.version === 1) {
    const legacyEuros = Number(data.player?.cash ?? 250);
    const cents = Math.max(0, Math.round((Number.isFinite(legacyEuros) ? legacyEuros : 250) * 100));
    data.player = {
      ...(data.player || {}),
      cashCents: cents,
      armor: Number.isFinite(data.player?.armor) ? data.player.armor : 0,
      outfit: 'default',
      unlockedOutfits: ['default'],
    };
    delete data.player.cash;
    data.garage = { ownedVehicles: ['hatchback'], activeVehicle: 'hatchback' };
    data.properties = createDefaultSave().properties;
    data.version = 2;
  }

  // v2 -> v3: add highestDay, activities diminishing-returns tracking, textScale & colorblindHud
  if (data.version === 2) {
    data.highestDay = Number.isInteger(data.highestDay) ? Math.max(0, data.highestDay) : 0;
    data.activities = data.activities || { cooldowns: {}, completionsToday: {}, lastDay: 0 };
    data.stats = data.stats || createDefaultSave().stats;
    data.settings = sanitizeSettings(data.settings);
    data.version = 3;
  }

  // Normalize against v3 schema
  const base = createDefaultSave(Number.isInteger(data.seed) ? data.seed : 20260714);
  base.savedAtMs = Number.isFinite(data.savedAtMs) ? Math.max(0, data.savedAtMs) : 0;
  base.highestDay = Number.isInteger(data.highestDay) ? Math.max(0, data.highestDay) : 0;
  base.settings = sanitizeSettings(data.settings);

  if (data.player && typeof data.player === 'object') {
    base.player.x = Number.isFinite(data.player.x) ? data.player.x : base.player.x;
    base.player.y = Number.isFinite(data.player.y) ? data.player.y : base.player.y;
    base.player.z = Number.isFinite(data.player.z) ? data.player.z : base.player.z;
    base.player.rotY = Number.isFinite(data.player.rotY) ? data.player.rotY : 0;
    base.player.health = Number.isFinite(data.player.health) ? Math.max(1, Math.min(100, data.player.health)) : 100;
    base.player.armor = Number.isFinite(data.player.armor) ? Math.max(0, Math.min(100, data.player.armor)) : 0;
    base.player.cashCents = Number.isInteger(data.player.cashCents) ? Math.max(0, data.player.cashCents) : base.player.cashCents;
    if (typeof data.player.outfit === 'string') base.player.outfit = data.player.outfit;
    if (Array.isArray(data.player.unlockedOutfits)) {
      base.player.unlockedOutfits = data.player.unlockedOutfits.filter((x) => typeof x === 'string');
    }
    if (typeof data.player.equippedWeapon === 'string' && base.player.weapons[data.player.equippedWeapon]) {
      base.player.equippedWeapon = data.player.equippedWeapon;
    }
    if (data.player.weapons && typeof data.player.weapons === 'object') {
      for (const wKey of Object.keys(base.player.weapons)) {
        const w = data.player.weapons[wKey];
        if (w && typeof w === 'object') {
          base.player.weapons[wKey] = {
            owned: Boolean(w.owned),
            ammo: Number.isInteger(w.ammo) ? Math.max(0, w.ammo) : 0,
            reserve: Number.isInteger(w.reserve) ? Math.max(0, w.reserve) : 0,
          };
        }
      }
      base.player.weapons.fists.owned = true;
    }
  }

  if (data.garage && typeof data.garage === 'object') {
    if (Array.isArray(data.garage.ownedVehicles) && data.garage.ownedVehicles.length > 0) {
      base.garage.ownedVehicles = data.garage.ownedVehicles.filter((x) => typeof x === 'string');
    }
    if (typeof data.garage.activeVehicle === 'string') {
      base.garage.activeVehicle = data.garage.activeVehicle;
    }
  }

  if (data.properties && typeof data.properties === 'object') {
    for (const pKey of Object.keys(base.properties)) {
      const p = data.properties[pKey];
      if (p && typeof p === 'object') {
        base.properties[pKey] = {
          owned: Boolean(p.owned),
          storedCents: Number.isInteger(p.storedCents) ? Math.max(0, p.storedCents) : 0,
          lastClaimDay: Number.isInteger(p.lastClaimDay) ? Math.max(0, p.lastClaimDay) : 0,
        };
      }
    }
  }

  if (data.missions && typeof data.missions === 'object') {
    if (Array.isArray(data.missions.completed)) {
      base.missions.completed = data.missions.completed.filter((x) => typeof x === 'string');
    }
    base.missions.activeMissionId = typeof data.missions.activeMissionId === 'string' ? data.missions.activeMissionId : null;
    base.missions.activeStepIndex = Number.isInteger(data.missions.activeStepIndex) ? Math.max(0, data.missions.activeStepIndex) : 0;
  }

  if (data.activities && typeof data.activities === 'object') {
    base.activities.cooldowns = typeof data.activities.cooldowns === 'object' && data.activities.cooldowns ? { ...data.activities.cooldowns } : {};
    base.activities.completionsToday = typeof data.activities.completionsToday === 'object' && data.activities.completionsToday ? { ...data.activities.completionsToday } : {};
    base.activities.lastDay = Number.isInteger(data.activities.lastDay) ? Math.max(0, data.activities.lastDay) : 0;
  }

  if (data.stats && typeof data.stats === 'object') {
    for (const sKey of Object.keys(base.stats)) {
      if (Number.isInteger(data.stats[sKey]) && data.stats[sKey] >= 0) {
        base.stats[sKey] = data.stats[sKey];
      }
    }
  }

  return base;
}

export function exportSaveJson(saveObj) {
  const migrated = migrateSave(saveObj);
  return JSON.stringify(migrated, null, 2);
}

export function importSaveJson(jsonStr) {
  if (typeof jsonStr !== 'string' || jsonStr.trim().length === 0 || jsonStr.length > 200000) {
    return { ok: false, error: 'INVALID_JSON' };
  }
  let parsed;
  try {
    parsed = JSON.parse(jsonStr);
  } catch {
    return { ok: false, error: 'PARSE_ERROR' };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'INVALID_SHAPE' };
  }
  if (!Number.isInteger(parsed.version) || parsed.version < 1 || parsed.version > SAVE_VERSION) {
    return { ok: false, error: 'UNSUPPORTED_VERSION' };
  }
  if (parsed.player !== undefined && (typeof parsed.player !== 'object' || Array.isArray(parsed.player))) {
    return { ok: false, error: 'INVALID_PLAYER' };
  }
  if (parsed.player?.cashCents !== undefined && (!Number.isInteger(parsed.player.cashCents) || parsed.player.cashCents < 0)) {
    return { ok: false, error: 'INVALID_CURRENCY' };
  }
  try {
    const save = migrateSave(parsed);
    return { ok: true, save };
  } catch (err) {
    return { ok: false, error: err.message || 'MIGRATION_ERROR' };
  }
}
