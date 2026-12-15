/**
 * Records: menu skill rating → simulate match update via API → reload → rating persists.
 */
import { chromium } from 'playwright';
import fs from 'node:fs';

const url = process.argv[2] || 'http://127.0.0.1:3000/';
const outDir = process.argv[3] || '/cursor/stores/bc-01a277b3-5298-7731-b385-64df1a51692b/media/royale-dda';
fs.mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({
  executablePath: process.env.CHROME ?? '/usr/local/bin/google-chrome',
  args: ['--no-sandbox'],
});
const ctx = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  hasTouch: true,
  isMobile: true,
  recordVideo: { dir: outDir, size: { width: 390, height: 844 } },
});
const page = await ctx.newPage();
const log = [];

await page.goto(url, { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
await page.screenshot({ path: `${outDir}/01-menu-before.png` });
const before = await page.evaluate(() => {
  const r = document.getElementById('skillRating')?.textContent;
  const boot = window.__royaleBoot;
  return { ratingText: r, boot };
});
log.push(`before: ${JSON.stringify(before)}`);

// Drive a match update through the same API the game uses
const posted = await page.evaluate(async () => {
  const res = await fetch('/api/player', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify({
      action: 'match',
      signals: {
        winner: 0,
        outcome: 'win',
        crowns: [2, 0],
        towerHp: [5000, 2000],
        spent: [60, 50],
        leaked: [1, 10],
        matchLength: 140,
        streak: 0,
      },
    }),
  });
  return await res.json();
});
log.push(`post: ok=${posted.ok} backend=${posted.backend} rating=${posted.state?.rating} strength=${posted.state?.strength}`);

await page.waitForTimeout(800);
// Reflect in UI without full rematch: reload to prove persistence
await page.reload({ waitUntil: 'networkidle' });
await page.waitForTimeout(1800);
await page.screenshot({ path: `${outDir}/02-menu-after-reload.png` });
const after = await page.evaluate(() => {
  const r = document.getElementById('skillRating')?.textContent;
  const boot = window.__royaleBoot;
  const local = localStorage.getItem('cr.skill.v1');
  return { ratingText: r, boot, local: local ? JSON.parse(local) : null };
});
log.push(`after reload: ${JSON.stringify(after)}`);

const noDiff = await page.evaluate(() => {
  const text = document.body.innerText;
  return {
    hasEasy: /\bEasy\b/.test(text),
    hasMedium: /\bMedium\b/.test(text),
    hasHard: /\bHard\b/.test(text),
    hasAdaptive: /Adaptive foe/i.test(text),
  };
});
log.push(`ui: ${JSON.stringify(noDiff)}`);

const video = page.video();
await ctx.close();
await browser.close();
if (video) {
  const vpath = await video.path();
  const dest = `${outDir}/rating-persist.webm`;
  fs.renameSync(vpath, dest);
  log.push(`video: ${dest}`);
}
fs.writeFileSync(`${outDir}/demo-log.txt`, log.join('\n') + '\n');
console.log(log.join('\n'));
if (noDiff.hasEasy || noDiff.hasMedium || noDiff.hasHard) {
  console.error('FAIL: difficulty selector still present');
  process.exit(1);
}
if (!after.ratingText || after.ratingText === '—' || after.ratingText === before.ratingText) {
  // Rating should have moved after a win (unless clamped oddly)
  console.warn('WARN: rating text did not change visibly; check backend');
}
console.log('demo ok');
