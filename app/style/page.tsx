'use client';

/**
 * Living style guide. Everything on this page is read from src/client/tokens.ts
 * and drawn by the same code the game uses (art.ts), so it cannot drift from
 * what ships: change a token and this page changes with the game.
 */
import { useEffect } from 'react';
import { cardIcon, drawSprite, drawTower, drawnRadius, unitClass } from '../../src/client/art';
import { CROWN } from '../../src/client/icons';
import { Palette, Scale, Size, Stroke, Type, contourFor, contrast, value, type PaletteKey } from '../../src/client/tokens';
import { ALL_CARDS, CARDS, KING, PRINCESS, type CardId } from '../../src/sim/balance';

const LADDER: { key: PaletteKey; role: string }[] = [
  { key: 'ink', role: 'Outlines and HUD chrome' },
  { key: 'teamPlayer', role: 'Player: dark field, light charge' },
  { key: 'teamEnemy', role: 'Enemy: mid field, dark charge' },
  { key: 'floor', role: 'Arena floor' },
  { key: 'paper', role: 'Highlights and text' },
];

const GROUPS: { title: string; note: string; keys: PaletteKey[] }[] = [
  {
    title: 'Ink and chrome',
    note: 'The HUD sits on ink so the board is the brightest thing on screen.',
    keys: ['ink', 'inkSoft', 'surface', 'surfaceRaised', 'surfaceCard', 'surfaceCardHi', 'paper', 'paperDim', 'mute', 'white'],
  },
  {
    title: 'Arena',
    note: 'Analogous, low-saturation greens through stone to river blue. Scenery never carries an ink outline.',
    keys: ['floor', 'floorSeam', 'floorSpeck', 'lane', 'laneSeam', 'bank', 'bankShade', 'riverTop', 'riverBot', 'riverLine', 'bridge', 'bridgeJoint', 'parapet', 'shrub', 'shrubLite', 'shrubShade'],
  },
  {
    title: 'Teams',
    note: 'Complementary hues, teal against coral, placed two steps apart on the value ladder.',
    keys: ['teamPlayer', 'teamPlayerDark', 'teamPlayerLite', 'teamPlayerUi', 'teamEnemy', 'teamEnemyDark', 'teamEnemyLite', 'teamEnemyUi'],
  },
  {
    title: 'Stone',
    note: 'Each side quarries its own: cool slate for the player, warm sandstone for the enemy.',
    keys: ['slate', 'slateLite', 'slateShade', 'sand', 'sandLite', 'sandShade'],
  },
  {
    title: 'Accents',
    note: 'A triad of elixir violet, spell amber and jade, plus crown gold, the one metal.',
    keys: ['crown', 'crownDeep', 'crownLite', 'elixir', 'elixirDeep', 'elixirLite', 'spell', 'spellHot', 'spellDeep', 'spellCore', 'jade', 'jadeDeep', 'jadeLite'],
  },
  {
    title: 'Materials',
    note: 'Shared by both teams, so only livery tells them apart.',
    keys: ['steel', 'steelShade', 'steelDark', 'iron', 'ironLite', 'skin', 'skinShade', 'bone', 'boneShade', 'wood', 'woodDark', 'leather', 'fur', 'furLite', 'pink', 'golem', 'golemShade', 'smoke', 'dust'],
  },
];

/* Any token not filed above still shows up, so a new colour can't hide from the guide. */
const filed = new Set(GROUPS.flatMap((g) => g.keys));
const unfiled = (Object.keys(Palette) as PaletteKey[]).filter((k) => !filed.has(k));
if (unfiled.length) GROUPS.push({ title: 'Unfiled', note: 'Tokens that still need a home in this guide.', keys: unfiled });

const TYPE_ROLE: Record<keyof typeof Type.size, { face: 'display' | 'ui'; use: string; sample: string }> = {
  victory: { face: 'display', use: 'Result title', sample: 'Victory' },
  title: { face: 'display', use: 'Game title', sample: 'Crown Rush' },
  clock: { face: 'ui', use: 'Match clock', sample: '2:59' },
  banner: { face: 'display', use: 'Match banners', sample: 'Tower destroyed!' },
  h2: { face: 'display', use: 'Screen headings, Play', sample: 'Your deck' },
  numeral: { face: 'ui', use: 'Crown count', sample: '0 1 2 3' },
  h3: { face: 'display', use: 'Card name in the Dex', sample: 'Bone Horde' },
  lead: { face: 'ui', use: 'Critical damage, lead copy', sample: '320' },
  body: { face: 'ui', use: 'Body copy, elixir cost', sample: CARDS.knight.blurb },
  small: { face: 'ui', use: 'Secondary copy', sample: 'Enemy strength follows your skill rating.' },
  label: { face: 'ui', use: 'Labels, damage numbers', sample: 'Skill rating' },
  micro: { face: 'ui', use: 'Card names in hand', sample: 'Wyrmling' },
};

const STROKES: { name: string; tiles: number; use: string }[] = [
  { name: 'contour', tiles: Stroke.contour, use: 'Silhouette of towers and large units' },
  { name: 'contourFine', tiles: Stroke.contourFine, use: 'Silhouette of swarm units (optical floor)' },
  { name: 'detail', tiles: Stroke.detail, use: 'Interior line work' },
  { name: 'hair', tiles: Stroke.hair, use: 'Seams, joints and ripples' },
];

const UNITS = ALL_CARDS.filter((c) => CARDS[c].unit) as Exclude<CardId, 'fireball'>[];
const TILE = 30;

/** Size a canvas to its figure's width (so the floor fills the frame) and return a context in CSS pixels. */
function hidpi(c: HTMLCanvasElement, h: number) {
  const w = c.parentElement!.clientWidth;
  const dpr = Math.min(3, Math.max(2, window.devicePixelRatio || 1));
  c.width = Math.round(w * dpr);
  c.height = Math.round(h * dpr);
  c.style.width = w + 'px';
  c.style.height = h + 'px';
  const ctx = c.getContext('2d')!;
  ctx.scale(dpr, dpr);
  return { ctx, w };
}

export default function StyleGuide() {
  useEffect(() => {
    const paint = () => {
      for (const c of document.querySelectorAll<HTMLCanvasElement>('canvas[data-unit]')) {
        const card = c.dataset.unit as Exclude<CardId, 'fireball'>;
        const h = 4.4 * TILE;
        const { ctx, w } = hidpi(c, h);
        const rad = drawnRadius(card, CARDS[card].unit!.radius) * TILE;
        for (const team of [0, 1] as const)
          drawSprite(ctx, card, w * (team ? 0.75 : 0.25), h * 0.66, rad, { team, t: 0.4, face: team ? -1 : 1, tile: TILE, moving: false });
      }
      for (const c of document.querySelectorAll<HTMLCanvasElement>('canvas[data-towers]')) {
        const side = Number(c.dataset.towers) as 0 | 1;
        const h = 6.4 * TILE;
        const { ctx, w } = hidpi(c, h);
        const aim = side === 0 ? -Math.PI / 2 : Math.PI / 2;
        drawTower(ctx, w / 2 - 2.2 * TILE, h * 0.68, PRINCESS.radius * TILE, { side, king: false, tile: TILE, t: 0, aim });
        drawTower(ctx, w / 2 + 1.8 * TILE, h * 0.7, KING.radius * TILE, { side, king: true, tile: TILE, t: 0, aim, active: true });
      }
    };
    paint();
    for (const el of document.querySelectorAll<HTMLElement>('.guide .art[data-card]')) {
      el.replaceChildren(cardIcon(el.dataset.card as CardId, Size.artHand));
    }
    addEventListener('resize', paint);
    return () => removeEventListener('resize', paint);
  }, []);

  return (
    <main className="guide">
      <header className="guideHead">
        <svg viewBox={CROWN.viewBox} aria-hidden="true">
          <path d={CROWN.body + CROWN.balls} />
        </svg>
        <div>
          <h1>Crown Rush style guide</h1>
          <p>
            A heraldic game board. Heraldry never puts colour on colour, which is a rule about value, so the palette is
            built as a greyscale ladder first and coloured second. Every swatch, weight and size below is read from
            the token file the game runs on.
          </p>
        </div>
      </header>

      <section>
        <h2>Value ladder</h2>
        <p className="guideNote">Greyscale value, 0 to 100. The teams sit two steps apart, both well below the floor.</p>
        <div className="ladder">
          {LADDER.map(({ key, role }) => (
            <div key={key} style={{ background: Palette[key], color: value(Palette[key]) > 50 ? Palette.ink : Palette.paper }}>
              <b>{Math.round(value(Palette[key]))}</b>
              <span>{role}</span>
              <code>{Palette[key]}</code>
            </div>
          ))}
        </div>
      </section>

      <section>
        <h2>Palette</h2>
        {GROUPS.map((g) => (
          <div className="swatchGroup" key={g.title}>
            <h3>{g.title}</h3>
            <p className="guideNote">{g.note}</p>
            <div className="swatches">
              {g.keys.map((k) => (
                <div className="swatch" key={k}>
                  <i style={{ background: Palette[k] }} />
                  <b>{k}</b>
                  <code>{Palette[k]}</code>
                  <span>value {Math.round(value(Palette[k]))}</span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </section>

      <section>
        <h2>Type</h2>
        <p className="guideNote">
          Grenze, weights 800 and 900, for titles, banners and the primary action. Archivo for everything you read at a
          glance: a high x-height grotesque with fixed-width numerals, set slightly condensed ({Type.width.label}%
          width) for card names.
        </p>
        <div className="typeScale">
          {(Object.keys(TYPE_ROLE) as (keyof typeof Type.size)[]).map((k) => {
            const r = TYPE_ROLE[k];
            const display = r.face === 'display';
            return (
              <div className="typeRow" key={k}>
                <span>
                  <b>{k}</b> {Type.size[k]}px, {display ? 'Grenze' : 'Archivo'}
                  <br />
                  {r.use}
                </span>
                <p
                  style={{
                    fontFamily: display ? Type.display : Type.ui,
                    fontSize: Type.size[k],
                    fontWeight: display ? Type.weight.displayHeavy : Type.size[k] >= Type.size.lead ? Type.weight.numeral : Type.weight.body,
                    lineHeight: Type.size[k] >= Type.size.h3 ? Type.leading.banner : Type.leading.body,
                    letterSpacing: display ? Type.tracking.display : Type.tracking.body,
                  }}
                >
                  {r.sample}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      <section>
        <h2>Stroke</h2>
        <p className="guideNote">
          Weights are in tiles, so line work scales with the board. Anything you fight with or against carries an ink
          contour of {Stroke.contourRatio} of its radius, held between the fine and full weights. Shown here at {TILE}px
          per tile.
        </p>
        <div className="strokes">
          {STROKES.map((s) => (
            <div key={s.name}>
              <i style={{ height: Math.max(1, s.tiles * TILE), background: Palette.paper }} />
              <b>{s.name}</b>
              <span>
                {s.tiles} tile, {s.use.charAt(0).toLowerCase() + s.use.slice(1)}
              </span>
            </div>
          ))}
        </div>
      </section>

      <section>
        <h2>Scale</h2>
        <p className="guideNote">
          Every figure at the same {TILE}px tile, player left and enemy right. Collision radius comes from the rules;
          the class multiplier only decides how large the figure is drawn over it.
        </p>
        <div className="roster">
          {UNITS.map((c) => {
            const cls = unitClass(c);
            const r = CARDS[c].unit!.radius;
            return (
              <figure key={c}>
                <canvas data-unit={c} />
                <figcaption>
                  <b>{CARDS[c].name}</b>
                  <span>
                    {cls}, radius {r} × {Scale[cls]}, contour {(contourFor(drawnRadius(c, r)) * TILE).toFixed(1)}px
                  </span>
                </figcaption>
              </figure>
            );
          })}
        </div>
        <div className="roster towers">
          {([0, 1] as const).map((side) => (
            <figure key={side}>
              <canvas data-towers={side} />
              <figcaption>
                <b>{side ? 'Enemy towers' : 'Player towers'}</b>
                <span>
                  {side ? 'Sandstone, coral roofs' : 'Slate, teal roofs'}. Radius {PRINCESS.radius} and {KING.radius} ×{' '}
                  {Scale.tower}
                </span>
              </figcaption>
            </figure>
          ))}
        </div>
      </section>

      <section>
        <h2>Cards</h2>
        <p className="guideNote">
          Ink frame, foil hairline, portrait window tinted by kind: floor for troops, jade for buildings, amber for
          spells. Cost sits in an elixir gem (paper on violet, {contrast(Palette.paper, Palette.elixir).toFixed(1)}:1).
        </p>
        <div className="guideCards">
          {ALL_CARDS.map((c) => (
            <div className="card" data-kind={CARDS[c].kind} key={c}>
              <div className="art" data-card={c} />
              <div className="cost">{CARDS[c].cost}</div>
              <div className="nm">{CARDS[c].name}</div>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
