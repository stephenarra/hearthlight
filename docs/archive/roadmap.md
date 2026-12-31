> This describes the game before path weaving. It is not true of the game today.

# Evolution Roadmap

> [!NOTE]
> Many items proposed below have since shipped: Keeper reworks (`Barricade`, `Watchfire`, `Lantern Bridge`, `Lookout Tower`), **forecasted Night Modifiers** (now on Days 2, 4, 6, 8), **3 rotating Boss Arcs**, **Endless Nights**, **Daily Seed** and **Stamp Book** persistence, all **11 maps** (including *Twin Isles*, *Stone Gorge*, *Ancient Causeway*, *Mire Pools*, and *Third Path*), **6 Opening Rules**, **Tactics & Actions**, and dedicated rare card/relic art. Night Modifiers, Tactics and Actions were removed on 2026-12-30 (see [review-method.md](../review-method.md)). Keepers were removed on 2026-12-30, so everything below about them is history. This document is kept for design context; check [`src/game/rules.ts`](../../src/game/rules.ts) for current mechanics.

A grounded plan for deepening **Unfaded Wood** without losing its tight 5-card core (`Path`, `Lantern`, `Acorn Tower`, `Beehive`, `Berry Patch`). Keep `src/game/rules.ts` and `src/game/constants.ts` as the single source of truth, and validate every change against `npm run balance` and the core bands in [metrics.md](../metrics.md).

## 1. Make Keepers Actually Change How You Play

### Diagnosis (Verified in `npm run balance`)
Right now all 4 Keepers share the same 8-card starting deck (`2 Lantern, 3 Acorn, 2 Berry Patch, 1 Bell Post`) plus one bonus card and 1–2 small numeric perks. Two problems showed up in the 240-run diagnostic:
- **Strategic sameness:** `squirrel` wins **50.0%** overall (**75%** on both smart policies), `otter` **37.5%**, `badger` **35.4%**, and `hare` **31.3%**.
- **Hare's penalty isn't the bot's move heuristic:** disabling Hare's free Lantern move in `scripts/metrics.ts` kept Hare at **31.3%** (and actually *increased* putOut lanterns from `5.98` to `6.17`). Hare's bonus card is a plain Lantern—no early damage or slow, one extra Stoat target, and slower draws into Acorn/Patch.

### Direction: Rule-Shaping Starting Kits (Same Deck Size)
Replace small passive nudges with **distinct board verbs & deck shapes** so picking a Keeper changes your Day 1 plan on the exact same map:
- **Badger — Fortifier (Hold & Bait):** starts with `Barricade` + swaps 1 `Acorn` for a second path trap or grants **thorns/counter-damage when a Stoat attacks a Lantern** (turns `put outs` into a weapon instead of a pure tax).
- **Hare — Relay Runner (Pocket & Reach):** fix the weak start (`+1 plain Lantern` -> **Watchfire** or **+1 free Pocket per Day** + wider link `3.1`). Moving a Lantern also **relights it for free** once per Day or grants **+1 bonus card pick** on Dawn drafts—giving Hare a distinct *deck/light agility* identity instead of just "more Lanterns to get putOut."
- **Otter — River Engineer (Bridges & Loops):** starts with `Lantern Bridge` + stronger bridge/creek identity (**+1 extra bridge slow or free auto-bridge on Creek**, plus Creek Patches paying off immediately). Consider giving Otter a **Water-bending** ability once per run (turn 1 dry tile adjacent to creek into a crossing) once terrain-shaping exists.
- **Squirrel — Sniper & High Ground (Precision):** keep `Lookout Tower` and High Ground bonus, but tune range/damage slightly if it stays 15–20pp ahead of the pack—or give Squirrel **fewer Lanterns / tighter starting light** so claiming High Ground ridges is a real spatial puzzle.

**Validation target:** Keeper win-rate spread `≤ 12pp` AND each Keeper has a distinct best map archetype / optimal bot policy (e.g., Otter dominates `twin_bridges` / `forked_river`, Squirrel dominates `high_hill`, Badger thrives on heavy-Stoat nights, Hare dominates `open_clearing`).

---

## 2. Built-In Run Variety (Instead of Opt-In Pacts)

Opt-in difficulty checkboxes ("Pacts") are easy to ignore. Bake **visible, forecastable run twists** straight into the core run so every seed teaches a slightly different night rhythm:

- **Forecasted Night Modifiers (Days 3, 6, 8):** show the upcoming twist on the Dawn ledger and wave ribbon so the draft the morning before directly answers it:
  - *Fog Bank* — shrinks lantern light radius (`-0.5`) for one night; rewards tighter loops and bridges.
  - *Murmuration* — heavy Crow wave; rewards `Beehive`/`Briar Hive` or pocketing anti-air.
  - *Lantern Hunters* — extra Stoats targeting outer relays; rewards `Badger`, `Short Wick`, or inner fortifications.
  - *New Moon* — +1 Berry on every surviving Patch outside Fire light; rewards pushing outward under threat.
  - *Heavy Rain* — bridges slow raiders by `50%` instead of `35%`, dry paths slightly faster; rewards river chokepoints.
- **Rotating Boss / Wave Arcs:** keep the 9-day cadence, but roll from 2–3 Day-5 / Day-9 pairings per run (shown on the Title/Day 1 summary or Dawn 2/6):
  - *Arc A (Current):* D5 **The Lantern Thief** (`stoat_boss`) → D9 **The Pale Stag** (`briarback_boss`).
  - *Arc B (Sky):* D5 **Crow Matriarch** (air-heavy escort) → D9 **Gale Warden**.
  - *Arc C (Siege):* D5 **Twin Stoats** (split dual-path pressure) → D9 **Rootbound Brute** (slow, armor-heavy; rewards corners & percent/DOT tools).
- **Optional Mastery Ladder (later):** only after built-in variety feels great, add a single clean **Endless Nights (Day 10+)** option after Victory plus `localStorage` best-run records and a shared **Daily Seed**.

---

## 3. New Map Mechanics (Rule-Changing Arenas)

All 8 existing templates are now selectable from the Title screen (`Winding Creek`, `S-Bend Creek`, `North Valley`, `Forked Delta`, `Highland Ridge`, `Corner Refuge`, `Twin Bridges`, `Open Clearing`). Note the current smart-policy seed spread in `npm run balance`:
- `open_clearing` (`9003`) and `high_hill` (`21`) hit **100% (8/8)**
- `corner_refuge` (`2`) hit **0% (0/8)** and `forked_river` (`9007`) hit **12.5% (1/8)**

First fix the layout extremes (e.g., verify pathhead room and starting bridge access on `corner_refuge` and `forked_river`), **then** introduce maps that change *spatial rules*, not just creek bends:
- **Twin Isles** — two parallel creeks splitting the board into 3 bands; bridges become scarce, high-leverage arteries (`Otter`, `Millwheel`, `River Song`).
- **Stone Gorge** — twin cliff corridors creating natural serpentine chutes; few wide spots for Light Loops, huge payoff for `Winding Curse`, `Barricade`, and `Lookout`.
- **Ancient Causeway** — a pre-built neutral road crossing part of the map; players sculpt *around* and connect to it instead of radiating freely from the center.
- **Mire Pools** — small scattered ponds instead of one river (many tiny bridges, rich soil islands tucked between water).
- **Dormant Third Path** — an outer map where a *3rd* Pathhead wakes on Day 7 (`activatesOnDay: 7`), testing late-run spatial triage.

---

## 4. Curated New Card & Relic Sets (Depth Without Bloat)

Keep the 5 core cards untouched. Add small themed sets of **2–3 cards/relics at a time**, only when each introduces a new spatial decision:

### Set A — Path & Topology Shaping
- **Turnstile / Bend Post** *(Path special)*: forces an extra tight slowdown when raiders make a 90° turn onto it (`+20%` slow on corners).
- **Stepping Stone** *(Utility/Terrain special)*: bridges a creek **bend** (normally forbidden) or turns a dry tile adjacent to water into a wet splash tile.
- **Waymarker** *(Path special)*: uncaps or refunds 1 skip when placed adjacent to an unlit Landmark, rewarding risky outward snaking.

### Set B — Light & Loop Economy
- **Sconce Chain** *(Lantern special)*: shorter light radius (`-0.5`), longer link reach (`+1.0`)—bridges long gaps without lighting much meadow.
- **Tallow Reserve** *(Relic)*: surviving a night with `0` putOut lanterns grants `+2 Berries` at Dawn.
- **Last Ember** *(Relic)*: spending Berries mid-Night (emergency relight / temporary flare) becomes legal on any putOut Lantern.

### Set C — Deck & Risk Control
- **Courier Post** *(Structure special)*: grants `1 free Pocket` each Day while lit and connected.
- **Overdrawn Ledger** *(Relic)*: `+1` card in the daily queue (`4 → 5`), but draft skips give `+2` instead of `+4`.
- **Thorn Orchard** *(Patch special)*: lower yield (`0` base, `+1` creek/rich), shoots thorns at nearby Crows while lit.

### Unique Card Art Backlog
- Replace reused art on `Barricade` (currently uses bridge art `path.jpg`) and `Bell Post` (`lantern.jpg`) with dedicated illustrations.

---

## 5. Implementation Order & Guardrails

1. **Completed baseline polish:** all 8 map presets on Title, `Day 4` on-board dormant pathhead badge, distinct 3D silhouettes & labels for all 9 special cards, dormant-preserving anti-softlock branches with hover warning.
2. **Next — Map layout parity & Keeper rework:** diagnose `corner_refuge` (`0/8`) / `forked_river` (`1/8`), rework the 4 Keepers so each alters Day 1 decisions (especially Hare), and verify `Keeper spread ≤ 12pp` plus distinct Keeper × Map strengths in `scripts/metrics.ts`.
3. **Next — Built-in Night Modifiers + 1 alternate Boss Arc:** hook `weather` (`fog_bank`, `crow_flock`, `heavy_rain`, etc.) into live combat rules and dawn forecasts; add 1 alternate D5/D9 arc.
4. **Next — Card/Relic Set A + 1–2 new rule-changing maps:** extend `scripts/metrics.ts` with draft pick spread / win-delta before expanding the pool further.
5. **Next — Persistence + Endless + Daily Seed:** save best path, wins by Keeper, and add Endless Nights after Day 9.
