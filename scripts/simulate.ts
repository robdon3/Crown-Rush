import * as B from '../src/sim/balance';
import { ALL_CARDS, CARDS, CardId, MATCH_TIME, OVERTIME, TICK } from '../src/sim/balance';
import { Game, Side, Stats } from '../src/sim/game';
import { AI, Difficulty, PERSONAS } from '../src/sim/ai';
import { Rng } from '../src/sim/rng';

const args = new Map<string, string>();
for (const a of process.argv.slice(2)) {
  const t = a.replace(/^--/, '');
  const i = t.indexOf('=');
  args.set(i < 0 ? t : t.slice(0, i), i < 0 ? 'true' : t.slice(i + 1));
}
// --set=PRINCESS.hp=1300,CARDS.knight.unit.hp=1500 : override balance numbers for experiments
for (const kv of (args.get('set') ?? '').split(',').filter(Boolean)) {
  const [path, val] = kv.split('=');
  const parts = path.split('.');
  let o: any = B;
  for (const k of parts.slice(0, -1)) o = o[k];
  o[parts[parts.length - 1]] = Number(val);
}
for (const kv of (args.get('persona') ?? '').split(',').filter(Boolean)) {
  const [path, val] = kv.split('=');
  const [d, k] = path.split('.');
  (PERSONAS as any)[d][k] = val === 'true' ? true : val === 'false' ? false : val.includes('/') ? val.split('/').map(Number) : Number(val);
}
const N = Number(args.get('n') ?? 300);
const diffA = (args.get('a') ?? 'hard') as Difficulty;
const diffB = (args.get('b') ?? 'hard') as Difficulty;
const mode = args.get('mode') ?? 'random';
const seed0 = Number(args.get('seed') ?? 1);

interface Result {
  winner: Side | null;
  t: number;
  crowns: [number, number];
  king: boolean;
  decks: [CardId[], CardId[]];
  ot: boolean;
  stats: Stats;
  first: number;
  lead120: number;
  waste: number[];
}

function runMatch(decks: [CardId[], CardId[]], da: Difficulty, db: Difficulty, seed: number): Result {
  let first = -1;
  let lead120 = 0;
  const waste = [0, 0];
  const g = new Game({ seed, decks, collectStats: true, onEvent: (e) => { if (e.type === 'tower' && first < 0) first = g.t; } });
  const ais = [new AI(0, da, seed), new AI(1, db, seed + 1000)];
  const views = [g.view(0), g.view(1)];
  while (g.phase !== 'ended') {
    ais[0].update(views[0]);
    ais[1].update(views[1]);
    g.step(TICK);
    if (g.players[0].elixir >= 9.95) waste[0] += TICK;
    if (g.players[1].elixir >= 9.95) waste[1] += TICK;
    if (lead120 === 0 && g.t >= 120) lead120 = Math.sign(g.players[0].crowns - g.players[1].crowns) || 0.001;
    if (g.t > MATCH_TIME + OVERTIME + 5) break;
  }
  return {
    first,
    lead120,
    waste,
    winner: g.winner,
    t: g.t,
    crowns: [g.players[0].crowns, g.players[1].crowns],
    king: g.kingOf(0).dead || g.kingOf(1).dead,
    decks,
    ot: g.t > MATCH_TIME,
    stats: g.stats!,
  };
}

// A novice stand-in: plays a random affordable card on a random legal spot every 1.5-4s, no counters, no planning.
class NoviceBot {
  next = 3;
  constructor(public side: Side, public rng: Rng) {}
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

function runNovice(decks: [CardId[], CardId[]], db: Difficulty, seed: number): Result {
  const g = new Game({ seed, decks, collectStats: true });
  const ai = new AI(1, db, seed + 1000);
  const bot = new NoviceBot(0, new Rng(seed * 13 + 7));
  const v = g.view(1);
  while (g.phase !== 'ended') {
    bot.update(g);
    ai.update(v);
    g.step(TICK);
    if (g.t > MATCH_TIME + OVERTIME + 5) break;
  }
  return { first: -1, lead120: 0, waste: [0, 0], winner: g.winner, t: g.t, crowns: [g.players[0].crowns, g.players[1].crowns], king: g.kingOf(0).dead || g.kingOf(1).dead, decks, ot: g.t > MATCH_TIME, stats: g.stats! };
}

function randomDeck(rng: Rng): CardId[] {
  for (;;) {
    const d = rng.shuffle(ALL_CARDS.slice()).slice(0, 8);
    const hasTroopAny = d.filter((c) => CARDS[c].kind !== 'spell').length >= 6;
    if (hasTroopAny) return d;
  }
}

const pct = (x: number) => (x * 100).toFixed(1).padStart(5) + '%';
const rng = new Rng(seed0 * 977);
const results: Result[] = [];
const t0 = Date.now();

if (mode === 'random') {
  for (let i = 0; i < N; i++) results.push(runMatch([randomDeck(rng), randomDeck(rng)], diffA, diffB, seed0 + i));
} else if (mode === 'novice') {
  for (let i = 0; i < N; i++) results.push(runNovice([randomDeck(rng), randomDeck(rng)], diffB, seed0 + i));
} else if (mode === 'ladder') {
  // same deck both sides, difficulty ladder
  for (let i = 0; i < N; i++) {
    const d = randomDeck(rng);
    results.push(runMatch([d, d], diffA, diffB, seed0 + i));
  }
}

const wins = [0, 0];
let draws = 0;
let sumT = 0;
let kings = 0;
let ots = 0;
const crownDist: Record<string, number> = {};
const lens: number[] = [];
for (const r of results) {
  if (r.winner === null) draws++;
  else wins[r.winner]++;
  sumT += r.t;
  lens.push(r.t);
  if (r.king) kings++;
  if (r.ot) ots++;
  const k = `${r.crowns[0]}-${r.crowns[1]}`;
  crownDist[k] = (crownDist[k] ?? 0) + 1;
}
lens.sort((a, b) => a - b);
console.log(`\n=== ${N} matches, mode=${mode}, side0=${diffA} side1=${diffB} (${((Date.now() - t0) / 1000).toFixed(1)}s) ===`);
console.log(`side0 wins ${pct(wins[0] / N)}  side1 wins ${pct(wins[1] / N)}  draws ${pct(draws / N)}`);
console.log(`avg length ${(sumT / N).toFixed(1)}s  median ${lens[Math.floor(N / 2)].toFixed(1)}s  p10 ${lens[Math.floor(N * 0.1)].toFixed(0)}s  p90 ${lens[Math.floor(N * 0.9)].toFixed(0)}s`);
console.log(`reached overtime ${pct(results.filter((r) => r.t > MATCH_TIME + 0.5).length / N)}  king kills ${pct(kings / N)}  no-tower matches ${pct(results.filter((r) => r.first < 0 && mode !== 'novice').length / N)}`);
const firsts = results.map((r) => r.first).filter((f) => f >= 0).sort((a, b) => a - b);
if (firsts.length) console.log(`first tower falls: median ${firsts[Math.floor(firsts.length / 2)].toFixed(0)}s  p10 ${firsts[Math.floor(firsts.length * 0.1)].toFixed(0)}s  p90 ${firsts[Math.floor(firsts.length * 0.9)].toFixed(0)}s`);
const dec = results.filter((r) => r.winner !== null && r.lead120 !== 0 && Math.abs(r.lead120) > 0.01);
if (dec.length) console.log(`comeback (winner behind on crowns at 2:00) ${pct(dec.filter((r) => Math.sign(r.lead120) === (r.winner === 0 ? -1 : 1)).length / dec.length)} of ${dec.length} decided-by-2:00-lead matches`);
console.log(`elixir at cap: side0 ${pct(results.reduce((a, r) => a + r.waste[0], 0) / sumT)} side1 ${pct(results.reduce((a, r) => a + r.waste[1], 0) / sumT)}`);
console.log(`crown scores (side0-side1): ` + Object.entries(crownDist).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}:${v}`).join('  '));

if (mode === 'random') {
  const rows: any[] = [];
  for (const c of ALL_CARDS) {
    let games = 0;
    let w = 0;
    let dr = 0;
    let played = 0;
    let towerDmg = 0;
    let killed = 0;
    let spent = 0;
    for (const r of results) {
      for (const s of [0, 1] as Side[]) {
        if (!r.decks[s].includes(c)) continue;
        games++;
        if (r.winner === s) w++;
        else if (r.winner === null) dr++;
      }
      played += r.stats.played[c] ?? 0;
      towerDmg += r.stats.towerDmg[c] ?? 0;
      killed += r.stats.valueKilled[c] ?? 0;
      spent += r.stats.spent[c] ?? 0;
    }
    rows.push({ card: c, cost: CARDS[c].cost, games, winRate: (w + dr * 0.5) / games, plays: played / games, towerDmgPerElixir: towerDmg / Math.max(1, spent), valueKilledPerElixir: killed / Math.max(1, spent) });
  }
  console.log('\ncard        cost  inDeckWin%  plays/match  towerDmg/elixir  valueKilled/elixir');
  for (const r of rows.sort((a, b) => b.winRate - a.winRate))
    console.log(`${r.card.padEnd(10)} ${String(r.cost).padStart(4)}   ${pct(r.winRate)}      ${r.plays.toFixed(1).padStart(5)}        ${r.towerDmgPerElixir.toFixed(0).padStart(6)}          ${r.valueKilledPerElixir.toFixed(2).padStart(6)}`);
}
