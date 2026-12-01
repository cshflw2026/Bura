/**
 * In-Game Burner Phone Modal:
 * - Interactive 2km x 2km Map with tap-to-set GPS route across road graph & bridge
 * - Story Missions list (linear progression)
 * - Daily-Seeded Activities (Street Race, Delivery, Robbery) with cooldowns
 * - Integer-Cent Bank & Property management (manual claim only)
 * - Quick Settings link
 */
import { formatCurrencyCents, t } from '../sim/i18n.js';
import { STORY_MISSIONS } from '../sim/missions.js';
import { ACTIVITY_DEFS } from '../sim/activities.js';
import {
  PROPERTY_CATALOG,
  accruePropertyIncome,
  buyProperty,
  claimPropertyIncome,
  computeActivityPayout,
} from '../sim/economy.js';
import { renderFullMap } from './minimap.js';

export class BurnerPhone {
  constructor({ save, layout, missionRunner, activityRunner, getPlayerPos, getMonotonicDay, getGpsTarget, onSetGps, onStartMission, onStartActivity, onOpenSettings, onSaveDirty }) {
    this.save = save;
    this.layout = layout;
    this.missionRunner = missionRunner;
    this.activityRunner = activityRunner;
    this.getPlayerPos = getPlayerPos;
    this.getMonotonicDay = getMonotonicDay;
    this.getGpsTarget = getGpsTarget;
    this.callbacks = {
      onSetGps,
      onStartMission,
      onStartActivity,
      onOpenSettings,
      onSaveDirty,
    };

    this.isOpen = false;
    this.activeTab = 'map';
    this.mapHelper = null;

    this._cacheDOM();
    this._bindOnce();
  }

  _cacheDOM() {
    this.modal = document.getElementById('phone-modal');
    this.tabs = this.modal.querySelectorAll('[data-phone-tab]');
    this.panes = {
      map: document.getElementById('phone-pane-map'),
      missions: document.getElementById('phone-pane-missions'),
      activities: document.getElementById('phone-pane-activities'),
      bank: document.getElementById('phone-pane-bank'),
    };
    this.mapCanvas = document.getElementById('phone-map-canvas');
    this.missionList = document.getElementById('phone-missions-list');
    this.actList = document.getElementById('phone-activities-list');
    this.bankBalance = document.getElementById('phone-bank-balance');
    this.propList = document.getElementById('phone-properties-list');
  }

  _bindOnce() {
    document.getElementById('btn-phone-close')?.addEventListener('click', () => this.close());
    document.getElementById('btn-phone-gps-clear')?.addEventListener('click', () => {
      this.callbacks.onSetGps?.(null);
      this.render();
    });
    document.getElementById('btn-phone-settings')?.addEventListener('click', () => {
      this.close();
      this.callbacks.onOpenSettings?.();
    });

    this.tabs.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeTab = btn.getAttribute('data-phone-tab');
        this.render();
      });
    });

    this.mapCanvas?.addEventListener('click', (e) => {
      if (!this.mapHelper) return;
      const rect = this.mapCanvas.getBoundingClientRect();
      const sx = ((e.clientX - rect.left) / rect.width) * this.mapCanvas.width;
      const sy = ((e.clientY - rect.top) / rect.height) * this.mapCanvas.height;
      const worldPt = this.mapHelper.screenToWorld(sx, sy);
      this.callbacks.onSetGps?.(worldPt);
      this.render();
    });
  }

  open(tab = null) {
    if (tab) this.activeTab = tab;
    this.isOpen = true;
    accruePropertyIncome(this.save, this.getMonotonicDay());
    this.modal.classList.remove('hidden');
    this.render();
  }

  close() {
    this.isOpen = false;
    this.modal.classList.add('hidden');
  }

  toggle() {
    if (this.isOpen) this.close();
    else this.open();
  }

  render() {
    if (!this.isOpen) return;
    const lang = this.save.settings.lang || 'hr';

    this.tabs.forEach((btn) => {
      const active = btn.getAttribute('data-phone-tab') === this.activeTab;
      btn.classList.toggle('btn-primary', active);
    });
    for (const [key, pane] of Object.entries(this.panes)) {
      pane.classList.toggle('hidden', key !== this.activeTab);
    }

    if (this.activeTab === 'map') {
      const p = this.getPlayerPos();
      const labels = {
        district_old_town: t(lang, 'district_old_town'),
        district_harbor: t(lang, 'district_harbor'),
        district_hillside: t(lang, 'district_hillside'),
        district_industrial: t(lang, 'district_industrial'),
        district_island: t(lang, 'district_island'),
      };
      this.mapHelper = renderFullMap(this.mapCanvas, this.layout, {
        playerX: p.x,
        playerZ: p.z,
        gpsRoute: this.getGpsTarget()?.route || [],
        missionTarget: this.missionRunner.getCurrentTargetPoint() || this.activityRunner.getCurrentTarget(),
        lang,
        labels,
      });
    } else if (this.activeTab === 'missions') {
      this.missionList.innerHTML = '';
      for (const m of STORY_MISSIONS) {
        const done = this.missionRunner.isCompleted(m.id);
        const unlocked = this.missionRunner.isUnlocked(m.id);
        const active = this.save.missions.activeMissionId === m.id;
        const row = document.createElement('div');
        row.className = 'setting-row';
        const info = document.createElement('div');
        info.textContent = `${t(lang, m.titleKey)} · ${formatCurrencyCents(m.rewardCents, lang)}`;
        const btn = document.createElement('button');
        if (done) {
          btn.textContent = t(lang, 'phone_mission_done');
          btn.disabled = true;
        } else if (active) {
          btn.textContent = t(lang, 'phone_gps_set');
          btn.className = 'btn-primary';
          btn.addEventListener('click', () => {
            const pt = this.missionRunner.getCurrentTargetPoint();
            if (pt) this.callbacks.onSetGps?.(pt);
            this.close();
          });
        } else if (unlocked) {
          btn.textContent = t(lang, 'phone_mission_start');
          btn.className = 'btn-primary';
          btn.disabled = Boolean(this.save.missions.activeMissionId);
          btn.addEventListener('click', () => {
            this.callbacks.onStartMission?.(m.id);
            this.close();
          });
        } else {
          btn.textContent = t(lang, 'phone_mission_locked');
          btn.disabled = true;
        }
        row.append(info, btn);
        this.missionList.appendChild(row);
      }
    } else if (this.activeTab === 'activities') {
      this.actList.innerHTML = '';
      for (const def of Object.values(ACTIVITY_DEFS)) {
        const cd = this.activityRunner.getCooldownRemaining(def.id);
        const countToday = this.save.activities.completionsToday[def.id] || 0;
        const nextPay = computeActivityPayout(def.basePayoutCents, countToday);
        const row = document.createElement('div');
        row.className = 'setting-row';
        const info = document.createElement('div');
        info.textContent = `${t(lang, def.i18nKey)} · ${formatCurrencyCents(nextPay, lang)}`;
        const btn = document.createElement('button');
        if (cd > 0) {
          btn.textContent = t(lang, 'act_cooldown', { sec: cd });
          btn.disabled = true;
        } else {
          btn.textContent = t(lang, 'phone_mission_start');
          btn.className = 'btn-primary';
          btn.disabled = Boolean(this.activityRunner.active);
          btn.addEventListener('click', () => {
            this.callbacks.onStartActivity?.(def.id);
            this.close();
          });
        }
        row.append(info, btn);
        this.actList.appendChild(row);
      }
    } else if (this.activeTab === 'bank') {
      this.bankBalance.textContent = formatCurrencyCents(this.save.player.cashCents, lang);
      this.propList.innerHTML = '';
      const day = this.getMonotonicDay();
      for (const [id, spec] of Object.entries(PROPERTY_CATALOG)) {
        const st = this.save.properties[id];
        const row = document.createElement('div');
        row.className = 'setting-row';
        const info = document.createElement('div');
        info.textContent = `${t(lang, spec.i18nKey)} (+${formatCurrencyCents(spec.dailyIncomeCents, lang)})`;
        const btn = document.createElement('button');
        if (st?.owned) {
          btn.textContent = t(lang, 'phone_claim', { amount: formatCurrencyCents(st.storedCents, lang) });
          btn.disabled = st.storedCents <= 0;
          if (st.storedCents > 0) btn.className = 'btn-primary';
          btn.addEventListener('click', () => {
            claimPropertyIncome(this.save, id);
            this.callbacks.onSaveDirty?.();
            this.render();
          });
        } else {
          btn.textContent = t(lang, 'phone_buy', { amount: formatCurrencyCents(spec.priceCents, lang) });
          btn.disabled = this.save.player.cashCents < spec.priceCents;
          if (!btn.disabled) btn.className = 'btn-primary';
          btn.addEventListener('click', () => {
            buyProperty(this.save, id, day);
            this.callbacks.onSaveDirty?.();
            this.render();
          });
        }
        row.append(info, btn);
        this.propList.appendChild(row);
      }
    }
  }
}
