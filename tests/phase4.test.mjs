import test from 'node:test';
import assert from 'node:assert/strict';
import { buildRoadGraph } from '../src/sim/roadGraph.js';
import { getGroundHeight } from '../src/sim/districts.js';
import { TrafficPlanner } from '../src/sim/traffic.js';
import { PedestrianPlanner } from '../src/sim/pedestrians.js';
import { WantedSystem } from '../src/sim/wanted.js';
import { AI_STATES, createPoliceAgent, decideCruiserAI, decideFootAI } from '../src/sim/ai.js';
import { WEAPONS, applyCoverMitigation, computeAimAssistTarget, tryReloadWeapon } from '../src/sim/combat.js';
import { RagdollPool, VerletRagdoll } from '../src/sim/ragdoll.js';

test('Traffic & Pedestrian planners remain bounded and NaN-free across 300 steps', () => {
  const graph = buildRoadGraph();
  const traffic = new TrafficPlanner(20260714, graph);
  const peds = new PedestrianPlanner(20260714, graph);

  for (let i = 0; i < 300; i++) {
    const agents = traffic.step(0.05, -20, 22, 32);
    assert.ok(agents.length <= 32);
    for (const a of agents) {
      assert.ok(Number.isFinite(a.x) && Number.isFinite(a.y) && Number.isFinite(a.z));
      assert.ok(Number.isFinite(a.speed));
    }

    const pedList = peds.step(0.05, -20, 22, 28);
    assert.ok(pedList.length <= 28);
    if (i === 100) {
      peds.triggerPanic(-20, 22, 160);
      assert.ok(peds.peds.some((p) => p.state === 'panic'));
    }
  }
  assert.ok(peds.peds.every((p) => p.state !== 'panic'));
});

test('WantedSystem escalates 1..5, requires LOS break to evade, and triggers busted when pinned', () => {
  const wanted = new WantedSystem();
  wanted.reportCrime('weapon_fire', { x: 0, z: 0 }, false);
  assert.equal(wanted.level, 0); // unwitnessed minor crime ignored

  wanted.reportCrime('weapon_fire', { x: 0, z: 0 }, true);
  assert.equal(wanted.level, 1);

  for (let i = 0; i < 5; i++) wanted.reportCrime('officer_hit', { x: 0, z: 0 }, true);
  assert.equal(wanted.level, 5);
  assert.equal(wanted.getDispatchBudget().cruisers, 5);

  // Busted check when stationary near officer
  let res = { busted: false, cleared: false };
  for (let i = 0; i < 25; i++) {
    res = wanted.step(0.1, { playerX: 0, playerZ: 0, playerSpeed: 0, anyOfficerHasLOS: true, nearestOfficerDist: 2.5 });
    if (res.busted) break;
  }
  assert.equal(res.busted, true);

  // Evasion check at level 1 without LOS
  wanted.forceLevel(1);
  let evaded = false;
  for (let i = 0; i < 200; i++) {
    const step = wanted.step(0.1, { playerX: 100, playerZ: 100, playerSpeed: 12, anyOfficerHasLOS: false, nearestOfficerDist: 80 });
    if (step.cleared) {
      evaded = true;
      break;
    }
  }
  assert.equal(evaded, true);
  assert.equal(wanted.level, 0);
});

test('Police Foot & Cruiser AI produce legal actions across 500 steps with reload cycle', () => {
  const officer = createPoliceAgent({ id: 'off_1', x: 10, y: 1.8, z: 10, hp: 85, weapon: 'pistol' });
  const legalActions = new Set(Object.values(AI_STATES));
  let sawReload = false;

  for (let i = 0; i < 500; i++) {
    const dec = decideFootAI(officer, 0.05, {
      targetX: 10 + Math.sin(i * 0.05) * 14,
      targetZ: 10 + Math.cos(i * 0.05) * 14,
      hasLOS: i % 40 < 32,
      wantedLevel: 2,
    });
    assert.ok(legalActions.has(dec.action));
    assert.ok(Number.isFinite(dec.moveDirX) && Number.isFinite(dec.moveDirZ));
    assert.ok(dec.speed >= 0 && dec.speed <= 6);
    if (dec.action === AI_STATES.RELOAD) sawReload = true;
    if (i === 250) officer.hp = 25; // test cover branch
  }
  assert.equal(sawReload, true);

  const cruiserDec = decideCruiserAI({ x: 0, z: 0, yaw: 0 }, { targetX: 8, targetZ: 8, targetSpeed: 12 });
  assert.ok(cruiserDec.steer >= -1 && cruiserDec.steer <= 1);
  assert.equal(cruiserDec.action, AI_STATES.PIT_MANEUVER);
});

test('Combat ballistics, cover mitigation, aim-assist, and reload behave deterministically', () => {
  assert.equal(Object.keys(WEAPONS).length, 7); // 6 weapons + fists
  assert.equal(applyCoverMitigation(100, true), 45);

  const lock = computeAimAssistTarget(
    { x: 0, y: 1.5, z: 0 },
    { x: 0, y: 0, z: 1 },
    [{ x: 1.2, y: 0.35, z: 12, dead: false }],
    65,
    0.9
  );
  assert.ok(lock !== null);
  assert.ok(lock.dirZ > 0.9);

  const slot = { owned: true, ammo: 2, reserve: 24 };
  assert.equal(tryReloadWeapon(slot, WEAPONS.pistol), true);
  assert.equal(slot.ammo, 12);
  assert.equal(slot.reserve, 14);
});

test('Verlet 14-joint ragdoll settles to sleep with bounded constraint error and pool cap', () => {
  const rag = new VerletRagdoll();
  const groundFn = (x, z) => getGroundHeight(20260714, x, z);
  rag.spawn(-20, 1.8, 22, 0.5, { x: 5, y: 3, z: -4 }, 2);

  for (let i = 0; i < 360; i++) {
    rag.step(1 / 60, groundFn);
    for (const p of rag.pos) {
      assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z));
    }
  }
  assert.ok(rag.getConstraintError() < 0.08, `Constraint drift too high: ${rag.getConstraintError()}`);
  assert.equal(rag.sleeping, true);

  const pool = new RagdollPool(12);
  for (let i = 0; i < 20; i++) {
    pool.spawn(0, 2, i, 0, { x: 1, y: 1, z: 1 });
  }
  assert.equal(pool.activeCount(), 12);
});
