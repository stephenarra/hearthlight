<p align="center">
  <img src="docs/screenshots/day.jpg" alt="Daytime gameplay: a watercolor clearing with towers, lanterns, and creeks surrounded by pen-and-ink forest, with a hand of cards below" width="100%" />
</p>

<h1 align="center">The Unfaded Wood</h1>

<p align="center">
  <strong>Shape the paths. Keep the warmth.</strong><br />
  A cozy storybook woodland strategy-roguelite built with React, Three.js, and TypeScript.
</p>

<p align="center">
  <a href="https://unfaded-wood.arraworld.workers.dev/"><strong>Play Unfaded Wood</strong></a>
</p>

---

Unlit woodland starts as a crisp black-and-white pen-and-ink map. Wherever firelight reaches, living watercolor blooms back across the clearing—grass turns green, creeks run blue, and old landmarks wake up. Sculpt incoming enemy paths, link Lanterns into Light Loops, draft cards and relics at Dawn, and hold the last Fire for **9 nights** (or push into **Endless Nights** after victory).

## How a Run Works

1. **Choose a Keeper, Map, and Opening Rule** — Pick one of four woodland Keepers, choose a preset, Daily, or seeded map, and pick 1 of 3 run-defining Opening Rules before Day 1 begins.
2. **Shape the Path** — Each day gives you a free **Path** tile to extend enemy routes through your defenses. Cross a straight creek to build a slowing **Bridge**, or use Redraw to redirect a path tip.
3. **Play Your Hand & Light the Clearing** — Play cards from your daily hand (buying extra plays with berries when needed). Link **Lanterns** to the Fire to reveal hidden raiders and enclose buildings inside **Light Loops** for bonuses.
4. **Survive the Night & Draft at Dawn** — Check the night forecast and press **Space** to ring the dusk bell. Collect berries from lit, unraided **Berry Patches** and draft new Specials, Tactics, Actions, or Relics on Dawn draft days.

<p align="center">
  <img src="docs/screenshots/night.jpg" alt="Nighttime gameplay: raiders and crows approach the lantern-lit clearing through the dark forest" width="100%" />
</p>

## Features

### Keepers

| <img src="public/art/keepers/badger.jpg" alt="Badger" width="72" /> | <img src="public/art/keepers/hare.jpg" alt="Hare" width="72" /> | <img src="public/art/keepers/otter.jpg" alt="Otter" width="72" /> | <img src="public/art/keepers/squirrel.jpg" alt="Squirrel" width="72" /> |
| :---: | :---: | :---: | :---: |
| **Badger** · *Iron Wick* | **Hare** · *Long Reach* | **Otter** · *River Warden* | **Squirrel** · *High Watch* |
| Tough Lanterns that burst and stun raiders when put out. Starts with **Barricade**. | Longer light links and one free Lantern move/relight per day. Starts with **Watchfire**. | Deadly slowing Bridges and richer creek Berry Patches. Starts with **Lantern Bridge**. | High-ground Acorn Tower bonus for range and damage. Starts with **Lookout Tower**. |

### Opening Rules

Each run offers **3 of 6** rules that reshape how you build:

- **The Empty Path** — Empty dry tiles beside paths grow damaging brambles at night.
- **The Crossfire** — Acorn Towers pierce straight down rows and columns through lit raiders.
- **The Last Light** — Put-out Lanterns burst, stun, and pay berries; arm lit Lanterns to relight at Dawn.
- **The Burning Road** — Straight stretches of path burn raiders; longer stretches hit harder.
- **The Thorn Garden** — Lit Berry Patches fire thorns at raiders, trading Dawn yield when they fire.
- **The Great Swarm** — Beehives pool into one swarm attacking lit raiders anywhere in connected light.

### Maps, Landmarks & Boss Arcs

- **11 Woodland Maps** — *Winding Creek*, *Forked Delta*, *Highland Ridge*, *Corner Refuge*, *Twin Bridges*, *Open Clearing*, *Twin Isles*, *Stone Gorge*, *Ancient Causeway*, *Mire Pools*, and *Third Path*—plus **Random**, **Daily**, and custom **Seed** runs tracked in a persistent **Stamp Book** (`localStorage`).
- **5 Landmarks** — *Old Watermill*, *Hollow Oak*, *Blackberry Bush*, *Sunken Bell*, and *Old Bee House*. Wild and harmful in the grey; helpful once painted into light.
- **3 Rotating Boss Arcs** (Day 5 → Day 9) — *Classic Arc* (*The Lantern Thief* → *The Pale Stag*), *Sky Arc* (*Crow Matriarch* → *Gale Warden*), and *Siege Arc* (*Twin Raccoons* → *Rootbound Brute*).
- **Forecasted Night Modifiers** — *Fog Bank*, *Heavy Rain*, *Crow Flock*, *Lantern Hunters*, and *New Moon* appear on Days 2, 4, 6, and 8.

### Cards & Relics

All card text, costs, and tuning live in [`src/game/rules.ts`](src/game/rules.ts) and [`src/game/constants.ts`](src/game/constants.ts).

- **Buildings (Permanent)** — Base *Path*, *Lantern*, *Acorn Tower*, *Beehive*, and *Berry Patch*, plus **13 Special** cards (9 common, 4 rare).
- **Tactics (One Night)** — *Fireline*, *Acorn Volley*, *Berry Bait*, *Loose Swarm*, and *Stun Bell*.
- **Actions** — *Early Harvest*, *Shift & Charge*, *Snuff & Draw*, and *Echo Tactic* (rare).
- **Relics** — **9 passive Relics** (4 common, 5 rare) including *Winding Curse*, *Golden Link*, *Bouncing Acorns*, *Loop Power*, and *Tidebreaker*.

## Controls

| Input | Action |
| --- | --- |
| Click / Tap | Select card, preview, and place on map |
| Drag / Scroll / Pinch | Pan and zoom the diorama camera |
| `Z` | Undo last planning step |
| `P` | Pocket / swap a card |
| `E` | Buy an extra play |
| `S` | Skip an unplaceable card |
| Hold `N` | Show light links |
| `Esc` | Cancel current selection or aiming mode |
| `Space` | Start night (Day) / Pause or resume (Night) |
| `1` / `2` | 1× / 2× speed during Night |

## Local Development

Requires Node.js 20+ and npm.

```bash
npm install
npm run dev
```

### Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the Vite dev server (default port `5173`) |
| `npm run build` | Type-check (`tsc --noEmit`) and build production bundle to `dist/` |
| `npm run preview` | Preview the production build locally |
| `npm test` | Run Vitest unit, determinism, and rules checks |
| `npm run test:watch` | Run Vitest in watch mode |
| `npm run balance` | Run the headless metrics suite (`scripts/metrics.ts`) |
| `npm run playtest:llm` | Run the headless playtest harness (`scripts/llm-playtest.ts`) |
| `npm run assets` | Rebuild procedural 3D `.glb` models via Blender (`scripts/build-assets.mjs`) |
| `npm run perf:browser` | Run the headless Chrome frame-timing check (`scripts/perf-browser.mjs`) |

You can inspect individual 3D models and lineups in the built-in Asset Studio by opening `?demo=studio` (optionally `&asset=<id>` or `&lineup=<name>`).

## Project Structure

```text
src/
  game/       Deterministic, UI-free simulation (sim.ts, rules.ts, constants.ts, mapGen.ts, waves.ts)
  render/     Three.js diorama engine, painterly ink/watercolor shaders, lightmap, GLB loader, critters
  ui/         Storybook HUD, Title screen, Planning Dock, sheets, watercolor icon atlases, postcard export
  demo/       3D Asset Studio (?demo=studio)
assets/
  blender/    Procedural Blender generators for props, landmarks, units, and foliage
  palette.json
public/
  art/        Watercolor illustrations (storybook border, keepers, enemies, tiles, relics)
  models/     Exported .glb assets and manifest.json
scripts/      Balance metrics, LLM playtest harness, Blender build runner, browser perf script
docs/         Story, art prompts, design system, roadmap, and metrics documentation
```

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite
- **3D & Rendering:** Three.js with custom ink-to-watercolor lightmap shaders and procedural textures
- **Assets:** Blender Python generators exported to `.glb` + illustrated watercolor sprite atlases
- **Testing & Tooling:** Vitest, headless deterministic Node simulation runner
- **Hosting:** Cloudflare Workers static assets ([`wrangler.jsonc`](wrangler.jsonc))

## Documentation

- [`AGENTS.md`](AGENTS.md) — Core project principles and quick commands
- [`docs/story.md`](docs/story.md) — Premise, Keepers, raiders, boss arcs, and copy guidelines
- [`docs/storybook-design-system.md`](docs/storybook-design-system.md) — Paper/pigment palette, typography, and interaction rules
- [`docs/storybook-art.md`](docs/storybook-art.md) & [`docs/card-art.md`](docs/card-art.md) — Watercolor illustration and sprite-sheet specs
- [`docs/metrics.md`](docs/metrics.md) — Headless balance baseline and watch list
- [`docs/roadmap.md`](docs/roadmap.md) — Design roadmap and completed milestones

## Archive

Legacy Hearthlight (`GameSim`), `Expedition`, and `Short Campaign` are preserved in git tag [`archive/legacy-and-prototypes`](https://github.com/stephenarra/unfaded-wood/tree/archive/legacy-and-prototypes). Earlier measurement notes from that build remain in `docs/core-metrics.md`, `docs/holistic-metrics.md`, `docs/design-measurements.md`, and `docs/playtest-notes-template.md`.
