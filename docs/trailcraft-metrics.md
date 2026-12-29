# Trailcraft Metrics Baseline

Run anytime with `npm run balance:trail` (`scripts/trail-metrics.ts`, bundled via `scripts/trail-metrics.mjs`).

## Current Baseline (`240` runs: `12` seeds × `4` keepers × `5` policies)

Includes straight-creek / no-adjacent-bridge rules, `corner_refuge` straightened south creek, Badger `Iron Wick` snuff burst (`25` dmg / `1.2s` stun), Hare starter `Watchfire`, `Lookout Tower` volley tuning (`2 × 70%` dmg), `buyExtraCard()` dead-card guard, `Blackberry Bush` even-Dawn heal (`+1 Hearth HP` on Days 2, 4, 6, 8 while lit), and **built-in forecasted Night modifiers on Days 3, 6, 8** (`fog_bank`, `heavy_rain`, `murmuration`, `lantern_hunters`, `new_moon`).

### Win Rate by Policy

| Policy | Win Rate | Avg Day | Reach D4 | Clutch (`≤ 3 HP`) | Avg Trail | Avg Loops | Avg Landmarks |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `random` | 0.0% (`0/48`) | 3.85 | 47.9% | 0.0% | 8.88 | 1.10 | 0.46 |
| `turtle` | 6.3% (`3/48`) | 5.40 | 81.3% | 66.7% | 10.83 | 4.75 | 0.60 |
| `greedy_short` | 31.3% (`15/48`) | 6.35 | 87.5% | 20.0% | 12.04 | 4.08 | 1.52 |
| `synergy` | 58.3% (`28/48`) | 8.17 | 100.0% | 14.3% | 14.46 | 12.44 | 1.94 |
| `loop_snake` | 56.3% (`27/48`) | 8.17 | 100.0% | 18.5% | 14.69 | 17.54 | 1.73 |

- **Agency spread (`best − random`):** **`58.3pp`** (target `≥ 25pp`)
- **Keeper spread (`max − min`, excl. random):** **`4.2pp`** (`otter` 39.6%, `squirrel` 39.6%, `badger` 37.5%, `hare` 35.4%; target `≤ 12pp`)

### Core Health Indicators (`synergy + loop_snake`)

| Metric | Value | Target |
| --- | ---: | --- |
| Towers inside Hearth light | 34.8% | `≤ 60%` |
| Reach Day 4 | 100.0% | `≥ 85%` |
| Clutch wins (`≤ 3 HP`) | 16.4% | `≥ 15%` |
| Near-miss losses (`Day 7+`) | 51.2% | `≥ 35%` |
| Recovery rate (`hit D1–6 → D8+`) | 73.9% | `≥ 35%` |
| Avg wave duration | 11.77s (`1.8s–41.1s`) | Keep brisk |
| End berries (`p50` / `p90` / `max`) | `5 / 15 / 40` | Watch `p90` (needs late-game sink) |
| Zero-damage victories | `9/55` (16.4%) | Moderate |
| Zero-snuffed runs | 13.5% | Threat stays real |
| Loss days (all non-random) | `D3:15 · D4:9 · D5:37 · D6:24 · D7:11 · D8:3 · D9:20` | D3/D5/D6/D9 peaks |

## Watch List & Caveats

- These are headless bot results, not human playtest feel.
- Built-in Night modifiers sharpened the curve (`D3:15`, `D6:24`) and pulled Keeper spread down to **`4.2pp`**, while keeping `synergy` / `loop_snake` around `56%–58%`.
- `p90` end berries rose to **`15`** (`max 40`), driven partly by `New Moon` bonuses on already-full late boards—a direct Berry-upgrade click on placed lit tiles (kept *out* of the deck) is the cleanest sink to add next.
- Keep `scripts/trail-metrics.ts` as the single source of truth; future additions (boss arcs, direct tile upgrades, card sets) should keep these core bands intact.
