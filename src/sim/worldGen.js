/**
 * Deterministic City Layout Generator from Save Seed.
 * Places modular buildings along blocks, landmarks, trees, street furniture,
 * shops, garages, properties, parked vehicles & boats.
 * Pure module: zero DOM, zero WebGL.
 */
import { SeededRng } from './prng.js';
import { getGroundHeight, getDistrictAt, isWaterAt } from './districts.js';
import { buildRoadGraph, snapToNearestRoad } from './roadGraph.js';
import { getChunkKey } from './chunks.js';

export const POIS = [
  { id: 'safehouse_riva', type: 'safehouse', i18nKey: 'district_harbor', x: -45, z: -8, district: 'harbor' },
  { id: 'shop_weapons', type: 'shop_weapons', i18nKey: 'shop_weapons', x: -95, z: -155, district: 'old_town' },
  { id: 'shop_clothes', type: 'shop_clothes', i18nKey: 'shop_clothes', x: 55, z: -8, district: 'harbor' },
  { id: 'shop_garage', type: 'garage', i18nKey: 'shop_garage', x: 420, z: -165, district: 'industrial' },
  { id: 'prop_kiosk', type: 'property', propId: 'kiosk', i18nKey: 'prop_kiosk', x: -12, z: 58, district: 'harbor' },
  { id: 'prop_warehouse', type: 'property', propId: 'warehouse', i18nKey: 'prop_warehouse', x: 560, z: -60, district: 'industrial' },
  { id: 'prop_villa', type: 'property', propId: 'villa', i18nKey: 'prop_villa', x: -380, z: -380, district: 'hillside' },
  { id: 'prop_marina', type: 'property', propId: 'marina', i18nKey: 'prop_marina', x: 165, z: 108, district: 'harbor' },
  { id: 'act_race', type: 'activity', actId: 'race', i18nKey: 'act_race', x: -335, z: 18, district: 'harbor' },
  { id: 'act_delivery', type: 'activity', actId: 'delivery', i18nKey: 'act_delivery', x: 350, z: -185, district: 'industrial' },
  { id: 'act_robbery', type: 'activity', actId: 'robbery', i18nKey: 'act_robbery', x: -145, z: -128, district: 'old_town' },
];

export function generateWorldLayout(seed) {
  const rng = new SeededRng(seed);
  const roadGraph = buildRoadGraph();

  const buildings = [];
  const landmarks = [];
  const trees = [];
  const props = [];
  const parkedVehicles = [];

  const isNearRoad = (x, z, minClear = 12) => snapToNearestRoad(roadGraph, x, z).dist < minClear;

  // 1. Hand-placed signature landmarks
  landmarks.push({ id: 'clock_tower', type: 'clock_tower', x: 2.5, y: getGroundHeight(seed, 2.5, -62), z: -62, rotY: 0 });
  landmarks.push({ id: 'lighthouse', type: 'lighthouse', x: 455, y: getGroundHeight(seed, 455, 595), z: 595, rotY: 0 });
  landmarks.push({ id: 'crane_1', type: 'crane', x: 470, y: 1.85, z: 92, rotY: 0 });
  landmarks.push({ id: 'crane_2', type: 'crane', x: 610, y: 1.85, z: 92, rotY: 0 });
  landmarks.push({ id: 'pier_ferry', type: 'pier', x: -120, y: 1.2, z: 135, rotY: 0 });
  landmarks.push({ id: 'pier_marina', type: 'pier', x: 140, y: 1.2, z: 135, rotY: 0 });
  landmarks.push({ id: 'south_bridge', type: 'south_bridge', x: 340, y: 0, z: 241.5, rotY: 0 });

  // 2. Old Town & Harbor Riva dense blocks
  for (let gx = -260; gx <= 210; gx += 26) {
    for (let gz = -245; gz <= 4; gz += 28) {
      const x = gx + rng.range(-2.5, 2.5);
      const z = gz + rng.range(-2.5, 2.5);
      if (isNearRoad(x, z, 11.5)) continue;
      if (Math.hypot(x - 2.5, z + 62) < 16) continue; // Keep Clock Tower plaza open
      if (isWaterAt(seed, x, z)) continue;

      const w = rng.range(10, 14.5);
      const d = rng.range(8.5, 11.5);
      const floors = z > -30 ? rng.int(3, 4) : rng.int(2, 4);
      const bSeed = rng.int(1, 99999);
      buildings.push({
        id: `b_ot_${buildings.length}`,
        chunkKey: getChunkKey(x, z),
        x,
        y: getGroundHeight(seed, x, z),
        z,
        width: w,
        depth: d,
        floors,
        rotY: z > -10 ? 0 : rng.pick([0, Math.PI / 2, Math.PI, -Math.PI / 2]),
        style: z > -20 ? 'waterfront' : 'old_town',
        hasArcade: z > -20 && rng.chance(0.55),
        hasAwning: z > -20 && rng.chance(0.45),
        seed: bSeed,
      });
    }
  }

  // 3. Hillside (Brdo) Terraced Villas with Pools
  for (let i = 0; i < 28; i++) {
    const x = rng.range(-640, 180);
    const z = rng.range(-620, -300);
    if (isNearRoad(x, z, 16)) continue;
    const y = getGroundHeight(seed, x, z);
    const bSeed = rng.int(1, 99999);
    buildings.push({
      id: `b_hs_${i}`,
      chunkKey: getChunkKey(x, z),
      x,
      y,
      z,
      width: rng.range(12, 16),
      depth: rng.range(10, 13),
      floors: 2,
      rotY: rng.range(-0.4, 0.4),
      style: 'villa',
      hasArcade: false,
      hasAwning: false,
      hasPool: rng.chance(0.7),
      seed: bSeed,
    });
  }

  // 4. Industrial Port Warehouses & Shipping Containers
  const warehouseCoords = [
    [410, -135, 24, 15],
    [515, -135, 26, 16],
    [620, -135, 24, 15],
    [445, -35, 22, 14],
    [580, -35, 26, 15],
  ];
  warehouseCoords.forEach(([x, z, width, depth], i) => {
    buildings.push({
      id: `b_ind_${i}`,
      chunkKey: getChunkKey(x, z),
      x,
      y: getGroundHeight(seed, x, z),
      z,
      width,
      depth,
      floors: 2,
      rotY: 0,
      style: 'warehouse',
      hasArcade: false,
      hasAwning: false,
      seed: 500 + i,
    });
  });

  // Shipping containers along crane berths
  for (let i = 0; i < 24; i++) {
    const cx = 420 + (i % 6) * 38 + rng.range(-2, 2);
    const cz = 48 + Math.floor(i / 6) * 14;
    props.push({
      id: `cont_${i}`,
      chunkKey: getChunkKey(cx, cz),
      type: 'container',
      x: cx,
      y: getGroundHeight(seed, cx, cz),
      z: cz,
      rotY: rng.chance(0.2) ? Math.PI / 2 : 0,
      colorIndex: i % 4,
    });
  }

  // 5. Waterfront Lamps, Cafe Umbrellas, Planters & Bollards
  for (let x = -300; x <= 260; x += 28) {
    props.push({ id: `lamp_${x}`, chunkKey: getChunkKey(x, 34), type: 'lamp', x, y: 1.65, z: 34, rotY: Math.PI / 2 });
    props.push({ id: `bol_${x}`, chunkKey: getChunkKey(x + 8, 108), type: 'bollard', x: x + 8, y: 1.65, z: 108, rotY: 0 });
    if (Math.abs(x) % 56 === 0) {
      props.push({ id: `cafe_${x}`, chunkKey: getChunkKey(x + 12, 65), type: 'cafe', x: x + 12, y: 1.65, z: 65, rotY: 0 });
      props.push({ id: `planter_${x}`, chunkKey: getChunkKey(x - 10, 92), type: 'planter', x: x - 10, y: 1.65, z: 92, rotY: 0 });
    }
  }

  // Explosive fuel barrels in Industrial Port & Island
  for (let i = 0; i < 14; i++) {
    const bx = i < 10 ? rng.range(380, 660) : rng.range(410, 480);
    const bz = i < 10 ? rng.range(-190, 80) : rng.range(480, 580);
    props.push({
      id: `barrel_${i}`,
      chunkKey: getChunkKey(bx, bz),
      type: 'barrel',
      x: bx,
      y: getGroundHeight(seed, bx, bz),
      z: bz,
      rotY: 0,
    });
  }

  // 6. Cypress & Olive Groves
  for (let i = 0; i < 180; i++) {
    const x = rng.range(-780, 760);
    const z = rng.range(-760, 680);
    if (isWaterAt(seed, x, z) || isNearRoad(x, z, 11)) continue;
    const dist = getDistrictAt(x, z);
    if (dist === 'industrial') continue;
    const y = getGroundHeight(seed, x, z);
    if (y < 1.2) continue;
    // Avoid overlapping buildings
    let hitBld = false;
    for (let j = 0; j < buildings.length; j++) {
      const b = buildings[j];
      if (Math.abs(b.x - x) < b.width * 0.75 && Math.abs(b.z - z) < b.depth * 0.75) {
        hitBld = true;
        break;
      }
    }
    if (hitBld) continue;

    trees.push({
      id: `tree_${i}`,
      chunkKey: getChunkKey(x, z),
      kind: rng.chance(0.55) ? 'cypress' : 'olive',
      x,
      y,
      z,
      scale: rng.range(0.85, 1.35),
      rotY: rng.range(0, Math.PI * 2),
    });
  }

  // 7. Parked Vehicles & Moored Speedboats / Fishing Boats
  const landVehicleTypes = ['hatchback', 'sedan', 'suv', 'sports', 'van', 'motorcycle', 'police'];
  for (let i = 0; i < 24; i++) {
    const node = rng.pick(roadGraph.nodes);
    const x = node.x + rng.range(-9, 9);
    const z = node.z + rng.range(-9, 9);
    if (isWaterAt(seed, x, z)) continue;
    parkedVehicles.push({
      id: `pveh_${i}`,
      type: i === 0 ? 'sports' : i === 1 ? 'police' : rng.pick(landVehicleTypes),
      x,
      y: getGroundHeight(seed, x, z) + 0.1,
      z,
      rotY: rng.range(0, Math.PI * 2),
    });
  }
  // Guaranteed starter car right near player spawn on Riva + speedboats in Marina & Island cove
  parkedVehicles.push({ id: 'starter_car', type: 'hatchback', x: -32, y: 1.75, z: 28, rotY: Math.PI * 0.5 });
  parkedVehicles.push({ id: 'marina_boat_1', type: 'speedboat', x: 132, y: 0.05, z: 148, rotY: Math.PI });
  parkedVehicles.push({ id: 'marina_boat_2', type: 'speedboat', x: -112, y: 0.05, z: 146, rotY: Math.PI * 0.9 });
  parkedVehicles.push({ id: 'island_boat_1', type: 'speedboat', x: 372, y: 0.05, z: 405, rotY: 0.2 });

  return {
    seed,
    roadGraph,
    buildings,
    landmarks,
    trees,
    props,
    parkedVehicles,
    pois: POIS,
  };
}
