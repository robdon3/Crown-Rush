import { ARENA_H, CARDS, CardId, ELIXIR_MAX, ELIXIR_REGEN, ELIXIR_START, DOUBLE_AT } from './balance';
import { PersonaContinuous, personaFromStrength } from './dda';
import { Rng } from './rng';
import { Side, View, ViewTower, ViewUnit } from './game';

/** Legacy labels mapped onto continuous strength for sims / URL overrides. */
export type Difficulty = 'easy' | 'normal' | 'hard';

export const DIFF_STRENGTH: Record<Difficulty, number> = {
  easy: 0.22,
  normal: 0.55,
  hard: 0.88,
};

/** @deprecated discrete personas kept for reference / old sim flags */
export const PERSONAS: Record<Difficulty, PersonaContinuous> = {
  easy: personaFromStrength(DIFF_STRENGTH.easy),
  normal: personaFromStrength(DIFF_STRENGTH.normal),
  hard: personaFromStrength(DIFF_STRENGTH.hard),
};

// How well row-card answers the column threat, 0..1. This is what the AI "knows" like a human player would.
const COUNTER: Partial<Record<CardId, Partial<Record<CardId, number>>>> = {
  knight: { bones: 0.8, cannon: 0.8, bowmen: 0.6, wyrm: 0.7, knight: 0.5, bomber: 0.4, raider: 0.3, rats: 0.2, fireball: 0.1 },
  colossus: { cannon: 1, bones: 0.9, wyrm: 0.7, bowmen: 0.65, knight: 0.5, bomber: 0.3, rats: 0.3, raider: 0.2, colossus: 0.3 },
  bowmen: { knight: 0.7, bones: 0.7, wyrm: 0.6, raider: 0.4, bomber: 0.5, fireball: 0.6, cannon: 0.4, rats: 0.3 },
  bones: { bomber: 1, fireball: 0.9, wyrm: 0.8, knight: 0.5, bowmen: 0.5, cannon: 0.3, rats: 0.2 },
  wyrm: { bowmen: 1, wyrm: 0.6, fireball: 0.4 },
  bomber: { knight: 0.7, bones: 0.7, wyrm: 0.6, fireball: 0.7, raider: 0.3, bowmen: 0.5, cannon: 0.4, rats: 0.4 },
  rats: { bomber: 0.9, fireball: 0.5, knight: 0.6, bowmen: 0.6, wyrm: 0.6, cannon: 0.6, bones: 0.5 },
  raider: { cannon: 1, knight: 0.7, bones: 0.8, bowmen: 0.6, rats: 0.5, wyrm: 0.6, bomber: 0.3 },
};

interface FUnit extends ViewUnit {
  fy: number;
}

function resolveStrength(v: number | Difficulty): number {
  if (typeof v === 'string') return DIFF_STRENGTH[v];
  return Math.max(0, Math.min(1, v));
}

export class AI {
  private nextThink: number;
  private rng: Rng;
  private p: PersonaContinuous;
  private pushThreshold: number;
  private lastPlay = 0;
  private pushLane: 0 | 1 = 0;
  private lastLaneSwitch = -99;
  /** Continuous strength 0..1 used this match. */
  readonly strength: number;
  /** Legacy label nearest to strength (for debug HUD). */
  readonly diff: Difficulty;

  constructor(
    public side: Side,
    strengthOrDiff: number | Difficulty = 0.55,
    seed = 1,
  ) {
    this.strength = resolveStrength(strengthOrDiff);
    this.diff =
      this.strength < 0.38 ? 'easy' : this.strength < 0.72 ? 'normal' : 'hard';
    this.rng = new Rng(seed * 7919 + side * 31 + 5);
    this.p = personaFromStrength(this.strength);
    // Aggression shifts push threshold down when high
    const [lo, hi] = this.p.pushElixir;
    const aggShift = (1 - this.p.aggression) * 1.2;
    this.pushThreshold = this.rng.range(lo + aggShift, hi + aggShift * 0.5);
    this.nextThink = this.rng.range(2.2, 4);
  }

  get elixirBias() {
    return this.p.elixirBias;
  }

  private fy(y: number) {
    return this.side === 0 ? y : ARENA_H - y;
  }

  private enemyElixirEstimate(v: View) {
    let e = ELIXIR_START;
    let last = 0;
    const log = v.enemyLog;
    const regenAt = (a: number, b: number) => {
      if (b <= a) return 0;
      const norm = Math.max(0, Math.min(b, DOUBLE_AT) - Math.min(a, DOUBLE_AT));
      const dbl = Math.max(0, b - Math.max(a, DOUBLE_AT));
      return (norm + dbl * 2) * ELIXIR_REGEN;
    };
    for (const l of log) {
      e = Math.min(ELIXIR_MAX, e + regenAt(last, l.t));
      e -= CARDS[l.card].cost;
      last = l.t;
    }
    e = Math.min(ELIXIR_MAX, e + regenAt(last, v.t));
    return Math.max(0, e);
  }

  /** Subtle rubber-band: ±8% reaction when crown gap ≥ 2. */
  private reactMul(v: View): number {
    const my = v.ownCrowns;
    const foeCrowns = v.enemyCrowns;
    const gap = foeCrowns - my;
    if (gap >= 2) return 0.92; // behind → slightly faster
    if (gap <= -2) return 1.08; // ahead → slightly slower
    return 1;
  }

  update(v: View) {
    if (v.over || v.t < this.nextThink) return;
    const rm = this.reactMul(v);
    this.nextThink = v.t + this.rng.range(...this.p.react) * rm;
    if (this.rng.next() < this.p.idle) return;
    if (this.think(v)) this.nextThink += this.rng.range(0.25, 0.6) * rm;
  }

  private place(v: View, x: number, fy: number, card: CardId, i: number): boolean {
    const j = this.p.placeJitter;
    for (let k = 0; k < 8; k++) {
      const px = Math.min(17, Math.max(1, x + (this.rng.next() - 0.5) * 2 * j * (k === 0 ? 1 : 1 + k * 0.4)));
      const py = Math.min(31, Math.max(1, fy + (this.rng.next() - 0.5) * j * 1.2 + k * 0.4));
      const wy = this.fy(py);
      const sx = Math.floor(px) + 0.5;
      const sy = Math.floor(wy) + 0.5;
      if (v.canDeploy(sx, sy, card)) {
        const ok = v.play(i, sx, sy);
        if (ok) this.lastPlay = v.t;
        return ok;
      }
    }
    return false;
  }

  private think(v: View): boolean {
    const el = v.elixir;
    const hand = v.hand;
    const all = v.units.map((u) => ({ ...u, fy: this.fy(u.y) }) as FUnit);
    const foes = all.filter((u) => u.side !== v.side && !u.building);
    const friends = all.filter((u) => u.side === v.side);
    const myTowers = v.towers.filter((t) => t.side === v.side);
    const foeTowers = v.towers.filter((t) => t.side !== v.side);

    const affordable = hand.map((c, i) => ({ c, i })).filter((h) => CARDS[h.c].cost <= el + 1e-6);

    // Spells
    const sp = affordable.find((h) => CARDS[h.c].kind === 'spell');
    if (sp && this.trySpell(v, sp, foes, foeTowers, el)) return true;

    // Defense per lane
    const lanes: { need: number; foes: FUnit[]; lane: 0 | 1 }[] = [];
    for (const lane of [0, 1] as const) {
      const inLane = (x: number) => (lane === 0 ? x < 9 : x >= 9);
      const th = foes.filter((u) => inLane(u.x) && (u.flying ? u.fy > 12 - this.p.defendLead : u.fy > 15 - this.p.defendLead));
      let need = 0;
      for (const u of th) need += u.value * (u.hp / u.maxHp) * (u.fy > 20 ? 1.3 : 1);
      const def = friends
        .filter((u) => inLane(u.x) && u.fy > 14)
        .reduce((s, u) => s + u.value * (u.hp / u.maxHp), 0);
      need -= def * 0.8;
      lanes.push({ need, foes: th, lane });
    }
    lanes.sort((a, b) => b.need - a.need);
    const top = lanes[0];
    if (top.need > 0.8 && top.foes.length) {
      if (this.defend(v, top.foes, top.lane, affordable, el, myTowers)) return true;
      return false;
    }

    // Overflow dump
    if (el >= 9.5 && affordable.length) {
      const cheap = affordable
        .filter((h) => CARDS[h.c].kind !== 'spell')
        .sort((a, b) => CARDS[a.c].cost - CARDS[b.c].cost)[0];
      if (cheap && this.pushWith(v, cheap, friends, foeTowers, true)) return true;
    }

    // Offense / support
    const estEnemy = this.enemyElixirEstimate(v);
    let threshold = this.pushThreshold;
    if (this.p.punish && estEnemy < 3) threshold = Math.min(threshold, 6);
    const pushers = friends.filter((u) => u.fy < 23 && !u.building);
    const pushVal = pushers.reduce((s, u) => s + u.value * (u.hp / u.maxHp), 0);
    if (pushVal >= 2.5) {
      const lead = pushers.sort((a, b) => b.value * b.hp - a.value * a.hp)[0];
      if (this.support(v, lead, affordable.filter((h) => CARDS[h.c].cost <= el - this.reserveNow(v)), el)) return true;
    }
    if (el >= threshold && affordable.length) {
      const [lo, hi] = this.p.pushElixir;
      const aggShift = (1 - this.p.aggression) * 1.2;
      this.pushThreshold = this.rng.range(lo + aggShift, hi + aggShift * 0.5);
      return this.startPush(v, affordable.filter((h) => CARDS[h.c].cost <= el - Math.min(this.reserveNow(v), el - 4.5)), friends, foeTowers, el, estEnemy);
    }
    return false;
  }

  private reserveNow(v: View) {
    const late = v.overtime || v.t > 160;
    return late ? 0 : this.p.reserve;
  }

  private trySpell(v: View, sp: { c: CardId; i: number }, foes: FUnit[], foeTowers: ViewTower[], el: number): boolean {
    const def = CARDS[sp.c].spell!;
    let best = 0;
    let bx = 0;
    let by = 0;
    const cands: { x: number; y: number }[] = foes.map((u) => ({ x: u.x, y: u.y }));
    for (const t of foeTowers) if (t.alive && t.hp <= def.dmg * def.towerMul + 1) cands.push({ x: t.x, y: t.y });
    for (const c of cands) {
      let val = 0;
      for (const u of foes) {
        if (Math.hypot(u.x - c.x, u.y - c.y) <= def.radius) val += u.value * Math.min(1, def.dmg / u.hp) * (u.hp / u.maxHp > 0.4 ? 1 : 1.2);
      }
      for (const t of foeTowers) {
        if (!t.alive || Math.hypot(t.x - c.x, t.y - c.y) > def.radius + 1.2) continue;
        const d = def.dmg * def.towerMul;
        val += d >= t.hp ? (t.king ? 12 : 5) : 0.35 * (d / t.maxHp) * 4;
      }
      if (val > best) {
        best = val;
        bx = c.x;
        by = c.y;
      }
    }
    const need = CARDS[sp.c].cost * this.p.spellFactor;
    const fire = this.p.smartSpell || this.rng.next() < 0.35 + this.p.choiceQuality * 0.5;
    if (best >= need && fire) {
      if (!v.canDeploy(bx, by, sp.c)) return false;
      return v.play(sp.i, bx, by);
    }
    return false;
  }

  private defend(
    v: View,
    th: FUnit[],
    lane: 0 | 1,
    affordable: { c: CardId; i: number }[],
    el: number,
    myTowers: ViewTower[],
  ): boolean {
    const comp: Partial<Record<CardId, number>> = {};
    let total = 0;
    for (const u of th) {
      const w = u.value * (u.hp / u.maxHp);
      comp[u.card] = (comp[u.card] ?? 0) + w;
      total += w;
    }
    const lead = th.slice().sort((a, b) => b.fy - a.fy)[0];
    let best: { c: CardId; i: number } | null = null;
    let bs = 0;
    for (const h of affordable) {
      if (CARDS[h.c].kind === 'spell') continue;
      let s = 0;
      for (const k of Object.keys(comp) as CardId[]) s += ((comp[k] ?? 0) / total) * (COUNTER[k]?.[h.c] ?? 0.25);
      s = s / Math.pow(CARDS[h.c].cost, 0.3);
      // choiceQuality blends true score with random; errorRate still injects mistakes
      const q = this.p.choiceQuality;
      s = s * q + this.rng.next() * (1 - q);
      if (this.rng.next() < this.p.errorRate) s = this.rng.next();
      if (s > bs) {
        bs = s;
        best = h;
      }
    }
    if (!best) return false;
    const urgent = lead.fy > 21 || myTowers.some((t) => t.alive && !t.king && t.hp / t.maxHp < 0.4);
    if (!urgent && bs < 0.35 && el < 8) return false;
    const card = best.c;
    const c = CARDS[card];
    const laneX = lane === 0 ? 3.5 : 14.5;
    let x = lead.x;
    let y = Math.min(24, Math.max(18.5, lead.fy + 3));
    const t = c.tags;
    if (card === 'cannon') {
      x = laneX + (lane === 0 ? 2.5 : -2.5);
      y = 21;
    } else if (t.includes('ranged') || t.includes('air')) {
      x = laneX + (lane === 0 ? 1 : -1);
      y = Math.max(y, 25.5);
    } else if (card === 'bones' || card === 'rats') {
      y = Math.min(y, 21);
    } else {
      y = Math.max(y, 21);
    }
    if (lead.fy < 17) y = Math.max(y, 22);
    return this.place(v, x, y, card, best.i);
  }

  private startPush(
    v: View,
    affordable: { c: CardId; i: number }[],
    friends: FUnit[],
    foeTowers: ViewTower[],
    el: number,
    estEnemy: number,
  ): boolean {
    const order: CardId[] = ['colossus', 'raider', 'knight', 'wyrm', 'bones', 'bowmen', 'bomber', 'cannon', 'rats'];
    if (this.rng.next() > this.p.choiceQuality * 0.85) this.rng.shuffle(order);
    if (this.rng.next() < this.p.errorRate) this.rng.shuffle(order);
    let pick: { c: CardId; i: number } | null = null;
    for (const c of order) {
      const h = affordable.find((a) => a.c === c);
      if (!h) continue;
      if (c === 'cannon') continue;
      if (c === 'raider' && this.p.punish && estEnemy > 5 && this.rng.next() < 0.6) continue;
      pick = h;
      break;
    }
    if (!pick) return false;
    return this.pushWith(v, pick, friends, foeTowers, false);
  }

  private chooseLane(v: View, friends: FUnit[], foeTowers: ViewTower[]): 0 | 1 {
    const score = (lane: 0 | 1) => {
      const tw = foeTowers.find((t) => !t.king && t.lane === lane);
      let s = 0;
      if (!tw || !tw.alive) s += 3;
      else s += (1 - tw.hp / tw.maxHp) * 3;
      const f = friends.filter((u) => (lane === 0 ? u.x < 9 : u.x >= 9) && u.fy < 22).length;
      s += Math.min(f, 2) * 0.5;
      s += this.rng.next() * (1.2 + (1 - this.strength) * 2);
      return s;
    };
    return score(0) >= score(1) ? 0 : 1;
  }

  private pushWith(
    v: View,
    pick: { c: CardId; i: number },
    friends: FUnit[],
    foeTowers: ViewTower[],
    dump: boolean,
  ): boolean {
    if (v.t - this.lastLaneSwitch > 14) {
      this.pushLane = this.chooseLane(v, friends, foeTowers);
      this.lastLaneSwitch = v.t;
    }
    const lane = this.pushLane;
    const laneX = lane === 0 ? 3.5 : 14.5;
    const c = CARDS[pick.c];
    let y = 27.5;
    if (pick.c === 'raider') y = 19.5;
    if (c.tags.includes('ranged') || pick.c === 'wyrm') y = 26;
    if (dump) y = 27;
    if (pick.c === 'cannon') y = 20;
    return this.place(v, laneX + (lane === 0 ? 0.5 : -0.5), y, pick.c, pick.i);
  }

  private support(v: View, lead: FUnit, affordable: { c: CardId; i: number }[], el: number): boolean {
    const pref: CardId[] = ['bowmen', 'wyrm', 'bomber', 'bones', 'knight', 'rats'];
    for (const c of pref) {
      const h = affordable.find((a) => a.c === c);
      if (!h) continue;
      if (el < CARDS[c].cost + 0.5) continue;
      if (lead.card === 'wyrm' && c === 'wyrm') continue;
      const y = Math.min(28, lead.fy + (c === 'bones' || c === 'knight' ? 1.5 : 3.2));
      return this.place(v, lead.x, y, c, h.i);
    }
    return false;
  }
}
