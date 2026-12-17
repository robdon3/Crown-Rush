/**
 * Capture Crown Rush visual proof screenshots (desktop + mobile, combat, dex, greyscale).
 * Usage: node scripts/capture-visual-proof.mjs [before|after]
 */
import { chromium } from 'playwright';
import { mkdirSync } from 'fs';
import { join } from 'path';

const label = process.argv[2] || 'after';
const BASE = process.env.DEMO_URL || 'http://127.0.0.1:3000';
const OUT = process.env.DEMO_OUT || '/cursor/stores/bc-01a277b3-5298-7731-b385-64df1a51692b/media/royale-visual-overhaul';
mkdirSync(OUT, { recursive: true });

async function shot(page, name) {
  const path = join(OUT, `${label}-${name}.png`);
  await page.screenshot({ path, fullPage: false });
  console.log('saved', path);
}

async function seedCombat(page) {
  await page.waitForFunction(() => window.__royale?.game, null, { timeout: 15000 });
  await page.waitForTimeout(400);
  await page.evaluate(() => {
    const g = window.__royale.game;
    const sp = Object.getPrototypeOf(g).spawnUnit.bind(g);
    const a = sp(0, 'knight', 3.5, 22);
    const b = sp(0, 'bowmen', 4.5, 23);
    const c = sp(1, 'raider', 3.5, 10);
    const d = sp(1, 'colossus', 14.5, 9);
    for (const u of [a, b, c, d]) u.deployT = 0;
    window.__royale.ai.nextThink = 9999;
  });
  await page.waitForTimeout(1800);
}

async function runViewport(vp, tag) {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: vp,
    deviceScaleFactor: vp.width < 500 ? 2 : 1.5,
    isMobile: vp.width < 500,
    hasTouch: vp.width < 500,
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => console.error('PAGEERROR', e.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') console.error('CONSOLE', msg.text());
  });

  // Menu / card tray preview
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForTimeout(600);
  await shot(page, `${tag}-menu`);

  // Card Dex
  await page.locator('#btnDex').click();
  await page.waitForSelector('#dex.show');
  await page.waitForTimeout(500);
  await shot(page, `${tag}-card-dex`);
  await page.locator('#btnDexBack').click();
  await page.waitForSelector('#menu.show');

  // Live combat
  await page.goto(`${BASE}/?autostart=1&speed=2&seed=17`, { waitUntil: 'networkidle' });
  await seedCombat(page);
  await shot(page, `${tag}-combat`);

  // Greyscale mid-match
  await page.evaluate(() => {
    document.documentElement.style.filter = 'grayscale(1)';
  });
  await page.waitForTimeout(200);
  await shot(page, `${tag}-greyscale`);
  await page.evaluate(() => {
    document.documentElement.style.filter = '';
  });

  await context.close();
  await browser.close();
}

await runViewport({ width: 390, height: 844 }, 'mobile');
await runViewport({ width: 1280, height: 800 }, 'desktop');
console.log('done', label);
