/**
 * Proof: match banners fit at 360 / 390 / desktop without overflow.
 */
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'fs';
import { join } from 'path';

const BASE = process.env.DEMO_URL || 'http://127.0.0.1:3000';
const OUT = process.env.DEMO_OUT || '.shots/banner-fit';
mkdirSync(OUT, { recursive: true });

const VIEWS = [
  { name: '360', width: 360, height: 780, mobile: true },
  { name: '390', width: 390, height: 844, mobile: true },
  { name: 'desktop', width: 1280, height: 800, mobile: false },
];

/* Colours are named by style-guide token and resolved in the page, the way the game sets them. */
const BANNERS = [
  { id: 'tower-destroyed', text: 'TOWER DESTROYED!', token: '--c-crown-lite' },
  { id: 'king-destroyed', text: 'KING DESTROYED!', token: '--c-crown-lite' },
  { id: 'overtime', text: 'OVERTIME!\nNext tower wins', token: '--c-team-enemy-lite' },
  { id: 'double-elixir', text: 'DOUBLE ELIXIR!', token: '--c-elixir-lite' },
];

async function check(page, label) {
  return page.evaluate((label) => {
    const app = document.getElementById('app');
    const banner = document.getElementById('banner');
    const hint = document.getElementById('hint');
    const resTitle = document.getElementById('resTitle');
    const issues = [];
    const appBox = app.getBoundingClientRect();
    const within = (el, name) => {
      if (!el || getComputedStyle(el).opacity === '0' || el.offsetParent === null && !el.classList.contains('show')) {
        /* still measure if shown */
      }
      if (!el) return;
      const r = el.getBoundingClientRect();
      const pad = 1;
      if (r.width < 1 && r.height < 1) return;
      if (r.left < appBox.left - pad) issues.push(`${name}: left overflow (${r.left.toFixed(1)} < ${appBox.left.toFixed(1)})`);
      if (r.right > appBox.right + pad) issues.push(`${name}: right overflow (${r.right.toFixed(1)} > ${appBox.right.toFixed(1)})`);
      if (el.scrollWidth > el.clientWidth + 2) issues.push(`${name}: scrollWidth ${el.scrollWidth} > clientWidth ${el.clientWidth}`);
    };
    within(banner, 'banner');
    if (hint?.classList.contains('show')) within(hint, 'hint');
    if (document.getElementById('result')?.classList.contains('show')) within(resTitle, 'resTitle');
    const scroll = document.documentElement.scrollWidth > document.documentElement.clientWidth + 2;
    if (scroll) issues.push('document horizontal scroll');
    return { label, appW: appBox.width, bannerText: banner?.textContent, issues, ok: issues.length === 0 };
  }, label);
}

const results = [];

for (const vp of VIEWS) {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME || undefined });
  const context = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    deviceScaleFactor: vp.mobile ? 2 : 1.25,
    isMobile: vp.mobile,
    hasTouch: vp.mobile,
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => console.error('PAGEERROR', e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') console.error('CONSOLE', m.text());
  });

  await page.goto(`${BASE}/?autostart=1&speed=1&seed=7`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__royale?.game, null, { timeout: 15000 });
  await page.waitForTimeout(500);

  for (const b of BANNERS) {
    await page.evaluate(({ text, token }) => {
      window.__royale.banner(text, getComputedStyle(document.documentElement).getPropertyValue(token).trim());
    }, b);
    await page.waitForTimeout(400);
    const r = await check(page, `${vp.name}/${b.id}`);
    results.push(r);
    const shot = join(OUT, `${vp.name}-${b.id}.png`);
    await page.screenshot({ path: shot });
    console.log(r.ok ? 'ok' : 'FAIL', r.label, r.issues.join('; ') || 'clean', '->', shot);
  }

  // Victory overlay
  await page.evaluate(() => {
    document.getElementById('menu')?.classList.remove('show');
    const res = document.getElementById('result');
    res.classList.add('show');
    const t = document.getElementById('resTitle');
    t.textContent = 'VICTORY';
    t.className = 'win';
  });
  await page.waitForTimeout(200);
  const vr = await check(page, `${vp.name}/victory`);
  results.push(vr);
  await page.screenshot({ path: join(OUT, `${vp.name}-victory.png`) });
  console.log(vr.ok ? 'ok' : 'FAIL', vr.label, vr.issues.join('; ') || 'clean');

  await context.close();
  await browser.close();
}

const failed = results.filter((r) => !r.ok);
writeFileSync(join(OUT, 'fit-check.json'), JSON.stringify({ results, failed: failed.length }, null, 2));
console.log(failed.length ? `FAILED ${failed.length}` : 'ALL PASS', `(${results.length} checks)`);
process.exit(failed.length ? 1 : 0);
