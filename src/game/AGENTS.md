# `src/game`

- **Keep `Sim` deterministic and UI-free.** Route all actions through `sim.ts` commands with seeded RNG so headless runs (`npm run balance`), replays, and tests stay identical.
- **Rules live in `weave.ts`.** `planHits` decides every hit, so the forecast, the night and the bots always agree. Keep it that way.
- `sim.ts` and `src/render/DioramaEngine.ts` share `constants.ts`, `types.ts` and `audio.ts`. `sim.ts` still holds code from the game before path weaving; check that a path is reached before you rely on it.
