import {
  PlayerSkillState,
  defaultSkillState,
  parseState,
  applyMatchUpdate,
  MatchSignals,
  MatchHistoryEntry,
} from '../sim/dda';
import { sql } from './db';

interface Row {
  user_sub: string;
  rating: number;
  strength: number;
  streak: number;
  matches: number;
  wins: number;
  losses: number;
  draws: number;
  history: MatchHistoryEntry[] | string;
  updated_at: string | Date;
}

function rowToState(row: Row): PlayerSkillState {
  const history = typeof row.history === 'string' ? JSON.parse(row.history) : row.history;
  return {
    rating: Number(row.rating),
    strength: Number(row.strength),
    streak: Number(row.streak),
    matches: Number(row.matches),
    wins: Number(row.wins),
    losses: Number(row.losses),
    draws: Number(row.draws),
    history: Array.isArray(history) ? history : [],
    updatedAt: new Date(row.updated_at).getTime(),
  };
}

export async function getPlayerSkill(userSub: string): Promise<PlayerSkillState> {
  const rows = await sql<Row>('select * from player_skill where user_sub = $1', [userSub]);
  if (!rows.length) return defaultSkillState();
  return rowToState(rows[0]);
}

export async function savePlayerSkill(userSub: string, state: PlayerSkillState): Promise<PlayerSkillState> {
  const historyJson = JSON.stringify(state.history ?? []);
  await sql(
    `insert into player_skill
      (user_sub, rating, strength, streak, matches, wins, losses, draws, history, updated_at)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb, to_timestamp($10::double precision / 1000.0))
     on conflict (user_sub) do update set
      rating = excluded.rating,
      strength = excluded.strength,
      streak = excluded.streak,
      matches = excluded.matches,
      wins = excluded.wins,
      losses = excluded.losses,
      draws = excluded.draws,
      history = excluded.history,
      updated_at = excluded.updated_at`,
    [
      userSub,
      state.rating,
      state.strength,
      state.streak,
      state.matches,
      state.wins,
      state.losses,
      state.draws,
      historyJson,
      state.updatedAt,
    ],
  );
  return state;
}

export async function recordMatch(userSub: string, signals: MatchSignals): Promise<PlayerSkillState> {
  const prev = await getPlayerSkill(userSub);
  const next = applyMatchUpdate(prev, signals);
  return savePlayerSkill(userSub, next);
}

export async function putPlayerSkill(userSub: string, raw: unknown): Promise<PlayerSkillState> {
  const parsed = parseState(raw);
  if (!parsed) throw new Error('invalid_state');
  return savePlayerSkill(userSub, parsed);
}
