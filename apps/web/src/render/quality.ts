/**
 * Automatic economy mode (SPEC 15): if a device cannot keep up, the effects are reduced step by
 * step. Pure logic on frame times, no setting for the player.
 *
 * - The time between frames is averaged over windows of `WINDOW_MS`. A slow window lowers the
 *   quality by one level; hiccups (a single long frame) and pauses do not count.
 * - After a long time without a slow window one level is tried again. If that was too early, the
 *   next try takes twice as long.
 * - Some systems limit all pages to 30 pictures per second (iOS in low power mode). Economy
 *   changes nothing there: if even the lowest level is no faster, full quality returns for good.
 */

export interface QualitySettings {
  /** Share of the particles of an effect that are really created. */
  particles: number;
  /** Most particles at the same time. */
  maxParticles: number;
  /** Most floating numbers at the same time. */
  maxNumbers: number;
  /** Ground shadows of flying units. */
  shadows: boolean;
  /** Screen shake. */
  shake: boolean;
  /** Greatest number of device pixels per CSS pixel. */
  maxResolution: number;
}

export const QUALITY_LEVELS: readonly QualitySettings[] = [
  {
    particles: 1,
    maxParticles: 450,
    maxNumbers: 48,
    shadows: true,
    shake: true,
    maxResolution: 2,
  },
  {
    particles: 0.6,
    maxParticles: 200,
    maxNumbers: 32,
    shadows: true,
    shake: true,
    maxResolution: 2,
  },
  {
    particles: 0.4,
    maxParticles: 100,
    maxNumbers: 20,
    shadows: false,
    shake: false,
    maxResolution: 1.5,
  },
  {
    particles: 0.25,
    maxParticles: 50,
    maxNumbers: 12,
    shadows: false,
    shake: false,
    maxResolution: 1.25,
  },
];

const LOWEST = QUALITY_LEVELS.length - 1;
const WINDOW_MS = 2500;
/** Slower than this on average (about 48 pictures per second) is too slow. */
const SLOW_MS = 21;
/** Longer frames are hiccups (loading, switching apps), not a slow device. */
const HICCUP_MS = 200;
/** After a change the picture settles for this long before measuring goes on. */
const SETTLE_MS = 700;
const FIRST_RETRY_MS = 20_000;
const MAX_RETRY_MS = 320_000;
/** The lowest level must need at most this share of the full quality's time to be of use. */
const WORTH_IT = 0.88;

export class QualityGovernor {
  /** Index into `QUALITY_LEVELS`; 0 is full quality. */
  level = 0;
  private sum = 0;
  private frames = 0;
  private settle = SETTLE_MS;
  private goodMs = 0;
  private retryMs = FIRST_RETRY_MS;
  /** Average frame time that made the quality drop from the full level. */
  private slowAtFull = 0;
  private givenUp = false;

  get settings(): QualitySettings {
    return QUALITY_LEVELS[this.level] as QualitySettings;
  }

  /** Reports the time since the last frame. Returns true if the level has changed. */
  frame(ms: number): boolean {
    if (this.givenUp || !(ms > 0) || ms > HICCUP_MS) return false;
    if (this.settle > 0) {
      this.settle -= ms;
      return false;
    }
    this.sum += ms;
    this.frames++;
    if (this.sum < WINDOW_MS) return false;
    const mean = this.sum / this.frames;
    const span = this.sum;
    this.sum = 0;
    this.frames = 0;
    return mean > SLOW_MS ? this.tooSlow(mean) : this.fastEnough(span);
  }

  private tooSlow(mean: number): boolean {
    this.goodMs = 0;
    if (this.level === LOWEST) {
      if (mean <= this.slowAtFull * WORTH_IT) return false;
      this.givenUp = true;
      return this.change(0);
    }
    if (this.level === 0) this.slowAtFull = mean;
    return this.change(this.level + 1);
  }

  private fastEnough(span: number): boolean {
    if (this.level === 0) return false;
    this.goodMs += span;
    if (this.goodMs < this.retryMs) return false;
    this.goodMs = 0;
    this.retryMs = Math.min(MAX_RETRY_MS, this.retryMs * 2);
    return this.change(this.level - 1);
  }

  private change(level: number): boolean {
    this.level = level;
    this.settle = SETTLE_MS;
    return true;
  }
}
