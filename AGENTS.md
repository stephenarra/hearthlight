# Unfaded Wood

Cozy storybook woodland strategy-roguelite: sculpt incoming enemy paths through an unlit pen-and-ink map, expand lit watercolor terrain with Lanterns and Light Loops, place towers and Berry Patches on lit tiles, and defend the Fire across 9 nights. Shape the paths. Keep the warmth.

## Commands
- `npm test` — Vitest unit, determinism, and rules checks.
- `npm run build` — TypeScript check and Vite production build.
- `npm run balance` — do runs ask for different plans? (`-- --quick` while tuning, `-- --full` to decide, `-- --without` to test what each system adds.)
- `npm run playtest:clarity` — an LLM playing a non-gamer tries the real screen.
- `npm run replay -- <file>` — replay a run exported from the game.

## Reviewing and tuning
Follow [`docs/review-method.md`](docs/review-method.md) for any change to rules, cards, raiders, maps or the day screen, and add the result to its decision log.

## Principles
- **End-to-end coherence over isolated wins.** Every rule must work from a fresh Day-1 run, in the UI, and in the metrics—never rely on one-off scenario crutches.
- **Make forecasts actionable.** Give players a chance to respond before the threat arrives. Check whether different responses pay off on different boards.
- **Protect the visual identity.** Unlit terrain is a crisp pen-and-ink map; light reveals living watercolor. Keep that contrast intact.
- **Every system earns its place.** Prefer removing or simplifying over adding. The core loop is: lengthen the path, light it, put towers beside it.
- **Minimal UI, plain English.** Skip redundant math/preview clutter (players can subtract) and avoid poetic or abstract jargon.
- **Single source of truth.** Game, HUD, and bots read rules and costs from `src/game/rules.ts` and `src/game/constants.ts`—avoid hardcoding numbers in docs or duplicate logic.

## Archive
- Legacy Hearthlight (`GameSim`), `Expedition`, and `Short Campaign` are preserved in git tag `archive/legacy-and-prototypes`.
- Character and enemy 3D meshes remain in `src/render/meshes/unitMeshes.ts`.
- Experimentation notes live in `docs/core-metrics.md` and `docs/holistic-metrics.md`.
