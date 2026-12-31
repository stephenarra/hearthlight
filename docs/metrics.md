# Balance metrics

`npm run balance` runs the bots in [`scripts/weave-bots.mjs`](../scripts/weave-bots.mjs). Each run is played by [`scripts/weave-bot.ts`](../scripts/weave-bot.ts) through the same simulation as the game. How to use the results: [review-method.md](review-method.md).

## The question

Does a run reward looking at the board, or does a habit do just as well? The bots play the same maps in different ways, and we compare how often each way wins.

| Plan | Bot name | What it does |
| --- | --- | --- |
| Planning | `free` | Each day, tries picking up and laying path and placing cards, and keeps the best for tonight and tomorrow |
| Ignoring the map's rule | `blindflip` | Plans as if the map changed no rule |
| Fixed routines | `habit`, `alt`, `third` | Play Lanterns and buildings in a set daily pattern. `habit` also never picks up the path |

The bot file has more plans for single questions, such as ignoring the ground (`noGround`), never picking up the path (`nolift`), covering the most path (`cover`) or using one kind of building (`acornOnly`, `hiveOnly`).

The planning bots play each map three times, making for no relic, Ember Heart or Glowroot, and keep the best run. Set `RELIC=none`, `RELIC=ember` or `RELIC=root` to fix the goal and compare them. The routines light a relic only by chance.

## Reading a report

Each line is one map rule and one plan:

- **Win rate**, overall and for Mole and Boar runs.
- **n**: the number of runs.
- **Board**: average Acorn Towers, Beehives, Lanterns, path length, tiles picked up, brambles and high ground used.
- **Daily cards**: how often each pair was played, where `L` is a Lantern and `B` is a building.

The useful numbers are differences between lines on the same maps:

- **Planning minus the best fixed routine** shows whether planning matters.
- **Planning minus ignoring the rule** shows whether a map rule asks for a different plan.
- **Planning, rule against rule** shows whether maps are about as hard as each other. `WEAVE_FLIP_HEALTH` in [`src/game/weave.ts`](../src/game/weave.ts) sets raider health for each rule.

Errors are listed at the end of the report. A run that failed is left out of the win rates, so don't trust a report with errors.

## The forecast check

Every day, the bot's own plan must equal the game's forecast. After the night, the Fire must have lost exactly what was forecast. If either differs, the run fails. So a report without errors also shows that the forecast told the truth.

## Limits

- Bots cannot judge fun or clarity. They never misread the screen, forget a rule or get bored.
- They know tomorrow's raiders, which the screen does not show.
- They search only a few choices ahead, so a person can find a better plan. A win rate is a floor, not the truth.
- "Fixed routine" means the routines written so far. A better habit could exist. When a real player has a habit, add it as a plan.
- Treat each map as one result. Both raiders on one map are not two independent maps.
- The report gives no confidence interval. Confirm a result on maps not used for tuning before acting on it.
