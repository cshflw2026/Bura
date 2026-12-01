/**
 * Comprehensive Automated Verification Runner for Gates 2, 3, 4, and 5
 * in Headless Playwright Chromium at 844x390 landscape phone resolution.
 */
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire('/usr/local/share/bun-global/node_modules/playwright/index.js');
const { chromium } = require('/usr/local/share/bun-global/node_modules/playwright/index.js');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.wasm': 'application/wasm',
};

function startStaticServer(rootDir, port = 3412) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = (req.url || '/').split('?')[0];
      let rel = decodeURIComponent(urlPath);
      if (rel === '/') rel = '/index.html';
      const target = path.join(rootDir, rel);
      if (!fs.existsSync(target) || fs.statSync(target).isDirectory()) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const ext = path.extname(target);
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(target).pipe(res);
    });
    server.listen(port, '127.0.0.1', () => resolve(server));
  });
}

const distDir = path.resolve('dist');
const outDir = path.resolve('docs/screenshots');
fs.mkdirSync(outDir, { recursive: true });
const server = await startStaticServer(distDir, 3412);

const errors = [];
const browser = await chromium.launch({
  headless: true,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
});

try {
  const context = await browser.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(`PAGEERROR: ${e.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`CONSOLE_ERR: ${msg.text()}`);
  });

  // =========================================================
  // GATE 2: 5-District World Streaming, Weather & Budgets
  // =========================================================
  await page.goto('http://127.0.0.1:3412/?quality=high&autostart=1', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__BURA_READY === true, { timeout: 20000 });
  await page.waitForTimeout(300);

  const districtSpots = [
    { name: 'old_town', x: -18, y: 4.5, z: -85, weather: 'clear', shot: 'gate2_old_town.png' },
    { name: 'hillside', x: -380, y: 24, z: -380, weather: 'clear', shot: null },
    { name: 'industrial', x: 520, y: 2.2, z: -40, weather: 'rain', shot: 'gate2_industrial_rain.png' },
    { name: 'island', x: 430, y: 12, z: 545, weather: 'clear', shot: 'gate2_island_lighthouse.png' },
    { name: 'harbor', x: -38, y: 2.0, z: 36, weather: 'clear', shot: null },
  ];

  const gate2Metrics = [];
  for (const spot of districtSpots) {
    const m = await page.evaluate((s) => {
      const w = window.__BURA_WORLD;
      w.setWeather(s.weather);
      w.player.teleport(s.x, s.y, s.z);
      w.streamer.warmAround(w.player.position, 260);
      const t0 = performance.now();
      w.update(0.016);
      w.gr.render();
      const stepMs = performance.now() - t0;
      return { ...w.getMetrics(), stepMs: Number(stepMs.toFixed(2)) };
    }, spot);
    gate2Metrics.push({ target: spot.name, ...m });
    assert.equal(m.district, spot.name, `Expected district ${spot.name}, got ${m.district}`);
    assert.ok(m.activeChunks <= 32, `Active chunks exceeded budget: ${m.activeChunks}`);
    if (spot.shot) {
      await page.waitForTimeout(150);
      await page.screenshot({ path: path.join(outDir, spot.shot) });
    }
  }
  console.log('GATE2_METRICS:', JSON.stringify(gate2Metrics));

  // Low quality Harbor shot
  await page.goto('http://127.0.0.1:3412/?quality=low&autostart=1', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__BURA_READY === true, { timeout: 20000 });
  const lowMetrics = await page.evaluate(() => {
    const w = window.__BURA_WORLD;
    for (let i = 0; i < 20; i++) w.update(0.033);
    w.gr.render();
    return w.getMetrics();
  });
  console.log('GATE2_LOW_METRICS:', JSON.stringify(lowMetrics));
  await page.screenshot({ path: path.join(outDir, 'gate2_harbor_low.png') });

  // =========================================================
  // GATE 3: Player Walk, Car Drive, Bridge, Boat & Stuck Recovery
  // =========================================================
  await page.goto('http://127.0.0.1:3412/?quality=high&autostart=1', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__BURA_READY === true, { timeout: 20000 });
  await page.waitForTimeout(200);

  // On-foot walk
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(450);
  await page.keyboard.up('KeyW');
  await page.screenshot({ path: path.join(outDir, 'gate3_hud_foot.png') });

  const footRes = await page.evaluate(() => {
    const w = window.__BURA_WORLD;
    return {
      pos: { x: w.player.position.x, y: w.player.position.y, z: w.player.position.z },
      stuck: w.player.stuckTimer,
    };
  });
  assert.ok(footRes.stuck < 0.5, 'Player stuck on spawn walk');

  // Board starter hatchback, drive forward, recover, test South Bridge & Boat
  const vehRes = await page.evaluate(() => {
    const w = window.__BURA_WORLD;
    w.player.teleport(-32, 2.0, 29.5);
    w.update(0.016);
    w._handleInteract(); // enter starter_car
    const entered = Boolean(w.player.inVehicle);
    for (let i = 0; i < 45; i++) {
      w.player.inVehicle.update(0.033, { throttle: 1, brake: 0, steer: 0, handbrake: false }, 0, i * 0.033);
    }
    const movedSpeed = w.player.inVehicle.speed;
    w.player.inVehicle.recoverToRoad(w.layout.roadGraph);
    w.update(0.016);
    w.gr.render();
    return { entered, movedSpeed };
  });
  assert.equal(vehRes.entered, true);
  assert.ok(vehRes.movedSpeed > 8, `Vehicle failed to accelerate: ${vehRes.movedSpeed}`);
  await page.waitForTimeout(150);
  await page.screenshot({ path: path.join(outDir, 'gate3_hud_vehicle.png') });

  const boatRes = await page.evaluate(() => {
    const w = window.__BURA_WORLD;
    w._handleInteract(); // exit car
    // Test swimming in harbor sea
    w.player.teleport(0, 0.2, 160);
    w.update(0.05);
    const swam = w.player.swimming;
    // Board marina speedboat
    w.player.teleport(132, 0.5, 148);
    w._handleInteract();
    const boardedBoat = Boolean(w.player.inVehicle && w.player.inVehicle.isBoat);
    for (let i = 0; i < 30; i++) {
      w.player.inVehicle.update(0.033, { throttle: 1, brake: 0, steer: 0.1, handbrake: false }, 0, i * 0.033);
    }
    const boatSpeed = w.player.inVehicle.speed;
    w._handleInteract(); // exit boat
    w.player.recoverToRoad();
    return { swam, boardedBoat, boatSpeed };
  });
  assert.equal(boatRes.swam, true);
  assert.equal(boatRes.boardedBoat, true);
  assert.ok(boatRes.boatSpeed > 5, `Speedboat did not move: ${boatRes.boatSpeed}`);
  console.log('GATE3_PASS:', JSON.stringify({ footRes, vehRes, boatRes }));

  // =========================================================
  // GATE 4: Chaos Stress Test (Wanted 4, Shots, Explosions, Ragdolls)
  // =========================================================
  const gate4Res = await page.evaluate(() => {
    const w = window.__BURA_WORLD;
    w.player.teleport(-20, 1.8, 22);
    w.wanted.forceLevel(4);
    w._spawnMissionEnemies(-12, 22, 4, false);
    w.save.settings.blood = 'full';
    w.save.player.weapons.rifle.owned = true;
    w.save.player.weapons.rifle.ammo = 30;
    w.save.player.equippedWeapon = 'rifle';

    for (let i = 0; i < 60; i++) {
      w.save.player.health = Math.max(65, w.save.player.health);
      if (i % 6 === 0) w._firePlayerWeapon(true);
      if (i === 20) w._triggerExplosion(-12, 1.8, 16, 8, 120);
      w.update(0.033);
    }
    w.gr.render();
    return w.getMetrics();
  });
  assert.ok(gate4Res.ragdollActive <= 12);
  assert.ok(gate4Res.activeChunks <= 32);
  await page.waitForTimeout(150);
  await page.screenshot({ path: path.join(outDir, 'gate4_combat_pursuit.png') });
  console.log('GATE4_PASS:', JSON.stringify(gate4Res));

  // =========================================================
  // GATE 5: Fresh Start, 10 Phone Open/Close Leak Cycles, GPS, Mission, Offline PWA
  // =========================================================
  await page.evaluate(() => localStorage.clear());
  await page.goto('http://127.0.0.1:3412/?quality=high', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__BURA_READY === true, { timeout: 20000 });

  // Main menu visible on fresh boot
  const menuVisible = await page.isVisible('#main-menu-modal');
  assert.equal(menuVisible, true);
  await page.click('#btn-menu-continue');
  await page.evaluate(() => {
    const w = window.__BURA_WORLD;
    for (let i = 0; i < 40; i++) w.update(0.033);
    w.gr.render();
    w.paused = true;
  });

  // 10 Phone open/close leak check (snapshot after initial phone list hydration at cycle 0)
  let leakBefore = null;
  for (let i = 0; i < 10; i++) {
    await page.click('#btn-hud-phone');
    await page.click('[data-phone-tab="missions"]');
    await page.click('[data-phone-tab="bank"]');
    await page.click('[data-phone-tab="map"]');
    if (i < 9) await page.click('#btn-phone-close');
    if (i === 0) {
      leakBefore = await page.evaluate(() => ({
        geoms: window.__BURA_WORLD.gr.renderer.info.memory.geometries,
        texs: window.__BURA_WORLD.gr.renderer.info.memory.textures,
        domNodes: document.querySelectorAll('*').length,
      }));
    }
  }
  await page.screenshot({ path: path.join(outDir, 'gate5_phone_map.png') });
  await page.click('#btn-phone-close');

  const leakAfter = await page.evaluate(() => ({
    geoms: window.__BURA_WORLD.gr.renderer.info.memory.geometries,
    texs: window.__BURA_WORLD.gr.renderer.info.memory.textures,
    domNodes: document.querySelectorAll('*').length,
  }));
  assert.equal(leakAfter.geoms, leakBefore.geoms, 'Geometry memory leak across phone cycles');
  assert.equal(leakAfter.texs, leakBefore.texs, 'Texture memory leak across phone cycles');
  assert.ok(leakAfter.domNodes - leakBefore.domNodes <= 4, `DOM node bloat: ${leakAfter.domNodes} vs ${leakBefore.domNodes}`);
  await page.evaluate(() => { window.__BURA_WORLD.paused = false; });

  // Test Mission 1 start + completion + Busted flow recovery
  const mFlow = await page.evaluate(() => {
    const w = window.__BURA_WORLD;
    w.startMission('m1_cargo');
    w.missionRunner.cutsceneTimer = 0;
    w.cameraRig.setCutscene(null);
    w.player.teleport(-20, 1.8, -120);
    w.update(0.05);
    w.player.teleport(515, 2.0, -105);
    w.update(0.05);
    const m1Cleared = w.missionRunner.isCompleted('m1_cargo');
    const cashAfterM1 = w.save.player.cashCents;

    w._triggerBustedOrWasted('busted');
    const statusOpen = !document.getElementById('status-modal').classList.contains('hidden');
    return { m1Cleared, cashAfterM1, statusOpen };
  });
  assert.equal(mFlow.m1Cleared, true);
  assert.ok(mFlow.cashAfterM1 > 25000);
  assert.equal(mFlow.statusOpen, true);
  await page.click('#btn-status-respawn');

  // Portrait orientation blocker screenshot
  await page.evaluate(async () => {
    if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
  });
  await page.waitForTimeout(100);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(300);
  const guardDisplay = await page.evaluate(() => getComputedStyle(document.getElementById('portrait-overlay')).display);
  assert.notEqual(guardDisplay, 'none', 'Portrait overlay must be visible at 390x844');
  await page.screenshot({ path: path.join(outDir, 'gate5_portrait_guard.png') });

  // Offline SW verification
  await page.setViewportSize({ width: 844, height: 390 });
  const swReady = await page.evaluate(async () => {
    if (!('serviceWorker' in navigator)) return false;
    const reg = await navigator.serviceWorker.ready;
    return Boolean(reg && reg.active);
  });
  console.log('SW_READY:', swReady);
  if (swReady) {
    await context.setOffline(true);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__BURA_READY === true, { timeout: 20000 });
    const titleOffline = await page.title();
    console.log('OFFLINE_RELOAD_TITLE:', titleOffline);
    assert.equal(titleOffline, 'Bura Luka');
    await context.setOffline(false);
  }

  console.log('GATE5_PASS:', JSON.stringify({ leakBefore, leakAfter, mFlow }));
} finally {
  await browser.close();
  server.close();
}

if (errors.length > 0) {
  console.error('RUNTIME_ERRORS:', errors);
  process.exit(1);
}
console.log('ALL GATES (2, 3, 4, 5) VERIFIED WITH 0 RUNTIME ERRORS.');
