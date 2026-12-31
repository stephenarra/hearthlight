> This describes the game before path weaving. It is not true of the game today.

# Design Measurements

> [!NOTE]
> **Archived notes** from the legacy `GameSim` build preserved in git tag `archive/legacy-and-prototypes`. Scripts (`npm run metrics`, `npm run audit`) and files (`src/game/designMetrics.ts`, `src/game/layerAudit.ts`, `src/game/balance.ts`) belong to that archived version. For the current **Unfaded Wood** harness, see [`docs/metrics.md`](../metrics.md) and `npm run balance`.

Persistent record of our paired-seed design targets, baseline numbers, and ablation findings so future changes can verify they actually improve the game instead of adding noise.

## How to run

```bash
# Full paired-seed regression report (shows PASS/FAIL for every gate without failing CI)
npm run metrics

# More seeds for tighter confidence
METRICS_SEEDS=20 npm run metrics

# Fail with non-zero exit if any target gate fails
npm run metrics:strict

# System-wide layer ablation audit (charters, cards, rules, maps, landmarks, seasons, pacts)
AUDIT_SEEDS=15 npm run audit

# Original broad balance suite (seasons, map archetypes, card counts)
BALANCE_RUNS=4 npm run balance
```

Implementation:
- Regression runner & targets: [`src/game/designMetrics.ts`](../../src/game/designMetrics.ts)
- Regression test entry point: [`src/game/designMetrics.test.ts`](../../src/game/designMetrics.test.ts)
- System-wide layer audit: [`src/game/layerAudit.ts`](../../src/game/layerAudit.ts) / [`src/game/layerAudit.test.ts`](../../src/game/layerAudit.test.ts)
- Baseline balance suite: [`src/game/balance.ts`](../../src/game/balance.ts)

Normal `npm test` stays fast because all Monte Carlo suites only run when `METRICS=1`, `AUDIT=1`, or `BALANCE=1`.

---

## Layer Admission Protocol (How to Add or Cut Anything)

Every card, map archetype, charm/boon, landmark, pact, season twist, or rule layer must earn its cognitive cost. Before keeping a new layer—or when auditing an existing one—run paired-seed ablations (`npm run audit` + `npm run metrics`) and apply these gates:

| Layer Type | Keep / Ship Criteria | Cut / Rework Signal |
| --- | --- | --- |
| **Card (`CardTileKind`)** | Banning it drops smart win rate `≥ 5pp`, drops agency `≥ 5pp`, **or** removes a distinct victory path | Banning it **raises** win rate (deck dilution) or stays within `±3pp` with no distinct win-path role |
| **Map Archetype** | Win rate within `±15pp` of other archetypes with stratified seeds; distinct landmark/creek rhythm | `> 20pp` outlier vs sibling maps, or blocks core village expansion behind a single bottleneck |
| **Mechanic / Rule Layer** | Removing it drops smart win rate `≥ 5pp` **or** drops agency spread `≥ 5pp` | `< ±3pp` win delta **and** `0pp` agency delta (pure friction/UI clutter) |
| **Charm / Boon** | Isolated delta `+5pp` to `+20pp` vs no-boon baseline, **or** shifts victory path cleanly | `< +5pp` (dead weight) or `> +20pp` (runaway auto-pick) |
| **Pact / Challenge** | Solo pact drops smart win rate `≥ 10pp` | `< 5pp` drop (fake difficulty) |
| **Landmark** | Presence/absence delta stays within `±12pp` | `> ±15pp` swing (creates run-deciding spawn RNG) |
| **Season / Cosmetic Variant** | Either meaningfully alters optimal policy (`≥ 5pp` shift / path shift) **or** is labeled purely visual | Pretending a `< 3pp` stat tweak is a strategic twist |

**Workflow for new ideas:**
1. Run `npm run metrics` & `npm run audit` to record baseline.
2. Add the new layer behind an optional flag/config in `MetricRunConfig` if it's experimental.
3. Re-run with **paired seeds** (`METRICS_SEEDS=15+` / `AUDIT_SEEDS=15+`; use `20–30+` before cutting single boons).
4. **Cut first, tune second:** remove dead or dilutive layers before re-tuning enemy curves, because weak cards/map bottlenecks mask real difficulty.
5. Update the Change Log below with before/after numbers.

---

## Targets (`DESIGN_TARGETS`)

| Gate | Target | Why it matters |
| --- | --- | --- |
| Charter smart-policy win rate | `35% – 65%` | Challenging without feeling unfair or solved |
| Agency spread (`best − worst` policy) | `≥ 25pp` | Player strategy beats random play |
| Charter win-rate spread | `≤ 15pp` | No auto-pick team |
| No Day-1 recruit convergence | `≥ Day 2.0` or locked | Team choice must survive past turn 1 |
| Clutch win rate (`≤ 3 Hearth HP`) | `≥ 15%` | Wins feel dramatic rather than snowballed |
| Near-miss loss rate (`Day 7+`) | `≥ 35%` | Losses happen after building momentum |
| Mechanic value (`upgrades`, `abilities`, `dawn boons`) | `≥ +5pp` win delta each | Every system kept must earn its UI complexity |
| Drop-1 species parity spread | `≤ 12pp` | No single species secretly carries the game |
| Locked 2-species (`2×2`) min win rate | `≥ 25%` | Every selectable pair is viable |
| Locked 2-species (`2×2`) spread | `≤ 20pp` | Distinct playstyles without dead teams |
| Boon dead weight | `0` boons `< +5pp` | Cut or rework charms you barely feel |
| Boon outliers | `0` boons `> +20pp` | No single charm warps the game |

---

## Baseline snapshot (2026-12-27, pre-redesign)

Run with **paired seeds** (same map seeds across every variant) across 3 smart policies (`greedy_lantern`, `berry_economy`, `tower_defense`) and `random` where shown.

### 1. Live charters (60 runs/row, 20 paired seeds × 3 smart policies)

| Charter | Win% | AvgDay | Lit | 1st Recruit | 4/4 Day | Wins (I/H/S) |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| Fire Guards (`hearthwardens`) | 50.0% | 7.62 | 1.28 | **1.0** | 3.4 | 4/5/21 |
| River Friends (`riverfolk`) | 45.0% | 8.35 | 1.20 | **1.0** | 3.8 | 2/2/23 |
| Berry Pickers (`foragers`) | 45.0% | 7.52 | 1.22 | **1.0** | 3.1 | 6/8/13 |
| Lamp Keepers (`lampliters`) | **60.0%** | 7.58 | **2.10** | **1.0** | 3.8 | **21/5/10** |

**What failed:**
- Every charter buys its 3rd animal on **Day 1.0** and converges to 4/4 by Day 3.1–3.8.
- **Deck bias** (`deckBias` on `CHARTER_SPECS`) had **0.0–1.7pp** effect across all charters (`hearthwardens` 50.0% vs 50.0%, `riverfolk` 45.0% vs 45.0%, `foragers` 45.0% vs 43.3%, `lampliters` 60.0% vs 61.7%).
- **Starting boon** was the only lever doing real work — and mainly `stained_glass` (`lampliters` FULL **60.0%** vs noBoon **23.3%** = **+36.7pp**). The other three charters barely moved without their boon (`hearthwardens` 50.0% → 40.0%, `riverfolk` 45.0% → 53.3%, `foragers` 45.0% → 46.7%).
- **Starting berry spread** (11 / 12 / 13 / 16) showed no consistent benefit; it only let every charter buy a 3rd animal on Day 1.

### 2. Core mechanics (all 4 species, 18 paired seeds × 4 policies = 72 runs/row)

| Variant | Win% | GL/BE/TD/RD | Agency Spread | Lit | Clutch% |
| --- | ---: | --- | ---: | ---: | ---: |
| `all4` FULL (up + ab + dawn) | **40.3%** | 50 / 50 / 56 / 6 | **50pp** | 0.96 | **3%** |
| Drop upgrades | 30.6% (`-9.7pp`) | 39 / 44 / 33 / 6 | 39pp | 0.93 | 27% |
| Drop Dawn boons | 25.0% (`-15.3pp`) | 33 / 33 / 33 / 0 | 33pp | 0.64 | 11% |
| Drop active abilities | 19.4% (`-20.9pp`) | 33 / 17 / 22 / 6 | 28pp | 0.46 | 36% |
| BARE (none of the 3) | 11.1% (`-29.2pp`) | 17 / 22 / 6 / 0 | 22pp | 0.57 | 38% |

**Takeaway:** Upgrades, Dawn boons, and active abilities all clearly earn their keep (+9.7pp to +20.9pp win rate and +11pp to +22pp agency spread). Keep them. Clutch win rate (`3%`) is low once 4/4 + upgrades come online.

### 3. Species parity & locked 2-species rosters

**Drop-1 from `all4` (72 runs/row):**
- Baseline `all4`: **40.3%** (I/H/S `5/8/16`)
- Drop `badger`: 27.8% (`-12.5pp`, `9/5/6`)
- Drop `hare`: 27.8% (`-12.5pp`, `2/6/12`)
- Drop `squirrel`: **19.4%** (`-20.9pp`, `3/1/10` — `berry_economy` collapses 50% → 6%)
- Drop `otter`: **16.7%** (`-23.6pp`, `4/4/4` — agency collapses 50pp → 22pp)

**Locked to 2 squads @ `1.45×` HP & damage (72 runs/row):**
- `badger+hare`: **8.3%** (`2/0/4`)
- `hare+otter`: **16.7%** (`5/0/7`)
- `badger+otter`: 23.6% (`2/4/11`)
- `hare+squirrel`: 30.6% (`9/3/10`)
- `badger+squirrel`: **41.7%** (`4/5/21`)
- `otter+squirrel`: **41.7%** (`6/4/20`)

**Locked to 2 species as `2×2` duplicates (72 runs/row, no stat multiplier):**
- `2× badger + 2× hare`: **16.7%** (`4/1/7`)
- `2× hare + 2× otter`: 36.1% (`10/5/11` — distinct Illumination identity!)
- `2× badger + 2× squirrel`: **48.6%** (`2/12/21` — Harvest/Survival identity!)
- `2× otter + 2× squirrel`: **54.2%** (`3/13/23` — Harvest/Survival identity!)

**Takeaway:** Locking to 2 species immediately creates real win-path divergence (`hare+otter` wins via Illumination; `badger+squirrel` / `otter+squirrel` win via Harvest/Survival), **but** pairs without Squirrel currently fail badly — especially the default `badger+hare` pair. Balance species/tower ranged options before turning on a hard 2-species lock.

### 4. Starting boon isolation (`all4`, no Dawn boons, 20 paired seeds × 3 smart policies = 60 runs/row)

Baseline (no boons): **23.3%** (`I/H/S 3/2/9`).

| Boon | Win% | Delta | Flag |
| --- | ---: | ---: | --- |
| `stained_glass` | **50.0%** | **+26.7pp** | OUTLIER |
| `briar_apiaries` | 43.3% | +20.0pp | Borderline outlier |
| `crows_tithe` | 36.7% | +13.3pp | Healthy |
| `gilded_feast` | 36.7% | +13.3pp | Healthy (`7` Harvest wins) |
| `wayfarers_bell` | 35.0% | +11.7pp | Healthy |
| `briar_blood` | 33.3% | +10.0pp | Healthy |
| `river_current` | 31.7% | +8.3pp | Healthy |
| `twin_bellringers` | 31.7% | +8.3pp | Healthy |
| `hearth_embers` | 31.7% | +8.3pp | Healthy |
| `starlit_spire` | 31.7% | +8.3pp | Healthy |
| `long_ember` | 28.3% | **+5.0pp** | Borderline weak |
| `braided_wick` | 26.7% | **+3.3pp** | WEAK |

### 5. Replacing team screen with `all4 + 1 starting Charm` (72 runs/row, Dawn boons ON)

- `long_ember`: 47.2% (`I/H/S 3/10/21`, sprd 83pp)
- `river_current`: 41.7% (`4/8/18`, sprd 61pp)
- `gilded_feast`: 44.4% (`4/10/18`, sprd 67pp)
- `stained_glass`: 51.4% (`7/12/18`, sprd 78pp, lit 1.53)
- `briar_apiaries`: 43.1% (`4/10/17`, sprd 67pp)
- `braided_wick`: 44.4% (`5/8/19`, sprd 72pp)

**Takeaway:** Very clean parity (`41.7%–51.4%`) and high agency, **but** low playstyle identity between charms compared to locked 2-species teams.

---

## Change log

| Date | Change | Gates passing | Notes |
| --- | --- | --- | --- |
| 2026-12-27 | Baseline snapshot & harness added | **7/14** (`METRICS_SEEDS=10 npm run metrics`) | Passing: smart win rate (`48.3%`), agency (`62.5%`), charter parity (`3.3%`), near-miss losses (`43.2%`), upgrades (`+10.0pp`), abilities (`+33.3pp`), Dawn boons (`+26.7pp`). Failing: Day-1 convergence (`Day 1.1`), clutch wins (`12.1%`), species drop spread (`20.0%`), locked 2-species min (`20.0%`) & spread (`60.0%`), boon weak/outlier flags. Use `METRICS_SEEDS=20+` when comparing individual boons (at `n=30`, single-boon variance is ~±10pp). |
| 2026-12-27 | Strip `deckBias`, equalize starting berries (12), lock rosters to 2 chosen species (duplicates up to 4; costs `base+6` / `base+10`), exclusive charter Charms, rebalance species/towers/`briar_apiaries`/`hearth_embers`/`stained_glass` (`3.2 → 3.0`), simplify Choose Your Team UI | **8/14** (`METRICS_SEEDS=15 npm run metrics`) | **Fixed:** Day-1 convergence (`1.1 → 2.2`), drop-1 species spread (`20.0% → 11.1%`), locked 2-species min (`20.0% → 44.4%`), locked 2-species spread (`60.0% → 22.2%`), `briar_apiaries` (`+23.3pp → +8.9pp`), `hearth_embers` (`+0.0pp → +17.8pp`), `twin_bellringers` (`+0.0pp → +11.1pp`). **Live charters (locked, distinct win paths):** Fire Guards `42.2%` (`5/5/9`), River Friends `51.1%` (`2/5/17`), Berry Pickers `60.0%` (`1/6/20`), Lamp Keepers `62.2%` (`15/1/12`). **Remaining to tune:** `charter_spread` (`20.0%`, driven by `stained_glass` `+26.7pp`), `clutch_wins` (`6.9%`), `near_miss_losses` (`29.6%`), `locked_pair_spread` (`22.2%`), `braided_wick` (`+4.4pp`), `river_current` (`+0.0pp` — bot doesn't park Otters in creeks). |
| 2026-12-27 | Pass 2: `stained_glass` `−35%` Lantern HP glass-lantern tradeoff, `river_current` `+20%` Otter speed / `+15%` dmg, `braided_wick` `−25%` Lantern dmg taken, `repairAll()` Hearth heal `+2 → +1`, Badger/Hare/Squirrel micro-parity, softer Day 4–6 / tougher Day 8–10 waves | **11/14** (`METRICS_SEEDS=15 npm run metrics`) | **Fixed:** `near_miss_losses` (`29.6% → 42.8%`), `locked_pair_spread` (`22.2% → 17.8%`), `no_runaway_boons` (`stained_glass` `+26.7pp → +20.0pp`, PASS!). **Live charters:** Fire Guards `51.1%` (`7/5/11`, clutch `17%`), Berry Pickers `51.1%` (`1/6/16`), River Friends `64.4%` (`4/10/15`, clutch `17%`), Lamp Keepers `66.7%` (`17/3/10`). **Near-threshold / noise:** `charter_spread` `15.6%` (`<= 15%`), `clutch_wins` `10.6%` overall (`all4` already `21%`, `2×2` `11%–24%`), and single-boon rows `braided_wick` (`+2.2pp`), `river_current` (`+2.2pp`), `wayfarers_bell` (`+4.4pp`; was `+13.3pp` at same code — `±6–8pp` variance at `n=45`). Stopped here to avoid overfitting noise. |
| 2026-12-27 | Remove recruit system; start every charter with `2×2` (4 squads) from Day 1 | **10/13** (`METRICS_SEEDS=15 npm run metrics`) | Stripped ~400 lines of recruit logic, UI strip/popover/FAB, CSS, and `getRecruitCostForRoster` / `RECRUITABLE_SPECIES_POOL` / `SQUAD_RECRUITED`. **Removed gate:** `no_day1_convergence` (roster is now fixed from Day 1). **Improved:** `near_miss_losses` jumped `42.8% → 54.6%`, `smart_win_rate` `62.2%` (`2×2 badger+hare` ties `all4` at `53.3%`). **Side effect (new tuning lever):** Starting with 2 Otters / 2 Hares from Day 1 multiplied `river_current` (`42.2% → 66.7%`, `+24.5pp` on River Friends) and `stained_glass` (`57.8% → 73.3%`, `+15.5pp` on Lamp Keepers), while Fire Guards (`48.9%`) and Berry Pickers (`60.0%`) barely shifted, widening `charter_spread` to `24.4%`. |
| 2026-12-27 | Full system audit (`layerAudit.ts`) → strip dead rules (`freePath`, `+Card`, `costly_mending`, `lean_harvest`), cut dilutive cards (`bramble_hedge`, `hearth_brazier`, orphan `briar_blood`), open `winding_creek`/`forked_delta` map bottlenecks (4→2 winding templates), retune waves (`DAY_BUDGET` + early Crows Days 4–6 + slight enemy HP/dmg bump) | **6/13** (`metrics`, `baseSeed=55000`, `37.8%` smart win) · **Audit `64.4%`** (`baseSeed=61000`) | **Massive structural wins (before → after `AUDIT_SEEDS=15`):** Map spread **`46.7pp → 17.8pp`** (`winding_creek 33→40%`, `forked_delta 33→44%`, `highland_ridge 69→40%`, `twin_ponds 80→58%`; lit landmarks `0.60–1.53 → 1.38–1.68`). Deck went from **2 cards hurting draws** (`bramble_hedge +11.1pp`, `hearth_brazier +8.9pp` when banned) to **4/5 load-bearing cards** (`bee_hive -26.7pp`, `cobble_path -15.6pp`, `lantern_post -15.6pp`, `squirrel_belfry -13.3pp`, `berry_patch` Harvest engine). Pacts are now both real (`deep_fog -31.1pp`, `night_swarm -17.8pp`). Core mechanics all strong (`abilities -42.2pp`, `upgrades -20.0pp`, `dawn boons -11.1pp`, `fog +8.9pp`). **Next measured targets:** (1) Landmark swing: `wild_blackberry_thicket (+25.0pp)` vs `abandoned_watermill (-22.2pp)`. (2) Charter parity: `Lamp Keepers` leads both seed sets (`60% / 73%` vs `River Friends 22% / 49%`). (3) Seasons (`autumn 64.4%`, `frost 64.4%`, `spring 62.2%`) are purely aesthetic variance right now. (4) `repairAll` (`0.0pp`) & `reroll` (`-2.2pp`) show low win-rate delta in automated runs. |
| 2026-12-27 | Pass 3: `abandoned_watermill` `+5→+8` berries, `wild_blackberry_thicket` `+15%→+8%` max HP, `stained_glass` `−35%→−45%` Lantern HP, `long_ember` `+25%→+40%` Lantern HP, `river_current` `+15%→+20%` Otter dmg, `squirrel` `68→78 HP / 12→13 dmg`, Seasons stripped to visual-only themes, stale Journal synergies removed | **8/13** (`metrics`, `40.0%` smart win) · **Audit `66.7%`** (`baseSeed=61000`) | **Fixed:** `clutch_wins` **PASS (`16.2%`)**, `drop-1 species parity` **PASS (`11.1%`)**, **all 5/5 cards load-bearing** (`bee_hive -33.3pp`, `cobble_path -24.4pp`, `lantern_post -17.8pp`, `squirrel_belfry -13.3pp`, `berry_patch -4.4pp` / `-13.3pp` agency), `repair/relight` earns `+13.3pp` agency (`80→67%`), landmark swing cut (`Blackberry +25.0→+14.8pp`, `Watermill -22.2→-16.4pp`), `braided_wick` (`+13.3pp`) & `wayfarers_bell` (`+13.3pp`) both healthy, Seasons verified pure visual-only (and dropped from `layerAudit.ts`). **Combined 2-seed charter averages (90 smart runs each):** Fire Guards `48.9%`, River Friends `40.0%`, Berry Pickers `56.7%`, Lamp Keepers `67.8%` (`audit` spread `17.8pp`: `60–77.8%`). Remaining lever if pushing further: `abandoned_watermill`'s forced creek-edge placement & Crow raid targeting; `2×hare` aura dominance on `Lamp Keepers`. |
| 2026-12-27 | Pass 4: remove Watermill Crow-raid exception (`WATERMILL_RAID_PENALTY`, `raidedThisNight`), tune exclusive charms `river_current` (`+15%` Otter HP, `+25%` dmg) & `stained_glass` (`−55%` Lantern HP) | **7/13** (`METRICS_SEEDS=20`, `40.8%` smart win) · **Audit `66.7%`** (`13.4pp` charter spread!) | **Fixed:** `near_miss_losses` **PASS (`35.6%`)**, `audit` charter spread **`17.8pp → 13.4pp` (PASS `≤ 15%`)**, `metrics` charter spread **`37.8% → 25.0%`**, `River Friends` lifted **`20.0→28.3%`** (`metrics`) & **`48.9→66.7%`** (`audit`, `+8.9pp` charm lift!). **Combined 2-seed charter averages (105 smart runs each):** Fire Guards **`47.6%`**, River Friends **`44.8%`**, Berry Pickers **`54.3%`**, Lamp Keepers **`63.8%`** (`19.0pp` across combined sets, distinct win paths). Removing Crow raids on Watermill barely moved its delta (`-16.4pp → -15.6pp`), isolating its forced creek-edge placement in `mapGen.ts` as the remaining cause. Note: floating-point `0.35 - 0.30` flagged `stained_glass(+5.0pp)` and `long_ember(+5.0pp)` in `metrics` (`< 0.05`). |
