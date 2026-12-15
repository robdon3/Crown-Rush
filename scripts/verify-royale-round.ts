/**
 * Headless checks for pathing avoidance + tower bridge-range.
 * Run: npx tsx scripts/verify-royale-round.ts
 */
import {
  BRIDGES,
  CARDS,
  DEFAULT_DECK,
  KING,
  PRINCESS,
  RIVER_HALF,
  RIVER_Y,
  TICK,
  TOWER_POS,
} from '../src/sim/balance';
import { Game, Unit } from '../src/sim/game';

let failed = 0;
function assert(cond: boolean, msg: string) {
  if (!cond) {
    console.error('FAIL:', msg);
    failed++;
  } else {
    console.log('ok:', msg);
  }
}

function spawn(g: Game, side: 0 | 1, card: keyof typeof CARDS, x: number, y: number): Unit {
  const fn = (g as any).spawnUnit.bind(g) as (side: 0 | 1, card: keyof typeof CARDS, x: number, y: number) => Unit;
  const u = fn(side, card, x, y);
  u.deployT = 0;
  return u;
}

/** Colossus + second tower-targeting unit in same lane both reach/attack a tower. */
function testColossusPairReachTower() {
  const g = new Game({ seed: 42, decks: [DEFAULT_DECK.slice(), DEFAULT_DECK.slice()] });
  const tower = g.towers.find((t) => t.side === 1 && !t.king && t.lane === 0)!;
  // Spawn both on player side, left lane, heading for left bridge / tower.
  const colo = spawn(g, 0, 'colossus', 3.5, 22);
  const raider = spawn(g, 0, 'raider', 3.2, 23.2);

  const maxT = 45; // seconds of sim time — generous but finite
  const maxSteps = Math.ceil(maxT / TICK);
  let coloHit = false;
  let raiderHit = false;
  let overlapTicks = 0;
  let lastProgress = 0;

  for (let i = 0; i < maxSteps; i++) {
    g.step(TICK);
    if (colo.hp > 0 && raider.hp > 0) {
      const d = Math.hypot(colo.x - raider.x, colo.y - raider.y);
      if (d < (colo.r + raider.r) * 0.55) overlapTicks++;
    }
    const edgeC = Math.hypot(colo.x - tower.x, colo.y - tower.y) - tower.r - colo.r;
    const edgeR = Math.hypot(raider.x - tower.x, raider.y - tower.y) - tower.r - raider.r;
    if (colo.hp > 0 && edgeC <= colo.def.range + 0.6) coloHit = true;
    if (raider.hp > 0 && edgeR <= raider.def.range + 0.6) raiderHit = true;
    if (coloHit && raiderHit) {
      lastProgress = g.t;
      break;
    }
  }

  assert(coloHit, `colossus reaches/attacks left tower (t=${g.t.toFixed(1)}, y=${colo.y.toFixed(2)}, target=${colo.target?.kind})`);
  assert(raiderHit, `raider reaches/attacks left tower (t=${g.t.toFixed(1)}, y=${raider.y.toFixed(2)}, target=${raider.target?.kind})`);
  assert(lastProgress > 0 && lastProgress < 35, `both arrive in reasonable time (${lastProgress.toFixed(1)}s)`);
  // Permanent overlap deadlock would keep them glued for most of the run.
  assert(overlapTicks < maxSteps * 0.35, `no permanent overlap deadlock (overlapTicks=${overlapTicks}/${maxSteps})`);
  assert(tower.hp < tower.maxHp, `tower took damage (hp=${tower.hp}/${tower.maxHp})`);
}

/** 3+ units bunched at a bridge clear through without permanent deadlock. */
function testBridgeBunch() {
  const g = new Game({ seed: 7, decks: [DEFAULT_DECK.slice(), DEFAULT_DECK.slice()] });
  const tower = g.towers.find((t) => t.side === 1 && !t.king && t.lane === 0)!;
  const bx = BRIDGES[0];
  const units = [
    spawn(g, 0, 'colossus', bx - 0.4, RIVER_Y + RIVER_HALF + 1.2),
    spawn(g, 0, 'knight', bx + 0.3, RIVER_Y + RIVER_HALF + 1.6),
    spawn(g, 0, 'raider', bx - 0.1, RIVER_Y + RIVER_HALF + 2.1),
    spawn(g, 0, 'rats', bx + 0.5, RIVER_Y + RIVER_HALF + 1.4),
  ];

  const maxSteps = Math.ceil(40 / TICK);
  let crossed = 0;
  let stuckFrames = 0;
  const lastY = units.map((u) => u.y);

  for (let i = 0; i < maxSteps; i++) {
    g.step(TICK);
    let moved = false;
    for (let k = 0; k < units.length; k++) {
      const u = units[k];
      if (u.hp <= 0) continue;
      if (Math.abs(u.y - lastY[k]) > 0.01) moved = true;
      lastY[k] = u.y;
      if (u.y < RIVER_Y - RIVER_HALF - 0.3) crossed++;
    }
    // Dedup crossed count each frame — recount uniquely.
    crossed = units.filter((u) => u.hp > 0 && u.y < RIVER_Y - RIVER_HALF - 0.3).length;
    if (!moved) stuckFrames++;
    else stuckFrames = 0;
    if (crossed >= 3) break;
  }

  assert(crossed >= 3, `at least 3 of 4 bridge-bunched units cross (crossed=${crossed})`);
  assert(stuckFrames < 90, `not stuck motionless for 3s (stuckFrames=${stuckFrames})`);
  // At least one should be engaging the tower or past the bridge toward it.
  const engaged = units.some((u) => u.hp > 0 && (u.target === tower || u.y < RIVER_Y - 2));
  assert(engaged, 'at least one unit advances past bridge toward tower');
}

/** Enemy at bridge entrance on tower's side is in princess range and gets fired on. */
function testTowerBridgeRange() {
  assert(PRINCESS.range >= 8.5, `princess range reaches bridge (range=${PRINCESS.range})`);
  assert(KING.range >= 7.5, `king range sane (range=${KING.range})`);

  const g = new Game({ seed: 3, decks: [DEFAULT_DECK.slice(), DEFAULT_DECK.slice()] });
  // Player princess left tower at (3.5, 25.5). Bridge exit on player side ≈ y=17.
  const tw = g.towers.find((t) => t.side === 0 && !t.king && t.lane === 0)!;
  assert(Math.abs(tw.x - TOWER_POS.princess[0].x) < 0.01, 'left princess at expected x');
  assert(Math.abs(tw.y - TOWER_POS.princess[0].y) < 0.01, 'left princess at expected y');

  const bridgeExitY = RIVER_Y + RIVER_HALF + 0.4; // just on tower's side of the river
  const enemy = spawn(g, 1, 'rats', tw.x, bridgeExitY);
  const edge = Math.hypot(tw.x - enemy.x, tw.y - enemy.y) - enemy.r;
  assert(edge <= PRINCESS.range + 0.05, `enemy at bridge exit in range (edge=${edge.toFixed(2)} <= ${PRINCESS.range})`);

  const hp0 = enemy.hp;
  let fired = false;
  for (let i = 0; i < 90; i++) {
    g.step(TICK);
    if (tw.target === enemy || enemy.hp < hp0 || g.projectiles.some((p) => p.side === 0 && p.card === 'tower')) {
      fired = true;
      break;
    }
  }
  assert(fired, `princess fires on enemy at bridge exit (hp ${hp0} -> ${enemy.hp}, target=${tw.target?.id})`);
  assert(enemy.hp < hp0 || g.projectiles.length > 0 || tw.wind > 0 || tw.cd < tw.def.hitSpeed, 'shot in flight or damage landed');
}

/** Nearest-legal clamp: deep enemy / river / out-of-zone taps snap to a legal cell. */
function testClampDeploy() {
  const g = new Game({ seed: 1, decks: [DEFAULT_DECK.slice(), DEFAULT_DECK.slice()] });
  const river = g.resolveDeploy(0, 9.5, 16.5, 'knight');
  assert(!!river && g.canDeploy(0, river.x, river.y, 'knight'), `river clamp legal (${river?.x},${river?.y})`);

  const deep = g.resolveDeploy(0, 9.5, 8.5, 'knight');
  assert(!!deep && g.canDeploy(0, deep.x, deep.y, 'knight'), `deep enemy clamp finds nearest legal (${deep?.x},${deep?.y})`);
  assert(deep!.y >= RIVER_Y + RIVER_HALF + 0.5, `clamped to own side (y=${deep?.y})`);

  const ok = g.resolveDeploy(0, 9.5, 22.5, 'knight');
  assert(!!ok && ok.x === 9.5 && ok.y === 22.5, 'valid drop unchanged');
}

console.log('=== Royale round verification ===');
console.log(`Tower ranges: princess=${PRINCESS.range}, king=${KING.range}`);
testTowerBridgeRange();
testClampDeploy();
testColossusPairReachTower();
testBridgeBunch();

if (failed) {
  console.error(`\n${failed} assertion(s) failed`);
  process.exit(1);
}
console.log('\nAll royale-round checks passed.');
