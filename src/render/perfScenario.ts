import type { Sim } from '../game/sim';
import { gridDist } from '../game/constants';
import { getTowerRange, isWithinTowerRange, RUN_MAX_DAYS } from '../game/rules';
import type { GridPos } from '../game/types';

// The browser benchmark plays the same queue and waves as a player. Do not inject
// enemies or bypass planning, as that misses the cost of a developed village.
function playCard(sim: Sim): boolean {
  const card = sim.activeCard;
  if (!card) return false;
  let best: GridPos | null = null;
  let bestScore = -Infinity;
  const route = sim.pathheads.flatMap(head => head.tiles);
  for (const row of sim.grid) for (const tile of row) {
    const p = tile.gridPos;
    if (!sim.canPlaceCard(p, card).valid) continue;
    const dist = gridDist(p, sim.firePos);
    let score = -dist;
    if (card.kind === 'acorn' || card.kind === 'hive') {
      const range = getTowerRange(tile.elevation);
      score += 4 * route.filter(t => isWithinTowerRange(p, t, range)).length;
    } else if (card.kind === 'lantern') {
      score += 2 * dist + route.filter(t => gridDist(p, t) < 2).length;
    } else if (card.kind === 'patch') {
      score = dist;
    }
    if (score > bestScore) {
      bestScore = score;
      best = p;
    }
  }
  return best ? sim.placeActiveCardAt(best) : sim.skipActiveCard();
}

export function playPerfNight(sim: Sim, target = 1): boolean {
  if (!Number.isInteger(target) || target < 1 || target > RUN_MAX_DAYS) return false;
  sim.startGame(9003);
  for (let day = 1; day <= target; day++) {
    if (sim.runRuleChoices.length) sim.pickRunRule(sim.runRuleChoices[0]);
    // Play the whole hand, buying extra plays while the berries last.
    while (sim.activeCard) {
      if (!sim.pathCard && sim.playsLeft === 0 && !sim.buyExtraPlay()) break;
      if (!playCard(sim)) return false;
    }
    if (!sim.ringBell()) return false;
    sim.drainEvents();
    for (let step = 0; step < 60 * 120 && sim.phase === 'NIGHT_PHASE'; step++) {
      sim.step(1 / 60);
      if (day === target && sim.enemies.length) return true;
    }
    if (sim.draftChoices.length) sim.pickDraft(0);
    if (!sim.continueFromDawn()) return false;
  }
  return false;
}
