import { AI } from '../sim/ai';
import {
  ALL_CARDS,
  ARENA_H,
  ARENA_W,
  CARDS,
  CardId,
  DEFAULT_DECK,
  DOUBLE_AT,
  ELIXIR_MAX,
  MATCH_TIME,
  OVERTIME,
  TICK,
} from '../sim/balance';
import {
  MAX_STRENGTH_STEP,
  PlayerSkillState,
  applyMatchUpdate,
  defaultSkillState,
  parseState,
  personaFromStrength,
  signalsFromMatch,
} from '../sim/dda';
import { Game, GameEvent } from '../sim/game';
import { Rng } from '../sim/rng';
import { cardIcon } from './art';
import { haptics } from './haptics';
import { CROWN } from './icons';
import { Preview, Renderer } from './render';
import { sfx } from './sfx';
import { Palette, Size } from './tokens';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const params = new URLSearchParams(location.search);
const SPEED = Math.max(0.25, Math.min(20, Number(params.get('speed') ?? 1)));
const SKILL_KEY = 'cr.skill.v1';

const AI_DECKS: CardId[][] = [
  ['colossus', 'knight', 'bowmen', 'bomber', 'bones', 'fireball', 'wyrm', 'rats'],
  ['raider', 'knight', 'rats', 'bomber', 'bowmen', 'fireball', 'wyrm', 'cannon'],
  ['fireball', 'knight', 'bowmen', 'wyrm', 'raider', 'cannon', 'bones', 'colossus'],
  ['colossus', 'wyrm', 'bowmen', 'cannon', 'bones', 'knight', 'rats', 'fireball'],
];

let canvas: HTMLCanvasElement;
let renderer: Renderer;
let skill: PlayerSkillState = defaultSkillState();
let skillBackend: 'postgres' | 'pglite' | 'localStorage' | 'unavailable' = 'localStorage';
let matchStrength = skill.strength;
let matchLeaked = [0, 0];
let ratingPending: { before: number; after: number; strengthBefore: number; strengthAfter: number } | null = null;

let game: Game | null = null;
let ai: AI | null = null;
let paused = false;
let acc = 0;
let matchSeed = 1;
let endTimer = 0;
let playCooldown = 0;
let selected = -1;
let cardEls: HTMLElement[] = [];
let slotCards: (CardId | null)[] = [null, null, null, null];
let lastNext: CardId | null = null;
let lastWasFull = false;
let lastTimeTxt = '';
let wasDouble = false;
let drag: { i: number; id: number; sx: number; sy: number; moved: boolean; touch: boolean } | null = null;
let hover: { x: number; y: number; touch: boolean } | null = null;
let hintTimer = 0;
const DECK_KEY = 'cr.deck';

function loadDeck(): CardId[] {
  try {
    const raw = localStorage.getItem(DECK_KEY);
    if (!raw) return DEFAULT_DECK.slice();
    const parsed = JSON.parse(raw) as string[];
    if (!Array.isArray(parsed) || parsed.length !== 8) return DEFAULT_DECK.slice();
    const ok = parsed.every((c) => ALL_CARDS.includes(c as CardId));
    if (!ok || new Set(parsed).size !== 8) return DEFAULT_DECK.slice();
    return parsed as CardId[];
  } catch {
    return DEFAULT_DECK.slice();
  }
}

function saveDeck(deck: CardId[]) {
  try {
    localStorage.setItem(DECK_KEY, JSON.stringify(deck));
  } catch {
    /* ignore */
  }
}

let myDeck: CardId[] = DEFAULT_DECK.slice();
let dexPick: CardId | null = null;
let booted = false;

function loadSkillLocal(): PlayerSkillState {
  try {
    const raw = localStorage.getItem(SKILL_KEY);
    if (!raw) return defaultSkillState();
    return parseState(JSON.parse(raw)) ?? defaultSkillState();
  } catch {
    return defaultSkillState();
  }
}

function saveSkillLocal(state: PlayerSkillState) {
  try {
    localStorage.setItem(SKILL_KEY, JSON.stringify(state));
  } catch {
    /* ignore */
  }
}

async function loadSkillRemote(): Promise<boolean> {
  try {
    const res = await fetch('/api/player', { credentials: 'same-origin', cache: 'no-store' });
    if (!res.ok) return false;
    const data = await res.json();
    if (data?.backend === 'postgres' || data?.backend === 'pglite') {
      skillBackend = data.backend;
    }
    if (data?.ok && data.state) {
      const parsed = parseState(data.state);
      if (parsed) {
        skill = parsed;
        saveSkillLocal(skill);
        return true;
      }
    }
    // Server reachable but no verified identity — keep local, still note backend
    if (data?.backend) skillBackend = data.backend === 'unavailable' ? 'localStorage' : data.backend;
  } catch {
    /* fall through to localStorage */
  }
  return false;
}

async function persistSkill(state: PlayerSkillState, matchPayload?: Record<string, unknown>) {
  saveSkillLocal(state);
  try {
    const body = matchPayload
      ? { action: 'match', signals: matchPayload }
      : { action: 'put', state };
    const res = await fetch('/api/player', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) return;
    const data = await res.json();
    if (data?.ok && data.state) {
      const parsed = parseState(data.state);
      if (parsed) {
        skill = parsed;
        saveSkillLocal(skill);
      }
      if (data.backend === 'postgres' || data.backend === 'pglite') skillBackend = data.backend;
    }
  } catch {
    skillBackend = skillBackend === 'postgres' || skillBackend === 'pglite' ? skillBackend : 'localStorage';
  }
}

function refreshSkillUi() {
  const ratingEl = document.getElementById('skillRating');
  const fill = document.getElementById('skillFill');
  const hint = document.getElementById('skillHint');
  if (ratingEl) ratingEl.textContent = String(Math.round(skill.rating));
  if (fill) fill.style.width = `${Math.round(skill.strength * 100)}%`;
  if (hint) {
    const backend =
      skillBackend === 'postgres'
        ? 'Saved to your account'
        : skillBackend === 'pglite'
          ? 'Saved on server (dev DB)'
          : 'Saved on this device';
    hint.textContent = `${backend}. The enemy adapts by up to ${Math.round(MAX_STRENGTH_STEP * 100)}% a match to keep games close.`;
  }
}

function preventBrowserZoom() {
  const block = (e: Event) => e.preventDefault();
  for (const ev of ['gesturestart', 'gesturechange', 'gestureend'] as const) {
    document.addEventListener(ev, block, { passive: false });
  }
  let lastTouchEnd = 0;
  document.addEventListener(
    'touchend',
    (e) => {
      const now = performance.now();
      if (now - lastTouchEnd < 350) e.preventDefault();
      lastTouchEnd = now;
    },
    { passive: false },
  );
  document.addEventListener(
    'touchmove',
    (e) => {
      if (e.touches.length > 1) e.preventDefault();
    },
    { passive: false },
  );
  const vv = window.visualViewport;
  if (vv) {
    const resetZoom = () => {
      if (Math.abs(vv.scale - 1) < 0.01) return;
      const el = document.documentElement;
      el.style.transform = 'scale(1)';
      el.style.transformOrigin = '0 0';
      requestAnimationFrame(() => {
        el.style.transform = '';
        el.style.transformOrigin = '';
      });
    };
    vv.addEventListener('resize', resetZoom);
    vv.addEventListener('scroll', resetZoom);
  }
}

/** Which layout the stylesheet is in: one stacked column, or scoreboard / arena / hand side by side. */
let layout: 'stack' | 'rail' = 'stack';

/**
 * Fit the arena to whatever the chrome leaves free. The stylesheet owns the
 * layout (and says which one is active through `--layout`); this only measures
 * the scoreboard and tray and gives the board the largest 18:32 box that fits.
 */
function resize() {
  const app = $('app');
  const top = $('top');
  const bottom = $('bottom');
  const root = document.documentElement;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const cs = getComputedStyle(app);
  const next = cs.getPropertyValue('--layout').trim() === 'rail' ? 'rail' : 'stack';
  let aw: number;
  if (next === 'rail') {
    root.style.removeProperty('--cw');
    const padX = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight);
    const padY = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
    const gap = parseFloat(cs.columnGap) || 0;
    const availW = vw - padX - gap * 2 - top.offsetWidth - bottom.offsetWidth;
    aw = Math.min(availW, ((vh - padY) * ARENA_W) / ARENA_H);
  } else {
    const availH = vh - top.offsetHeight - bottom.offsetHeight;
    aw = Math.min(vw, Size.column, (availH * ARENA_W) / ARENA_H);
    const cw = Math.max(aw, Math.min(vw, 360));
    root.style.setProperty('--cw', Math.floor(cw) + 'px');
  }
  renderer.resize(Math.max(120, Math.floor(aw)));
  if (next !== layout) {
    layout = next;
    if (game) {
      /* card portraits are drawn per layout; redraw the hand at the new size */
      slotCards = [null, null, null, null];
      lastNext = null;
      syncHand(true);
    }
  }
}

function fmt(s: number) {
  s = Math.max(0, Math.ceil(s));
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}

function say(text: string, ms = 1400) {
  const h = $('hint');
  h.textContent = text;
  h.classList.add('show');
  hintTimer = ms / 1000;
}

/** A match callout on the arena ribbon. A second line (after a newline) is set as a plain subline. */
function banner(text: string, color: string = Palette.paper) {
  const b = $('banner');
  const [head, sub] = text.split('\n');
  const main = document.createElement('span');
  main.className = 'bannerMain';
  main.textContent = head;
  main.style.color = color;
  b.replaceChildren(main);
  if (sub) {
    const line = document.createElement('span');
    line.className = 'bannerSub';
    line.textContent = sub;
    b.appendChild(line);
  }
  b.classList.remove('show');
  void b.offsetWidth;
  /* Step a long callout down until it fits the ribbon (narrow phones). */
  const bs = getComputedStyle(b);
  const maxW = b.clientWidth - parseFloat(bs.paddingLeft) - parseFloat(bs.paddingRight);
  let size = parseFloat(getComputedStyle(main).fontSize) || 24;
  while (size > 14 && main.getBoundingClientRect().width > maxW) {
    size -= 1;
    main.style.fontSize = size + 'px';
  }
  b.classList.add('show');
}

type CardVariant = 'hand' | 'mini' | 'grid' | 'detail';

/** The card component: cost gem, portrait window, name plate. Variants differ only in portrait size and plate. */
function buildCardEl(card: CardId, variant: CardVariant = 'grid'): HTMLElement {
  const def = CARDS[card];
  const el = document.createElement('div');
  el.className = 'card' + (variant === 'mini' ? ' mini plain' : variant === 'detail' ? ' plain' : '');
  el.dataset.kind = def.kind;
  const art = document.createElement('div');
  art.className = 'art';
  const size =
    variant === 'mini' ? Size.artMini : variant === 'detail' ? Size.artDetail : variant === 'hand' && layout === 'rail' ? Size.artRail : Size.artHand;
  art.appendChild(cardIcon(card, size));
  el.appendChild(art);
  const cost = document.createElement('div');
  cost.className = 'cost';
  cost.textContent = String(def.cost);
  el.appendChild(cost);
  if (variant === 'hand' || variant === 'grid') {
    const nm = document.createElement('div');
    nm.className = 'nm';
    nm.textContent = def.name;
    el.appendChild(nm);
  }
  if (variant === 'hand') {
    const m = document.createElement('div');
    m.className = 'meter';
    el.appendChild(m);
  }
  return el;
}

function setupHand() {
  const hand = $('hand');
  hand.innerHTML = '';
  cardEls = [];
  slotCards = [null, null, null, null];
  for (let i = 0; i < 4; i++) {
    const el = document.createElement('div');
    el.className = 'card';
    el.dataset.slot = String(i);
    el.addEventListener('pointerdown', (e) => onCardDown(e, i));
    el.addEventListener('pointermove', onCardMove);
    el.addEventListener('pointerup', onCardUp);
    el.addEventListener('pointercancel', onCardCancel);
    hand.appendChild(el);
    cardEls.push(el);
  }
  lastNext = null;
}

function syncHand(initial = false) {
  const p = game!.players[0];
  for (let i = 0; i < 4; i++) {
    const c = p.hand[i];
    if (slotCards[i] !== c) {
      slotCards[i] = c;
      const fresh = buildCardEl(c, 'hand');
      const el = cardEls[i];
      el.dataset.kind = fresh.dataset.kind;
      el.replaceChildren(...Array.from(fresh.childNodes));
      if (!initial) {
        el.classList.remove('deal');
        void el.offsetWidth;
        el.classList.add('deal');
      }
    }
  }
  if (lastNext !== p.next) {
    lastNext = p.next;
    const n = $('nextCard');
    const fresh = buildCardEl(p.next, 'mini');
    n.dataset.kind = fresh.dataset.kind;
    n.replaceChildren(...Array.from(fresh.childNodes));
  }
}

function toWorld(clientX: number, clientY: number, lift: number) {
  const r = canvas.getBoundingClientRect();
  const x = ((clientX - r.left) / r.width) * ARENA_W;
  const y = ((clientY - lift - r.top) / r.height) * ARENA_H;
  const inside = clientX >= r.left && clientX <= r.right && clientY - lift >= r.top && clientY - lift <= r.bottom;
  return { x, y, inside };
}

function snap(card: CardId, x: number, y: number) {
  if (CARDS[card].kind === 'spell') return { x: Math.round(x * 2) / 2, y: Math.round(y * 2) / 2 };
  return { x: Math.floor(x) + 0.5, y: Math.floor(y) + 0.5 };
}

/** Always clamp ghost/drop to the nearest legal cell — illegal placement is impossible. */
function resolveDrop(card: CardId, x: number, y: number): { x: number; y: number; valid: boolean } {
  const s = snap(card, x, y);
  if (!game) return { ...s, valid: false };
  const clamped = game.resolveDeploy(0, s.x, s.y, card);
  if (clamped) return { x: clamped.x, y: clamped.y, valid: true };
  return { ...s, valid: false };
}

function setPreview(i: number, clientX: number, clientY: number, touch: boolean) {
  if (!game) return;
  const card = game.players[0].hand[i];
  const w = toWorld(clientX, clientY, touch ? 56 : 0);
  if (!w.inside) {
    renderer.preview = null;
    return;
  }
  const s = resolveDrop(card, w.x, w.y);
  const affordable = game.players[0].elixir >= CARDS[card].cost - 1e-6;
  // Ghost always shows the clamped legal spot when one exists.
  renderer.preview = { card, x: s.x, y: s.y, valid: s.valid, affordable } as Preview;
}

function beginHold(i: number) {
  if (!game) return;
  renderer.holdCard = game.players[0].hand[i];
  renderer.preview = null;
}

function clearHold() {
  renderer.preview = null;
  renderer.holdCard = null;
}

function tryPlay(i: number, x: number, y: number): boolean {
  if (!game || game.phase === 'ended') return false;
  const card = game.players[0].hand[i];
  const s = resolveDrop(card, x, y);
  if (playCooldown > 0) return false;
  // No zone toasts — clamp makes illegal placement impossible. If somehow
  // still invalid (no legal cell), silently refuse without a "can't place" hint.
  if (!s.valid) {
    const el = cardEls[i];
    el.classList.remove('deny');
    void el.offsetWidth;
    el.classList.add('deny');
    haptics.play('tap');
    return false;
  }
  const res = game.play(0, i, s.x, s.y);
  if (res === true) {
    playCooldown = 0.2;
    haptics.play(CARDS[card].kind === 'spell' ? 'spell' : 'deploy');
    syncHand();
    return true;
  }
  const el = cardEls[i];
  el.classList.remove('deny');
  void el.offsetWidth;
  el.classList.add('deny');
  haptics.play('tap');
  if (res !== false && (res as any).reason === 'elixir') {
    const eb = $('elixirBar');
    eb.classList.remove('shake');
    void eb.offsetWidth;
    eb.classList.add('shake');
    say('Not enough elixir');
    sfx.play('hit', { volume: 0.4 });
  }
  return false;
}

function onCardDown(e: PointerEvent, i: number) {
  if (!game || game.phase === 'ended' || paused) return;
  e.preventDefault();
  sfx.unlock();
  const el = cardEls[i];
  el.setPointerCapture(e.pointerId);
  drag = { i, id: e.pointerId, sx: e.clientX, sy: e.clientY, moved: false, touch: e.pointerType !== 'mouse' };
  sfx.play('cardSelect');
  haptics.play('select');
  cardEls.forEach((c, k) => c.classList.toggle('sel', k === i && selected !== i));
  beginHold(i);
}

function onCardMove(e: PointerEvent) {
  if (!drag || e.pointerId !== drag.id) return;
  const dx = e.clientX - drag.sx;
  const dy = e.clientY - drag.sy;
  if (!drag.moved && Math.hypot(dx, dy) > 10) {
    drag.moved = true;
    cardEls[drag.i].classList.add('drag');
    cardEls[drag.i].classList.remove('sel');
    selected = -1;
  }
  if (drag.moved) setPreview(drag.i, e.clientX, e.clientY, drag.touch);
}

function onCardUp(e: PointerEvent) {
  if (!drag || e.pointerId !== drag.id || !game) return;
  const d = drag;
  drag = null;
  const el = cardEls[d.i];
  el.classList.remove('drag');
  if (d.moved) {
    const w = toWorld(e.clientX, e.clientY, d.touch ? 56 : 0);
    if (w.inside) tryPlay(d.i, w.x, w.y);
    clearHold();
    selected = -1;
    cardEls.forEach((c) => c.classList.remove('sel'));
  } else {
    if (selected === d.i) {
      selected = -1;
      clearHold();
      el.classList.remove('sel');
    } else {
      selected = d.i;
      cardEls.forEach((c, k) => c.classList.toggle('sel', k === d.i));
      beginHold(d.i);
      say('Tap the arena to deploy');
    }
  }
}

function onCardCancel(e: PointerEvent) {
  if (!drag || e.pointerId !== drag.id) return;
  cardEls[drag.i].classList.remove('drag');
  drag = null;
  clearHold();
}

function wireCanvasInput() {
  canvas.addEventListener('pointermove', (e) => {
    if (selected >= 0 && game) {
      hover = { x: e.clientX, y: e.clientY, touch: e.pointerType !== 'mouse' };
      setPreview(selected, e.clientX, e.clientY, false);
    }
  });
  canvas.addEventListener('pointerdown', (e) => {
    if (selected < 0 || !game || paused) return;
    e.preventDefault();
    sfx.unlock();
    const w = toWorld(e.clientX, e.clientY, 0);
    if (!w.inside) return;
    const i = selected;
    const ok = tryPlay(i, w.x, w.y);
    if (ok) {
      selected = -1;
      cardEls.forEach((c) => c.classList.remove('sel'));
      clearHold();
    }
  });
  canvas.addEventListener('pointerleave', () => {
    if (selected >= 0) renderer.preview = null;
  });

  window.addEventListener('keydown', (e) => {
    if (!game) return;
    if (e.key >= '1' && e.key <= '4') {
      const i = Number(e.key) - 1;
      selected = selected === i ? -1 : i;
      cardEls.forEach((c, k) => c.classList.toggle('sel', k === selected));
      if (selected >= 0) beginHold(selected);
      else clearHold();
      sfx.play('cardSelect');
    } else if (e.key === 'Escape') {
      if (selected >= 0) {
        selected = -1;
        clearHold();
        cardEls.forEach((c) => c.classList.remove('sel'));
      } else togglePause();
    } else if (e.key === 'p') togglePause();
  });
}

function onGameEvent(e: GameEvent) {
  renderer.onEvent(e);
  const pan = (x: number) => (x / ARENA_W - 0.5) * 1.2;
  switch (e.type) {
    case 'deploy': {
      if (e.card === 'fireball') {
        sfx.play('cardSelect', { volume: 0.6 });
        setTimeout(() => sfx.play('spell', { pan: pan(e.x) }), 420);
      } else sfx.play('deploy', { pan: pan(e.x), volume: e.side === 0 ? 1 : 0.6 });
      break;
    }
    case 'hit':
      if (e.target.kind === 'tower') {
        sfx.play('towerHit', { pan: pan(e.x), volume: 0.8 });
        if (e.target.side === 0) haptics.play('towerHit');
      } else if (!e.splash) sfx.play('hit', { pan: pan(e.x), volume: 0.5 });
      break;
    case 'tower': {
      const mine = e.tower.side === 0;
      sfx.play('towerDown');
      sfx.play('crown');
      haptics.play('towerDown');
      const el = document.getElementById(mine ? 'foeCrowns' : 'meCrowns')!;
      el.classList.remove('pop');
      void el.offsetWidth;
      el.classList.add('pop');
      banner(e.tower.king ? (mine ? 'KING DOWN!' : 'KING DESTROYED!') : mine ? 'TOWER LOST!' : 'TOWER DESTROYED!', mine ? Palette.teamEnemyLite : Palette.crownLite);
      break;
    }
    case 'kingWake':
      sfx.play('elixirReady', { volume: 0.5 });
      break;
    case 'phase':
      if (e.phase === 'double') {
        banner('DOUBLE ELIXIR!', Palette.elixirLite);
        sfx.play('elixirReady');
        haptics.play('select');
      } else {
        banner('OVERTIME!\nNext tower wins', Palette.teamEnemyLite);
        sfx.play('crown');
      }
      break;
    case 'end': {
      endTimer = 1.5;
      renderer.hitstop = Math.max(renderer.hitstop, 0.3);
      setTimeout(() => {
        sfx.play(e.winner === 0 ? 'win' : e.winner === null ? 'crown' : 'lose');
        haptics.play(e.winner === 0 ? 'win' : 'lose');
      }, 500);
      break;
    }
  }
}

function startMatch(seed?: number) {
  matchSeed = seed ?? Math.floor(Math.random() * 1e9);
  const rng = new Rng(matchSeed);
  const aiDeck = rng.pick(AI_DECKS);
  matchStrength = skill.strength;
  const persona = personaFromStrength(matchStrength);
  matchLeaked = [0, 0];
  ratingPending = null;
  game = new Game({
    seed: matchSeed,
    decks: [myDeck, aiDeck],
    onEvent: onGameEvent,
    elixirBias: [0, persona.elixirBias],
  });
  ai = new AI(1, matchStrength, matchSeed);
  paused = false;
  acc = 0;
  endTimer = 0;
  selected = -1;
  drag = null;
  wasDouble = false;
  lastWasFull = false;
  lastTimeTxt = '';
  renderer.reset(game);
  setupHand();
  syncHand(true);
  $('menu').classList.remove('show');
  $('result').classList.remove('show');
  $('pause').classList.remove('show');
  $('meCrowns').textContent = '0';
  $('foeCrowns').textContent = '0';
  resize();
  banner('FIGHT!', Palette.paper);
  say('Tap a card, then tap the arena, or drag it', 2600);
  (window as any).__royale = { game, ai, renderer, skill, matchStrength, myDeck, banner, say };
}

function refreshDeckPreview() {
  const prev = $('deckPreview');
  prev.innerHTML = '';
  for (const c of myDeck) prev.appendChild(buildCardEl(c, 'grid'));
}

function showMenu() {
  game = null;
  renderer.game = null;
  $('result').classList.remove('show');
  $('pause').classList.remove('show');
  $('dex')?.classList.remove('show');
  refreshSkillUi();
  refreshDeckPreview();
  $('menu').classList.add('show');
}

const KIND_LABEL = { troop: 'Troop', building: 'Building', spell: 'Spell' } as const;

/** The Card Dex detail panel: the selected card's portrait, cost, kind, traits and what it does. */
function renderDexDetail() {
  const box = $('dexDetail');
  box.replaceChildren();
  if (!dexPick) {
    const p = document.createElement('p');
    p.className = 'dexEmpty';
    p.textContent = 'Tap any card to see what it does.';
    box.appendChild(p);
    return;
  }
  const def = CARDS[dexPick];
  box.appendChild(buildCardEl(dexPick, 'detail'));
  const info = document.createElement('div');
  info.className = 'dexInfo';
  const name = document.createElement('div');
  name.className = 'dexName';
  name.textContent = def.name;
  const meta = document.createElement('div');
  meta.className = 'dexMeta';
  const chip = (text: string, cls = '') => {
    const c = document.createElement('span');
    c.className = 'chip' + (cls ? ' ' + cls : '');
    c.textContent = text;
    meta.appendChild(c);
  };
  chip(`${def.cost} elixir`, 'price');
  chip(def.count > 1 ? `${KIND_LABEL[def.kind]} ×${def.count}` : KIND_LABEL[def.kind], 'kind');
  for (const t of def.tags) if (t !== def.kind) chip(t.charAt(0).toUpperCase() + t.slice(1));
  const blurb = document.createElement('p');
  blurb.className = 'dexBlurb';
  blurb.textContent = def.blurb;
  info.append(name, meta, blurb);
  box.appendChild(info);
}

function renderDex() {
  const deckEl = $('dexDeck');
  const colEl = $('dexCollection');
  deckEl.innerHTML = '';
  colEl.innerHTML = '';
  for (const c of myDeck) {
    const el = buildCardEl(c, 'grid');
    el.classList.add('dexCard');
    if (dexPick === c) el.classList.add('dexSel');
    el.addEventListener('click', () => onDexDeckTap(c));
    deckEl.appendChild(el);
  }
  for (const c of ALL_CARDS) {
    const el = buildCardEl(c, 'grid');
    el.classList.add('dexCard');
    const inDeck = myDeck.includes(c);
    if (inDeck) el.classList.add('inDeck');
    if (dexPick === c) el.classList.add('dexSel');
    el.addEventListener('click', () => onDexCollectionTap(c));
    colEl.appendChild(el);
  }
  renderDexDetail();
  $('dexHint').textContent = !dexPick
    ? 'Pick one card from your deck and one from the collection to swap them.'
    : myDeck.includes(dexPick)
      ? `${CARDS[dexPick].name} is in your deck. Tap a collection card to swap it in.`
      : `${CARDS[dexPick].name} is not in your deck. Tap a deck card to replace it.`;
}

function onDexDeckTap(card: CardId) {
  sfx.unlock();
  sfx.play('cardSelect');
  if (dexPick && !myDeck.includes(dexPick)) {
    const idx = myDeck.indexOf(card);
    if (idx >= 0) {
      myDeck[idx] = dexPick;
      dexPick = null;
      saveDeck(myDeck);
      renderDex();
      return;
    }
  }
  if (dexPick === card) {
    dexPick = null;
    renderDex();
    return;
  }
  // Remove from deck only if we can replace with something from collection later —
  // require selecting a collection card first to swap. Tap again with no pick: select for swap-out.
  dexPick = card;
  renderDex();
}

function onDexCollectionTap(card: CardId) {
  sfx.unlock();
  sfx.play('cardSelect');
  if (myDeck.includes(card)) {
    dexPick = dexPick === card ? null : card;
    renderDex();
    return;
  }
  if (dexPick && myDeck.includes(dexPick)) {
    const idx = myDeck.indexOf(dexPick);
    myDeck[idx] = card;
    dexPick = null;
    saveDeck(myDeck);
    renderDex();
    return;
  }
  dexPick = dexPick === card ? null : card;
  renderDex();
}

function showDex() {
  $('menu').classList.remove('show');
  dexPick = null;
  renderDex();
  $('dex').classList.add('show');
}

function showResult() {
  const g = game!;
  const w = g.winner;
  const t = $('resTitle');
  t.textContent = w === 0 ? 'VICTORY' : w === null ? 'DRAW' : 'DEFEAT';
  t.className = w === 0 ? 'win' : w === null ? 'draw' : 'lose';
  t.style.fontSize = '';
  t.style.letterSpacing = '';
  const slots = (n: number, cls: 'me' | 'foe') => `<div class="rc ${cls}"><span>${cls === 'me' ? 'You' : 'Enemy'}</span><div class="slots">${[0, 1, 2]
    .map((i) => `<svg viewBox="${CROWN.viewBox}" class="${i < n ? 'on' : ''}" style="animation-delay:${0.3 + i * 0.25}s"><path d="${CROWN.body}${CROWN.balls}"/></svg>`)
    .join('')}</div></div>`;
  const stat = (value: string, label: string) => `<div class="stat"><b>${value}</b><span>${label}</span></div>`;
  $('resCrowns').innerHTML = slots(g.players[0].crowns, 'me') + slots(g.players[1].crowns, 'foe');
  const m = Math.floor(g.t / 60);
  const s = Math.floor(g.t % 60);
  const tiebreak = g.t >= MATCH_TIME + OVERTIME - 0.1 && g.players[0].crowns === g.players[1].crowns;
  $('resStats').innerHTML =
    stat(`${g.players[0].crowns}–${g.players[1].crowns}`, 'Crowns') +
    stat(`${m}:${String(s).padStart(2, '0')}`, tiebreak ? 'Tiebreak on tower health' : 'Match time') +
    stat(String(Math.round(g.players[0].spent)), 'Elixir spent');

  const towerHp = (side: 0 | 1) => g.towersOf(side).reduce((n, tw) => n + Math.max(0, tw.hp), 0);
  const signals = signalsFromMatch({
    winner: w,
    crowns: [g.players[0].crowns, g.players[1].crowns],
    towerHp: [towerHp(0), towerHp(1)],
    spent: [g.players[0].spent, g.players[1].spent],
    leaked: [matchLeaked[0], matchLeaked[1]],
    matchLength: g.t,
    streak: skill.streak,
  });
  // Apply update against the strength that was actually used this match
  const before = { ...skill, strength: matchStrength };
  const after = applyMatchUpdate(before, signals);
  ratingPending = {
    before: before.rating,
    after: after.rating,
    strengthBefore: matchStrength,
    strengthAfter: after.strength,
  };
  skill = after;
  void persistSkill(skill, {
    winner: w,
    crowns: [g.players[0].crowns, g.players[1].crowns],
    towerHp: [towerHp(0), towerHp(1)],
    spent: [g.players[0].spent, g.players[1].spent],
    leaked: [matchLeaked[0], matchLeaked[1]],
    matchLength: g.t,
    streak: before.streak,
    outcome: signals.outcome,
  });

  const rs = document.getElementById('resSkill');
  if (rs && ratingPending) {
    const dR = ratingPending.after - ratingPending.before;
    const dS = ratingPending.strengthAfter - ratingPending.strengthBefore;
    /* new value first, change beside it */
    const change = (v: number, digits: number, cls = '') => `<em class="${cls}">${v < 0 ? '−' : '+'}${Math.abs(v).toFixed(digits)}</em>`;
    rs.innerHTML =
      stat(`${Math.round(ratingPending.after)}${change(dR, 0, dR > 0 ? 'up' : dR < 0 ? 'down' : '')}`, 'Skill rating') +
      stat(`${(ratingPending.strengthAfter * 100).toFixed(0)}%${change(dS * 100, 1)}`, 'Enemy strength');
  }
  refreshSkillUi();
  $('result').classList.add('show');
  renderer.fx.confetti(0, 0, 0);
}

function togglePause() {
  if (!game || game.phase === 'ended') return;
  paused = !paused;
  $('pause').classList.toggle('show', paused);
}

function updateHud() {
  const g = game;
  if (!g) return;
  const p = g.players[0];
  const el = p.elixir;
  $('elixirFill').style.width = (el / ELIXIR_MAX) * 100 + '%';
  const eb = $('elixirBar');
  eb.classList.toggle('double', g.doubleElixir);
  const full = el >= ELIXIR_MAX - 0.01;
  eb.classList.toggle('full', full);
  if (full && !lastWasFull) sfx.play('elixirReady', { volume: 0.5 });
  lastWasFull = full;
  const v = Math.floor(el + 1e-6);
  const ev = $('elixirVal');
  if (ev.textContent !== String(v)) {
    ev.textContent = String(v);
    const n = $('elixirNum');
    n.classList.remove('bump');
    void n.offsetWidth;
    n.classList.add('bump');
  }
  const hold = drag ? p.hand[drag.i] : selected >= 0 ? p.hand[selected] : null;
  const cost = $('elixirCost');
  if (hold) {
    const c = CARDS[hold].cost;
    const from = Math.max(0, el - c);
    cost.style.opacity = '1';
    cost.style.left = (from / ELIXIR_MAX) * 100 + '%';
    cost.style.width = ((el - from) / ELIXIR_MAX) * 100 + '%';
  } else cost.style.opacity = '0';
  for (let i = 0; i < 4; i++) {
    const c = CARDS[p.hand[i]];
    const el2 = cardEls[i];
    const ok = el >= c.cost - 1e-6;
    el2.classList.toggle('poor', !ok);
    const meter = el2.querySelector('.meter') as HTMLElement | null;
    if (meter) meter.style.height = ok ? '0%' : Math.min(100, (1 - el / c.cost) * 100) + '%';
  }
  if (!g.doubleElixir !== !wasDouble) wasDouble = g.doubleElixir;
  const tl = g.phase === 'overtime' ? g.timeLeft : Math.max(0, g.timeLeft);
  const txt = fmt(tl);
  if (txt !== lastTimeTxt) {
    lastTimeTxt = txt;
    $('time').textContent = txt;
    if (tl <= 10 && tl > 0 && g.phase !== 'ended') sfx.play('cardSelect', { volume: 0.35 });
  }
  const clock = $('clock');
  const phase = g.phase === 'overtime' ? 'Overtime' : g.doubleElixir ? 'Double elixir' : '';
  const pl = $('phaseLabel');
  if (pl.textContent !== phase) pl.textContent = phase;
  clock.classList.toggle('urgent', tl <= 10 && g.phase === 'regular');
  clock.classList.toggle('phase', phase !== '');
  clock.classList.toggle('overtime', g.phase === 'overtime');
  if ($('meCrowns').textContent !== String(p.crowns)) $('meCrowns').textContent = String(p.crowns);
  const fc = g.players[1].crowns;
  if ($('foeCrowns').textContent !== String(fc)) $('foeCrowns').textContent = String(fc);
}

let last = performance.now();
function frame(now: number) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (hintTimer > 0) {
    hintTimer -= dt;
    if (hintTimer <= 0) $('hint').classList.remove('show');
  }
  playCooldown = Math.max(0, playCooldown - dt);
  const g = game;
  if (g && !paused) {
    if (g.phase !== 'ended') {
      let ts = 1;
      if (renderer.hitstop > 0) {
        renderer.hitstop -= dt;
        ts = 0.25;
      }
      acc += dt * SPEED * ts;
      let steps = 0;
      const maxSteps = Math.ceil(SPEED * 3) + 3;
      while (acc >= TICK && steps < maxSteps && (g.phase as string) !== 'ended') {
        ai!.update(g.view(1));
        g.step(TICK);
        if (g.players[0].elixir >= ELIXIR_MAX - 0.05) matchLeaked[0] += TICK;
        if (g.players[1].elixir >= ELIXIR_MAX - 0.05) matchLeaked[1] += TICK;
        acc -= TICK;
        steps++;
      }
      if (acc > TICK * 4) acc = 0;
    } else if (endTimer > 0) {
      endTimer -= dt;
      if (endTimer <= 0) showResult();
    }
    updateHud();
    renderer.update(dt);
    renderer.draw(Math.min(1, acc / TICK));
  } else if (g) {
    renderer.draw(Math.min(1, acc / TICK));
  } else {
    renderer.update(dt);
    renderer.draw(0);
  }
  requestAnimationFrame(frame);
}

function wireMenu() {
  refreshSkillUi();
  refreshDeckPreview();
  $('btnPlay').addEventListener('click', () => {
    sfx.unlock();
    sfx.play('crown', { volume: 0.7 });
    startMatch();
  });
  $('btnDex').addEventListener('click', () => {
    sfx.unlock();
    sfx.play('cardSelect');
    showDex();
  });
  $('btnDexBack').addEventListener('click', () => {
    sfx.play('cardSelect');
    showMenu();
  });
  $('btnDexDone').addEventListener('click', () => {
    sfx.play('crown', { volume: 0.5 });
    saveDeck(myDeck);
    showMenu();
  });
  $('btnRematch').addEventListener('click', () => {
    sfx.play('cardSelect');
    startMatch();
  });
  $('btnMenu').addEventListener('click', showMenu);
  $('btnResume').addEventListener('click', togglePause);
  $('btnQuit').addEventListener('click', () => {
    paused = false;
    showMenu();
  });
  $('btnPause').addEventListener('click', () => {
    sfx.unlock();
    togglePause();
  });
  const mute = $('btnMute');
  const mi = () => {
    mute.classList.toggle('muted', sfx.isMuted);
    mute.setAttribute('aria-pressed', String(!sfx.isMuted));
    mute.setAttribute('aria-label', sfx.isMuted ? 'Sound off' : 'Sound on');
  };
  mi();
  mute.addEventListener('click', () => {
    sfx.unlock();
    sfx.toggleMute();
    mi();
  });
}

export async function boot() {
  if (booted) return;
  booted = true;
  canvas = $<HTMLCanvasElement>('arena');
  renderer = new Renderer(canvas);
  myDeck = loadDeck();
  skill = loadSkillLocal();
  skillBackend = 'localStorage';
  await loadSkillRemote();
  // Optional strength override for demos / tests (0..1 or 0..100)
  const force = params.get('strength');
  if (force != null && force !== '') {
    let s = Number(force);
    if (s > 1) s = s / 100;
    if (Number.isFinite(s)) skill = { ...skill, strength: Math.max(0, Math.min(1, s)) };
  }
  preventBrowserZoom();
  wireCanvasInput();
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => setTimeout(resize, 100));
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && game && game.phase !== 'ended' && !paused) togglePause();
  });
  wireMenu();
  resize();
  /* type metrics settle once the webfonts land; refit then */
  void document.fonts?.ready.then(resize);
  requestAnimationFrame(frame);
  if (params.get('autostart')) startMatch(Number(params.get('seed') ?? 0) || undefined);
  (window as any).__royaleBoot = { skill, skillBackend };
}

void ALL_CARDS;
void DOUBLE_AT;
