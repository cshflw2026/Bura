/**
 * Landscape Game HUD Controller:
 * - Health & Armor bars, Wanted 1-5 stars, Weapon icon & ammo, Integer-cent Cash
 * - Objective tracker, Subtitles, Kill feed, Damage direction arcs, Aim reticle
 * - Interactive Context Prompt, Cutscene Letterbox bars, Busted/Wasted & Shop/Garage modals
 */
import { formatCurrencyCents, t } from '../sim/i18n.js';
import { WEAPONS } from '../sim/combat.js';
import {
  ARMOR_REFILL_CENTS,
  OUTFIT_CATALOG,
  REPAIR_COST_CENTS,
  VEHICLE_CATALOG,
  buyArmor,
  buyOrEquipOutfit,
  buyOrSelectVehicle,
  buyWeaponOrAmmo,
  spendCashCents,
} from '../sim/economy.js';

export class GameHUD {
  constructor({ save, onOpenPhone, onOpenPause, onUnstuck, onCycleWeather, onRespawn, onRepairVehicle, onVehicleChanged, onOutfitChanged, onSaveDirty }) {
    this.save = save;
    this.callbacks = {
      onOpenPhone,
      onOpenPause,
      onUnstuck,
      onCycleWeather,
      onRespawn,
      onRepairVehicle,
      onVehicleChanged,
      onOutfitChanged,
      onSaveDirty,
    };

    this.killFeed = [];
    this.damageFlash = 0;
    this.damageAngle = 0;
    this.subtitleTimer = 0;
    this.subtitleText = '';
    this.tutorialTimer = 0;
    this.tutorialText = '';
    this.activeShopKind = null;
    this.activeVehicle = null;

    this._cacheDOM();
    this._bindEvents();
  }

  _cacheDOM() {
    this.elDistrict = document.getElementById('hud-district');
    this.elTod = document.getElementById('hud-tod-label');
    this.elQuality = document.getElementById('hud-quality-label');
    this.elCash = document.getElementById('hud-cash');
    this.elHealthFill = document.getElementById('hud-health-fill');
    this.elArmorFill = document.getElementById('hud-armor-fill');
    this.elHealthVal = document.getElementById('hud-health-val');
    this.elArmorVal = document.getElementById('hud-armor-val');
    this.elWanted = document.getElementById('hud-wanted');
    this.elObjective = document.getElementById('hud-objective');
    this.elWeaponName = document.getElementById('hud-weapon-name');
    this.elWeaponAmmo = document.getElementById('hud-weapon-ammo');
    this.elSpeed = document.getElementById('hud-speed');
    this.elSubtitles = document.getElementById('hud-subtitles');
    this.elKillFeed = document.getElementById('hud-kill-feed');
    this.elPrompt = document.getElementById('hud-context-prompt');
    this.elReticle = document.getElementById('hud-reticle');
    this.elDamageArc = document.getElementById('hud-damage-arc');
    this.elLetterbox = document.getElementById('cutscene-letterbox');
    this.elToast = document.getElementById('game-toast');

    this.statusModal = document.getElementById('status-modal');
    this.statusTitle = document.getElementById('status-title');
    this.statusDesc = document.getElementById('status-desc');
    this.btnRespawn = document.getElementById('btn-status-respawn');

    this.shopModal = document.getElementById('shop-modal');
    this.shopTitle = document.getElementById('shop-title');
    this.shopCash = document.getElementById('shop-cash');
    this.shopList = document.getElementById('shop-list');
  }

  _bindEvents() {
    document.getElementById('btn-hud-phone')?.addEventListener('click', () => this.callbacks.onOpenPhone?.());
    document.getElementById('btn-hud-pause')?.addEventListener('click', () => this.callbacks.onOpenPause?.());
    document.getElementById('btn-hud-unstuck')?.addEventListener('click', () => this.callbacks.onUnstuck?.());
    document.getElementById('btn-hud-weather')?.addEventListener('click', () => this.callbacks.onCycleWeather?.());
    document.getElementById('btn-shop-close')?.addEventListener('click', () => this.closeShop());
    this.btnRespawn?.addEventListener('click', () => {
      this.statusModal.classList.add('hidden');
      this.callbacks.onRespawn?.();
    });
  }

  showSubtitle(text, duration = 4.5) {
    this.subtitleText = text;
    this.subtitleTimer = duration;
    if (this.elSubtitles) {
      this.elSubtitles.textContent = text;
      this.elSubtitles.classList.remove('hidden');
    }
  }

  showToast(text, duration = 3.2) {
    if (!this.elToast) return;
    this.elToast.textContent = text;
    this.elToast.classList.remove('hidden');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => {
      this.elToast?.classList.add('hidden');
    }, duration * 1000);
  }

  pushKillFeed(text) {
    this.killFeed.unshift({ text, life: 4.0 });
    if (this.killFeed.length > 3) this.killFeed.length = 3;
    this._renderKillFeed();
  }

  _renderKillFeed() {
    if (!this.elKillFeed) return;
    this.elKillFeed.innerHTML = '';
    for (const item of this.killFeed) {
      const div = document.createElement('div');
      div.className = 'kill-item';
      div.textContent = item.text;
      this.elKillFeed.appendChild(div);
    }
  }

  triggerDamageIndicator(angleRad) {
    this.damageFlash = 1.0;
    this.damageAngle = angleRad;
  }

  showBustedOrWasted(kind, feeCents) {
    const lang = this.save.settings.lang || 'hr';
    this.statusTitle.textContent = t(lang, kind === 'busted' ? 'status_busted' : 'status_wasted');
    this.statusDesc.textContent = t(lang, kind === 'busted' ? 'status_busted_desc' : 'status_wasted_desc', {
      fee: formatCurrencyCents(feeCents, lang),
    });
    this.btnRespawn.textContent = t(lang, 'status_respawn');
    this.statusModal.classList.remove('hidden');
  }

  openShop(kind, activeVehicle = null) {
    this.activeShopKind = kind;
    this.activeVehicle = activeVehicle;
    this.renderShop();
    this.shopModal.classList.remove('hidden');
  }

  closeShop() {
    this.activeShopKind = null;
    this.shopModal.classList.add('hidden');
  }

  renderShop() {
    if (!this.activeShopKind) return;
    const lang = this.save.settings.lang || 'hr';
    this.shopTitle.textContent = t(lang, this.activeShopKind === 'garage' ? 'shop_garage' : this.activeShopKind);
    this.shopCash.textContent = formatCurrencyCents(this.save.player.cashCents, lang);
    this.shopList.innerHTML = '';

    const addRow = (title, btnLabel, disabled, onClick) => {
      const row = document.createElement('div');
      row.className = 'setting-row';
      const label = document.createElement('span');
      label.textContent = title;
      const btn = document.createElement('button');
      btn.textContent = btnLabel;
      btn.disabled = disabled;
      if (!disabled) btn.className = 'btn-primary';
      btn.addEventListener('click', () => {
        onClick();
        this.callbacks.onSaveDirty?.();
        this.renderShop();
      });
      row.append(label, btn);
      this.shopList.appendChild(row);
    };

    if (this.activeShopKind === 'shop_weapons') {
      for (const [id, spec] of Object.entries(WEAPONS)) {
        if (id === 'fists') continue;
        const slot = this.save.player.weapons[id];
        const btnText = slot?.owned
          ? t(lang, 'shop_buy_ammo', { amount: formatCurrencyCents(spec.ammoPriceCents, lang) })
          : t(lang, 'shop_buy', { amount: formatCurrencyCents(spec.priceCents, lang) });
        const cost = slot?.owned ? spec.ammoPriceCents : spec.priceCents;
        addRow(t(lang, spec.i18nKey), btnText, this.save.player.cashCents < cost, () => {
          const r = buyWeaponOrAmmo(this.save, id);
          if (!r.ok) this.showToast(t(lang, 'shop_no_funds'));
        });
      }
      addRow(
        t(lang, 'shop_armor'),
        t(lang, 'shop_buy', { amount: formatCurrencyCents(ARMOR_REFILL_CENTS, lang) }),
        this.save.player.armor >= 100 || this.save.player.cashCents < ARMOR_REFILL_CENTS,
        () => {
          buyArmor(this.save);
        }
      );
    } else if (this.activeShopKind === 'shop_clothes') {
      for (const [id, cat] of Object.entries(OUTFIT_CATALOG)) {
        const unlocked = this.save.player.unlockedOutfits.includes(id);
        const equipped = this.save.player.outfit === id;
        const btnText = equipped
          ? t(lang, 'shop_equipped')
          : unlocked
          ? t(lang, 'shop_equip')
          : t(lang, 'shop_buy', { amount: formatCurrencyCents(cat.priceCents, lang) });
        addRow(t(lang, cat.i18nKey), btnText, equipped || (!unlocked && this.save.player.cashCents < cat.priceCents), () => {
          const r = buyOrEquipOutfit(this.save, id);
          if (r.ok) this.callbacks.onOutfitChanged?.(id);
        });
      }
    } else if (this.activeShopKind === 'garage') {
      if (this.activeVehicle) {
        addRow(
          t(lang, 'shop_repair'),
          t(lang, 'shop_buy', { amount: formatCurrencyCents(REPAIR_COST_CENTS, lang) }),
          this.save.player.cashCents < REPAIR_COST_CENTS,
          () => {
            const res = spendCashCents(this.save, REPAIR_COST_CENTS);
            if (res.ok) this.callbacks.onRepairVehicle?.();
          }
        );
      }
      for (const [id, cat] of Object.entries(VEHICLE_CATALOG)) {
        const owned = this.save.garage.ownedVehicles.includes(id);
        const active = this.save.garage.activeVehicle === id;
        const btnText = active
          ? t(lang, 'garage_spawn')
          : owned
          ? t(lang, 'garage_spawn')
          : t(lang, 'shop_buy', { amount: formatCurrencyCents(cat.priceCents, lang) });
        addRow(t(lang, cat.i18nKey), btnText, !owned && this.save.player.cashCents < cat.priceCents, () => {
          const r = buyOrSelectVehicle(this.save, id);
          if (r.ok) {
            this.callbacks.onVehicleChanged?.(id);
            this.closeShop();
          }
        });
      }
    }
  }

  update(dt, snapshot) {
    const lang = this.save.settings.lang || 'hr';
    const {
      districtKey,
      todKey,
      qualityTier,
      wantedLevel,
      evadeSec,
      searching,
      weaponId,
      weaponSlot,
      inVehicle,
      vehicleSpeed = 0,
      aiming = false,
      objectiveText = '',
      contextPrompt = '',
      cutsceneActive = false,
    } = snapshot;

    if (this.elDistrict) this.elDistrict.textContent = t(lang, districtKey);
    if (this.elTod) this.elTod.textContent = t(lang, todKey);
    if (this.elQuality) this.elQuality.textContent = t(lang, `quality_${qualityTier}`);
    if (this.elCash) this.elCash.textContent = formatCurrencyCents(this.save.player.cashCents, lang);

    const hp = Math.max(0, Math.min(100, Math.round(this.save.player.health)));
    const ar = Math.max(0, Math.min(100, Math.round(this.save.player.armor)));
    if (this.elHealthFill) this.elHealthFill.style.transform = `scaleX(${hp / 100})`;
    if (this.elArmorFill) this.elArmorFill.style.transform = `scaleX(${ar / 100})`;
    if (this.elHealthVal) this.elHealthVal.textContent = String(hp);
    if (this.elArmorVal) this.elArmorVal.textContent = String(ar);

    if (this.elWanted) {
      if (wantedLevel > 0) {
        const stars = '★'.repeat(wantedLevel) + '☆'.repeat(5 - wantedLevel);
        this.elWanted.textContent = searching
          ? `${stars} · ${t(lang, 'evading_heat', { sec: Math.ceil(evadeSec) })}`
          : stars;
        this.elWanted.classList.remove('hidden');
      } else {
        this.elWanted.classList.add('hidden');
      }
    }

    if (this.elObjective) {
      this.elObjective.textContent = objectiveText || t(lang, 'hud_mission_none');
    }

    if (this.elWeaponName && this.elWeaponAmmo) {
      const spec = WEAPONS[weaponId] || WEAPONS.fists;
      this.elWeaponName.textContent = t(lang, spec.i18nKey);
      this.elWeaponAmmo.textContent =
        spec.magSize > 0 && weaponSlot ? `${weaponSlot.ammo} / ${weaponSlot.reserve}` : '—';
    }

    if (this.elSpeed) {
      if (inVehicle) {
        const kmh = Math.round(Math.abs(vehicleSpeed) * 3.6);
        this.elSpeed.textContent = `${kmh} ${t(lang, 'hud_speed_unit')}`;
        this.elSpeed.classList.remove('hidden');
      } else {
        this.elSpeed.classList.add('hidden');
      }
    }

    if (this.elPrompt) {
      if (contextPrompt) {
        this.elPrompt.textContent = contextPrompt;
        this.elPrompt.classList.remove('hidden');
      } else {
        this.elPrompt.classList.add('hidden');
      }
    }

    if (this.elReticle) {
      this.elReticle.classList.toggle('hidden', !aiming || inVehicle || cutsceneActive);
    }

    if (this.elLetterbox) {
      this.elLetterbox.classList.toggle('hidden', !cutsceneActive);
    }

    if (this.subtitleTimer > 0) {
      this.subtitleTimer -= dt;
      if (this.subtitleTimer <= 0 && this.elSubtitles) {
        this.elSubtitles.classList.add('hidden');
      }
    }

    if (this.killFeed.length > 0) {
      let changed = false;
      for (let i = this.killFeed.length - 1; i >= 0; i--) {
        this.killFeed[i].life -= dt;
        if (this.killFeed[i].life <= 0) {
          this.killFeed.splice(i, 1);
          changed = true;
        }
      }
      if (changed) this._renderKillFeed();
    }

    if (this.elDamageArc) {
      if (this.damageFlash > 0) {
        this.damageFlash = Math.max(0, this.damageFlash - dt * 2.4);
        this.elDamageArc.style.opacity = String(this.damageFlash.toFixed(2));
        this.elDamageArc.style.transform = `translate(-50%, -50%) rotate(${this.damageAngle}rad)`;
      } else {
        this.elDamageArc.style.opacity = '0';
      }
    }
  }
}
