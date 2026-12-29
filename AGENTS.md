# Hearthlight

Cozy storybook woodland defense: spend a shared berry budget on cards, squad upgrades, and lantern reach by day; defend incoming night waves.

## Commands
- `npm test` — Vitest unit, determinism, and rules checks.
- `npm run build` — TypeScript check and Vite production build.
- `npm run balance:compare -- [plan.json]` — paired campaign comparison (`--upgrade-matrix`, `--scaling-matrix`, `--scenarios`).

## Principles
- **End-to-end coherence over isolated wins.** Every rule must work from a fresh Day-1 run, in the UI, and in the metrics—never rely on one-off scenario crutches.
- **Make forecasts actionable.** Give players a chance to respond before the threat arrives. Check whether different responses pay off on different boards.
- **Protect the visual identity.** Unlit terrain is a crisp pen-and-ink map; light reveals living watercolor. Keep that contrast intact.
- **Minimal UI, plain English.** Skip redundant math/preview clutter (players can subtract) and avoid poetic or abstract jargon.
- **Single source of truth.** Game, HUD, and bots read rules and costs from `src/game/berryCardRules.ts` and `src/game/constants.ts`—avoid hardcoding numbers in docs or duplicate logic.
