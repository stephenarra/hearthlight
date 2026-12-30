# Trailcraft card illustrations

[Special card atlas](../public/art/tiles/specials.jpg) • Generated with the built-in image generation tool, then encoded as JPEG. The nine cells are mapped in `src/ui/icons.tsx`. Keep the blank gutters so the queue can display each piece separately.

## Generation prompt

Use case: illustration-story. Asset type: one landscape sprite atlas, 3:2 aspect ratio, containing nine small game vignettes, an exact 3 columns × 3 rows grid with evenly sized cells. No frames, captions, labels, numbers, typography or gridlines anywhere. Each item centered completely within its own cell, separate and not touching. Each cell is landscape 3:2 and the illustrations should fill about 78% of each cell, free floating on pale ivory paper, consistent gentle paper texture throughout. Original exquisite traditional English children's woodland storybook pen and watercolor illustrations, the same confident delicate sepia outlines and small hatching marks, mossy hand-painted grounds, slightly irregular organic forms, strong graphic silhouettes, softly faded edges, rich warm and cool pigment washes. Clear when used as thumbnails. Exact content in reading order:
Top left: a simple wooden barricade, two stout crossed reddish logs bound by rope across a footpath, a few stones.
Top middle: thorny arch of tangled dark green thorn brambles studded with red berries over a trail.
Top right: wooden arched footbridge over vivid turquoise creek with two glowing gold lanterns on posts.
Middle left: a hanging bronze bell with a red ribbon on a rustic wooden support, the bell very large.
Middle middle: a tall dark wooden watchfire brazier with bright vermilion and golden flame, glowing sparks.
Middle right: large hanging faceted blue and violet crystal prism lantern on a wooden post with tiny rainbow beams.
Bottom left: a tall timber woodland lookout tower on four legs, red pennant waving above a pointed shingle roof.
Bottom middle: old golden woven bee skep with bees wrapped in violet flowering briars.
Bottom right: brown spoked waterwheel beside blue brook and a cluster of red berry bushes.
Maintain a precise even 3x3 layout with each item on its own faint dab of ground, all main subjects roughly equal in visual size. No characters.

## Rare card & relic illustrations

- [Rare special card atlas](../public/art/tiles/rare_specials.jpg) (`1248×832`, 2×2 grid of `624×416` cells mapped in `src/ui/icons.tsx`):
  - Top left: `Flare Post`
  - Top right: `Arc Conduit`
  - Bottom left: `Thorn Orchard`
  - Bottom right: `Switchback Post`
- Individual `1024×1024` Rare relic illustrations in `public/art/boons/` (mapped in `TRAIL_RELIC_ART` in `src/ui/icons.tsx`):
  - `royal_jelly.jpg` — dripping honeycomb, two ruby berries, brass honey-dipper, hovering bee
  - `ricochet_acorns.jpg` — three acorns mid-ricochet off a mossy river pebble with golden bounce arcs
  - `ember_tithe.jpg` — smoking brass lantern wick, glowing coals, ruby berries, carved wooden acorn coin
  - `loop_resonance.jpg` — brass figure-eight lantern wire charm with amber fairy bulbs and bronze tuning bell
  - `tidebreaker.jpg` — carved wooden river-sluice coin, turquoise curling wave, slate pebble, brass rivet medallion
