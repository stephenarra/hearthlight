# Style guide

**Ink is coming. Home is watercolour.**

The wood is a pen drawing nobody has coloured in. The Fire paints the part we live in. Raiders are made of ink, and at night they walk in to wash the colour away.

## Two materials
| | Ink | Watercolour |
|---|---|---|
| Who | Raiders, the unlit wood, night, the route, danger | Critters, buildings, everything the light touches |
| Marks | Pen line, hatching, wet blots, bare paper | Soft washes, pooled edges, paper showing through |
| Movement | Still | Sways, drifts, breathes |

When a raider steps into the light the ink runs off it and an ordinary animal is left underneath.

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

| Kind | How it is painted | Code |
|---|---|---|
| Land: meadow, road, river, ledges | Two or three flat washes laid over each other with clear edges. No fine texture, no shine. At most one thin brown pen line, which breaks now and then | `groundWash.ts`, `riverWash.ts`, `painterlyCliffs.ts` |
| Things standing on it: buildings, pines, brambles | A few broad brush dabs, a dark pen line, a sliver of bare paper round it. Few big leaves, not many small ones | `storybookTrees.ts` |
| Background: the woods round the map | One flat misty wash, no line | `mistyWoods.ts` |
| Marks: footprints, one heap of earth where Moles come up | Small, pale, mixed from the colour underneath | `weaveMarks.ts`, `effects.ts` |

- In the light the river is two clear blues with a few long pale ripples. Never white foam, never grey.
- Outside the light the river is drawn as on an old map: a soft warm wash along each bank, broken lines that follow the shore, bare paper in the middle. Lily pads open only in the light.
- Lily pads are painted on the water (`lilyPads.ts`): two or three wet greens, a dark pooled rim, a little colour bleeding into the river. No pen line.
- Outside the light a bramble thicket is one flat pale wash with a ruffled outline. No leaf is drawn on its own. Leaves and berries open when light arrives.
- A ledge has the meadow's grass on top, a little paler, and a warm stone wall with uneven cracks. Grass hangs over the lip.
- The edge of the board has no line. Its wash feathers unevenly into the paper, as if the paper were damp.
- Past the edge of the board there is only bare paper, the river and the misty woods. No drawn hills or paths.
- By lamplight all of the land turns the same yellow-olive. A new colour that looks right by day must be checked at night.

## The ink world
- Outside the light a raider is a black shape with ember eyes, against a little cold mist. In the light it is an ordinary animal in colour.
- A stopped raider melts and leaves a blot that dries away (`src/render/inkworld.ts`).
- Nothing out there glows except eyes.

## How animals move
- They are drawn a fifth smaller than their models (`src/render/animalMotion.ts`), so the road and buildings read first.
- Steps come from distance covered, never a clock. Feet don't slide, and a stopped animal stands still.
- Each has its own step: the weasel bounds, the boar canters, the raccoon and mole waddle, the deer stalks, the bear rolls its shoulders, the hare and squirrel hop.
- No two raiders step in time. They follow the road's curve and lean into it.
- In the dark they creep, low. Stepping into the light, they shake the ink off.
- A hit is a flinch and a pale wash, never a white-out.

## Wet edges
- Light arrives as wet paint: a dark honey-coloured edge runs outward, then dries.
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
- The ground is painted loosely. Anything standing on it is drawn sharply, with dark pen lines and a sliver of bare paper round it.
- River edges are thin brown pen lines. The road has none. No red edges or bleeding colour.

## Keep it calm
- Leave most of the page as bare paper.
- One warm place to look: the Fire, a log campfire in a ring of stones.
- The trees round the map are flat, misty washes (`src/render/mistyWoods.ts`): grey moss and plum brown by day, dark at night, never sharp and never over the board. Winning a run paints them in.
- By day the woods and unlit ground are faint, always quieter than the coloured ground. Blur the picture: the colour should be the first thing you see.
- Strings of lights hang between Lanterns only, never from the Fire. Their beads are plain amber dots with no pen line, and glow only at night.
- Only lit things move, and slowly.
- Marks on the map look like something from the wood (footprints, blots), not interface.
