# Style guide

**Ink is coming. Home is watercolour.**

The wood is a pen drawing nobody has coloured in. The Fire paints the part we live in. Raiders are made of ink, and at night they walk in to wash the colour away.

Think of a Beatrix Potter picture book with Redwall's shadows in it: small animals, real carpentry, a warm hearth, and something coming through the trees.

## The village
The animals built their home by hand, out of what the wood gave them. If a mouse-sized carpenter couldn't build it, it doesn't belong.

- **The card and the thing on the board are the same object.** Both are made from its definition in [`models.md`](models.md). Change that first, then both.
- **Real structures.** Posts, beams, pegs and braces that would hold the weight. No giant fruit to live in, no faces, no glass domes. Every light is a flame: a hearth, a candle in a lantern, a stub in an acorn cup.
- **Made by hand, and old.** Timber is split and peeled, not sawn: it tapers, bends, keeps its knots and the round of the log, and no two boards match. Braces and rails are branches. Joints are lashed with rope, ends are left long, roofs sag, and the whole thing may lean. If it could be bought at a lumber yard, it is wrong.
- **One small kit**, in `storybookTrees.ts`. Weathered oak frames everything. Each thing then has one colour of its own, so it can be told apart at a glance:

| Thing | Its own material | Shape from above |
|---|---|---|
| The Fire | Sandstone, nine big blocks, and the flame | Round and low |
| Acorn Tower | Red clay tiles, and a basket of acorns | A fat tree stump with spreading roots, and one four-sided roof |
| Beehive | Straw | Round, on a stool |
| Lantern | Amber horn panes round one candle | A thin crooked post, and a small dark roof hung beside it |
| Bridge | Bare oak boards, a stone step at each bank | A plank deck with rails |

- **Few big pieces, not many small ones.** Nine blocks, not forty stones. One brace, not a lattice.
- **Paint first, line second.** Shape comes from washes that run, pool and bleed. The line is the same paint mixed stronger, and it breaks. Hint at tiles and planks; never outline each one. If a thing needs more lines to be understood, give it a better shape.
- **Less detail from further away.** At playing size each face is one wash, with a light side and a shaded side. Tiles and grain only appear when the player zooms in.
- **Lit or not, never half.** A building or bridge takes all its colour when its own tile is lit, and none before. Ground fades at the edge of the light; things don't.
- **No two alike.** Each building is built from its place on the map: a different lean, pitch and wash, and often one small thing somebody added, such as a ladder, a straw hat or a birdhouse. The extra is part of the building, never a trinket set down beside it. Its shape from above and its main colour never change, so it is still known at a glance.
- **The old magic is not theirs.** Relics, the dark wood and raiders are crooked, grown or broken, never built.

## Two materials
| | Ink | Watercolour |
|---|---|---|
| Who | Raiders, the unlit wood, night, the route, danger | Critters, buildings, everything the light touches |
| Marks | Pen line, hatching, wet blots, bare paper | Soft washes, pooled edges, paper showing through |
| Movement | Still | Sways, drifts, breathes |

When a raider steps into the light its face and its cloth take color, and the ink keeps the rest. A neighbor is all color; a raider is never more than half.

## Paintbox
`src/render/pigments.ts` mixes the whole picture from five pigments. Don't fight it with new colours.
- **Ink**: warm brown pen by day, slate by night.
- **Moss**: grass and leaves. Fresh green, never lime.
- **Straw**: firelight, thatch, sand.
- **Rust**: roofs, brick, squirrels, toadstools. The one strong accent. Also warnings, always with words or a number.
- **Slate**: water, night, footprints, spilled ink.

No blood red or purple.

Colour belongs to the light. Lit things can be rich; the unlit wood stays almost colourless, so home stands out.

## How each thing is painted
Everything is one of these. New art picks a row; if it fits none, leave it out.

The rules every row shares are in `src/render/shaders/paint.ts`: where light turns ink into colour, lamplight, how dark it is, shadows, the pen line. Change them there and everything changes together. A new kind of surface starts from `PAINT_GLSL` and adds only what is special about it. Anything that should get the fine brush and the firm outline, such as an animal or a building, writes `STANDS_UP` as its alpha. Before and after a change, run `npm run look`.

| Kind | How it is painted | Code |
|---|---|---|
| Land: meadow, road, river, ledges | Two or three flat washes laid over each other with clear edges. No fine texture, no shine. At most one thin brown pen line, which breaks now and then | `groundShader.ts`, `groundWash.ts`, `riverWash.ts`, `painterlyCliffs.ts` |
| Things standing on it: buildings, pines, brambles | A few broad brush dabs. In the light a building has a firm dark outline round the whole of it, and soft broken lines inside. Wood is darker than the ground, and shade and worn earth lie at its foot. No pale border: it makes things look cut out and stuck on. Few big leaves, not many small ones | `storybookTrees.ts` |
| Small things: grass, flowers, bees | Loose wet dabs with no line at all in the light. In the dark, a thin pen drawing. If it only reads with an outline, leave it out | `meadowPainting.ts`, `woodlandDrawings.ts` |
| Fire: flames and coals | Wet washes over each other, rust at the rim to bare paper at the heart. Never a line. Writes `WET` as its alpha, which keeps the pen and contact shadows off it | `fireWash.ts` |
| Background: the woods round the map | One flat misty wash, no line | `mistyWoods.ts` |
| Marks: footprints, one heap of earth where Moles come up | Small, pale, mixed from the colour underneath | `hitMarks.ts`, `effects.ts` |

- In the light the river is two clear blues with a few long pale ripples. Never white foam, never grey.
- Outside the light the river is drawn as on an old map: a soft warm wash along each bank, broken lines that follow the shore, bare paper in the middle. Lily pads open only in the light.
- Lily pads are painted on the water (`lilyPads.ts`): two or three wet greens, a dark pooled rim, a little colour bleeding into the river. No pen line.
- In the light a bramble thicket is one broad green wash that wanders from light to dark, with a few big leaves and berries in threes. At playing size it is only light on one side and shaded on the other.
- Outside the light a bramble thicket is one flat pale wash with a ruffled outline. No leaf is drawn on its own. Leaves and berries open when light arrives.
- A ledge has the meadow's grass on top, a little paler, and a warm stone wall with uneven cracks. Grass hangs over the lip.
- The edge of the board has no line. Its wash feathers unevenly into the paper, as if the paper were damp.
- Past the edge of the board there is only bare paper, the river and the misty woods. No drawn hills or paths.
- By lamplight all of the land turns the same yellow-olive. A new colour that looks right by day must be checked at night.

## The ink world
- Outside the light a raider is a black shape with ember eyes, against a little cold mist. In the light its face and cloth are in colour, and its back, legs and tail stay black.
- At night bees are not drawn as bees. They go into the hive, and come out as a dark swarm that closes round a raider. Lanterns throw embers.
- A stopped raider melts and leaves a blot that dries away (`src/render/inkworld.ts`).
- Only two things are heavy: a boss stopped, and the Fire hit. The fight holds still for a moment, then ink is thrown over the ground. Ordinary hits stay small and quiet. No flash, no blur.
- Nothing out there glows except eyes.

## How animals move
- They are drawn a fifth smaller than their models (`src/render/animalMotion.ts`), so the road and buildings read first.
- Steps come from distance covered, never a clock. Feet don't slide, and a stopped animal stands still.
- Each has its own step: the weasel bounds, the boar canters, the raccoon and mole waddle, the deer stalks, the bear rolls its shoulders, the hare and squirrel hop.
- No two raiders step in time. They follow the road's curve and lean into it.
- In the dark they creep, low. Stepping into the light, they shake off what ink they can.
- A hit is a flinch and a pale wash, never a white-out.

## Wet edges
- Light arrives as wet paint: a dark honey-coloured edge runs outward, then dries.
- Nightfall is two washes: evening straw and rust flood in from the woods, then ink runs into them. The map is dark before raiders set out; blooms and lingering rust dry away while they walk (`turnPass.ts`).
- Light leaves as ink: it closes in from the outside, darkest at the front, then fades to bare paper.
- At night the dark laps slowly at the edge of the light.

## Keep it clear
- What to notice, in order: road, then buildings and the Fire, then river, brambles and ledges, then everything else.
- The road is a slender worn earth path with no outline and no streaks. It is mixed from the same warm ink and paper as the rest of the map, in two flat overlapping washes like the grass. It wanders a little and its bends are curves. The washes stay close in tone, so it still reads as one line. It is clearly narrower than the river. Ordinary grass leans over its edges. In the light it is paler than the grass; outside the light it is darker than the paper.
- No cool grey on the map by day. Beside cream paper it looks blue and does not belong.
- Say what happens in plain words ("Stopped", "Needs 10 damage"), in the forecast at the top. No forecast tags on the map. Show hits on the map only for a raider the player picked.
- Each kind of thing has one shape and one colour: earth road, blue river, dark green thickets, pale ledges.
- Nothing decorative stands or lies on the road: no stones, leaves or heaps. The only marks are faint footprints and the one heap where Moles come up. Animals may cross it but not stop on it.
- Test: take away the colour and blur the picture. The road should still be the clearest line.
- The ground is painted loosely and buildings more carefully, so they stand out by shape, by dark wood against light ground, and by one firm outline.
- River edges are thin brown pen lines. The road has none. No red edges or bleeding colour.

## Keep it calm
- Leave most of the page as bare paper.
- One warm place to look: the Fire, an old village hearth of big sandstone blocks. It is the palest, most golden thing on the board, and the land round it is warmed by it (`hearthAt` in `paint.ts`).
- The trees round the map are flat, misty washes (`src/render/mistyWoods.ts`): grey moss and plum brown by day, dark at night, never sharp and never over the board. Winning a run paints them in.
- By day the woods and unlit ground are faint, always quieter than the coloured ground. Blur the picture: the colour should be the first thing you see.
- Every Lantern has one string of lights back to the nearest light, and the first ones are tied to the iron frame over the Fire. They show how far a Lantern can go, so the rope must be easy to see by day. Their beads are plain amber dots with no pen line, and glow only at night.
- Only lit things move, and slowly.
- Marks on the map look like something from the wood (footprints, blots), not interface.

## Sound
Everything heard is played on the same few instruments, in the same key as the music (`assets/music/sounds.py`). No synth beeps. Think of an old stone abbey in the woods: warm, a little ancient, never jolly.
- It is heard for hours. The more often a sound plays, the quieter it is and the more versions it has. The tune rests and changes hands; nothing repeats in the same order.
- **Wood**: the player's hands. Clicks and placing.
- **Lute, recorder, quiet organ**: light and home. Lanterns, relics, dawn, a win.
- **Wet brush, low drum, horn**: ink and raiders. Nightfall, every hit, a raider stopped, the Fire hit, a boss. Hits are dull thuds with no notes: a tune in them makes the night a toy.
