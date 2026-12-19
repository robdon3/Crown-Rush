/**
 * Crown Rush visual proof: stages one deterministic mid-match scene and captures
 * menu, Card Dex, card tray, live combat and a greyscale value-check at phone,
 * small-phone and desktop viewports. Also measures the greyscale value of every
 * unit, tower and the lane floor straight off the canvas, checks that every
 * character on screen is covered by the loaded webfonts (no fallback glyphs, no
 * tofu), and fails on any console / runtime error.
 *
 * Usage: node scripts/capture-visual-proof.mjs [label]
 *   DEMO_URL  base url        (default http://127.0.0.1:3000)
 *   DEMO_OUT  output folder   (default .shots/visual-proof)
 *   CHROME    browser binary  (default: Playwright's own Chromium)
 */
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const label = process.argv[2] || 'after';
const BASE = process.env.DEMO_URL || 'http://127.0.0.1:3000';
const OUT = process.env.DEMO_OUT || '.shots/visual-proof';
mkdirSync(OUT, { recursive: true });

const VIEWS = [
  { tag: 'mobile', width: 390, height: 844, dpr: 2, mobile: true },
  { tag: 'small', width: 360, height: 640, dpr: 2, mobile: true },
  { tag: 'desktop', width: 1280, height: 800, dpr: 1.5, mobile: false },
];

const errors = [];
const glyphGaps = [];

/**
 * Every visible character must be drawn by one of the loaded webfont faces of
 * its own family. Anything outside their unicode ranges would silently fall back
 * to a system font (or to tofu where there is none).
 */
function findGlyphGaps() {
  const faces = [...document.fonts].filter((f) => f.status === 'loaded' || f.status === 'unloaded');
  const ranges = new Map();
  for (const f of faces) {
    const fam = f.family.replace(/["']/g, '');
    const list = ranges.get(fam) || [];
    for (const part of f.unicodeRange.split(',')) {
      const m = part.trim().match(/^U\+([0-9A-F?]+)(?:-([0-9A-F]+))?$/i);
      if (!m) continue;
      const lo = parseInt(m[1].replace(/\?/g, '0'), 16);
      const hi = m[2] ? parseInt(m[2], 16) : parseInt(m[1].replace(/\?/g, 'F'), 16);
      list.push([lo, hi]);
    }
    ranges.set(fam, list);
  }
  const gaps = new Set();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const el = n.parentElement;
    if (!el || !n.nodeValue.trim() || el.closest('script,style,nextjs-portal')) continue;
    if (!el.getClientRects().length) continue;
    const fam = getComputedStyle(el).fontFamily.split(',')[0].trim().replace(/["']/g, '');
    const list = ranges.get(fam);
    for (const ch of n.nodeValue) {
      const cp = ch.codePointAt(0);
      if (cp <= 0x20) continue;
      if (!list) gaps.add(`${ch} (no webfont loaded for "${fam}")`);
      else if (!list.some(([lo, hi]) => cp >= lo && cp <= hi)) gaps.add(`${ch} U+${cp.toString(16).toUpperCase().padStart(4, '0')} not in ${fam}`);
    }
  }
  return [...gaps];
}

/** One fixed battle: every unit class on both sides, shots in the air, a spell inbound. */
function stageCombat() {
  const r = window.__royale;
  const g = r.game;
  const spawn = Object.getPrototypeOf(g).spawnUnit.bind(g);
  r.ai.nextThink = 1e9;
  const add = (side, card, x, y) => {
    const u = spawn(side, card, x, y);
    u.deployT = 0;
    return u;
  };
  /* left lane: enemy push meets the player's defence at the bridge */
  add(0, 'knight', 3.4, 19.2);
  add(0, 'bowmen', 2.3, 21.4);
  add(0, 'bowmen', 4.7, 21.4);
  add(0, 'bomber', 5.6, 20.2);
  add(1, 'knight', 3.6, 17.2);
  add(1, 'raider', 2.6, 15.6);
  for (const [x, y] of [[3.0, 13.6], [3.9, 13.4], [4.5, 14.2], [3.4, 14.5], [2.5, 14.3], [4.1, 12.6]]) add(1, 'bones', x, y);
  add(1, 'bomber', 4.6, 11.4);
  /* right lane: the player's tank push under enemy fire */
  add(0, 'colossus', 14.5, 12.6);
  for (const [x, y] of [[13.6, 14.3], [14.6, 14.7], [15.4, 14.2]]) add(0, 'rats', x, y);
  add(0, 'wyrm', 12.6, 13.4);
  add(1, 'cannon', 12.4, 9.4);
  add(1, 'bowmen', 15.6, 9.2);
  add(1, 'bowmen', 16.6, 9.6);
  add(1, 'colossus', 15.2, 17.6);
  /* centre: buildings and flyers */
  add(0, 'cannon', 9.0, 21.5);
  add(1, 'wyrm', 9.6, 18.6);
  for (const [x, y] of [[8.2, 19.4], [9.0, 19.9], [9.9, 19.5], [8.6, 20.5]]) add(0, 'bones', x, y);
  /* an inbound enemy fireball on the left-lane defence */
  const king = g.towers.find((t) => t.side === 1 && t.king);
  g.spells.push({ id: 90001, side: 1, card: 'fireball', x: 3.6, y: 21.0, sx: king.x, sy: king.y, t: 1.5, t0: 1.5 });
  /* a little battle damage so health bars are in frame */
  const hurt = g.towers.find((t) => t.side === 1 && !t.king && t.x > 9);
  if (hurt) hurt.hp = Math.round(hurt.maxHp * 0.62);
  g.players[0].elixir = 7.4;
  for (let i = 0; i < 16; i++) g.step(1 / 30);
  return g.units.length;
}

/**
 * Greyscale value (0-100, Rec.709 luma on sRGB) of every piece as the renderer
 * actually paints it. Each piece is drawn alone on the real board and compared
 * with the empty board, so the number is the mean value of the figure's own
 * pixels — not of whatever happens to stand near it in the staged scene.
 */
function measureValues() {
  const r = window.__royale;
  const g = r.game;
  const R = r.renderer;
  const canvas = R.canvas;
  const ctx = canvas.getContext('2d');
  const S = canvas.width / 18;
  const W = canvas.width;
  const H = canvas.height;
  const keep = { units: g.units, towers: g.towers, projectiles: g.projectiles, spells: g.spells, parts: R.parts, preview: R.preview, hold: R.holdCard };
  /* effects (sparks, smoke, numbers) stay out of the measurement */
  const fx = R.fx;
  const fxDraw = fx.draw;
  const fxOverlay = fx.drawOverlay;
  fx.draw = () => {};
  fx.drawOverlay = () => {};
  R.parts = [];
  R.preview = null;
  R.holdCard = null;
  const paint = (units, towers) => {
    g.units = units;
    g.towers = towers;
    g.projectiles = [];
    g.spells = [];
    R.draw(1);
    return ctx.getImageData(0, 0, W, H).data;
  };
  const lum = (d, i) => (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 2.55;
  const empty = paint([], []);
  const region = (x0, y0, x1, y1) => {
    let s = 0;
    let n = 0;
    for (let y = Math.round(y0 * S); y < Math.round(y1 * S); y++)
      for (let x = Math.round(x0 * S); x < Math.round(x1 * S); x++) {
        s += lum(empty, (y * W + x) * 4);
        n++;
      }
    return s / n;
  };
  /* mean value of the pixels a piece changes inside its box */
  const figure = (d, x0, y0, x1, y1) => {
    let s = 0;
    let n = 0;
    for (let y = Math.max(0, Math.round(y0 * S)); y < Math.min(H, Math.round(y1 * S)); y++)
      for (let x = Math.max(0, Math.round(x0 * S)); x < Math.min(W, Math.round(x1 * S)); x++) {
        const i = (y * W + x) * 4;
        if (Math.abs(d[i] - empty[i]) + Math.abs(d[i + 1] - empty[i + 1]) + Math.abs(d[i + 2] - empty[i + 2]) > 24) {
          s += lum(d, i);
          n++;
        }
      }
    return n ? s / n : null;
  };
  const round = (v) => (v == null ? null : Math.round(v * 10) / 10);
  const spawn = Object.getPrototypeOf(g).spawnUnit.bind(g);
  const cards = ['knight', 'colossus', 'bowmen', 'bones', 'wyrm', 'bomber', 'cannon', 'rats', 'raider'];
  const units = { player: {}, enemy: {} };
  for (const side of [0, 1]) {
    for (const card of cards) {
      const u = spawn(side, card, 9.5, 22.5);
      u.deployT = 0;
      u.px = u.x;
      u.py = u.y;
      units[side ? 'enemy' : 'player'][card] = round(figure(paint([u], []), 6.5, 18.5, 12.5, 24.5));
    }
  }
  const towers = { player: [], enemy: [] };
  for (const t of keep.towers) {
    if (t.dead) continue;
    const v = figure(paint([], [t]), t.x - t.r * 1.6, t.y - t.r * 3.2, t.x + t.r * 1.6, t.y + t.r * 1.1);
    towers[t.side ? 'enemy' : 'player'].push(round(v));
  }
  Object.assign(g, { units: keep.units, towers: keep.towers, projectiles: keep.projectiles, spells: keep.spells });
  R.parts = keep.parts;
  R.preview = keep.preview;
  R.holdCard = keep.hold;
  fx.draw = fxDraw;
  fx.drawOverlay = fxOverlay;
  R.draw(1);
  const mean = (a) => round(a.reduce((x, y) => x + y, 0) / a.length);
  return {
    floor: round(region(7, 22, 11, 24)),
    lane: round(region(3, 21, 4, 23)),
    river: round(region(7, 15.3, 11, 16.7)),
    bridge: round(region(2.6, 15.3, 4.4, 16.7)),
    playerUnits: mean(Object.values(units.player)),
    enemyUnits: mean(Object.values(units.enemy)),
    playerTowers: mean(towers.player),
    enemyTowers: mean(towers.enemy),
    units,
    towers,
  };
}

async function runView(vp) {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME || undefined });
  const context = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    deviceScaleFactor: vp.dpr,
    isMobile: vp.mobile,
    hasTouch: vp.mobile,
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(`${vp.tag} pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`${vp.tag} console: ${m.text()}`);
  });
  const shot = async (name, locator) => {
    const path = join(OUT, `${label}-${vp.tag}-${name}.png`);
    if (locator) await locator.screenshot({ path });
    else await page.screenshot({ path });
    console.log('saved', path);
  };
  /* fonts settled, and the framework's dev-mode badge kept out of frame */
  const settle = async () => {
    await page.addStyleTag({ content: 'nextjs-portal{display:none!important}' });
    await page.evaluate(() => document.fonts.ready.then(() => true));
  };
  const glyphs = async (where) => {
    for (const g of await page.evaluate(findGlyphGaps)) glyphGaps.push(`${vp.tag}/${where}: ${g}`);
  };

  await page.goto(BASE, { waitUntil: 'networkidle' });
  await settle();
  await page.waitForTimeout(700);
  await shot('menu');
  await glyphs('menu');

  await page.locator('#btnDex').click();
  await page.waitForSelector('#dex.show');
  await page.locator('#dexCollection .card').nth(4).click();
  await page.waitForTimeout(400);
  await shot('card-dex');
  await glyphs('card-dex');

  await page.goto(`${BASE}/?autostart=1&speed=0.25&seed=17`, { waitUntil: 'networkidle' });
  await settle();
  await page.waitForFunction(() => window.__royale?.game, null, { timeout: 20000 });
  await page.waitForTimeout(2600); /* let FIGHT! and the first-run hint clear */
  const n = await page.evaluate(stageCombat);
  await page.waitForTimeout(900);
  await shot('combat');
  await shot('card-tray', page.locator('#bottom'));
  await glyphs('combat');
  const values = await page.evaluate(measureValues);

  await page.evaluate(() => (document.documentElement.style.filter = 'grayscale(1)'));
  await page.waitForTimeout(150);
  await shot('greyscale');
  await page.evaluate(() => (document.documentElement.style.filter = ''));

  /* card selected: deploy zone + cost preview on the elixir bar */
  await page.keyboard.press('1');
  await page.waitForTimeout(350);
  await shot('deploy-zone');
  await page.keyboard.press('1');

  /* banner + result overlays */
  await page.evaluate(() => {
    /* the callout's real colour: the style-guide gold, or the pre-overhaul literal */
    const gold = getComputedStyle(document.documentElement).getPropertyValue('--c-crown-lite').trim() || '#ffd34d';
    window.__royale.banner('TOWER DESTROYED!', gold);
  });
  await page.waitForTimeout(500);
  await shot('banner');
  await page.evaluate(() => {
    const g = window.__royale.game;
    g.players[0].crowns = 2;
    g.players[1].crowns = 1;
    const king = g.towers.find((t) => t.side === 1 && t.king);
    king.hp = 1;
    const spawn = Object.getPrototypeOf(g).spawnUnit.bind(g);
    const u = spawn(0, 'knight', king.x, king.y + king.r + 0.6);
    u.deployT = 0;
  });
  await page.waitForSelector('#result.show', { timeout: 90000 });
  await page.waitForTimeout(1500);
  await shot('result');
  await glyphs('result');

  /* the living style guide exists only in the overhauled build */
  if (label !== 'before' && vp.tag !== 'small') {
    await page.goto(`${BASE}/style`, { waitUntil: 'networkidle' });
    await settle();
    await page.waitForSelector('.guide .art canvas');
    await glyphs('style-guide');
    /* the page scrolls inside a fixed frame; unpin it so one capture holds the whole sheet */
    await page.addStyleTag({ content: 'html,body{height:auto!important;overflow:visible!important}.guide{position:static!important;overflow:visible!important}' });
    await page.screenshot({ path: join(OUT, `${label}-${vp.tag}-style-guide.png`), fullPage: true });
    console.log('saved', join(OUT, `${label}-${vp.tag}-style-guide.png`));
  }

  await context.close();
  await browser.close();
  return { view: vp.tag, units: n, values };
}

const results = [];
for (const vp of VIEWS) results.push(await runView(vp));
writeFileSync(join(OUT, `${label}-values.json`), JSON.stringify(results, null, 2));
for (const r of results) console.log(r.view, JSON.stringify(r.values));
if (errors.length) {
  console.error(`\n${errors.length} console/runtime error(s):`);
  for (const e of errors) console.error(' -', e);
  process.exit(1);
}
/*
 * Greyscale value check, measured on the rendered board (mean luma 0–100 of each
 * piece's own pixels, contour and shadow included). The baseline is recorded as
 * found; the overhauled build has to hold these separations.
 */
const valueFailures = [];
for (const { view, values: v } of results) {
  const need = (ok, msg) => ok || valueFailures.push(`${view}: ${msg}`);
  const pieces = { playerUnits: v.playerUnits, enemyUnits: v.enemyUnits, playerTowers: v.playerTowers, enemyTowers: v.enemyTowers };
  for (const [k, val] of Object.entries(pieces)) need(v.floor - val >= 30, `${k} (${val}) should sit 30+ below the floor (${v.floor})`);
  need(v.enemyTowers - v.playerTowers >= 8, `towers: enemy (${v.enemyTowers}) should sit 8+ above player (${v.playerTowers})`);
  need(v.enemyUnits - v.playerUnits >= 6, `units: enemy (${v.enemyUnits}) should sit 6+ above player (${v.playerUnits})`);
  for (const card of Object.keys(v.units.player))
    need(v.units.enemy[card] - v.units.player[card] >= 3, `${card}: enemy (${v.units.enemy[card]}) should be lighter than player (${v.units.player[card]})`);
  need(v.bridge - v.river >= 25, `bridge (${v.bridge}) should sit 25+ above the river (${v.river})`);
  need(Math.abs(v.lane - v.floor) <= 10, `lane (${v.lane}) should stay within 10 of the floor (${v.floor})`);
}
if (valueFailures.length) {
  console.error(`\ngreyscale value check: ${valueFailures.length} separation(s) not met`);
  for (const f of valueFailures) console.error(' -', f);
  if (label !== 'before') process.exit(1);
} else console.log('greyscale value check: pieces, teams, bridges and floor hold their separations in every viewport');
const gaps = [...new Set(glyphGaps)];
writeFileSync(join(OUT, `${label}-glyphs.json`), JSON.stringify(gaps, null, 2));
if (gaps.length) {
  console.error(`\n${gaps.length} character(s) not covered by the loaded webfonts:`);
  for (const g of gaps) console.error(' -', g);
  /* the baseline is captured as found; only the overhauled build has to pass */
  if (label !== 'before') process.exit(1);
} else console.log('glyph coverage: every visible character is drawn by a loaded webfont face');
console.log(`\ndone: ${label} — 0 console/runtime errors across ${VIEWS.length} viewports`);
