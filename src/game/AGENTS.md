# `src/game`

- **Keep `TrailSim` deterministic and UI-free.** Route all actions through `trailSim.ts` commands with seeded RNG so headless runs (`npm run balance:trail`), replays, and tests stay identical.
- Shared engine modules (`constants.ts`, `mapGen.ts`, `network.ts`, `types.ts`, `audio.ts`, `pathfinding.ts`, `waves.ts`) power `TrailSim` and `src/render/DioramaEngine.ts`.
