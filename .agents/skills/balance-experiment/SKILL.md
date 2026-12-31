---
name: balance-experiment
description: >-
  Review or tune the game with paired, repeatable evidence. Use when changing
  rules, costs, cards, raiders, waves, maps or the day screen; when
  asked whether runs feel different, whether something is too complex, or
  whether a system is worth keeping; or when reading `npm run balance` output.
---

# Balance experiment

Read [docs/review-method.md](../../../docs/review-method.md) first and follow its steps. Read [docs/metrics.md](../../../docs/metrics.md) before quoting any number.

Before you finish:

1. The change was compared on the same maps, then confirmed on maps not used for tuning.
2. Results give the win rates, the number of maps and runs, and which raiders and map rules were played. A difference you cannot tell from luck is "can't tell".
3. You said what bots cannot show: fun, clarity, and features bots never use.
4. `npm test` and `npm run build` pass, and one fresh Day-1 run was checked in the browser.
5. The decision log at the end of `docs/review-method.md` has a new line, including ideas that failed.
