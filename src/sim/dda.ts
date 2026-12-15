/**
 * Dynamic difficulty adjustment (DDA).
 *
 * Player skill is an Elo-like rating (default 1000). After each match we score
 * performance from win/loss, crown & tower-HP differentials, elixir efficiency /
 * leaked elixir, match length, and recent streak, then update rating vs the AI
 * "opponent" rating implied by the strength used that match.
 *
 * Bound: |Δstrength| ≤ MAX_STRENGTH_STEP (0.08) per consecutive match.
 * Strength maps smoothly onto AI levers (reaction, errors, placement, aggression,
 * elixir bias). Optional in-match rubber-banding stays within ±8% react time.
 */

import { ELIXIR_MAX, ELIXIR_START, MATCH_TIME, OVERTIME } from './balance';

export const RATING_DEFAULT = 1000;
export const RATING_MIN = 400;
export const RATING_MAX = 2000;
/** Max |Δstrength| allowed between consecutive matches. Bound stated in UI + report. */
export const MAX_STRENGTH_STEP = 0.08;
/** How hard a blowout pulls strength toward equilibrium (before the per-match bound). */
export const ADAPT_GAIN = 0.22;
export const HISTORY_KEEP = 20;

export type MatchOutcome = 'win' | 'loss' | 'draw';

export interface MatchSignals {
  outcome: MatchOutcome;
  /** Player crowns − AI crowns. */
  crownDiff: number;
  /** Player remaining tower HP − AI remaining tower HP. */
  towerHpDiff: number;
  /** Player total / AI total max tower HP scale hint (raw remaining). */
  playerTowerHp: number;
  aiTowerHp: number;
  /** Elixir spent by player / AI. */
  playerSpent: number;
  aiSpent: number;
  /** Seconds the player's elixir sat at cap (leaked). */
  playerLeaked: number;
  aiLeaked: number;
  matchLength: number;
  /** Recent win streak entering this match (losses negative). */
  streak: number;
}

export interface MatchHistoryEntry {
  t: number;
  outcome: MatchOutcome;
  ratingBefore: number;
  ratingAfter: number;
  strengthBefore: number;
  strengthAfter: number;
  crownDiff: number;
  matchLength: number;
}

export interface PlayerSkillState {
  rating: number;
  strength: number;
  streak: number;
  matches: number;
  wins: number;
  losses: number;
  draws: number;
  history: MatchHistoryEntry[];
  updatedAt: number;
}

export interface PersonaContinuous {
  react: [number, number];
  errorRate: number;
  placeJitter: number;
  pushElixir: [number, number];
  spellFactor: number;
  smartSpell: boolean;
  punish: boolean;
  defendLead: number;
  reserve: number;
  idle: number;
  /** Applied to AI starting elixir (−1.5 .. +1.5). */
  elixirBias: number;
  /** Aggression: lower = pushes earlier. */
  aggression: number;
  /** Card-choice quality 0..1 (1 = best counters). */
  choiceQuality: number;
}

const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const lerp2 = (a: [number, number], b: [number, number], t: number): [number, number] => [
  lerp(a[0], b[0], t),
  lerp(a[1], b[1], t),
];

/** Map rating → AI strength in [0, 1]. Mid rating (1000) → 0.4. */
export function ratingToStrength(rating: number): number {
  return clamp((rating - 600) / 1000, 0, 1);
}

export function strengthToRating(strength: number): number {
  return clamp(600 + strength * 1000, RATING_MIN, RATING_MAX);
}

/** Smooth continuous persona from strength. */
export function personaFromStrength(s0: number): PersonaContinuous {
  const s = clamp(s0, 0, 1);
  return {
    react: lerp2([2.4, 3.6], [0.28, 0.48], s),
    errorRate: lerp(0.48, 0.02, s),
    placeJitter: lerp(2.3, 0.35, s),
    pushElixir: lerp2([4, 10], [6.5, 9], s),
    spellFactor: lerp(3.2, 1.12, s),
    smartSpell: s >= 0.32,
    punish: s >= 0.52,
    defendLead: lerp(-3.2, 1.4, s),
    reserve: lerp(0, 2.2, s),
    idle: lerp(0.48, 0.015, s),
    elixirBias: lerp(-1.4, 1.2, s),
    aggression: s,
    choiceQuality: lerp(0.15, 0.98, s),
  };
}

/**
 * Performance score in [0, 1] for Elo update.
 * 1 = dominated, 0.5 = even, 0 = crushed.
 */
export function performanceScore(sig: MatchSignals): number {
  let score =
    sig.outcome === 'win' ? 0.72 : sig.outcome === 'draw' ? 0.5 : 0.28;

  // Crown differential (−3..3) → ±0.12
  score += clamp(sig.crownDiff / 3, -1, 1) * 0.12;

  // Tower HP differential (normalize by ~3 towers * ~2500)
  const hpScale = 7500;
  score += clamp(sig.towerHpDiff / hpScale, -1, 1) * 0.08;

  // Elixir efficiency: spent more while winning suggests pressure; leaked hurts
  const spentDiff = sig.playerSpent - sig.aiSpent;
  score += clamp(spentDiff / 40, -1, 1) * 0.04;
  const leakDiff = sig.aiLeaked - sig.playerLeaked;
  score += clamp(leakDiff / 30, -1, 1) * 0.04;

  // Close long matches slightly toward 0.5 (uncertainty)
  const maxT = MATCH_TIME + OVERTIME;
  const lengthFactor = clamp(sig.matchLength / maxT, 0, 1);
  if (lengthFactor > 0.85) score = lerp(score, 0.5, 0.08);

  // Streak dampener: long win streaks score a bit less "surprise", losses a bit more
  if (sig.streak >= 3 && sig.outcome === 'win') score -= 0.03;
  if (sig.streak <= -3 && sig.outcome === 'loss') score += 0.03;

  return clamp(score, 0.02, 0.98);
}

export function expectedScore(playerRating: number, opponentRating: number): number {
  return 1 / (1 + Math.pow(10, (opponentRating - playerRating) / 400));
}

export function defaultSkillState(now = Date.now()): PlayerSkillState {
  const strength = ratingToStrength(RATING_DEFAULT);
  return {
    rating: strengthToRating(strength),
    strength,
    streak: 0,
    matches: 0,
    wins: 0,
    losses: 0,
    draws: 0,
    history: [],
    updatedAt: now,
  };
}

export function applyMatchUpdate(
  prev: PlayerSkillState,
  sig: MatchSignals,
  now = Date.now(),
): PlayerSkillState {
  const strengthBefore = prev.strength;
  const ratingBefore = strengthToRating(strengthBefore);
  const perf = performanceScore(sig);
  // Elo-style expected score from current foe strength (treat player rating ↔ strength)
  const exp = expectedScore(ratingBefore, strengthToRating(strengthBefore));
  // Strength-primary adaptation: move foe difficulty opposite the player's edge
  // so win rate gravitates toward ~50%. Bound by MAX_STRENGTH_STEP.
  let dStrength = (perf - 0.5) * ADAPT_GAIN;
  // If result was more surprising vs expectation, nudge a bit harder
  dStrength += (perf - exp) * 0.06;
  dStrength = clamp(dStrength, -MAX_STRENGTH_STEP, MAX_STRENGTH_STEP);

  const strength = clamp(strengthBefore + dStrength, 0, 1);
  const rating = strengthToRating(strength);

  let streak = prev.streak;
  if (sig.outcome === 'win') streak = streak > 0 ? streak + 1 : 1;
  else if (sig.outcome === 'loss') streak = streak < 0 ? streak - 1 : -1;
  else streak = 0;

  const entry: MatchHistoryEntry = {
    t: now,
    outcome: sig.outcome,
    ratingBefore: prev.rating,
    ratingAfter: rating,
    strengthBefore,
    strengthAfter: strength,
    crownDiff: sig.crownDiff,
    matchLength: sig.matchLength,
  };

  return {
    rating,
    strength,
    streak,
    matches: prev.matches + 1,
    wins: prev.wins + (sig.outcome === 'win' ? 1 : 0),
    losses: prev.losses + (sig.outcome === 'loss' ? 1 : 0),
    draws: prev.draws + (sig.outcome === 'draw' ? 1 : 0),
    history: [entry, ...prev.history].slice(0, HISTORY_KEEP),
    updatedAt: now,
  };
}

/** Collect signals from a finished Game-like snapshot (side 0 = player). */
export function signalsFromMatch(input: {
  winner: 0 | 1 | null;
  crowns: [number, number];
  towerHp: [number, number];
  spent: [number, number];
  leaked: [number, number];
  matchLength: number;
  streak: number;
}): MatchSignals {
  const outcome: MatchOutcome =
    input.winner === 0 ? 'win' : input.winner === 1 ? 'loss' : 'draw';
  return {
    outcome,
    crownDiff: input.crowns[0] - input.crowns[1],
    towerHpDiff: input.towerHp[0] - input.towerHp[1],
    playerTowerHp: input.towerHp[0],
    aiTowerHp: input.towerHp[1],
    playerSpent: input.spent[0],
    aiSpent: input.spent[1],
    playerLeaked: input.leaked[0],
    aiLeaked: input.leaked[1],
    matchLength: input.matchLength,
    streak: input.streak,
  };
}

export function serializeState(s: PlayerSkillState): string {
  return JSON.stringify(s);
}

export function parseState(raw: unknown): PlayerSkillState | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  if (typeof o.rating !== 'number' || typeof o.strength !== 'number') return null;
  return {
    rating: clamp(o.rating, RATING_MIN, RATING_MAX),
    strength: clamp(o.strength, 0, 1),
    streak: typeof o.streak === 'number' ? o.streak : 0,
    matches: typeof o.matches === 'number' ? o.matches : 0,
    wins: typeof o.wins === 'number' ? o.wins : 0,
    losses: typeof o.losses === 'number' ? o.losses : 0,
    draws: typeof o.draws === 'number' ? o.draws : 0,
    history: Array.isArray(o.history) ? (o.history as MatchHistoryEntry[]).slice(0, HISTORY_KEEP) : [],
    updatedAt: typeof o.updatedAt === 'number' ? o.updatedAt : Date.now(),
  };
}

void ELIXIR_MAX;
void ELIXIR_START;
