# `src/game`

- **Keep `Sim` deterministic and UI-free.** Route all actions through `sim.ts` commands with seeded RNG so headless runs (`npm run balance`), replays, and tests stay identical.
- Shared engine modules (`constants.ts`, `mapGen.ts`, `network.ts`, `types.ts`, `audio.ts`, `pathfinding.ts`, `waves.ts`) power `Sim` and `src/render/DioramaEngine.ts`.
