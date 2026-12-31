# Balance metrics

`npm run balance` (`scripts/metrics.ts`, bundled by `scripts/metrics.mjs`). Output is identical for identical game code.

## The headline: adapted bot − strongest plan that never adapts

Every report starts with this. "Strongest" is the best of the fixed plans **on the report maps themselves**, which is a conservative baseline that works against the adapted bot. Runs are paired and given as win rate and score (nights survived plus share of Fire left). The 95% interval is a bootstrap over maps that picks the strongest plan again in every resample.

| Command | Use | Time, 10-core Mac |
| --- | --- | --- |
| `npm run balance -- --check --offset N --maps M` | Tuning: headline, plan table and guardrails on one configuration | 48 maps: about 3.5 min; 192 maps: 13–16 min (6 processes) |
| `npm run balance -- --quick` | Headline and plan choice | 70–105s |
| `npm run balance` | All sections | about 5 minutes |
| `npm run balance -- --full` | All sections, large | about 20 minutes |
| `npm run balance -- --without --maps N` | What each system adds: switch one off at a time | 60 maps: about 5 min (5 processes) |
| `npm run balance -- --early --maps N` | Runs lost by Night 3, per rule: as is, without the rule's damage cut, without the rule | 48 maps: a few minutes |
| `npm run balance -- --derive-draft` | Re-measure draft values | about 4 minutes on 4–6 processes |

`--offset N` moves to different maps. `--jobs N` sets the process count (default 4, maximum 6). `--check` guardrails: adapted win rate by rule and raider, losses by night, and the random policy.

When tuning, use one `--offset` for every configuration, then confirm the chosen one once, on maps never used, next to the old constants.

## Last tuning round (2026-12-30, one shared deck, plans frozen)

The first round after Keepers were removed. It also removed the cottage from the map and one Weasel from Night 3. 96 unseen maps (offset 1100), 1152 paired runs per configuration, same bot and draft table on both sides.

| Headline | Before (`1afdbf00ea`) | After (`0705b50ab6`) |
| --- | --- | --- |
| Win rate | +17.4pp (13.5 to 19.5), adapted 42.9% | **+18.4pp** (14.8 to 21.8), adapted 64.6% |
| Score | +0.81 (0.63 to 0.94) | **+0.74** (0.59 to 0.87) |

| Guardrail | Before | After |
| --- | --- | --- |
| Adapted win rate by rule | 30–55% | 56–68% |
| Boar / mole | 46% / 39% | 67% / 62% |
| Lost by Night 3: Crossfire / Great Swarm / Last Light / others | 7.3 / 6.9 / 5.5 / 0% | **6.0** / 3.5 / 1.3 / 0% |
| Random play | 3.7% | 9.1% |

**Missed:** the goal was under 4% lost by Night 3 for every rule, and Crossfire is at 6.0% (3.9% on the tuning maps). The untried next step is to let Crossfire towers shoot normally when nothing is in line.

The starting deck stayed as it was (2 Lanterns, 3 Acorn Towers, 1 Beehive, 2 Patches): a third Lantern lost more runs by Night 3, and swapping in a Watchfire narrowed the headline to +12pp.

"Differences" (adapted bot, 16 maps): between rules, cards played 13.5% and final buildings 16.2% (chance 5.4% and 6.1%); between raiders, 16.3% and 15.2% (chance 3.0% and 3.7%). Much the same as before the round (13.4 / 16.6 and 17.9 / 16.4).

## (a) Does the best plan depend on the situation?

- **Plans:** balanced, winding path, straight lanes, close to Fire, long path, bridges, one "always play for rule X" per rule, and the adapted bot.
- **Situations:** run rule × run raider. Each map plays all of them.
- **Test:** pick the best plan for each situation on the selection maps, then compare that set of picks with the single best plan, on other maps, paired and clustered by map. Picks and the single plan are chosen by score (nights survived plus share of Fire left).
- **Fixed plans only:** the same test without the adapted bot. Read both. When the adapted bot is the single best plan, the first test only asks whether swapping plans adds anything *on top of* a bot that already adapts.
- **Adapted bot − best fixed** is the second line: does this particular hand-written adapting bot beat never adapting?
- **The table** shows win rate for every plan in every situation, with the picks marked. Single cells are noisy.
- **Baseline warning:** printed when another plan beat the chosen baseline on the report maps. Gaps against that baseline are too large by up to the stated amount.
- **Ceiling warning:** printed when the single best plan wins over 75% or under 25%. Gaps are squeezed there.

The adapted bot and the "always rule X" plans start from the winding plan and add only what the rule or raider asks for. **The plans were frozen on 2026-12-30, before the rules and raiders were retuned. Do not edit them to move a gap.** If a new rule asks for something no plan does, add it as a new plan and say so.

## Plan choice: how far to trust `--quick`

Measured on game code `1e33e7d8eb`, five different map sets against one `--full` run:

| Headline (per-situation picks − one plan) | Result |
| --- | --- |
| Five `--quick` runs | −1.9, −0.9, −4.2, −0.5, −1.4pp (half-widths 3–6pp) |
| `--full` | −0.4pp (95% −2.3 to 1.5) |

- Treat a quick gap under about 8pp as no answer. Confirm anything you want to act on with `--full`.
- One quick run in five called a −4.2pp loss "significant" that the full run does not support. The interval covers which maps were drawn, **not** the luck of which plans got picked.
- A negative headline usually means the picks were noise, not that adapting hurts.
- Which fixed plan counts as "best" changes between quick runs (winding, always crossfire, long path), and the "adapted − best fixed" line moves with it (−1.4 to +9.3pp; full: +3.1pp).
- Quick runs take longer when many plans are close, because fewer get dropped.
- `--quick` drops plans that are clearly behind after 3 selection maps (it keeps the top 4 overall and top 2 per rule). A plan that is only good in one raider's situations could be dropped.

## Other sections (default and `--full`)

| Section | Question |
| --- | --- |
| Parts of the adapted bot | What rule and raider awareness are each worth (`--full` adds wrong ones) |
| (b) Draft gap | Value-table drafting vs random vs always skipping |
| (c) Map fairness | Win rate per map, beside the spread luck alone would give |
| (d) Differences | How much plays and builds differ by rule and raider, beside the shuffled "chance" level |
| (e) Losses by night | When runs end |

## Draft value table

`DRAFT_VALUE` is data. `--derive-draft` forces each item as the first draft, skips later drafts, and compares with skipping the first too, using the winding plan on maps used by nothing else (up to 288 pairs per item, about ±4pp). The bot takes the offered item with the highest positive value, otherwise it skips. `--only a,b` re-measures just those items, to check a trim.

**The pasted table is stale.** It was measured with Keepers and before two tuning rounds, so the bot still drafts Briar Hive first although it now measures −1.7. Paste fresh values and take a new baseline before the next round, because it changes the bot's picks. The table comes from one plan: items that need Bridges, Loops or other setup it does not build can look weaker than they are.

## Limits

- These are hand-written bots that place one card at a time. They do not choose among the three offered rules, redraw or branch paths, or plan ahead.
- "No plan depends on the situation" means none of **these** plans. A better specialist could exist.
- The plans know nothing about rule costs added after they were frozen.
- The raider is forced by the test so each map is played with both, and any rule can be forced on any map.
- Differences in (d) partly restate the bot's instructions.

---

# Earlier baselines (old policy table)

Kept for history. These numbers come from older rules (including the four Keepers, since removed) and an older script, and are not comparable with the sections above.

## Current Results (after the clarity and pacing pass)

See [clarity-and-pacing.md](clarity-and-pacing.md). `synergy` bot, 288 paired runs unless noted.

| Metric | Before | After |
| --- | ---: | ---: |
| `synergy` win rate | 27% | 50% |
| `random` win rate (48 runs) | 2% | 2% |
| Rule spread | 17–40% | 46–58% |
| Keeper spread | 8pp | 17pp (Hare lowest) |
| Losses on Nights 5–6 | 120 of 211 | 30 of 144 |

About 8 points of the win-rate gain come from teaching the bot to value tower coverage.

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
