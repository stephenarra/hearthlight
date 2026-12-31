> This describes the game before path weaving. It is not true of the game today.

# Playable berry-card system: holistic measurement

> [!NOTE]
> **Archived notes** from the legacy `GameSim` / `Short Campaign` build preserved in git tag `archive/legacy-and-prototypes`. Commands like `npm run balance:compare` and files under `balance/` belong to that archived version. For the current **Unfaded Wood** harness, see [`docs/metrics.md`](../metrics.md) and `npm run balance`.

Use the comparison command for tuneable rules. It runs two profiles through the same playable simulator with the same seeds, charters and policies.

```bash
npm run balance:compare
npm run balance:compare -- balance/midgame-pressure.json
npm run balance:compare -- balance/wave-threats.json
npm run balance:compare -- balance/my-change.json
npm run balance:compare -- balance-reports/comparison-EXAMPLE/plan.json
```

The [default plan](../../balance/compare.json) runs the live rules against a 10-berry opening on 12 distinct autumn seeds, four charters and six strategies. Each named seed set lists either explicit `seeds` or a `baseSeed` and `count` (seeds are 7,919 apart). Copy the plan to try another budget, individual building or special prices, training or repair cost, Feast size and victory target, patch income, special-card availability, or wave arrival timing. `midgameSpawnCompressionPercent` compresses the arrival window from night 3 onward in campaign runs and keeps enemy counts and lanes fixed. Every rule can be omitted to use the app default. Use `startingBerries: null` to keep the charter's starting budget. Use subsets of `charters` and `strategies` for faster checks. The current seasons are cosmetic, so running the same seed under multiple seasons repeats its gameplay.

Each run writes a new folder under `balance-reports/` (or the directory supplied with `--out`). `report.md` shows the paired gains and losses, pacing and economy metrics, and splits by seed set, charter, strategy, season and map archetype. `report.json` includes the underlying pairs with per-day metrics, the source commit and whether the checkout had local changes. The resolved `plan.json` can be fed back to the command. Keep the source revision alongside it for an exact repeat. For structural changes such as new wave logic, run the same saved plan at both revisions and compare the reports.

Use `npm test` for fast correctness checks. Run the comparison to review outcome changes on matched maps, then increase both seed sets before choosing balance values. Invalid plans fail immediately. Accounting errors, unfinished simulations, mismatched map archetypes, and divergent runs with identical rules fail the command after it saves the affected cases. Outcome shifts are reported for review. Note what the candidate is meant to improve before reading the run, and confirm that improvement on the second seed set. Use a playtest to check that a decision feels clearer or worth replaying.

## Midgame pressure

Use [the patch-yield comparison](../../balance/midgame-pressure.json) to reproduce the change from two guaranteed berries per patch to one. Light, creek and Riverside bonuses continue to reward site choice. The base Feast victory target drops from 90 to 75 so the harvest route can work with lower income. The first two metrics to check are placed tiles at dusk on day 7 and how often training and a building compete for the same berries on days 4–7.

Day 7 placement counts include the starting structures and paths. The report shows how many runs reach day 7 and gives a separate placement change for pairs where both runs made it that far. Night damage uses Hearth HP before and after combat, with defeats included in the count of nights ending at 30% HP or lower. Check win paths and distinct winning openings alongside these metrics. Higher pressure can narrow the range of viable plans.

## Wave threats

The [wave comparison](../../balance/wave-threats.json) holds the economy, wave rosters, spawn edges, and timing fixed while switching targeting rules. From night 3, Weasel Packs and Two-Side Attacks send their whole roster toward the Hearth. On Lantern Attacks, weasels join stoats at lit lanterns. Crow Flocks move from patch to patch. Each successful raider strips one patch's dawn yield and flies back to its entry edge. Crows without an available patch still head to the Hearth. The forecast draws each group's first path using the same target selection as combat.

Read the matched-night section to see where losses move between the Hearth, lanterns, and patches. Campaign builds and resources can diverge after the first changed wave. The practice runs below compare specific card and site choices starting from a fixed board.

## Replayable practice scenarios

Choose **Practice** from the title screen. Each scenario starts at an authored decision on a seeded board and runs for one or two waves. **Replay Scenario** resets the map, animals, cards, budget, and wave. Practice uses its own setup and does not record campaign progress. The same fixtures run headlessly with:

```bash
npm run balance:compare -- --scenarios
```

The report tries saving, training each animal, and building at specified sites. It holds manual movement and ability input constant, with the usual automatic combat active. It records health, damaged patches, snuffed lanterns, and berries at dusk and dawn. One-wave results show immediate consequences and leave the longer-term value of saving or training open.

- **Crow at the Patch** uses seed 9003 on day one. A Beehive on the north approach kept the starting patch safe and preserved one bonus berry at dawn. Saving and both training branches also kept the Hearth at full health, but the crow damaged the patch.
- **Two Fronts** uses seed 9008 on day four, with north and south entry lanes. Training the Badgers and building at the north approach both kept the Hearth at full health. The trained Badgers ended on 7 HP, compared with 160 HP in the tower branch. The same tower near the Hearth left it on 3 HP, as did saving. Training the Hares lost the wave in this setup.

- **Lantern Raid** uses seed 9024 on day four. Both towers can be played on the north lane. The Acorn Tower kept the lantern lit, while the Beehive and both training purchases lost it.
- **Harvest Raid** uses seed 9034 on day five. Both towers by the patch kept the Hearth at full health. The Beehive saved the harvest and the Acorn Tower lost two berries at dawn.

The maps illustrate why forecast information can matter. They were chosen for distinct outcomes and are not estimates of how often these choices pay off across a run.

### Armor and Attack trials

**Two Fronts · Upgrades** and **Harvest Raid · Upgrades** reuse the opening boards and continue into the next scheduled wave. These two fixtures offer Armor and Attack in place of Training. Both cost four berries. Armor adds 40% base max HP and preserves the squad's missing health. Attack adds 50% basic attack damage. Each squad can take one upgrade and the hand allows one upgrade each day. The normal campaign still offers Training.

The headless report holds posts and ability inputs constant on the opening night. It then runs follow-ups from the surviving board. Hold rings the bell with the same setup. The tower responses place an Acorn Tower at each specified site in turn, spend up to two Repair cards where affordable and useful, and use the specified posts in Harvest Raid. In playable practice the player can freely spend the carried berries and move animals before night two.

On Two Fronts, Attack Hares and the north-lane Acorn Tower both kept the Hearth at 10 HP on the opening night. Attack lost a lantern and left the Badgers on 4 HP. The tower kept the lantern lit and the Badgers ended at 160 HP. On Harvest Raid, the Beehive beside the patch saved the harvest. Armor left the receiving squad with more health, but neither upgrade protected the harvest. No Hold branch survived night two. On Two Fronts, both tower openings survived with the specified response. On Harvest Raid, starting with a Beehive by the patch and building an Acorn Tower at (6, 6) survived at 2 HP. Starting with an Acorn Tower by the patch and building a second one at (7, 6) survived at 1 HP. Moving the second tower one tile changed which opening survived.

## Focused experiments and diagnostics

### Tower reliance over a campaign

Use `balance/acorn-tower-price.json` to compare a three-berry Acorn Tower with a four-berry version, `balance/damage-tower-prices.json` to raise both base towers, and `balance/delayed-towers.json` to defer tower purchases until day four. Each plan uses the same 24 seeds, four charters, and six bot policies. Runs end under the normal campaign rules. The delay is a bot constraint that leaves card draws, prices, and combat intact. It also applies to the Lookout Belfry.

The 576 matched runs per experiment gave 144 wins with the current rules, 103 with the Acorn Tower at four berries, and 98 with both base towers at four. The latter prices reduced maps with at least two winning openings from 31 to 22. Delaying tower purchases had little effect on reaching day four (541 versus 545), but fewer runs reached day seven (331 versus 249) or won (144 versus 103). The delay uncovered 34 wins on pairs where the baseline lost. These counts describe the tested bot policies, which use campaign Training. Armor and Attack are tested in the practice fixtures.

### Opening priorities over a campaign

Run the matched comparisons with:

```bash
npm run balance:compare -- balance/opening-harvest.json
npm run balance:compare -- balance/opening-armor.json
npm run balance:compare -- balance/opening-attack.json
npm run balance:compare -- balance/opening-training-control.json
```

The first three plans use the same four-berry Armor and Attack cards as practice in all profiles. The tower, patch, or upgrade gets the first affordable purchase on days 1–3 when it is available, after any prioritized repair. The bot can still make its ordinary purchases that day and uses its ordinary policy for the remainder of the campaign. A squad can equip only one upgrade. Outside a forced Armor or Attack opening, the bot picks Armor for an eligible squad below 65% HP and Attack otherwise. Tower-first with generic Training is the control for the change to the upgrade system itself.

Each pair shares its seed, charter, season and underlying bot policy. No cards are added to make an opening work. Check the count of days where a priority was played before interpreting the win difference. The outcomes measure the tested spending and placement policies.

Across 480 cases per profile, tower-first won 80 runs with split upgrades, harvest-first won 88, Attack-first won 69, and Armor-first won 49. Each of the four profiles won at least two cases where the other three lost. Harvest-first earned 8.91 berries per opening dawn compared with 7.79 for tower-first. Its net eight additional wins came from a large gain in one seed set and smaller losses in the other three. In pairs where both profiles reached day seven, harvest-first placed 1.43 more tiles than tower-first, Attack-first placed 1.47 fewer and Armor-first placed 1.28 fewer. The squad-first bots spent almost all of their available upgrades in the opening and made no purchases of the other modifier later.

With the same tower priority, generic Training won 121 runs, with 51 gained and 10 lost versus the split cards. It also produced 32 maps with at least two winning openings across tested bots, compared with 19 for the split cards. The control varied the full upgrade rule together. Training can repeat on a squad, heals it fully, and raises both stats at once. Isolating those effects requires a further paired comparison.

### Holistic metrics reports

Run the reproducible headless report:

```bash
npm run metrics:holistic
HOLISTIC_SEEDS=40 HOLISTIC_ABLATIONS=1 npm run metrics:holistic
HOLISTIC_BASE_SEED=50001 HOLISTIC_SEEDS=40 npm run metrics:holistic
```

`HOLISTIC_SEEDS` is the number of distinct seeds, reused across all four charters and six strategies. Default seed count is 20; default base is 9001, with successive seeds 7,919 apart. Redirect output to a file to compare runs over time. The optional ablations compare the same scenarios for three strategies with training removed or +1 berry on each non-path building. Every run instantiates `GameSim` in the actual `berry-cards` mode used by the app; the historical `metrics`, `audit` and `balance:berries` scripts still use their earlier classic or experimental rules and must not be presented as measurements of this mode.

## What is measured

- **Outcomes:** wins and victory paths, losses and unfinished runs, end day, and low-Hearth-HP wins, broken out by strategy and charter. Ending due to the runner's safety limit is reported separately from game over.
- **Pacing and economy:** builds, training, repairs and Feast actions per day; early builds; daily start/end berries; 90th-percentile dusk berries; ending bank; patch count and approximate lit coverage; cards left unaffordable; and the number of repair-needed days that begin with insufficient berries. Gross dawn production and patch light bonus are per played day, including days with no completed dawn. The reported ending building count includes pre-existing placed structures.
- **Choice opportunity:** before each bot action, count distinct affordable and valid action *types* (building types, training, repair, Feast). Report how often at least two types are available, and how often a building and training are both available. Duplicate cards and alternative map positions of the same type count once; training different animals counts as one type. These are mechanical opportunities, not proof the alternatives are equally useful, interesting, or even noticed by a player. The voluntary option to stop is not counted.
- **Behavioral variety:** compare the unordered multiset of played action types over the first three days across bots on the same seed/charter. Report how often they differ, how often their win outcomes differ, and how many seed/charter cells have two or more winning bot strategies. Also report card-use counts and the effective number of action categories (`2^Shannon entropy`); this measures mix, not game quality or independent strategies.
- **Training and price ablations:** report paired wins gained and lost for removing the training option, and for adding 1 berry to each non-path card. The latter modifies card prices in the harness only. Changes also affect the bot's choices and subsequent game state, not just the final outcome.

The five heuristic strategies prioritize balanced play, berry expansion and Feast, tower defense, illumination, or training. A sixth chooses among available actions randomly. All six use the same non-random night ability and boon behavior; the random strategy also chooses random placements. Their placement heuristics, limited look-ahead and willingness to spend are imperfect. They are not human players or optimized agents, and comparing their win rates is not a validated measure of agency or proof of the optimal strategy. Same seed starts from the same setup, but random streams and game states may diverge as decisions differ.

## Interpretation and actual engagement

Choice counts and action diversity are useful diagnostics, not engagement telemetry. This harness does not measure fun, attention, confidence, session length, player intent, or the quality of a decision. A high variety score can mean lots of meaningful approaches or aimless play; an unused card may be irrelevant, unaffordable, or deliberately saved. Days later in a run are survivor-biased: only games that reached those days appear in their averages. Outcomes share seeds across charters and policies, so a 960-run sample with 40 seeds does not contain 960 independent maps.

For a real engagement study, record voluntary playtest observations separately: decision points a player describes as interesting or confusing, perceived ability to recover, the strategies they intended and actually tried, moments they could not act, reasons for quitting, and short post-run ratings for clarity and desire to retry. If interaction timings or analytics are later added, disclose what is collected and keep collection opt-in. There is no player analytics collection in this harness.

## Baseline: 2026-12-28

`HOLISTIC_SEEDS=40 HOLISTIC_ABLATIONS=1 npm run metrics:holistic`, 40 seeds × four charters × five heuristic strategies (800 runs), plus 160 random-choice runs. The build/train/other choice breakdown and distinct-winning-opening count were added in a follow-up run with the same seeds and unchanged rules. “Smart” below means the five named heuristics, not a claim that they are optimal.

| Strategy | Wins | Builds/day | Training/day | Avg dusk berries |
| --- | ---: | ---: | ---: | ---: |
| Balanced | 77/160 (48.1%) | 3.24 | 0.75 | 16.5 |
| Expand / Feast | 47/160 (29.4%) | 2.44 | 0.65 | 3.3 |
| Defend | 63/160 (39.4%) | 2.75 | 0.62 | 8.9 |
| Light | 71/160 (44.4%) | 2.90 | 0.80 | 13.7 |
| Training-first | 51/160 (31.9%) | 2.68 | 0.88 | 13.4 |
| Random daytime choices | 48/160 (30.0%) | 3.04 | 0.67 | 3.6 |

The heuristic bots built 3.61 structures on average on day one, versus the previous system's hard maximum of two. They used Training on 99% of their day-one turns. They averaged about 2.15 to 3.29 builds per day thereafter, among runs reaching each day. This supports the player's observation that the new rules permit much faster building; whether that is desirable requires playtesting.

At decision points, the balanced bot had at least two mechanically distinct affordable types 86.7% of the time and could afford both training and a building 72.7% of the time. When both were available it chose training 818 times, a building 2,337 times, and another action or stop 1,470 times. These counts are repeated decision points within games, not independent player decisions or a measure of meaningful choice. In 152 of 160 seed/charter cells, the five named strategies produced different first-three-day action compositions; 68 cells had at least two *different winning* early compositions. This suggests routes worth investigating, not that all are distinct or equally viable for humans. Random daytime play outperformed the expansion policy in aggregate, so the agents' priorities need work before their win rates can establish an agency target.

Average dusk berries among the 222 of 800 heuristic runs that reached day ten were 81.5; all heuristic runs' end-bank median/90th percentile were 13/129. Late-day averages are survivor-biased, but the upper end warrants investigating economy snowball and the 0.99 training/day opening. The actual game allows repeated same-day repairs while the Hearth remains damaged; the balanced bot repaired more than once on 281/1,160 days. The earlier berry-card prototype limited repair to once daily, so its results should not be treated as an exact balance forecast for the live version.

Across three named strategies and the same 480 seed/charter/strategy scenarios, removing training changed wins from 187 to 104: 23 variants won where the original lost, and 106 lost where the original won. Raising every non-path building cost by one changed wins from 187 to 101: 15 gained and 101 lost, with builds falling to 2.26/day. These are policy-sensitive, combined downstream effects; they argue against assuming a blanket price increase is safe, not against testing specific costs or income changes.

The pooled charter results ranged from 47/200 wins for Foragers to 92/200 for Hearthwardens. Different strategies and the same 40 maps contribute to those totals; investigate the causes with more seeds and player data before interpreting it as a stable charter ranking. The five building-card types all appeared (effective aggregate card-type count 4.74/5), but that metric ignores draw frequency and usefulness.

Candidate follow-up experiments: cap or diminish *income growth* rather than add a universal card surcharge; test a less automatic first training decision; clarify whether repeated repair is intended; and improve Feast and map-placement policies. Compare them with paired seeds before changing the playable balance. See [playtest-notes-template.md](../playtest-notes-template.md) for recording human observations without automatic analytics.

## Special-card experiment

`HOLISTIC_SPECIAL_ABLATIONS=1 HOLISTIC_SEEDS=20 npm run metrics:holistic` compares the playable special-card system with no special cards across three strategies and 240 matched scenarios. Choices occur after nights 2 and 5; each chosen card appears in the next hand and subsequently has a 45% chance of replacing one regular draw. A lantern is guaranteed after two consecutive hands without one. This changes draw rules relative to the earlier baseline, so compare using the paired control rather than the previous snapshot.

With specials, 87/240 scenarios won versus 84/240 without: 23 wins were gained and 20 lost. Across all five heuristic policies, Beacon was selected 264 times and played in 220 of those runs, Riverside 223/185, and Lookout 160/121. Riverside generated 942 additional berries and Lookout made 11,990 boosted shots across the relevant selected runs. Beacon recorded zero *additional landmark links at placement*; this narrow diagnostic does not capture its other light coverage or later effects. When a special and another action were both affordable, the bots chose the special 863 of 2,744 opportunities.

Forcing each first selection gave 76/240 wins for Beacon, 81/240 for Riverside and 104/240 for Lookout. These are not isolated card-strength estimates: strategies, the second choice, placement, and later game state differ. The bots have simple placement and scoring heuristics and the sample uses 20 shared seeds. Treat the strong Lookout result and weak Beacon diagnostic as reasons for playtesting and further ablations, not balance verdicts. The system does not measure actual player enjoyment or attention.

## Opening budget and map replay

`HOLISTIC_OPENING_ABLATION=1 HOLISTIC_SEEDS=40 npm run metrics:holistic` pairs the 10- and 12-berry openings on 40 autumn seeds, four charters and five heuristic policies. The game offers both budgets on the same seed in the in-game menu and on the results screen. Ordinary runs start at 12. The comparison keeps opening hands, special cards and dawn income rules fixed.

| Starting berries | Day-one buildings | Day-one training | Runs with a day-one budget conflict | Wins |
| --- | ---: | ---: | ---: | ---: |
| 12 | 3.61 | 792/800 | 32/800 | 324/800 |
| 10 | 2.92 | 784/800 | 212/800 | 269/800 |

A budget conflict counts when training and a legal non-path building are affordable individually, but their combined price exceeds the current bank. Legal placement is a proxy for a useful building. Multiple steps of a run can expose the same conflict. At 10 berries, bots chose training at 196 of 228 conflict points and the competing building at 16. The other 16 were resolved by different actions or stopping. The smaller budget gained 51 paired wins and lost 106.

For three eligible balanced-policy seeds per charter at 10 berries, the harness replays the first day-one conflict twice. It forces training or the highest-scored competing building at that point and resumes the same policy afterward. All 12 pairs reached both dawns. Training averaged 6.75 Hearth HP after night two and won 2/12. Building averaged 8.83 HP and won 5/12. Both averaged 2.33 lit landmarks and 15.67 berries earned at the second dawn. These are selected conflict cases from one policy. They give us specific maps to inspect for possible training bias.

Gridpop’s use of spatial synergies and varied rewards is a reference for terrain-dependent cards. Subset’s attack telegraphs suggest testing whether the existing wave preview gives players enough information to change their spending. Mega Crit’s use of offers, selections and qualitative feedback gives us a model for studying cards once people have played both budgets. The research on procedural personas supports using different bot objectives to explore outcomes, and the player motivation research suggests asking about perceived choice and understanding during human playtests. [Isle of Arrows](https://gridpop.co/isle/) · [Into the Breach](https://subsetgames.com/itb.html) · [Mega Crit’s balance talk](https://www.gdcvault.com/play/1025731) · [Procedural personas](https://arxiv.org/abs/1802.06881) · [Player motivation study](https://doi.org/10.1007/s11031-006-9051-8)

## Using the wave forecast to spend berries

`HOLISTIC_FORECAST_ABLATION=1 HOLISTIC_SEEDS=40 npm run metrics:holistic` tests 160 paired balanced-policy openings at 10 berries across 40 autumn seeds and four charters. When training and a tower compete for the same berries on day one and the baseline would train, the variant looks for a lit tower placement in range of the projected routes. It scores those spots by enemy count, giving Acorn Towers extra weight for ground raiders and Beehives extra weight for crows. The rest of the run uses the same policy.

The variant chose a tower in 84 of 160 pairs. In those 84, both branches reached the second dawn. Average Hearth HP was 9.46 with the forecast placement and 8.93 with the baseline. The branches won 33 and 28 runs respectively, with 15 wins gained and 10 lost. Across all 160 pairs, wins were 60 versus 55. The intervention changes both what the bot buys and where it builds. It shows that the wave information can change outcomes and leaves player enjoyment and the effect of each component open.

In the game, **Dusk forecast** shows current entry lanes and first targets. A selected tower marks powered placement tiles that reach at least one projected route. Select an animal to see its exact HP and damage after training. Use the [playtest notes](../playtest-notes-template.md) to capture whether the forecast gives players a reason to change their spending or replay with a different plan.

### Purchase versus placement

The same command now runs a third branch. It buys the same tower as the forecast branch at the same decision, then uses the regular placement heuristic. Both tower branches consume the same placement jitter at that decision. The difference between those two branches starts at the placement; their later states and actions can diverge. Buying the tower changed 84 of 160 openings, and the two tower branches used different sites in 80 of those 84.

| Opening choice | Hearth HP after night one | Hearth HP after night two | Wins in the 84 affected scenarios |
| --- | ---: | ---: | ---: |
| Training | 9.64 | 8.93 | 28 |
| Same tower, regular site | 9.82 | 9.71 | 33 |
| Same tower, forecast site | 9.64 | 9.51 | 35 |

The forecast site gained 13 wins and lost 11 against the regular site. Buying the tower produced the clearer early Hearth HP improvement in this sample. The site comparison gives mixed results. A route touching the attack radius says little about how long a raider stays in range or whether an animal will intercept it first, so the placement markers describe coverage only.

The forecast also shows routes near each animal's current post. It distinguishes direct attack range from nearby ground patrol routes. The patrol indicator uses distance from the post and does not predict whether the animal can reach a particular raider through the terrain. Select an animal from the forecast to inspect or move it, then decide whether to spend on training.

### Is the post worth moving before spending?

Run `npm run metrics:holistic:posts` for day one and `HOLISTIC_POST_PHASE=multi_lane npm run metrics:holistic:posts` for waves with multiple entry lanes on days 2–4. Add `HOLISTIC_BASE_SEED=50001` for the second set of maps. Each run uses the balanced policy at 10 starting berries, with 40 seeds and four charters.

The harness waits until the ordinary policy would train and a currently lit tower could reach a route, but the bank cannot pay for both. It tests three ways to finish the day from that point: train, buy the tower at its usual site, or save the remaining berries. Each gets a control with the existing posts and a branch with one planned move. The move is chosen from the common board before spending, based on improving the squad's projected attack opportunities along the approach. It favors nearby, lit posts and does not try to predict intercepts or adapt again the following night. Each pair uses the same purchases, tower site and closing bank.

Across the two seed sets, 152 of 320 opening scenarios reached the fork. In the 147 where all branches reached both dawns, keeping the posts gave a tie for best Hearth HP at the second dawn in 140 cases. The route-based move reached full Hearth HP after the first night in this matched group, but it hurt second-night HP more often than it helped for each spending choice:

| Purchase after the fork | Move helped second-night Hearth HP | Move hurt second-night Hearth HP |
| --- | ---: | ---: |
| Train | 8 | 39 |
| Buy a tower | 8 | 34 |
| Save berries | 7 | 40 |

Later waves gave 37 eligible forks across both seed sets. A move was available in 35, and only 15 reached two dawns in every branch. With posts held, buying a tower was uniquely best on second-night Hearth HP in six, training in one, and eight tied. This matched subset contained ground-only waves. For all 35 cases with a move available, the two-dawn survival counts with the existing posts versus the move were 23/27 for training, 22/23 for the tower, and 19/23 for saving. Those counts are outcomes of this policy and this forced spending choice, not a ranking of player strategies.

Keep the current rules for the next human test. Day one can teach the controls and berry trade-off. Later forecast forks are a better place to ask whether players see competing plans and whether a post that pays off tonight remains useful the next night.
