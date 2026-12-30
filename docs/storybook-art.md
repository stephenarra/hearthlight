# Unfaded Wood illustrations

The cover frames the live clearing. Its branches stop at the title page so the map has clear edges during play. The smaller paintings carry through to the rules, tactics, actions and Fire health. Both images use white paper, multiplied over the game's parchment. Keep the grid in sync with the spot index in src/ui/icons.tsx.

Generated with the built-in image generation tool. The game uses JPEG copies of the original paintings.

## public/art/storybook/woodland.jpg

Use case: illustration-story. Asset type: a landscape 3:2 full bleed original woodland picture book page with ornamental botanical marginalia framing pure white empty space. Illustrate ONLY the outside margins. No text, absolutely no lettering or title. The ENTIRE CENTRAL 65% of the page must be blank pure white from top to bottom. This is an open border of gorgeous natural history illustrations curling in from the sides with the center left empty for the game underneath. Traditional heirloom English children's book art. Very fine, decisive sepia dip pen outlines and hand crosshatching with expressive, luminous layered transparent watercolor washes pooling softly in the tooth of paper. Autumn gold, olive, deep leafy green, rusty red berries, teal shadows. Keep the surrounding paper pure white and clean with no vignette, no sky or ground line, no landscape or distant trees. Not symmetrical.
Upper LEFT corner: from beyond the upper left edge a handsome gnarled oak bough reaches gently inward and bends down the outer left edge, forming a canopy of moss, clusters of beautifully painted oak leaves and acorns. Suspended by a short thin cord from this bough at about 13 percent from the left and one third down the page hangs a single gorgeous old brass camping lantern, glowing lemon yellow and warm amber, with a loose halo of luminous gold wash and tiny gold fireflies. Lantern about 15 percent of page height. Some leaves farther away from the lantern are only sepia pen outlines with no color as if the light brings the watercolor alive.
Upper RIGHT corner: delicate slightly drooping branch of leafy rowan with clusters of vermilion berries coming in from the right edge, with a small handsome European robin with a burnt orange breast perched upon it facing left toward the empty page. Branch reaches down the outside right edge. 
Lowest LEFT and RIGHT corners only: little forest floor vignettes growing out of the bottom edges at each corner. Left group of little vermilion red fly agaric toadstools against tall curling forest fern fronds, mossy stones and gold leaves. Right cluster of blackberries and red berries on thorny green briars, ferns, tawny mushrooms, little loose watercolor splatters. Both stay tight to the outer corners. Leave plenty of white space halfway up each side between upper and lower illustrations. All 4 illustrations bleed off the page edges naturally. Nothing in the middle. No box border, lines, shadows, lettering or characters other than that one little bird.

## public/art/storybook/spots.jpg

Use case: illustration-story. Asset type: one SQUARE sprite atlas for the illustrated tabletop game Unfaded Wood. Draw exactly SIXTEEN separate tiny storybook watercolor spot illustrations arranged as a perfectly regular FOUR COLUMN by FOUR ROW grid of identically sized square cells. Each picture centered inside its own square with blank white gutters and at least 10% padding on all four sides. No gridlines. No frames, no typography, NO lettering or numbers anywhere. The whole background is plain pure WHITE. Everything is small isolated objects to cut apart. Classic English woodland storybook illustrations with crisp lively fine sepia pen contours, hand hatching, gorgeous transparent watercolor pooling in burnt sienna, sap green, warm honey amber, muted woodland teal, and rich berry red. Bold, simple, handsome silhouettes, legible at stamp size. Only a few faint grounding tufts. Organic, exquisitely crafted, traditional, no digital gloss, no emoji or vector look. Each picture should fill about 80% of its cell.
Exact reading order:
ROW 1: (1) a row of three vivid dancing orange flames running along a short curved cobble path; (2) three large chestnut acorns hurtling diagonally up right with golden streaks trailing from them; (3) a tempting big juicy red berry with two green leaves and a trail of little red berries on the ground; (4) a tight little flight of three plump fuzzy golden bumblebees, one large one in front and looping dotted flight trails.
ROW 2: (1) swinging bronze bell with a tied red cord vibrating with sound; (2) woven wicker basket overflowing with red berries and green leaves; (3) a wooden lookout tower on a cart with two wagon wheels rolling to the right, pennant flying; (4) a dark extinguished antique brass lantern with a plume of curling blue-grey smoke.
ROW 3: (1) two overlapping cream playing cards each painted with a single gold star, little sparkles around them; (2) wild green thorn brambles and blackberries overtaking a winding stone path; (3) two red-fletched wooden arrows crossed in an X with a large bright acorn in the center; (4) a bright bronze lantern bursting in a radiating spray of orange sparks and flames.
ROW 4: (1) a long straight cobbled road running diagonally into the distance between two bright red-orange walls of fire; (2) bush of red berries launching sharp thorns outwards in every direction; (3) a golden straw beehive with a large swarm of striped bees billowing above it; (4) a small cheerful campfire with crossed birch logs and sparks rising.
Keep all 4 rows evenly spaced with identical height and all 4 columns equal width.

## public/art/enemies/enemies.jpg

1344×756 landscape 4×2 sprite sheet on pure `#FFFFFF` white background (no gridlines, borders, or text) replacing the monochrome pen-and-ink enemy emblems and supplying bespoke watercolor art for every enemy and boss. Keep crop boxes in sync with `ENEMY_ART_CELLS` in `src/ui/icons.tsx`.
- Row 1: `weasel` (Weasel Runner), `stoat` (Raccoon Raider; internal ID `stoat`), `crow` (Crow Flyer), `stoat_boss` (The Lantern Thief).
- Row 2: `briarback_boss` (The Pale Stag), `crow_boss` (Crow Matriarch), `gale_boss` (Gale Warden), `brute_boss` (Rootbound Brute).

## public/art/tiles/specials.jpg

1248×832 landscape 3×3 sprite sheet on pure `#FFFFFF` white background (no gridlines, borders, text, or scenic backdrops) regenerated to match the soft, airy sepia-ink watercolor wash of `acorn_tower.jpg`, `berry_patch.jpg`, and `tiles_and_relics.jpg`. Keep crop boxes in sync with `SPECIAL_ART_CELLS` in `src/ui/icons.tsx`.
- Row 1: `barricade`, `bramble_gate`, `lantern_bridge`.
- Row 2: `bell_post`, `watchfire`, `prism_post`.
- Row 3: `lookout`, `briar_hive`, `millwheel`.

## public/art/tiles/rare_specials.jpg

1248×832 landscape 2×2 sprite sheet on pure `#FFFFFF` white background (no gridlines, borders, text, or scenic backdrops) matching the soft sepia-ink watercolor wash of `specials.jpg` and `tiles_and_relics.jpg`. Keep crop boxes in sync with `SPECIAL_ART_CELLS` in `src/ui/icons.tsx`.
- Row 1: `flare_post`, `spark_lantern`.
- Row 2: `thorn_orchard`, `corner_trap`.

## public/art/tiles/tiles_and_relics.jpg

1248×832 landscape 3×2 sprite sheet on pure `#FFFFFF` white background (no gridlines, borders, or text) replacing the 3 inconsistent scenic-backdrop base tiles and the 3 mismatched reused relic icons. Keep crop boxes in sync with `TILE_ART_CELLS` and `RELIC_ART_CELLS` in `src/ui/icons.tsx`.
- Row 1 (base tiles): `path` (winding cobble path), `lantern` (isolated glowing brass lantern post), `beehive` (isolated straw skep beehive on wooden stool).
- Row 2 (relics): `winding_curse` (curling path in slowing mist), `golden_link` (golden chain loop with two glowing lanterns around berries), `overgrowth` (acorn tower wrapped in fruiting berry vines).
