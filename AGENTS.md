# Hearthlight

Cozy storybook woodland strategy-roguelite (**Trailcraft**): sculpt incoming enemy trails through an unlit pen-and-ink map, expand lit watercolor terrain with Lanterns and Light Loops, place towers and Berry Patches on lit tiles, and defend the Hearth across 9 nights.

## Commands
- `npm test` — Vitest unit, determinism, and rules checks.
- `npm run build` — TypeScript check and Vite production build.
- `npm run balance:trail` — headless 240-run Trailcraft metrics suite (`scripts/trail-metrics.ts`).

## Principles
- **End-to-end coherence over isolated wins.** Every rule must work from a fresh Day-1 run, in the UI, and in the metrics—never rely on one-off scenario crutches.
- **Make forecasts actionable.** Give players a chance to respond before the threat arrives. Check whether different responses pay off on different boards.
- **Protect the visual identity.** Unlit terrain is a crisp pen-and-ink map; light reveals living watercolor. Keep that contrast intact.
- **Minimal UI, plain English.** Skip redundant math/preview clutter (players can subtract) and avoid poetic or abstract jargon.
- **Single source of truth.** Game, HUD, and bots read rules and costs from `src/game/trailRules.ts` and `src/game/constants.ts`—avoid hardcoding numbers in docs or duplicate logic.

## Archive
- Legacy Hearthlight (`GameSim`), `Expedition`, and `Short Campaign` are preserved in git tag `archive/legacy-and-prototypes`.
- Character and enemy 3D meshes remain in `src/render/meshes/unitMeshes.ts`.
- Experimentation notes live in `docs/core-metrics.md`, `docs/holistic-metrics.md`, `docs/playtest-notes-template.md`, and `docs/trailcraft-metrics.md`.
