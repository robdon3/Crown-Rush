/**
 * fx.ts - tiny canvas "juice" layer: particles, damage numbers, hit flashes,
 * screen shake, dust rings, tower debris, spell shockwave, confetti.
 * Dependency-free. All coordinates are in the same logical (CSS-pixel) space you draw your game in.
 *
 *   const fx = new Fx();
 *   // each frame:
 *   fx.update(dt);                 // dt in seconds
 *   fx.begin(ctx);                 // applies screen shake (ctx.save + translate)
 *   drawWorld(ctx);                // your game; use fx.flashAmount(unit.id) to tint hit units
 *   fx.draw(ctx);                  // particles, rings, damage numbers
 *   fx.end(ctx);                   // ctx.restore
 *   fx.drawOverlay(ctx, w, h);     // full-screen flashes (not shaken)
 *
 * Performance: fixed-size pool (default 700 particles), swap-remove, no per-frame
 * allocation, no shadowBlur, fillStyle only changes when the colour does.
 *
 * The board is light, so effects are built from mid and dark values (smoke, ember,
 * ink) with pale cores, rather than additive glows that vanish on a pale floor.
 */
import { Palette, Stroke, Type, canvasFont } from './tokens';

export interface FxOpts {
  /** Hard cap on live particles; extra spawns are dropped. */
  maxParticles?: number;
  /** Multiplier for particle counts, e.g. 0.5 on low-end phones. */
  quality?: number;
  /** Max shake displacement in px at full trauma. */
  maxShake?: number;
}

const enum Kind { Dot, Rect, Streak, Smoke }

interface P {
  kind: Kind;
  x: number; y: number; vx: number; vy: number;
  g: number; drag: number;
  life: number; max: number;
  size: number; size1: number;
  rot: number; vr: number;
  color: string;
  /** 0..1 scale on alpha; rect "flutter" uses it too */
  a: number;
  /** squash for rect/confetti flutter */
  flutter: number;
}

interface Ring {
  x: number; y: number; r0: number; r1: number; t: number; dur: number;
  color: string; width: number; squash: number; fill: boolean;
}

interface Flash { x: number; y: number; r: number; t: number; dur: number; color: string; }

interface Text {
  x: number; y: number; vy: number; t: number; dur: number;
  s: string; color: string; size: number;
}

const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const TAU = Math.PI * 2;

/** Victory confetti: the player's colour, the crown metal and the accent triad. */
export const CONFETTI_COLORS = [Palette.teamPlayerUi, Palette.crown, Palette.crownLite, Palette.elixirLite, Palette.jadeLite, Palette.spell];

export class Fx {
  private pool: P[] = [];
  private n = 0;
  private rings: Ring[] = [];
  private flashes: Flash[] = [];
  private texts: Text[] = [];
  private entityFlash = new Map<number | string, { t: number; dur: number }>();
  private trauma = 0;
  private overlay = { t: 0, dur: 0, color: Palette.white as string, alpha: 0 };
  private shakeX = 0;
  private shakeY = 0;
  private time = 0;
  private confettiRain = 0;
  private confettiW = 0;
  readonly maxParticles: number;
  quality: number;
  maxShake: number;
  /** Disable shake (accessibility / settings toggle). */
  shakeEnabled = true;

  constructor(opts: FxOpts = {}) {
    this.maxParticles = opts.maxParticles ?? 700;
    this.quality = opts.quality ?? 1;
    this.maxShake = opts.maxShake ?? 12;
    for (let i = 0; i < this.maxParticles; i++) {
      this.pool.push({
        kind: Kind.Dot, x: 0, y: 0, vx: 0, vy: 0, g: 0, drag: 0, life: 0, max: 1,
        size: 1, size1: 0, rot: 0, vr: 0, color: Palette.white, a: 1, flutter: 0,
      });
    }
  }

  /** Live particle count (debug HUD). */
  get particleCount(): number { return this.n; }
  get textCount(): number { return this.texts.length; }

  // ------------------------------------------------------------------ public effects

  /** Impact sparks + brief white pop. Use for every melee/ranged hit. */
  hit(x: number, y: number, color: string = Palette.spell): void {
    this.flashes.push({ x, y, r: 11, t: 0, dur: 0.09, color: Palette.white });
    const c = this.count(6);
    for (let i = 0; i < c; i++) {
      const a = rnd(0, TAU), s = rnd(60, 190);
      this.spawn(Kind.Streak, x, y, Math.cos(a) * s, Math.sin(a) * s, rnd(0.15, 0.3), rnd(2, 3.5), 0, color, 0, 0, 0, 3);
    }
  }

  /** Floating damage number that pops, rises and fades. */
  damage(x: number, y: number, amount: number, opts: { color?: string; crit?: boolean; text?: string } = {}): void {
    if (this.texts.length > 40) this.texts.shift();
    this.texts.push({
      x: x + rnd(-6, 6), y, vy: -rnd(46, 62), t: 0, dur: opts.crit ? 1.0 : 0.75,
      s: opts.text ?? String(Math.round(amount)),
      color: opts.color ?? (opts.crit ? Palette.crownLite : Palette.paper),
      size: opts.crit ? Type.size.lead : Type.size.label,
    });
  }

  /** Make an entity render white for a few ms. Read with flashAmount(id) in your own draw code. */
  flashEntity(id: number | string, ms = 110): void {
    this.entityFlash.set(id, { t: 0, dur: ms / 1000 });
  }

  /** 0..1 (1 = just hit). Draw a white overlay / `globalCompositeOperation='lighter'` with this alpha. */
  flashAmount(id: number | string): number {
    const f = this.entityFlash.get(id);
    return f ? 1 - f.t / f.dur : 0;
  }

  /** Dust ring + puffs where a troop lands. */
  deploy(x: number, y: number, opts: { radius?: number; color?: string } = {}): void {
    const r = opts.radius ?? 22;
    const col = opts.color ?? Palette.smoke;
    this.rings.push({ x, y, r0: r * 0.3, r1: r * 1.5, t: 0, dur: 0.38, color: col, width: 3, squash: 0.55, fill: false });
    this.rings.push({ x, y, r0: r * 0.1, r1: r * 0.9, t: 0, dur: 0.22, color: Palette.white, width: 2, squash: 0.55, fill: false });
    const c = this.count(10);
    for (let i = 0; i < c; i++) {
      const a = rnd(0, TAU), s = rnd(20, 70);
      this.spawn(Kind.Smoke, x + Math.cos(a) * r * 0.4, y + Math.sin(a) * r * 0.2,
        Math.cos(a) * s, Math.sin(a) * s * 0.5 - 12, rnd(0.35, 0.6), rnd(3, 5), rnd(7, 11), col, 0, 0, -20, 2.5, 0.55);
    }
  }

  /** Big debris + smoke + shake when a tower falls. */
  towerCollapse(x: number, y: number, opts: { size?: number; color?: string } = {}): void {
    const size = opts.size ?? 40;
    const col = opts.color ?? Palette.smoke;
    this.flashes.push({ x, y, r: size * 1.6, t: 0, dur: 0.2, color: Palette.spellCore });
    this.rings.push({ x, y, r0: size * 0.3, r1: size * 2.4, t: 0, dur: 0.55, color: Palette.crown, width: 5, squash: 0.6, fill: false });
    const debris = this.count(28);
    const palette = [col, Palette.smoke, Palette.iron, Palette.ironLite];
    for (let i = 0; i < debris; i++) {
      const a = rnd(-Math.PI * 0.95, -Math.PI * 0.05), s = rnd(90, 300);
      this.spawn(Kind.Rect, x + rnd(-size, size) * 0.4, y + rnd(-size, size) * 0.2,
        Math.cos(a) * s, Math.sin(a) * s, rnd(0.7, 1.3), rnd(3, 8), rnd(2, 4),
        palette[(Math.random() * palette.length) | 0], rnd(0, TAU), rnd(-12, 12), 700, 0.4);
    }
    const smoke = this.count(16);
    for (let i = 0; i < smoke; i++) {
      this.spawn(Kind.Smoke, x + rnd(-size, size) * 0.6, y + rnd(-size, size) * 0.3,
        rnd(-35, 35), rnd(-70, -15), rnd(0.8, 1.4), rnd(8, 14), rnd(20, 34), Palette.smoke, 0, 0, -10, 1.2, 0.5);
    }
    this.shake(1);
    this.screenFlash(Palette.spellCore, 0.35, 0.18);
  }

  /** Expanding spell blast ring with sparks. */
  shockwave(x: number, y: number, radius = 80, color: string = Palette.spellHot): void {
    this.flashes.push({ x, y, r: radius * 0.6, t: 0, dur: 0.14, color: Palette.spellCore });
    this.rings.push({ x, y, r0: radius * 0.1, r1: radius, t: 0, dur: 0.42, color, width: 6, squash: 1, fill: false });
    this.rings.push({ x, y, r0: radius * 0.05, r1: radius * 0.8, t: 0, dur: 0.3, color, width: 0, squash: 1, fill: true });
    this.rings.push({ x, y, r0: radius * 0.1, r1: radius * 1.15, t: -0.05, dur: 0.5, color: Palette.spellDeep, width: 2, squash: 1, fill: false });
    const c = this.count(22);
    for (let i = 0; i < c; i++) {
      const a = rnd(0, TAU), s = rnd(radius * 1.2, radius * 2.6);
      this.spawn(Kind.Streak, x, y, Math.cos(a) * s, Math.sin(a) * s, rnd(0.2, 0.45), rnd(2, 4), 0, color, 0, 0, 0, 3.5);
    }
    this.shake(0.45);
  }

  /** Confetti burst from a point. */
  confettiBurst(x: number, y: number, amount = 60): void {
    const c = this.count(amount);
    for (let i = 0; i < c; i++) {
      const a = rnd(-Math.PI * 0.95, -Math.PI * 0.05), s = rnd(160, 420);
      this.spawn(Kind.Rect, x, y, Math.cos(a) * s, Math.sin(a) * s, rnd(1.4, 2.4), rnd(4, 7), rnd(4, 7),
        CONFETTI_COLORS[(Math.random() * CONFETTI_COLORS.length) | 0], rnd(0, TAU), rnd(-10, 10), 380, 1.5, 1, rnd(0, TAU));
    }
  }

  /** Win celebration: burst from both lower corners then a few seconds of confetti rain. */
  confetti(width: number, height: number, seconds = 3): void {
    this.confettiW = width;
    this.confettiRain = seconds;
    this.confettiBurst(width * 0.15, height * 0.85, 70);
    this.confettiBurst(width * 0.85, height * 0.85, 70);
  }

  /** Screen shake. strength 0..1 (adds to current trauma). */
  shake(strength = 0.5): void {
    if (!this.shakeEnabled) return;
    this.trauma = Math.min(1, this.trauma + strength);
  }

  /** Full-screen colour flash (drawn by drawOverlay). */
  screenFlash(color: string = Palette.white, alpha = 0.4, dur = 0.15): void {
    this.overlay = { t: 0, dur, color, alpha };
  }

  clear(): void {
    this.n = 0; this.rings.length = 0; this.flashes.length = 0; this.texts.length = 0;
    this.entityFlash.clear(); this.trauma = 0; this.confettiRain = 0; this.overlay.alpha = 0;
  }

  // ------------------------------------------------------------------ frame loop

  update(dt: number): void {
    if (dt > 0.05) dt = 0.05;
    this.time += dt;

    // particles
    const pool = this.pool;
    for (let i = 0; i < this.n; i++) {
      const p = pool[i];
      p.life += dt;
      if (p.life >= p.max) { const last = pool[--this.n]; pool[i] = last; pool[this.n] = p; i--; continue; }
      if (p.drag > 0) { const k = Math.max(0, 1 - p.drag * dt); p.vx *= k; p.vy *= k; }
      p.vy += p.g * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.rot += p.vr * dt;
    }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i]; r.t += dt;
      if (r.t - r.dur >= 0) this.rings.splice(i, 1);
    }
    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const f = this.flashes[i]; f.t += dt;
      if (f.t >= f.dur) this.flashes.splice(i, 1);
    }
    for (let i = this.texts.length - 1; i >= 0; i--) {
      const t = this.texts[i]; t.t += dt; t.y += t.vy * dt; t.vy *= Math.max(0, 1 - 2.2 * dt);
      if (t.t >= t.dur) this.texts.splice(i, 1);
    }
    this.entityFlash.forEach((f, id) => { f.t += dt; if (f.t >= f.dur) this.entityFlash.delete(id); });
    if (this.overlay.alpha > 0) { this.overlay.t += dt; if (this.overlay.t >= this.overlay.dur) this.overlay.alpha = 0; }

    // shake
    if (this.trauma > 0) {
      this.trauma = Math.max(0, this.trauma - dt * 1.9);
      const m = this.trauma * this.trauma * this.maxShake;
      this.shakeX = rnd(-1, 1) * m; this.shakeY = rnd(-1, 1) * m;
    } else { this.shakeX = this.shakeY = 0; }

    // confetti rain
    if (this.confettiRain > 0) {
      this.confettiRain -= dt;
      const per = Math.round(120 * dt * this.quality);
      for (let i = 0; i < per; i++) {
        this.spawn(Kind.Rect, rnd(0, this.confettiW), -10, rnd(-25, 25), rnd(40, 110), rnd(2.5, 4), rnd(4, 7), rnd(4, 7),
          CONFETTI_COLORS[(Math.random() * CONFETTI_COLORS.length) | 0], rnd(0, TAU), rnd(-6, 6), 20, 1.2, 1, rnd(0, TAU));
      }
    }
  }

  /** Call before drawing the world to apply screen shake. Pair with end(). */
  begin(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    if (this.shakeX !== 0 || this.shakeY !== 0) ctx.translate(this.shakeX, this.shakeY);
  }

  end(ctx: CanvasRenderingContext2D): void { ctx.restore(); }

  /** Draw all world-space effects. */
  draw(ctx: CanvasRenderingContext2D): void {
    ctx.save();

    // rings
    for (const r of this.rings) {
      const k = (r.t) / r.dur;
      if (k < 0 || k > 1) continue;
      const e = 1 - (1 - k) * (1 - k);
      const rad = r.r0 + (r.r1 - r.r0) * e;
      ctx.globalAlpha = (1 - k) * (r.fill ? 0.35 : 0.9);
      ctx.beginPath();
      ctx.ellipse(r.x, r.y, rad, rad * r.squash, 0, 0, TAU);
      if (r.fill) { ctx.fillStyle = r.color; ctx.fill(); }
      else { ctx.strokeStyle = r.color; ctx.lineWidth = Math.max(0.5, r.width * (1 - k * 0.7)); ctx.stroke(); }
    }

    // flashes (pale pops; drawn opaque-ish so they register on the light floor)
    for (const f of this.flashes) {
      const k = f.t / f.dur;
      ctx.globalAlpha = 0.9 * (1 - k);
      ctx.fillStyle = f.color;
      ctx.beginPath(); ctx.arc(f.x, f.y, f.r * (0.6 + 0.6 * k), 0, TAU); ctx.fill();
    }

    // particles
    let lastColor = '';
    for (let i = 0; i < this.n; i++) {
      const p = this.pool[i];
      const k = p.life / p.max;
      const size = p.size + (p.size1 - p.size) * k;
      if (p.color !== lastColor) { ctx.fillStyle = p.color; ctx.strokeStyle = p.color; lastColor = p.color; }
      switch (p.kind) {
        case Kind.Dot:
          ctx.globalAlpha = (1 - k) * p.a;
          ctx.fillRect(p.x - size / 2, p.y - size / 2, size, size);
          break;
        case Kind.Streak: {
          ctx.globalAlpha = (1 - k) * p.a;
          ctx.lineWidth = Math.max(1, size * (1 - k));
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x - p.vx * 0.045, p.y - p.vy * 0.045);
          ctx.stroke();
          break;
        }
        case Kind.Smoke:
          ctx.globalAlpha = (1 - k) * (1 - k) * p.a * 0.7;
          ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(0.5, size), 0, TAU); ctx.fill();
          break;
        case Kind.Rect: {
          ctx.globalAlpha = k > 0.75 ? (1 - k) * 4 * p.a : p.a;
          // Rotated quad built by hand: no save/restore/transform per particle.
          const c = Math.cos(p.rot), s = Math.sin(p.rot);
          // flutter squashes one axis so confetti appears to tumble
          const sq = p.flutter ? Math.cos(this.time * 9 + p.flutter) : 1;
          const hw = size / 2, hh = size * 0.3 * sq;
          const ax = c * hw, ay = s * hw, bx = -s * hh, by = c * hh;
          ctx.beginPath();
          ctx.moveTo(p.x - ax - bx, p.y - ay - by);
          ctx.lineTo(p.x + ax - bx, p.y + ay - by);
          ctx.lineTo(p.x + ax + bx, p.y + ay + by);
          ctx.lineTo(p.x - ax + bx, p.y - ay + by);
          ctx.closePath();
          ctx.fill();
          break;
        }
      }
    }
    ctx.restore();

    // floating numbers
    if (this.texts.length) {
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      for (const t of this.texts) {
        const k = t.t / t.dur;
        const pop = k < 0.15 ? 0.6 + (k / 0.15) * 0.6 : 1.2 - Math.min(0.2, (k - 0.15) * 0.4);
        ctx.globalAlpha = k > 0.6 ? 1 - (k - 0.6) / 0.4 : 1;
        ctx.font = canvasFont('ui', Math.round(t.size * pop), Type.weight.numeral);
        ctx.lineWidth = Stroke.uiHeavy;
        ctx.strokeStyle = Stroke.color;
        ctx.strokeText(t.s, t.x, t.y);
        ctx.fillStyle = t.color;
        ctx.fillText(t.s, t.x, t.y);
      }
      ctx.restore();
    }
  }

  /** Screen-space overlay flash. Call after end(); pass your logical canvas size. */
  drawOverlay(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    const o = this.overlay;
    if (o.alpha <= 0) return;
    ctx.save();
    ctx.globalAlpha = o.alpha * (1 - o.t / o.dur);
    ctx.fillStyle = o.color;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }

  // ------------------------------------------------------------------ internals

  private count(base: number): number {
    return Math.max(1, Math.round(base * this.quality));
  }

  private spawn(kind: Kind, x: number, y: number, vx: number, vy: number, life: number,
    size: number, size1: number, color: string, rot: number, vr: number, g: number, drag: number,
    a = 1, flutter = 0): void {
    if (this.n >= this.maxParticles) return;
    const p = this.pool[this.n++];
    p.kind = kind; p.x = x; p.y = y; p.vx = vx; p.vy = vy; p.life = 0; p.max = life;
    p.size = size; p.size1 = size1 || size; p.color = color; p.rot = rot; p.vr = vr;
    p.g = g; p.drag = drag; p.a = a; p.flutter = flutter;
  }
}

export default Fx;
