/**
 * Bura Luka — Master Application Entry Point.
 * Initializes save store, monotonic clock, PWA shell, landscape guard,
 * Rapier3D physics, GameWorld, Main Menu, Pause, Settings, and Autosave.
 */
import { MonotonicClock } from './sim/clock.js';
import { DEFAULT_LANG, t } from './sim/i18n.js';
import { QualityMonitor } from './sim/quality.js';
import { createDefaultSave, exportSaveJson, importSaveJson, migrateSave } from './sim/save.js';
import { ensureRapier } from './engine/physicsWorld.js';
import { GameRenderer } from './engine/renderer.js';
import { GameWorld } from './engine/game.js';
import { initPWA } from './engine/pwa.js';

const STORAGE_KEY = 'bura_luka_save_v3';

function loadSaveSafe() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { save: createDefaultSave(), hasExistingSave: false };
    const parsed = JSON.parse(raw);
    return { save: migrateSave(parsed), hasExistingSave: true };
  } catch {
    return { save: createDefaultSave(), hasExistingSave: false };
  }
}

function persistSaveSafe(saveObj) {
  try {
    saveObj.savedAtMs = Date.now();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(saveObj));
    return true;
  } catch {
    return false;
  }
}

let { save, hasExistingSave } = loadSaveSafe();
const clock = new MonotonicClock(performance.now(), save.highestDay);
const qualityMonitor = new QualityMonitor(save.settings.quality, 'medium');

const urlParams = new URLSearchParams(window.location.search);
const paramQuality = urlParams.get('quality');
if (paramQuality && ['low', 'medium', 'high'].includes(paramQuality)) {
  qualityMonitor.setMode(paramQuality);
}

const mountEl = document.getElementById('viewport-mount');
const webglFallbackEl = document.getElementById('webgl-fallback');
const contextBannerEl = document.getElementById('context-banner');
const mainMenuEl = document.getElementById('main-menu-modal');
const pauseModalEl = document.getElementById('pause-modal');
const settingsModalEl = document.getElementById('settings-modal');
const iosModalEl = document.getElementById('ios-install-modal');
const swToastEl = document.getElementById('sw-toast');
const storageToastEl = document.getElementById('storage-toast');

let gameRenderer = null;
let gameWorld = null;
let frameId = 0;
let autosaveTimer = 0;

function scheduleAutosave() {
  clearTimeout(autosaveTimer);
  autosaveTimer = setTimeout(() => {
    if (!persistSaveSafe(save)) storageToastEl.classList.remove('hidden');
  }, 1200);
}

function applyAccessibilityClasses() {
  document.documentElement.classList.toggle('text-large', save.settings.textScale === 'large');
  document.documentElement.classList.toggle('colorblind-hud', Boolean(save.settings.colorblindHud));
  document.documentElement.lang = save.settings.lang || DEFAULT_LANG;
}

function refreshI18nText() {
  const lang = save.settings.lang || DEFAULT_LANG;
  for (const el of document.querySelectorAll('[data-i18n]')) {
    const key = el.getAttribute('data-i18n');
    el.textContent = t(lang, key);
  }
  const btnCont = document.getElementById('btn-menu-continue');
  if (btnCont) {
    btnCont.textContent = t(lang, hasExistingSave ? 'menu_continue' : 'menu_play');
  }
  gameWorld?.input?.applySettings();
}

function syncSettingsInputs() {
  const map = {
    'set-lang': save.settings.lang,
    'set-quality': save.settings.quality,
    'set-blood': save.settings.blood,
    'set-text-scale': save.settings.textScale,
    'set-sound': String(save.settings.sound),
    'set-haptics': String(save.settings.haptics),
    'set-aim-assist': String(save.settings.aimAssist),
    'set-left-handed': String(save.settings.leftHanded),
    'set-tilt-steer': String(Boolean(save.settings.tiltSteer)),
    'set-colorblind': String(save.settings.colorblindHud),
  };
  for (const [id, val] of Object.entries(map)) {
    const el = document.getElementById(id);
    if (el) el.value = val;
  }
}

function tryLockLandscape() {
  if (document.documentElement.requestFullscreen && !document.fullscreenElement) {
    document.documentElement.requestFullscreen().catch(() => {});
  }
  if (screen.orientation && typeof screen.orientation.lock === 'function') {
    screen.orientation.lock('landscape').catch(() => {});
  }
}

function startPlaying(resetNew = false) {
  tryLockLandscape();
  if (resetNew) {
    const prevSettings = { ...save.settings };
    save = createDefaultSave();
    save.settings = prevSettings;
    persistSaveSafe(save);
    hasExistingSave = true;
    if (gameWorld) {
      gameWorld.dispose();
      gameWorld = null;
      mountGameWorld();
    }
  }
  mainMenuEl.classList.add('hidden');
  pauseModalEl.classList.add('hidden');
  if (gameWorld) {
    gameWorld.paused = false;
    gameWorld.audio.setEnabled(save.settings.sound);
    const lang = save.settings.lang;
    if (save.missions.completed.length === 0 && !save.missions.activeMissionId) {
      gameWorld.hud.showSubtitle(`${t(lang, 'tut_move')} ${t(lang, 'tut_phone')}`, 5.5);
    }
  }
}

let RAPIER_INSTANCE = null;

function mountGameWorld() {
  gameWorld = new GameWorld({
    renderer: gameRenderer,
    RAPIER: RAPIER_INSTANCE,
    save,
    clock,
    qualityMonitor,
    onSaveDirty: scheduleAutosave,
    onOpenPause: () => {
      if (gameWorld) gameWorld.paused = true;
      pauseModalEl.classList.remove('hidden');
    },
    onOpenSettings: () => {
      if (gameWorld) gameWorld.paused = true;
      syncSettingsInputs();
      settingsModalEl.classList.remove('hidden');
    },
  });

  if (urlParams.get('tod') === 'night') {
    gameWorld.timeHours = 23.2;
  }
  if (urlParams.get('weather')) {
    gameWorld.setWeather(urlParams.get('weather'));
  }

  gameRenderer.applyQualityTier(qualityMonitor.getConfig());
  gameWorld.sky.setShadowMapSize(qualityMonitor.getConfig().shadowMapSize);
  gameWorld.update(0.016);
  gameRenderer.render();
  window.__BURA_WORLD = gameWorld;
  window.__BURA_READY = true;
}

async function bootApp() {
  gameRenderer = new GameRenderer(mountEl, {
    onContextLost: () => contextBannerEl.classList.remove('hidden'),
    onContextRestored: () => contextBannerEl.classList.add('hidden'),
    onUnavailable: () => webglFallbackEl.classList.remove('hidden'),
  });
  if (!gameRenderer.available) return;

  RAPIER_INSTANCE = await ensureRapier();
  mountGameWorld();
  refreshI18nText();

  if (urlParams.get('autostart') === '1') {
    mainMenuEl.classList.add('hidden');
    gameWorld.paused = false;
  } else {
    gameWorld.paused = true;
  }

  window.addEventListener('resize', () => {
    gameRenderer?.resize(mountEl.clientWidth || window.innerWidth, mountEl.clientHeight || window.innerHeight);
  });

  let lastDrawStart = performance.now();
  const tick = () => {
    const now = performance.now();
    const frameMs = now - lastDrawStart;
    lastDrawStart = now;

    const dt = clock.step(now, 0.05);
    save.highestDay = clock.resolveCalendarDay(Date.now());

    if (qualityMonitor.recordFrame(frameMs)) {
      gameRenderer.applyQualityTier(qualityMonitor.getConfig());
      gameWorld?.sky?.setShadowMapSize?.(qualityMonitor.getConfig().shadowMapSize);
    }

    if (gameWorld) {
      gameWorld.update(dt);
      gameWorld.sky.setShadowMapSize(qualityMonitor.getConfig().shadowMapSize);
    }
    gameRenderer.render();

    if (gameRenderer.isSoftwareGl) {
      frameId = gameRenderer.afterDraw(tick);
    } else {
      frameId = requestAnimationFrame(tick);
    }
  };

  tick();
}

// PWA Setup
const pwa = initPWA({
  getLang: () => save.settings.lang,
  onUpdateReady: (applyUpdate) => {
    swToastEl.classList.remove('hidden');
    document.getElementById('btn-sw-reload').onclick = applyUpdate;
  },
  onInstallChange: ({ canPrompt, isStandalone, isIOS }) => {
    const btn = document.getElementById('btn-install-pwa');
    if (!btn) return;
    if (isStandalone) btn.classList.add('hidden');
    else if (canPrompt || isIOS) btn.classList.remove('hidden');
  },
});

// Menu & Modal Events
document.getElementById('btn-menu-continue').addEventListener('click', () => startPlaying(false));
document.getElementById('btn-menu-new').addEventListener('click', () => startPlaying(true));
document.getElementById('btn-menu-settings').addEventListener('click', () => {
  syncSettingsInputs();
  settingsModalEl.classList.remove('hidden');
});

document.getElementById('btn-pause-resume').addEventListener('click', () => {
  pauseModalEl.classList.add('hidden');
  if (gameWorld) gameWorld.paused = false;
});
document.getElementById('btn-pause-daynight').addEventListener('click', () => {
  gameWorld?.toggleDayNight();
  gameWorld?.update(0.016);
});
document.getElementById('btn-pause-quality').addEventListener('click', () => {
  const order = ['low', 'medium', 'high', 'auto'];
  const next = order[(order.indexOf(save.settings.quality) + 1) % order.length];
  save.settings.quality = next;
  qualityMonitor.setMode(next);
  gameRenderer?.applyQualityTier(qualityMonitor.getConfig());
  syncSettingsInputs();
  refreshI18nText();
  scheduleAutosave();
});
document.getElementById('btn-pause-save').addEventListener('click', () => {
  persistSaveSafe(save);
  gameWorld?.hud?.showToast(t(save.settings.lang, 'save_saved'));
});
document.getElementById('btn-pause-settings').addEventListener('click', () => {
  pauseModalEl.classList.add('hidden');
  syncSettingsInputs();
  settingsModalEl.classList.remove('hidden');
});

document.getElementById('btn-settings-close').addEventListener('click', () => {
  settingsModalEl.classList.add('hidden');
  if (mainMenuEl.classList.contains('hidden') && pauseModalEl.classList.contains('hidden')) {
    if (gameWorld) gameWorld.paused = false;
  }
});

document.getElementById('btn-install-pwa').addEventListener('click', async () => {
  if (pwa.canInstallPrompt()) await pwa.promptInstall();
  else if (pwa.isIOS) iosModalEl.classList.remove('hidden');
});
document.getElementById('btn-ios-close').addEventListener('click', () => iosModalEl.classList.add('hidden'));
document.getElementById('btn-webgl-retry').addEventListener('click', () => window.location.reload());

function bindSetting(id, key, transform = (v) => v) {
  const el = document.getElementById(id);
  if (!el) return;
  el.addEventListener('change', () => {
    save.settings[key] = transform(el.value);
    if (key === 'quality') {
      qualityMonitor.setMode(save.settings.quality);
      gameRenderer?.applyQualityTier(qualityMonitor.getConfig());
    }
    if (key === 'sound') {
      gameWorld?.audio?.setEnabled(save.settings.sound);
    }
    applyAccessibilityClasses();
    refreshI18nText();
    if (!persistSaveSafe(save)) storageToastEl.classList.remove('hidden');
  });
}

bindSetting('set-lang', 'lang');
bindSetting('set-quality', 'quality');
bindSetting('set-blood', 'blood');
bindSetting('set-text-scale', 'textScale');
bindSetting('set-sound', 'sound', (v) => v === 'true');
bindSetting('set-haptics', 'haptics', (v) => v === 'true');
bindSetting('set-aim-assist', 'aimAssist', (v) => v === 'true');
bindSetting('set-left-handed', 'leftHanded', (v) => v === 'true');
bindSetting('set-tilt-steer', 'tiltSteer', (v) => v === 'true');
bindSetting('set-colorblind', 'colorblindHud', (v) => v === 'true');

document.getElementById('btn-export-save').addEventListener('click', () => {
  const json = exportSaveJson(save);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `bura-luka-save-v${save.version}.json`;
  a.click();
  URL.revokeObjectURL(url);
});

document.getElementById('input-import-save').addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const text = await file.text();
  const res = importSaveJson(text);
  const statusEl = document.getElementById('import-status');
  if (res.ok) {
    Object.assign(save, res.save);
    persistSaveSafe(save);
    applyAccessibilityClasses();
    syncSettingsInputs();
    refreshI18nText();
    statusEl.textContent = t(save.settings.lang, 'save_import_ok');
  } else {
    statusEl.textContent = t(save.settings.lang, 'save_import_err');
  }
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    persistSaveSafe(save);
  }
});

window.addEventListener('beforeunload', () => {
  cancelAnimationFrame(frameId);
  clearTimeout(frameId);
  gameWorld?.dispose();
  gameRenderer?.dispose();
});

applyAccessibilityClasses();
refreshI18nText();
bootApp();
