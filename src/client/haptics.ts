/**
 * haptics.ts - thin navigator.vibrate wrapper. No-op where unsupported (iOS Safari, desktop).
 *
 *   import { haptics } from './haptics';
 *   haptics.play('deploy');   // 'tap' | 'select' | 'deploy' | 'hit' | 'towerHit' | 'towerDown' | 'spell' | 'win' | 'lose'
 *   haptics.setEnabled(false);
 */

export type HapticName =
  | 'tap' | 'select' | 'deploy' | 'hit' | 'towerHit' | 'towerDown' | 'spell' | 'win' | 'lose';

const PATTERNS: Record<HapticName, number | number[]> = {
  tap: 8,
  select: 12,
  deploy: 20,
  hit: 6,
  towerHit: 25,
  towerDown: [60, 30, 120],
  spell: [15, 20, 35],
  win: [40, 40, 40, 40, 120],
  lose: [150, 60, 250],
};

class Haptics {
  private enabled = true;
  private lastAt = 0;

  constructor() {
    try {
      if (typeof localStorage !== 'undefined' && localStorage.getItem('haptics.enabled') === '0') this.enabled = false;
    } catch { /* ignore */ }
  }

  get supported(): boolean {
    return typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
  }
  get isEnabled(): boolean { return this.enabled; }

  setEnabled(on: boolean): void {
    this.enabled = on;
    try { localStorage.setItem('haptics.enabled', on ? '1' : '0'); } catch { /* ignore */ }
    if (!on && this.supported) navigator.vibrate(0);
  }

  play(name: HapticName): void {
    if (!this.enabled || !this.supported) return;
    const now = performance.now();
    // Light events are rate-limited so a melee doesn't buzz constantly.
    const light = name === 'hit' || name === 'tap';
    if (light && now - this.lastAt < 80) return;
    this.lastAt = now;
    try { navigator.vibrate(PATTERNS[name]); } catch { /* ignore */ }
  }

  /** Raw pattern passthrough. */
  vibrate(pattern: number | number[]): void {
    if (this.enabled && this.supported) try { navigator.vibrate(pattern); } catch { /* ignore */ }
  }
}

export const haptics = new Haptics();
export default haptics;
