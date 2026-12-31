> This describes the game before path weaving. It is not true of the game today.

# Clarity and Pacing

Design decisions from LLM playtests and paired bot experiments. Tuning values live in [`src/game/rules.ts`](../../src/game/rules.ts).

## Teach the core loop in play

The loop is: lengthen a path, light it, and put towers beside it.

- Card text says why a card matters. The Path card explains that longer paths buy time, and the Lantern card explains that towers only hit raiders in light.
- Hovering a tower, Lantern, or path spot marks the path tiles towers would cover. The best tower spots get a check mark.
- Short tips in [`src/ui/tips.ts`](../../src/ui/tips.ts) appear when relevant. They can be dismissed and stop after the first win.
- Fire health and berries are labeled. Facts that only lived in tooltips, such as unplayed cards returning to the deck, are on screen.

## Fewer systems on Day 1

- The run rule is chosen on Day 2, for every run, so bots, replays, and the UI share one flow. The first draft moves to after Night 2 to keep one big choice per morning.
- Day 1 always deals an Acorn Tower, since there is no rule helping yet.
- Redraw appears on Day 3, and the numbered path buttons only appear while redrawing. Keeping a card appears on Day 2.
- Light links are highlighted while a Lantern is being placed or moved, so there is no separate loop view to learn.
- Paths are labeled on the map. Rule cards end with a plain suggestion.

## Smoother mid-run

- The next boss, its likely paths, and its damage are shown two days ahead.
- Surviving the mid-run boss restores Fire health. Each Twin Raccoon hits for less. Nights 5 and 6 have slightly fewer raiders.
- A per-night damage cap was tested and left out. It added a rule players would have to learn, and the other changes already removed the Night 5–6 spike.

## Only paths and buildings

- Every card is a Path or a building. There are no one-use cards, and nothing is held outside the deck.
- Drafts offer special buildings and relics. A special building takes the place of a plain one in the deck.
- Nights have no weather or modifiers. Variety comes from the maps, run rules, run raider, and bosses.

## Rules and raiders

- Every run rule has a gain and a cost. The cost weakens plain Acorn Towers on a long winding path, so the rule asks for a different plan.
- After its first night, the run raider takes a fixed share of the Weasels' threat, so it is the main ground threat to plan for.
- A draft card only gives a reason for being offered when it matches one.
- The reason names something real, such as "Works with your 3 Acorn Towers". `RUN_DRAFT_WORKS_WITH` lists what each option acts on. When nothing on the board or in the rule matches, the card shows no reason.
- Every run is offered a Rare by the third draft (`RUN_DRAFT_RARE_BY_DAY`).

## Goals and near misses

- While a Lantern is in hand, unlit Landmarks show what they give. The labels are hidden the rest of the time.
- After a loss, the results say how much health a boss had left and how the run compares with earlier tries on that map. Both are the real numbers, shown whether or not it was close.

## Path direction

- Bot tests found that path length matters far more than direction. Slowing raiders in light did not change that, so no new rule was added.
- The coverage preview and the boss forecast make the existing consequences of direction visible.

## Extra plays

- Costs are unchanged. The button is labeled "Buy +1", is highlighted when affordable with no plays left, and is explained in a tip and the guide.

## Naming

- Enemy names, damage, and descriptions come from `getEnemyName`, `getEnemyFireDamage`, and `getEnemyBlurb`.
