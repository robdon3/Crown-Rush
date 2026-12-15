/**
 * Record short Playwright videos for the four Royale round behaviors.
 * Usage: node scripts/demo-record.mjs
 */
import { chromium } from 'playwright';
import { mkdirSync, copyFileSync, existsSync, readdirSync } from 'fs';
import { join } from 'path';

const BASE = process.env.DEMO_URL || 'http://127.0.0.1:5173';
const OUT = process.env.DEMO_OUT || '/cursor/stores/bc-01a277b3-5298-7731-b385-64df1a51692b/media/royale-playtest-round';
const TMP = '/tmp/royale-demo-videos';
mkdirSync(OUT, { recursive: true });
mkdirSync(TMP, { recursive: true });

async function withVideo(name, fn) {
  const dir = join(TMP, name);
  mkdirSync(dir, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    recordVideo: { dir, size: { width: 390, height: 844 } },
  });
  const page = await context.newPage();
  try {
    await fn(page);
  } finally {
    await context.close();
    await browser.close();
  }
  const files = readdirSync(dir).filter((f) => f.endsWith('.webm'));
  if (!files.length) throw new Error(`no video for ${name}`);
  const dest = join(OUT, `${name}.webm`);
  copyFileSync(join(dir, files[0]), dest);
  console.log('saved', dest);
  return dest;
}

async function waitGame(page) {
  await page.waitForFunction(() => window.__royale?.game, null, { timeout: 10000 });
}

async function tapHandSlot(page, i) {
  const cards = page.locator('#hand .card');
  await cards.nth(i).tap();
}

async function tapArena(page, wx, wy) {
  // Arena world coords -> canvas client coords
  const box = await page.locator('#arena').boundingBox();
  const x = box.x + (wx / 18) * box.width;
  const y = box.y + (wy / 32) * box.height;
  await page.touchscreen.tap(x, y);
}

// 1) Pathing: spawn colossus + raider via console and watch them cross
await withVideo('01-pathing-colossus-pair', async (page) => {
  await page.goto(`${BASE}/?autostart=1&diff=easy&speed=3&seed=42`, { waitUntil: 'networkidle' });
  await waitGame(page);
  await page.waitForTimeout(400);
  await page.evaluate(() => {
    const g = window.__royale.game;
    const sp = Object.getPrototypeOf(g).spawnUnit.bind(g);
    const a = sp(0, 'colossus', 3.5, 22);
    const b = sp(0, 'raider', 3.2, 23.2);
    a.deployT = 0;
    b.deployT = 0;
    window.__royale.ai.nextThink = 9999;
  });
  await page.waitForTimeout(9000);
});

// 2) Tower range: enemy at bridge exit gets shot
await withVideo('02-tower-bridge-range', async (page) => {
  await page.goto(`${BASE}/?autostart=1&diff=easy&speed=2&seed=3`, { waitUntil: 'networkidle' });
  await waitGame(page);
  await page.waitForTimeout(300);
  await page.evaluate(() => {
    const g = window.__royale.game;
    const sp = g.__proto__.spawnUnit.bind(g);
    const tw = g.towers.find((t) => t.side === 0 && !t.king && t.lane === 0);
    const enemy = sp(1, 'rats', tw.x, 17.4);
    enemy.deployT = 0;
    window.__royale.ai.nextThink = 9999;
  });
  await page.waitForTimeout(4500);
});

// 3) Card Dex swap + match hand + reload persistence
await withVideo('03-card-dex-deck-swap', async (page) => {
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.removeItem('cr.deck'));
  await page.reload({ waitUntil: 'networkidle' });
  await page.locator('#btnDex').tap();
  await page.waitForSelector('#dex.show');
  await page.waitForTimeout(400);
  // Default deck has no bomber; collection bomber is available.
  // Tap Bomber in collection (not in deck), then a deck card to swap.
  await page.evaluate(() => {
    const cards = [...document.querySelectorAll('#dexCollection .card')];
    const bomber = cards.find((el) => el.querySelector('.nm')?.textContent === 'Bomber');
    bomber?.click();
  });
  await page.waitForTimeout(300);
  await page.evaluate(() => {
    const deck = [...document.querySelectorAll('#dexDeck .card')];
    // swap out Rats (last typical) or first card
    (deck[7] || deck[0])?.click();
  });
  await page.waitForTimeout(400);
  await page.locator('#btnDexDone').tap();
  await page.waitForSelector('#menu.show');
  await page.waitForTimeout(300);
  await page.locator('#btnPlay').tap();
  await waitGame(page);
  await page.waitForTimeout(800);
  const inHand = await page.evaluate(() => {
    const g = window.__royale.game;
    const all = [...g.players[0].hand, g.players[0].next, ...g.players[0].rest];
    return all.includes('bomber');
  });
  if (!inHand) throw new Error('bomber not in match deck after swap');
  // Reload and confirm deck persists
  await page.goto(BASE, { waitUntil: 'networkidle' });
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('cr.deck') || '[]'));
  if (!saved.includes('bomber')) throw new Error('deck not persisted');
  await page.locator('#btnDex').tap();
  await page.waitForTimeout(1200);
});

// 4) Tap-select, tap-deploy, clamp illegal placement
await withVideo('04-tap-deploy-clamp', async (page) => {
  await page.goto(`${BASE}/?autostart=1&diff=easy&speed=1&seed=11`, { waitUntil: 'networkidle' });
  await waitGame(page);
  await page.evaluate(() => {
    window.__royale.game.players[0].elixir = 10;
    window.__royale.ai.nextThink = 9999;
  });
  await page.waitForTimeout(400);
  // Select first affordable troop card
  const slot = await page.evaluate(() => {
    const g = window.__royale.game;
    const i = g.players[0].hand.findIndex((c) => c !== 'fireball');
    return i >= 0 ? i : 0;
  });
  await tapHandSlot(page, slot);
  await page.waitForTimeout(400);
  // Tap deep enemy territory — should clamp to own side and deploy
  await tapArena(page, 9, 8);
  await page.waitForTimeout(700);
  const deployed = await page.evaluate(() => window.__royale.game.units.some((u) => u.side === 0));
  if (!deployed) throw new Error('tap-deploy with clamp failed');
  // Select another card, deselect by tapping again
  await tapHandSlot(page, (slot + 1) % 4);
  await page.waitForTimeout(300);
  await tapHandSlot(page, (slot + 1) % 4);
  await page.waitForTimeout(400);
  const deselected = await page.evaluate(() => {
    return ![...document.querySelectorAll('#hand .card')].some((c) => c.classList.contains('sel'));
  });
  if (!deselected) throw new Error('tap selected card again did not deselect');
  // Drag still works
  await page.evaluate(() => {
    window.__royale.game.players[0].elixir = 10;
  });
  const cards = page.locator('#hand .card');
  const box = await cards.nth(slot).boundingBox();
  const arena = await page.locator('#arena').boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(arena.x + arena.width * 0.55, arena.y + arena.height * 0.72, { steps: 12 });
  await page.mouse.up();
  await page.waitForTimeout(800);
});

console.log('All demo videos written to', OUT);
if (!existsSync(OUT)) throw new Error('missing out dir');
