# `src/game`

- **Keep `GameSim` deterministic and UI-free.** Route all actions through `sim.ts` commands with seeded RNG so headless runs, replays, and future multiplayer stay identical.
