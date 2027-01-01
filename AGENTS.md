# Unfaded Wood

Cozy storybook woodland strategy-roguelite on an ink-and-watercolour map. Keep the Fire lit for 9 nights. Raiders walk your path to reach it. Each day, lay more path and play cards for Lanterns and buildings that hit raiders in the light. Shape the paths. Keep the light.

## Commands
- `npm test`: Vitest unit, determinism, and rules checks.
- `npm run build`: TypeScript check and Vite production build.
- `npm run balance`: bots compare planning, ignoring the map's rule, and fixed daily routines.
- `npm run playtest:clarity`: an LLM playing a non-gamer tries the real screen.
- `npm run look`: same pictures of the same village, compared with the ones kept by `npm run look -- keep`. Use it for any change to how things are painted.
- `npm run replay -- <file>`: replay a run exported from the game.
- `npm run players`: what real players do on the live game, beside the bots.

## Reviewing and tuning
Follow [`docs/review-method.md`](docs/review-method.md) for any change to rules, cards, raiders, maps or the day screen, and add the result to its decision log.

## Principles
- **End-to-end coherence over isolated wins.** Every rule must work from a fresh Day-1 run, in the UI, and in the metrics. Never rely on one-off scenario crutches.
- **Make forecasts actionable.** Give players a chance to respond before the threat arrives. Check whether different responses pay off on different boards.
- **Protect the visual identity.** Unlit terrain is a crisp pen-and-ink map; light reveals living watercolor. Keep that contrast intact.
- **Every system earns its place.** Prefer removing or simplifying over adding. The core loop is: weave the path past your buildings, light it, and plan for this run's ground and raider.
- **One sentence per rule.** Every base rule fits in one sentence, and a map rule changes exactly one of them.
- **Minimal UI, plain English.** Skip redundant math/preview clutter (players can subtract) and avoid poetic or abstract jargon.
- **Define it, then make it.** [`docs/models.md`](docs/models.md) says what each thing looks like. To change a look, change its definition first, then make the 3D model and the 2D picture match.
- **Single source of truth.** Rules and their numbers live in `src/game/weave.ts`, and the map list in `src/game/rules.ts`. Game, HUD, and bots read them from there. Avoid hardcoding numbers in docs or duplicate logic.

## Archive
- The game before path weaving is preserved in git tag `archive/before-path-weaving`. Its berries, relic drafts, Crows, Berry Patches, Landmarks and Light Loops are gone from the code; get them from the tag. Today's relics are two places on the map.
- Legacy Hearthlight (`GameSim`), `Expedition`, and `Short Campaign` are preserved in git tag `archive/legacy-and-prototypes`.
- Paintings and 3D models the game no longer uses are in `assets/legacy/art` and `assets/legacy/models`, with the Blender scripts that made them. They are not shipped.
- Character and enemy 3D meshes remain in `src/render/meshes/unitMeshes.ts`.
- Bot measurements are explained in `docs/metrics.md`. Notes on older games are in `docs/archive/`.
