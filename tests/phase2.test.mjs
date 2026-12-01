import test from 'node:test';
import assert from 'node:assert/strict';
import { getGroundHeight, getDistrictAt, getBridgeDeckHeight, isWaterAt } from '../src/sim/districts.js';
import { buildRoadGraph, findRoute, snapToNearestRoad, verifyDistrictConnectivity } from '../src/sim/roadGraph.js';
import { generateWorldLayout } from '../src/sim/worldGen.js';
import { ChunkPlanner } from '../src/sim/chunks.js';

test('World generation is deterministic from save seed', () => {
  const a = generateWorldLayout(20260714);
  const b = generateWorldLayout(20260714);
  assert.equal(a.buildings.length, b.buildings.length);
  assert.equal(a.trees.length, b.trees.length);
  assert.deepEqual(a.buildings[0], b.buildings[0]);
  assert.deepEqual(a.parkedVehicles[0], b.parkedVehicles[0]);
});

test('Road graph connects all 5 districts including Lighthouse Island across South Bridge', () => {
  const graph = buildRoadGraph();
  assert.equal(verifyDistrictConnectivity(graph), true);

  const route = findRoute(graph, -20, 22, 455, 585);
  assert.ok(route.length >= 4);
  assert.equal(getDistrictAt(455, 585), 'island');
  assert.ok(getBridgeDeckHeight(340, 240) > 4.0);
  assert.equal(isWaterAt(20260714, 340, 240), false); // bridge deck is dry
  assert.equal(isWaterAt(20260714, 120, 320), true); // open sea is water

  const snapped = snapToNearestRoad(graph, -18, 25);
  assert.ok(snapped.dist < 5);
});

test('Terrain elevations distinguish harbor, hillside, and sea', () => {
  const seed = 20260714;
  assert.ok(getGroundHeight(seed, -20, 45) > 1.0); // Riva quay
  assert.ok(getGroundHeight(seed, -500, -520) > 15.0); // Hillside
  assert.ok(getGroundHeight(seed, 0, 350) < -1.0); // Open Adriatic Sea
});

test('ChunkPlanner enforces bounded active chunks during full-map sweep', () => {
  const planner = new ChunkPlanner();
  let maxActive = 0;
  for (let x = -800; x <= 800; x += 128) {
    for (let z = -800; z <= 800; z += 128) {
      const res = planner.update(x, z, 260);
      if (res.activeCount > maxActive) maxActive = res.activeCount;
    }
  }
  assert.ok(maxActive <= 32, `Expected <=32 active chunks, got ${maxActive}`);
});

test('PhysicsWorld chunk load and unload releases all chunk colliders', async () => {
  const { ensureRapier, PhysicsWorld } = await import('../src/engine/physicsWorld.js');
  const RAPIER = await ensureRapier();
  const pw = new PhysicsWorld(RAPIER, 20260714);
  const baseColliders = pw.getColliderCount();
  const layout = generateWorldLayout(20260714);
  const bSample = layout.buildings.filter((b) => b.chunkKey === '0,0');
  pw.loadChunk('0,0', bSample, []);
  assert.ok(pw.getColliderCount() > baseColliders);
  pw.unloadChunk('0,0');
  assert.equal(pw.getColliderCount(), baseColliders);
  pw.dispose();
});

