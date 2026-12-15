# Crown Rush

A mobile-first, real-time tower-battle card game in the spirit of Clash Royale. Single player vs an AI, fully local in the browser (no backend, no accounts). Plain TypeScript + canvas, built with Vite. About 70 KB of JS (24 KB gzipped).

```bash
npm install
npm run dev          # http://localhost:5173
npm run build        # production build in dist/
npm run typecheck
npm run sim -- --n=500 --mode=random             # headless AI-vs-AI balance run
node scripts/e2e-play.mjs --speed=2 --diff=easy  # plays a full match in a phone-sized browser with real touch drags
```

URL options for testing: `?autostart=1&diff=hard&speed=4&seed=123`.

## How to play

Drag a card from your hand onto your half of the arena (or tap a card, then tap the arena; keys 1-4 also select). Cards cost elixir, which regenerates over time. Destroy towers: a princess tower is one crown, the king tower is three crowns and an instant win. 3:00 match, double elixir for the last minute, then 1:00 sudden-death overtime (first tower wins; if nothing falls the side with more total tower HP wins).

## Layout

| Path | What |
| --- | --- |
| `src/sim/balance.ts` | All numbers: arena, elixir, towers, the 10 cards. One place to tune. |
| `src/sim/game.ts` | Deterministic fixed-step (30 Hz) simulation, no DOM. Targeting, pathing, projectiles, spells, elixir, cycle, crowns, overtime. |
| `src/sim/ai.ts` | The opponent. Reads the game only through `game.view(side)` (own hand and elixir, public units/towers, cards the opponent has played). |
| `src/client/` | Canvas renderer, art (vector sprites drawn in code), UI/input, `sfx.ts` (WebAudio), `fx.ts` (particles, shake), `haptics.ts`. |
| `scripts/simulate.ts` | Headless balance harness. |
| `scripts/e2e-play.mjs` | Real-browser full-match test using CDP touch events. |
| `docs/balance-report.md` | Balance methodology and results. |

## Design notes

- **Simulation is separate from rendering.** The renderer interpolates between the last two sim ticks and consumes sim events (deploy, hit, death, tower fall, spell) for particles, shake and sound. The same `Game` runs headless at ~1000x.
- **No cheating AI.** It uses the same `play()` as the player, the same elixir bar and regen, can only play cards in its own hand, never sees the player's hand or elixir (it estimates player elixir from the cards it has watched being played and the regen rate), and reacts after a delay with placement error.
- **Elixir.** 5 start, 1 per 2.8 s, 2x for the final minute and overtime, cap 10. Costs run 1 to 5 so a cap of 10 is meaningful.
- **Cycle.** 8-card deck, 4-card hand plus a visible next card. Playing slot *s* moves the next card into *s* and the played card to the back of the queue.
- **Counters.** Colossus and Raider only attack buildings (towers and Cannons) so they ignore defenders; Cannon and Bone Horde answer them. Bone Horde shreds tanks but dies to Bomber and Fireball. Wyrmling flies, so only Bowmen, Wyrmling, towers and Fireball touch it. Knight is the cheap generalist, Rats the 1-elixir cycle/chip card.
