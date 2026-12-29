# Trailcraft Metrics Baseline

Run anytime with `npm run balance:trail` (`scripts/trail-metrics.ts`, bundled via `scripts/trail-metrics.mjs`).

## Archived Baseline (`240` runs: `12` seeds × `4` keepers × `5` policies)

Promoted after archiving legacy Hearthlight (`GameSim`), `Expedition`, and `Short Campaign` to git tag `archive/legacy-and-prototypes`.

### Win Rate by Policy

| Policy | Win Rate | Avg Day | Reach D4 | Clutch (`≤ 3 HP`) | Avg Trail | Avg Loops | Avg Landmarks |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `random` | 2.1% (`1/48`) | 4.00 | 54.2% | 100.0% | 9.13 | 1.46 | 0.63 |
| `turtle` | 16.7% (`8/48`) | 6.19 | 93.8% | 25.0% | 11.44 | 9.69 | 0.90 |
| `greedy_short` | 41.7% (`20/48`) | 6.65 | 79.2% | 35.0% | 12.00 | 4.38 | 1.81 |
| `synergy` | 64.6% (`31/48`) | 8.00 | 97.9% | 22.6% | 15.10 | 14.40 | 2.27 |
| `loop_snake` | 68.8% (`33/48`) | 8.10 | 97.9% | 36.4% | 14.63 | 18.56 | 2.04 |

- **Agency spread (`best − random`):** `66.7pp` (target `≥ 25pp`)
- **Keeper spread (`max − min`, excl. random):** `22.9pp` (`otter` 56.3%, `squirrel` 56.3%, `badger` 45.8%, `hare` 33.3%)

### Core Health Indicators (`synergy + loop_snake`)

| Metric | Value | Target |
| --- | ---: | --- |
| Towers inside Hearth light | 36.4% | `≤ 60%` |
| Reach Day 4 | 97.9% | `≥ 85%` |
| Clutch wins (`≤ 3 HP`) | 29.7% | `≥ 15%` |
| Near-miss losses (`Day 7+`) | 34.4% | `≥ 35%` |
| Recovery rate (`hit D1–6 → D8+`) | 76.1% | `≥ 35%` |
| Avg wave duration | 11.97s (`1.6s–36.0s`) | Keep brisk |
| End berries (`p50` / `p90` / `max`) | `5 / 8 / 41` | `p90 ≤ 8` |
| Zero-damage victories | `4/64` (6.3%) | Low |
| Zero-snuffed runs | 16.7% | Threat stays real |
| Loss days (all non-random) | `D3:15 · D4:12 · D5:36 · D6:7 · D7:10 · D8:4 · D9:16` | D5 boss peak |

## Watch List & Caveats

- These are headless bot results, not human playtest feel.
- `hare` trails `otter`/`squirrel` partly because the bot pushes Hare's free Lantern move into Stoat range (`5.71` snuffs vs. `4.35`).
- `seed 9001` (`twin_bridges`, `0/8`) shares the same layout as `9021`/`9034` (`4/8` each) — likely opening-shuffle sensitivity across correlated runs.
- Keep `scripts/trail-metrics.ts` as the single source of truth; future additions (draft entropy, keeper unlocks, difficulty tiers) should keep these core bands intact.
