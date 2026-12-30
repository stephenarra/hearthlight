# Metrics Baseline

Run anytime with `npm run balance` (`scripts/metrics.ts`, bundled via `scripts/metrics.mjs`).

> [!NOTE]
> Recorded prior to the roguelite redesign (`fc3d248`) and art refresh (`110789a`). Live rules and item counts live in [`src/game/rules.ts`](../src/game/rules.ts): Night modifiers now fall on **Days 2, 4, 6, 8**, the draft pool includes Specials, Tactics, Actions, and Relics, and all four rare specials now have dedicated art in [`public/art/tiles/rare_specials.jpg`](../public/art/tiles/rare_specials.jpg). Re-run `npm run balance` for current numbers.

## Historical Baseline (`240` runs: `12` seeds × `4` keepers × `5` policies)

Includes straight-creek / no-adjacent-bridge rules, `corner_refuge` straightened south creek, Badger `Iron Wick` put out burst (`25` dmg / `1.2s` stun), Hare starter `Watchfire`, `Lookout Tower` volley tuning (`2 × 70%` dmg), `buyExtraCard()` dead-card guard, `Blackberry Bush` even-Dawn heal (`+1 Fire HP` on Days 2, 4, 6, 8 while lit), **built-in forecasted Night modifiers on Days 3, 6, 8**, and **rarity-weighted Dawn drafts** across `24` items (`15` Common + **`9` Rare** build-arounds: `Flare Post`, `Spark Lantern`, `Thorn Orchard`, `Corner Trap`, `Royal Jelly`, `Bouncing Acorns`, `Ember Berries`, `Loop Power`, `Tidebreaker`).

### Win Rate by Policy

| Policy | Win Rate | Avg Day | Reach D4 | Clutch (`≤ 3 HP`) | Avg Path | Avg Loops | Avg Landmarks |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `random` | 0.0% (`0/48`) | 3.88 | 52.1% | 0.0% | 9.04 | 1.42 | 0.48 |
| `turtle` | 4.2% (`2/48`) | 5.25 | 79.2% | 50.0% | 10.98 | 5.06 | 0.73 |
| `greedy_short` | 25.0% (`12/48`) | 6.31 | 85.4% | 25.0% | 11.73 | 4.40 | 1.52 |
| `synergy` | 58.3% (`28/48`) | 8.19 | 100.0% | 14.3% | 13.58 | 12.21 | 2.13 |
| `loop_snake` | 50.0% (`24/48`) | 7.96 | 97.9% | 25.0% | 14.48 | 16.94 | 1.81 |

- **Agency spread (`best − random`):** **`58.3pp`** (target `≥ 25pp`)
- **Keeper spread (`max − min`, excl. random):** **`18.8pp`** (`otter` 45.8%, `badger` 33.3%, `hare` 31.3%, `squirrel` 27.1%; target `≤ 12pp` — watch item below)

### Core Health Indicators (`synergy + loop_snake`)

| Metric | Value | Target |
| --- | ---: | --- |
| Towers inside Fire light | 36.6% | `≤ 60%` |
| Reach Day 4 | 99.0% | `≥ 85%` |
| Clutch wins (`≤ 3 HP`) | 19.2% | `≥ 15%` |
| Near-miss losses (`Day 7+`) | 56.8% | `≥ 35%` |
| Recovery rate (`hit D1–6 → D8+`) | 71.3% | `≥ 35%` |
| Avg wave duration | 10.13s (`2.6s–29.7s`) | Keep brisk |
| End berries (`p50` / `p90` / `max`) | `6 / 12 / 24` | Healthy |
| Zero-damage victories | `12/52` (23.1%) | Moderate |
| Zero-putOut runs | 13.5% | Threat stays real |
| Loss days (all non-random) | `D3:18 · D4:13 · D5:29 · D6:26 · D7:11 · D8:9 · D9:20` | D3/D5/D6/D9 peaks |

### Rare Draft Telemetry (`synergy + loop_snake`)

| Rare Item | Offers | Picks | Win Rate | Delta vs. Baseline |
| --- | ---: | ---: | ---: | ---: |
| `corner_trap` | 19 | 16 (84.2%) | 93.8% | `+39.6pp` |
| `bouncing_acorns` | 18 | 18 (100.0%) | 77.8% | `+23.6pp` |
| `thorn_orchard` | 34 | 22 (64.7%) | 77.3% | `+23.1pp` |
| `spark_lantern` | 30 | 26 (86.7%) | 73.1% | `+18.9pp` |
| `ember_berries` | 20 | 19 (95.0%) | 68.4% | `+14.3pp` |
| `tidebreaker` | 40 | 39 (97.5%) | 61.5% | `+7.4pp` |
| `flare_post` | 18 | 18 (100.0%) | 44.4% | `-9.7pp` |
| `royal_jelly` | 30 | 25 (83.3%) | 36.0% | `-18.2pp` |
| `loop_power` | 9 | 9 (100.0%) | 22.2% | `-31.9pp` |

## Watch List & Caveats

- These are headless bot results on `12` seeds (`n = 9–40` per Rare item), not human playtest feel.
- **Keeper spread (`18.8pp`):** rose from `4.2pp` after adding `9` Rares (`otter` `45.8%`, `squirrel` `27.1%`). Lowering `Tidebreaker` (`14 → 10`) and `Corner Trap` (`14+6 → 10+4`) did not change the 12-seed win counts, pointing to variance + Otter's river kit / `river_song` pool exclusion rather than a single card. Re-check on a larger seed sweep before tuning Keepers.
- **Bot blind spot on `Royal Jelly` / `Loop Power`:** smart bots pick Rares unconditionally without drafting extra Beehives for `Royal Jelly` or accounting for `Corner Trap` sample bias (`n = 16`).
- **Art backlog (resolved):** `flare_post`, `spark_lantern`, `thorn_orchard`, and `corner_trap` now have dedicated painted art in `public/art/tiles/rare_specials.jpg`.
- Keep `scripts/metrics.ts` as the single source of truth for bot checks; keep future card/relic sets aligned with these core bands.
