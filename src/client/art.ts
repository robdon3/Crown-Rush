/**
 * Crown Rush vector art — units, towers, crowns and card portraits.
 *
 * Every figure is a list of flat-colour parts painted in two passes: first a
 * heavy ink stroke under everything (one unbroken contour around the whole
 * silhouette), then the fills with a light detail line. Both weights come from
 * the style guide and are fixed in tiles, so a rat and a king tower are drawn
 * with the same pen.
 *
 * Colour rules: the largest shape on every unit is team livery, materials
 * (steel, bone, wood) are shared, and light falls from the top left.
 */
import { CardId } from '../sim/balance';
import { CROWN } from './icons';
import {
  Palette,
  PaletteKey,
  Scale,
  Stroke,
  TEAM,
  TEAM_CHARGE,
  TEAM_DARK,
  TEAM_LITE,
  TEAM_STONE,
  TEAM_STONE_LITE,
  TEAM_STONE_SHADE,
  UnitClass,
  alpha,
  contourFor,
} from './tokens';

export { TEAM, TEAM_DARK };

const TAU = Math.PI * 2;
const INK = Stroke.color;

/* ------------------------------------------------------------- part model */

type Tone = PaletteKey | 'team' | 'teamDark' | 'teamLite' | 'charge' | 'stone' | 'stoneLite' | 'stoneShade';
type Tones = Record<Tone, string>;

interface Pose {
  t: number;
  lunge: number;
  aim: number;
}
type Rig = (ctx: CanvasRenderingContext2D, pose: Pose) => void;

/**
 * solid  — contour + fill + detail line (anything that shapes the silhouette)
 * flat   — fill + detail line (a shape sitting inside another)
 * inner  — fill only (shade planes, eyes, emblems)
 * line   — an open stroke of width `w` with a contour around it
 * detail — an open ink stroke at detail weight (seams, ribs)
 */
type Mode = 'solid' | 'flat' | 'inner' | 'line' | 'detail';

interface Part {
  d: Path2D;
  tone: Tone;
  mode: Mode;
  w: number;
  rig?: Rig;
}

const part = (mode: Mode) => (d: Path2D, tone: Tone, rig?: Rig): Part => ({ d, tone, mode, w: 0, rig });
const solid = part('solid');
const flat = part('flat');
const inner = part('inner');
const seam = (d: Path2D, rig?: Rig): Part => ({ d, tone: 'ink', mode: 'detail', w: 0, rig });
const line = (d: Path2D, tone: Tone, w: number, rig?: Rig): Part => ({ d, tone, mode: 'line', w, rig });

const svg = (d: string) => new Path2D(d);
const circle = (x: number, y: number, r: number) => {
  const p = new Path2D();
  p.arc(x, y, r, 0, TAU);
  return p;
};
const oval = (x: number, y: number, rx: number, ry: number, rot = 0) => {
  const p = new Path2D();
  p.ellipse(x, y, rx, ry, rot, 0, TAU);
  return p;
};
const box = (x: number, y: number, w: number, h: number, r = 0) => {
  const p = new Path2D();
  p.roundRect(x, y, w, h, r);
  return p;
};
/** Mirror a path across the vertical axis — both halves of a symmetric figure share one drawing. */
const mirror = (p: Path2D) => {
  const m = new Path2D();
  m.addPath(p, new DOMMatrix([-1, 0, 0, 1, 0, 0]));
  return m;
};
const both = (p: Path2D) => {
  const m = new Path2D(p);
  m.addPath(p, new DOMMatrix([-1, 0, 0, 1, 0, 0]));
  return m;
};

function tonesFor(team: 0 | 1): Tones {
  return {
    ...Palette,
    team: TEAM[team],
    teamDark: TEAM_DARK[team],
    teamLite: TEAM_LITE[team],
    charge: TEAM_CHARGE[team],
    stone: TEAM_STONE[team],
    stoneLite: TEAM_STONE_LITE[team],
    stoneShade: TEAM_STONE_SHADE[team],
  };
}
let toneCache: [Tones, Tones] | null = null;
const tones = (team: 0 | 1) => (toneCache ??= [tonesFor(0), tonesFor(1)])[team];

/** Paint a part list in the current transform. `cw`/`dw` are contour and detail widths in local units. */
function paint(ctx: CanvasRenderingContext2D, parts: Part[], tn: Tones, pose: Pose, cw: number, dw: number) {
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = INK;
  for (const p of parts) {
    if (p.mode !== 'solid' && p.mode !== 'line') continue;
    if (p.rig) {
      ctx.save();
      p.rig(ctx, pose);
    }
    ctx.lineWidth = p.mode === 'line' ? p.w + cw * 2 : cw * 2;
    ctx.stroke(p.d);
    if (p.rig) ctx.restore();
  }
  for (const p of parts) {
    if (p.rig) {
      ctx.save();
      p.rig(ctx, pose);
    }
    if (p.mode === 'line') {
      ctx.strokeStyle = tn[p.tone];
      ctx.lineWidth = p.w;
      ctx.stroke(p.d);
    } else if (p.mode === 'detail') {
      ctx.strokeStyle = INK;
      ctx.lineWidth = dw;
      ctx.stroke(p.d);
    } else {
      ctx.fillStyle = tn[p.tone];
      ctx.fill(p.d);
      if (p.mode !== 'inner') {
        ctx.strokeStyle = INK;
        ctx.lineWidth = dw;
        ctx.stroke(p.d);
      }
    }
    if (p.rig) ctx.restore();
  }
}

/** White hit-flash over the exact silhouette. */
function flashOver(ctx: CanvasRenderingContext2D, parts: Part[], pose: Pose, amount: number) {
  ctx.save();
  ctx.globalAlpha *= Math.min(1, amount) * 0.55;
  ctx.fillStyle = Palette.white;
  for (const p of parts) {
    if (p.mode !== 'solid') continue;
    if (p.rig) {
      ctx.save();
      p.rig(ctx, pose);
    }
    ctx.fill(p.d);
    if (p.rig) ctx.restore();
  }
  ctx.restore();
}

/* -------------------------------------------------------------------- rigs */

/** Swing a weapon about a pivot as the attack lands. */
const swing = (px: number, py: number, angle: number): Rig => (ctx, o) => {
  ctx.translate(px, py);
  ctx.rotate(o.lunge * angle);
  ctx.translate(-px, -py);
};
const shift = (dx: number, dy: number): Rig => (ctx, o) => ctx.translate(dx * o.lunge, dy * o.lunge);
const flap = (sign: 1 | -1): Rig => (ctx, o) => {
  ctx.translate(sign * 0.3, 0);
  ctx.rotate(sign * Math.sin(o.t * 13) * 0.3);
  ctx.translate(-sign * 0.3, 0);
};
const sway = (px: number, py: number, speed: number, amount: number): Rig => (ctx, o) => {
  ctx.translate(px, py);
  ctx.rotate(Math.sin(o.t * speed) * amount);
  ctx.translate(-px, -py);
};
const aimAt = (px: number, py: number, recoil: number): Rig => (ctx, o) => {
  ctx.translate(px, py);
  ctx.rotate(o.aim);
  ctx.translate(-o.lunge * recoil, 0);
};

/* ------------------------------------------------------------------ roster */

interface Figure {
  cls: UnitClass;
  parts: Part[];
  /** false for buildings: the figure never mirrors with facing */
  turns: boolean;
  /** how high a flyer hovers above its ground marker, in radii */
  hover: number;
  /** how far the figure reaches above its origin, in radii — where a health bar can sit */
  top: number;
}

/**
 * Scale class per card: swarm < light < bruiser < tank, plus flyers and
 * buildings. Plain data (no paths), so it is safe to read during server render.
 */
const UNIT_CLASS: Record<Exclude<CardId, 'fireball'>, UnitClass> = {
  knight: 'bruiser',
  colossus: 'tank',
  bowmen: 'light',
  bones: 'swarm',
  wyrm: 'flyer',
  bomber: 'light',
  cannon: 'building',
  rats: 'swarm',
  raider: 'bruiser',
};

/** Facing right (+x). Unit space: 1 = drawn radius, origin = the unit's position, ground at y ≈ 0.62. */
function buildRoster(): Record<Exclude<CardId, 'fireball'>, Figure> {
  const eyes = (x1: number, x2: number, y: number, r = 0.07) => {
    const p = circle(x1, y, r);
    p.addPath(circle(x2, y, r));
    return inner(p, 'ink');
  };

  /* Knight — bruiser. T-visor helm, shield forward, sword raised: a square, armoured read. */
  const knight: Part[] = [
    solid(svg('M-.7 0Q0-.3.7 0L.8.9Q0 1.1-.8.9Z'), 'team'),
    inner(svg('M.16-.14Q.5-.1.7 0L.8.9Q.5 1 .16 1.02Z'), 'teamDark'),
    solid(svg('M.58.44L.8.34 1.5-.98 1.3-1.04Z'), 'steel', swing(0.62, 0.4, 0.9)),
    line(svg('M.46.22L.98.52'), 'crown', 0.13, swing(0.62, 0.4, 0.9)),
    solid(svg('M-1.02-.1H-.08V.5Q-.08 1-.55 1.18-1.02 1-1.02.5Z'), 'teamDark'),
    inner(svg('M-.86.16L-.55.46-.24.16V.42L-.55.72-.86.42Z'), 'charge'),
    solid(circle(0, -0.52, 0.58), 'steel'),
    inner(svg('M.12-1.09A.58.58 0 0 1 .12.05 .8.8 0 0 0 .12-1.09Z'), 'steelShade'),
    inner(svg('M-.36-.68H.36V-.48H.07V-.14H-.07V-.48H-.36Z'), 'ink'),
    solid(svg('M-.06-1.06Q-.2-1.66-.9-1.44-.52-1.3-.54-.92-.3-1.1-.06-.94Z'), 'team'),
  ];

  /* Colossus — tank. A slab of livery plate, small head, fists that pound. */
  const pound = shift(0, -0.42);
  const colossus: Part[] = [
    solid(circle(-1.1, 0.42, 0.42), 'golem', pound),
    solid(circle(1.1, 0.42, 0.42), 'golem', pound),
    inner(svg('M1.1.84A.42.42 0 0 0 1.5.3 .5.5 0 0 1 1.1.84Z'), 'golemShade', pound),
    solid(box(-0.94, -0.5, 1.88, 1.52, 0.3), 'team'),
    inner(svg('M.3-.5H.64A.3.3 0 0 1 .94-.2V.72A.3.3 0 0 1 .64 1.02H.3Z'), 'teamDark'),
    flat(box(-0.94, 0.34, 1.88, 0.24), 'iron'),
    flat(box(-0.18, 0.28, 0.36, 0.36, 0.06), 'crown'),
    inner(svg('M0-.34L.22-.08 0 .18-.22-.08Z'), 'charge'),
    solid(oval(-0.88, -0.42, 0.42, 0.34), 'steel'),
    solid(oval(0.88, -0.42, 0.42, 0.34), 'steel'),
    inner(svg('M.88-.08A.42.34 0 0 0 1.3-.42 .5.5 0 0 1 .88-.08Z'), 'steelShade'),
    solid(box(-0.42, -1.16, 0.84, 0.78, 0.28), 'golem'),
    inner(box(-0.42, -0.98, 0.84, 0.15), 'golemShade'),
    inner(both(box(0.08, -0.8, 0.22, 0.12, 0.04)), 'ink'),
    seam(svg('M-.2-.54H.2')),
  ];

  /* Bowmen — light, ranged. Peaked hood and a bow taller than the archer. */
  const bowArc = new Path2D();
  bowArc.arc(0.5, 0.1, 0.96, -1.12, 1.12);
  const bowmen: Part[] = [
    solid(svg('M-.62.95Q-.76.1 0-.12.76.1.62.95 0 1.1-.62.95Z'), 'team'),
    inner(svg('M.14-.08Q.74.12.62.95.4 1 .14 1.02Z'), 'teamDark'),
    line(bowArc, 'wood', 0.13),
    solid(circle(0, -0.36, 0.47), 'skin'),
    solid(svg('M-.58-.28Q-.64-.72-1.02-.9-.4-1.14 0-1.02.62-1 .58-.28.3-.6 0-.6-.3-.6-.58-.28Z'), 'teamDark'),
    eyes(-0.14, 0.2, -0.3),
  ];

  /* Bone Horde — swarm. All skull: a round head on a ragged livery cloak. */
  const bones: Part[] = [
    solid(svg('M-.54.95L-.64.25Q0-.1.64.25L.54.95.27.8 0 .98-.27.8Z'), 'team'),
    solid(svg('M.5.52L.68.38 1.24-.3 1.06-.3Z'), 'boneShade', swing(0.56, 0.46, 1)),
    solid(box(-0.33, 0.1, 0.66, 0.36, 0.1), 'boneShade'),
    solid(circle(0, -0.3, 0.68), 'bone'),
    solid(svg('M-.76-.18Q-.84-1.08 0-1.08.84-1.08.76-.18.5-.76 0-.76-.5-.76-.76-.18Z'), 'teamDark'),
    inner(both(oval(0.26, -0.24, 0.17, 0.21)), 'ink'),
    inner(svg('M0-.02L.08.12H-.08Z'), 'ink'),
  ];

  /* Wyrmling — flyer. Wide scalloped wings; the whole animal wears its team colour. */
  const wing = svg('M.3-.1Q.9-1.02 1.78-.74 1.52-.42 1.64-.02 1.3-.1 1.14.2.88.02.62.28.5.1.3.2Z');
  const wingRib = svg('M.36-.06L1.6-.66M.38 0L1.14.14');
  const horn = svg('M.14-1.2L.58-1.6.36-1.1Z');
  const wyrm: Part[] = [
    solid(svg('M-.13.6Q-.06 1.36.68 1.32L.6 1.06Q.16 1.08.13.6Z'), 'teamDark', sway(0, 0.6, 6, 0.16)),
    solid(wing, 'teamDark', flap(1)),
    seam(wingRib, flap(1)),
    solid(mirror(wing), 'teamDark', flap(-1)),
    seam(mirror(wingRib), flap(-1)),
    solid(oval(0, 0.18, 0.54, 0.78), 'team'),
    inner(oval(0, 0.32, 0.3, 0.5), 'teamLite'),
    seam(svg('M-.22.14H.22M-.27.38H.27M-.2.62H.2')),
    solid(both(horn), 'bone'),
    solid(svg('M0-1.3Q.52-1.18.54-.72.42-.28 0-.24-.42-.28-.54-.72-.52-1.18 0-1.3Z'), 'team'),
    inner(both(circle(0.21, -0.78, 0.14)), 'paper'),
    inner(both(circle(0.21, -0.78, 0.06)), 'ink'),
  ];

  /* Bomber — light, splash. Goggles and a bomb as big as his head. */
  const toss = shift(-0.4, -0.7);
  const bomber: Part[] = [
    solid(oval(0, 0.42, 0.66, 0.56), 'team'),
    inner(svg('M.14-.12A.66.56 0 0 1 .14.97Z'), 'teamDark'),
    flat(box(-0.64, 0.36, 1.28, 0.16), 'leather'),
    line(svg('M.88-.22Q.98-.46 1.12-.42'), 'wood', 0.08, toss),
    solid(circle(0.88, 0.14, 0.38), 'iron', toss),
    inner(circle(0.76, 0.02, 0.11), 'ironLite', toss),
    solid(circle(0, -0.28, 0.5), 'skin'),
    solid(svg('M-.58-.32Q-.58-.94 0-.94.58-.94.58-.32 0-.52-.58-.32Z'), 'teamDark'),
    flat(both(circle(0.21, -0.25, 0.17)), 'paper'),
    inner(both(circle(0.21, -0.25, 0.065)), 'ink'),
  ];

  /* Cannon — building. A gun on a timber turntable, so it reads whichever way it swings; the deck carries the livery. */
  const aim = aimAt(0, -0.2, 0.22);
  const cannon: Part[] = [
    solid(box(-0.76, -0.2, 1.52, 0.8, 0.3), 'woodDark'),
    seam(svg('M-.38.14V.58M0 .2V.6M.38.14V.58')),
    solid(oval(0, -0.2, 0.76, 0.54), 'wood'),
    flat(oval(0, -0.2, 0.56, 0.38), 'team'),
    solid(box(-0.14, -0.27, 1.44, 0.54, 0.2), 'iron', aim),
    flat(box(0.94, -0.33, 0.36, 0.66, 0.1), 'ironLite', aim),
    solid(circle(0, -0.2, 0.32), 'steelDark'),
    flat(circle(0, -0.2, 0.14), 'crown'),
  ];

  /* Rats — swarm. Low and long; a livery cloth across the back. */
  const rats: Part[] = [
    line(svg('M-.82.38Q-1.4.8-1.56.1'), 'pink', 0.12, sway(-0.82, 0.38, 10, 0.25)),
    solid(oval(0, 0.26, 0.96, 0.6), 'fur'),
    flat(svg('M-.74-.06Q-.2-.44.4-.3L.5.56Q-.12.76-.84.56Z'), 'team'),
    solid(circle(0.42, -0.5, 0.27), 'fur'),
    inner(circle(0.42, -0.5, 0.14), 'pink'),
    solid(circle(1.0, -0.44, 0.25), 'fur'),
    inner(circle(1.0, -0.44, 0.13), 'pink'),
    solid(svg('M.4-.2Q.5-.62.92-.5 1.36-.3 1.44.04 1.1.36.7.3.36.2.4-.2Z'), 'furLite'),
    inner(circle(1.4, 0.04, 0.1), 'pink'),
    inner(circle(0.98, -0.12, 0.075), 'ink'),
  ];

  /* Raider — bruiser, fast. Everything leans forward; the scarf streams behind. */
  const thrust = shift(0.42, -0.32);
  const raider: Part[] = [
    solid(svg('M-.3-.1L-1.52-.34-1.12 0-1.58.3-.34.34Z'), 'teamDark', sway(-0.3, 0.1, 15, 0.12)),
    line(svg('M-.46.92L1.34-.48'), 'wood', 0.13, thrust),
    solid(svg('M1.22-.62L1.76-.84 1.46-.34Z'), 'steel', thrust),
    solid(oval(0.05, 0.3, 0.72, 0.72), 'team'),
    inner(svg('M.2-.4A.72.72 0 0 1 .2 1Z'), 'teamDark'),
    solid(circle(0.14, -0.36, 0.5), 'skin'),
    solid(svg('M-.42-.42Q-.42-1 .14-1 .72-1 .7-.42.14-.66-.42-.42Z'), 'steel'),
    solid(svg('M-.02-.96Q-.5-1.54-1.04-1.32-.58-1.22-.38-.8Z'), 'bone'),
    eyes(0.02, 0.36, -0.28),
    seam(svg('M-.1-.44L.1-.38M.46-.44L.28-.38')),
  ];

  const fig = (cls: UnitClass, parts: Part[], top: number, turns = true, hover = 0): Figure => ({ cls, parts, turns, hover, top: top + hover });
  return {
    knight: fig(UNIT_CLASS.knight, knight, 1.7),
    colossus: fig(UNIT_CLASS.colossus, colossus, 1.3),
    bowmen: fig(UNIT_CLASS.bowmen, bowmen, 1.2),
    bones: fig(UNIT_CLASS.bones, bones, 1.2),
    wyrm: fig(UNIT_CLASS.wyrm, wyrm, 1.65, true, 0.95),
    bomber: fig(UNIT_CLASS.bomber, bomber, 1.05),
    cannon: fig(UNIT_CLASS.cannon, cannon, 1.6, false),
    rats: fig(UNIT_CLASS.rats, rats, 0.9),
    raider: fig(UNIT_CLASS.raider, raider, 1.6),
  };
}

let roster: ReturnType<typeof buildRoster> | null = null;
const figure = (card: Exclude<CardId, 'fireball'>) => (roster ??= buildRoster())[card];

/** Which scale class a card's figure belongs to. */
export function unitClass(card: Exclude<CardId, 'fireball'>): UnitClass {
  return UNIT_CLASS[card];
}

/** Drawn radius for a unit of the given collision radius. */
export function drawnRadius(card: CardId, r: number): number {
  return card === 'fireball' ? r : r * Scale[UNIT_CLASS[card]];
}

/** Height of a unit's figure above its position, for a collision radius `r`. */
export function spriteTop(card: CardId, r: number): number {
  return card === 'fireball' ? r : drawnRadius(card, r) * figure(card).top;
}

/* ----------------------------------------------------------------- sprites */

export interface SpriteOpts {
  team: 0 | 1;
  /** animation clock, seconds */
  t: number;
  /** +1 faces right, -1 faces left */
  face: number;
  /** pixels per arena tile — fixes the pen width on screen */
  tile: number;
  lunge?: number;
  lx?: number;
  ly?: number;
  flash?: number;
  moving?: boolean;
  aim?: number;
  alpha?: number;
  /** leave out the base (card portraits of spells, deploy ghosts) */
  bare?: boolean;
}

/**
 * The base every unit stands on. Rule of tincture: the player's is a solid dark
 * field, the enemy's a light field with a coloured rim — so the two read apart
 * by shape and by value, not only by hue. Round = troop, square = building.
 */
function drawBase(ctx: CanvasRenderingContext2D, px: number, py: number, rad: number, team: 0 | 1, cls: UnitClass, cw: number) {
  const flyer = cls === 'flyer';
  const rx = rad * (flyer ? 0.72 : 1.22);
  const ry = rad * (flyer ? 0.32 : 0.56);
  const cy = py + rad * 0.62;
  ctx.fillStyle = alpha(Palette.ink, 0.2);
  ctx.beginPath();
  ctx.ellipse(px + rad * 0.08, cy + rad * 0.1, rx * 1.04, ry * 1.06, 0, 0, TAU);
  ctx.fill();
  const shape = () => {
    ctx.beginPath();
    if (cls === 'building') ctx.roundRect(px - rx, cy - ry * 1.2, rx * 2, ry * 2.4, rad * 0.14);
    else ctx.ellipse(px, cy, rx, ry, 0, 0, TAU);
  };
  shape();
  ctx.fillStyle = team === 0 ? TEAM[0] : Palette.bone;
  ctx.fill();
  ctx.lineWidth = cw;
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.save();
  shape();
  ctx.clip();
  ctx.lineWidth = rad * (team === 0 ? 0.12 : 0.36);
  ctx.strokeStyle = team === 0 ? TEAM_LITE[0] : TEAM[1];
  ctx.beginPath();
  if (cls === 'building') ctx.roundRect(px - rx, cy - ry * 1.2, rx * 2, ry * 2.4, rad * 0.14);
  else ctx.ellipse(px, cy, rx - cw * 0.5, ry - cw * 0.5, 0, 0, TAU);
  ctx.stroke();
  ctx.restore();
}

/** Fireball: a flickering three-tone flame with a deep-red contour so it holds its shape on the pale floor. */
function drawFlame(ctx: CanvasRenderingContext2D, t: number, cw: number) {
  const star = (r0: number, r1: number, n: number, phase: number) => {
    ctx.beginPath();
    for (let i = 0; i < n * 2; i++) {
      const a = (i / (n * 2)) * TAU + phase;
      const r = i % 2 ? r0 : r1 + Math.sin(t * 11 + i * 1.7) * 0.07;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  };
  ctx.lineJoin = 'round';
  star(0.8, 1.16, 7, t * 1.5);
  ctx.strokeStyle = Palette.spellDeep;
  ctx.lineWidth = cw * 2;
  ctx.stroke();
  ctx.fillStyle = Palette.spellHot;
  ctx.fill();
  star(0.54, 0.84, 7, -t * 2 + 0.4);
  ctx.fillStyle = Palette.spell;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, 0, 0.4, 0, TAU);
  ctx.fillStyle = Palette.spellCore;
  ctx.fill();
}

export function drawSprite(ctx: CanvasRenderingContext2D, card: CardId, px: number, py: number, rad: number, o: SpriteOpts) {
  const cwPx = contourFor(rad / o.tile) * o.tile;
  const dwPx = cwPx * Stroke.detailRatio;
  ctx.save();
  if (o.alpha !== undefined) ctx.globalAlpha = o.alpha;
  if (card === 'fireball') {
    ctx.translate(px, py);
    ctx.scale(rad, rad);
    drawFlame(ctx, o.t, cwPx / rad);
    ctx.restore();
    return;
  }
  const fig = figure(card);
  if (!o.bare) drawBase(ctx, px, py, rad, o.team, fig.cls, cwPx);
  const lunge = o.lunge ?? 0;
  const bob = o.moving ? Math.sin(o.t * 12) * 0.07 : Math.sin(o.t * 3) * 0.02;
  const lx = (o.lx ?? 0) * lunge * rad * 0.7;
  const ly = (o.ly ?? 0) * lunge * rad * 0.7;
  ctx.translate(px + lx, py + ly + bob * rad - fig.hover * rad);
  const flip = fig.turns && o.face < 0 ? -1 : 1;
  ctx.scale(rad * flip, rad);
  const pose: Pose = { t: o.t, lunge, aim: o.aim ?? -Math.PI / 2 };
  paint(ctx, fig.parts, tones(o.team), pose, cwPx / rad, dwPx / rad);
  if (card === 'bomber') {
    /* lit fuse */
    ctx.fillStyle = Palette.crownLite;
    ctx.beginPath();
    ctx.arc(1.12 - 0.4 * lunge, -0.44 - 0.7 * lunge, 0.1 + Math.sin(o.t * 20) * 0.035, 0, TAU);
    ctx.fill();
  } else if (card === 'wyrm' && lunge > 0.3) {
    ctx.fillStyle = Palette.spell;
    ctx.beginPath();
    ctx.arc(0, -0.2, 0.16 + lunge * 0.18, 0, TAU);
    ctx.fill();
    ctx.fillStyle = Palette.spellCore;
    ctx.beginPath();
    ctx.arc(0, -0.2, 0.08 + lunge * 0.08, 0, TAU);
    ctx.fill();
  } else if (card === 'bowmen') {
    /* string and nocked arrow follow the draw */
    const nx = 0.9 - lunge * 0.55;
    ctx.strokeStyle = Palette.paper;
    ctx.lineWidth = dwPx / rad;
    ctx.beginPath();
    ctx.moveTo(0.92, -0.76);
    ctx.lineTo(nx, 0.1);
    ctx.lineTo(0.92, 0.96);
    ctx.stroke();
  }
  if ((o.flash ?? 0) > 0) flashOver(ctx, fig.parts, pose, (o.flash ?? 0) * 6);
  ctx.restore();
}

/* ------------------------------------------------------------------- crown */

let crownPaths: { body: Path2D; balls: Path2D; band: Path2D } | null = null;

/** The crown mark, in gold foil unless a flat colour is given. `s` is half its width. */
export function drawCrown(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, tile: number, fill?: string) {
  const c = (crownPaths ??= { body: svg(CROWN.body), balls: svg(CROWN.balls), band: svg(CROWN.band) });
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.lineJoin = 'round';
  ctx.strokeStyle = INK;
  ctx.lineWidth = (Stroke.contour * tile * 2) / s;
  ctx.stroke(c.body);
  ctx.stroke(c.balls);
  let paintFill: string | CanvasGradient = fill ?? Palette.crown;
  if (!fill) {
    /* foil: light catches the top-left edge and falls off to deep gold */
    const g = ctx.createLinearGradient(-1, -0.9, 0.9, 0.8);
    g.addColorStop(0, Palette.crownLite);
    g.addColorStop(0.42, Palette.crown);
    g.addColorStop(1, Palette.crownDeep);
    paintFill = g;
  }
  ctx.fillStyle = paintFill;
  ctx.fill(c.body);
  ctx.fill(c.balls);
  ctx.fillStyle = alpha(Palette.ink, 0.22);
  ctx.fill(c.band);
  ctx.lineWidth = (Stroke.detail * tile) / s;
  ctx.stroke(c.body);
  ctx.stroke(c.balls);
  ctx.restore();
}

/* ------------------------------------------------------------------ towers */

export interface TowerOpts {
  side: 0 | 1;
  king: boolean;
  /** pixels per arena tile */
  tile: number;
  t: number;
  aim: number;
  recoil?: number;
  flash?: number;
  /** king only: false while the king sleeps */
  active?: boolean;
  /** 0..1 glow while the king wakes */
  wake?: number;
}

/**
 * Tower figures in units of the drawn tower radius, origin at the tower's
 * position. Princess and king share one masonry module — foundation, coursed
 * shaft, parapet, four merlons — so the two sides' six towers read as a set.
 */
function buildTowers() {
  const coursing = svg(
    'M-.8-.5H.8M-.8-.18H.8M-.8.14H.8M-.4-.82V-.5M.3-.82V-.5M0-.5V-.18M-.52-.5V-.18M.52-.5V-.18M-.4-.18V.14M.3-.18V.14',
  );
  const merlons = new Path2D();
  for (const x of [-0.94, -0.44, 0.08, 0.58]) merlons.roundRect(x, -1.4, 0.36, 0.36, 0.04);
  const masonry = (): Part[] => [
    solid(box(-1.02, 0.22, 2.04, 0.7, 0.12), 'stoneShade'),
    solid(box(-0.8, -0.82, 1.6, 1.42, 0.04), 'stone'),
    inner(box(0.44, -0.82, 0.36, 1.42), 'stoneShade'),
    seam(coursing),
    inner(box(-0.06, -0.6, 0.12, 0.34, 0.06), 'ink'),
  ];
  const parapet = (): Part[] => [solid(merlons, 'stone'), solid(box(-0.96, -1.1, 1.92, 0.34, 0.05), 'stoneLite')];
  const door = flat(svg('M-.24.6V.22Q-.24-.04 0-.04 .24-.04.24.22V.6Z'), 'teamDark');

  const princess: Part[] = [
    ...masonry(),
    door,
    line(svg('M0-2.08V-2.62'), 'woodDark', 0.07),
    solid(svg('M.03-2.62L.62-2.46.03-2.28Z'), 'teamLite', sway(0.03, -2.45, 5, 0.1)),
    solid(svg('M-.78-1.08L0-2.1.78-1.08Z'), 'team'),
    inner(svg('M0-2.1L.78-1.08H.1Z'), 'teamDark'),
    seam(svg('M-.4-1.58H.4M-.58-1.32H.58')),
    solid(circle(0, -2.1, 0.11), 'crown'),
    ...parapet(),
  ];

  const turret = (x: number): Part[] => [
    solid(box(x - 0.24, -1.56, 0.48, 0.5, 0.04), 'stone'),
    solid(svg(`M${x - 0.32}-1.54L${x}-2.02 ${x + 0.32}-1.54Z`), 'team'),
  ];
  const king: Part[] = [
    ...masonry(),
    flat(svg('M-.34-.72H.34V.06L0-.12-.34.06Z'), 'team'),
    door,
    ...turret(-0.72),
    ...turret(0.72),
    ...parapet(),
    solid(box(-0.4, -1.34, 0.8, 0.3, 0.06), 'stoneLite'),
  ];
  return { princess, king };
}

let towers: ReturnType<typeof buildTowers> | null = null;

/** Draw a standing tower. `r` is the tower's collision radius in pixels. */
export function drawTower(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, o: TowerOpts) {
  const fig = (towers ??= buildTowers())[o.king ? 'king' : 'princess'];
  const tn = tones(o.side);
  const R = r * Scale.tower;
  const cw = (Stroke.contour * o.tile) / R;
  const dw = (Stroke.detail * o.tile) / R;
  const pose: Pose = { t: o.t, lunge: 0, aim: o.aim };
  ctx.save();
  ctx.translate(x, y + r * 0.1);
  /* cast shadow, down and to the right of the light */
  ctx.fillStyle = alpha(Palette.ink, 0.2);
  ctx.beginPath();
  ctx.ellipse(R * 0.16, R * 0.78, R * 1.14, R * 0.36, 0, 0, TAU);
  ctx.fill();
  ctx.scale(R, R);
  if (o.wake) {
    ctx.fillStyle = alpha(Palette.crownLite, 0.5 * Math.min(1, o.wake));
    ctx.beginPath();
    ctx.arc(0, -0.5, 1.5, 0, TAU);
    ctx.fill();
  }
  paint(ctx, fig, tn, pose, cw, dw);
  /* the gun on the battlement turns to its target and kicks when it fires */
  ctx.save();
  ctx.translate(0, o.king ? -1.2 : -0.94);
  ctx.rotate(o.aim);
  const barrel = new Path2D();
  barrel.roundRect(0.02 - (o.recoil ?? 0), -0.12, 0.72, 0.24, 0.06);
  ctx.lineJoin = 'round';
  ctx.strokeStyle = INK;
  ctx.lineWidth = cw * 2;
  ctx.stroke(barrel);
  ctx.fillStyle = Palette.iron;
  ctx.fill(barrel);
  ctx.restore();
  ctx.fillStyle = Palette.steelDark;
  ctx.beginPath();
  ctx.arc(0, o.king ? -1.2 : -0.94, 0.14, 0, TAU);
  ctx.fill();
  ctx.lineWidth = dw;
  ctx.stroke();
  if ((o.flash ?? 0) > 0) flashOver(ctx, fig, pose, o.flash ?? 0);
  ctx.restore();
  if (o.king) {
    const cy = y + r * 0.1 - R * 1.8 - Math.sin(o.t * 3) * R * 0.03;
    drawCrown(ctx, x, cy, R * 0.4, o.tile);
  }
}

/** A fallen tower: scorched ground and its own stone, so the ruin still says whose it was. */
export function drawRubble(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, side: 0 | 1, tile: number, seeds: number[]) {
  const tn = tones(side);
  ctx.save();
  ctx.fillStyle = alpha(Palette.ink, 0.24);
  ctx.beginPath();
  ctx.ellipse(x, y + r * 0.3, r * 1.0, r * 0.6, 0, 0, TAU);
  ctx.fill();
  ctx.lineJoin = 'round';
  ctx.strokeStyle = INK;
  const stones = seeds.map((s, i) => {
    const a = s * TAU + i;
    const size = r * (0.2 + s * 0.2);
    return { x: x + Math.cos(a) * r * 0.62 * (0.4 + s * 0.6), y: y + r * 0.3 + Math.sin(a) * r * 0.34, size, rot: s * 3, tone: (['stone', 'stoneShade', 'stoneLite'] as const)[i % 3] };
  });
  for (const pass of [0, 1]) {
    for (const st of stones) {
      ctx.save();
      ctx.translate(st.x, st.y);
      ctx.rotate(st.rot);
      ctx.beginPath();
      ctx.roundRect(-st.size, -st.size * 0.7, st.size * 2, st.size * 1.4, st.size * 0.25);
      if (pass === 0) {
        ctx.lineWidth = Stroke.contour * tile * 2;
        ctx.stroke();
      } else {
        ctx.fillStyle = tn[st.tone];
        ctx.fill();
        ctx.lineWidth = Stroke.detail * tile;
        ctx.stroke();
      }
      ctx.restore();
    }
  }
  /* a scrap of the fallen banner */
  ctx.beginPath();
  ctx.moveTo(x - r * 0.2, y + r * 0.12);
  ctx.lineTo(x + r * 0.28, y + r * 0.02);
  ctx.lineTo(x + r * 0.18, y + r * 0.34);
  ctx.closePath();
  ctx.lineWidth = Stroke.contour * tile * 2;
  ctx.stroke();
  ctx.fillStyle = tn.team;
  ctx.fill();
  ctx.restore();
}

/* ----------------------------------------------------------- card portraits */

/**
 * Card art: the unit exactly as it stands on the board, framed to its class —
 * a tank fills the window, a swarm shows its numbers.
 */
export function cardIcon(card: CardId, size: number, team: 0 | 1 = 0): HTMLCanvasElement {
  const dpr = Math.min(3, Math.max(2, window.devicePixelRatio || 1));
  const c = document.createElement('canvas');
  c.width = c.height = Math.round(size * dpr);
  c.style.width = c.style.height = size + 'px';
  const ctx = c.getContext('2d')!;
  ctx.scale(dpr, dpr);
  /* pen width: what the board uses on a phone, scaled gently with the portrait */
  const tile = Math.max(15, size * 0.3);
  const at = (x: number, y: number, rad: number, aim?: number) =>
    drawSprite(ctx, card, size * x, size * y, size * rad, { team, t: 0.4, face: 1, tile, moving: false, aim });
  switch (card) {
    case 'knight':
      at(0.48, 0.56, 0.27);
      break;
    case 'colossus':
      at(0.5, 0.58, 0.3);
      break;
    case 'bowmen':
      at(0.3, 0.52, 0.2);
      at(0.64, 0.62, 0.2);
      break;
    case 'bones':
      at(0.5, 0.4, 0.17);
      at(0.27, 0.66, 0.17);
      at(0.73, 0.66, 0.17);
      break;
    case 'wyrm':
      at(0.5, 0.71, 0.24);
      break;
    case 'bomber':
      at(0.44, 0.58, 0.28);
      break;
    case 'cannon':
      at(0.46, 0.6, 0.3, -0.72);
      break;
    case 'rats':
      at(0.44, 0.36, 0.17);
      at(0.3, 0.7, 0.17);
      at(0.68, 0.62, 0.17);
      break;
    case 'raider':
      at(0.5, 0.6, 0.27);
      break;
    case 'fireball':
      at(0.5, 0.5, 0.3);
      break;
  }
  return c;
}
