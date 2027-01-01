# How we review and tune the game

A repeatable way to answer three questions: **does each run ask for a different plan, is the game clear, and does every part earn its place?** Follow it after any change to rules, cards, raiders, maps or the day screen.

What each metric means, and how far to trust it: [metrics.md](metrics.md). Past decisions: the log at the end of this file.

## The questions and their evidence

| Question | Evidence | Goal |
| --- | --- | --- |
| Must the player plan? | **Adaptation gap**: the planning bot minus the best fixed daily routine | About +15 points |
| Does a map rule change the plan? | The planning bot against the same bot ignoring the rule | Ignoring it clearly loses |
| Are maps about as hard as each other? | Planning bot's win rate for each map rule and menu map | Close together |
| Does each system earn its place? | Switch it off and compare (step 3) | See step 3 |
| Is it clear to a new player? | `npm run playtest:clarity` and watching a person | Can say the goal, the threat and their next step |
| Does it hold up with people? | Exported runs, `npm run replay -- <file>` | Players change plans between runs |

Overall win rate is a warning light, not a goal. Above 75% or below 25%, the gaps shrink and stop meaning much.

## The steps

1. **Play it and look at it.** Play a fresh Day-1 run. Take screenshots of Day 1, Day 9, a phone and a night. Write down what you had to read twice.
2. **Measure before changing anything.** `npm run balance`. Save the output and note which code it ran on.
3. **List every system and control, then cut.** For each one, record what the player must learn, what it adds to the screen, and what happens without it: switch it off in a private copy, or give the bot a plan that ignores it.
4. **Write down the prediction.** Say which number should move, by about how much, and what result would make you drop the idea.
5. **Change one thing at a time.** Use a private copy of the project when others are editing.
6. **Tune on some maps, judge on others.** Try few versions and count them. Use a few maps to discard bad ideas, never to confirm good ones.
7. **Confirm on maps nobody has used** (a new map offset), using more maps.
8. **Check clarity.** Run the clarity playtest in both styles (`jumper`, `reader`), then ask a person.
9. **Finish.** `npm test`, `npm run build`, one real run in the browser. Add a line to the decision log.

## Deciding whether to keep a system

The core loop is: **weave the path past your buildings, light it, and plan for this run's ground and raider.** Every base rule fits in one sentence, and a map rule changes exactly one of them. Ask of each system:

1. Does it change *where* the player lays path, Lanterns or buildings?
2. Does a different map, rule or raider change the right way to use it?
3. Could a new player explain it after one use?
4. Does it need its own area, counter, mode or exception on screen?

| Answers | Do |
| --- | --- |
| Yes to 1 and 2 | Keep, and make it clearer |
| Yes to 1 or 2, but it needs its own controls | Fold it into something already on screen |
| No to 1 and 2 | Cut |

How to read the on/off test:

- **Nothing changes without it:** the bots don't need it. Check whether bots can use it at all before cutting.
- **Every plan gets worse by the same amount:** it is only extra power. Cut it and rebalance.
- **The adaptation gap shrinks without it:** it is doing its job. Keep it.
- **The adaptation gap grows without it:** it helps the player who never adapts. Change or cut it.

Bots never undo, never get confused and know tomorrow's raiders. For what people notice and understand, only people can answer.

## Measuring fairly

- Compare the same maps, rules and raiders on both sides.
- Treat each **map** as one result. Forty runs on two maps are two results.
- Pick the best plan on one set of maps and compare it on another. Otherwise luck looks like skill.
- Write the bot plans first, then tune the game. Never improve a bot to make a gap look better.
- Compare against the *strongest* simple plan, not a weak one.
- If the interval includes zero, say "can't tell".
- The bots build the game code once, when they start. Note which code that was, and don't compare runs across different code without saying so.
- Bots show which plans *can* win. They don't show what is fun, clear or noticed.

## Watching a person play

Say only "Try this game a friend made". Don't help for ten minutes. Then ask:

1. What are you trying to do?
2. What will happen tonight, and where?
3. What on this screen haven't you used? Why?
4. What would you do differently next time?

Use **Export** at the end of the run and keep the file with your notes. An export only replays on the rules version that made it. [Notes template](playtest-notes-template.md).

## Working with several agents

- Give each agent its own files. Two agents must not edit the same file.
- Tell them not to use `git stash`, `checkout`, `reset`, `restore` or `clean` in a shared folder.
- Save a patch of the current state first.
- Freeze `src/game` while anyone is measuring.
- The agent that builds a change shouldn't be the only one to judge it. Rerun the headline number yourself.

## Mistakes we already made

- **A test that left dead cards in the hand** made Tactics look like they added 11 points. Taking them out properly raised the win rate. When you remove something, remove everything it leaves behind.
- **A headline that compared the best plan with itself** reported "nothing gained". Check that the two sides can differ.
- **An old draft value table** steered the bots after the cards had changed. Rebuild any table the bots lean on after card changes.
- **Never testing how the player really plays.** No bot stacked Acorn Towers, so the metrics looked healthy while the owner's usual plan still won easily. Turn each real player's habit into a bot plan.
- **Fixing a problem by adding a system.** The Pouch fixed dead cards in the deck, and became one more thing to manage. Try removing first.

- **A bot guessed which crossing raiders would use** and stood on the wrong one, so terrain looked worthless. Make bots read what the player sees, and test a new piece alone before judging it in whole runs.

## Decision log

Newest first. Include ideas that failed.

| Date | Decision | Evidence | Would change our mind |
| --- | --- | --- | --- |
| 2026-12-31 | Looks only: the Ember Heart is a broken stump full of coals, string-light beads are amber dots by day, and 21 unused 3D models no longer ship | The old Ember Heart looked like a squid and the beads like rings. Checked in screenshots by day and at night | People take the Ember Heart for a second Fire to defend |
| 2026-12-31 | Looks only: river and ledges are now painted the same way as the meadow and road, pines and brambles have fewer, broader dabs, and the road is clear. Moles' tunnels are shown by one heap where they come up, not a heap on every tile. The pen hills and paths drawn past the board are gone | The owner saw odd clumps on the road and asked for a more consistent style. The style is written down in `style.md`. Checked in screenshots by day, at night and on a win | People don't understand that buildings can't hit Moles before the heap |
| 2026-12-31 | Looks only: the 3D trees, stones, logs and fences round the map are now flat misty watercolour trees, brambles are about a quarter smaller, and the painted border is gone from the title page | The owner liked the trees faded and asked for something more abstract and mysterious, smaller brambles, and no border. Checked in screenshots by day, at night, on a win, and on the title on desktop and phone | People can't tell which tiles brambles fill, or the trees draw the eye from the board |
| 2026-12-31 | Looks only: by day the woods and unlit ground fade to faint pencil, the Fire is a log campfire instead of a burning stump, and stray lit leaves no longer show in the night woods. The win page's painting no longer covers the stats on phones | The owner's eye went to the dark woods, not the colour, and they did not like the burning trunk. Checked in screenshots by day, at night, on the title and on two phone sizes | People can't see ledges, brambles or the edge of the map by day |
| 2026-12-31 | Built: two relics on the map (Ember Heart, Glowroot), the Fire in a great tree's stump, raiders with a fifth more health from Day 4, no forecast tags on the map, no light string to the Fire. Light Loops and the other old systems are gone from the code | 1,536 bot runs, every forecast matched its night. Planning wins 92% with no map rule, 89% Night Bees, 98% Thorn Trail; the best fixed routine 59%, 66% and 70%; one Lantern and one building a day 13-36%. Ignoring the map rule drops planning to 45% (Bees) and 65% (Thorn). Removing the old systems changed none of 336 recorded runs. A test found 8 maps in 3,000 with no relics; fixed. Thorn Trail is now the easiest map rule. Not tried with people | People head for the same relic every run, don't notice relics, or miss the tags |
| 2026-12-31 | Removed the code of the game before path weaving. Play is unchanged | 336 recorded runs replay identically; before and after screenshots match | A saved run that no longer loads, or something on screen that went missing |
| 2026-12-31 | Relics should be places on the map, not a card pick: two stand in the dark from Day 1 and one wakes when light reaches it. Start with Glowing Thorns and Hot Lanterns. Not built yet | 144 boards, two difficulties (`balance-reports/site-test-2026-12-31`): no relic 45% wins, Glowing Thorns about 59%, Hot Lanterns about 61%. Buildings end 2.9 tiles from the Fire instead of 2.1 with Glowing Thorns. Choosing for the board gives up to 12-13 points over always taking the same one (8 as a card pick), and going for neither is best on about 1 board in 8. Far Lanterns and moving buildings don't repay the trip | People head for the same relic every run, or don't notice them on the map |
| 2026-12-31 | Path weaving is now the main game, on the `path-weaving` branch. Old systems are unreachable but not deleted yet | 139 tests, type check and build pass; bots play every map rule with the forecast matching each night; two maps looked at in the real screen | The owner finds it worse to play than the tagged game `archive/before-path-weaving` |
| 2026-12-31 | Relics can come back as one pick after Night 5 that breaks a rule. Best so far: Glowing Thorns (brambles light the tiles beside them) and Hot Lanterns (Lanterns also hit). Far Lanterns (place them anywhere) is a maybe. Nothing built yet | Forked runs on 192 new boards, two difficulties (`balance-reports/relic-test-2026-12-31`): no relic 41% wins, Glowing Thorns 60% (37% if you play as before), Hot Lanterns 65% (49%), Far Lanterns 51%. Choosing between the first two by board gives at most 8 points over always taking the stronger. Dropped: build anywhere 96% (too strong), third-in-a-row doubles (free power), same-kind streaks (95% on Night Bees, a trap elsewhere), Loose Stones, Climbing Rope and moving buildings (little change to the plan) | People always take the same one, or can't say why they picked it |
| 2026-12-31 | Path-weaving copy, ready for a first playtest: Goat Path parked, Stone Ledges plays the base rules, tips and the rule panel state rules without giving the plan, and "stopped" labels no longer cover each other | Goat Path: planning around it beat ignoring it by only 11 points (64 runs each); raiders on ledges visible in the dark, with or without the extra reach, gave 6 to 13 | A version where ignoring it clearly loses |
| 2026-12-31 | Failed with bots: rules to pull buildings away from the Fire (`balance-reports/spread-test-2026-12-31`). Lanterns anywhere, no buildings side by side, none beside the Fire | Buildings average 2.3 tiles from the Fire today. Lanterns anywhere: 2.5 to 2.8. With no side-by-side buildings as well: about 3, but planning beats the best routine by 9 points instead of 38 (56 runs each). None beside the Fire: 3.3, at a much lower raider health, with boards about as alike as before | Players' boards crowding the Fire and feeling the same |
| 2026-12-31 | Path-weaving copy: built the smaller base and one rule flip per map, waiting on a playtest. No berries, darkened ground or bonus beside high ground. Menu maps: Bramble Hollow (no flip), Stone Ledges (Goat Path), Thorny Delta (Thorn Trail), High Clearing (Night Bees). Each flip has its own raider health | Bots in the final build, 64 unseen runs per row. Planner: no flip 91%, Night Bees 86%, Thorn Trail 95%, Goat Path 86%. Ignoring the flip: 36%, 59%, 77%. One Lantern and one building a day without moving the path: 31%, 64%, 14%, 39%. On the four menu maps themselves, ignoring the flip can still win | The owner building the same way on every map |
| 2026-12-31 | Tested with bots only, not built: **smaller base rules** for the path-weaving copy. No berry costs, ground no longer goes dark where raiders fall, no +15 beside high ground (`balance-reports/rules-test-2026-12-31`) | Raider health set so each version is about equally hard. Two sets of 48 unseen maps, both raiders. Planner minus the best fixed daily routine: today +21 and +31, trimmed +20 and +31. Knowing the ground: +23 today, +20 and +26 trimmed. Costs: the planner plays two buildings on about 60% of days, up from 40%, and almost never two Lanterns; Mole and Boar boards share about 80% of building spots, up from 70% | Playing two buildings every day without thinking |
| 2026-12-31 | Tested with bots only, not built: **rule flips** on the smaller base. Passed: Night Bees (Beehives only sting in the dark), Thorn Trail (lifted path becomes brambles, and the lifted tile is not returned), Goat Path (path climbs high ground, buildings can't, buildings reach 1 farther to hit raiders up there) | Wins knowing the flip against ignoring it: Night Bees 65% v 21% (96 runs), Thorn Trail 68% v 27%, Goat Path 79% v 68% (192 runs each). Same map, building spots shared with the unflipped game: 61%, 71%, 72%, against 91% when only raider health changes. All three pairs also work. Fair raider health differs a lot (×1.08 to ×1.75), so each flip needs its own | A person not noticing the flip, or building the same way under it |
| 2026-12-31 | Failed with bots: Embers (raiders light ground where they fall, Lanterns burn out after two nights); Thorn Trail when lifted tiles are returned | Embers: ignoring it wins about as often in all four versions (gaps of 1 to 6 points), since light spreads by itself, and Lanterns drop from 2.3 to under 1 a run. Thorn Trail with tiles returned: lifting three tiles every day beats planning, 78% v 64% | A version where the player steers where light goes |
| 2026-12-31 | Built in the copy, waiting on a playtest: darkness lasts one night, with nothing to clear (`balance-reports/weave-prototype`, port 5194). Kept 12×12, since 10×10 did not help. Fire light cut from 2.3 to 1.6 tiles so Lanterns matter; raider health ×1.15; 3 berries each dawn. The board is drawn as a painting on a sheet of paper | Bots, 96 maps: planner 84, plans only for tonight 70, never picks up the path 56, covers the most path 22, ignores darkness 14, no Lanterns 0, one kind of tower 0. Lanterns placed rose from 1.2 to 2.7 a run | A playtest where darkness is still confusing, or the same layout wins every map |
| 2026-12-31 | Path weaving: keep the path, rethink darkness (proposed, not built) | First playtest (seed 214304, lost Day 5): towers spread out and it felt different, but the player didn't know how to answer darkness, never picked up the path end, and got no damage from the last 6 path tiles. Bots, 96 maps. Relighting owned Lanterns: planner 86, but the recipe "relight at 2+ dark tiles" 84, so it is a chore. Dark ground that lasts one night with no clearing (3 berries at dawn, 10×10 map, raider health ×1.15): planner 72 (deeper search 82), no look at tomorrow 54, ignores darkness 45, covers the most path 25. Lanterns drop to about 1 a run and need a new reason to exist | A playtest where one-night darkness is ignored, or feels random |
| 2026-12-31 | Built as a separate copy, waiting on a playtest: path weaving, with a switch for darkness (`balance-reports/weave-prototype`, port 5194). Lantern, Acorn Tower and Beehive only; one path; no Crows, relics, run rules or Loops | Bots in the real sim, 96 maps, darkness on: planner 68% wins (85% looking harder), today's "cover the most path" plan 11%, one kind of tower 0-1%, relight at once 54%, wait for 3+ dark tiles 31%, never relight 0%. Darkness off is much easier: 98% planner, 69% cover | The owner playing it: can they predict hits, does the path feel like the main decision, does darkness feel like a puzzle or a chore |
| 2026-12-31 | Proposed, not built: close the loop. Added to the path-weaving rules: the path goes dark where raiders fall, and a new Lantern clears the darkness in reach and pays a berry per tile. Would replace Berry Patches | Simplified model (`balance-reports/core-depth-test/loop.mjs`, 8 maps, harder setting, no Crows or bosses). Relight at once: 0/8 wins. Wait for 3+ dark tiles: 6/8. Decide each time: 6/8. Never relight: 0/8, but that bot also ends up with no Lanterns, so it is weak evidence. The path got boxed in for 4-12 of 27 tiles | "Always wait for 3" still matching free choice in the real game, or players finding darkness a chore |
| 2026-12-31 | Proposed, not built: deepen the core instead of adding systems. Three path tiles a day, buildings hit a raider only as it enters their reach, and the same kind twice in a row does half | Simplified planner model, one raider, no light or berries (`balance-reports/core-depth-test/`, 8 maps). Today's best layout, with its tower kinds swapped to suit the new rules, keeps 82% of the best plan's damage with all three changes, but 93% with one path tile a day, and 95% with three tiles and only the repeat rule. New tower rules alone add little; the path has to move more | A run in the real game where today's layout still does as well, or players can't predict the hits |
| 2026-12-31 | Return to the current game and look for a stronger spatial puzzle in it | Owner's preference after trying the prototypes. Space check, 96 bot runs and one player run: about 110 free ground tiles on Day 1 and still 85 to 90 on Day 9, but only about 10 to 20 are lit, and usually 1 to 3 spots cover close to the most path. The board isn't full; every building wants the same spot | A test where a changed placement rule still leaves one obvious spot |
| 2026-12-31 | Set aside: fading animal bands on a hex map (`balance-reports/fading-prototype`) | Bots: planning ahead won 76%, one turn at a time 18%, ignoring the map 0%. The owner said "i don't know what i'm doing", and after a simpler version preferred the current game. Bot depth says nothing about clarity or appeal | The owner wanting to return to it |
| 2026-12-31 | Set aside: burning cards for light (`balance-reports/firewood-prototype`) | Bots: planning ahead won 85%, one turn at a time 65%. The owner's first reaction was that it had no spatial element | A spatial version |
| 2026-12-31 | Animals prototype redesigned as one system: berries buy places and friends, friends have traits (Small World), one animal builds each day and is late that night, animals can settle for good. Training, sturdier places and rewards removed | Huddling at the Fire and never moving both win far less than growing and moving. Friends clearly help. Building, settling and good ground show no clear gain for the bots yet | After people play: nobody builds or settles, or lighting everything nearby always wins. Then cut what they ignore |
| 2026-12-31 | Animals prototype: added a stream with crossings, thickets and high ground. Pushed raiders are swept away; only two at a time can reach an animal on a crossing | An open field made position matter little. Tested alone, Otter beside the Fire loses to 7 Weasels, but on their crossing it keeps about 90% of the Fire's health. In whole runs the bot gains little from ground so far | The player ignoring the ground, or parking everyone on one crossing and winning |
| 2026-12-31 | Prototype a new core in `balance-reports/animals-prototype`: direct a few animals from above, defend several lit places at once. Deckbuilding is parked, not dropped | After the night-cards prototype the owner said every decision was still "add more towers that reach the path". One path, one thing to protect and permanent safe towers give one answer. | One formation or one opening keeps winning, or the player doesn't want another run |
| 2026-12-31 | Failed: playing cards in short turns on the same path | Bots looked healthy (look-ahead 98%, random 10%, towers only 0%), but the player still made the same choice every turn. Win rates don't show whether decisions vary | — |
| 2026-12-30 | Prototype playing cards during the night, in short turns. Balance work on the current game is on hold | The player made 27 card plays in a whole run, then watched every night at 2x speed. Nothing gives feedback when a card is played | After three prototype nights, the player doesn't want to play the next one |
| 2026-12-30 | Every run is offered a Rare by the third draft. Draft cards name what they work with, Lanterns show what unlit Landmarks give, and a loss shows boss health left and the best night on that map | The old Rare promise was tied to Day 4, which has no draft: 8.8% of 3,000 simulated sets of drafts had no Rare, now none. 96 unseen maps (offset 3000): gap +17.4 → +17.7, adapted 59.5% → 59.8%. Clarity playtests: both styles picked cards by the new reason; neither mentioned the Landmark labels | People always taking the card that names a count, or missing the Landmark labels |
| 2026-12-30 | Stop rewarding stacks of Acorn Towers | First player run after the cuts: Winding Creek, Crossfire, won with 10/10 Fire by building only Acorn Towers and Lanterns. The player called it easy and boring. An acorns-only bot aimed at the rule wins 80% on Burning Road (adapted bot 63%), and the adapted bot itself ends with 7.9 Acorn Towers and 1.8 Beehives | A mixed plan clearly winning more under every rule |
| 2026-12-30 | Rebalanced for the shared deck: one fewer Weasel on Night 3, slower raider health growth, weaker Flare Post and Winding Curse | 96 unseen maps: adapted bot 43% → 65%, gap +18.4 (14.8 to 21.8). Recheck on 48 other unseen maps: adapted 55%, gap +15.6 (8.2 to 19.8), so about 60% overall. Runs lost by Night 3: 3.5% or less for every rule except Crossfire (6.0%, goal 4%) | People winning easily on a first try: then the 60–70% target is too soft |
| 2026-12-30 | Failed: a third Lantern or a Watchfire in the starting deck | Lantern: Crossfire lost 10.2% by Night 3. Watchfire: gap fell to +12 | — |
| 2026-12-30 | Removed the cottage | No purpose, but it blocked a good building spot near the Fire | — |
| 2026-12-30 | Keepers become scenery: no choice before a run, no bonuses, one shared starting deck. The player only picks a map | Owner's decision. Bonuses were mostly unnoticed background numbers, two depended on the map, and Badger's and Hare's decks differed by one card | Runs feeling more alike once they are gone |
| 2026-12-30 | Rebalanced after the cuts: weaker Briar Hive, smaller reward for skipping a draft, stronger weak cards, faster but frailer boars | Unseen maps: gap +14.5 (10.8 to 17.3), adapted 66%. Rechecked on other unseen maps: +15.3 (9.5 to 19.3), adapted 68%. Items better than skipping: 7 → 16 of 22. Briar Hive: +27 → +9 | Flare Post (+16) becoming the pick everyone takes |
| 2026-12-30 | Failed: making Otter's Bridges stronger | Otter stayed 10–11 points below average | A bot or a person who really builds around Bridges |
| 2026-12-30 | Removed the Pouch and all Tactics and Actions | On/off test below: both plans lost 5–7 points without it, and the adaptation gap didn't shrink. It needed its own row, limit, tip and card types | People saying they miss a way to react on a bad night |
| 2026-12-30 | Removed night modifiers | Only made the game harder, and sat on top of bosses, the run raider and the rule | Players finding nights samey |
| 2026-12-30 | Removed the Loops counter and view; kept the bonuses. Links light up while placing a Lantern | The counter was one more number to learn, and Loops didn't affect the gap | Players not noticing Loops at all |
| 2026-12-30 | Kept Redraw and Keep for tomorrow for now | Bots never use them, so there is no evidence either way | Nobody using them in watched playtests |
| 2026-12-30 | Keep run rules | The only system whose removal clearly shrank the adaptation gap (−7.8 ±6.7), and again after the cuts on new maps (−10.1 ±8.7) | Later repeats showing no effect |
| 2026-12-31 | Path-weaving copy: each run has one special raider, known from Day 1. **Mole** can't be hit until 10 tiles from the Fire. **Boar** can be hit only once by each building | 96 unseen maps with each raider: a bot planning for the right one wins 76%, the best single plan (always plan for Boars) 64%, so a gap of about +12 against the +15 goal. Ignoring the special rule wins 53%. Raider health ×1.15 → ×1.0 to keep difficulty close to before; at ×1.15 the gap was larger (+16 to +21) but wins fell to about 70% | People building the same way in Mole and Boar runs: the bots still share 63% of building spots and the same building mix |
| 2026-12-31 | Path-weaving copy, look only: unlit woods became dark ink washes framing a rounded clearing, lit ground got deeper pigment and real shadows, and a new Lantern's colour spreads outward. No rules changed | Beside a painterly reference video the board looked pale and flat, and the animals' shadows were smaller than the animals. Before/after pictures of the same three scripted days; no player has seen it yet | Players misreading where the board ends, or losing path or reach marks against the darker green |
| 2026-12-31 | Path-weaving copy, look and day screen: small plants and creatures are drawn in ink on dark ground and gain colour when lit; the raiders’ route is separate brush dabs; danger tags are paper with a red stroke; the bottom bar is smaller, card type badges are gone from it, and controls fade while the map is dragged; every run ends with its painting. No rules changed | Unlit ground was empty and the red route and tags outweighed the painting. Checked in a browser on two maps, desktop and phone, with a forced win and a loss; no player has seen it yet | Players trying to click the drawings, or missing that raiders will reach the Fire |
| 2026-12-31 | Path-weaving copy, look only: night comes in as ink seeping from the woods to the Fire, and morning as a wet golden wash spreading from the Fire and drying. The dawn and end-of-run pages wait 2 seconds so the sunrise is seen; any key or press shows them at once. Low graphics quality and reduced motion keep the plain change. No rules changed | Both changes were a quick fade, and the dawn page opened over the sunrise. Checked in scripted runs on desktop and phone sizes; 60 frames a second on the owner's Mac. No real phone or player has tried it | Players finding the wait slow by the later nights, or real phones slowing down during the change |
| 2026-12-31 | Path-weaving copy, look only: new trees built from overlapping leaf dabs, a road of fitted stones, and a thinner dashed raider route. Wind moves only what is lit; dark ground is a still drawing. On a loss the ink closes over the Fire and the board stays dark, but "View breach" and the saved painting show it by daylight. Reduced motion stops the wind. No rules changed | The old trees were smooth balloons, the road was scattered round stones under a wide red stripe, and a loss was given a golden sunrise. Scripted runs on desktop and phone sizes; 60 frames a second on the owner's Mac. No real phone or player has tried it | Players missing the road or the route, or real phones slowing down |
| 2026-12-31 | Path-weaving copy, tested but not adopted: Lanterns that don't use up a play | Two owner runs on one Boar map lost on Nights 5 and 3 with a Lantern and one building every day. 48 unseen maps per raider: a bot with that habit that never moves the path wins 6% (Boar) and 56% (Mole), against 79% and 85% for the planner. Free Lanterns lift the habit to 58% and 65%, but the adaptation gap falls from about +18 to +1; with raider health ×1.15 it is about +12 and the planner wins about 61% | Players still placing a Lantern every day once the game says it adds no damage |
| 2026-12-31 | Tested with bots only, not built: **ground that does something**. Brambles do 10 each time the path crosses them, even in the dark. Buildings on high ground reach 1 further. Hits on path beside high ground do 15 more. Raider health ×1.35 | 96 unseen maps with each raider: planner 67%, ignoring the ground 36%. On bramble maps the bramble plan wins 71% and the cliff plan 43%; on cliff maps 43% and 54%. 73% of brambles on the path were left dark. **Missed its third target:** Mole and Boar boards on the same map share more, not less (70% of building spots against 64%). Gap over the best single raider plan +7, against +6 today on the same maps. Code in `balance-reports/ground-test-2026-12-31` | People seeing the ground but building the same way, or the map getting hard to read |
| 2026-12-31 | Path-weaving copy: built brambles and high ground, playable. Even seeds are mostly brambles, odd seeds mostly high ground. Raider health ×1.2 and one more bramble patch on high-ground maps. The menu has four maps, one for each ground and raider | 192 unseen runs: planner 87%, about even on both maps. Ignoring the ground 71% on 96 of them, against 89%. One Lantern and one building a day, never moving the path: 63%, from about 31% before. Easier on purpose, since the owner lost on Nights 3 and 5 | People not noticing the ground, building the same way on both maps, or finding it too easy |
| 2026-12-31 | Failed with bots: mud that makes buildings hit twice; high ground that blocks shots from below | Knowing about mud added about nothing, even at double size. Blocking shots changed neither wins nor the gap | — |
| 2026-12-31 | Failed: a Boar that takes half damage on straight path | Knowing about it added 0 to 8 points at every toughness tried. About 45% of a good path is bends anyway | — |
| 2026-12-31 | Path-weaving copy, looks only (pass 5): one small paintbox for the whole picture. Raiders are black ink outside the light, the route is slate footprints instead of red, and stones, logs and ledges are redrawn. Guide in the copy's `STYLE.md` | Three palettes compared on one board; the sage, straw and rust one kept. Checked day, night, dusk, dawn, win, loss and a phone-sized screen by script; 49 tests pass; 60 fps on one Mac. Not tried with players | — |
| 2026-12-31 | Path-weaving copy, looks only (pass 6): richer colour inside the light only, and a stopped raider now leaves a glowing animal spirit that runs home (it used to just vanish) | The owner liked pass 5 but found it too muted, then found buildings unclear: blur, wobble and grain now skip anything standing up, dark lines stay dark, and the road edge is soft. Checked by script at night, by day and on a win. Spirits don't show with reduced motion on. Not tried with other players | — |
| 2026-12-31 | Path-weaving copy, looks only (pass 7): new Acorn Tower and Beehive models, the glowing spirits are gone, raiders are black ink creatures in the dark and leave a blot when stopped, and light now arrives as wet paint and leaves as ink closing in | The owner meant the spirit animal as inspiration for the ink world, and likes the moment light grows or shrinks. Checked by script through night, dawn, a win and a loss; 49 tests pass. The rules still change at once; only the picture lags. Not tried on a real phone or with other players | — |
| 2026-12-31 | Path-weaving copy, looks only (pass 8, clarity): the road is one sand-coloured ribbon everywhere, the river is blue, brambles are solid thickets, and footprints, light strings, ledge tufts and buildings are smaller or quieter. Animals no longer stop on the road | The owner found the board hard to plan on. In a blurred grey picture the river was the clearest line; now the road is. Also fixed: by day, animals left their shadows behind. 49 tests pass and speed is unchanged. Not tried with other players | — |
| 2026-12-31 | Path-weaving copy, looks and wording only (pass 9): the road is a slender worn earth path with no outline, curved bends and grass leaning over its edges, about a third narrower than before, painted in loose washes. The damage totals are gone; each raider now says "Stopped" or "Needs N damage", and hits show on the map only for the raider you pick | The owner did not understand the totals, disliked the outlines, and found the first wide grey road too much like the river, and a slender grey one out of place in the scene. Checked by script through night, dawn, a win and a loss; 51 tests pass. Not tried on a real phone or with other players | — |
| 2026-12-31 | Path-weaving copy, looks only (pass 10): animals drawn about a fifth smaller and given new movement. Steps follow distance covered, each kind has its own gait, raiders follow the road's curves, flinch when hit, shake off ink on entering the light and leap at the Fire. No rules changed | The owner asked for smaller animals and better animation. Raiders had been stepping in unison, sliding, marching on the spot when hit, and moving only 20 times a second on screen. 55 tests pass, scripted win and loss had no errors, speed is unchanged. Not tried on a real phone or with other players | — |

### On/off test, 2026-12-30

Game code `2873fce4f7`, 60 maps, 360 paired runs per plan. With everything on: adapted 75.6%, winding path 63.6%, gap +11.9 ±5.6. Changes are in percentage points.

| Without | Adapted wins | Winding path wins | Adaptation gap |
| --- | ---: | ---: | ---: |
| Pouch (Tactics and Actions) | −5.0 ±4.6 | −7.2 ±5.9 | +2.2 ±6.8 |
| Relics | +4.4 ±4.4 | +0.3 ±5.7 | +4.2 ±6.0 |
| Drafted special buildings | −6.7 ±3.3 | −11.9 ±5.2 | +5.3 ±4.9 |
| Night modifiers | +5.8 ±2.8 | +3.9 ±3.3 | +1.9 ±4.6 |
| Landmark bonuses | −8.3 ±4.5 | −15.3 ±6.4 | +6.9 ±6.9 |
| Loop bonuses | −3.6 ±3.2 | −4.7 ±3.9 | +1.1 ±5.1 |
| Extra plays | −20.6 ±4.1 | −23.6 ±5.8 | +3.1 ±6.4 |
| Run rule | −6.7 ±5.8 | +1.1 ±5.3 | −7.8 ±6.7 |
| Hare's free Lantern move (Hare only) | −2.5 ±2.8 | +4.2 ±7.2 | −6.7 ±7.6 |

The bots rarely pick relics and don't aim for Loops or plan around night modifiers, so those rows say little about how people would use them.
