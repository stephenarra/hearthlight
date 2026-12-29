# Trailcraft Metrics Baseline

Run anytime with `npm run balance:trail` (`scripts/trail-metrics.ts`, bundled via `scripts/trail-metrics.mjs`).

## Current Baseline (`240` runs: `12` seeds × `4` keepers × `5` policies)

Includes straight-creek / no-adjacent-bridge rules, `corner_refuge` straightened south creek, Badger `Iron Wick` snuff burst (`25` dmg / `1.2s` stun), Hare starter `Watchfire`, `Lookout Tower` volley tuning (`2 × 70%` dmg), `buyExtraCard()` dead-card guard, and `Blackberry Bush` even-Dawn heal (`+1 Hearth HP` on Days 2, 4, 6, 8 while lit).

### Win Rate by Policy

| Policy | Win Rate | Avg Day | Reach D4 | Clutch (`≤ 3 HP`) | Avg Trail | Avg Loops | Avg Landmarks |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `random` | 0.0% (`0/48`) | 3.94 | 50.0% | 0.0% | 8.98 | 1.15 | 0.50 |
| `turtle` | 8.3% (`4/48`) | 5.65 | 85.4% | 50.0% | 11.10 | 5.48 | 0.73 |
| `greedy_short` | 29.2% (`14/48`) | 6.60 | 87.5% | 28.6% | 12.58 | 4.31 | 1.48 |
| `synergy` | 70.8% (`34/48`) | 8.19 | 100.0% | 20.6% | 14.40 | 12.58 | 2.02 |
| `loop_snake` | 68.8% (`33/48`) | 8.46 | 100.0% | 27.3% | 15.69 | 19.23 | 1.79 |

- **Agency spread (`best − random`):** **`70.8pp`** (target `≥ 25pp`)
- **Keeper spread (`max − min`, excl. random):** **`8.3pp`** (`otter` 47.9%, `squirrel` 45.8%, `badger` 43.8%, `hare` 39.6%; target `≤ 12pp`)

### Core Health Indicators (`synergy + loop_snake`)

| Metric | Value | Target |
| --- | ---: | --- |
| Towers inside Hearth light | 34.9% | `≤ 60%` |
| Reach Day 4 | 100.0% | `≥ 85%` |
| Clutch wins (`≤ 3 HP`) | 23.9% | `≥ 15%` |
| Near-miss losses (`Day 7+`) | 51.7% | `≥ 35%` |
| Recovery rate (`hit D1–6 → D8+`) | 79.8% | `≥ 35%` |
| Avg wave duration | 11.71s (`1.8s–56.0s`) | Keep brisk |
| End berries (`p50` / `p90` / `max`) | `6 / 10 / 32` | Watch `p90` (`≤ 8–10`) |
| Zero-damage victories | `10/67` (14.9%) | Moderate |
| Zero-snuffed runs | 14.6% | Threat stays real |
| Loss days (all non-random) | `D3:13 · D4:13 · D5:28 · D6:20 · D7:11 · D8:4 · D9:18` | D5 boss peak |

## Watch List & Caveats

- These are headless bot results, not human playtest feel.
- `Blackberry Bush` originally healed every Dawn, which spiked zero-damage wins to `25.0%` (`17/68`). Restricting it to even Dawns (Days 2, 4, 6, 8) brought zero-damage wins back to `14.9%` (`10/67`) while lifting recovery rate to `79.8%`.
- `buyExtraCard()` now draws the first placeable deck/discard card and disables `+1 Tile` when none exists—eliminating dead purchases on filled pockets like `corner_refuge`.
- Note on draft win-rate stats: raw draft-pick win rates still have survivorship bias because later D6/D8 drafts only occur in surviving runs.
- `forked_delta` remains bimodal (`seed 12`: `7/8` vs `seed 9007`: `1/8`) — opening-shuffle / landmark-distance sensitivity rather than broken geometry.
- Keep `scripts/trail-metrics.ts` as the single source of truth; future additions (built-in night modifiers, boss arcs, card sets) should keep these core bands intact.
