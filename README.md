<h1 align="center">The Unfaded Wood</h1>

<p align="center">
  <strong>Shape the paths. Keep the light.</strong><br />
  A cozy storybook woodland strategy-roguelite built with React, Three.js, and TypeScript.
</p>

<p align="center">
  <a href="https://unfaded-wood.arraworld.workers.dev/"><strong>Play Unfaded Wood</strong></a>
</p>

<p align="center">
  <img src="docs/screenshots/night.jpg" width="960" alt="Night 6: black ink raiders follow the path toward a small village. Where the firelight reaches, the map is in colour and the first raiders are being hit." />
</p>

---

The wood is a black-and-white pen drawing. Where firelight reaches, it turns to living watercolour. Raiders walk your path toward the Fire. Keep it lit for **9 nights**.

## How a Run Works

Each day:

1. **Lay path.** Add a few tiles to the end of the path. You can also tap the ring at its end to take a tile back and lay it somewhere better.
2. **Play cards.** A **Lantern** lights more ground. An **Acorn Tower** reaches far. A **Beehive** reaches less far but hits harder.
3. **Check the forecast, then start the night.** At the top you can see who will be stopped and who needs more damage.

The rules that matter:

- Buildings go on lit ground and only hit raiders in the light. Light comes from the Fire and Lanterns.
- A building hits a raider once each time the path brings the raider into its reach. To hit again, the path must leave and come back.
- The same kind of building twice in a row does half damage.
- The path cannot climb high ground. A building up there reaches farther.
- Brambles hurt raiders that walk through them, even in the dark.
- Two relics lie in the dark. The first one your light reaches wakes up and changes a rule for the rest of the run. The other stays asleep.
- Each run has one special raider, known from Day 1. A **Mole** cannot be hit until it comes up near the Fire. Each building can only hit a **Boar** once.
- The **Pale Stag** comes alone at the end of Night 5. Lanterns next to the path go out when it comes, so light the path from two tiles away. The **Root Brute** comes alone at the end of the last night. It walks straight from the path’s end to the Fire, flattening what’s in the way, so choose where your path ends.

### Map Rules

Some maps change one rule:

- **Night Bees:** Beehives only sting raiders in the dark. Acorn Towers still need light.
- **Thorn Trail:** Path you pick up grows into brambles. You don't get the tile back.

### Relics

- **Ember Heart:** Light burns raiders on every lit path tile.
- **Glowroot:** Buildings hit harder while your path is short.

### Maps

**Play** starts the map shown under it. Finish a game to choose between four maps, reach Night 5 for **modifiers** and the **Daily**, and win for **random maps** and **seeds**. Wins on the menu maps are kept in the **Stamp Book**, on your device.

Hare wanders the lit ground, and Squirrel joins once you place an Acorn Tower. They are scenery.

All rules and their numbers are in [`src/game/weave.ts`](src/game/weave.ts). The map list and other shared numbers are in [`src/game/rules.ts`](src/game/rules.ts).

## Controls

| Input | Action |
| --- | --- |
| Click / Tap | Pick a card, then place it |
| Drag / Scroll / Pinch | Move and zoom the map |
| Arrow keys, Enter | Move on the map and place |
| `+` / `-` | Zoom |
| `Z` | Undo |
| `Esc` | Cancel |
| `Space` | Start the night, or pause it |
| `1` / `2` | Night speed |

## Local Development

Requires Node.js 20+ and npm.

```bash
npm install
npm run dev
```

### Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the Vite dev server |
| `npm run build` | Type-check and build to `dist/` |
| `npm run preview` | Preview the production build |
| `npm test` | Run the unit, determinism and rules tests |
| `npm run test:watch` | Run the tests in watch mode |
| `npm run balance` | Let bots compare planning with simpler habits (see [`docs/metrics.md`](docs/metrics.md)) |
| `npm run replay -- <file>` | Replay a run exported from the game |
| `npm run players` | Report on real players from the live game's play data (see [`docs/metrics.md`](docs/metrics.md#the-players-report)) |
| `npm run playtest:clarity` | An LLM playing a non-gamer tries the real screen (`--style jumper` or `--style reader`; calls a model through `opencode`) |
| `npm run assets` | Rebuild the 3D `.glb` models with Blender |
| `npm run look` | Take the same pictures of the same village and compare them with the ones kept by `npm run look -- keep`; `-- time` measures frames |
| `npm run perf:browser` | Check frame timing in headless Chrome (run `npm run build` first) |

To look at single 3D models, open `?demo=studio` (optionally `&asset=<id>` or `&lineup=<name>`).

## Project Structure

```text
src/
  game/       Rules and the deterministic, UI-free simulation (weave.ts, rules.ts, sim.ts)
  render/     Three.js diorama, ink and watercolour drawing, lightmap, animals
  ui/         HUD, title screen, planning dock, sheets, tips, run painting
  demo/       3D Asset Studio (?demo=studio)
assets/
  blender/    Blender generators for props, units and foliage
public/
  art/        Watercolour illustrations
  models/     Exported .glb models and manifest.json
scripts/      Balance bots, replay, clarity playtest, screenshot tours, asset build, performance check
docs/         Story, art and design notes, review method and measurements
```

The code for the earlier game's berries, relics, drafts, Crows and Berry Patches is no longer in the repo; it is kept in a git tag (see Archive below). Relics may come back in a new form.

## Tech Stack

- **Frontend:** React, TypeScript, Vite
- **3D:** Three.js with custom ink-to-watercolour shaders
- **Assets:** Blender Python generators exported to `.glb`, plus watercolour sprite sheets
- **Testing:** Vitest and a headless deterministic simulation
- **Hosting:** Cloudflare Workers static assets ([`wrangler.jsonc`](wrangler.jsonc))

## Documentation

- [`AGENTS.md`](AGENTS.md): project principles and commands
- [`docs/story.md`](docs/story.md): premise, neighbors, raiders and copy rules
- [`docs/style.md`](docs/style.md): the look of the board, ink and watercolour
- [`docs/models.md`](docs/models.md): what each thing looks like, for its 3D model and its picture
- [`docs/storybook-design-system.md`](docs/storybook-design-system.md): paper, pigment, type and controls
- [`docs/storybook-art.md`](docs/storybook-art.md): illustration and sprite-sheet notes
- [`docs/review-method.md`](docs/review-method.md): how we review and tune, and the decision log
- [`docs/metrics.md`](docs/metrics.md): what the bots measure and what they cannot

## Archive

- The game before path weaving is preserved in git tag `archive/before-path-weaving`.
- Legacy Hearthlight (`GameSim`), `Expedition`, and `Short Campaign` are in git tag [`archive/legacy-and-prototypes`](https://github.com/stephenarra/unfaded-wood/tree/archive/legacy-and-prototypes).
- Notes about older games are in [`docs/archive/`](docs/archive/).
