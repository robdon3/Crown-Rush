# Crown Rush

A mobile-first, real-time tower-battle card game in the spirit of Clash Royale. Single player vs an adaptive AI. TypeScript + canvas client on a Next.js host (API + optional Postgres for skill persistence).

```bash
npm install
npm run dev          # http://localhost:3000
npm run build        # next build + migrate
npm run typecheck
npm run verify       # sim regression checks + style-guide check
npm run sim -- --n=500 --mode=random   # headless AI-vs-AI balance run
npm run sim:dda -- --n=20              # DDA adaptation curves (strong/weak bots)
npm run verify:db                      # local PGlite write+read check
```

URL options for testing: `?autostart=1&speed=4&seed=123&strength=0.7`.

## How to play

Tap a card then tap the arena (or drag; keys 1–4 select). Cards cost elixir. Destroy towers — a king kill wins instantly. Difficulty is **dynamic**: your skill rating updates after each match and the foe adapts (max ±8% strength per match) to keep games close.

## Layout

| Path | What |
| --- | --- |
| `src/sim/balance.ts` | Arena, elixir, towers, cards. |
| `src/sim/game.ts` | Deterministic 30 Hz simulation. |
| `src/sim/ai.ts` | Continuous-strength opponent. |
| `src/sim/dda.ts` | Rating / strength update + persona mapping. |
| `src/client/tokens.ts` | The style guide: palette, stroke, spacing, type and scale tokens. The only file that names a colour or a typeface. |
| `src/client/art.ts` | Vector sprites for units, towers, crowns and card portraits. |
| `src/client/render.ts`, `fx.ts` | Arena, pieces, projectiles and effects on canvas. |
| `app/style/` | Living style guide at `/style`, drawn from the tokens by the game's own code. |
| `src/server/` | Postgres/PGlite helper + player skill store. |
| `app/api/player/` | GET/POST skill for signed-in viewer. |
| `scripts/sim-dda.ts` | Strong/weak adaptation harness. |
| `scripts/verify-style.ts` | Value-ladder and contrast assertions, plus a lint for colour, font and pixel literals outside the token file. |
| `scripts/capture-visual-proof.mjs` | Screenshots of a staged fight at phone and desktop sizes, a greyscale value check and a glyph-coverage check. |
| `docs/balance-report.md` | Balance methodology. |
| `docs/style-guide.md` | Visual direction and the rules behind the tokens. |

## Design notes

- **No Easy/Medium/Hard toggle.** Foe strength is derived from your rating.
- **Persistence.** Published app uses Postgres when declared; locally PGlite. Always mirrored to `localStorage` as fallback.
- **No cheating AI.** Same `play()` path, estimates your elixir from plays + regen, reacts with delay and placement error scaled by strength.
