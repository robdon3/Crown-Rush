import { ARENA_H, ARENA_W, BRIDGES, CARDS, CardId, RIVER_HALF, RIVER_Y } from '../sim/balance';
import { Game, GameEvent, Tower, Unit } from '../sim/game';
import { drawCrown, drawSprite, TEAM, TEAM_DARK } from './art';
import { Fx } from './fx';
import { Palette, Stroke, Type } from './tokens';

export interface Preview {
  card: CardId;
  x: number;
  y: number;
  valid: boolean;
  affordable: boolean;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  color: string;
  grav: number;
  shrink: boolean;
  kind: 'dot' | 'ring' | 'text' | 'square' | 'star' | 'crown';
  text?: string;
  grow?: number;
  rot?: number;
  vr?: number;
}

const rnd = (a: number, b: number) => a + Math.random() * (b - a);

export class Renderer {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  bg: HTMLCanvasElement;
  S = 20;
  dpr = 1;
  game: Game | null = null;
  preview: Preview | null = null;
  holdCard: CardId | null = null;
  parts: Particle[] = [];
  time = 0;
  zoneCache: boolean[] = [];
  zoneCacheKey = '';
  textCount = 0;
  rubble = new Map<number, { x: number; y: number; seeds: number[] }>();
  kingWakeT = new Map<number, number>();
  lastTick = -1;
  hitstop = 0;
  confetti = false;
  fx = new Fx();

  get cs() {
    return this.S / this.dpr;
  }

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.bg = document.createElement('canvas');
  }

  resize(cssW: number) {
    this.dpr = Math.min(2.5, window.devicePixelRatio || 1);
    const cssH = (cssW * ARENA_H) / ARENA_W;
    this.canvas.style.width = cssW + 'px';
    this.canvas.style.height = cssH + 'px';
    this.canvas.width = Math.round(cssW * this.dpr);
    this.canvas.height = Math.round(cssH * this.dpr);
    this.S = this.canvas.width / ARENA_W;
    this.bg.width = this.canvas.width;
    this.bg.height = this.canvas.height;
    this.drawBackground();
  }

  reset(game: Game) {
    this.game = game;
    this.parts.length = 0;
    this.fx.clear();
    this.rubble.clear();
    this.kingWakeT.clear();
    this.preview = null;
    this.holdCard = null;
    this.hitstop = 0;
    this.confetti = false;
  }

  private drawBackground() {
    const c = this.bg.getContext('2d')!;
    const S = this.S;
    /* Low-saturation analogous floor — generous, uncluttered lane feel */
    for (let y = 0; y < ARENA_H; y++) {
      for (let x = 0; x < ARENA_W; x++) {
        const alt = (x + y) % 2 === 0;
        c.fillStyle = alt ? Palette.floorA : Palette.floorB;
        c.fillRect(x * S, y * S, S + 1, S + 1);
      }
    }
    c.fillStyle = Palette.floorEnemyTint;
    c.fillRect(0, 0, ARENA_W * S, (RIVER_Y - RIVER_HALF) * S);
    c.fillStyle = Palette.floorPlayerTint;
    c.fillRect(0, (RIVER_Y + RIVER_HALF) * S, ARENA_W * S, ARENA_H * S);
    /* Soft lane paths — repetition without clutter */
    for (const bx of BRIDGES) {
      c.fillStyle = Palette.path;
      c.beginPath();
      c.roundRect((bx - 1.5) * S, 3.5 * S, 3 * S, (ARENA_H - 7) * S, S * 0.6);
      c.fill();
      c.fillStyle = Palette.pathDark;
      for (let y = 4; y < ARENA_H - 4; y += 2) c.fillRect((bx - 1.2) * S, y * S, 2.4 * S, S * 0.25);
    }
    c.fillStyle = Palette.path;
    c.beginPath();
    c.roundRect(5.5 * S, 3 * S, 7 * S, 2.8 * S, S * 0.6);
    c.roundRect(5.5 * S, (ARENA_H - 5.8) * S, 7 * S, 2.8 * S, S * 0.6);
    c.fill();
    const rtop = (RIVER_Y - RIVER_HALF) * S;
    const rh = RIVER_HALF * 2 * S;
    c.fillStyle = Palette.bank;
    c.fillRect(0, rtop - S * 0.28, ARENA_W * S, rh + S * 0.56);
    const g = c.createLinearGradient(0, rtop, 0, rtop + rh);
    g.addColorStop(0, Palette.riverTop);
    g.addColorStop(1, Palette.riverBot);
    c.fillStyle = g;
    c.fillRect(0, rtop, ARENA_W * S, rh);
    c.fillStyle = Palette.riverFoam;
    for (let i = 0; i < 40; i++) {
      c.fillRect(((i * 7.31) % ARENA_W) * S, rtop + (((i * 3.7) % 1.8) + 0.1) * S, S * 1.2, S * 0.08);
    }
    for (const bx of BRIDGES) {
      c.fillStyle = Palette.bridge;
      c.fillRect((bx - 1.5) * S, rtop - S * 0.35, 3 * S, rh + S * 0.7);
      c.strokeStyle = Palette.bridgeDark;
      c.lineWidth = Math.max(1, S * Stroke.hair);
      for (let i = 0; i < 8; i++) {
        const y = rtop - S * 0.35 + ((rh + S * 0.7) * (i + 0.5)) / 8;
        c.beginPath();
        c.moveTo((bx - 1.5) * S, y);
        c.lineTo((bx + 1.5) * S, y);
        c.stroke();
      }
      c.fillStyle = Palette.bridgeDark;
      c.fillRect((bx - 1.62) * S, rtop - S * 0.35, S * 0.18, rh + S * 0.7);
      c.fillRect((bx + 1.44) * S, rtop - S * 0.35, S * 0.18, rh + S * 0.7);
    }
    const tree = (x: number, y: number) => {
      c.fillStyle = 'rgba(0,0,0,0.16)';
      c.beginPath();
      c.ellipse(x * S, (y + 0.35) * S, 0.55 * S, 0.25 * S, 0, 0, 7);
      c.fill();
      c.fillStyle = Palette.trunk;
      c.fillRect((x - 0.1) * S, (y - 0.05) * S, 0.2 * S, 0.45 * S);
      c.fillStyle = Palette.canopy;
      c.beginPath();
      c.arc(x * S, (y - 0.3) * S, 0.5 * S, 0, 7);
      c.fill();
      c.fillStyle = Palette.canopyLite;
      c.beginPath();
      c.arc((x - 0.12) * S, (y - 0.42) * S, 0.3 * S, 0, 7);
      c.fill();
    };
    for (const y of [8.5, 12.5, 19.5, 23.5]) {
      tree(0.35, y);
      tree(17.65, y);
    }
    c.strokeStyle = Palette.border;
    c.lineWidth = S * Stroke.base;
    c.strokeRect(0, 0, ARENA_W * S, ARENA_H * S);
  }

  onEvent(e: GameEvent) {
    switch (e.type) {
      case 'deploy': {
        if (e.card === 'fireball') break;
        for (const u of e.units) {
          if (e.units.length > 3 && u !== e.units[0]) continue;
          this.fx.deploy(u.x * this.cs, (u.y + 0.3) * this.cs, { radius: (e.units.length > 3 ? 1.6 : 0.9 + u.r) * this.cs });
        }
        break;
      }
      case 'attack': {
        if (e.ranged && e.src.kind === 'unit') {
          const u = e.src as Unit;
          this.dot(u.x, u.y, 0, 0, 0.12, 0.35, '#fff3b0', 0);
        }
        break;
      }
      case 'hit': {
        const t = e.target;
        const isTower = t.kind === 'tower';
        const mine = t.side === 0;
        if (this.fx.textCount < 24 && (isTower || e.dmg >= 30)) {
          const col = isTower ? Palette.crown : mine ? Palette.teamEnemyLite : Palette.white;
          this.fx.damage(e.x * this.cs, (e.y - t.r - 0.2) * this.cs, e.dmg, { color: col, crit: e.dmg >= 150 });
        }
        this.fx.hit(e.x * this.cs, e.y * this.cs, isTower ? Palette.bone : Palette.crownLite);
        if (isTower) this.fx.shake(0.12);
        break;
      }
      case 'death': {
        const u = e.unit;
        const big = u.r > 0.7;
        const n = big ? 22 : 8;
        for (let i = 0; i < n; i++)
          this.dot(u.x, u.y, rnd(-3, 3) * (big ? 1.5 : 1), rnd(-4, 0.5), rnd(0.35, 0.8), rnd(0.15, 0.4) * (big ? 1.6 : 1), i % 2 ? Palette.paper : u.side === 0 ? Palette.teamPlayerLite : Palette.teamEnemyLite, 7);
        this.ring(u.x, u.y, 0.2, 1.2 + u.r, 0.4, 'rgba(255,255,255,0.7)');
        if (big) this.fx.shake(0.15);
        break;
      }
      case 'tower': {
        const t = e.tower;
        this.fx.towerCollapse(t.x * this.cs, t.y * this.cs, { size: t.r * this.cs * (t.king ? 1.6 : 1.3) });
        this.fx.shake(t.king ? 1 : 0.7);
        this.hitstop = t.king ? 0.45 : 0.22;
        const seeds = Array.from({ length: 7 }, () => Math.random());
        this.rubble.set(t.id, { x: t.x, y: t.y, seeds });
        const crownSide = t.side === 0 ? 1 : 0;
        const cy = t.y + (t.side === 0 ? -2.2 : 2.2);
        this.parts.push({
          x: t.x,
          y: cy,
          vx: 0,
          vy: -1.2,
          life: 1.8,
          max: 1.8,
          size: t.king ? 2.3 : 1.7,
          color: crownSide === 0 ? Palette.crown : Palette.defeat,
          grav: 0,
          shrink: false,
          kind: 'crown',
        });
        break;
      }
      case 'kingWake': {
        const t = e.tower;
        this.kingWakeT.set(t.id, 0.9);
        this.ring(t.x, t.y, 1, 4, 0.7, 'rgba(255,224,120,0.95)');
        this.text('!', t.x, t.y - 2.6, Palette.crown, 1.8, 1.0);
        break;
      }
      case 'spell': {
        const c = CARDS[e.card];
        if (c.kind === 'spell') {
          for (let i = 0; i < 40; i++) {
            const a = Math.random() * Math.PI * 2;
            const sp = rnd(1, 7) * (e.radius / 2.4);
            this.dot(e.x, e.y, Math.cos(a) * sp, Math.sin(a) * sp * 0.8 - 1.5, rnd(0.3, 0.8), rnd(0.2, 0.5), [Palette.spellCore, Palette.spell, Palette.spellHot, '#C43818'][i % 4], 4);
          }
          this.fx.shockwave(e.x * this.cs, e.y * this.cs, e.radius * this.cs * 1.2, Palette.spell);
        } else {
          for (let i = 0; i < 8; i++) this.dot(e.x, e.y, rnd(-3, 3), rnd(-3, 1), rnd(0.2, 0.45), rnd(0.15, 0.3), i % 2 ? Palette.spell : Palette.metal, 4);
          this.ring(e.x, e.y, 0.2, e.radius + 0.2, 0.3, 'rgba(255,190,90,0.8)');
        }
        break;
      }
      case 'end': {
        if (e.winner === 0) this.fx.confetti(this.canvas.width / this.dpr, this.canvas.height / this.dpr, 4);
        break;
      }
    }
  }

  dot(x: number, y: number, vx: number, vy: number, life: number, size: number, color: string, grav: number, shrink = true, square = false) {
    if (this.parts.length > 600) return;
    this.parts.push({ x, y, vx, vy, life, max: life, size, color, grav, shrink, kind: square ? 'square' : 'dot', rot: Math.random() * 6, vr: rnd(-8, 8) });
  }
  ring(x: number, y: number, r0: number, r1: number, life: number, color: string) {
    this.parts.push({ x, y, vx: 0, vy: 0, life, max: life, size: r0, grow: r1 - r0, color, grav: 0, shrink: false, kind: 'ring' });
  }
  text(s: string, x: number, y: number, color: string, size: number, life: number) {
    this.textCount++;
    this.parts.push({ x, y, vx: rnd(-0.3, 0.3), vy: -2.2, life, max: life, size, color, grav: 3.5, shrink: false, kind: 'text', text: s });
  }

  update(dt: number) {
    this.time += dt;
    this.fx.update(dt);
    let texts = 0;
    for (const p of this.parts) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += p.grav * dt;
      if (p.rot !== undefined && p.vr) p.rot += p.vr * dt;
      if (p.kind === 'text') texts++;
    }
    this.textCount = texts;
    this.parts = this.parts.filter((p) => p.life > 0);
    for (const [k, v] of this.kingWakeT) {
      if (v - dt <= 0) this.kingWakeT.delete(k);
      else this.kingWakeT.set(k, v - dt);
    }
  }

  private zone(side: 0, card: CardId) {
    const g = this.game!;
    const key = card + ':' + g.towers.filter((t) => t.dead).length;
    if (key !== this.zoneCacheKey) {
      this.zoneCacheKey = key;
      this.zoneCache = [];
      for (let y = 0; y < ARENA_H; y++) for (let x = 0; x < ARENA_W; x++) this.zoneCache.push(g.canDeploy(side, x + 0.5, y + 0.5, card));
    }
    return this.zoneCache;
  }

  draw(alpha: number) {
    const g = this.game;
    const ctx = this.ctx;
    const S = this.S;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.fx.begin(ctx);
    ctx.scale(1 / this.dpr, 1 / this.dpr);
    ctx.drawImage(this.bg, 0, 0);
    this.drawWater();
    if (!g) {
      ctx.scale(this.dpr, this.dpr);
      this.fx.end(ctx);
      return;
    }
    ctx.save();
    ctx.scale(S, S);
    if (this.holdCard) this.drawZone(this.holdCard);
    for (const t of g.towers) this.drawTower(t);
    const list = g.units.slice().sort((a, b) => (a.flying === b.flying ? a.y - b.y : a.flying ? 1 : -1));
    for (const u of list) this.drawUnit(u, alpha);
    this.drawProjectiles(alpha);
    this.drawSpells();
    if (this.preview) this.drawPreview();
    this.drawParts();
    for (const t of g.towers) this.drawTowerBar(t);
    ctx.restore();
    ctx.scale(this.dpr, this.dpr);
    this.fx.draw(ctx);
    this.fx.end(ctx);
    this.fx.drawOverlay(ctx, this.canvas.width / this.dpr, this.canvas.height / this.dpr);
  }

  private drawWater() {
    const ctx = this.ctx;
    const S = this.S;
    const rtop = (RIVER_Y - RIVER_HALF) * S;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, rtop, ARENA_W * S, RIVER_HALF * 2 * S);
    ctx.clip();
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = S * 0.09;
    for (let i = 0; i < 6; i++) {
      const y = rtop + (0.3 + i * 0.32) * S;
      ctx.beginPath();
      for (let x = 0; x <= ARENA_W * S; x += S * 0.5) {
        const yy = y + Math.sin(x / S * 1.3 + this.time * 2 + i) * S * 0.07;
        if (x === 0) ctx.moveTo(x, yy);
        else ctx.lineTo(x, yy);
      }
      ctx.stroke();
    }
    ctx.restore();
    ctx.fillStyle = '#9a6b3c';
    for (const bx of BRIDGES) {
      ctx.fillStyle = 'rgba(0,0,0,0)';
      ctx.fillRect((bx - 1.5) * S, rtop, 3 * S, 0);
    }
  }

  private drawZone(id: CardId) {
    const ctx = this.ctx;
    const card = CARDS[id];
    if (card.kind === 'spell') return;
    const z = this.zone(0, id);
    const pulse = 0.2 + Math.sin(this.time * 5) * 0.05;
    ctx.fillStyle = `rgba(255,255,255,${pulse})`;
    for (let y = 0; y < ARENA_H; y++) {
      for (let x = 0; x < ARENA_W; x++) if (z[y * ARENA_W + x]) ctx.fillRect(x + 0.03, y + 0.03, 0.94, 0.94);
    }
    ctx.fillStyle = 'rgba(20,10,30,0.3)';
    for (let y = 0; y < ARENA_H; y++) {
      for (let x = 0; x < ARENA_W; x++) if (!z[y * ARENA_W + x]) ctx.fillRect(x, y, 1.01, 1.01);
    }
  }

  private drawTower(t: Tower) {
    const ctx = this.ctx;
    const x = t.x;
    const y = t.y;
    if (t.dead) {
      const r = this.rubble.get(t.id);
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.beginPath();
      ctx.ellipse(x, y + 0.2, t.r * 0.95, t.r * 0.7, 0, 0, 7);
      ctx.fill();
      const seeds = r?.seeds ?? [0.1, 0.5, 0.9, 0.3, 0.7, 0.2, 0.6];
      seeds.forEach((s, i) => {
        const a = s * 6.28 + i;
        ctx.fillStyle = ['#7a756a', '#a29b8a', '#5f5b52'][i % 3];
        ctx.beginPath();
        ctx.arc(x + Math.cos(a) * t.r * 0.6 * s, y + Math.sin(a) * t.r * 0.45 + 0.1, 0.25 + s * 0.3, 0, 7);
        ctx.fill();
      });
      return;
    }
    const flash = t.flash > 0 ? Math.min(1, t.flash * 8) : 0;
    const recoil = t.recoil > 0 ? t.recoil * 1.5 : 0;
    const col = TEAM[t.side];
    const dark = TEAM_DARK[t.side];
    ctx.save();
    ctx.translate(x, y + t.r * 0.6);
    ctx.scale(0.86, 0.86);
    ctx.translate(0, -t.r * 0.6);
    ctx.fillStyle = Palette.shadow;
    ctx.beginPath();
    ctx.ellipse(0.1, t.r * 0.55, t.r * 1.1, t.r * 0.6, 0, 0, 7);
    ctx.fill();
    ctx.lineJoin = 'round';
    ctx.lineWidth = Stroke.base;
    ctx.strokeStyle = Palette.ink;
    const w = t.r * 1.5;
    ctx.fillStyle = Palette.stoneLo;
    ctx.beginPath();
    ctx.roundRect(-w / 1.5, -t.r * 0.35, (w / 1.5) * 2, t.r * 1.35, 0.25);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = Palette.stone;
    ctx.fillRect(-w / 1.5 + 0.1, -t.r * 0.35 + 0.1, (w / 1.5) * 2 - 0.2, 0.18);
    ctx.fillStyle = dark;
    ctx.fillRect(-0.4, 0.15, 0.8, t.r * 0.8);
    ctx.fillStyle = col;
    ctx.fillRect(-0.28, 0.15, 0.56, t.r * 0.8);
    const tw = t.r * 0.78;
    ctx.fillStyle = Palette.stoneHi;
    ctx.beginPath();
    ctx.roundRect(-tw, -t.r * 1.15, tw * 2, t.r * 0.95, 0.2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = Palette.stone;
    for (let i = -1; i <= 1; i++) {
      ctx.fillRect(i * tw * 0.7 - 0.18, -t.r * 1.35, 0.36, 0.28);
    }
    if (t.king) {
      ctx.fillStyle = Palette.crown;
      ctx.beginPath();
      ctx.roundRect(-tw * 0.6, -t.r * 1.7, tw * 1.2, 0.8, 0.2);
      ctx.fill();
      ctx.stroke();
      drawCrown(ctx, 0, -t.r * 2.0 - Math.sin(this.time * 3) * 0.05, 0.6, Palette.crown);
      if (!t.active) {
        ctx.fillStyle = Palette.ink;
        ctx.font = `700 0.7px ${Type.ui}`;
        ctx.textAlign = 'center';
        ctx.fillText('z', tw * 0.9, -t.r * 1.5 + Math.sin(this.time * 2) * 0.1);
        ctx.fillText('z', tw * 1.3, -t.r * 1.9 + Math.sin(this.time * 2 + 1) * 0.1);
      }
    } else {
      ctx.fillStyle = dark;
      ctx.beginPath();
      ctx.moveTo(-tw * 1.0, -t.r * 1.15);
      ctx.lineTo(0, -t.r * 1.9);
      ctx.lineTo(tw * 1.0, -t.r * 1.15);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(-tw * 0.55, -t.r * 1.15);
      ctx.lineTo(0, -t.r * 1.9);
      ctx.lineTo(tw * 0.55, -t.r * 1.15);
      ctx.fill();
    }
    const tgt = t.target;
    const ang = tgt ? Math.atan2(tgt.y - t.y, tgt.x - t.x) : t.side === 0 ? -Math.PI / 2 : Math.PI / 2;
    ctx.fillStyle = Palette.metal;
    ctx.save();
    ctx.translate(0, -t.r * 0.7);
    ctx.rotate(ang);
    ctx.fillRect(0.1 - recoil, -0.18, t.r * 0.8, 0.36);
    ctx.restore();
    const wk = this.kingWakeT.get(t.id);
    if (wk) {
      ctx.globalAlpha = Math.min(1, wk);
      ctx.fillStyle = 'rgba(255,230,140,0.5)';
      ctx.beginPath();
      ctx.arc(0, -t.r * 0.5, t.r * 1.3, 0, 7);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    if (flash > 0) {
      ctx.globalAlpha = flash * 0.7;
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.roundRect(-w / 1.5, -t.r * 1.9, (w / 1.5) * 2, t.r * 2.9, 0.3);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }

  private drawTowerBar(t: Tower) {
    if (t.dead) return;
    const ctx = this.ctx;
    const w = t.king ? 2.9 : 2.5;
    const h = 0.55;
    const x = t.x - w / 2;
    const yy = t.y + t.r * 1.0 + 0.3;
    ctx.fillStyle = 'rgba(15,20,35,0.75)';
    ctx.beginPath();
    ctx.roundRect(x - 0.08, yy - 0.08, w + 0.16, h + 0.16, 0.2);
    ctx.fill();
    const f = Math.max(0, t.hp / t.maxHp);
    ctx.fillStyle = TEAM[t.side];
    ctx.beginPath();
    ctx.roundRect(x, yy, w * f, h, 0.15);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    ctx.fillRect(x, yy, w * f, h * 0.35);
    ctx.fillStyle = '#fff';
    ctx.font = `800 0.52px ${Type.ui}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.strokeStyle = 'rgba(0,0,0,0.7)';
    ctx.lineWidth = Stroke.medium;
    const txt = String(Math.ceil(t.hp));
    ctx.strokeText(txt, t.x, yy + h / 2 + 0.03);
    ctx.fillText(txt, t.x, yy + h / 2 + 0.03);
    ctx.textBaseline = 'alphabetic';
  }

  private drawUnit(u: Unit, a: number) {
    const ctx = this.ctx;
    const x = u.px + (u.x - u.px) * a;
    const y = u.py + (u.y - u.py) * a;
    const moving = Math.hypot(u.x - u.px, u.y - u.py) > 0.002;
    const deploying = u.deployT > 0;
    const k = deploying ? 1 - u.deployT / u.deployT0 : 1;
    const pop = deploying ? 0.5 + 0.5 * Math.min(1, k * 2) + Math.sin(k * Math.PI) * 0.15 : 1;
    const vis = u.card === 'bones' || u.card === 'rats' ? 1.35 : 1.15;
    const rad = u.r * this.S;
    const lunge = u.lungeT > 0 ? Math.sin((u.lungeT / 0.18) * Math.PI) : 0;
    const tgt = u.target;
    const aim = tgt ? Math.atan2(tgt.y - u.y, tgt.x - u.x) : u.side === 0 ? -Math.PI / 2 : Math.PI / 2;
    ctx.save();
    ctx.scale(1 / this.S, 1 / this.S);
    const decay = u.building ? Math.max(0, u.hp / u.maxHp) : 1;
    drawSprite(ctx, u.card, x * this.S, y * this.S, rad * vis * pop, {
      team: u.side,
      t: u.age + u.seed * 10,
      face: u.facing,
      lunge,
      lx: u.lungeX,
      ly: u.lungeY,
      flash: u.flash,
      moving,
      aim,
      alpha: deploying ? 0.55 + k * 0.45 : 1,
    });
    ctx.restore();
    if (deploying) {
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = 0.14;
      ctx.beginPath();
      ctx.arc(x, y - (u.flying ? u.r * 1.1 : 0), u.r * 1.5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k);
      ctx.stroke();
    }
    if (u.hp < u.maxHp || u.building) {
      const w = Math.max(1.0, u.r * 2.2);
      const by = y - u.r * 1.4 - (u.flying ? u.r * 1.0 : 0) - 0.35;
      ctx.fillStyle = 'rgba(15,20,35,0.8)';
      ctx.beginPath();
      ctx.roundRect(x - w / 2 - 0.05, by - 0.05, w + 0.1, 0.3, 0.1);
      ctx.fill();
      ctx.fillStyle = TEAM[u.side];
      ctx.beginPath();
      ctx.roundRect(x - w / 2, by, w * Math.max(0, u.hp / u.maxHp), 0.2, 0.08);
      ctx.fill();
    }
    void decay;
  }

  private drawProjectiles(a: number) {
    const ctx = this.ctx;
    for (const p of this.game!.projectiles) {
      const x = p.px + (p.x - p.px) * a;
      const y = p.py + (p.y - p.py) * a;
      const dx = p.x - p.px;
      const dy = p.y - p.py;
      const ang = Math.atan2(dy, dx);
      ctx.save();
      ctx.translate(x, y);
      if (p.style === 'arrow') {
        ctx.rotate(ang);
        ctx.strokeStyle = '#f5f1e0';
        ctx.lineWidth = 0.1;
        ctx.beginPath();
        ctx.moveTo(-0.6, 0);
        ctx.lineTo(0.2, 0);
        ctx.stroke();
        ctx.fillStyle = '#dfe6f3';
        ctx.beginPath();
        ctx.moveTo(0.4, 0);
        ctx.lineTo(0.1, -0.12);
        ctx.lineTo(0.1, 0.12);
        ctx.fill();
      } else if (p.style === 'fire') {
        const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 0.55);
        g.addColorStop(0, Palette.spellCore);
        g.addColorStop(0.5, Palette.spell);
        g.addColorStop(1, 'rgba(224,90,40,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, 0.55, 0, 7);
        ctx.fill();
        if (Math.random() < 0.6) this.dot(x, y, rnd(-0.5, 0.5), rnd(-0.5, 0.5), 0.3, 0.2, Palette.spell, 0);
      } else if (p.style === 'bomb') {
        const lift = Math.sin(Math.min(1, Math.hypot(p.tx - x, p.ty - y) / 4) * Math.PI) * 0.8;
        ctx.translate(0, -lift);
        ctx.fillStyle = Palette.ink;
        ctx.beginPath();
        ctx.arc(0, 0, 0.3, 0, 7);
        ctx.fill();
        ctx.fillStyle = Palette.crown;
        ctx.beginPath();
        ctx.arc(0.12, -0.3, 0.1, 0, 7);
        ctx.fill();
      } else {
        ctx.fillStyle = p.card === 'tower' ? Palette.crownLite : Palette.metal;
        ctx.strokeStyle = Palette.ink;
        ctx.lineWidth = Stroke.hair;
        ctx.beginPath();
        ctx.arc(0, 0, p.card === 'tower' ? 0.2 : 0.28, 0, 7);
        ctx.fill();
        if (p.card !== 'tower') ctx.stroke();
      }
      ctx.restore();
    }
  }

  private drawSpells() {
    const ctx = this.ctx;
    for (const s of this.game!.spells) {
      const k = 1 - s.t / s.t0;
      const def = CARDS[s.card].spell!;
      ctx.strokeStyle = 'rgba(224,90,40,0.9)';
      ctx.lineWidth = Stroke.medium;
      ctx.setLineDash([0.4, 0.3]);
      ctx.beginPath();
      ctx.arc(s.x, s.y, def.radius * (1.1 - k * 0.1), 0, 7);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = `rgba(224,90,40,${0.1 + k * 0.2})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, def.radius, 0, 7);
      ctx.fill();
      const x = s.sx + (s.x - s.sx) * k;
      const y = s.sy + (s.y - s.sy) * k - Math.sin(k * Math.PI) * 5;
      const sc = 0.5 + k * 0.4;
      ctx.save();
      ctx.scale(1 / this.S, 1 / this.S);
      drawSprite(ctx, 'fireball', x * this.S, y * this.S, this.S * sc, { team: 0, t: this.time, face: 1, noShadow: true, noRing: true });
      ctx.restore();
      this.dot(x, y, rnd(-0.6, 0.6), rnd(-0.6, 0.6), 0.35, 0.3, Palette.spell, 0);
    }
  }

  private drawPreview() {
    const p = this.preview!;
    const ctx = this.ctx;
    const c = CARDS[p.card];
    const ok = p.valid && p.affordable;
    const tint = ok ? 'rgba(120,255,160,0.9)' : 'rgba(255,90,90,0.9)';
    if (c.kind === 'spell') {
      const r = c.spell!.radius;
      ctx.fillStyle = ok ? 'rgba(255,140,60,0.25)' : 'rgba(255,60,60,0.2)';
      ctx.strokeStyle = tint;
      ctx.lineWidth = 0.14;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, 7);
      ctx.fill();
      ctx.setLineDash([0.45, 0.3]);
      ctx.stroke();
      ctx.setLineDash([]);
      return;
    }
    const d = c.unit!;
    const pulse = 1 + Math.sin(this.time * 8) * 0.03;
    ctx.fillStyle = ok ? 'rgba(120,255,160,0.28)' : 'rgba(255,90,90,0.3)';
    ctx.strokeStyle = tint;
    ctx.lineWidth = 0.1;
    ctx.fillRect(Math.floor(p.x) + 0.04, Math.floor(p.y) + 0.04, 0.92, 0.92);
    if (d.range > 1) {
      ctx.setLineDash([0.3, 0.25]);
      ctx.beginPath();
      ctx.arc(p.x, p.y, d.range + d.radius, 0, 7);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.save();
    ctx.scale(1 / this.S, 1 / this.S);
    const n = c.count;
    for (let i = 0; i < n; i++) {
      let ox = 0;
      let oy = 0;
      if (n === 2) ox = i === 0 ? -c.spread / 2 : c.spread / 2;
      else if (n > 2) {
        const cols = Math.ceil(Math.sqrt(n));
        const step = c.spread / Math.max(1, cols - 1);
        ox = ((i % cols) - (cols - 1) / 2) * step;
        oy = (Math.floor(i / cols) - (Math.ceil(n / cols) - 1) / 2) * step;
      }
      drawSprite(ctx, p.card, (p.x + ox) * this.S, (p.y + oy) * this.S, d.radius * this.S * 1.15 * pulse, { team: 0, t: this.time, face: 1, alpha: ok ? 0.8 : 0.45, noShadow: false });
    }
    ctx.restore();
  }

  private drawParts() {
    const ctx = this.ctx;
    for (const p of this.parts) {
      const k = p.life / p.max;
      if (p.kind === 'dot' || p.kind === 'square') {
        const s = p.size * (p.shrink ? k : 1);
        ctx.fillStyle = p.color;
        if (p.kind === 'dot') {
          ctx.beginPath();
          ctx.arc(p.x, p.y, s, 0, 7);
          ctx.fill();
        } else {
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot ?? 0);
          ctx.fillRect(-s / 2, -s / 2, s, s * 0.6);
          ctx.restore();
        }
      } else if (p.kind === 'ring') {
        const r = p.size + (p.grow ?? 0) * (1 - k);
        ctx.strokeStyle = p.color;
        ctx.globalAlpha = k;
        ctx.lineWidth = 0.18 * k + 0.04;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, 7);
        ctx.stroke();
        ctx.globalAlpha = 1;
      } else if (p.kind === 'text') {
        ctx.globalAlpha = Math.min(1, k * 2.2);
        const pop = 1 + Math.max(0, k - 0.8) * 3;
        ctx.font = `800 ${p.size * pop}px ${Type.ui}`;
        ctx.textAlign = 'center';
        ctx.lineWidth = 0.14;
        ctx.strokeStyle = 'rgba(20,20,40,0.9)';
        ctx.strokeText(p.text!, p.x, p.y);
        ctx.fillStyle = p.color;
        ctx.fillText(p.text!, p.x, p.y);
        ctx.globalAlpha = 1;
      } else if (p.kind === 'crown') {
        const e = 1 - k;
        const sc = p.size * (e < 0.15 ? e / 0.15 * 1.4 : 1.4 - Math.min(0.4, (e - 0.15) * 2));
        ctx.globalAlpha = Math.min(1, k * 2);
        drawCrown(ctx, p.x, p.y, sc, p.color);
        ctx.globalAlpha = 1;
      }
    }
  }
}
