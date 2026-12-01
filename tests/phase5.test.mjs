import test from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultSave } from '../src/sim/save.js';
import { I18N } from '../src/sim/i18n.js';
import {
  accruePropertyIncome,
  addCashCents,
  applyBustedOrWastedFine,
  buyArmor,
  buyOrEquipOutfit,
  buyOrSelectVehicle,
  buyProperty,
  buyWeaponOrAmmo,
  claimPropertyIncome,
  computeActivityPayout,
  spendCashCents,
} from '../src/sim/economy.js';
import { MissionRunner, STORY_MISSIONS } from '../src/sim/missions.js';
import { ActivityRunner, generateDailyActivitySpec } from '../src/sim/activities.js';

test('i18n HR and EN retain 100% key parity after Phase 5 additions', () => {
  const hrKeys = Object.keys(I18N.hr).sort();
  const enKeys = Object.keys(I18N.en).sort();
  assert.deepEqual(hrKeys, enKeys);
});

test('Economy enforces integer cents, blocks overdrafts, and handles anti-clock-rollback properties', () => {
  const save = createDefaultSave();
  assert.equal(save.player.cashCents, 25000);
  assert.equal(spendCashCents(save, 999999).ok, false);
  assert.equal(save.player.cashCents, 25000);

  addCashCents(save, 1000000);
  assert.equal(buyWeaponOrAmmo(save, 'smg').action, 'BOUGHT_WEAPON');
  assert.equal(buyWeaponOrAmmo(save, 'smg').action, 'BOUGHT_AMMO');
  assert.equal(buyArmor(save).ok, true);
  assert.equal(save.player.armor, 100);
  assert.equal(buyOrEquipOutfit(save, 'riviera').ok, true);
  assert.equal(buyOrSelectVehicle(save, 'sedan').ok, true);

  addCashCents(save, 500000);
  assert.equal(buyProperty(save, 'kiosk', 10).ok, true);
  // Attempting backwards clock yields 0 income
  assert.equal(accruePropertyIncome(save, 5), 0);
  assert.equal(accruePropertyIncome(save, 12), 70000);
  const claim = claimPropertyIncome(save, 'kiosk');
  assert.equal(claim.ok, true);
  assert.equal(claim.claimedCents, 70000);

  // Diminishing returns & fines never go negative
  const p0 = computeActivityPayout(100000, 0);
  const p1 = computeActivityPayout(100000, 1);
  const p5 = computeActivityPayout(100000, 10);
  assert.ok(p0 > p1 && p1 > p5 && p5 >= 25000);

  save.player.cashCents = 2000;
  const fee = applyBustedOrWastedFine(save, 'busted');
  assert.equal(fee, 2000);
  assert.equal(save.player.cashCents, 0);
});

test('MissionRunner enforces non-skippable linear progression and completes all 6 missions', () => {
  const save = createDefaultSave();
  const runner = new MissionRunner(save);

  // m2_debt locked until m1_cargo completed
  assert.equal(runner.startMission('m2_debt').ok, false);
  assert.equal(runner.startMission('m1_cargo').ok, true);

  // Cannot skip directly to step 2
  assert.equal(runner.trySetStepIndex(2).ok, false);

  // Complete all 6 missions sequentially
  for (const m of STORY_MISSIONS) {
    if (save.missions.activeMissionId !== m.id) {
      assert.equal(runner.startMission(m.id).ok, true);
    }
    for (let sIdx = 0; sIdx < m.steps.length; sIdx++) {
      const step = m.steps[sIdx];
      let out = null;
      if (step.type === 'reach' || step.type === 'reach_and_evade') {
        out = runner.step(0.1, {
          playerX: step.target.x,
          playerZ: step.target.z,
          inVehicle: Boolean(step.requireVehicle),
          inBoat: Boolean(step.requireBoat),
          wantedLevel: 0,
        });
      } else if (step.type === 'board_boat') {
        out = runner.step(0.1, { playerX: 132, playerZ: 148, inBoat: true });
      } else if (step.type === 'clear_enemies' || step.type === 'clear_and_barrels') {
        out = runner.step(0.1, {
          playerX: step.target.x,
          playerZ: step.target.z,
          aliveMissionEnemies: 0,
          barrelsDestroyed: step.barrelsNeeded || 0,
        });
      } else if (step.type === 'checkpoints') {
        for (const cp of step.checkpoints) {
          out = runner.step(0.1, { playerX: cp.x, playerZ: cp.z, inVehicle: true });
        }
      }
      assert.ok(out !== null);
    }
    assert.equal(runner.isCompleted(m.id), true);
  }
  assert.equal(save.missions.completed.length, 6);
});

test('Daily activities are deterministic from (seed, day), enforce cooldowns & diminishing returns', () => {
  const a1 = generateDailyActivitySpec(20260714, 15, 'race');
  const a2 = generateDailyActivitySpec(20260714, 15, 'race');
  const aOtherDay = generateDailyActivitySpec(20260714, 16, 'race');
  assert.deepEqual(a1, a2);
  assert.notEqual(a1.day, aOtherDay.day);

  const save = createDefaultSave();
  const act = new ActivityRunner(save);
  const startRes = act.start('delivery', 10);
  assert.equal(startRes.ok, true);

  for (const cp of startRes.active.spec.checkpoints) {
    act.step(0.2, { playerX: cp.x, playerZ: cp.z });
  }
  assert.equal(act.active, null);
  assert.ok(act.getCooldownRemaining('delivery') > 0);
  assert.equal(act.start('delivery', 10).ok, false); // blocked by cooldown

  act.tickCooldowns(100);
  assert.equal(act.start('delivery', 10).ok, true);
});
