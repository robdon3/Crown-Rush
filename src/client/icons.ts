/**
 * Shared vector glyphs. One path per mark so the HUD (inline SVG), the result
 * screen and the canvas (Path2D) all draw the same shape.
 */

/** Crown — three balled points on a banded base. Drawn in a ±1.3 × ±1.1 box. */
export const CROWN = {
  viewBox: '-1.35 -1.15 2.7 2.05',
  body: 'M-1 .74L-1.1-.42-.52.06 0-.78.52.06 1.1-.42 1 .74Z',
  balls: 'M-1.25-.5a.15.15 0 1 0 .3 0a.15.15 0 1 0-.3 0ZM-.15-.88a.15.15 0 1 0 .3 0a.15.15 0 1 0-.3 0ZM.95-.5a.15.15 0 1 0 .3 0a.15.15 0 1 0-.3 0Z',
  band: 'M-1.02.36H1.02L1 .74H-1Z',
} as const;

/** 24-unit UI glyphs. `fill` paths are solid; `line` paths are stroked at the UI stroke weight. */
export const GLYPH = {
  pause: 'M7 5h3.5v14H7zM13.5 5H17v14h-3.5z',
  speaker: 'M4 9.5h3.5L12 5.5v13L7.5 14.5H4z',
  waves: 'M15 9a4.2 4.2 0 0 1 0 6M17.4 6.4a7.8 7.8 0 0 1 0 11.2',
  cross: 'M15.5 9.5l5 5M20.5 9.5l-5 5',
} as const;
