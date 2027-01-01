import type { Sim } from '../game/sim';
import { gridDist } from '../game/constants';
import { RUN_MAX_DAYS } from '../game/rules';
import type { Card } from '../game/runTypes';
import type { GridPos } from '../game/types';

// The browser benchmark builds a village with the same cards a player gets, then
// rings the bell on a late night. It plays roughly, not well, so the Fire is kept
// from going out: a rules change must not stop the benchmark from getting there.
const KEEP_LIT = 999;

/** Open tiles that are plenty to carry on a path into. */
const ROOM = 30;

/** How many open tiles, up to ROOM, the path could still get to from here. */
function openFrom(sim: Sim, from: GridPos): number {
  const seen = new Set([from]);
  const key = new Set([`${from.x},${from.y}`]);
  for (const p of seen) {
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const t = sim.grid[p.y + dy]?.[p.x + dx];
      if (seen.size >= ROOM || !t || t.tileId !== 'meadow' || t.isCliff || t.terrain === 'creek') continue;
      if (!key.has(`${t.gridPos.x},${t.gridPos.y}`)) {
        key.add(`${t.gridPos.x},${t.gridPos.y}`);
        seen.add(t.gridPos);
      }
    }
  }
  return seen.size;
}

/** Places the card on its best looking spot; false if it has none. */
function playCard(sim: Sim, card: Card): boolean {
  sim.selectCard(card.uid);
  const path = sim.pathheads[0].tiles;
  let best: GridPos | null = null;
  let bestScore = -Infinity;
  for (const { gridPos: p } of sim.grid.flat()) {
    if (!sim.canPlaceCard(p, card).valid) continue;
    let score: number;
    if (card.kind === 'lantern') {
      // Far out, beside the path, where it lights new ground.
      score = 3 * gridDist(p, sim.firePos) + path.filter(t => gridDist(p, t) < 3).length;
    } else if (card.kind === 'path') {
      // Keep winding near the Fire, without walking into a dead end.
      score = 10 * Math.min(ROOM, openFrom(sim, p)) - gridDist(p, sim.firePos);
    } else {
      const plan = sim.previewHits(p, card);
      score = plan.damage + plan.special.damage + path.filter(t => gridDist(p, t) <= 2.5).length;
    }
    if (score > bestScore) {
      bestScore = score;
      best = p;
    }
  }
  return !!best && sim.placeActiveCardAt(best);
}

/** Plays up to `target`, then runs that night until half its raiders are out. */
export function playPerfNight(sim: Sim, target = 1): boolean {
  if (!Number.isInteger(target) || target < 1 || target > RUN_MAX_DAYS) return false;
  sim.startGame(9003);
  for (let day = 1; day <= target; day++) {
    // All the path first, then as many cards as the day allows.
    while (sim.pathCard && playCard(sim, sim.pathCard));
    while (sim.playsLeft > 0 && sim.handCards.some(card => playCard(sim, card)));
    sim.fireHp = KEEP_LIT;
    if (!sim.ringBell()) return false;
    sim.drainEvents();
    const { enemiesTotal } = sim.getRunSnapshot();
    for (let step = 0; step < 60 * 180 && sim.phase === 'NIGHT_PHASE'; step++) {
      sim.step(1 / 60);
      sim.drainEvents(); // or the renderer gets every past night's effects at once
      if (day === target && sim.enemies.length >= enemiesTotal / 2) return true;
    }
    if (!sim.continueFromDawn()) return false;
  }
  return false;
}
