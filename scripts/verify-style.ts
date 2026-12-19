/**
 * Style-guide check.
 *
 * 1. The palette holds its greyscale value ladder and its text/contour
 *    contrast ratios (so a token edit can't quietly break the value check).
 * 2. Nothing outside src/client/tokens.ts names a colour or a typeface, and
 *    the stylesheet takes every type and size value from a custom property
 *    that the token file actually generates.
 *
 * Run: npm run verify:style
 */
import { readFileSync, readdirSync, statSync } from 'fs';
import { join, relative } from 'path';
import { Breakpoint, Palette as P, contrast, cssVars, value, type PaletteKey } from '../src/client/tokens';

const ROOT = join(import.meta.dirname, '..');
const failures: string[] = [];
let checks = 0;
const check = (ok: boolean, msg: string) => {
  checks++;
  if (!ok) failures.push(msg);
};

/* ------------------------------------------------------------ value ladder */

const v = (k: PaletteKey) => value(P[k]);
const below = (lo: PaletteKey, hi: PaletteKey, gap: number) =>
  check(v(hi) - v(lo) >= gap, `value: ${lo} (${v(lo).toFixed(1)}) should sit at least ${gap} below ${hi} (${v(hi).toFixed(1)})`);

/* ink < player < enemy < floor < paper */
below('ink', 'teamPlayer', 12);
below('teamPlayer', 'teamEnemy', 20);
below('teamEnemy', 'floor', 20);
below('floor', 'paper', 10);
/* each side's stone follows its team: slate dark, sandstone mid, both under the floor */
below('slate', 'sand', 20);
below('slateLite', 'sandLite', 20);
below('sand', 'floor', 8);
/* the ground is one quiet, light family; the river is the one dark band across it */
for (const k of ['lane', 'bank', 'bridge'] as const) check(Math.abs(v(k) - v('floor')) <= 10, `value: ${k} (${v(k).toFixed(1)}) should stay within 10 of floor (${v('floor').toFixed(1)})`);
below('riverTop', 'floor', 20);
below('riverTop', 'bridge', 25);
below('shrub', 'floor', 15);

/* ---------------------------------------------------------------- contrast */

const pair = (fg: PaletteKey, bg: PaletteKey, min: number, what: string) => {
  const c = contrast(P[fg], P[bg]);
  check(c >= min, `contrast: ${fg} on ${bg} is ${c.toFixed(2)}:1, needs ${min}:1 (${what})`);
};
pair('paper', 'teamPlayer', 4.5, 'player score chip');
pair('ink', 'teamEnemy', 4.5, 'enemy score chip');
pair('ink', 'crown', 4.5, 'Play button');
pair('paper', 'elixir', 4.5, 'elixir cost');
pair('paper', 'surface', 7, 'HUD text');
pair('paperDim', 'surface', 7, 'secondary text');
pair('paper', 'surfaceCard', 7, 'card name plate');
pair('mute', 'surface', 4.5, 'labels');
pair('mute', 'surfaceRaised', 4.5, 'labels on panels');
pair('mute', 'surfaceCard', 4.5, 'labels on cards');
pair('teamPlayerUi', 'ink', 4.5, 'player health bar on its plate');
pair('teamEnemy', 'ink', 4.5, 'enemy health bar on its plate');
pair('crownLite', 'ink', 7, 'gold banner text');
pair('teamEnemyLite', 'ink', 7, 'enemy banner text');
pair('elixirLite', 'ink', 7, 'elixir banner text');
pair('ink', 'floor', 7, 'contour on the floor');
pair('ink', 'lane', 7, 'contour on the lanes');
pair('ink', 'bridge', 7, 'contour on the bridges');

/* -------------------------------------------------------------- source lint */

const walk = (dir: string, ext: RegExp): string[] =>
  readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p, ext) : ext.test(name) ? [p] : [];
  });

const TOKENS = join(ROOT, 'src/client/tokens.ts');
const sources = [...walk(join(ROOT, 'src/client'), /\.(ts|tsx|css)$/), ...walk(join(ROOT, 'app'), /\.(ts|tsx|css)$/)].filter((f) => f !== TOKENS);

const NAMED = 'white|black|red|green|blue|yellow|orange|purple|gr[ae]y|gold|silver|pink|brown|cyan|magenta|teal|navy|lime|maroon|olive|aqua|fuchsia';
const FACES = 'sans-serif|serif|monospace|system-ui|Arial|Helvetica|Georgia|Verdana|Tahoma|Segoe|Roboto|Inter|Archivo|Grenze';
const RULES: { re: RegExp; what: string; only?: RegExp }[] = [
  { re: /#[0-9a-fA-F]{3,8}\b/, what: 'hex colour literal' },
  { re: /\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(/, what: 'colour function literal' },
  { re: new RegExp(`(?:fillStyle|strokeStyle|shadowColor)\\s*=\\s*['"\`](?:${NAMED})['"\`]`), what: 'named colour on a canvas', only: /\.tsx?$/ },
  { re: new RegExp(`:\\s*(?:${NAMED})\\s*[;!]`), what: 'named colour', only: /\.css$/ },
  { re: new RegExp(`['"\`][^'"\`\\n]*\\b\\d+px\\s+(?:${FACES})`), what: 'font string literal (use canvasFont)', only: /\.tsx?$/ },
  { re: /font-family:(?!\s*(?:var\(--font-(?:display|ui)\)|inherit)\s*;)/, what: 'font-family not taken from a token', only: /\.css$/ },
  { re: /(?:^|\s)font:(?!\s*inherit\s*;)/, what: 'font shorthand (set the parts from tokens)', only: /\.css$/ },
  { re: /(?:font-size|font-weight|letter-spacing|line-height):(?!\s*(?:(?:calc|min|max|clamp)\()?(?:var\(|inherit))/, what: 'type value not taken from a token', only: /\.css$/ },
  { re: /\d+px/, what: 'pixel literal (use a spacing, size or stroke token)', only: /\.css$/ },
];

/* next/font has to be told the family names; that is the one sanctioned place besides the token file */
const allow = (file: string, line: string) =>
  (file.endsWith('app/layout.tsx') && /Archivo|Grenze/.test(line)) || /env\(safe-area-inset-[a-z]+, 0px\)/.test(line) || /^\s*@media/.test(line);

for (const file of sources) {
  const rel = relative(ROOT, file);
  let inComment = false;
  readFileSync(file, 'utf8')
    .split('\n')
    .forEach((raw, i) => {
      /* comments may talk about colours and typefaces; code may not use them */
      let line = raw;
      if (inComment) {
        const end = line.indexOf('*/');
        if (end < 0) return;
        line = line.slice(end + 2);
        inComment = false;
      }
      line = line.replace(/\/\*.*?\*\//g, '');
      const open = line.indexOf('/*');
      if (open >= 0) {
        line = line.slice(0, open);
        inComment = true;
      }
      if (/\.tsx?$/.test(file)) line = line.replace(/(^|[^:])\/\/.*$/, '$1');
      for (const rule of RULES) {
        if (rule.only && !rule.only.test(file)) continue;
        if (rule.re.test(line) && !allow(rel, raw)) failures.push(`${rel}:${i + 1}: ${rule.what}: ${raw.trim().slice(0, 90)}`);
      }
    });
}

/* Every custom property the stylesheet reads from the token namespaces must exist. */
const css = readFileSync(join(ROOT, 'src/client/style.css'), 'utf8');
const defined = new Set(cssVars().split(';').map((d) => d.slice(0, d.indexOf(':'))));
const tokenSpace = /^--(?:c|s|r|z|t|w|k|l)-|^--(?:stroke|font|wdth)/;
for (const name of new Set(css.match(/var\(\s*--[a-z0-9-]+/g)?.map((m) => m.replace(/var\(\s*/, '')) ?? [])) {
  if (!tokenSpace.test(name)) continue;
  check(defined.has(name), `src/client/style.css: var(${name}) is not generated by tokens.ts`);
}

/* Media queries can't read custom properties: their numbers must be the Breakpoint tokens. */
const allowedBreaks = new Set([Breakpoint.rail, Breakpoint.rail - 1, Breakpoint.short]);
for (const m of css.matchAll(/@media[^{]*/g)) {
  for (const px of m[0].matchAll(/(\d+)px/g)) check(allowedBreaks.has(Number(px[1])), `src/client/style.css: media query uses ${px[1]}px, which is not a Breakpoint token`);
}

if (failures.length) {
  console.error(`verify-style: ${failures.length} problem(s)`);
  for (const f of failures) console.error('  ✗ ' + f);
  process.exit(1);
}
console.log(`verify-style: ${checks} token assertions hold (value ladder, contrast pairs, custom properties, breakpoints); ${sources.length} source files carry no colour, font or pixel literals`);
