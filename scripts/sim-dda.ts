/**
 * DDA adaptation harness.
 * Scripted strong bot and weak (novice) bot each play N matches vs adaptive AI.
 * Expectation: opponent strength moves opposite directions and settles near ~50% WR.
 *
 * Usage: npx tsx scripts/sim-dda.ts [--n=20] [--out=/path]
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { ALL_CARDS, CARDS, CardId, ELIXIR_MAX, MATCH_TIME, OVERTIME, TICK } from '../src/sim/balance';
import { AI } from '../src/sim/ai';
import {
  MAX_STRENGTH_STEP,
  PlayerSkillState,
  applyMatchUpdate,
  defaultSkillState,
  personaFromStrength,
  signalsFromMatch,
} from '../src/sim/dda';
import { Game, Side } from '../src/sim/game';
import { Rng } from '../src/sim/rng';

const args = new Map<string, string>();
for (const a of process.argv.slice(2)) {
  const t = a.replace(/^--/, '');
  const i = t.indexOf('=');
  args.set(i < 0 ? t : t.slice(0, i), i < 0 ? 'true' : t.slice(i + 1));
}
const N = Number(args.get('n') ?? 20);
const outDir = args.get('out') ?? '/tmp/royale-dda-sim';
mkdirSync(outDir, { recursive: true });

const DECK: CardId[] = ['colossus', 'knight', 'bowmen', 'bomber', 'bones', 'fireball', 'wyrm', 'rats'];

class NoviceBot {
  next = 3;
  constructor(
    public side: Side,
    public rng: Rng,
  ) {}
  update(g: Game) {
    if (g.t < this.next) return;
    this.next = g.t + this.rng.range(1.5, 4);
    const p = g.players[this.side];
    const opts = p.hand.map((c, i) => ({ c, i })).filter((h) => CARDS[h.c].cost <= p.elixir);
    if (!opts.length) return;
    const h = this.rng.pick(opts);
    for (let k = 0; k < 10; k++) {
      let x = this.rng.range(1, 17);
      let y = this.side === 0 ? this.rng.range(18, 28) : this.rng.range(4, 14);
      if (CARDS[h.c].kind === 'spell') {
        const foe = g.units.filter((u) => u.side !== this.side);
        if (!foe.length) return;
        const u = this.rng.pick(foe);
        x = u.x;
        y = u.y;
      }
      if (g.canDeploy(this.side, x, y, h.c)) {
        g.play(this.side, h.i, x, y);
        return;
      }
    }
  }
}

interface Point {
  i: number;
  rating: number;
  strength: number;
  dStrength: number;
  outcome: string;
  winRate: number;
}

function runSeries(label: string, playerKind: 'strong' | 'weak', seed0: number): { points: Point[]; finalWr: number } {
  let skill: PlayerSkillState = defaultSkillState();
  // Start mid so both directions have room (keep rating↔strength consistent)
  skill.strength = 0.45;
  skill.rating = 600 + skill.strength * 1000;
  const points: Point[] = [];
  let wins = 0;
  let decided = 0;

  for (let i = 0; i < N; i++) {
    const seed = seed0 + i * 17;
    const strengthBefore = skill.strength;
    const persona = personaFromStrength(strengthBefore);
    const g = new Game({
      seed,
      decks: [DECK, DECK],
      elixirBias: [0, persona.elixirBias],
    });
    const foe = new AI(1, strengthBefore, seed + 1000);
    const strong = new AI(0, 0.92, seed + 7);
    const weak = new NoviceBot(0, new Rng(seed * 13 + 7));
    const leaked = [0, 0];
    const v1 = g.view(1);

    while (g.phase !== 'ended') {
      if (playerKind === 'strong') strong.update(g.view(0));
      else weak.update(g);
      foe.update(v1);
      g.step(TICK);
      if (g.players[0].elixir >= ELIXIR_MAX - 0.05) leaked[0] += TICK;
      if (g.players[1].elixir >= ELIXIR_MAX - 0.05) leaked[1] += TICK;
      if (g.t > MATCH_TIME + OVERTIME + 5) break;
    }

    const towerHp = (side: Side) => g.towersOf(side).reduce((n, t) => n + Math.max(0, t.hp), 0);
    const signals = signalsFromMatch({
      winner: g.winner,
      crowns: [g.players[0].crowns, g.players[1].crowns],
      towerHp: [towerHp(0), towerHp(1)],
      spent: [g.players[0].spent, g.players[1].spent],
      leaked: [leaked[0], leaked[1]],
      matchLength: g.t,
      streak: skill.streak,
    });
    const before = { ...skill, strength: strengthBefore };
    skill = applyMatchUpdate(before, signals);
    const dS = skill.strength - strengthBefore;
    if (Math.abs(dS) > MAX_STRENGTH_STEP + 1e-9) {
      throw new Error(`${label} match ${i}: strength jump ${dS} exceeds bound ${MAX_STRENGTH_STEP}`);
    }
    if (g.winner !== null) {
      decided++;
      if (g.winner === 0) wins++;
    }
    const winRate = decided ? wins / decided : 0;
    points.push({
      i: i + 1,
      rating: skill.rating,
      strength: skill.strength,
      dStrength: dS,
      outcome: signals.outcome,
      winRate,
    });
  }

  return { points, finalWr: decided ? wins / decided : 0 };
}

const t0 = Date.now();
const strong = runSeries('strong', 'strong', 100);
const weak = runSeries('weak', 'weak', 200);
const elapsed = ((Date.now() - t0) / 1000).toFixed(1);

const lines: string[] = [];
const log = (s: string) => {
  console.log(s);
  lines.push(s);
};

log(`=== DDA simulation n=${N} (${elapsed}s) ===`);
log(`MAX_STRENGTH_STEP=${MAX_STRENGTH_STEP} (bound on consecutive-match |Δstrength|)`);
log('');
log('--- Strong bot (side0 strength≈0.92) vs adaptive AI ---');
log('match  outcome  rating  strength  dStr     rollingWR');
for (const p of strong.points) {
  log(
    `${String(p.i).padStart(5)}  ${p.outcome.padEnd(6)}  ${p.rating.toFixed(0).padStart(6)}  ${p.strength.toFixed(3).padStart(8)}  ${(p.dStrength >= 0 ? '+' : '') + p.dStrength.toFixed(3)}  ${(p.winRate * 100).toFixed(1)}%`,
  );
}
log(
  `strong final: strength ${strong.points[0].strength.toFixed(3)} → ${strong.points[N - 1].strength.toFixed(3)}  WR ${(strong.finalWr * 100).toFixed(1)}%`,
);
log('');
log('--- Weak/novice bot vs adaptive AI ---');
log('match  outcome  rating  strength  dStr     rollingWR');
for (const p of weak.points) {
  log(
    `${String(p.i).padStart(5)}  ${p.outcome.padEnd(6)}  ${p.rating.toFixed(0).padStart(6)}  ${p.strength.toFixed(3).padStart(8)}  ${(p.dStrength >= 0 ? '+' : '') + p.dStrength.toFixed(3)}  ${(p.winRate * 100).toFixed(1)}%`,
  );
}
log(
  `weak final: strength ${weak.points[0].strength.toFixed(3)} → ${weak.points[N - 1].strength.toFixed(3)}  WR ${(weak.finalWr * 100).toFixed(1)}%`,
);

const early = Math.min(5, N);
const strongEarlyDelta =
  strong.points[early - 1].strength - (0.45); // vs start strength
const weakEarlyDelta = weak.points[early - 1].strength - 0.45;
const strongPeak = Math.max(...strong.points.map((p) => p.strength));
const weakFloor = Math.min(...weak.points.map((p) => p.strength));
const strongUp = strongEarlyDelta > 0 || strongPeak > 0.45 + 0.1;
const weakDown = weakEarlyDelta < 0 || weakFloor < 0.45 - 0.1;
log('');
log(
  `direction check: strong→harder=${strongUp} (earlyΔ=${strongEarlyDelta.toFixed(3)}, peak=${strongPeak.toFixed(3)})  weak→easier=${weakDown} (earlyΔ=${weakEarlyDelta.toFixed(3)}, floor=${weakFloor.toFixed(3)})`,
);
log(
  `settle near 50%: strong WR=${(strong.finalWr * 100).toFixed(1)}% weak WR=${(weak.finalWr * 100).toFixed(1)}%`,
);

const json = {
  n: N,
  maxStrengthStep: MAX_STRENGTH_STEP,
  strong: strong.points,
  weak: weak.points,
  strongFinalWr: strong.finalWr,
  weakFinalWr: weak.finalWr,
  strongStrengthDelta: strong.points[N - 1].strength - strong.points[0].strength,
  weakStrengthDelta: weak.points[N - 1].strength - weak.points[0].strength,
};
writeFileSync(`${outDir}/sim-dda.txt`, lines.join('\n') + '\n');
writeFileSync(`${outDir}/sim-dda.json`, JSON.stringify(json, null, 2));
console.log(`wrote ${outDir}/sim-dda.txt and sim-dda.json`);

void ALL_CARDS;
