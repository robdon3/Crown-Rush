/**
 * Crown Rush style guide — the single source of truth for the game's look.
 *
 * Everything visual reads from here: canvas art (art.ts, render.ts, fx.ts),
 * the stylesheet (style.css consumes the custom properties from `cssVars()`,
 * injected once by app/layout.tsx) and the living style guide at /style.
 * `npm run verify:style` fails if a colour or font is hardcoded anywhere else.
 *
 * Design idea: a heraldic game board. Heraldry's rule of tincture — never
 * colour on colour, never metal on metal — is a value-contrast rule, so the
 * palette is built as a greyscale ladder first and coloured second:
 *
 *   value   8   ink            outlines, HUD chrome
 *          25   player teal    dark tincture
 *          52   enemy coral    mid tincture
 *          80   arena floor    the quiet ground both teams sit on
 *          94   paper / bone   highlights, text on chrome
 *
 * Teams are complementary hues (teal 194° / coral 12°) split across the value
 * ladder, so they stay apart in greyscale. Elixir violet, spell amber and
 * jade form the accent triad; crown gold is the one metal.
 */

/* ------------------------------------------------------------------ colour */

export const Palette = {
  /* Ink and chrome */
  ink: '#12151F',
  inkSoft: '#232838',
  surface: '#161A24',
  surfaceRaised: '#1E2330',
  surfaceCard: '#272D3C',
  surfaceCardHi: '#343B4E',
  paper: '#F5F1E6',
  paperDim: '#C9CCD6',
  mute: '#9299AC',
  white: '#FFFFFF',

  /* Arena — low-saturation analogous greens through sand to water */
  floor: '#C8D1B9',
  floorSeam: '#B9C4A9',
  floorSpeck: '#AEBB9F',
  lane: '#DCD9C3',
  laneSeam: '#C2BFA6',
  bank: '#E7E3D2',
  bankShade: '#B4AF99',
  riverTop: '#6C96A4',
  riverBot: '#587F8F',
  riverLine: '#A9C6CF',
  bridge: '#E9E4D3',
  bridgeJoint: '#BDB8A3',
  parapet: '#8C8773',
  shrub: '#7F9C78',
  shrubLite: '#97B08D',
  shrubShade: '#5F7C5C',

  /* Teams — complementary hues, split across the value ladder */
  teamPlayer: '#0F4C62',
  teamPlayerDark: '#0A3343',
  teamPlayerLite: '#2B7A96',
  teamPlayerUi: '#5EC2DB',
  teamEnemy: '#F26B4A',
  teamEnemyDark: '#BF442B',
  teamEnemyLite: '#FF9A7B',
  teamEnemyUi: '#FF8364',

  /* Each side quarries its own stone: cool slate vs warm sandstone */
  slate: '#5E7184',
  slateLite: '#7B8D9E',
  slateShade: '#46586C',
  sand: '#CDAE80',
  sandLite: '#E0C79C',
  sandShade: '#A98B60',

  /* The one metal */
  crown: '#E2B13C',
  crownDeep: '#9A7320',
  crownLite: '#F9E08E',

  /* Accent triad — elixir violet / spell amber / jade */
  elixir: '#7A4BDF',
  elixirDeep: '#4E2DA6',
  elixirLite: '#C9AEFF',
  spell: '#F59A2E',
  spellHot: '#E0502A',
  spellDeep: '#9E2A14',
  spellCore: '#FFF3BF',
  jade: '#2FA37A',
  jadeDeep: '#1B7257',
  jadeLite: '#92E2C2',

  /* Materials shared by both armies */
  steel: '#B4BECB',
  steelShade: '#8390A1',
  steelDark: '#525D6D',
  iron: '#2E3441',
  ironLite: '#4B5364',
  skin: '#F2CBA4',
  skinShade: '#D9A57C',
  bone: '#F5F0E2',
  boneShade: '#CDC6B2',
  wood: '#8D6B45',
  woodDark: '#5F462D',
  leather: '#7B5B3D',
  fur: '#9FA1AC',
  furLite: '#BDBFC8',
  pink: '#EBA9B4',
  golem: '#B9A892',
  golemShade: '#8E7D69',
  smoke: '#8B867C',
  dust: '#E4DCC6',
} as const;

export type PaletteKey = keyof typeof Palette;

/** Hex token → rgba() at the given opacity. The only place alpha colours are made. */
export function alpha(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/** Greyscale value 0–100 (Rec. 709 luma on sRGB) — the number the value ladder is tuned on. */
export function value(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  return ((0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255) * 100;
}

/** WCAG 2 contrast ratio between two hex tokens. */
export function contrast(a: string, b: string): number {
  const lum = (hex: string) => {
    const n = parseInt(hex.slice(1), 16);
    const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Per-team colour sets, indexed by side (0 = player, 1 = enemy). */
export const TEAM = [Palette.teamPlayer, Palette.teamEnemy] as const;
export const TEAM_DARK = [Palette.teamPlayerDark, Palette.teamEnemyDark] as const;
export const TEAM_LITE = [Palette.teamPlayerLite, Palette.teamEnemyLite] as const;
/** Team colour for text and marks on dark chrome (HUD crowns, labels). */
export const TEAM_UI = [Palette.teamPlayerUi, Palette.teamEnemyUi] as const;
/** Health-bar fills on an ink plate — 16 points of value apart, so bars also read in greyscale. */
export const TEAM_BAR = [Palette.teamPlayerUi, Palette.teamEnemy] as const;
/** Rule of tincture: the charge that sits on each team's field (light on dark, dark on mid). */
export const TEAM_CHARGE = [Palette.paper, Palette.ink] as const;
export const TEAM_STONE = [Palette.slate, Palette.sand] as const;
export const TEAM_STONE_LITE = [Palette.slateLite, Palette.sandLite] as const;
export const TEAM_STONE_SHADE = [Palette.slateShade, Palette.sandShade] as const;

/** Accent per card kind — the triad doing a job. */
export const KIND_ACCENT = {
  troop: Palette.floor,
  building: Palette.jadeLite,
  spell: Palette.spell,
} as const;

/* ------------------------------------------------------------------ stroke */

/**
 * Two weights carry every drawing: a heavy contour around the silhouette and a
 * light detail line inside it. Board weights are in arena tiles, UI weights in
 * CSS px.
 *
 * The contour is optically scaled: it grows with the figure (a fixed share of
 * its radius) between a fine and a heavy limit, so a rat is not drowned by the
 * line that suits a king tower. See `contourFor`.
 */
export const Stroke = {
  /* figures (× tile) */
  contour: 0.14,
  contourFine: 0.065,
  /** contour as a share of the figure's drawn radius, before clamping */
  contourRatio: 0.13,
  detail: 0.06,
  /** detail line as a share of the contour */
  detailRatio: 0.43,
  /* arena (× tile) */
  hair: 0.035,
  thin: 0.06,
  base: 0.1,
  bold: 0.16,
  /* UI (px) */
  uiHair: 1,
  ui: 2,
  uiHeavy: 3,
  color: Palette.ink,
} as const;

/** Contour weight (in tiles) for a figure whose drawn radius is `radius` tiles. */
export function contourFor(radius: number): number {
  return Math.min(Stroke.contour, Math.max(Stroke.contourFine, radius * Stroke.contourRatio));
}

/* ------------------------------------------------------------------- space */

/** 4px baseline grid. Every margin, gap and size in the stylesheet is one of these. */
export const Space = {
  x1: 4,
  x2: 8,
  x3: 12,
  x4: 16,
  x5: 20,
  x6: 24,
  x7: 28,
  x8: 32,
  x10: 40,
  x12: 48,
  x14: 56,
  x16: 64,
} as const;

export const Radius = { sm: 6, md: 10, lg: 14, pill: 999 } as const;

/** Fixed component sizes (px), all on the 4px grid. */
export const Size = {
  /* stacked (phone) layout */
  hud: 48,
  hudCompact: 40,
  card: 96,
  cardCompact: 76,
  cardMini: 56,
  chip: 28,
  gem: 24,
  elixirBar: 20,
  iconBtn: 36,
  column: 480,
  /* rail (desktop) layout */
  rail: 208,
  railHand: 272,
  cardRail: 136,
  chipRail: 44,
  /* card portraits (px, square) per context */
  artHand: 56,
  artMini: 40,
  artRail: 96,
  artDetail: 88,
  guide: 960,
  swatch: 132,
} as const;

/**
 * Layout breakpoints, px. Media queries can't read custom properties, so the
 * stylesheet repeats these numbers and `npm run verify:style` checks they match.
 */
export const Breakpoint = {
  /** At this width (and a landscape aspect) the stack becomes the three-column rail. */
  rail: 900,
  /** Below this height a phone gets the compact scoreboard and hand. */
  short: 700,
} as const;

/* -------------------------------------------------------------------- type */

/**
 * Grenze — a roman/blackletter hybrid — is the display voice: titles, banners,
 * primary actions. Archivo — a sturdy, high x-height grotesque with fixed-width
 * numerals and a width axis — carries everything you read at a glance: costs,
 * timers, names, body copy. Families come from next/font (see app/layout.tsx).
 */
export const Type = {
  display: `var(--font-grenze), 'Iowan Old Style', Georgia, serif`,
  ui: `var(--font-archivo), 'Segoe UI', system-ui, sans-serif`,
  /* modular scale, px */
  size: { micro: 10, label: 11, small: 13, body: 14, lead: 16, h3: 20, h2: 28, numeral: 26, banner: 30, clock: 44, title: 52, victory: 56 },
  weight: { body: 500, label: 700, numeral: 800, display: 800, displayHeavy: 900 },
  tracking: { display: '0.012em', banner: '0.02em', numeral: '0.01em', label: '0.015em', body: '0' },
  leading: { display: 0.94, banner: 1.04, numeral: 1, label: 1.15, body: 1.45 },
  /** Archivo width axis (%). Names are set slightly condensed so they fit a card without shrinking. */
  width: { label: 88, normal: 100 },
} as const;

/* ------------------------------------------------------------------- scale */

/**
 * How large each class is drawn relative to its collision radius. Sim radii
 * already separate swarm < light < bruiser < tank < tower; swarm units get a
 * small boost so they stay legible on a phone without crowding bruisers.
 */
export const Scale = {
  swarm: 1.5,
  light: 1.18,
  bruiser: 1.15,
  tank: 1.12,
  building: 1.08,
  flyer: 1.15,
  tower: 0.88,
} as const;

export type UnitClass = keyof typeof Scale;

/* ---------------------------------------------------------- css properties */

const kebab = (s: string) => s.replace(/[A-Z0-9]+/g, (m) => '-' + m.toLowerCase());

/** The custom-property block the stylesheet runs on. Injected by app/layout.tsx. */
export function cssVars(): string {
  const out: string[] = [];
  for (const [k, v] of Object.entries(Palette)) out.push(`--c-${kebab(k)}:${v}`);
  for (const [k, v] of Object.entries(Space)) out.push(`--s-${k.slice(1)}:${v}px`);
  for (const [k, v] of Object.entries(Radius)) out.push(`--r-${k}:${v}px`);
  for (const [k, v] of Object.entries(Size)) out.push(`--z-${kebab(k)}:${v}px`);
  out.push(`--stroke-hair:${Stroke.uiHair}px`, `--stroke:${Stroke.ui}px`, `--stroke-heavy:${Stroke.uiHeavy}px`);
  out.push(`--font-display:${Type.display}`, `--font-ui:${Type.ui}`);
  for (const [k, v] of Object.entries(Type.size)) out.push(`--t-${k}:${v}px`);
  for (const [k, v] of Object.entries(Type.weight)) out.push(`--w-${kebab(k)}:${v}`);
  for (const [k, v] of Object.entries(Type.tracking)) out.push(`--k-${k}:${v}`);
  for (const [k, v] of Object.entries(Type.leading)) out.push(`--l-${k}:${v}`);
  out.push(`--wdth-label:${Type.width.label}%`);
  return out.join(';');
}

/* ------------------------------------------------------------- canvas type */

let families: { display: string; ui: string } | null = null;

/**
 * Canvas `font` string for a type role. next/font serves the families under
 * hashed names, so canvas text has to read the resolved stack off the document
 * rather than name the typeface.
 */
export function canvasFont(role: 'display' | 'ui', px: number, weight: number = Type.weight.numeral): string {
  if (!families && typeof document !== 'undefined') {
    const cs = getComputedStyle(document.documentElement);
    const read = (name: string, fallback: string) => cs.getPropertyValue(name).trim() || fallback;
    families = { display: read('--font-display', 'Georgia, serif'), ui: read('--font-ui', 'system-ui, sans-serif') };
  }
  const fam = families ? families[role] : role === 'ui' ? 'system-ui, sans-serif' : 'Georgia, serif';
  return `${weight} ${px}px ${fam}`;
}
