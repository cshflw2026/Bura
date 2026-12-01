/**
 * Monotonic simulation clock and anti-cheat calendar-day tracker.
 * Negative time deltas are clamped to zero so clock tampering produces no advantage.
 */

export function clampDeltaMs(rawDeltaMs, maxDeltaMs = 100) {
  if (!Number.isFinite(rawDeltaMs) || rawDeltaMs <= 0) return 0;
  return Math.min(rawDeltaMs, maxDeltaMs);
}

export class MonotonicClock {
  constructor(initialNowMs = 0, initialHighestDay = 0) {
    this.lastTimestampMs = Number.isFinite(initialNowMs) ? initialNowMs : 0;
    this.elapsedSec = 0;
    this.highestObservedDay = Number.isFinite(initialHighestDay) ? Math.max(0, Math.floor(initialHighestDay)) : 0;
  }

  /**
   * Advance monotonic clock given an arbitrary timestamp (e.g. performance.now() or Date.now()).
   * Returns clamped delta in seconds.
   */
  step(nowMs, maxStepSec = 0.05) {
    if (!Number.isFinite(nowMs)) return 0;
    const rawDeltaMs = nowMs - this.lastTimestampMs;
    if (rawDeltaMs <= 0) {
      // Negative or zero delta: clamp to 0, do not rewind lastTimestampMs
      return 0;
    }
    this.lastTimestampMs = nowMs;
    const clampedSec = Math.min(rawDeltaMs / 1000, maxStepSec);
    this.elapsedSec += clampedSec;
    return clampedSec;
  }

  /**
   * Monotonic calendar day index (days since Unix epoch).
   * Setting the device clock backwards cannot lower the active day index.
   */
  resolveCalendarDay(epochMs) {
    if (!Number.isFinite(epochMs) || epochMs < 0) return this.highestObservedDay;
    const dayIndex = Math.floor(epochMs / 86400000);
    if (dayIndex > this.highestObservedDay) {
      this.highestObservedDay = dayIndex;
    }
    return this.highestObservedDay;
  }
}
