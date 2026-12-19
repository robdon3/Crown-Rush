/**
 * Arena renderer.
 *
 * One rule separates the board from the pieces: anything you can fight with or
 * against carries the ink contour (units, towers, projectiles); scenery never
 * does. The floor stays one quiet value so both teams sit clear of it.
 */
import { ARENA_H, ARENA_W, BRIDGES, BRIDGE_HALF, CARDS, CardId, RIVER_HALF, RIVER_Y } from '../sim/balance';
import { Game, GameEvent, Tower, Unit } from '../sim/game';
import { drawCrown, drawRubble, drawSprite, drawTower, drawnRadius, spriteTop } from './art';
import { Fx } from './fx';
import { Palette, Scale, Stroke, TEAM, TEAM_BAR, TEAM_DARK, TEAM_STONE, Type, alpha, canvasFont } from './tokens';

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
  kind: 'dot' | 'ring' | 'text' | 'crown';
  text?: string;
  grow?: number;
  /** crown only: true = gold foil (the player's), false = flat team colour */
  foil?: boolean;
}

const TAU = Math.PI * 2;
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const RUBBLE_SEEDS = [0.1, 0.5, 0.9, 0.3, 0.7, 0.2, 0.6];
/** Bridge decks overhang the banks by this much, in tiles. */
const BRIDGE_LIP = 0.42;
const BANK = 0.3;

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

  /* ---------------------------------------------------------------- board */

  /** The static board: floor, lanes, banks, river bed, bridges, shrubs. Drawn once per resize. */
  private drawBackground() {
    const c = this.bg.getContext('2d')!;
    const S = this.S;
    const W = ARENA_W * S;
    const H = ARENA_H * S;
    const hair = Math.max(1, S * Stroke.hair);
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.lineCap = 'butt';

    /* Floor: one value edge to edge. */
    c.fillStyle = Palette.floor;
    c.fillRect(0, 0, W, H);

    /* Texture, kept to a whisper: a fixed scatter of flecks one step darker than the floor. */
    let seed = 20250;
    const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    c.fillStyle = Palette.floorSpeck;
    for (let i = 0; i < 220; i++) {
      const x = rand() * ARENA_W;
      const y = rand() * ARENA_H;
      const r = 0.025 + rand() * 0.035;
      c.beginPath();
      c.ellipse(x * S, y * S, r * S * 1.7, r * S, 0, 0, TAU);
      c.fill();
    }

    /* Tile seams — the deployment grid, visible when you look for it. */
    c.strokeStyle = Palette.floorSeam;
    c.lineWidth = hair;
    c.beginPath();
    for (let x = 1; x < ARENA_W; x++) {
      c.moveTo(x * S, 0);
      c.lineTo(x * S, H);
    }
    for (let y = 1; y < ARENA_H; y++) {
      c.moveTo(0, y * S);
      c.lineTo(W, y * S);
    }
    c.stroke();

    /* Paved lanes and the two king's courts, one continuous shape per board. */
    const road = new Path2D();
    for (const bx of BRIDGES) road.roundRect((bx - BRIDGE_HALF) * S, 3 * S, BRIDGE_HALF * 2 * S, (ARENA_H - 6) * S, S * 0.4);
    road.roundRect(2 * S, 3 * S, 14 * S, 2 * S, S * 0.4);
    road.roundRect(2 * S, (ARENA_H - 5) * S, 14 * S, 2 * S, S * 0.4);
    c.fillStyle = Palette.lane;
    c.fill(road);
    c.save();
    c.clip(road);
    c.strokeStyle = Palette.laneSeam;
    c.lineWidth = hair;
    c.beginPath();
    for (let y = 3; y <= ARENA_H - 3; y++) {
      /* running bond: joints step half a paver on alternate courses */
      c.moveTo(2 * S, y * S);
      c.lineTo(16 * S, y * S);
      for (let x = 2 + (y % 2 ? 0.75 : 0); x < 16; x += 1.5) {
        c.moveTo(x * S, y * S);
        c.lineTo(x * S, (y + 1) * S);
      }
    }
    c.stroke();
    c.restore();

    /* River: pale banks, a mid-value channel, and a shadow under the near bank so the water sits below the board. */
    const rtop = (RIVER_Y - RIVER_HALF) * S;
    const rh = RIVER_HALF * 2 * S;
    c.fillStyle = Palette.bank;
    c.fillRect(0, rtop - BANK * S, W, rh + BANK * 2 * S);
    c.fillStyle = Palette.bankShade;
    c.fillRect(0, rtop - BANK * S - hair, W, hair);
    c.fillRect(0, rtop + rh + BANK * S, W, hair);
    const g = c.createLinearGradient(0, rtop, 0, rtop + rh);
    g.addColorStop(0, Palette.riverTop);
    g.addColorStop(1, Palette.riverBot);
    c.fillStyle = g;
    c.fillRect(0, rtop, W, rh);
    c.fillStyle = alpha(Palette.ink, 0.2);
    c.fillRect(0, rtop, W, S * 0.14);
    c.fillStyle = Palette.bankShade;
    c.fillRect(0, rtop + rh - hair, W, hair);

    /* Bridges: the same pavers as the lanes, lifted a value step and railed. */
    for (const bx of BRIDGES) {
      const x0 = (bx - BRIDGE_HALF) * S;
      const y0 = rtop - BRIDGE_LIP * S;
      const bw = BRIDGE_HALF * 2 * S;
      const bh = rh + BRIDGE_LIP * 2 * S;
      c.fillStyle = alpha(Palette.ink, 0.22);
      c.fillRect(x0 + S * 0.22, rtop, bw, rh);
      c.fillStyle = Palette.bridge;
      c.fillRect(x0, y0, bw, bh);
      c.strokeStyle = Palette.bridgeJoint;
      c.lineWidth = hair;
      c.beginPath();
      for (let i = 1; i < 6; i++) {
        const y = y0 + (bh * i) / 6;
        c.moveTo(x0, y);
        c.lineTo(x0 + bw, y);
        for (let x = i % 2 ? 0.75 : 1.5; x < BRIDGE_HALF * 2; x += 1.5) {
          c.moveTo(x0 + x * S, y);
          c.lineTo(x0 + x * S, y + bh / 6);
        }
      }
      c.stroke();
      const rail = S * 0.2;
      c.fillStyle = Palette.parapet;
      c.fillRect(x0 - rail * 0.5, y0, rail, bh);
      c.fillRect(x0 + bw - rail * 0.5, y0, rail, bh);
      c.fillStyle = Palette.bridge;
      for (const px of [x0, x0 + bw]) {
        for (const py of [y0, y0 + bh]) {
          c.beginPath();
          c.roundRect(px - S * 0.2, py - S * 0.2, S * 0.4, S * 0.4, S * 0.08);
          c.fill();
          c.strokeStyle = Palette.parapet;
          c.lineWidth = hair * 1.5;
          c.stroke();
        }
      }
    }

    /* Shrubs along both touchlines, wholly inside the board. */
    const shrub = (x: number, y: number) => {
      c.fillStyle = alpha(Palette.ink, 0.14);
      c.beginPath();
      c.ellipse((x + 0.06) * S, (y + 0.3) * S, 0.46 * S, 0.2 * S, 0, 0, TAU);
      c.fill();
      c.fillStyle = Palette.shrubShade;
      c.beginPath();
      c.arc(x * S, y * S, 0.4 * S, 0, TAU);
      c.fill();
      c.fillStyle = Palette.shrub;
      c.beginPath();
      c.arc((x - 0.05) * S, (y - 0.07) * S, 0.33 * S, 0, TAU);
      c.fill();
      c.fillStyle = Palette.shrubLite;
      c.beginPath();
      c.arc((x - 0.12) * S, (y - 0.16) * S, 0.17 * S, 0, TAU);
      c.fill();
    };
    for (const y of [9.5, 12.5, 19.5, 22.5]) {
      shrub(0.55, y);
      shrub(17.45, y);
    }

    /* Each back line is trimmed in its owner's colour. */
    c.fillStyle = TEAM[1];
    c.fillRect(0, 0, W, S * 0.26);
    c.fillStyle = TEAM[0];
    c.fillRect(0, H - S * 0.26, W, S * 0.26);
  }

  /* --------------------------------------------------------------- events */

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
          this.dot(u.x, u.y - u.r * 0.4, 0, 0, 0.1, 0.28, Palette.spellCore, 0);
        }
        break;
      }
      case 'hit': {
        const t = e.target;
        const isTower = t.kind === 'tower';
        const mine = t.side === 0;
        if (this.fx.textCount < 10 && (isTower || e.dmg >= 30)) {
          const col = isTower ? Palette.crownLite : mine ? Palette.teamEnemyLite : Palette.paper;
          this.fx.damage(e.x * this.cs, (e.y - t.r - 0.2) * this.cs, e.dmg, { color: col, crit: e.dmg >= 150 });
        }
        this.fx.hit(e.x * this.cs, e.y * this.cs, isTower ? Palette.spellHot : Palette.spell);
        if (isTower) this.fx.shake(0.12);
        break;
      }
      case 'death': {
        const u = e.unit;
        const big = u.r > 0.7;
        const n = big ? 22 : 8;
        for (let i = 0; i < n; i++)
          this.dot(u.x, u.y, rnd(-3, 3) * (big ? 1.5 : 1), rnd(-4, 0.5), rnd(0.35, 0.8), rnd(0.12, 0.3) * (big ? 1.6 : 1), i % 2 ? TEAM_DARK[u.side] : TEAM[u.side], 7);
        this.ring(u.x, u.y, 0.2, 1.2 + u.r, 0.4, alpha(Palette.ink, 0.55));
        if (big) this.fx.shake(0.15);
        break;
      }
      case 'tower': {
        const t = e.tower;
        this.fx.towerCollapse(t.x * this.cs, t.y * this.cs, { size: t.r * this.cs * (t.king ? 1.6 : 1.3), color: TEAM_STONE[t.side] });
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
          size: t.king ? 1.5 : 1.15,
          color: TEAM[1],
          foil: crownSide === 0,
          grav: 0,
          shrink: false,
          kind: 'crown',
        });
        break;
      }
      case 'kingWake': {
        const t = e.tower;
        this.kingWakeT.set(t.id, 0.9);
        this.ring(t.x, t.y, 1, 4, 0.7, Palette.crown);
        this.text('!', t.x, t.y - 3.6, Palette.crownLite, 1.5, 1.0);
        break;
      }
      case 'spell': {
        const c = CARDS[e.card];
        if (c.kind === 'spell') {
          const fire = [Palette.spellCore, Palette.spell, Palette.spellHot, Palette.spellDeep];
          for (let i = 0; i < 40; i++) {
            const a = Math.random() * TAU;
            const sp = rnd(1, 7) * (e.radius / 2.4);
            this.dot(e.x, e.y, Math.cos(a) * sp, Math.sin(a) * sp * 0.8 - 1.5, rnd(0.3, 0.8), rnd(0.2, 0.5), fire[i % 4], 4);
          }
          this.fx.shockwave(e.x * this.cs, e.y * this.cs, e.radius * this.cs * 1.2, Palette.spellHot);
        } else {
          for (let i = 0; i < 8; i++) this.dot(e.x, e.y, rnd(-3, 3), rnd(-3, 1), rnd(0.2, 0.45), rnd(0.15, 0.3), i % 2 ? Palette.spellHot : Palette.iron, 4);
          this.ring(e.x, e.y, 0.2, e.radius + 0.2, 0.3, Palette.spellHot);
        }
        break;
      }
      case 'end': {
        if (e.winner === 0) this.fx.confetti(this.canvas.width / this.dpr, this.canvas.height / this.dpr, 4);
        break;
      }
    }
  }

  dot(x: number, y: number, vx: number, vy: number, life: number, size: number, color: string, grav: number, shrink = true) {
    if (this.parts.length > 600) return;
    this.parts.push({ x, y, vx, vy, life, max: life, size, color, grav, shrink, kind: 'dot' });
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

  /* ---------------------------------------------------------------- frame */

  draw(a: number) {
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
    for (const t of g.towers) if (t.dead) this.drawTower(t);
    this.drawSpellMarks();
    /* Standing pieces overlap by depth; flyers pass over everything. */
    const ground: (Tower | Unit)[] = [];
    const air: Unit[] = [];
    for (const t of g.towers) if (!t.dead) ground.push(t);
    for (const u of g.units) (u.flying ? air : ground).push(u);
    const depth = (e: Tower | Unit) => (e.kind === 'tower' ? e.y + e.r * 0.5 : e.y);
    ground.sort((p, q) => depth(p) - depth(q));
    air.sort((p, q) => p.y - q.y);
    for (const e of ground) {
      if (e.kind === 'tower') this.drawTower(e);
      else this.drawUnit(e, a);
    }
    for (const u of air) this.drawUnit(u, a);
    for (const u of g.units) this.drawUnitBar(u, a);
    this.drawProjectiles(a);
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

  /** Run a drawing in device pixels from inside the tile-space pass (sprites and type are specified in pixels). */
  private px(fn: (S: number) => void) {
    const ctx = this.ctx;
    ctx.save();
    ctx.scale(1 / this.S, 1 / this.S);
    fn(this.S);
    ctx.restore();
  }

  /** Outlined type on the board. `size` is in tiles. */
  private label(s: string, x: number, y: number, size: number, fill: string, role: 'ui' | 'display' = 'ui') {
    const ctx = this.ctx;
    this.px((S) => {
      ctx.font = canvasFont(role, size * S, role === 'ui' ? Type.weight.numeral : Type.weight.displayHeavy);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = Stroke.bold * S;
      ctx.strokeStyle = Stroke.color;
      ctx.strokeText(s, x * S, y * S);
      ctx.fillStyle = fill;
      ctx.fillText(s, x * S, y * S);
    });
  }

  /** Drifting ripple marks, kept clear of the bridges. */
  private drawWater() {
    const ctx = this.ctx;
    const S = this.S;
    const rtop = (RIVER_Y - RIVER_HALF) * S;
    ctx.save();
    ctx.beginPath();
    let x0 = 0;
    for (const bx of [...BRIDGES, ARENA_W + BRIDGE_HALF + 1]) {
      const x1 = bx - BRIDGE_HALF - 0.12;
      ctx.rect(x0 * S, rtop, (x1 - x0) * S, RIVER_HALF * 2 * S);
      x0 = bx + BRIDGE_HALF + 0.34;
    }
    ctx.clip();
    ctx.strokeStyle = Palette.riverLine;
    ctx.lineCap = 'round';
    ctx.lineWidth = S * Stroke.thin;
    const span = ARENA_W + 2;
    for (let i = 0; i < 16; i++) {
      const row = i % 4;
      const len = 0.5 + ((i * 37) % 10) / 14;
      const drift = (((i * 2.63 + this.time * (0.22 + row * 0.05)) % span) + span) % span;
      const x = (drift - 1) * S;
      const y = rtop + (0.42 + row * 0.4) * S + Math.sin(this.time * 1.6 + i) * S * 0.03;
      ctx.globalAlpha = 0.5 + 0.3 * Math.sin(this.time * 0.9 + i * 1.3);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + len * S * 0.5, y - S * 0.07, x + len * S, y);
      ctx.stroke();
    }
    ctx.restore();
  }

  /** While a card is held: a veil over where it can't go, and the player's own ground marked out tile by tile. */
  private drawZone(id: CardId) {
    const ctx = this.ctx;
    const card = CARDS[id];
    if (card.kind === 'spell') return;
    const z = this.zone(0, id);
    const ok = (x: number, y: number) => x >= 0 && y >= 0 && x < ARENA_W && y < ARENA_H && z[y * ARENA_W + x];
    ctx.fillStyle = alpha(Palette.ink, 0.34);
    ctx.beginPath();
    for (let y = 0; y < ARENA_H; y++) for (let x = 0; x < ARENA_W; x++) if (!ok(x, y)) ctx.rect(x, y, 1, 1);
    ctx.fill();
    ctx.fillStyle = alpha(Palette.paper, 0.13 + Math.sin(this.time * 5) * 0.05);
    ctx.beginPath();
    for (let y = 0; y < ARENA_H; y++) for (let x = 0; x < ARENA_W; x++) if (ok(x, y)) ctx.roundRect(x + 0.09, y + 0.09, 0.82, 0.82, 0.14);
    ctx.fill();
    /* one line around the whole zone rather than a box per tile */
    ctx.strokeStyle = Palette.paper;
    ctx.lineWidth = Stroke.base;
    ctx.lineCap = 'square';
    ctx.beginPath();
    for (let y = 0; y < ARENA_H; y++) {
      for (let x = 0; x < ARENA_W; x++) {
        if (!ok(x, y)) continue;
        if (y > 0 && !ok(x, y - 1)) {
          ctx.moveTo(x, y);
          ctx.lineTo(x + 1, y);
        }
        if (y < ARENA_H - 1 && !ok(x, y + 1)) {
          ctx.moveTo(x, y + 1);
          ctx.lineTo(x + 1, y + 1);
        }
        if (x > 0 && !ok(x - 1, y)) {
          ctx.moveTo(x, y);
          ctx.lineTo(x, y + 1);
        }
        if (x < ARENA_W - 1 && !ok(x + 1, y)) {
          ctx.moveTo(x + 1, y);
          ctx.lineTo(x + 1, y + 1);
        }
      }
    }
    ctx.stroke();
    ctx.lineCap = 'butt';
  }

  /* --------------------------------------------------------------- pieces */

  private drawTower(t: Tower) {
    const ctx = this.ctx;
    if (t.dead) {
      const seeds = this.rubble.get(t.id)?.seeds ?? RUBBLE_SEEDS;
      this.px((S) => drawRubble(ctx, t.x * S, t.y * S, t.r * S, t.side, S, seeds));
      return;
    }
    const tgt = t.target;
    const aim = tgt ? Math.atan2(tgt.y - t.y, tgt.x - t.x) : t.side === 0 ? -Math.PI / 2 : Math.PI / 2;
    this.px((S) =>
      drawTower(ctx, t.x * S, t.y * S, t.r * S, {
        side: t.side,
        king: t.king,
        tile: S,
        t: this.time,
        aim,
        recoil: t.recoil * 1.6,
        flash: t.flash > 0 ? Math.min(1, t.flash * 8) : 0,
        wake: this.kingWakeT.get(t.id),
      }),
    );
    if (t.king && !t.active) {
      /* asleep until provoked */
      const R = t.r * Scale.tower;
      for (let i = 0; i < 2; i++) {
        const bob = Math.sin(this.time * 2 + i) * 0.08;
        this.label('z', t.x + R * (1.02 + i * 0.3), t.y - R * (1.2 + i * 0.36) + bob, 0.6 + i * 0.16, Palette.paper, 'display');
      }
    }
  }

  private drawTowerBar(t: Tower) {
    if (t.dead) return;
    const ctx = this.ctx;
    const w = t.king ? 2.9 : 2.5;
    const h = 0.5;
    const x = t.x - w / 2;
    const yy = t.y + t.r * 1.0 + 0.24;
    const f = Math.max(0, t.hp / t.maxHp);
    ctx.fillStyle = Stroke.color;
    ctx.beginPath();
    ctx.roundRect(x - 0.09, yy - 0.09, w + 0.18, h + 0.18, 0.2);
    ctx.fill();
    ctx.fillStyle = Palette.inkSoft;
    ctx.beginPath();
    ctx.roundRect(x, yy, w, h, 0.12);
    ctx.fill();
    if (f > 0) {
      ctx.fillStyle = TEAM_BAR[t.side];
      ctx.beginPath();
      ctx.roundRect(x, yy, Math.max(0.2, w * f), h, 0.12);
      ctx.fill();
    }
    this.label(String(Math.ceil(t.hp)), t.x, yy + h / 2 + 0.02, 0.52, Palette.paper);
  }

  private unitPos(u: Unit, a: number): [number, number] {
    return [u.px + (u.x - u.px) * a, u.py + (u.y - u.py) * a];
  }

  private drawUnit(u: Unit, a: number) {
    const ctx = this.ctx;
    const [x, y] = this.unitPos(u, a);
    const moving = Math.hypot(u.x - u.px, u.y - u.py) > 0.002;
    const deploying = u.deployT > 0;
    const k = deploying ? 1 - u.deployT / u.deployT0 : 1;
    const pop = deploying ? 0.5 + 0.5 * Math.min(1, k * 2) + Math.sin(k * Math.PI) * 0.15 : 1;
    const lunge = u.lungeT > 0 ? Math.sin((u.lungeT / 0.18) * Math.PI) : 0;
    const tgt = u.target;
    const aim = tgt ? Math.atan2(tgt.y - u.y, tgt.x - u.x) : u.side === 0 ? -Math.PI / 2 : Math.PI / 2;
    this.px((S) =>
      drawSprite(ctx, u.card, x * S, y * S, drawnRadius(u.card, u.r) * S * pop, {
        team: u.side,
        t: u.age + u.seed * 10,
        face: u.facing,
        tile: S,
        lunge,
        lx: u.lungeX,
        ly: u.lungeY,
        flash: u.flash,
        moving,
        aim,
        alpha: deploying ? 0.55 + k * 0.45 : 1,
      }),
    );
    if (deploying) {
      /* deploy clock */
      const r = u.r * 1.5;
      ctx.lineCap = 'round';
      for (const [w, col] of [[Stroke.bold, Stroke.color], [Stroke.thin, Palette.paper]] as const) {
        ctx.strokeStyle = col;
        ctx.lineWidth = w;
        ctx.beginPath();
        ctx.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + TAU * k);
        ctx.stroke();
      }
      ctx.lineCap = 'butt';
    }
  }

  private drawUnitBar(u: Unit, a: number) {
    if (!(u.hp < u.maxHp || u.building)) return;
    const ctx = this.ctx;
    const [x, y] = this.unitPos(u, a);
    const w = Math.max(1.0, u.r * 2.2);
    const h = 0.2;
    const by = y - spriteTop(u.card, u.r) - 0.34;
    ctx.fillStyle = Stroke.color;
    ctx.beginPath();
    ctx.roundRect(x - w / 2 - 0.07, by - 0.07, w + 0.14, h + 0.14, 0.12);
    ctx.fill();
    ctx.fillStyle = TEAM_BAR[u.side];
    ctx.beginPath();
    ctx.roundRect(x - w / 2, by, Math.max(0.08, w * Math.max(0, u.hp / u.maxHp)), h, 0.06);
    ctx.fill();
  }

  private drawProjectiles(a: number) {
    const ctx = this.ctx;
    ctx.lineJoin = 'round';
    for (const p of this.game!.projectiles) {
      const x = p.px + (p.x - p.px) * a;
      const y = p.py + (p.y - p.py) * a;
      const ang = Math.atan2(p.y - p.py, p.x - p.px);
      ctx.save();
      ctx.translate(x, y);
      if (p.style === 'arrow') {
        /* ink shaft, fletched in the archer's colour */
        ctx.rotate(ang);
        ctx.lineCap = 'round';
        ctx.strokeStyle = Stroke.color;
        ctx.lineWidth = Stroke.base;
        ctx.beginPath();
        ctx.moveTo(-0.62, 0);
        ctx.lineTo(0.2, 0);
        ctx.stroke();
        ctx.fillStyle = Stroke.color;
        ctx.beginPath();
        ctx.moveTo(0.46, 0);
        ctx.lineTo(0.12, -0.15);
        ctx.lineTo(0.12, 0.15);
        ctx.fill();
        ctx.strokeStyle = TEAM[p.side];
        ctx.lineWidth = Stroke.base;
        ctx.beginPath();
        ctx.moveTo(-0.66, 0);
        ctx.lineTo(-0.44, 0);
        ctx.stroke();
        ctx.lineCap = 'butt';
      } else if (p.style === 'fire') {
        ctx.rotate(ang);
        const flame = (len: number, r: number) => {
          ctx.beginPath();
          ctx.moveTo(-len, 0);
          ctx.quadraticCurveTo(-r, -r * 1.1, 0, -r);
          ctx.arc(0, 0, r, -Math.PI / 2, Math.PI / 2);
          ctx.quadraticCurveTo(-r, r * 1.1, -len, 0);
          ctx.closePath();
        };
        flame(0.95, 0.32);
        ctx.strokeStyle = Palette.spellDeep;
        ctx.lineWidth = Stroke.base * 1.4;
        ctx.stroke();
        ctx.fillStyle = Palette.spellHot;
        ctx.fill();
        flame(0.55, 0.22);
        ctx.fillStyle = Palette.spell;
        ctx.fill();
        ctx.fillStyle = Palette.spellCore;
        ctx.beginPath();
        ctx.arc(0.04, 0, 0.11, 0, TAU);
        ctx.fill();
      } else if (p.style === 'bomb') {
        const lift = Math.sin(Math.min(1, Math.hypot(p.tx - x, p.ty - y) / 4) * Math.PI) * 0.8;
        ctx.fillStyle = alpha(Palette.ink, 0.2);
        ctx.beginPath();
        ctx.ellipse(0, 0.1, 0.3, 0.14, 0, 0, TAU);
        ctx.fill();
        ctx.translate(0, -lift);
        ctx.beginPath();
        ctx.arc(0, 0, 0.29, 0, TAU);
        ctx.strokeStyle = Stroke.color;
        ctx.lineWidth = Stroke.base * 1.6;
        ctx.stroke();
        ctx.fillStyle = Palette.iron;
        ctx.fill();
        ctx.fillStyle = Palette.ironLite;
        ctx.beginPath();
        ctx.arc(-0.09, -0.09, 0.08, 0, TAU);
        ctx.fill();
        ctx.fillStyle = Palette.spell;
        ctx.beginPath();
        ctx.arc(0.14, -0.33, 0.11, 0, TAU);
        ctx.fill();
        ctx.fillStyle = Palette.spellCore;
        ctx.beginPath();
        ctx.arc(0.14, -0.33, 0.05, 0, TAU);
        ctx.fill();
      } else {
        /* tower bolts are gold, cannon shot is iron; both carry the contour */
        const tower = p.card === 'tower';
        const r = tower ? 0.2 : 0.26;
        if (tower) {
          ctx.rotate(ang);
          ctx.strokeStyle = alpha(Palette.crownDeep, 0.5);
          ctx.lineWidth = r * 1.2;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(-0.7, 0);
          ctx.lineTo(0, 0);
          ctx.stroke();
          ctx.lineCap = 'butt';
        }
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, TAU);
        ctx.strokeStyle = Stroke.color;
        ctx.lineWidth = Stroke.base * 1.6;
        ctx.stroke();
        ctx.fillStyle = tower ? Palette.crown : Palette.iron;
        ctx.fill();
        ctx.fillStyle = tower ? Palette.crownLite : Palette.ironLite;
        ctx.beginPath();
        ctx.arc(-r * 0.3, -r * 0.3, r * 0.34, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  /** Where a spell will land: a mark on the floor, so it sits under the pieces standing in it. */
  private drawSpellMarks() {
    const ctx = this.ctx;
    for (const s of this.game!.spells) {
      const k = 1 - s.t / s.t0;
      const def = CARDS[s.card].spell!;
      ctx.fillStyle = alpha(Palette.spellHot, 0.12 + k * 0.2);
      ctx.beginPath();
      ctx.arc(s.x, s.y, def.radius, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = Palette.spellDeep;
      ctx.lineWidth = Stroke.base;
      ctx.setLineDash([0.4, 0.3]);
      ctx.beginPath();
      ctx.arc(s.x, s.y, def.radius * (1.1 - k * 0.1), 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  private drawSpells() {
    const ctx = this.ctx;
    for (const s of this.game!.spells) {
      const k = 1 - s.t / s.t0;
      const x = s.sx + (s.x - s.sx) * k;
      const y = s.sy + (s.y - s.sy) * k - Math.sin(k * Math.PI) * 5;
      const sc = 0.5 + k * 0.4;
      this.px((S) => drawSprite(ctx, 'fireball', x * S, y * S, S * sc, { team: 0, t: this.time, face: 1, tile: S }));
      this.dot(x, y, rnd(-0.6, 0.6), rnd(-0.6, 0.6), 0.35, 0.26, Palette.spell, 0);
    }
  }

  private drawPreview() {
    const p = this.preview!;
    const ctx = this.ctx;
    const c = CARDS[p.card];
    const ok = p.valid && p.affordable;
    const tint = ok ? Palette.jadeDeep : Palette.spellDeep;
    ctx.lineWidth = Stroke.base;
    if (c.kind === 'spell') {
      const r = c.spell!.radius;
      ctx.fillStyle = alpha(ok ? Palette.spell : Palette.spellDeep, 0.26);
      ctx.strokeStyle = tint;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, TAU);
      ctx.fill();
      ctx.setLineDash([0.45, 0.3]);
      ctx.stroke();
      ctx.setLineDash([]);
      return;
    }
    const d = c.unit!;
    const pulse = 1 + Math.sin(this.time * 8) * 0.03;
    ctx.fillStyle = alpha(ok ? Palette.jade : Palette.spellHot, 0.36);
    ctx.strokeStyle = tint;
    ctx.beginPath();
    ctx.roundRect(Math.floor(p.x) + 0.05, Math.floor(p.y) + 0.05, 0.9, 0.9, 0.14);
    ctx.fill();
    ctx.stroke();
    if (d.range > 1) {
      ctx.strokeStyle = alpha(Palette.ink, 0.5);
      ctx.lineWidth = Stroke.thin;
      ctx.setLineDash([0.3, 0.25]);
      ctx.beginPath();
      ctx.arc(p.x, p.y, d.range + d.radius, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    const n = c.count;
    this.px((S) => {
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
        drawSprite(ctx, p.card, (p.x + ox) * S, (p.y + oy) * S, drawnRadius(p.card, d.radius) * S * pulse, { team: 0, t: this.time, face: 1, tile: S, alpha: ok ? 0.85 : 0.45 });
      }
    });
  }

  private drawParts() {
    const ctx = this.ctx;
    for (const p of this.parts) {
      const k = p.life / p.max;
      if (p.kind === 'dot') {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (p.shrink ? k : 1), 0, TAU);
        ctx.fill();
      } else if (p.kind === 'ring') {
        const r = p.size + (p.grow ?? 0) * (1 - k);
        ctx.strokeStyle = p.color;
        ctx.globalAlpha = k;
        ctx.lineWidth = Stroke.bold * k + Stroke.hair;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, TAU);
        ctx.stroke();
        ctx.globalAlpha = 1;
      } else if (p.kind === 'text') {
        ctx.globalAlpha = Math.min(1, k * 2.2);
        const pop = 1 + Math.max(0, k - 0.8) * 3;
        this.label(p.text!, p.x, p.y, p.size * pop, p.color, 'display');
        ctx.globalAlpha = 1;
      } else if (p.kind === 'crown') {
        const e = 1 - k;
        const sc = p.size * (e < 0.15 ? (e / 0.15) * 1.3 : 1.3 - Math.min(0.3, (e - 0.15) * 2));
        ctx.globalAlpha = Math.min(1, k * 2);
        drawCrown(ctx, p.x, p.y, sc, 1, p.foil ? undefined : p.color);
        ctx.globalAlpha = 1;
      }
    }
  }
}
