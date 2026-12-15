/**
 * sfx.ts - procedural WebAudio sound effects. No audio files, no dependencies.
 *
 *   import { sfx } from './sfx';
 *   sfx.play('deploy');
 *   sfx.play('hit', { pan: -0.5, volume: 0.8 });   // pan -1..1 (e.g. x position on screen)
 *   sfx.setVolume(0.6); sfx.setMuted(true);
 *
 * Mobile autoplay: the AudioContext is created/resumed on the first
 * pointerdown / touchstart / keydown anywhere on the page (installed on import).
 * Calls to play() before unlock are silently dropped.
 */

export type SfxName =
  | 'deploy' | 'hit' | 'towerHit' | 'towerDown' | 'spell'
  | 'elixirReady' | 'cardSelect' | 'win' | 'lose' | 'crown';

export interface SfxOpts {
  /** 0..1 multiplier for this call. */
  volume?: number;
  /** -1 (left) .. 1 (right). */
  pan?: number;
}

type Wave = OscillatorType;

interface Throttle {
  /** minimum ms between two plays of this sound */
  gap: number;
  /** max simultaneously sounding instances */
  max: number;
}

const THROTTLE: Record<SfxName, Throttle> = {
  deploy:      { gap: 60,  max: 3 },
  hit:         { gap: 45,  max: 4 },
  towerHit:    { gap: 90,  max: 2 },
  towerDown:   { gap: 400, max: 1 },
  spell:       { gap: 120, max: 2 },
  elixirReady: { gap: 300, max: 1 },
  cardSelect:  { gap: 50,  max: 2 },
  win:         { gap: 1500, max: 1 },
  lose:        { gap: 1500, max: 1 },
  crown:       { gap: 300, max: 1 },
};

class Sfx {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private noiseBuf: AudioBuffer | null = null;
  private volume = 0.7;
  private muted = false;
  private last: Partial<Record<SfxName, number>> = {};
  private active: Partial<Record<SfxName, number>> = {};
  private installed = false;
  /** Global cap on simultaneous voices across all sounds. */
  private voices = 0;
  private readonly maxVoices = 14;

  constructor() {
    this.installUnlock();
    try {
      if (typeof localStorage !== 'undefined') {
        const m = localStorage.getItem('sfx.muted');
        if (m !== null) this.muted = m === '1';
        const v = localStorage.getItem('sfx.volume');
        if (v !== null && !isNaN(+v)) this.volume = Math.min(1, Math.max(0, +v));
      }
    } catch { /* storage blocked */ }
  }

  /** True once the AudioContext exists and is running. */
  get unlocked(): boolean { return !!this.ctx && this.ctx.state === 'running'; }
  get isMuted(): boolean { return this.muted; }
  get masterVolume(): number { return this.volume; }

  /** Create/resume the context. Called automatically on first user gesture; safe to call manually from a click handler. */
  unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AC: typeof AudioContext | undefined =
        window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      // Compressor keeps stacked sounds from clipping.
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -16;
      comp.knee.value = 12;
      comp.ratio.value = 6;
      comp.attack.value = 0.003;
      comp.release.value = 0.15;
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : this.volume;
      this.master.connect(comp).connect(this.ctx.destination);
    }
    if (this.ctx.state !== 'running') void this.ctx.resume().catch(() => {});
    // iOS: a silent buffer played inside the gesture fully unlocks output.
    if (!this.noiseBuf) {
      const c = this.ctx;
      const len = c.sampleRate; // 1s of white noise, reused by every noise voice
      this.noiseBuf = c.createBuffer(1, len, c.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      const s = c.createBufferSource();
      s.buffer = c.createBuffer(1, 1, c.sampleRate);
      s.connect(c.destination);
      s.start(0);
    }
  }

  setVolume(v: number): void {
    this.volume = Math.min(1, Math.max(0, v));
    try { localStorage.setItem('sfx.volume', String(this.volume)); } catch { /* ignore */ }
    this.applyMaster();
  }

  setMuted(m: boolean): void {
    this.muted = m;
    try { localStorage.setItem('sfx.muted', m ? '1' : '0'); } catch { /* ignore */ }
    this.applyMaster();
  }

  toggleMute(): boolean { this.setMuted(!this.muted); return this.muted; }

  play(name: SfxName, opts: SfxOpts = {}): void {
    const c = this.ctx;
    if (!c || c.state !== 'running' || this.muted || this.volume <= 0) return;

    const th = THROTTLE[name];
    const now = performance.now();
    if (now - (this.last[name] ?? -1e9) < th.gap) return;
    if ((this.active[name] ?? 0) >= th.max) return;
    if (this.voices >= this.maxVoices) return;
    this.last[name] = now;

    const t = c.currentTime + 0.005;
    const vol = opts.volume ?? 1;
    // Each sound gets its own gain (+optional panner) feeding master.
    const out = c.createGain();
    out.gain.value = vol;
    let tail: AudioNode = out;
    if (opts.pan && c.createStereoPanner) {
      const p = c.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, opts.pan));
      out.connect(p);
      tail = p;
    }
    tail.connect(this.master);

    const dur = this[`s_${name}` as const](t, out);
    this.active[name] = (this.active[name] ?? 0) + 1;
    this.voices++;
    window.setTimeout(() => {
      this.active[name] = Math.max(0, (this.active[name] ?? 1) - 1);
      this.voices = Math.max(0, this.voices - 1);
      tail.disconnect();
    }, dur * 1000 + 80);
  }

  // ---------- internals ----------

  private applyMaster(): void {
    if (!this.ctx) return;
    this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.015);
  }

  private installUnlock(): void {
    if (this.installed || typeof window === 'undefined') return;
    this.installed = true;
    const evs = ['pointerdown', 'touchstart', 'touchend', 'mousedown', 'keydown'];
    const handler = () => {
      this.unlock();
      if (this.ctx && this.ctx.state === 'running') evs.forEach(e => window.removeEventListener(e, handler, true));
    };
    evs.forEach(e => window.addEventListener(e, handler, { capture: true, passive: true }));
  }

  /** Oscillator with pitch sweep and AD envelope. Returns end time. */
  private tone(t: number, out: AudioNode, o: {
    f0: number; f1?: number; dur: number; type?: Wave; vol?: number; attack?: number; delay?: number;
  }): number {
    const c = this.ctx!;
    const s = t + (o.delay ?? 0);
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = o.type ?? 'sine';
    osc.frequency.setValueAtTime(o.f0, s);
    if (o.f1 !== undefined) osc.frequency.exponentialRampToValueAtTime(Math.max(1, o.f1), s + o.dur);
    const v = o.vol ?? 0.5;
    const a = o.attack ?? 0.004;
    g.gain.setValueAtTime(0.0001, s);
    g.gain.linearRampToValueAtTime(v, s + a);
    g.gain.exponentialRampToValueAtTime(0.0001, s + o.dur);
    osc.connect(g).connect(out);
    osc.start(s);
    osc.stop(s + o.dur + 0.02);
    return (o.delay ?? 0) + o.dur;
  }

  /** Filtered noise burst. Returns duration. */
  private noise(t: number, out: AudioNode, o: {
    dur: number; vol?: number; type?: BiquadFilterType; f0: number; f1?: number; q?: number; delay?: number; attack?: number;
  }): number {
    const c = this.ctx!;
    const s = t + (o.delay ?? 0);
    const src = c.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = c.createBiquadFilter();
    f.type = o.type ?? 'lowpass';
    f.Q.value = o.q ?? 0.8;
    f.frequency.setValueAtTime(o.f0, s);
    if (o.f1 !== undefined) f.frequency.exponentialRampToValueAtTime(Math.max(20, o.f1), s + o.dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, s);
    g.gain.linearRampToValueAtTime(o.vol ?? 0.5, s + (o.attack ?? 0.004));
    g.gain.exponentialRampToValueAtTime(0.0001, s + o.dur);
    src.connect(f).connect(g).connect(out);
    src.start(s, Math.random() * 0.5);
    src.stop(s + o.dur + 0.02);
    return (o.delay ?? 0) + o.dur;
  }

  private s_deploy(t: number, out: AudioNode): number {
    // soft thump + upward whoosh
    this.tone(t, out, { f0: 160, f1: 55, dur: 0.18, vol: 0.7 });
    this.noise(t, out, { dur: 0.22, vol: 0.25, type: 'bandpass', f0: 400, f1: 1800, q: 1.2, attack: 0.05 });
    return this.tone(t, out, { f0: 520, f1: 780, dur: 0.1, type: 'triangle', vol: 0.18, delay: 0.04 });
  }

  private s_hit(t: number, out: AudioNode): number {
    const j = 1 + (Math.random() - 0.5) * 0.25; // pitch jitter so repeats don't machine-gun
    this.noise(t, out, { dur: 0.06, vol: 0.5, type: 'highpass', f0: 1200 * j, q: 0.5 });
    return this.tone(t, out, { f0: 240 * j, f1: 90, dur: 0.09, type: 'square', vol: 0.22 });
  }

  private s_towerHit(t: number, out: AudioNode): number {
    this.tone(t, out, { f0: 120, f1: 50, dur: 0.22, vol: 0.75 });
    this.noise(t, out, { dur: 0.18, vol: 0.45, type: 'lowpass', f0: 2200, f1: 300 });
    return this.tone(t, out, { f0: 880, f1: 600, dur: 0.12, type: 'triangle', vol: 0.12 });
  }

  private s_towerDown(t: number, out: AudioNode): number {
    this.tone(t, out, { f0: 90, f1: 28, dur: 0.9, vol: 0.9 });
    this.noise(t, out, { dur: 1.1, vol: 0.7, type: 'lowpass', f0: 3000, f1: 120, attack: 0.01 });
    this.noise(t, out, { dur: 0.5, vol: 0.3, type: 'bandpass', f0: 1500, f1: 400, q: 2, delay: 0.25 });
    return 1.1;
  }

  private s_spell(t: number, out: AudioNode): number {
    this.noise(t, out, { dur: 0.35, vol: 0.4, type: 'bandpass', f0: 300, f1: 3500, q: 1.5, attack: 0.15 });
    this.tone(t, out, { f0: 140, f1: 40, dur: 0.5, vol: 0.8, delay: 0.3 });
    this.noise(t, out, { dur: 0.5, vol: 0.5, type: 'lowpass', f0: 2500, f1: 150, delay: 0.3 });
    return 0.8;
  }

  private s_elixirReady(t: number, out: AudioNode): number {
    this.tone(t, out, { f0: 880, dur: 0.12, type: 'sine', vol: 0.25 });
    return this.tone(t, out, { f0: 1320, dur: 0.2, type: 'sine', vol: 0.22, delay: 0.07 });
  }

  private s_cardSelect(t: number, out: AudioNode): number {
    this.tone(t, out, { f0: 700, f1: 1100, dur: 0.07, type: 'triangle', vol: 0.3 });
    return this.noise(t, out, { dur: 0.03, vol: 0.15, type: 'highpass', f0: 4000 });
  }

  private s_crown(t: number, out: AudioNode): number {
    // bright "ding-ding" with shimmer
    const notes = [784, 1047, 1568];
    notes.forEach((f, i) => {
      this.tone(t, out, { f0: f, dur: 0.35, type: 'triangle', vol: 0.3, delay: i * 0.07 });
      this.tone(t, out, { f0: f * 2, dur: 0.2, type: 'sine', vol: 0.1, delay: i * 0.07 });
    });
    return 0.6;
  }

  private s_win(t: number, out: AudioNode): number {
    // major arpeggio fanfare: C E G C(high) + sustained chord
    const seq = [523.25, 659.25, 783.99, 1046.5];
    seq.forEach((f, i) => this.tone(t, out, { f0: f, dur: 0.22, type: 'square', vol: 0.16, delay: i * 0.11 }));
    [523.25, 659.25, 783.99, 1046.5].forEach(f =>
      this.tone(t, out, { f0: f, dur: 0.9, type: 'triangle', vol: 0.18, delay: 0.5, attack: 0.02 }));
    this.noise(t, out, { dur: 0.6, vol: 0.12, type: 'highpass', f0: 6000, delay: 0.5, attack: 0.03 });
    return 1.5;
  }

  private s_lose(t: number, out: AudioNode): number {
    // descending minor phrase
    const seq = [392, 349.23, 311.13, 261.63];
    seq.forEach((f, i) => this.tone(t, out, { f0: f, f1: f * 0.97, dur: 0.3, type: 'triangle', vol: 0.3, delay: i * 0.2 }));
    this.tone(t, out, { f0: 130.8, f1: 110, dur: 0.9, type: 'sine', vol: 0.4, delay: 0.8 });
    return 1.7;
  }
}

export const sfx = new Sfx();
export default sfx;
