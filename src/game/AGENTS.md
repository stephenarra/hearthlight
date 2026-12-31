# `src/game`

- **Keep `Sim` deterministic and UI-free.** Route all actions through `sim.ts` commands with seeded RNG so headless runs (`npm run balance`), replays, and tests stay identical.
- **Rules live in `weave.ts`.** `planHits` decides every hit, so the forecast, the night and the bots always agree. Keep it that way.
- `sim.ts` and `src/render/DioramaEngine.ts` share `constants.ts`, `types.ts` and `audio.ts`. `mapGen.ts` still picks a few spots for things that are gone, so that each seed keeps its map.
