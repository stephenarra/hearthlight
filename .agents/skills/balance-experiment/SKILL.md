---
name: balance-experiment
description: >-
  Run and interpret paired Hearthlight balance comparisons, factorial matrices,
  and rule or map-tuning experiments. Use when changing game rules, costs, card
  weights, squad upgrades, wave pacing, win conditions, or map layouts, or when
  evaluating headless bot reports in balance-reports/.
---

# Hearthlight Balance Experiment Workflow

Follow this workflow when testing rule, economy, wave, or map changes so
conclusions hold up from a fresh Day-1 run in the real UI—not just in a single
metric or script.

## 1. Design an isolated experiment

- Put the plan under `balance/*.json` (do not overwrite existing plans unless updating them in place).
- Change **one factor per comparison**. Do not bundle multiple rule tweaks before knowing each factor's effect.
- For discrete switches or interacting options, use the built-in matrices instead of ad-hoc sweeps:
  - Paired campaign comparison: `npm run balance:compare -- balance/<plan>.json`
  - Upgrade factor matrix: `npm run balance:compare -- --upgrade-matrix [plan.json]`
  - Scaling & policy matrix: `npm run balance:compare -- --scaling-matrix [plan.json]`
  - Fixed Practice scenarios: `npm run balance:compare -- --scenarios`
- Read rule names, defaults, and costs from `src/game/berryCardRules.ts` and `src/game/constants.ts`.

## 2. Audit bot blind spots before blaming a mechanic

Inspect the generated `report.md` and `report.json` under `balance-reports/` for artifacts before concluding a mechanic is weak or dominant:

- **Per-strategy & per-charter splits:** check whether a win-path looks dead only because bots are scored below threshold to trigger it.
- **Filler dumping:** high play counts on cheap cards can mean bots dump leftover berries at the end of a day, not that the card is genuinely desirable.
- **Compounding math:** check whether an option dominates late-game simply from multiplicative scaling or uncapped stacking.
- **Unintended dead-draw tax:** when a card is weak or niche, check how much of the hand it consumes.

## 3. Judge by spread and feel, not raw win rate

Compare baseline vs. candidate across the full health profile (see [holistic-metrics.md](../../../docs/holistic-metrics.md) for metric definitions):

- Multi-opening maps (distinct viable Day-1 openings)
- Win-path mix (Illumination / Harvest / Hearthkeeper)
- Charter spread and strategy spread
- Early/midgame spending conflicts and dusk surplus berries (p90)
- Late-game crowding (Day-7 tiles) and near-defeat rate
- Unintended early wins (e.g., trivial Day-3 victories from stacked hands)

## 4. Sanity-check Day-1 human experience

- Ask what a player looking at a fresh Day-1 board with starting berries would naturally do—not just whether a headless run finds a narrow optimal edge.
- Watch for hidden symmetry or range biases toward the center `(5, 5)` on map and defense changes.
- Avoid one-off scenario crutches (special pre-placed pieces or forced setup rules that do not exist in normal campaign play). If an idea requires artificial setup to feel good, rethink the core rule or map instead.

## 5. Validate before finishing

After promoting any winning change to live defaults:

1. Run `npm test` (checks determinism, rules, and default inheritance in `comparisonPlan.ts`).
2. Run `npm run build` (TypeScript check and production bundle).
3. Summarize both the matched report delta and what changed for a player from Day 1, linking the report directory under `balance-reports/`.
