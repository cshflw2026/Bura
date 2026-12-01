/**
 * Quality tier definitions and Auto-tier hysteresis controller.
 * Ensures sustained >24ms frame time steps down (after 1s), and only steps back up
 * when <15ms sustained for 6s with an 8s cooldown, preventing oscillation.
 */

export const QUALITY_TIERS = ['low', 'medium', 'high'];

export const TIER_CONFIGS = {
  low: {
    id: 'low',
    maxDpr: 1.0,
    renderScale: 0.85,
    shadows: false,
    shadowMapSize: 512,
    postProcessing: false,
    bloom: false,
    fxaa: false,
    viewDistance: 192,
    lodBias: 0.65,
    maxTraffic: 24,
    maxPeds: 20,
    maxDrawCallsBudget: 120,
    maxTrianglesBudget: 150000,
    waterNormals: false,
  },
  medium: {
    id: 'medium',
    maxDpr: 1.5,
    renderScale: 1.0,
    shadows: true,
    shadowMapSize: 1024,
    postProcessing: true,
    bloom: false,
    fxaa: true,
    viewDistance: 260,
    lodBias: 1.0,
    maxTraffic: 38,
    maxPeds: 32,
    maxDrawCallsBudget: 190,
    maxTrianglesBudget: 280000,
    waterNormals: true,
  },
  high: {
    id: 'high',
    maxDpr: 2.0,
    renderScale: 1.0,
    shadows: true,
    shadowMapSize: 2048,
    postProcessing: true,
    bloom: true,
    fxaa: true,
    viewDistance: 290,
    lodBias: 1.35,
    maxTraffic: 52,
    maxPeds: 45,
    maxDrawCallsBudget: 250,
    maxTrianglesBudget: 400000,
    waterNormals: true,
  },
};

export class QualityMonitor {
  constructor(mode = 'auto', initialAutoTier = 'medium') {
    this.mode = mode; // 'auto' | 'low' | 'medium' | 'high'
    this.activeTier = mode === 'auto' ? initialAutoTier : mode;
    this.overBudgetMs = 0;
    this.underBudgetMs = 0;
    this.cooldownMs = 0;
    this.avgFrameMs = 16.6;
  }

  setMode(mode) {
    this.mode = mode;
    if (mode !== 'auto' && TIER_CONFIGS[mode]) {
      this.activeTier = mode;
    }
    this.overBudgetMs = 0;
    this.underBudgetMs = 0;
  }

  getConfig() {
    return TIER_CONFIGS[this.activeTier] || TIER_CONFIGS.medium;
  }

  /**
   * Feed a frame duration (ms). Returns true if activeTier changed.
   */
  recordFrame(frameMs) {
    const safeMs = Number.isFinite(frameMs) ? Math.max(0.5, Math.min(250, frameMs)) : 16.6;
    this.avgFrameMs = this.avgFrameMs * 0.9 + safeMs * 0.1;

    if (this.mode !== 'auto') return false;

    if (this.cooldownMs > 0) {
      this.cooldownMs = Math.max(0, this.cooldownMs - safeMs);
    }

    const idx = QUALITY_TIERS.indexOf(this.activeTier);

    // Step down if > 24ms sustained for >= 1000ms
    if (this.avgFrameMs > 24.0) {
      this.overBudgetMs += safeMs;
      this.underBudgetMs = 0;
      if (this.overBudgetMs >= 1000 && idx > 0 && this.cooldownMs <= 0) {
        this.activeTier = QUALITY_TIERS[idx - 1];
        this.overBudgetMs = 0;
        this.cooldownMs = 8000;
        return true;
      }
    } else if (this.avgFrameMs < 15.0) {
      if (this.cooldownMs <= 0) {
        this.underBudgetMs += safeMs;
      }
      this.overBudgetMs = 0;
      if (this.underBudgetMs >= 6000 && idx < QUALITY_TIERS.length - 1 && this.cooldownMs <= 0) {
        this.activeTier = QUALITY_TIERS[idx + 1];
        this.underBudgetMs = 0;
        this.cooldownMs = 8000;
        return true;
      }
    } else {
      // Deadband [15ms .. 24ms]: decay timers slowly so brief spikes don't oscillate
      this.overBudgetMs = Math.max(0, this.overBudgetMs - safeMs * 0.5);
      this.underBudgetMs = Math.max(0, this.underBudgetMs - safeMs * 0.5);
    }

    return false;
  }
}
