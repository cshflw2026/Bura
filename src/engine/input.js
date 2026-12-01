/**
 * Landscape Touch Controls (>=44px targets, left-handed mirror, on-foot & vehicle layouts,
 * optional tilt steering, haptics) + Keyboard/Mouse fallback.
 */
import { t } from '../sim/i18n.js';

export class InputController {
  constructor({ rootEl, getSettings, onTrigger }) {
    this.rootEl = rootEl;
    this.getSettings = getSettings;
    this.onTrigger = onTrigger;

    this.state = {
      moveX: 0,
      moveY: 0,
      lookDx: 0,
      lookDy: 0,
      fire: false,
      aim: false,
      jump: false,
      sprint: false,
      crouch: false,
      steer: 0,
      throttle: 0,
      brake: 0,
      handbrake: false,
    };

    this.keys = new Set();
    this.touchStickId = null;
    this.touchLookId = null;
    this.stickOrigin = { x: 0, y: 0 };
    this.lastLook = { x: 0, y: 0 };
    this.tiltGamma = 0;

    this._buildTouchDOM();
    this._bindKeyboardMouse();
    this._bindTouch();
    this.setVehicleMode(false);
    this.applySettings();
  }

  _haptic(ms = 12) {
    if (this.getSettings().haptics && navigator.vibrate) {
      try {
        navigator.vibrate(ms);
      } catch {
        // ignore
      }
    }
  }

  _buildTouchDOM() {
    this.container = document.createElement('div');
    this.container.id = 'touch-controls';
    this.container.className = 'touch-layer';

    this.container.innerHTML = `
      <div class="touch-look-pad" id="touch-look-pad"></div>

      <!-- On-Foot Left Thumbstick -->
      <div class="touch-stick-zone" id="touch-stick-zone">
        <div class="touch-stick-base" id="touch-stick-base">
          <div class="touch-stick-knob" id="touch-stick-knob"></div>
        </div>
      </div>

      <!-- On-Foot Action Cluster -->
      <div class="touch-action-cluster" id="cluster-foot">
        <button class="touch-btn" id="btn-ctrl-aim" data-hold="aim" data-i18n="ctrl_aim">Nišani</button>
        <button class="touch-btn touch-btn-fire" id="btn-ctrl-fire" data-hold="fire" data-i18n="ctrl_fire">Pucaj</button>
        <button class="touch-btn" id="btn-ctrl-jump" data-hold="jump" data-i18n="ctrl_jump">Skok</button>
        <button class="touch-btn" id="btn-ctrl-sprint" data-hold="sprint" data-i18n="ctrl_sprint">Trk</button>
        <button class="touch-btn" id="btn-ctrl-reload" data-tap="reload" data-i18n="ctrl_reload">Puni</button>
        <button class="touch-btn" id="btn-ctrl-melee" data-tap="melee" data-i18n="ctrl_melee">Udarac</button>
        <button class="touch-btn" id="btn-ctrl-weapon" data-tap="weapon" data-i18n="ctrl_weapon">Oružje</button>
        <button class="touch-btn btn-primary" id="btn-ctrl-interact" data-tap="interact" data-i18n="ctrl_interact">Uđi / Radnja</button>
      </div>

      <!-- Vehicle Controls: Left Steer & Right Pedals -->
      <div class="touch-veh-steer" id="cluster-veh-steer">
        <button class="touch-btn touch-btn-wide" id="btn-veh-left">◀</button>
        <button class="touch-btn touch-btn-wide" id="btn-veh-right">▶</button>
        <button class="touch-btn" id="btn-veh-horn" data-tap="horn" data-i18n="ctrl_horn">Sirena</button>
        <button class="touch-btn" id="btn-veh-cam" data-tap="cam" data-i18n="ctrl_cam">Kamera</button>
      </div>

      <div class="touch-veh-pedals" id="cluster-veh-pedals">
        <button class="touch-btn" id="btn-veh-radio" data-tap="radio" data-i18n="ctrl_radio">Radio</button>
        <button class="touch-btn" id="btn-veh-exit" data-tap="interact" data-i18n="ctrl_exit">Izađi</button>
        <button class="touch-btn" id="btn-veh-hb" data-hold="handbrake" data-i18n="ctrl_handbrake">Ručna</button>
        <button class="touch-btn" id="btn-veh-brake" data-hold="brake" data-i18n="ctrl_brake">Kočnica</button>
        <button class="touch-btn touch-btn-fire" id="btn-veh-gas" data-hold="gas" data-i18n="ctrl_gas">Gas</button>
      </div>
    `;

    this.rootEl.appendChild(this.container);
    this.stickZone = this.container.querySelector('#touch-stick-zone');
    this.stickKnob = this.container.querySelector('#touch-stick-knob');
    this.lookPad = this.container.querySelector('#touch-look-pad');
    this.footCluster = this.container.querySelector('#cluster-foot');
    this.vehSteerCluster = this.container.querySelector('#cluster-veh-steer');
    this.vehPedalCluster = this.container.querySelector('#cluster-veh-pedals');
  }

  _bindTouch() {
    // Virtual thumbstick
    this.stickZone.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.touchStickId = e.pointerId;
      const rect = this.stickZone.getBoundingClientRect();
      this.stickOrigin.x = rect.left + rect.width * 0.5;
      this.stickOrigin.y = rect.top + rect.height * 0.5;
      this.stickZone.setPointerCapture(e.pointerId);
      this._updateStick(e.clientX, e.clientY);
    });

    this.stickZone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.touchStickId) return;
      this._updateStick(e.clientX, e.clientY);
    });

    const resetStick = (e) => {
      if (e.pointerId !== this.touchStickId) return;
      this.touchStickId = null;
      this.state.moveX = 0;
      this.state.moveY = 0;
      this.stickKnob.style.transform = 'translate3d(0px, 0px, 0)';
    };
    this.stickZone.addEventListener('pointerup', resetStick);
    this.stickZone.addEventListener('pointercancel', resetStick);

    // Look swipe pad
    this.lookPad.addEventListener('pointerdown', (e) => {
      this.touchLookId = e.pointerId;
      this.lastLook.x = e.clientX;
      this.lastLook.y = e.clientY;
      this.lookPad.setPointerCapture(e.pointerId);
    });
    this.lookPad.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.touchLookId) return;
      const dx = (e.clientX - this.lastLook.x) * 0.0055;
      const dy = (e.clientY - this.lastLook.y) * 0.0045;
      this.state.lookDx += dx;
      this.state.lookDy += dy;
      this.lastLook.x = e.clientX;
      this.lastLook.y = e.clientY;
    });
    const endLook = (e) => {
      if (e.pointerId === this.touchLookId) this.touchLookId = null;
    };
    this.lookPad.addEventListener('pointerup', endLook);
    this.lookPad.addEventListener('pointercancel', endLook);

    // Hold buttons
    this.holdMap = { fire: false, aim: false, jump: false, sprint: false, gas: false, brake: false, handbrake: false, steerL: false, steerR: false };
    const bindHold = (btn, key) => {
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.holdMap[key] = true;
        this._haptic(10);
      });
      const up = () => { this.holdMap[key] = false; };
      btn.addEventListener('pointerup', up);
      btn.addEventListener('pointercancel', up);
      btn.addEventListener('pointerleave', up);
    };

    this.container.querySelectorAll('[data-hold]').forEach((el) => bindHold(el, el.getAttribute('data-hold')));
    bindHold(this.container.querySelector('#btn-veh-left'), 'steerL');
    bindHold(this.container.querySelector('#btn-veh-right'), 'steerR');

    // Tap buttons
    this.container.querySelectorAll('[data-tap]').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.preventDefault();
        this._haptic(14);
        this.onTrigger?.(el.getAttribute('data-tap'));
      });
    });

    // Optional tilt steering listener
    window.addEventListener('deviceorientation', (e) => {
      if (!this.getSettings().tiltSteer || !Number.isFinite(e.gamma)) return;
      // Landscape tilt uses beta or gamma depending on orientation; clamp softly
      this.tiltGamma = Math.max(-1, Math.min(1, (e.beta || 0) / 32));
    });
  }

  _updateStick(cx, cy) {
    const maxR = 42;
    let dx = cx - this.stickOrigin.x;
    let dy = cy - this.stickOrigin.y;
    const len = Math.hypot(dx, dy);
    if (len > maxR) {
      dx = (dx / len) * maxR;
      dy = (dy / len) * maxR;
    }
    this.stickKnob.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)`;
    this.state.moveX = dx / maxR;
    this.state.moveY = -dy / maxR;
  }

  _bindKeyboardMouse() {
    window.addEventListener('keydown', (e) => {
      this.keys.add(e.code);
      if (e.code === 'KeyF') this.onTrigger?.('interact');
      if (e.code === 'KeyR') this.onTrigger?.('reload');
      if (e.code === 'KeyQ') this.onTrigger?.('weapon');
      if (e.code === 'KeyP' || e.code === 'Tab') {
        e.preventDefault();
        this.onTrigger?.('phone');
      }
      if (e.code === 'KeyV') this.onTrigger?.('cam');
      if (e.code === 'KeyH') this.onTrigger?.('horn');
      if (e.code === 'KeyB') this.onTrigger?.('radio');
      if (e.code === 'KeyE') this.onTrigger?.('melee');
      if (e.code === 'KeyU') this.onTrigger?.('unstuck');
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));

    let mouseDown = false;
    this.lookPad.addEventListener('mousedown', (e) => {
      if (e.button === 0) mouseDown = true;
      this.lastLook.x = e.clientX;
      this.lastLook.y = e.clientY;
    });
    window.addEventListener('mousemove', (e) => {
      if (!mouseDown) return;
      this.state.lookDx += (e.clientX - this.lastLook.x) * 0.004;
      this.state.lookDy += (e.clientY - this.lastLook.y) * 0.003;
      this.lastLook.x = e.clientX;
      this.lastLook.y = e.clientY;
    });
    window.addEventListener('mouseup', () => { mouseDown = false; });
  }

  setVehicleMode(inVehicle) {
    this.inVehicle = inVehicle;
    this.stickZone.classList.toggle('hidden', inVehicle);
    this.footCluster.classList.toggle('hidden', inVehicle);
    this.vehSteerCluster.classList.toggle('hidden', !inVehicle);
    this.vehPedalCluster.classList.toggle('hidden', !inVehicle);
  }

  applySettings() {
    const s = this.getSettings();
    this.container.classList.toggle('left-handed', Boolean(s.leftHanded));
    const lang = s.lang || 'hr';
    this.container.querySelectorAll('[data-i18n]').forEach((el) => {
      el.textContent = t(lang, el.getAttribute('data-i18n'));
    });
  }

  sample() {
    // Merge keyboard + touch cleanly
    const kbX = (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) - (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);
    const kbY = (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) - (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);

    const out = {
      moveX: kbX !== 0 ? kbX : this.state.moveX,
      moveY: kbY !== 0 ? kbY : this.state.moveY,
      lookDx: this.state.lookDx,
      lookDy: this.state.lookDy,
      fire: this.holdMap.fire || this.keys.has('KeyJ') || this.keys.has('ControlLeft'),
      aim: this.holdMap.aim || this.keys.has('KeyK'),
      jump: this.holdMap.jump || this.keys.has('Space'),
      sprint: this.holdMap.sprint || this.keys.has('ShiftLeft'),
      crouch: this.keys.has('KeyC'),
      throttle: (this.holdMap.gas || kbY > 0) ? 1 : 0,
      brake: (this.holdMap.brake || kbY < 0) ? 1 : 0,
      handbrake: this.holdMap.handbrake || this.keys.has('Space'),
      steer:
        kbX !== 0
          ? -kbX
          : this.holdMap.steerL
          ? 1
          : this.holdMap.steerR
          ? -1
          : this.getSettings().tiltSteer
          ? -this.tiltGamma
          : 0,
    };

    this.state.lookDx = 0;
    this.state.lookDy = 0;
    return out;
  }

  dispose() {
    this.container.remove();
  }
}
