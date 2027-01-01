# Models

**This page decides what everything looks like.** Each thing in the game has one definition here. Its 3D model and its 2D picture are both made from it, and neither is copied from the other.

[`style.md`](style.md) says how things are painted. [`story.md`](story.md) says who they are. This page says what they are made of.

## To change something
1. Change its definition here first.
2. Change the 3D model to match.
3. Make the 2D picture again to match.
4. If you can't do both now, add a line to [Not matching yet](#not-matching-yet).

`npm test` checks that the colors and extras written here are the ones in the 3D code. It can't check a picture, so look at that yourself.

## To make a 3D model
Give the maker the definition and these rules.
- One tile is 1 unit. Sizes below are in tiles, and a little either way is fine. Nothing reaches more than 0.68 from the middle of its tile.
- It is seen from above at a steep angle, from the front corner. Check that view first: roofs and tops matter most.
- Buildings, trees and relics are built in code, in `src/render/storybookTrees.ts`. Wood uses `hewn` (split by hand), `lashing` (rope) and `planks`. Each building has 21 versions, chosen by its place on the map.
- Animals are built by Blender scripts in `assets/blender/units/`. Run `node scripts/build-assets.mjs --only weasel`.
- Check it lit, unlit and at night, close up and zoomed out: `node scripts/shots.mjs lineup-tour.mjs` for buildings, `node scripts/shots.mjs cast-tour.mjs` for every animal in the game.

## How it looks at playing size
**Judge every model at the size it is played, not close up.** On a normal screen a tower is about 60 pixels wide.
- **Playing size:** one wash on each face, a light side and a shaded side, and a crisp dark line round the outside that doesn't break. Soft paint, sharp edges: it must never look blurry. Tiles, boards and wood grain are barely hinted at.
- **Animals** follow the same rule. Their markings (mask, tail bands, throat) are pushed lighter or darker so they still read when small. Fur marks show only zoomed in.
- **In the dark**, buildings and relics lose their moss and grass tufts, and raiders are solid black.
- **Zoomed in:** the tiles, grain, knots, lashings and fur appear.
- If a detail turns to specks or scratches at playing size, it fades out there. If the model can't be recognized without it, give the model a better shape.
- Check with `SEED=14 node scripts/shots.mjs strings-tour.mjs`, and look at the `day6` picture without enlarging it.

## To make a 2D picture
Send an image generator this text, then the **Shape**, **Parts**, **Colors** and **Picture** lines of one definition, then its **Never** line.

> One small illustration for a storybook game, in the manner of an old English woodland picture book, a little darker in mood. Traditional transparent watercolor on white paper: loose washes that run, pool and bleed, with paper showing through. The line is thin, warm brown and broken, and there is little of it. Muted earth colors. Everything is handmade by small animals, old and slightly crooked, and would really stand up. One subject, centered, filling about 80% of a square, seen from slightly above. A few loose strokes of grass at its foot. Plain white background. No text, border, scene, drop shadow, digital gloss, thick outline, or flat cartoon color.

Use a current screenshot of the model as a reference image as well. Show the plain version, without extras, unless **Picture** says otherwise. Buildings are shown lit, and animals in full color.

Save the picture in `public/art/` and point `src/ui/icons.tsx` at it. Check it at card size.

---

# The village

Everything here shares one set of materials.

| Material | Colors | Used for |
|---|---|---|
| Oak | `#5C4635` `#6C5541` `#483729` | Every frame, board and post |
| Clay tile | `#8C4630` `#94492F` `#84402B` `#9A5036` | Acorn Tower roofs, birdhouse roofs |
| Sandstone | `#A58C74` `#B09A80` `#957C66` | The Fire, bridge steps |
| Fieldstone | `#A39A8B` | The Acorn Tower's doorstep |
| Straw | `#C99F4E` | Hives, baskets |
| Iron | `#3B3735` | The frame over the Fire, lamp hooks |
| Old cloth | `#A4492F` `#D9B25E` | Flags, ribbons, a cloth left to dry. Never white or grey: it looks like a hole |
| Rope | `#B79A62` | Lashings |

All timber is split by hand. It tapers, bends, and keeps its knots and the round of the log. No two boards match.

**Everything must stand out from the ground.** Wood is darker than grass and road, with a firm dark outline round the whole building. A soft pool of shade and worn earth lies at its foot.

## The Fire
The last fire, in an old village hearth. It is the warmest thing on the map, and home.
- **Shape:** round and low, about 0.85 across. A thin iron arch stands over it, 0.86 high.
- **Parts:** one ring of nine big dressed stones, uneven in width and height. Four crossed logs on a bed of coals. One tall flame with three smaller ones in front. Three curved iron bars meet over the flames, and the strings of lights are tied there.
- **Colors:** sandstone, iron. Flames from yellow `#FFC24A` at the root to orange `#E8701C`. Coals `#B8401F`.
- **Extras:** wood, kettle, stool
- **Dark and night:** always lit. It glows more at night.
- **Picture:** the whole hearth, with the iron frame and a few stacked logs beside it.
- **Never:** a campfire on bare ground, many small cobbles, brick, a metal brazier, or an iron bar in front of the flame.
- **3D:** `hearth` in `src/render/storybookTrees.ts`
- **2D:** the Fire spot in `public/art/storybook/spots.jpg`

## Acorn Tower
The squirrels' lookout, in what is left of a great old tree. They live inside and throw acorns from the top.
- **Shape:** a fat hollow tree stump, about 0.55 across and 0.6 high, flaring into wide roots at its foot. On top sits a small fenced deck with one four-sided roof, no wider than the trunk needs, like a hat. About 1.2 high in all. The whole tower leans a little.
- **Parts:** one dark trunk with five or six spreading roots and deep bark. A dark arched door at the front corner, with one flat stone for a step. A small window beside it, higher up. One thick branch is left at the side, and a straw basket heaped with acorns hangs from it. A fence of split boards, no two the same height, runs round the deck, and crooked corner posts hold up the roof. The roof sags between four dark corner poles, tied together at the top with their ends sticking up, and is covered in rows of big rounded tiles in uneven reds.
- **Colors:** oak for the trunk and frame, with paler fence boards, and clay tile as its own color. Acorns `#C27A3A` with caps `#4E3426`.
- **Extras:** woodpile, pennant, bucket, acorn. Some have none.
- **Dark and night:** an ink drawing until its tile is lit, then all in color. At night the window glows.
- **Picture:** the plain tower, turned so the door, the window and the basket on its branch all show.
- **Never:** legs or a ladder, anything over the door (it hides it from above), a deck or roof so wide that it hides the trunk, grass in front of the door, a jagged broken top (that is the Ember Heart), a giant acorn as a house, a face, or a straw roof, which looks like a Beehive from far away.
- **3D:** `acornTower` in `src/render/storybookTrees.ts`
- **2D:** `public/art/tiles/acorn_tower.jpg`

## Beehive
A straw hive. Its bees sting raiders.
- **Shape:** a round straw dome about 0.5 across and 0.5 high, on a low stool. It has slumped a little to one side.
- **Parts:** six to eight rounds of straw rope, so the outline is ribbed. A small dark arched door at the front. A stool of two or three split boards on four splayed branch legs. Five bees.
- **Colors:** straw as its own color, and oak. Bees are dabs of `#6E4216`, with pale wings.
- **Extras:** hat, small, cloth. Some have none.
- **Dark and night:** an ink drawing until lit. At night the bees are inside, and come out as a dark swarm.
- **Picture:** the plain hive on its stool, with three small loose bees.
- **Never:** a white box hive, a honey pot, a smiling bee, dotted flight lines, or a tree stump for a stool. Only the Acorn Tower is a tree.
- **3D:** `beehive` and `bees` in `src/render/storybookTrees.ts`
- **2D:** the Beehive cell in `public/art/tiles/tiles_and_relics.jpg`

## Lantern
A candle in a wooden box, hung on a pole. It carries the Fire's light further.
- **Shape:** a thin crooked pole 0.85 high, with a small dark roof hung beside it.
- **Parts:** a peeled pole. A bent branch for an arm, lashed to the top, with one curved brace under it. An iron hook. A box lantern that widens downward: four amber horn panes round one candle, oak corners, and a little four-sided shingled roof.
- **Colors:** oak, iron, and amber horn as its own color, deep orange at the corners and bright yellow near the candle.
- **Extras:** ivy, birdhouse, ribbon, prop. Some have none.
- **Strings of lights:** one thin dark rope, `#5A4230`, runs back to the nearest light. Candle stubs in dark acorn cups hang from it.
- **Dark and night:** always lit once placed. It glows at night.
- **Picture:** the plain Lantern, candle lit, with a short end of the rope and two acorn-cup candles.
- **Never:** brass, glass bulbs, an oil lamp, a curly iron bracket, or two flames.
- **3D:** `lanternPost` and `lanternLamp` in `src/render/storybookTrees.ts`, strings in `src/render/stringLights.ts`
- **2D:** the Lantern cell in `public/art/tiles/tiles_and_relics.jpg`

## Bridge
A plank footbridge. Raiders and neighbors both walk on it.
- **Shape:** a low hump, 1.1 long and 0.5 wide.
- **Parts:** eight split boards of different widths, with ragged ends. Two bent timbers and four posts under them. Sagging branch rails on crooked posts, lashed with rope, on one side or both. One worn stone step at each bank.
- **Colors:** bare oak, and sandstone.
- **Extras:** rod, mended, ribbon, ivy, bucket. Some have none.
- **Dark and night:** an ink drawing until its tile is lit.
- **Picture:** none needed. It has no card.
- **Never:** a stone arch, a red or painted bridge, or even boards.
- **3D:** `bridge` in `src/render/storybookTrees.ts`. Its top follows `bridgeDeckHeight`, where feet go.

## Path
The road raiders walk. The player lays it.
- **Shape:** a slender track, a little under half a tile wide. It wanders, and its bends are curves.
- **Parts:** bare trodden earth in two flat washes. Grass leans over its edges. Faint footprints.
- **Colors:** pale warm earth in the light, darker than the paper outside it. It is mixed in the shader.
- **Dark and night:** the clearest line on the map at any time.
- **Picture:** a short bend of pale earth track between grassy edges, with a few paw prints.
- **Never:** cobbles, paving, loose stones, an outline, or cool grey. It must not look like the river.
- **3D:** `buildPathGeometry` in `src/render/meshes/tileMeshes.ts`
- **2D:** the Path cell in `public/art/tiles/tiles_and_relics.jpg`

---

# The wood

## Bramble
A thorny thicket that hurts raiders.
- **Shape:** a low rounded mound, and three of them to a tile.
- **Parts:** a few big soft leaves. Three thin thorny canes looping out. Berries in threes.
- **Colors:** leaves `#34492F` `#4C6638` `#6C8344`, canes `#54473A`, berries `#4A3C4A`.
- **Dark and night:** one flat pale wash with a ruffled outline. Leaves and berries open in the light.
- **Picture:** none needed. It has no card.
- **Never:** a hedge, many small leaves, roses, or bright red berries.
- **3D:** `bramble` in `src/render/storybookTrees.ts`

## Pine
A crooked old pine. It only decorates high ground.
- **Shape:** a tall wizard's hat of drooping boughs with a bent tip.
- **Parts:** a winding trunk, and five or six skirts of broad boughs.
- **Colors:** blue-green and moss, as in `#4C6F5E` and `#587446`. Bark `#76594A`.
- **Dark and night:** an ink drawing. Nearly black at night.
- **Picture:** none needed.
- **Never:** a neat cone, or a Christmas tree.
- **3D:** `pine` in `src/render/storybookTrees.ts`

## Raiders' gate
Where raiders come out of the wood.
- **Shape:** an arch of twisted dead branches, a little under a tile high.
- **Parts:** six strands wound together, roots at each foot, and bare clawing twigs. One small dull red rag.
- **Colors:** bare grey-brown wood.
- **Dark and night:** never glows.
- **Picture:** none needed.
- **Never:** built, sawn, symmetrical, or leafy.
- **3D:** `buildPathheadArch` in `src/render/pathheadArch.ts`

## Last night's marks
- **Is:** ink notes on the board, drawn when the player looks back at a night.
- **Shows, for one raider:** each hit on the tile where it landed, with its damage beside it. A parchment tag says "Stopped here", or a red one at the Fire says how much damage was missing. A tag at the foot of any building that hit nobody says the path was too far, too dark or too light.
- **Night and saved paintings:** never drawn on either.
- **Drawn by:** `createHitPips` in `src/render/weaveMarks.ts` and `createPathLabel` in `src/render/boardMarks.ts`

---

# Relics
Two pieces of the great tree that fell. They are grown or broken, never built.

## Ember Heart
A stump with a coal in it that never went out. Once it wakes, light burns raiders.
- **Shape:** a hollow broken stump, about 0.9 across at its roots and 0.7 high. Low in front, so the coals show, and high and jagged behind.
- **Parts:** one wall of ridged bark, five thick roots, and a heap of six coals.
- **Colors:** bark `#744C38`, charred inside `#6E3B26`, coals from `#B8381A` to `#EE8426`.
- **Dark and night:** cold and grey until lit, then it glows slowly, like breathing.
- **Picture:** none yet.
- **Never:** a heart shape, a crystal, runes, or a campfire.
- **3D:** `emberHeart` in `src/render/storybookTrees.ts`

## Glowroot
A root of the great tree that still flowers. Once it wakes, it lends its strength to the village while the path is short.
- **Shape:** three root arches of different heights, crossing over a cushion of moss. The tallest is 0.75 high.
- **Parts:** thick twisting roots, with round glowing buds along them, each held in three small leaves.
- **Colors:** root `#6F6048`, buds `#F2C14E`, moss `#55683A` `#83944F` `#B7BC72`.
- **Dark and night:** bare and grey until lit, then the buds glow.
- **Picture:** none yet.
- **Never:** mushrooms, blue or purple light, or a doorway.
- **3D:** `glowroot` in `src/render/storybookTrees.ts`

---

# Raiders
Ordinary woodland animals that have faded to ink. In the dark each is a black shape with ember eyes. In the light the ink runs off, and the animal underneath is tired or hungry, not evil. Each has one piece of colored cloth or one thing it carries, so it can be told apart.

Portraits show head and shoulders, in full color, turned a little to one side. The bottom edge fades into loose brush strokes.

## Weasel Runner
Quick and weak.
- **Shape:** one long low tube on four short legs, with its neck up and a thin tail. It bounds.
- **Parts:** small round ears, a cream throat, and a smoky smudge through the eyes. A torn cape with a rolled collar. Dark paws and tail tip.
- **Colors:** fur `#B58560`, dark `#6B5046`, cream `#F2E4C8`, dusty plum cape `#94759A`.
- **Picture:** portrait with the torn plum cape.
- **Never:** a weapon, a human pose, or a snarl.
- **3D:** `assets/blender/units/weasel.py`
- **2D:** the `weasel` cell in `public/art/enemies/enemies.jpg`

## Raccoon Raider
Takes more hits. It comes to put out lanterns. Its name in the code is `stoat`.
- **Shape:** round hips and a big banded tail, walking upright. It waddles.
- **Parts:** a dark mask, a pale muzzle, and dark ears with pale rims. A faded red scarf. A long candle snuffer: a wooden pole with a tin cone and a brass rim.
- **Colors:** fur `#AE9B88`, dark `#6F5B51`, pale `#EFE1C8`, scarf `#BC6450`, pole `#A98260`, tin `#A39C92`, brass `#D7A654`.
- **Picture:** portrait with the scarf, and the snuffer over one shoulder.
- **Never:** a stoat or weasel face, a club, spikes, or armor.
- **3D:** `assets/blender/units/stoat.py`
- **2D:** the `stoat` cell in `public/art/enemies/enemies.jpg`

## Boar
Charges past, so each building can only hit it once.
- **Shape:** a wedge. All the weight is in the shoulders, on small hooves. It canters.
- **Parts:** a stiff mane, short tusks, and a pink-brown snout. A worn blanket across its back, with one darker stripe near each hem.
- **Colors:** fur `#A98A72`, dark `#6B5349`, pale `#D9C3A4`, snout `#C9998A`, tusks `#F3E8D0`, mustard blanket `#C3A266`.
- **Picture:** portrait with the mane up and the edge of the blanket showing.
- **Never:** a farm pig, a saddle, or huge tusks.
- **3D:** `assets/blender/units/boar.py`
- **2D:** drawn in `src/render/enemyGlyphs.ts`

## Mole
Digs under the path and comes up near the Fire.
- **Shape:** a velvet pebble with no neck and wide hands. Underground it is only a moving heap of earth.
- **Parts:** a pink star-shaped nose, tiny eyes, and broad pink hands with four thick claws. An acorn-cap hat pushed back. A green neckerchief.
- **Colors:** fur `#9A8C8E`, dark `#75676B`, pale `#D3C4B8`, hands `#E3AFA0`, star `#CC8A82`, neckerchief `#8FA276`, hat `#B08B64`, earth `#A98567`.
- **Picture:** portrait rising out of a small heap of earth, with both hands showing.
- **Never:** glasses, a mining helmet, or a shovel.
- **3D:** `assets/blender/units/mole.py`
- **2D:** drawn in `src/render/enemyGlyphs.ts`

## The Pale Stag
Boss of the middle night. A very old stag, faded almost to bare paper.
- **Shape:** tall, gaunt and slow, with wide antlers. It stalks.
- **Parts:** ribs showing, faint dapples on the haunch, and a long pale mane in separate locks, streaked with rose-grey. Pale all over: only the hooves, antlers and shadows are dark. Hollow shadows round the eyes. Hawthorn winds through both antlers and hangs between them, with a few pink blossoms and red hips.
- **Colors:** bone `#EFE3CE`, fawn `#BDA183`, rose-grey `#8F7874`, hooves `#6E5D57`, antlers `#A58A6C`, briar `#7F6259`, hips `#B4483F`, blossom `#EBB9B4`.
- **Picture:** portrait with both antlers complete inside the square.
- **Never:** a skull for a face, painted symbols, or glowing antlers. He is alive.
- **3D:** `assets/blender/units/briarback_boss.py`
- **2D:** the `briarback_boss` cell in `public/art/enemies/enemies.jpg`

## Rootbound Brute
Boss of the last night. A very old bear the wood has started to keep.
- **Shape:** a great hunched hill of a back, sloping to small hips. It walks on its fists.
- **Parts:** a grey muzzle and heavy drooping eyelids. Forearms and shoulders covered in a few rough plates of old bark, each a different size, cracked and edged with moss, and held on by roots. Moss and shelf fungus on its back, and one small sapling with a few leaves.
- **Colors:** fur `#A08069`, dark `#6E574B`, grey `#DCCFB8`, bark `#7D6854`, its cracks `#43352C` and broken ends `#C2A57F`, root `#8D6E58`, moss `#A0A56C`, leaves `#BDC57E`, fungus `#C98A5E`.
- **Picture:** portrait with the bear's face clear, bark on the shoulders, and the sapling behind.
- **Never:** bark in even stripes (it looks like a circus tent), a tree-man, a beard, antlers of wood, muscles, or glowing cracks.
- **3D:** `assets/blender/units/brute_boss.py`
- **2D:** the `brute_boss` cell in `public/art/enemies/enemies.jpg`

---

# Neighbors
Animals who came back with the color. They stroll in the light and can't be clicked.

## Hare
A restless lantern-runner. Here from the start.
- **Shape:** small and upright, with very long ears. It hops.
- **Parts:** a sage tunic with a leather belt, a white tail, and a tiny lantern held up in one paw.
- **Colors:** fur `#C4A27C`, dark ear tips `#8A6A54`, cream `#F4E8D2`, tunic `#9FB07C`, belt `#A97C58`.
- **Picture:** none yet.
- **Never:** trousers, shoes, or a pocket watch.
- **3D:** `assets/blender/units/hare.py`

## Squirrel
Keeps watch. Comes with the first Acorn Tower.
- **Shape:** small, with a great curled tail taller than its head. It hops.
- **Parts:** tufted ears, a cream belly, a green hooded cape, and a small bow with an acorn for an arrowhead.
- **Colors:** fur `#C57D58`, dark `#8E5744`, cream `#F6E9D4`, cape `#7E9E70`, bow `#A87C58`.
- **Picture:** none yet.
- **Never:** armor, or a metal arrowhead.
- **3D:** `assets/blender/units/squirrel.py`

Badger and Otter have models but are not in the game. Define them here before they come back.

---

# Not matching yet
Fix these from the definitions above, then delete the line.

| Thing | What is wrong |
|---|---|
| Path picture | Shows a cobbled path. The road is bare earth |
| Lantern picture | Shows a brass oil lamp on a curly iron bracket |
| Acorn Tower picture | Shows a house on legs with a bell, a stovepipe and a two-sided roof, not a tree stump |
| Beehive picture | Shows dotted flight lines and a sawn stool |
| Fire picture | Shows a campfire on bare ground |
| Weasel picture | The cape is tan, not plum |
| Raccoon picture | Shows a stoat with a spiked club |
| Pale Stag picture | Shows a skull with a painted symbol |
| Brute picture | Shows a tree-man with a beard, not a bear |
| Boar and Mole pictures | Simple drawings, not watercolor like the others. The Mole has no hat |
| Lantern carried by the Hare | An iron lamp, not a wooden box like the village's |
