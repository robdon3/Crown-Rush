// Plays a full match in a real browser at phone size using real touch drags (CDP touch events).
// usage: node scripts/e2e-play.mjs [--speed=3] [--diff=normal] [--video=/tmp/vid] [--url=http://127.0.0.1:5173/] [--shots=/tmp/shots]
import { chromium } from 'playwright';
import fs from 'node:fs';

const arg = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, '').split('=')));
const speed = Number(arg.speed ?? 3);
const strength = arg.strength ?? arg.diff ?? ''; // legacy --diff ignored; optional --strength=0.55
const url = arg.url ?? 'http://127.0.0.1:3000/';
const shots = arg.shots ?? '/tmp/shots';
fs.mkdirSync(shots, { recursive: true });
const W = 390;
const H = 844;

const browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/local/bin/google-chrome', args: ['--no-sandbox'] });
const ctx = await browser.newContext({
  viewport: { width: W, height: H },
  deviceScaleFactor: 2,
  hasTouch: true,
  isMobile: true,
  ...(arg.video ? { recordVideo: { dir: arg.video, size: { width: W, height: H } } } : {}),
});
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => {
  if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text());
});
page.on('pageerror', (e) => errors.push('pageerror ' + e.message));
const cdp = await ctx.newCDPSession(page);

await page.addInitScript(() => {
  window.addEventListener('DOMContentLoaded', () => {
    const d = document.createElement('div');
    d.style.cssText =
      'position:fixed;width:34px;height:34px;margin:-17px 0 0 -17px;border-radius:50%;background:rgba(255,255,255,.35);border:3px solid #fff;z-index:99999;pointer-events:none;display:none;box-shadow:0 0 10px rgba(0,0,0,.6)';
    document.body.appendChild(d);
    const mv = (e) => {
      d.style.display = 'block';
      d.style.left = e.clientX + 'px';
      d.style.top = e.clientY + 'px';
    };
    window.addEventListener('pointerdown', mv, true);
    window.addEventListener('pointermove', mv, true);
    window.addEventListener('pointerup', () => (d.style.display = 'none'), true);
    window.addEventListener('pointercancel', () => (d.style.display = 'none'), true);
  });
});

const qs = new URLSearchParams({ speed: String(speed) });
if (strength !== '' && strength !== 'easy' && strength !== 'normal' && strength !== 'hard') qs.set('strength', strength);
else if (strength === 'easy') qs.set('strength', '0.22');
else if (strength === 'hard') qs.set('strength', '0.88');
await page.goto(`${url}?${qs}`);
await page.waitForTimeout(600);
await page.screenshot({ path: `${shots}/01-menu.png` });
await page.click('#btnPlay');
await page.waitForTimeout(800);

const box = (sel) => page.locator(sel).boundingBox();

async function dragCard(i, wx, wy, shotName) {
  const c = await box(`#hand .card:nth-child(${i + 1})`);
  const a = await box('#arena');
  const sx = c.x + c.width / 2;
  const sy = c.y + c.height / 2;
  const ex = a.x + (wx / 18) * a.width;
  const ey = a.y + (wy / 32) * a.height + 56;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: sx, y: sy }] });
  const n = 10;
  for (let k = 1; k <= n; k++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: sx + ((ex - sx) * k) / n, y: sy + ((ey - sy) * k) / n }] });
    await page.waitForTimeout(25);
  }
  if (shotName) await page.screenshot({ path: `${shots}/${shotName}.png` });
  await page.waitForTimeout(120);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

function plan() {
  const r = window.__royale;
  const g = r.game;
  const me = g.players[0];
  const hand = me.hand;
  const C = {
    knight: 3, colossus: 5, bowmen: 3, bones: 3, wyrm: 4, bomber: 2, fireball: 4, cannon: 3, rats: 1, raider: 4,
  };
  const foes = g.units.filter((u) => u.side === 1 && u.y > 11 && !u.building);
  const idx = (id) => hand.indexOf(id);
  const ok = (id) => idx(id) >= 0 && me.elixir >= C[id];
  const pick = (ids) => ids.find(ok);
  if (foes.length) {
    const lead = foes.slice().sort((a, b) => b.y - a.y)[0];
    const lane = lead.x < 9 ? 3.5 : 14.5;
    const ids = lead.card === 'wyrm' ? ['bowmen', 'wyrm', 'knight'] : lead.card === 'bones' || lead.card === 'rats' ? ['fireball', 'bomber', 'wyrm', 'knight', 'bowmen'] : lead.card === 'colossus' || lead.card === 'raider' ? ['cannon', 'bones', 'knight', 'bowmen', 'rats'] : ['knight', 'bones', 'bowmen', 'wyrm', 'cannon'];
    const id = pick(ids);
    if (id) {
      const spell = id === 'fireball';
      return { i: idx(id), x: spell ? lead.x : lane + (lead.x < 9 ? 1.5 : -1.5), y: spell ? lead.y : Math.max(20.5, Math.min(26.5, lead.y + 1.5)) };
    }
  }
  if (me.elixir >= 6) {
    const lane = Math.random() < 0.5 ? 3.5 : 14.5;
    const id = pick(['colossus', 'knight', 'wyrm', 'raider', 'bones', 'bowmen']);
    if (id) return { i: idx(id), x: lane, y: id === 'colossus' ? 27 : 24 };
  }
  const mine = g.units.filter((u) => u.side === 0 && u.y < 22 && u.card !== 'cannon');
  if (mine.length && me.elixir >= 4) {
    const id = pick(['bowmen', 'wyrm', 'bomber']);
    if (id) return { i: idx(id), x: mine[0].x, y: Math.min(27, mine[0].y + 3) };
  }
  return null;
}

let shotN = 2;
let lastShot = 0;
const start = Date.now();
while (Date.now() - start < 420000) {
  const state = await page.evaluate(() => ({ phase: window.__royale?.game?.phase, t: window.__royale?.game?.t }));
  if (state.phase === 'ended') break;
  const p = await page.evaluate(plan);
  if (p) {
    const wantShot = state.t - lastShot > 35 ? `${String(shotN++).padStart(2, '0')}-drag` : undefined;
    if (wantShot) lastShot = state.t;
    await dragCard(p.i, p.x, p.y, wantShot);
  }
  await page.waitForTimeout(120);
}
await page.waitForTimeout(2600);
await page.screenshot({ path: `${shots}/90-result.png` });
const summary = await page.evaluate(() => {
  const g = window.__royale.game;
  return { winner: g.winner, t: Math.round(g.t), crowns: g.players.map((p) => p.crowns) };
});
console.log(JSON.stringify({ summary, errors }));
if (arg.rematch) {
  await page.click('#btnRematch');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${shots}/91-rematch.png` });
}
const vid = page.video();
await ctx.close();
if (vid) console.log('video', await vid.path());
await browser.close();
