/**
 * Deterministic 2km x 2km Adriatic World Geography:
 * 5 Districts (Stari Grad, Luka i Riva, Brdo, Industrijska Zona, Otok Svjetionik)
 * + Coastal Highway & South Bridge to Lighthouse Island.
 * Pure module: zero DOM, zero WebGL.
 */
import { fbm2D } from './prng.js';

export const WORLD_HALF_SIZE = 1000; // -1000..+1000 m (2km x 2km)
export const SEA_LEVEL = 0.0;

export const DISTRICTS = {
  old_town: { id: 'old_town', i18nKey: 'district_old_town', centerX: -60, centerZ: -150, color: '#d8b98a' },
  harbor: { id: 'harbor', i18nKey: 'district_harbor', centerX: -20, centerZ: 45, color: '#3996a8' },
  hillside: { id: 'hillside', i18nKey: 'district_hillside', centerX: -460, centerZ: -440, color: '#6d8a55' },
  industrial: { id: 'industrial', i18nKey: 'district_industrial', centerX: 540, centerZ: -40, color: '#8f6b56' },
  island: { id: 'island', i18nKey: 'district_island', centerX: 440, centerZ: 560, color: '#e2a84b' },
};

export const BRIDGE_SPAN = {
  x: 340,
  zStart: 108,
  zEnd: 375,
  halfWidth: 6.5,
  deckHeight: 6.2,
};

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Signed coast contour Z(x): land is z <= coastZ(x), sea is z > coastZ(x).
 * Harbor quay juts slightly south around x in [-320..320], Industrial wharf at [340..840].
 */
export function getCoastlineZ(x) {
  if (x >= -340 && x <= 340) return 112;
  if (x > 340 && x <= 860) return 126;
  if (x > 860) return 126 - (x - 860) * 0.65;
  // Western rocky headland curves gently north-west
  return 112 - Math.min(260, (-340 - x) * 0.34) + Math.sin(x * 0.015) * 18;
}

/**
 * Distance to Lighthouse Island center (440, 560), elliptical cove shape.
 */
export function getIslandMask(x, z) {
  const dx = (x - 440) / 210;
  const dz = (z - 560) / 185;
  const r = Math.hypot(dx, dz);
  return 1.0 - smoothstep(0.74, 1.04, r);
}

/**
 * Check if point is on the arched South Bridge deck connecting Industrial/Harbor edge to Lighthouse Island.
 */
export function getBridgeDeckHeight(x, z) {
  if (Math.abs(x - BRIDGE_SPAN.x) > BRIDGE_SPAN.halfWidth) return null;
  if (z < BRIDGE_SPAN.zStart || z > BRIDGE_SPAN.zEnd) return null;
  const t = (z - BRIDGE_SPAN.zStart) / (BRIDGE_SPAN.zEnd - BRIDGE_SPAN.zStart);
  const arch = Math.sin(t * Math.PI);
  return 1.8 + arch * (BRIDGE_SPAN.deckHeight - 1.8);
}

/**
 * Deterministic ground elevation at (x, z). Negative values are seabed below SEA_LEVEL (0).
 */
export function getGroundHeight(seed, x, z) {
  // Check South Bridge first if driving/walking across bridge? (terrain under bridge is water; bridge has its own deck collider)
  const islandMask = getIslandMask(x, z);
  const coastZ = getCoastlineZ(x);

  if (islandMask > 0.02) {
    // Lighthouse Island: flat dock at north landing (340..440, 380..430) rising to 22m lighthouse plateau
    const ridgeNoise = fbm2D(seed + 77, x * 0.008, z * 0.008, 3) * 6.0;
    const peakDist = Math.hypot(x - 455, z - 590);
    const peak = Math.max(0, 1 - peakDist / 160) * 16.5;
    const dockFlat = smoothstep(70, 20, Math.hypot(x - 360, z - 415));
    const h = (1.9 + peak + ridgeNoise * (1 - dockFlat)) * islandMask - (1 - islandMask) * 4.0;
    return h;
  }

  // Open sea south of coastline
  if (z > coastZ + 6) {
    const seaDepth = Math.min(14, (z - coastZ) * 0.16);
    return -seaDepth;
  }
  if (z > coastZ) {
    const t = (z - coastZ) / 6;
    return 1.6 * (1 - t) - 2.2 * t;
  }

  // Mainland districts
  // Harbor & Industrial flat waterfront zone near coast
  if (z > -25 && x >= -340 && x <= 860) {
    return 1.65;
  }

  // Old Town gentle limestone terraces (x in [-300..260], z in [-290..-25])
  if (x >= -300 && x <= 260 && z >= -290 && z <= -25) {
    const stepT = smoothstep(-25, -280, z);
    return 1.7 + stepT * 8.5;
  }

  // Industrial Port flat yard (x in [280..860], z in [-280..-25])
  if (x >= 280 && x <= 860 && z >= -280 && z <= -25) {
    return 1.85;
  }

  // Hillside (Brdo) rising terrain to +54m + outer natural mountain perimeter
  const northRise = smoothstep(-20, -780, z) * 48.0;
  const westRise = smoothstep(-260, -820, x) * 28.0;
  const eastRim = smoothstep(840, 1000, x) * 24.0;
  const noise = (fbm2D(seed, x * 0.004, z * 0.004, 4) - 0.35) * 18.0;
  const roadFlatten = getHighwayFlattenMask(x, z);
  const raw = Math.max(1.8, 2.2 + northRise + westRise + eastRim + noise);
  // Flatten slightly along coastal highway loop
  return raw * (1 - roadFlatten * 0.35) + Math.min(raw, 22) * (roadFlatten * 0.35);
}

function getHighwayFlattenMask(x, z) {
  // Smooth corridor around z ~ -320 (upper coastal highway) and x ~ -350
  const d1 = Math.abs(z + 310);
  const d2 = Math.abs(x + 340);
  const m1 = 1 - smoothstep(10, 42, d1);
  const m2 = 1 - smoothstep(10, 42, d2);
  return Math.max(m1, m2);
}

export function getDistrictAt(x, z) {
  if (getIslandMask(x, z) > 0.12) return 'island';
  const coastZ = getCoastlineZ(x);
  if (z > coastZ + 2) return 'sea';
  if (x >= 280 && z >= -280 && z <= 130) return 'industrial';
  if (x >= -340 && x < 280 && z >= -25 && z <= 120) return 'harbor';
  if (x >= -300 && x < 280 && z >= -295 && z < -25) return 'old_town';
  return 'hillside';
}

export function isWaterAt(seed, x, z) {
  if (getBridgeDeckHeight(x, z) !== null) return false;
  return getGroundHeight(seed, x, z) < -0.15;
}
