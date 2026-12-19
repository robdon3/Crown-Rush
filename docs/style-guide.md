# Crown Rush style guide

The tokens live in `src/client/tokens.ts`. That file is the only place a colour or a typeface is named: the canvas art imports it, the stylesheet runs on custom properties generated from it, and `/style` renders it as a reference sheet using the game's own drawing code. `npm run verify:style` fails the build if a literal appears anywhere else, or if a token edit breaks the value ladder.

## Idea: a heraldic game board

Heraldry's rule of tincture (never colour on colour) is a rule about value, so the palette is built as a greyscale ladder first and coloured second.

| Value (0–100) | Token | Hex | Role |
| --- | --- | --- | --- |
| 8 | `ink` | `#12151F` | Outlines, HUD chrome |
| 25 | `teamPlayer` | `#0F4C62` | Player: dark field, light charge |
| 52 | `teamEnemy` | `#F26B4A` | Enemy: mid field, dark charge |
| 80 | `floor` | `#C8D1B9` | Arena floor |
| 94 | `paper` | `#F5F1E6` | Highlights, text on chrome |

- **Teams** are complementary hues, teal against coral, two steps apart on the ladder, so they still separate with colour removed. The same split carries to the HUD: the player's score chip is paper on teal, the enemy's is ink on coral.
- **Arena** is one analogous, low-saturation family: sage floor, pale paved lanes, pale bridges. The river is the single dark band across it.
- **Stone** follows the team: slate for the player (`#5E7184`), sandstone for the enemy (`#CDAE80`).
- **Accents** form a triad: elixir violet `#7A4BDF`, spell amber `#F59A2E`, jade `#2FA37A`. Crown gold `#E2B13C` is the one metal, used as a foil gradient on crowns, card hairlines, Play and Victory.

## Line

Anything you fight with or against carries an ink contour; scenery never does. Stroke weights are in tiles so they scale with the board: the contour is 0.13 of a figure's radius, held between 0.065 tile (so swarm units don't drown in outline) and 0.14 tile. Interior line work is 0.43 of the contour.

## Scale

Collision radii come from the rules and are not touched. Each class has a draw multiplier over its radius: swarm 1.5, light 1.18, bruiser 1.15, tank 1.12, building 1.08, flyer 1.15, tower 0.88. Every unit stands on a team plinth: a dark teal disc for the player, a bone disc with a coral rim for the enemy.

## Type

- **Grenze** (800, 900): titles, banners, primary actions.
- **Archivo** (variable weight and width): everything read at a glance. Fixed-width numerals for the clock, costs and health; names set at 88% width so they fit a card without shrinking.

Sizes, weights, tracking and leading are tokens (`Type` in the token file). Canvas text goes through `canvasFont()` so it uses the same faces.

## Layout

- **Stack** (phones, narrow windows): scoreboard, arena, card tray in one column, 480px at most. Phones under 700px tall get a compact scoreboard and hand so the whole arena stays in view.
- **Rail** (900px and wider, landscape): scoreboard left with the clock on the river line, arena centred at full height, hand and elixir right.

Spacing is a 4px grid (`Space`), and the arena keeps its 18 × 32 tile aspect at every size.

## Checking a change

```bash
npm run verify:style                       # token assertions + literal lint
node scripts/capture-visual-proof.mjs after   # needs the app running on :3000
```

The capture script stages the same fight at 390 × 844, 360 × 640 and 1280 × 800, writes screenshots to `.shots/visual-proof`, measures the greyscale value of each piece on the rendered board, checks that every visible character is covered by a loaded webfont, and exits non-zero on any console error. Set `CHROME` to a Chromium binary if Playwright's own browser isn't installed.
