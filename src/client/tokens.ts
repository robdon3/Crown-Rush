/**
 * Crown Rush visual system — centralized design tokens.
 * Hex palette, stroke weights, spacing grid, and type properties.
 * Canvas art + CSS both consume these values; do not hardcode colours elsewhere.
 */

/** Hex palette — publication-grade, greyscale-safe values */
export const Palette = {
  /* Ink / surfaces */
  ink: '#1B2030',
  inkSoft: '#2A3144',
  paper: '#EEF1EA',
  paperDim: '#D8DED4',
  surface: '#141820',
  surfaceRaised: '#1C2230',
  surfaceCard: '#252C3C',
  surfaceCardHi: '#323A4E',
  hairline: 'rgba(255,255,255,0.14)',

  /* Arena — low-saturation analogous sage + soft sand; near-solid floor */
  floorA: '#B8C4AC',
  floorB: '#B2BEA6',
  floorPlayerTint: 'rgba(47,111,143,0.05)',
  floorEnemyTint: 'rgba(196,92,74,0.045)',
  path: 'rgba(210,196,168,0.38)',
  pathDark: 'rgba(160,140,108,0.16)',
  bank: '#D8CEBA',
  riverTop: '#7A98A8',
  riverBot: '#658698',
  riverFoam: 'rgba(255,255,255,0.22)',
  bridge: '#8A7258',
  bridgeDark: '#5E4A38',
  trunk: '#6A553E',
  canopy: '#5A7E60',
  canopyLite: '#6A9070',
  border: 'rgba(27,32,48,0.28)',

  /* Complementary teams — player cool teal-steel vs enemy warm coral */
  teamPlayer: '#2F6F8F',
  teamPlayerDark: '#1E4A62',
  teamPlayerLite: '#4A91B0',
  teamEnemy: '#C45C4A',
  teamEnemyDark: '#8A3A30',
  teamEnemyLite: '#E07A68',

  /* Triadic accents — crown gold / elixir violet / spell amber */
  crown: '#D4A84B',
  crownDeep: '#8A6820',
  crownLite: '#F0D078',
  elixir: '#8B5CF0',
  elixirDeep: '#5B35B0',
  elixirLite: '#C4A6FF',
  spell: '#E8952E',
  spellHot: '#E05A28',
  spellCore: '#FFF1B0',
  victory: '#D4A84B',
  defeat: '#E06A76',
  phase: '#D4A84B',
  mute: '#8B93A8',

  /* Neutrals for stone towers / metal */
  stone: '#B4B8C2',
  stoneHi: '#CBD0DA',
  stoneLo: '#8E94A2',
  metal: '#3A4152',
  metalHi: '#556073',
  skin: '#E2B896',
  bone: '#EDE8DC',
  wood: '#6B4423',
  shadow: 'rgba(0,0,0,0.28)',
  white: '#FFFFFF',
} as const;

export const TEAM = [Palette.teamPlayer, Palette.teamEnemy] as const;
export const TEAM_DARK = [Palette.teamPlayerDark, Palette.teamEnemyDark] as const;
export const TEAM_LITE = [Palette.teamPlayerLite, Palette.teamEnemyLite] as const;

/** Stroke weights — consistent across sprites, frames, HUD */
export const Stroke = {
  hair: 0.06,
  thin: 0.08,
  base: 0.1,
  medium: 0.14,
  thick: 0.2,
  ui: 2,
  uiHeavy: 3,
  outline: Palette.ink,
} as const;

/** Spacing grid — 4px base */
export const Space = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  cardGap: 6,
  trayPad: 8,
  hudH: 48,
  cardH: 92,
  cardRadius: 12,
} as const;

/** Type properties */
export const Type = {
  display: `"Syne", "Trebuchet MS", sans-serif`,
  ui: `"Manrope", "Segoe UI", system-ui, sans-serif`,
  /* weight / tracking / leading */
  displayWeight: 800,
  displayTracking: '0.04em',
  displayLeading: 0.9,
  hudWeight: 800,
  hudTracking: '0.02em',
  hudLeading: 1.05,
  labelWeight: 700,
  labelTracking: '0.12em',
  labelSize: '10px',
  bannerSize: '30px',
  victorySize: '56px',
  titleSize: '50px',
} as const;

/** CSS custom-property block injected / mirrored in style.css */
export function cssVars(): string {
  return `
  --ink: ${Palette.ink};
  --ink-soft: ${Palette.inkSoft};
  --paper: ${Palette.paper};
  --surface: ${Palette.surface};
  --surface-raised: ${Palette.surfaceRaised};
  --surface-card: ${Palette.surfaceCard};
  --surface-card-hi: ${Palette.surfaceCardHi};
  --hairline: ${Palette.hairline};
  --team-player: ${Palette.teamPlayer};
  --team-player-dark: ${Palette.teamPlayerDark};
  --team-enemy: ${Palette.teamEnemy};
  --team-enemy-dark: ${Palette.teamEnemyDark};
  --crown: ${Palette.crown};
  --crown-deep: ${Palette.crownDeep};
  --elixir: ${Palette.elixir};
  --elixir-deep: ${Palette.elixirDeep};
  --elixir-lite: ${Palette.elixirLite};
  --spell: ${Palette.spell};
  --victory: ${Palette.victory};
  --defeat: ${Palette.defeat};
  --phase: ${Palette.phase};
  --mute: ${Palette.mute};
  --font-display: ${Type.display};
  --font-ui: ${Type.ui};
  --space-xs: ${Space.xs}px;
  --space-sm: ${Space.sm}px;
  --space-md: ${Space.md}px;
  --space-lg: ${Space.lg}px;
  --space-xl: ${Space.xl}px;
  --stroke-ui: ${Stroke.ui}px;
  --stroke-ui-heavy: ${Stroke.uiHeavy}px;
  --radius-card: ${Space.cardRadius}px;
  --hud-h: ${Space.hudH}px;
  --card-h: ${Space.cardH}px;
  `.trim();
}
