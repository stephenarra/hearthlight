import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Sim } from '../game/sim';
import { RUN_DEFAULT_SEEDS, RUN_PLAYS_PER_DAY, getCardCategoryMeta } from '../game/rules';
import { WEAVE_PATH_PER_DAY } from '../game/weave';
import type { GameHudProps } from './GameHud';
import { getTip } from './tips';
import { PlanningDock } from './PlanningDock';

function renderDock(sim: Sim) {
  const props = { snap: sim.getRunSnapshot() } as GameHudProps;
  return renderToStaticMarkup(<PlanningDock {...props} />);
}

function playSelectedCard(sim: Sim) {
  const tile = sim.grid.flat().find(t => !sim.canLiftPath(t.gridPos) && sim.canPlaceCard(t.gridPos, sim.activeCard!).valid);
  expect(tile).toBeDefined();
  expect(sim.handleTileLeftClick(tile!.gridPos)).toBe(true);
}

describe('planning controls', () => {
  it.each(RUN_DEFAULT_SEEDS.map((m) => [m.label, m.seed] as const))('%s: the first day takes three steps, each staying until it is done', (_, seed) => {
    const sim = new Sim(seed);
    const tip = (seen: string[] = []) => getTip(sim.getRunSnapshot(), seen);
    const html = (seenTips: string[] = []) => renderToStaticMarkup(<PlanningDock {...({ snap: sim.getRunSnapshot(), tips: true, seenTips } as unknown as GameHudProps)} />);
    expect(html()).toContain('Raiders walk this path to your Fire');
    expect(html()).not.toContain('Got it');
    expect(renderDock(sim)).not.toContain('Raiders walk this path to your Fire');
    expect(tip(['w-start'])).toBeNull();
    for (let left = WEAVE_PATH_PER_DAY; left > 0; left--) {
      expect(tip()).toMatchObject({ step: 1, text: expect.stringContaining(`${left} more path tile`) });
      playSelectedCard(sim);
    }
    expect(tip()?.step).toBe(2);

    // A building that hits nobody does not finish the step; one that does moves on to the forecast.
    const weapon = (on: Sim) => on.handCards.find((c) => c.kind === 'acorn' || c.kind === 'hive')!.uid;
    sim.selectCard(weapon(sim));
    const spots = sim.grid.flat().map((t) => t.gridPos).filter((p) => sim.canPlaceCard(p, sim.activeCard!).valid);
    const seenSteps = new Set<number | undefined>();
    for (const spot of spots) {
      const day = new Sim(seed);
      for (let i = 0; i < WEAVE_PATH_PER_DAY; i++) playSelectedCard(day);
      day.selectCard(weapon(day));
      expect(day.handleTileLeftClick(spot)).toBe(true);
      const step = getTip(day.getRunSnapshot())?.step;
      const hits = day.planWeave().hits.some((h) => h.hits.some((x) => x.kind === 'acorn' || x.kind === 'hive'));
      expect(step).toBe(hits ? 3 : 2);
      seenSteps.add(step);
    }
    expect(seenSteps).toContain(3);
  });

  it('offers picking up the path end, and does not treat spent plays as blocked cards', () => {
    const sim = new Sim(RUN_DEFAULT_SEEDS[0].seed);
    for (let i = 0; i < WEAVE_PATH_PER_DAY; i++) playSelectedCard(sim);
    const laid = renderDock(sim);
    expect(laid).toContain('Pick up end');
    // Removed controls stay gone.
    for (const gone of ['Path options', 'Redraw instead', 'Keep for tomorrow', 'Buy one extra play']) expect(laid).not.toContain(gone);

    for (let i = 0; i < RUN_PLAYS_PER_DAY; i++) {
      const card = sim.handCards.find(c => c.kind === 'lantern') ?? sim.handCards[0];
      sim.selectCard(card.uid);
      playSelectedCard(sim);
    }
    const spent = renderDock(sim);
    expect(spent).not.toContain('>Skip<');
    expect(spent).not.toContain('class="hud-danger"');
    expect(spent).toContain('Start night');
  });

  it('labels path and building cards by where they go', () => {
    expect(getCardCategoryMeta({ kind: 'path' })).toMatchObject({ family: 'path', placement: 'End of path' });
    expect(getCardCategoryMeta({ kind: 'lantern' })).toMatchObject({ family: 'building', placement: 'Near your light' });
    expect(getCardCategoryMeta({ kind: 'acorn' })).toMatchObject({ family: 'building', placement: 'In light' });

    const sim = new Sim(RUN_DEFAULT_SEEDS[0].seed);
    const html = renderDock(sim);
    expect(html).toContain('hud-hand-divider');
    expect(html).toContain('End of path');
  });
});
