import {
  ARENA_H,
  ARENA_W,
  BRIDGES,
  BRIDGE_HALF,
  CARDS,
  CardId,
  DOUBLE_AT,
  ELIXIR_MAX,
  ELIXIR_REGEN,
  ELIXIR_START,
  KING,
  MATCH_TIME,
  OVERTIME,
  PRINCESS,
  RIVER_HALF,
  RIVER_Y,
  TICK,
  TOWER_POS,
  TowerDef,
  UnitDef,
  unitValue,
} from './balance';
import { Rng } from './rng';

export type Side = 0 | 1;

export interface Ent {
  id: number;
  kind: 'unit' | 'tower';
  side: Side;
  x: number;
  y: number;
  r: number;
  hp: number;
  maxHp: number;
  flying: boolean;
  building: boolean;
}

export interface Unit extends Ent {
  kind: 'unit';
  card: CardId;
  def: UnitDef;
  px: number;
  py: number;
  cd: number;
  wind: number;
  target: Ent | null;
  deployT: number;
  deployT0: number;
  flash: number;
  facing: number;
  lungeT: number;
  lungeX: number;
  lungeY: number;
  kx: number;
  ky: number;
  age: number;
  value: number;
  seed: number;
}

export interface Tower extends Ent {
  kind: 'tower';
  king: boolean;
  lane: 0 | 1;
  def: TowerDef;
  active: boolean;
  cd: number;
  wind: number;
  target: Ent | null;
  flash: number;
  dead: boolean;
  recoil: number;
}

export interface Projectile {
  id: number;
  side: Side;
  card: CardId | 'tower';
  x: number;
  y: number;
  px: number;
  py: number;
  target: Ent;
  tx: number;
  ty: number;
  speed: number;
  dmg: number;
  splash: number;
  hitsAir: boolean;
  hitsGround: boolean;
  style: 'arrow' | 'ball' | 'fire' | 'bomb';
  done: boolean;
}

export interface SpellFx {
  id: number;
  side: Side;
  card: CardId;
  x: number;
  y: number;
  sx: number;
  sy: number;
  t: number;
  t0: number;
}

export interface PlayLog {
  t: number;
  card: CardId;
}

export interface PlayerState {
  side: Side;
  elixir: number;
  spent: number;
  hand: CardId[];
  next: CardId;
  rest: CardId[];
  crowns: number;
  log: PlayLog[];
  towersLost: number;
}

export type GameEvent =
  | { type: 'deploy'; side: Side; card: CardId; x: number; y: number; units: Unit[] }
  | { type: 'attack'; src: Ent; target: Ent; ranged: boolean }
  | { type: 'hit'; target: Ent; dmg: number; x: number; y: number; splash: boolean }
  | { type: 'death'; unit: Unit }
  | { type: 'tower'; tower: Tower }
  | { type: 'kingWake'; tower: Tower }
  | { type: 'spell'; card: CardId; x: number; y: number; side: Side; radius: number }
  | { type: 'phase'; phase: 'double' | 'overtime' }
  | { type: 'end'; winner: Side | null };

export interface DeployFailure {
  ok: false;
  reason: 'elixir' | 'zone';
}

export interface Stats {
  played: Record<string, number>;
  towerDmg: Record<string, number>;
  valueKilled: Record<string, number>;
  spent: Record<string, number>;
}

export interface GameOpts {
  seed?: number;
  decks: [CardId[], CardId[]];
  onEvent?: (e: GameEvent) => void;
  collectStats?: boolean;
  /** Per-side starting elixir offset (clamped into [0, ELIXIR_MAX]). Used by DDA elixir bias. */
  elixirBias?: [number, number];
}

const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

export class Game {
  t = 0;
  tickCount = 0;
  phase: 'regular' | 'overtime' | 'ended' = 'regular';
  winner: Side | null = null;
  units: Unit[] = [];
  towers: Tower[] = [];
  projectiles: Projectile[] = [];
  spells: SpellFx[] = [];
  players: [PlayerState, PlayerState];
  rng: Rng;
  nextId = 1;
  doubleAnnounced = false;
  onEvent?: (e: GameEvent) => void;
  stats?: Stats;

  constructor(opts: GameOpts) {
    this.rng = new Rng(opts.seed ?? 1);
    this.onEvent = opts.onEvent;
    if (opts.collectStats) this.stats = { played: {}, towerDmg: {}, valueKilled: {}, spent: {} };
    const bias = opts.elixirBias ?? [0, 0];
    this.players = [
      this.makePlayer(0, opts.decks[0], bias[0]),
      this.makePlayer(1, opts.decks[1], bias[1]),
    ];
    for (const side of [0, 1] as Side[]) {
      const my = (y: number) => (side === 0 ? y : ARENA_H - y);
      TOWER_POS.princess.forEach((p, i) => this.towers.push(this.makeTower(side, false, p.x, my(p.y), i as 0 | 1, PRINCESS)));
      this.towers.push(this.makeTower(side, true, TOWER_POS.king.x, my(TOWER_POS.king.y), 0, KING));
    }
  }

  private makePlayer(side: Side, deck: CardId[], elixirBias = 0): PlayerState {
    const d = this.rng.shuffle(deck.slice());
    return {
      side,
      elixir: Math.max(0, Math.min(ELIXIR_MAX, ELIXIR_START + elixirBias)),
      spent: 0,
      hand: d.slice(0, 4),
      next: d[4],
      rest: d.slice(5),
      crowns: 0,
      log: [],
      towersLost: 0,
    };
  }

  private makeTower(side: Side, king: boolean, x: number, y: number, lane: 0 | 1, def: TowerDef): Tower {
    return {
      id: this.nextId++,
      kind: 'tower',
      side,
      x,
      y,
      r: def.radius,
      hp: def.hp,
      maxHp: def.hp,
      flying: false,
      building: true,
      king,
      lane,
      def,
      active: !king,
      cd: 0.5,
      wind: 0,
      target: null,
      flash: 0,
      dead: false,
      recoil: 0,
    };
  }

  emit(e: GameEvent) {
    this.onEvent?.(e);
  }

  get doubleElixir() {
    return this.t >= DOUBLE_AT;
  }

  get timeLeft() {
    if (this.phase === 'overtime') return MATCH_TIME + OVERTIME - this.t;
    return MATCH_TIME - this.t;
  }

  towersOf(side: Side) {
    return this.towers.filter((t) => t.side === side);
  }

  kingOf(side: Side) {
    return this.towers.find((t) => t.side === side && t.king)!;
  }

  mirrorY(side: Side, y: number) {
    return side === 0 ? y : ARENA_H - y;
  }

  canDeploy(side: Side, x: number, y: number, card: CardId): boolean {
    if (x < 0.4 || x > ARENA_W - 0.4 || y < 0.4 || y > ARENA_H - 0.4) return false;
    const def = CARDS[card];
    if (def.kind === 'spell') return true;
    const my = this.mirrorY(side, y);
    if (my >= RIVER_Y + RIVER_HALF + 0.6) {
      return !this.blockedByTower(x, y);
    }
    const foe = (1 - side) as Side;
    for (const t of this.towers) {
      if (t.side !== foe || t.king || !t.dead) continue;
      const inLane = t.lane === 0 ? x < ARENA_W / 2 : x >= ARENA_W / 2;
      const tmy = this.mirrorY(side, t.y);
      if (inLane && my >= tmy + 3.2 && my <= RIVER_Y - RIVER_HALF - 0.6) return !this.blockedByTower(x, y);
    }
    return false;
  }

  /**
   * Clamp a drop to the nearest legal deploy cell. Ghost/preview and play
   * both use this so illegal placement is impossible for the player.
   * Spells clamp into arena bounds; troops snap to nearest own-side (or
   * pocket) tile, preferring the river soft-snap when that is close.
   */
  resolveDeploy(side: Side, x: number, y: number, card: CardId): { x: number; y: number } | null {
    const sx = CARDS[card].kind === 'spell' ? Math.round(x * 2) / 2 : Math.floor(x) + 0.5;
    const sy = CARDS[card].kind === 'spell' ? Math.round(y * 2) / 2 : Math.floor(y) + 0.5;
    if (this.canDeploy(side, sx, sy, card)) return { x: sx, y: sy };

    if (CARDS[card].kind === 'spell') {
      const cx = Math.min(ARENA_W - 0.5, Math.max(0.5, sx));
      const cy = Math.min(ARENA_H - 0.5, Math.max(0.5, sy));
      return this.canDeploy(side, cx, cy, card) ? { x: cx, y: cy } : null;
    }

    // Prefer a short river soft-snap when the intent is near the river band.
    const ownEdge = RIVER_Y + RIVER_HALF + 0.6;
    const my = this.mirrorY(side, sy);
    if (my <= ownEdge + 1.2 && my >= RIVER_Y - RIVER_HALF - 3.5) {
      const cx = Math.min(ARENA_W - 0.5, Math.max(0.5, Math.floor(x) + 0.5));
      const edgeTileMy = Math.ceil(ownEdge - 0.5) + 0.5;
      let soft: { x: number; y: number } | null = null;
      let softD = Infinity;
      for (let dx = -2; dx <= 2; dx++) {
        const tx = Math.min(ARENA_W - 0.5, Math.max(0.5, cx + dx));
        for (const myY of [edgeTileMy, edgeTileMy + 1]) {
          const c = { x: tx, y: this.mirrorY(side, myY) };
          if (!this.canDeploy(side, c.x, c.y, card)) continue;
          const dd = (c.x - x) * (c.x - x) + (c.y - y) * (c.y - y);
          if (dd < softD) {
            softD = dd;
            soft = c;
          }
        }
      }
      if (soft) return soft;
    }

    // Full nearest-legal scan (half-tile grid). Cheap at 18x32.
    let best: { x: number; y: number } | null = null;
    let bestD = Infinity;
    for (let ty = 0.5; ty < ARENA_H; ty += 1) {
      for (let tx = 0.5; tx < ARENA_W; tx += 1) {
        if (!this.canDeploy(side, tx, ty, card)) continue;
        const dd = (tx - x) * (tx - x) + (ty - y) * (ty - y);
        if (dd < bestD) {
          bestD = dd;
          best = { x: tx, y: ty };
        }
      }
    }
    return best;
  }

  private blockedByTower(x: number, y: number) {
    for (const t of this.towers) {
      if (t.dead) continue;
      if (Math.hypot(t.x - x, t.y - y) < t.r + 0.55) return true;
    }
    return false;
  }

  zoneHint(side: Side): { own: boolean; pockets: Tower[] } {
    const foe = (1 - side) as Side;
    return { own: true, pockets: this.towers.filter((t) => t.side === foe && !t.king && t.dead) };
  }

  play(side: Side, handIdx: number, x: number, y: number): boolean | DeployFailure {
    if (this.phase === 'ended') return { ok: false, reason: 'zone' };
    const p = this.players[side];
    const card = p.hand[handIdx];
    const def = CARDS[card];
    if (p.elixir < def.cost - 1e-6) return { ok: false, reason: 'elixir' };
    if (!this.canDeploy(side, x, y, card)) return { ok: false, reason: 'zone' };
    p.elixir = Math.max(0, p.elixir - def.cost);
    p.spent += def.cost;
    p.hand[handIdx] = p.next;
    p.next = p.rest.shift()!;
    p.rest.push(card);
    p.log.push({ t: this.t, card });
    if (this.stats) {
      this.stats.played[card] = (this.stats.played[card] ?? 0) + 1;
      this.stats.spent[card] = (this.stats.spent[card] ?? 0) + def.cost;
    }
    if (def.kind === 'spell') {
      const king = this.kingOf(side);
      this.spells.push({
        id: this.nextId++,
        side,
        card,
        x,
        y,
        sx: king.x,
        sy: king.y,
        t: def.spell!.delay,
        t0: def.spell!.delay,
      });
      this.emit({ type: 'deploy', side, card, x, y, units: [] });
      return true;
    }
    const spawned: Unit[] = [];
    const n = def.count;
    for (let i = 0; i < n; i++) {
      let ox = 0;
      let oy = 0;
      if (n === 2) {
        ox = i === 0 ? -def.spread / 2 : def.spread / 2;
      } else if (n > 2) {
        const cols = Math.ceil(Math.sqrt(n));
        const cx = i % cols;
        const cy = Math.floor(i / cols);
        const step = def.spread / Math.max(1, cols - 1);
        ox = (cx - (cols - 1) / 2) * step + (this.rng.next() - 0.5) * 0.25;
        oy = (cy - (Math.ceil(n / cols) - 1) / 2) * step + (this.rng.next() - 0.5) * 0.25;
      }
      let ux = Math.min(ARENA_W - 0.5, Math.max(0.5, x + ox));
      let uy = y + oy;
      if (!this.canDeploy(side, ux, uy, card)) {
        ux = x;
        uy = y;
      }
      spawned.push(this.spawnUnit(side, card, ux, uy));
    }
    this.emit({ type: 'deploy', side, card, x, y, units: spawned });
    return true;
  }

  private spawnUnit(side: Side, card: CardId, x: number, y: number): Unit {
    const c = CARDS[card];
    const d = c.unit!;
    const u: Unit = {
      id: this.nextId++,
      kind: 'unit',
      side,
      x,
      y,
      px: x,
      py: y,
      r: d.radius,
      hp: d.hp,
      maxHp: d.hp,
      flying: d.flying,
      building: c.kind === 'building',
      card,
      def: d,
      cd: 0.3,
      wind: 0,
      target: null,
      deployT: d.deploy,
      deployT0: d.deploy,
      flash: 0,
      facing: side === 0 ? -1 : 1,
      lungeT: 0,
      lungeX: 0,
      lungeY: 0,
      kx: 0,
      ky: 0,
      age: 0,
      value: unitValue(card),
      seed: this.rng.next(),
    };
    this.units.push(u);
    return u;
  }

  step(dt = TICK) {
    if (this.phase === 'ended') return;
    this.t += dt;
    this.tickCount++;

    if (this.t >= DOUBLE_AT && !this.doubleAnnounced) {
      this.doubleAnnounced = true;
      this.emit({ type: 'phase', phase: 'double' });
    }
    const regen = ELIXIR_REGEN * (this.doubleElixir ? 2 : 1) * dt;
    for (const p of this.players) p.elixir = Math.min(ELIXIR_MAX, p.elixir + regen);

    for (const tw of this.towers) if (!tw.dead) this.updateTower(tw, dt);
    for (const u of this.units) if (u.hp > 0) this.updateUnit(u, dt);
    this.updateProjectiles(dt);
    this.updateSpells(dt);
    this.separate();
    this.cleanup();
    this.checkPhase();
  }

  private valid(attackerFlags: { hitsAir: boolean; hitsGround: boolean; bldOnly: boolean }, side: Side, e: Ent) {
    if (e.hp <= 0 || e.side === side) return false;
    if (e.kind === 'tower' && (e as Tower).dead) return false;
    if (e.flying ? !attackerFlags.hitsAir : !attackerFlags.hitsGround) return false;
    if (attackerFlags.bldOnly && !e.building) return false;
    return true;
  }

  private nearest(from: Ent, side: Side, flags: { hitsAir: boolean; hitsGround: boolean; bldOnly: boolean }, maxEdgeDist: number): Ent | null {
    let best: Ent | null = null;
    let bd = maxEdgeDist;
    for (const u of this.units) {
      if (!this.valid(flags, side, u)) continue;
      const d = dist(from, u) - u.r;
      if (d < bd) {
        bd = d;
        best = u;
      }
    }
    for (const t of this.towers) {
      if (!this.valid(flags, side, t)) continue;
      const d = dist(from, t) - t.r;
      if (d < bd) {
        bd = d;
        best = t;
      }
    }
    return best;
  }

  private updateTower(tw: Tower, dt: number) {
    tw.flash = Math.max(0, tw.flash - dt);
    tw.recoil = Math.max(0, tw.recoil - dt);
    tw.cd = Math.max(0, tw.cd - dt);
    if (tw.king && !tw.active) return;
    const flags = { hitsAir: true, hitsGround: true, bldOnly: false };
    if (tw.target && (!this.valid(flags, tw.side, tw.target) || dist(tw, tw.target) - tw.target.r > tw.def.range + 0.5)) tw.target = null;
    if (!tw.target) tw.target = this.nearest(tw, tw.side, flags, tw.def.range);
    if (!tw.target) return;
    if (tw.wind > 0) {
      tw.wind -= dt;
      if (tw.wind <= 0 && tw.target) this.launch(tw, tw.target, tw.def.dmg, 'tower', tw.def.projSpeed, 0, true, true, 'ball');
      return;
    }
    if (tw.cd <= 0) {
      tw.wind = 0.18;
      tw.cd = tw.def.hitSpeed;
    }
  }

  private launch(
    src: Ent,
    target: Ent,
    dmg: number,
    card: CardId | 'tower',
    speed: number,
    splash: number,
    hitsAir: boolean,
    hitsGround: boolean,
    style: Projectile['style'],
  ) {
    if (src.kind === 'tower') (src as Tower).recoil = 0.15;
    this.emit({ type: 'attack', src, target, ranged: true });
    this.projectiles.push({
      id: this.nextId++,
      side: src.side,
      card,
      x: src.x,
      y: src.y,
      px: src.x,
      py: src.y,
      target,
      tx: target.x,
      ty: target.y,
      speed,
      dmg,
      splash,
      hitsAir,
      hitsGround,
      style,
      done: false,
    });
  }

  private updateUnit(u: Unit, dt: number) {
    u.px = u.x;
    u.py = u.y;
    u.age += dt;
    u.flash = Math.max(0, u.flash - dt);
    u.lungeT = Math.max(0, u.lungeT - dt);
    if (u.def.life > 0 && u.deployT <= 0) {
      u.hp -= (u.maxHp / u.def.life) * dt;
      if (u.hp <= 0) return;
    }
    if (u.deployT > 0) {
      u.deployT -= dt;
      return;
    }
    if (u.kx !== 0 || u.ky !== 0) {
      u.x += u.kx * dt;
      u.y += u.ky * dt;
      const decay = Math.pow(0.0006, dt);
      u.kx *= decay;
      u.ky *= decay;
      if (Math.abs(u.kx) < 0.05 && Math.abs(u.ky) < 0.05) u.kx = u.ky = 0;
    }
    u.cd = Math.max(0, u.cd - dt);
    this.acquire(u);
    const t = u.target;
    if (!t) return;
    const d = dist(u, t) - t.r - u.r;
    if (u.wind > 0) {
      u.wind -= dt;
      if (u.wind <= 0) {
        if (t.hp > 0 && d <= u.def.range + 0.6) this.fire(u, t);
      }
      return;
    }
    if (d <= u.def.range) {
      if (u.cd <= 0) {
        u.wind = u.def.windup;
        u.cd = u.def.hitSpeed;
      }
      u.facing = t.x >= u.x ? 1 : -1;
    } else if (u.def.speed > 0) {
      this.move(u, t, dt);
    }
  }

  private acquire(u: Unit) {
    const d = u.def;
    const flags = { hitsAir: d.hitsAir, hitsGround: d.hitsGround, bldOnly: d.bldOnly };
    if (u.target && !this.valid(flags, u.side, u.target)) u.target = null;

    // Troop chase lock: keep current non-building unit until it dies or leaves a long leash.
    if (u.target && u.target.kind === 'unit' && !(u.target as Unit).building) {
      const leash = dist(u, u.target) - u.target.r - u.r;
      if (leash > d.sight * 1.5) u.target = null;
      else if (!d.bldOnly) return;
    }

    // Once in (or still within) attack reach, lock the current target.
    // Edge-to-edge must include both radii — omitting u.r made melee units
    // look "out of range" of a tower and retarget to a newly dropped defender.
    // Slack matches fire() so tiny collision nudges don't break the lock;
    // a real knockback that breaks attack distance still clears and retargets.
    if (u.target && dist(u, u.target) - u.target.r - u.r <= d.range + 0.6) return;

    const near = this.nearest(u, u.side, flags, d.sight);
    if (near) {
      u.target = near;
      return;
    }
    if (u.target && u.target.kind === 'tower') return;
    if (d.speed === 0) {
      u.target = null;
      return;
    }
    let best: Ent | null = null;
    let bd = Infinity;
    for (const t of this.towers) {
      if (!this.valid(flags, u.side, t)) continue;
      const dd = dist(u, t);
      if (dd < bd) {
        bd = dd;
        best = t;
      }
    }
    u.target = best;
  }

  private fire(u: Unit, t: Ent) {
    const d = u.def;
    u.lungeT = 0.18;
    const dx = t.x - u.x;
    const dy = t.y - u.y;
    const l = Math.hypot(dx, dy) || 1;
    u.lungeX = dx / l;
    u.lungeY = dy / l;
    if (d.projSpeed > 0) {
      const style: Projectile['style'] = u.card === 'wyrm' ? 'fire' : u.card === 'bomber' ? 'bomb' : u.card === 'cannon' ? 'ball' : 'arrow';
      this.launch(u, t, d.dmg, u.card, d.projSpeed, d.splash, d.hitsAir, d.hitsGround, style);
    } else {
      this.emit({ type: 'attack', src: u, target: t, ranged: false });
      this.damage(t, d.dmg, u.side, u.card, false);
    }
  }

  damage(t: Ent, dmg: number, srcSide: Side, card: CardId | 'tower' | 'spell', splash: boolean, ex?: number, ey?: number) {
    if (t.hp <= 0) return;
    const actual = Math.min(dmg, t.hp);
    t.hp -= dmg;
    if (t.kind === 'unit') {
      (t as Unit).flash = 0.12;
    } else {
      const tw = t as Tower;
      tw.flash = 0.12;
      if (this.stats) this.stats.towerDmg[card] = (this.stats.towerDmg[card] ?? 0) + actual;
      if (tw.king && !tw.active) {
        tw.active = true;
        this.emit({ type: 'kingWake', tower: tw });
      }
      if (tw.hp <= 0) this.destroyTower(tw);
    }
    if (t.kind === 'unit' && t.hp <= 0 && this.stats && card !== 'tower') {
      const k = card === 'spell' ? 'fireball' : card;
      this.stats.valueKilled[k] = (this.stats.valueKilled[k] ?? 0) + (t as Unit).value * ((t as Unit).building ? 3 : 1);
    }
    this.emit({ type: 'hit', target: t, dmg: actual, x: ex ?? t.x, y: ey ?? t.y, splash });
  }

  private destroyTower(tw: Tower) {
    tw.hp = 0;
    tw.dead = true;
    tw.target = null;
    const foe = (1 - tw.side) as Side;
    const owner = this.players[tw.side];
    owner.towersLost++;
    if (tw.king) {
      this.players[foe].crowns = 3;
    } else {
      this.players[foe].crowns++;
      const king = this.kingOf(tw.side);
      if (!king.active && !king.dead) {
        king.active = true;
        this.emit({ type: 'kingWake', tower: king });
      }
    }
    this.emit({ type: 'tower', tower: tw });
    for (const u of this.units) if (u.target === tw) u.target = null;
  }

  /** Stable lateral lane slot in [-1, 1] so friendlies don't share one point. */
  private laneSlot(u: Unit) {
    return ((u.id * 0.6180339887) % 1) * 2 - 1;
  }

  private move(u: Unit, t: Ent, dt: number) {
    const g = this.goal(u, t);
    let dx = g.x - u.x;
    let dy = g.y - u.y;
    const gl = Math.hypot(dx, dy) || 1;
    // Local avoidance: steer around nearby friendlies (esp. tanks on bridges).
    let ax = 0;
    let ay = 0;
    for (const o of this.units) {
      if (o === u || o.hp <= 0 || o.side !== u.side || o.flying !== u.flying) continue;
      if (o.building || u.building) continue;
      const ox = u.x - o.x;
      const oy = u.y - o.y;
      const d = Math.hypot(ox, oy);
      const desire = (u.r + o.r) * 1.55;
      if (d >= desire) continue;
      const ahead = ((o.x - u.x) * dx + (o.y - u.y) * dy) / gl;
      if (ahead < -0.35) continue;
      const w = d < 1e-4 ? 1 : 1 - d / desire;
      const side = Math.sign(this.laneSlot(u) - this.laneSlot(o)) || (u.id > o.id ? 1 : -1);
      const px = -dy / gl;
      const py = dx / gl;
      if (d < 1e-4) {
        ax += px * side * w * 1.6;
        ay += py * side * w * 1.6;
      } else {
        ax += (ox / d) * w * 0.55 + px * side * w * 1.35;
        ay += (oy / d) * w * 0.55 + py * side * w * 1.35;
      }
    }
    dx += ax * 2.8;
    dy += ay * 2.8;
    const l = Math.hypot(dx, dy);
    if (l < 1e-4) return;
    const step = Math.min(Math.hypot(g.x - u.x, g.y - u.y), u.def.speed * dt);
    u.x += (dx / l) * step;
    u.y += (dy / l) * step;
    if (Math.abs(dx) > 0.05) u.facing = dx > 0 ? 1 : -1;
  }

  goal(u: Unit, t: Ent): { x: number; y: number } {
    if (u.flying) return t;
    const uy = u.y;
    const bandNow = Math.abs(uy - RIVER_Y) <= RIVER_HALF + 0.05;
    const slot = this.laneSlot(u);
    let bx = BRIDGES[0];
    let bestC = Infinity;
    for (const b of BRIDGES) {
      const c = Math.abs(u.x - b) + Math.abs(b - t.x) * 0.5;
      if (c < bestC) {
        bestC = c;
        bx = b;
      }
    }
    const bridgeOff = slot * Math.min(1.05, Math.max(0.25, BRIDGE_HALF - u.r - 0.2));
    if (bandNow) {
      let nb = BRIDGES[0];
      for (const b of BRIDGES) if (Math.abs(u.x - b) < Math.abs(u.x - nb)) nb = b;
      const dirY = t.y >= uy ? 1 : -1;
      const rawX = Math.min(nb + 1.15, Math.max(nb - 1.15, t.x + bridgeOff * 0.35));
      return { x: rawX, y: RIVER_Y + dirY * (RIVER_HALF + 1.5) };
    }
    const uSide = uy < RIVER_Y ? -1 : 1;
    const tSide = Math.abs(t.y - RIVER_Y) <= RIVER_HALF ? uSide : t.y < RIVER_Y ? -1 : 1;
    if (uSide === tSide) {
      // Same-side: slight lateral fan so melee tanks don't permanently overlap.
      return { x: t.x + slot * Math.min(1.2, u.r + 0.6), y: t.y };
    }
    if (Math.abs(u.x - bx) < 0.85 && Math.abs(uy - RIVER_Y) < 2.6) {
      return { x: bx + bridgeOff * 0.5, y: RIVER_Y - uSide * (RIVER_HALF + 1.5) };
    }
    return { x: bx + bridgeOff, y: RIVER_Y + uSide * (RIVER_HALF + 0.7) };
  }

  private updateProjectiles(dt: number) {
    for (const p of this.projectiles) {
      p.px = p.x;
      p.py = p.y;
      if (p.target.hp > 0) {
        p.tx = p.target.x;
        p.ty = p.target.y;
      }
      const dx = p.tx - p.x;
      const dy = p.ty - p.y;
      const l = Math.hypot(dx, dy);
      const s = p.speed * dt;
      if (l <= s + 0.1) {
        p.x = p.tx;
        p.y = p.ty;
        this.projectileHit(p);
        p.done = true;
      } else {
        p.x += (dx / l) * s;
        p.y += (dy / l) * s;
      }
    }
    this.projectiles = this.projectiles.filter((p) => !p.done);
  }

  private projectileHit(p: Projectile) {
    const card = p.card;
    if (p.splash > 0) {
      const flags = { hitsAir: p.hitsAir, hitsGround: p.hitsGround, bldOnly: false };
      const victims: Ent[] = [];
      for (const u of this.units) if (this.valid(flags, p.side, u) && dist({ x: p.tx, y: p.ty }, u) - u.r <= p.splash) victims.push(u);
      for (const t of this.towers) if (this.valid(flags, p.side, t) && dist({ x: p.tx, y: p.ty }, t) - t.r <= p.splash) victims.push(t);
      for (const v of victims) this.damage(v, p.dmg, p.side, card, true, v.x, v.y);
      this.emit({ type: 'spell', card: card === 'tower' ? 'bomber' : card, x: p.tx, y: p.ty, side: p.side, radius: p.splash });
    } else if (p.target.hp > 0) {
      this.damage(p.target, p.dmg, p.side, card, false);
    }
  }

  private updateSpells(dt: number) {
    for (const s of this.spells) {
      s.t -= dt;
      if (s.t > 0) continue;
      const def = CARDS[s.card].spell!;
      const foe = (1 - s.side) as Side;
      const victims: Ent[] = [];
      for (const u of this.units) if (u.side === foe && u.hp > 0 && dist(s, u) - u.r <= def.radius) victims.push(u);
      for (const t of this.towers) if (t.side === foe && !t.dead && dist(s, t) - t.r <= def.radius) victims.push(t);
      for (const v of victims) {
        const dmg = v.kind === 'tower' ? def.dmg * def.towerMul : def.dmg;
        this.damage(v, dmg, s.side, 'spell', true);
        if (v.kind === 'unit' && v.hp > 0) {
          const u = v as Unit;
          const dx = u.x - s.x;
          const dy = u.y - s.y;
          const l = Math.hypot(dx, dy) || 1;
          const k = (def.knock * 8) / Math.sqrt(u.def.mass);
          if (u.def.mass < 15 && !u.building) {
            u.kx += (dx / l) * k;
            u.ky += (dy / l) * k;
          }
        }
      }
      this.emit({ type: 'spell', card: s.card, x: s.x, y: s.y, side: s.side, radius: def.radius });
      s.t = -999;
    }
    this.spells = this.spells.filter((s) => s.t > -900);
  }

  private separate() {
    const us = this.units;
    const n = us.length;
    for (let i = 0; i < n; i++) {
      const a = us[i];
      if (a.hp <= 0) continue;
      for (let j = i + 1; j < n; j++) {
        const b = us[j];
        if (b.hp <= 0 || a.flying !== b.flying) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const min = (a.r + b.r) * 0.95;
        if (Math.abs(dx) > min || Math.abs(dy) > min) continue;
        const d = Math.hypot(dx, dy);
        if (d >= min) continue;
        let nx: number;
        let ny: number;
        if (d < 1e-4) {
          // Prefer a lateral split so stacked units slide past instead of locking.
          const side = Math.sign(this.laneSlot(a) - this.laneSlot(b)) || 1;
          nx = side;
          ny = 0.15;
        } else {
          nx = dx / d;
          ny = dy / d;
          // Near bridges / river, bias the push sideways so lanes clear.
          if (Math.abs(a.y - RIVER_Y) < RIVER_HALF + 2.2 || Math.abs(b.y - RIVER_Y) < RIVER_HALF + 2.2) {
            const side = Math.sign(this.laneSlot(a) - this.laneSlot(b)) || (a.id > b.id ? 1 : -1);
            nx = nx * 0.35 + side * 0.9;
            ny *= 0.55;
            const nl = Math.hypot(nx, ny) || 1;
            nx /= nl;
            ny /= nl;
          }
        }
        const overlap = (min - d) * 0.5;
        const ma = a.def.speed === 0 ? 1e6 : a.def.mass;
        const mb = b.def.speed === 0 ? 1e6 : b.def.mass;
        const fa = mb / (ma + mb);
        const fb = ma / (ma + mb);
        a.x -= nx * overlap * 2 * fa;
        a.y -= ny * overlap * 2 * fa;
        b.x += nx * overlap * 2 * fb;
        b.y += ny * overlap * 2 * fb;
      }
    }
    for (const u of us) {
      if (u.hp <= 0) continue;
      u.x = Math.min(ARENA_W - u.r, Math.max(u.r, u.x));
      u.y = Math.min(ARENA_H - u.r, Math.max(u.r, u.y));
      if (u.flying) continue;
      for (const t of this.towers) {
        if (t.dead) continue;
        const dx = u.x - t.x;
        const dy = u.y - t.y;
        const d = Math.hypot(dx, dy);
        const min = t.r + u.r * 0.6;
        if (d < min) {
          const nx = d < 1e-4 ? 0 : dx / d;
          const ny = d < 1e-4 ? (t.side === 0 ? -1 : 1) : dy / d;
          u.x = t.x + nx * min;
          u.y = t.y + ny * min;
        }
      }
      if (Math.abs(u.y - RIVER_Y) < RIVER_HALF) {
        let onBridge = false;
        for (const b of BRIDGES) if (Math.abs(u.x - b) <= BRIDGE_HALF - u.r * 0.3) onBridge = true;
        if (!onBridge) {
          if (u.py < RIVER_Y ? true : false) u.y = RIVER_Y - RIVER_HALF;
          else u.y = RIVER_Y + RIVER_HALF;
        } else {
          for (const b of BRIDGES) {
            if (Math.abs(u.x - b) <= BRIDGE_HALF) u.x = Math.min(b + BRIDGE_HALF - u.r * 0.3, Math.max(b - BRIDGE_HALF + u.r * 0.3, u.x));
          }
        }
      }
    }
  }

  private cleanup() {
    let any = false;
    for (const u of this.units) if (u.hp <= 0) any = true;
    if (!any) return;
    for (const u of this.units) if (u.hp <= 0) this.emit({ type: 'death', unit: u });
    this.units = this.units.filter((u) => u.hp > 0);
  }

  private checkPhase() {
    const [a, b] = this.players;
    if (this.kingOf(0).dead || this.kingOf(1).dead) return this.end(this.kingOf(1).dead ? 0 : 1);
    if (this.phase === 'regular' && this.t >= MATCH_TIME) {
      if (a.crowns !== b.crowns) return this.end(a.crowns > b.crowns ? 0 : 1);
      this.phase = 'overtime';
      this.emit({ type: 'phase', phase: 'overtime' });
      return;
    }
    if (this.phase === 'overtime') {
      if (a.crowns !== b.crowns) return this.end(a.crowns > b.crowns ? 0 : 1);
      if (this.t >= MATCH_TIME + OVERTIME) {
        const hp = (side: Side) => this.towersOf(side).reduce((n, t) => n + Math.max(0, t.hp), 0);
        const h0 = hp(0);
        const h1 = hp(1);
        return this.end(Math.abs(h0 - h1) < 1 ? null : h0 > h1 ? 0 : 1);
      }
    }
  }

  private end(winner: Side | null) {
    this.phase = 'ended';
    this.winner = winner;
    this.emit({ type: 'end', winner });
  }

  view(side: Side): View {
    return new View(this, side);
  }
}

export interface ViewUnit {
  id: number;
  side: Side;
  card: CardId;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  flying: boolean;
  building: boolean;
  value: number;
  speed: number;
}
export interface ViewTower {
  side: Side;
  king: boolean;
  lane: 0 | 1;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  alive: boolean;
}

export class View {
  constructor(private g: Game, public side: Side) {}
  get t() {
    return this.g.t;
  }
  get elixir() {
    return this.g.players[this.side].elixir;
  }
  get hand() {
    return this.g.players[this.side].hand;
  }
  get next() {
    return this.g.players[this.side].next;
  }
  get ownCrowns() {
    return this.g.players[this.side].crowns;
  }
  get enemyCrowns() {
    return this.g.players[1 - this.side].crowns;
  }
  get enemyLog() {
    return this.g.players[1 - this.side].log;
  }
  get over() {
    return this.g.phase === 'ended';
  }
  get overtime() {
    return this.g.phase === 'overtime';
  }
  get double() {
    return this.g.doubleElixir;
  }
  get units(): ViewUnit[] {
    return this.g.units
      .filter((u) => u.hp > 0)
      .map((u) => ({
        id: u.id,
        side: u.side,
        card: u.card,
        x: u.x,
        y: u.y,
        hp: u.hp,
        maxHp: u.maxHp,
        flying: u.flying,
        building: u.building,
        value: u.value,
        speed: u.def.speed,
      }));
  }
  get towers(): ViewTower[] {
    return this.g.towers.map((t) => ({ side: t.side, king: t.king, lane: t.lane, x: t.x, y: t.y, hp: t.hp, maxHp: t.maxHp, alive: !t.dead }));
  }
  canDeploy(x: number, y: number, card: CardId) {
    return this.g.canDeploy(this.side, x, y, card);
  }
  play(i: number, x: number, y: number) {
    return this.g.play(this.side, i, x, y) === true;
  }
}
