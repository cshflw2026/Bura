import test from 'node:test';
import assert from 'node:assert/strict';
import { SeededRng, fbm2D } from '../src/sim/prng.js';
import { MonotonicClock, clampDeltaMs } from '../src/sim/clock.js';
import { I18N, DEFAULT_LANG, t, formatCurrencyCents } from '../src/sim/i18n.js';
import { QualityMonitor } from '../src/sim/quality.js';
import { SAVE_VERSION, createDefaultSave, migrateSave, exportSaveJson, importSaveJson } from '../src/sim/save.js';

test('PRNG determinism and fBm bounds', () => {
  const a = new SeededRng(42);
  const b = new SeededRng(42);
  for (let i = 0; i < 20; i++) {
    assert.equal(a.next(), b.next());
  }
  const n = fbm2D(123, 1.25, -3.5, 4);
  assert.ok(n >= 0 && n <= 1);
});

test('Clock clamps negative deltas to zero and prevents calendar rollback', () => {
  assert.equal(clampDeltaMs(-50), 0);
  assert.equal(clampDeltaMs(NaN), 0);
  assert.equal(clampDeltaMs(250, 100), 100);

  const clk = new MonotonicClock(1000, 20000);
  assert.equal(clk.step(900), 0); // clock went backward -> 0
  assert.ok(clk.step(1016) > 0);
  assert.equal(clk.resolveCalendarDay(20005 * 86400000), 20005);
  assert.equal(clk.resolveCalendarDay(19999 * 86400000), 20005); // cannot roll back
});

test('i18n key parity between Croatian (hr) and English (en)', () => {
  assert.equal(DEFAULT_LANG, 'hr');
  const hrKeys = Object.keys(I18N.hr).sort();
  const enKeys = Object.keys(I18N.en).sort();
  assert.deepEqual(hrKeys, enKeys);
  assert.equal(t('hr', 'app_title'), 'Bura Luka');
  assert.equal(formatCurrencyCents(12550, 'hr'), '125,50 €');
  assert.equal(formatCurrencyCents(12550, 'en'), '€125.50');
});

test('QualityMonitor hysteresis prevents oscillation', () => {
  const qm = new QualityMonitor('auto', 'medium');
  // Brief spike < 1000ms must not step down
  for (let i = 0; i < 15; i++) qm.recordFrame(30);
  assert.equal(qm.activeTier, 'medium');

  // Sustained > 24ms for > 1000ms steps down to low
  for (let i = 0; i < 60; i++) qm.recordFrame(32);
  assert.equal(qm.activeTier, 'low');

  // Immediate fast frames within 8s cooldown do not bounce back up
  for (let i = 0; i < 120; i++) qm.recordFrame(10);
  assert.equal(qm.activeTier, 'low');

  // Sustained < 15ms for > 8s cooldown + 6s under-budget steps back up
  for (let i = 0; i < 1500; i++) qm.recordFrame(10);
  assert.equal(qm.activeTier, 'medium');
});

test('Save migration v1->v3 and strict import validation', () => {
  const v1 = {
    version: 1,
    seed: 999,
    player: { x: 10, y: 2, z: 3, cash: 42.5 },
  };
  const migrated = migrateSave(v1);
  assert.equal(migrated.version, SAVE_VERSION);
  assert.equal(migrated.player.cashCents, 4250);
  assert.ok(Array.isArray(migrated.garage.ownedVehicles));

  const exported = exportSaveJson(createDefaultSave(777));
  const okRes = importSaveJson(exported);
  assert.equal(okRes.ok, true);
  assert.equal(okRes.save.seed, 777);

  // Reject malformed inputs
  assert.equal(importSaveJson('').ok, false);
  assert.equal(importSaveJson('{bad json').ok, false);
  assert.equal(importSaveJson('[]').ok, false);
  assert.equal(importSaveJson(JSON.stringify({ version: 999 })).ok, false);
  assert.equal(importSaveJson(JSON.stringify({ version: 3, player: { cashCents: -10 } })).ok, false);
  assert.equal(importSaveJson(JSON.stringify({ version: 3, player: { cashCents: 12.5 } })).ok, false);
});
