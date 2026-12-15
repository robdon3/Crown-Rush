/**
 * Real write+read verification of the player_skill store (PGlite locally).
 * Usage: env -u DATABASE_URL npx tsx scripts/verify-db.ts
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dbMode, sql } from '../src/server/db';
import { getPlayerSkill, recordMatch, savePlayerSkill } from '../src/server/player-store';
import { defaultSkillState } from '../src/sim/dda';

const outDir = process.argv[2] || '/tmp/royale-dda-db-verify';
mkdirSync(outDir, { recursive: true });

async function main() {
  const mode = dbMode();
  const lines: string[] = [];
  const log = (s: string) => {
    console.log(s);
    lines.push(s);
  };

  log(`dbMode=${mode}`);
  log(`DATABASE_URL set=${Boolean(process.env.DATABASE_URL?.trim())}`);
  log(`CURSOR_APP_ID set=${Boolean(process.env.CURSOR_APP_ID?.trim())}`);

  const sub = 'verify:dda-write-read';
  await sql('delete from player_skill where user_sub = $1', [sub]);

  const initial = defaultSkillState();
  initial.rating = 1050;
  initial.strength = 0.45;
  await savePlayerSkill(sub, initial);
  log(`wrote rating=${initial.rating} strength=${initial.strength.toFixed(3)}`);

  const read1 = await getPlayerSkill(sub);
  log(`read1 rating=${read1.rating} strength=${read1.strength.toFixed(3)} matches=${read1.matches}`);
  if (read1.rating !== 1050) throw new Error('read mismatch after write');

  const after = await recordMatch(sub, {
    outcome: 'win',
    crownDiff: 2,
    towerHpDiff: 1200,
    playerTowerHp: 4000,
    aiTowerHp: 2800,
    playerSpent: 55,
    aiSpent: 50,
    playerLeaked: 2,
    aiLeaked: 8,
    matchLength: 150,
    streak: 0,
  });
  log(
    `after match rating=${after.rating.toFixed(1)} strength=${after.strength.toFixed(3)} matches=${after.matches} history=${after.history.length}`,
  );

  const read2 = await getPlayerSkill(sub);
  log(`read2 rating=${read2.rating.toFixed(1)} strength=${read2.strength.toFixed(3)} matches=${read2.matches}`);
  if (read2.matches !== 1) throw new Error('match not persisted');
  if (Math.abs(read2.rating - after.rating) > 1e-6) throw new Error('rating drift on second read');

  await sql('delete from player_skill where user_sub = $1', [sub]);
  log('OK write+read verified');
  log(`persistence_backend=${mode === 'postgres' ? 'postgres' : mode === 'pglite' ? 'pglite (local)' : 'unavailable'}`);

  writeFileSync(`${outDir}/db-verify.txt`, lines.join('\n') + '\n');
  console.log(`wrote ${outDir}/db-verify.txt`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
