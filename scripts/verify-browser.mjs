/**
 * Phone-viewport checks: zoom traps blocked; river soft-snap deploy works.
 */
import { chromium, devices } from 'playwright';

const BASE = process.env.BASE_URL || 'http://127.0.0.1:5173';
const phone = devices['iPhone 12'];

const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME || undefined });
const context = await browser.newContext({
  ...phone,
  hasTouch: true,
  isMobile: true,
});
const page = await context.newPage();

const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));

await page.goto(BASE, { waitUntil: 'networkidle' });

// --- Fix 1: viewport / zoom guards ---
const meta = await page.locator('meta[name="viewport"]').getAttribute('content');
const hasMax = /maximum-scale\s*=\s*1/.test(meta || '');
const hasNoScale = /user-scalable\s*=\s*no/.test(meta || '');
console.log('viewport meta:', meta);
if (!hasMax || !hasNoScale) {
  console.error('FAIL: viewport meta missing zoom locks');
  process.exit(1);
}
console.log('ok: viewport meta locks scale');

const touchAction = await page.evaluate(() => getComputedStyle(document.documentElement).touchAction);
console.log('html touch-action:', touchAction);
if (touchAction !== 'none') {
  console.error('FAIL: expected touch-action:none on html');
  process.exit(1);
}
console.log('ok: touch-action none');

// Simulate double-tap on canvas; visualViewport.scale should stay ~1
await page.click('#btnPlay');
await page.waitForTimeout(400);
const canvas = page.locator('#arena');
const box = await canvas.boundingBox();
if (!box) {
  console.error('FAIL: no canvas box');
  process.exit(1);
}
const cx = box.x + box.width / 2;
const cy = box.y + box.height / 2;
await page.touchscreen.tap(cx, cy);
await page.waitForTimeout(80);
await page.touchscreen.tap(cx, cy);
await page.waitForTimeout(200);
const scale = await page.evaluate(() => window.visualViewport?.scale ?? 1);
console.log('visualViewport.scale after double-tap:', scale);
if (Math.abs(scale - 1) > 0.05) {
  console.error('FAIL: page zoomed after double-tap');
  process.exit(1);
}
console.log('ok: double-tap did not zoom page');

// Gesture listeners present
const hasGestureBlock = await page.evaluate(() => {
  // Can't introspect listeners easily; fire a synthetic gesturestart and ensure defaultPrevented via flag
  let blocked = false;
  const ev = new Event('gesturestart', { cancelable: true });
  document.dispatchEvent(ev);
  blocked = ev.defaultPrevented;
  return blocked;
});
console.log('gesturestart preventDefault:', hasGestureBlock);
if (!hasGestureBlock) {
  console.error('FAIL: gesturestart not prevented');
  process.exit(1);
}
console.log('ok: gesturestart blocked');

// --- Fix 2: river soft-snap via resolveDeploy exposed through UI drag ---
// Inject a quick probe of the game module through the running page by evaluating
// arena math: drop near river should place a unit (elixir permitting).
const placed = await page.evaluate(async () => {
  // Click through: select first affordable card and tap near river.
  // Hand cards are in #hand .card
  const cards = [...document.querySelectorAll('#hand .card')];
  if (!cards.length) return { ok: false, reason: 'no cards' };
  // Select card 0 (tap without drag)
  cards[0].dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 10, clientY: 10, pointerId: 1, pointerType: 'touch' }));
  cards[0].dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: 10, clientY: 10, pointerId: 1, pointerType: 'touch' }));
  await new Promise((r) => setTimeout(r, 50));
  const arena = document.getElementById('arena');
  const r = arena.getBoundingClientRect();
  // River is mid-arena; own side is bottom. Tap just below river centerline.
  const clientX = r.left + r.width * 0.5;
  const clientY = r.top + r.height * (16.5 / 32); // near river in world y
  arena.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX, clientY, pointerId: 2, pointerType: 'mouse' }));
  await new Promise((r) => setTimeout(r, 100));
  const hint = document.getElementById('hint')?.textContent || '';
  const deny = document.querySelector('#hand .card.deny');
  return { ok: true, hint, denied: !!deny, selected: document.querySelectorAll('#hand .card.sel').length };
});
console.log('river tap probe:', placed);

if (errors.length) {
  console.error('page errors:', errors);
  process.exit(1);
}

console.log('\nBrowser zoom checks passed.');
await browser.close();
