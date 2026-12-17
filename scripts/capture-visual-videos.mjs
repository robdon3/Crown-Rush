/**
 * Short before/after combat videos (mobile + desktop).
 * Usage: DEMO_LABEL=after node scripts/capture-visual-videos.mjs
 */
import { chromium } from 'playwright';
import { mkdirSync, copyFileSync, readdirSync } from 'fs';
import { join } from 'path';

const label = process.env.DEMO_LABEL || 'after';
const BASE = process.env.DEMO_URL || 'http://127.0.0.1:3000';
const OUT = process.env.DEMO_OUT || '/cursor/stores/bc-01a277b3-5298-7731-b385-64df1a51692b/media/royale-visual-overhaul';
const TMP = '/tmp/royale-visual-videos';
mkdirSync(OUT, { recursive: true });
mkdirSync(TMP, { recursive: true });

async function record(name, vp, fn) {
  const dir = join(TMP, `${label}-${name}`);
  mkdirSync(dir, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: vp,
    deviceScaleFactor: vp.width < 500 ? 2 : 1.25,
    isMobile: vp.width < 500,
    hasTouch: vp.width < 500,
    recordVideo: { dir, size: vp },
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
  const dest = join(OUT, `${label}-${name}.webm`);
  copyFileSync(join(dir, files[0]), dest);
  console.log('saved', dest);
}

async function combat(page) {
  await page.goto(`${BASE}/?autostart=1&speed=2&seed=17`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__royale?.game, null, { timeout: 15000 });
  await page.waitForTimeout(300);
  await page.evaluate(() => {
    const g = window.__royale.game;
    const sp = Object.getPrototypeOf(g).spawnUnit.bind(g);
    for (const u of [
      sp(0, 'knight', 3.5, 22),
      sp(0, 'bowmen', 4.5, 23.2),
      sp(0, 'rats', 14.2, 22),
      sp(1, 'raider', 3.5, 10),
      sp(1, 'colossus', 14.5, 9),
      sp(1, 'bomber', 13.5, 11),
    ])
      u.deployT = 0;
    window.__royale.ai.nextThink = 9999;
  });
  await page.waitForTimeout(7000);
}

await record('combat-mobile', { width: 390, height: 844 }, combat);
await record('combat-desktop', { width: 1280, height: 800 }, combat);
console.log('videos done', label);
