# Balance report

Method: `npm run sim` runs the real `Game` plus the real `AI` for both sides at a fixed 30 Hz with no rendering (about 25 matches/s per core). Random 8-card decks from the 10-card roster, side-swapped by RNG, 3 seeds x 700 matches (2100 matches, 4200 deck-slots) for the card table. Targets come from the design spec (`royale-design-spec.md`): card win rate 46-54%, median match 2:50-3:30, comeback 15-25%.

Reproduce: `npx tsx scripts/simulate.ts --mode=random --n=700 --seed=1` (also `--mode=ladder --a=hard --b=normal`, `--mode=novice --b=easy`, and `--set=PRINCESS.hp=1300` / `--persona=hard.reserve=2` to try overrides without editing code).

## Card table (hard vs hard, random decks)

| card | cost | win rate of decks containing it | plays/match | tower dmg per elixir | enemy value killed per elixir |
| --- | --- | --- | --- | --- | --- |
| wyrm | 4 | 52.9% | 3.5 | 22 | 0.90 |
| bomber | 2 | 52.5% | 5.9 | 28 | 1.11 |
| fireball | 4 | 51.6% | 3.2 | 0 | 1.06 |
| bowmen | 3 | 51.5% | 5.4 | 29 | 0.98 |
| knight | 3 | 50.1% | 4.8 | 13 | 0.46 |
| colossus | 5 | 49.6% | 2.2 | 33 | 0.26 |
| cannon | 3 | 49.0% | 2.9 | 0 | 0.49 |
| rats | 1 | 48.9% | 6.2 | 13 | 0.50 |
| raider | 4 | 47.8% | 2.1 | 39 | 0.10 |
| bones | 3 | 46.2% | 5.1 | 12 | 0.43 |

All ten cards sit inside the 46-54% band; the spread is 6.7 points. Weakest is Bone Horde (it is also the card the AI uses least cleverly), strongest is Wyrmling.

## Match shape

| metric | hard vs hard | normal vs normal | target |
| --- | --- | --- | --- |
| median length | 3:00 | 3:00 | 2:50-3:30 |
| reached overtime | 43% | 34% | 20-35% (hard is a little high) |
| king kills (3 crowns) | 19% | 31% | 5-10% (above target, see below) |
| first tower falls (median) | 1:54 | 1:29 | within ~60-90 s typical |
| comeback after being behind at 2:00 | 17% | 18% | 15-25% |
| seat bias (side 0 win rate) | 48.7% | 51.3% | 50 +/- 3 |
| time at 10 elixir | 0.0% | 0.2% | hard < 1% |

## AI ladder

| matchup (side 0 listed first) | side 0 win rate |
| --- | --- |
| normal vs easy | 87% |
| hard vs easy | 88% |
| hard vs normal | 54% |
| easy bot-novice test: AI easy beats a random-card bot | ~75% |
| AI normal beats a random-card bot | ~97% |

Easy is clearly weaker (late reactions, 40% wrong-card rate, skips decisions, loose placement). Hard vs normal is only a mild gap in AI-vs-AI because both spend nearly all their elixir efficiently; for a human the difference is reaction time (0.3-0.5 s vs 1.1-1.8 s), counter accuracy (3% vs 25% mistakes), placement precision and keeping a defensive elixir reserve.

## What the tuning changed (from first playable to now)

1. Tower king HP 2600 to 3200 (fewer instant king kills).
2. AIs keep a defensive elixir reserve (hard 2, normal 1, easy 0) instead of spending to 0 on every push. This was the biggest lever: with no reserve nearly every match ended in a king kill by 1:30.
3. First version of the AI punished low enemy elixir by pushing at 5 elixir. Sims showed that lost ~6 points of win rate against the same AI without it, so the threshold was raised (push at 6 when the enemy is estimated below 3 elixir).
4. Bone Horde 9 to 10 skeletons with more damage and HP, Bomber HP 330 to 310, Wyrmling HP 1050 to 1000.

## Known gaps

- King kills are still above target. The cheapest next levers are king HP or the AI defending the king more actively after a princess falls.
- Hard vs normal separation could be larger with smarter AI behavior (baiting, lane splits) rather than just speed and accuracy.
