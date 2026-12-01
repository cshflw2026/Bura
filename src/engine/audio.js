/**
 * 100% Procedural Web Audio API Engine (OFF by default).
 * Synthesizes sea ambience, vehicle engine & tire screech tied to speed,
 * gunfire, explosions, police sirens, and two radio stations.
 */

export class AudioEngine {
  constructor() {
    this.enabled = false;
    this.ctx = null;
    this.master = null;
    this.engineOsc = null;
    this.engineGain = null;
    this.ambientGain = null;
    this.sirenOsc = null;
    this.sirenGain = null;
    this.radioStation = 0; // 0 = off, 1 = Adriatic Funk, 2 = Night Wave
    this.radioStep = 0;
    this.radioTimer = 0;
    this.noiseBuffer = null;
  }

  setEnabled(on) {
    this.enabled = Boolean(on);
    if (this.enabled && !this.ctx) {
      this._initContext();
    }
    if (this.ctx) {
      if (this.enabled && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      if (this.master) {
        this.master.gain.setTargetAtTime(this.enabled ? 0.42 : 0.0, this.ctx.currentTime, 0.05);
      }
    }
  }

  _initContext() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    this.ctx = new AudioCtx();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.0;
    this.master.connect(this.ctx.destination);

    // Reusable noise buffer
    const len = this.ctx.sampleRate * 1.5;
    this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

    // Continuous Adriatic sea breeze ambience
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 340;
    this.ambientGain = this.ctx.createGain();
    this.ambientGain.gain.value = 0.14;
    src.connect(filter);
    filter.connect(this.ambientGain);
    this.ambientGain.connect(this.master);
    src.start();

    // Vehicle engine oscillator
    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 55;
    const engFilter = this.ctx.createBiquadFilter();
    engFilter.type = 'lowpass';
    engFilter.frequency.value = 280;
    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0.0;
    this.engineOsc.connect(engFilter);
    engFilter.connect(this.engineGain);
    this.engineGain.connect(this.master);
    this.engineOsc.start();

    // Police siren oscillator
    this.sirenOsc = this.ctx.createOscillator();
    this.sirenOsc.type = 'triangle';
    this.sirenOsc.frequency.value = 660;
    this.sirenGain = this.ctx.createGain();
    this.sirenGain.gain.value = 0.0;
    this.sirenOsc.connect(this.sirenGain);
    this.sirenGain.connect(this.master);
    this.sirenOsc.start();
  }

  cycleRadio() {
    this.radioStation = (this.radioStation + 1) % 3;
    return this.radioStation;
  }

  playShot(weaponId = 'pistol') {
    if (!this.enabled || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = weaponId === 'shotgun' ? 420 : weaponId === 'sniper' ? 950 : 1200;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(weaponId === 'shotgun' ? 0.55 : 0.35, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (weaponId === 'shotgun' ? 0.24 : 0.12));
    src.connect(filter);
    filter.connect(g);
    g.connect(this.master);
    src.start(now);
    src.stop(now + 0.26);
  }

  playExplosion() {
    if (!this.enabled || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(320, now);
    filter.frequency.exponentialRampToValueAtTime(55, now + 0.8);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.85, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.9);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.master);
    src.start(now);
    src.stop(now + 0.95);
  }

  playHorn() {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = 392;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.36);
  }

  update(dt, { vehicleSpeed = 0, inVehicle = false, wantedLevel = 0, elapsedSec = 0 }) {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;

    if (this.engineOsc && this.engineGain) {
      const freq = 48 + Math.min(180, Math.abs(vehicleSpeed) * 4.2);
      this.engineOsc.frequency.setTargetAtTime(freq, now, 0.04);
      this.engineGain.gain.setTargetAtTime(inVehicle ? 0.16 : 0.0, now, 0.08);
    }

    if (this.sirenOsc && this.sirenGain) {
      if (wantedLevel > 0) {
        const tone = Math.sin(elapsedSec * 7.5) > 0 ? 780 : 580;
        this.sirenOsc.frequency.setTargetAtTime(tone, now, 0.03);
        this.sirenGain.gain.setTargetAtTime(0.06, now, 0.08);
      } else {
        this.sirenGain.gain.setTargetAtTime(0.0, now, 0.08);
      }
    }

    // Simple procedural radio music groove when inside a vehicle
    if (inVehicle && this.radioStation > 0) {
      this.radioTimer += dt;
      if (this.radioTimer >= 0.25) {
        this.radioTimer = 0;
        const notes =
          this.radioStation === 1
            ? [110, 130.8, 146.8, 164.8, 196, 146.8, 130.8, 98]
            : [220, 261.6, 329.6, 392, 329.6, 293.6, 261.6, 220];
        const freq = notes[this.radioStep % notes.length];
        this.radioStep++;
        const osc = this.ctx.createOscillator();
        osc.type = this.radioStation === 1 ? 'triangle' : 'sine';
        osc.frequency.value = freq;
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.09, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
        osc.connect(g);
        g.connect(this.master);
        osc.start(now);
        osc.stop(now + 0.23);
      }
    }
  }

  dispose() {
    this.ctx?.close().catch(() => {});
  }
}
