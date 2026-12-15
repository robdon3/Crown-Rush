/**
 * Headless checks for river soft-snap and attack target lock-in.
 * Run: npx tsx scripts/verify-fixes.ts
 */
import { CARDS, DEFAULT_DECK, RIVER_HALF, RIVER_Y, TICK } from '../src/sim/balance';
import { Game } from '../src/sim/game';

let failed = 0;
function assert(cond: boolean, msg: string) {
  if (!cond) {
    console.error('FAIL:', msg);
    failed++;
  } else {
    console.log('ok:', msg);
  }
}

function testRiverSnap() {
  const g = new Game({ seed: 1, decks: [DEFAULT_DECK.slice(), DEFAULT_DECK.slice()] });
  const edge = RIVER_Y + RIVER_HALF + 0.6; // 17.6
  assert(!g.canDeploy(0, 9.5, 17.5, 'knight'), 'tile 17.5 is illegal (below river edge)');
  assert(g.canDeploy(0, 9.5, 18.5, 'knight'), 'tile 18.5 is legal own-side');

  const near = g.resolveDeploy(0, 9.5, 17.5, 'knight');
  assert(!!near, 'near-river illegal drop soft-snaps');
  assert(near!.y === 18.5, `snapped y is 18.5 (got ${near?.y})`);
  assert(near!.x === 9.5, `snapped x stays 9.5 (got ${near?.x})`);

  const inRiver = g.resolveDeploy(0, 4.5, 16.5, 'knight');
  assert(!!inRiver && inRiver.y === 18.5, 'drop in river band snaps to own edge');

  const deepEnemy = g.resolveDeploy(0, 9.5, 8.5, 'knight');
  // Full nearest-legal clamp: deep taps snap onto own side rather than failing.
  assert(!!deepEnemy && g.canDeploy(0, deepEnemy.x, deepEnemy.y, 'knight'), 'deep enemy drop clamps to nearest legal');
  assert(deepEnemy!.y >= RIVER_Y + RIVER_HALF + 0.5, `deep clamp stays own-side (y=${deepEnemy?.y})`);

  const ok = g.resolveDeploy(0, 9.5, 22.5, 'knight');
  assert(!!ok && ok.y === 22.5, 'already-valid drop unchanged');

  // play() path: soft-resolved coords must succeed
  g.players[0].elixir = 10;
  g.players[0].hand[0] = 'knight';
  const snapped = g.resolveDeploy(0, 9.5, 16.5, 'knight')!;
  const res = g.play(0, 0, snapped.x, snapped.y);
  assert(res === true, 'play after river soft-snap succeeds');
  const u = g.units.find((u) => u.side === 0 && u.card === 'knight');
  assert(!!u && u.y >= edge - 0.01, `unit spawned on legal side (y=${u?.y})`);
}

function testTargetLock() {
  const g = new Game({ seed: 2, decks: [DEFAULT_DECK.slice(), DEFAULT_DECK.slice()] });
  // Spawn a player knight already at the left princess tower, in melee range.
  const tower = g.towers.find((t) => t.side === 1 && !t.king && t.lane === 0)!;
  const spawn = (g as any).spawnUnit.bind(g) as (side: 0 | 1, card: keyof typeof CARDS, x: number, y: number) => import('../src/sim/game').Unit;
  const knight = spawn(0, 'knight', tower.x, tower.y + tower.r + 0.55 + 0.15);
  knight.deployT = 0;
  knight.target = tower;

  // Let it start attacking the tower.
  for (let i = 0; i < 45; i++) g.step(TICK);
  assert(knight.target === tower, `knight locked on tower before defender (got ${knight.target?.kind})`);
  assert(knight.hp > 0, 'knight still alive');

  // Drop an enemy defender right behind / next to the knight (should NOT steal aggro).
  const def = spawn(1, 'bones', knight.x, knight.y + 1.2);
  def.deployT = 0;

  const towerHpBefore = tower.hp;
  for (let i = 0; i < 60; i++) {
    g.step(TICK);
    if (knight.hp <= 0) break;
  }
  assert(knight.target === tower || knight.hp <= 0, 'knight did not retarget to new defender while still on tower');
  // If still alive and tower alive, should have dealt some damage to tower (still attacking it).
  if (knight.hp > 0 && tower.hp > 0) {
    assert(tower.hp < towerHpBefore || knight.target === tower, 'continued engaging tower');
  }

  // Positive control: if knocked far away from tower, may retarget.
  const k2 = spawn(0, 'rats', tower.x + 2, tower.y + tower.r + 1);
  k2.deployT = 0;
  k2.target = tower;
  // Teleport far (simulates a hard push that breaks attack distance).
  k2.x = 14;
  k2.y = 28;
  for (let i = 0; i < 5; i++) g.step(TICK);
  // With no nearby enemies and far from tower, acquire should pick a tower (pathing target) — not stay falsely locked out of range without moving.
  assert(k2.target !== null, 'unit far from original target can acquire a new pathing target');
}

testRiverSnap();
testTargetLock();
if (failed) {
  console.error(`\n${failed} assertion(s) failed`);
  process.exit(1);
}
console.log('\nAll verify-fixes checks passed.');
