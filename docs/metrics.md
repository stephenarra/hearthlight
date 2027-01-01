# Balance metrics

`npm run balance` runs the bots in [`scripts/balance.mjs`](../scripts/balance.mjs). Each run is played by [`scripts/bot.ts`](../scripts/bot.ts) through the same simulation as the game. How to use the results: [review-method.md](review-method.md).

## The question

Does a run reward looking at the board, or does a habit do just as well? The bots play the same maps in different ways, and we compare how often each way wins.

| Plan | Bot name | What it does |
| --- | --- | --- |
| Planning | `free` | Each day, tries picking up and laying path and placing cards, and keeps the best for tonight and tomorrow |
| Ignoring the modifier | `blindModifier` | Plans as if the run used standard rules |
| Ignoring the Pale Stag's rule | `blindstag` | Plans as if the Pale Stag were only tough |
| Ignoring the Root Brute's rule | `blindbrute` | Plans as if the Root Brute kept to the path |
| Ignoring the relic | `blindrelic` | Wakes a relic, but plans as if it did nothing |
| Fixed routines | `habit`, `alt`, `third` | Play Lanterns and buildings in a set daily pattern. `habit` also never picks up the path |

The bot file has more plans for single questions, such as ignoring the ground (`noGround`), never picking up the path (`nolift`), covering the most path (`cover`) or using one kind of building (`acornOnly`, `hiveOnly`).

The planning bots play each map three times, making for no relic, Ember Heart or Glowroot, and keep the best run. Set `RELIC=none`, `RELIC=ember` or `RELIC=root` to fix the goal and compare them. The routines light a relic only by chance.

## Reading a report

Each line is one modifier and one plan:

- **Win rate**, overall and for Mole and Boar runs.
- **n**: the number of runs.
- **Board**: average Acorn Towers, Beehives, Lanterns, path length, tiles picked up, brambles and high ground used.
- **Daily cards**: how often each pair was played, where `L` is a Lantern and `B` is a building.

The useful numbers are differences between lines on the same maps:

- **Planning minus the best fixed routine** shows whether planning matters.
- **Planning minus ignoring the modifier** shows whether a modifier asks for a different plan.
- **Planning, modifier against modifier** shows whether modifiers are about as hard as each other. `MODIFIER_HEALTH` in [`src/game/rules.ts`](../src/game/rules.ts) sets raider health for each modifier.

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

## Exported runs

**Export** in the game saves the last 20 runs on that device. `npm run replay -- <file>` plays them back and prints the notes below.

Each run holds the moves that were kept, plus notes that still make sense when the rules have changed ([`src/game/dayFacts.ts`](../src/game/dayFacts.ts)):

- **The run** (`info`): which run this is on the device, how the map was picked, its modifier, raider and ground, and the build.
- **Each day** (`facts`): undos, refused clicks by reason, how often the player checked the forecast or a raider's hits, and the village at nightfall.
- **Each night** (`facts[].night`): what the forecast said the Fire would lose, what it lost, and who got through. A forecast above the real loss on the last night is normal: the run stops when the Fire goes out.
- **Runs left unfinished** are kept too, marked `left`, when the player starts another run. A run that was only opened, with no moves, is not kept.

The file also holds one **visit**: load time, picture quality, lost graphics and errors on that device, for the visit when the file was saved.

Only `random` and `new` runs are on maps the player didn't choose. Use those to compare modifiers.

**Replaying old runs.** Opening or building the game keeps a copy of the rules in `balance-reports/rules-copies` on that computer, named after the build. Replay uses the copy a run was played on. If there is none, it makes one from the build's git commit. A build name ending in `+` had uncommitted changes, so that isn't possible; replay then uses today's rules and says so.

## Play data from the live game

The live game sends the same runs and visits to [`worker/index.ts`](../worker/index.ts), which keeps them in a Cloudflare D1 database: one row per visit and one per run. Format: [`src/playDataFormat.ts`](../src/playDataFormat.ts). Tables: [`migrations/`](../migrations).

- **When:** when a run starts, after each night, at the end, and when the player leaves the page. Each message holds the whole run so far and replaces the last one, so a run that stops partway was left there.
- **Unlike exports,** it includes runs with no moves and visits where no run was started.
- **Who is left out:** only the live address sends, so development, previews and playtests never do. Open the live game once with `?me=1` on each of your own devices: those rows say `owner` instead of `player`. `?me=0` undoes it.
- **Privacy:** no name, account, IP address or lasting player ID is stored. A run knows its number on that device, not whose device it is. The title says so until the first run, nothing is sent before that run starts or the player leaves, and the game menu has an off switch. Browsers with Global Privacy Control start with it off. Keep `observability` off in `wrangler.jsonc`, since request logs hold IP addresses.
- **Deleted when old:** once a day the Worker deletes rows not updated for `KEEP_DAYS`. Downloads on your computer are yours to delete.
- **Limited space:** once play data reaches the cap in the `storage` table, nothing new is saved until old rows go. `npm run players` warns you before that. The game isn't affected.
- **Anyone can send fake data** to a public address. Check a surprising run with `npm run players -- --run <id>`: a made-up one rarely plays back. A replay only uses rules this computer built itself or a commit on `main`, since a fake run can name a stranger's commit.

After adding a file to `migrations/`, run `npx wrangler d1 migrations apply unfaded-wood --remote` before deploying.

## The players report

`npm run players` downloads the play data and prints what real players do, beside the bots. It needs `npx wrangler login` once. Options are at the top of [`scripts/players.mjs`](../scripts/players.mjs): a start date, your own runs, exported files, or one run replayed night by night.

| Section | If it looks bad |
| --- | --- |
| Does it load and run well? | Fix this first. It skews everything below |
| Do new players get going? | Work on the title and Day 1 |
| Which rule confuses people? | Reword that tip, or change the rule |
| Do they use the forecast? | Make the forecast clearer |
| Where do runs end? | Losing is fine. Many leaving on one day points to boredom or confusion |
| Do players change plans? | Turn the common habit into a bot plan |
| Are maps equally hard? | Adjust `MODIFIER_HEALTH`, once the ranges stop overlapping |
| Do they want another go? | Work on the end screen and on variety |

How to read it:

- **Under about 30 visits,** ignore the percentages and replay the runs listed at the end.
- **Plans and win rates** use only the newest rules that players have. The bot lines need `npm run balance` on those same rules.
- **Wins** count finished runs on random maps, without retries. Bots never stop early, and a player who was losing might, so players look a little better than they are.
- **The ranges** treat every run as separate. A few people playing a lot makes them too narrow.
- **It can't show fun.** It says where to look when watching someone play.
