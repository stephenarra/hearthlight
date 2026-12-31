> This describes the game before path weaving. It is not true of the game today.

# Core Experience Metrics

> [!NOTE]
> **Archived notes** from the legacy `GameSim` / `Expedition` / `Short Campaign` build preserved in git tag `archive/legacy-and-prototypes`. Referenced scripts (`balance:compare`) and terms (`Hearth`, `Charters`, `win-path mix`) belong to that archived version. For the current **Unfaded Wood** harness, see [`docs/metrics.md`](../metrics.md) and `npm run balance`.

A compact framework for evaluating **simplicity**, **strategic depth**, **pacing & drama**, and **replayability** on every rule change—without chasing raw win rate or adding cognitive clutter.

Use alongside:
- [holistic-metrics.md](holistic-metrics.md) — exact definitions of the `balance:compare` harness and bot caveats.
- [design-measurements.md](design-measurements.md) — historical snapshots and the layer admission protocol.

---

## The 4 Core Pillars

| Pillar | Metric | Healthy Target | Initial (`live`) | Final (`A5VO0G`, 24 seeds) | Status |
| --- | --- | --- | ---: | ---: | --- |
| **Simplicity** | Rule-copy mismatches | `0` | `2` | **`0`** | **PASS** |
| **Simplicity** | Idle tower rate | `≤ 20%` | `31.6%` | `28.9%` | Watch list |
| **Simplicity** | Zero-action days | `~0` | `11` | **`1`** | **PASS** |
| **Simplicity** | Repair shortfall | `≤ 5%` | `1.8%` | **`0.0%`** | **PASS** |
| **Strategic depth** | Effective building kinds (`2^H`) | `≥ 3.2 / 4.0` | `3.82` | **`3.76`** | **PASS** |
| **Strategic depth** | Acorn share of towers | `35% – 65%` | `75.3%` | **`53.2%`** | **PASS** |
| **Strategic depth** | Days 4–7 build/train conflict | `55% – 85%` | `83.6%` | **`73.6%`** | **PASS** |
| **Strategic depth** | Towers inside Hearth light | `≤ 60%` | `73.5%` | `73.9%` | Watch list |
| **Strategic depth** | Training / day | `0.25 – 0.65` | `0.18` | **`0.29`** | **PASS** |
| **Strategic depth** | Agency spread (`best − random`) | `≥ 25pp` | `54.2%` | **`39.6%`** | **PASS** |
| **Pacing & drama** | Runs reaching Day 4 | `≥ 85%` | `91.9%` | **`98.2%`** | **PASS** |
| **Pacing & drama** | Nights 4–7 with Hearth damage | `25% – 50%` | `44.8%` | **`30.6%`** | **PASS** |
| **Pacing & drama** | Clutch wins (`≤ 3 Hearth HP`) | `≥ 15%` | `34.8%` | **`19.7%`** | **PASS** |
| **Pacing & drama** | Near-miss losses (`Day 7+`) | `≥ 35%` | `31.4%` | **`49.6%`** | **PASS** |
| **Pacing & drama** | Recovery rate (hit Days 1–6 → Day 8+) | `≥ 35%` | `15.0%` | **`45.5%`** | **PASS** |
| **Replayability** | Dusk berries (p90) | `≤ 8` | `2.00` | **`2.00`** | **PASS** |
| **Replayability** | Maps with ≥ 2 winning openings | Maximize | `14` | **`70 / 96`** | **PASS** (`3.08` strats/map) |
| **Replayability** | Charter spread (`max − min`) | `≤ 15pp` | `3.1%` | **`14.1%`** | **PASS** |
| **Replayability** | Map archetype spread (`max − min`) | `≤ 15pp` | `7.0%` | `30.0%` | Future (`forked_delta` + `lantern-raid`) |
| **Replayability** | Win-path mix | Balanced paths | `24I / 0H / 22S` | **`93I / 74H / 127S`** | **PASS** (`32% / 25% / 43%`) |

*Final verified snapshot from [comparison-A5VO0G/report.md](../../balance-reports/comparison-A5VO0G/report.md) (768 runs, 24 distinct seeds: `152` primary / `142` check wins, fixed non-monoculture bots). Landmark spread: Watermill `46.9%`, Blackberry `41.2%`, Bee House `40.6%`, Hollow Oak `35.5%`, Sunken Bell `30.7%`.*

---

## Full Roguelite Core Snapshot (`comparison-7spynS`, 864 paired runs / 24 seeds)

Comparing `No modifiers, no special drafts` vs. **`Full roguelite core`** (4 Run-Start Modifiers + Day 2 & 5 guaranteed 3-pillar Special Card drafts across 6 specialties + decoupled Tier-2 upgrades + distinct 3D props & VFX):

| Metric | Without Loadouts | **Full Roguelite Core** | Signal |
| --- | ---: | ---: | --- |
| Win rate | 43.2% (`373`) | **40.0% (`346`)** | `+93 / −120` flipped games (real shift!) |
| Win-path mix (I / H / S) | `115 / 89 / 169` | **`111 / 93 / 142`** | Balanced 3 paths (`32% / 27% / 41%`) |
| **Charter win-rate spread** | 15.3% | **`9.3%`** | **Best ever** (`35.2%–44.4%`) |
| **Agency spread (`best − random`)** | 44.8% | **`46.9%`** | Strong skill expression |
| **Draft entropy / HHI** | — | **`2.51` bits / `0.19`** | Healthy even pick spread across all 6 cards |
| Effective building kinds (`2^H`) | 3.73 | **`3.79 / 4.0`** | Wide variety |
| Acorn vs. Beehive share | 54.8% | **`47.4%`** | Nearly exact 50/50 |
| Recovery rate (hit D1–6 → D8+) | 53.4% | **`54.3%`** | Strong comeback potential |
| Near-miss losses (Day 7+) | 54.0% | **`53.7%`** | Dramatic late-game pacing |
| Early losses (Days 1–3) | 3.3% | **`3.1%`** | Reliable onboarding |
| Zero-action days / repair shortfall | `2` / `0.0%` | **`1` / `0.0%`** | Zero stall traps |
| Days 4–7 build/train conflict | 72.6% | **`77.1%`** | Crisp budget tension |
| Idle tower rate | 28.6% | **`27.0%`** | Lowest yet |
| Crewed lit tower time | 36.0% | **`38.3%`** | Stronger animal-tower teamwork |

**Emergent Modifier × Specialty Synergy Lifts:** `wild_harvest + riverside_patch` (**`1.48×`**), `crow_season + lookout_belfry` (**`1.40×`**), `crow_season + beacon_lantern` (**`1.35×`**), `wild_harvest + bramble_patch` (**`1.31×`**), `path_pack + bramble_patch` (**`1.22×`**), `path_pack + lookout_belfry` (**`1.19×`**).

**Next watch-list items flagged by the new roguelite metrics:**
- `bramble_patch` shrunk $\Delta = +13.4\text{pp}$ (still strong even at `18 dmg / 1.5s`).
- `briar_hive` raw plays `1,832` (shrunk $\Delta$ already neutralized to `+0.8pp`; high count driven by bot draft preferences).
- `Adaptation lift` is `−22.9%` (`adaptive` bot still paths `train: 62/96` & `turtle: 48/96` — refine bot heuristics & test stronger modifier identity).
- `forked_delta` map layout (`20%` vs `52%` on `winding_creek`) alongside `lantern-raid` Practice seed `9024`.

---

## Promoted Depth Pass: Rings of Light + Mild Lantern Backlash (`comparison-BEO136`, `comparison-iSPQw1`)

Zero new cards, buttons, or currencies — both deepen the existing Lantern network directly:

| Step | Win Rate | Paired Δ | Charter Spread | Map Spread | Agency Spread | Win Paths (I / H / S) | Clutch | Near-Miss |
| --- | ---: | ---: | ---: | ---: | ---: | --- | ---: | ---: |
| Baseline (`comparison-7spynS`) | 40.0% | — | 9.3% | 31.6% | 46.9% | `111 / 93 / 142` | 11.6% | 53.7% |
| + **Rings of Light** (`lanternLoopsEnabled: true`, [BEO136](../../balance-reports/comparison-BEO136/report.md)) | 42.8% | `+27 / −3` | **7.4%** | **29.8%** | 47.9% | `122 / 98 / 150` | 10.3% | 53.8% |
| + **Mild Lantern Backlash** (`snuffedLanternBurst: true`, [iSPQw1](../../balance-reports/comparison-iSPQw1/report.md)) | 45.1% | `+28 / −8` | 9.3% | 31.6% | **51.0%** | **`127 / 102 / 161`** | **11.5%** | **56.3%** |

*Parked after testing:* **Orchard Growth** (`patchBuffsTowers`, [7DeydA](../../balance-reports/comparison-7DeydA/report.md) & [DVr6n2](../../balance-reports/comparison-DVr6n2/report.md)) — even toned down to `+5% × 4`, it dropped agency spread (`47.9% → 46.9%`) and tilted runs toward turtle/Hearthkeeper.

---

## Promoted Sharp Roguelite Core (`comparison-H6SiAy`, 864 paired runs / 24 seeds)

Zero new cards, buttons, or currencies — three interlocking rules that make light the core combat rule and break the flat `train + turtle` monoculture:
- **Hard Darkness** (`enemiesRequireLight: true`, [Wj9rK2](../../balance-reports/comparison-Wj9rK2/report.md)): towers and the Hollow Oak only shoot lit raiders; unlit raiders stay cloaked in ink with glowing eyes until revealed by a lantern, lit landmark, or Hare.
- **Exposed Economy** (`requireLitSafePatchForYield: true`, [vdF1x3](../../balance-reports/comparison-vdF1x3/report.md)): Berry Patches pay `0` at Dawn if dark or raided.
- **Escalating Training Cost** (`squadUpgradeCostStep: 1`, [FdxkXF](../../balance-reports/comparison-FdxkXF/report.md)): training costs `3 → 4 → 5` berries (`2 → 3 → 4` in *Path Pack*).

| Metric | Before (`iSPQw1`) | **Sharp Core (`H6SiAy`)** | Signal |
| --- | ---: | ---: | --- |
| Bot win rate | 45.1% | **33.1%** | `+13 / −117` — sharp roguelite bite |
| **Distinct winning-lead strategies across modifiers** | `2` | **`4`** | **Doubled** — modifiers reward different plans |
| **Charter win-rate spread** | 9.3% | **`4.6%`** | **Tightest team balance** (`66–76 / 216`) |
| **Map archetype spread** | 31.6% | **`27.4%`** | `−4.2pp` |
| **Adaptation lift (`adaptive − best static`)** | `−24.0%` | **`−16.7%`** | **`+7.3pp`** |
| Strategy wins (`balanced / expand / turtle / train`) | `54 / 52 / 55 / 69` | **`52 / 39 / 36 / 34`** | `train` monopoly broken |
| Win-path mix (I / H / S) | `127 / 102 / 161` | **`98 / 74 / 114`** | Balanced (`34% / 26% / 40%`) |
| Early losses (Days 1–3) | 3.0% | **`2.6%`** | Fair onboarding |
| Nights 4–7 with Hearth damage | 25.3% | **`33.0%`** | Crisp mid-game tension |
| Days 4–7 build/train conflict | 76.6% | **`83.3%`** | Stronger budget trade-offs |
| `beacon_lantern` / `watchfire_post` shrunk Δ | `−0.4pp / −0.8pp` | **`+5.8pp / +4.0pp`** | Light cards earned real power |
| Peak modifier × specialty lift | `1.43×` | **`1.74×`** | Loadouts drive build choice |

*Parked after testing:* **Landmark Heat** ([1IhIWc](../../balance-reports/comparison-1IhIWc/report.md) & [fEAQyi](../../balance-reports/comparison-fEAQyi/report.md)) — even at `+1` stoat/landmark from Day 4 onward, it punished *Lamp Keepers* (`85 → 51`) and `light` (`26 → 12`) and spiked charter spread (`5.1% → 15.7%`). **Hearth Light `1.9`** ([fCHX6e](../../balance-reports/comparison-fCHX6e/report.md)) raised charter spread (`5.1% → 9.3%`) and early losses (`3.2% → 5.1%`). **Illumination Goal `5`** ([qdZgaJ](../../balance-reports/comparison-qdZgaJ/report.md)) held for future playtest if Day-7 cruises still happen.

---

## Streamlined 2.0: Run Deck + Contested Strongholds + Rich Outer Soil ([mrc4fX](../../balance-reports/comparison-mrc4fX/report.md), [JNLdn4](../../balance-reports/comparison-JNLdn4/report.md), [FR3N0r](../../balance-reports/comparison-FR3N0r/report.md))

Unified progression with zero flat stat buttons (`buildingUpgradesEnabled: false`, `trainingEnabled: false`), real deckbuilding (pinned `Lantern Post` + 7-card starter deck + 4 Night Spells + `Prism Post` + unified Dawn Draft on Days `1, 3, 5, 7`), **6 distinct `10×10` map archetypes** with off-center Hearths (`corner_refuge`, `twin_bridges`, `open_clearing`, `winding_creek`, `forked_delta`, `highland_ridge`), **Contested Strongholds** (dark landmarks actively empower raiders), and **`5` Rich Outer Soil** tiles (`+2` Dawn berries):

| Milestone | Report | Map Spread | Charter Spread | Lead Strats | Draft Entropy / HHI | New Builds/Day | Peak Mod × Card Lift |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Static shop (Sharp Core) | [H6SiAy](../../balance-reports/comparison-H6SiAy/report.md) | 27.4% | 4.6% | `4` | `2.51 / 0.18` | `1.89` | `1.74×` |
| + **Unified Run Deck** | [mrc4fX](../../balance-reports/comparison-mrc4fX/report.md) | 29.4% | 11.1% | `2` | `2.64 / 0.17` | `1.47` | `1.98×` |
| + **Streamlined 2.0** (Strongholds, Rich Soil, no Upgrades/Train) | [JNLdn4](../../balance-reports/comparison-JNLdn4/report.md) | **`11.1%`** | **`6.9%`** | **`4`** | `2.63 / 0.17` | **`2.79`** | **`2.33×`** |
| + **Spell-casting bots + Harvest 20 / Repair 2** *(test)* | [FR3N0r](../../balance-reports/comparison-FR3N0r/report.md) | 27.3% | 8.8% | **`4`** | **`2.75 / 0.15`** | **`2.95`** | **`2.95×`** |

*Promoted final tuning:* `harvestDawnThreshold: 20` (lifts Harvest wins `5 → 44`) and `TILE_SPECS.lantern_post.maxHp: 45 → 65` (gives players real reaction windows to defend outer chains while keeping `repairCostPerTile: 3`, *Fire Guards* `2`, and `snuffedLanternBurst: false`).

## Dawn Drafts in the Next Hand

The first dawn forecast called out a lantern raid and offered Briar Hive or Kindle. Both picks produced the same Day 2 hand because the draft went to discard. With `draftCardNextHand` enabled, the pick takes a regular draw slot. A structure can change the day's build. A spell can change how many berries the player keeps for the night. The draft still cycles through the run deck.

| Fresh campaign replay | Hearth HP after Night 2 with the old rule, either pick | With Briar Hive | With Kindle |
| --- | ---: | ---: | ---: |
| Winding Creek, seed `9016` | 1 | 3 | 7 |
| Twin Bridges, seed `9034` | 9 | 10 | 9 |

The timing change made both tactics useful in different openings. In the browser, I built Briar Hive on Day 2. On a second playthrough of the same map, Kindle restored light and reclaimed a landmark during Night 5. Keep that visible response when tuning night spells.

Across 576 paired bot runs, maps with two distinct winning openings rose from 24 to 27 and wins fell from 98 to 95. Early losses rose from 4.6% to 5.8%, and recovery fell from 36.6% to 31.3%. The bots favor structures when drafting. Use the campaign comparison to track pacing and opening variety, and use matched spell replays to check the build-versus-bank decision. [Repeatable plan](../../balance/draft-next-hand.json) · [Paired report](../../balance-reports/comparison-GkTCOR/report.md)

**Five-minute human check.** Play through Night 2, then use Replay Same Map and try the other kind of draft. Watch whether the draft changes the next berry spend. Ask, “What went into your dawn pick?” Revert the guaranteed draw if players repeatedly skip because it crowds out basic cards they need. Human response is still untested.

## Single-Factor Testing Rules

1. **One mechanic per flag.** Never bundle unrelated rules (palette vs. deck, patch yield, tower upgrades, repair pricing, bot IQ) under one switch like `frontierMode`.
2. **Audit bot IQ parity first.** Both sides of a comparison must use the same placement and repositioning heuristics unless bot policy itself is the variable under test.
3. **Read spread + feel alongside win rate.** A higher win rate that collapses building mix to 75% Acorn Towers or turns a strategy into 0% is a regression for the core experience.
4. **Verify Day 1 in the real game.** Automated runs catch imbalances, dominance, and traps; a 2-minute playtest confirms whether the rule reads clearly on a fresh board.
