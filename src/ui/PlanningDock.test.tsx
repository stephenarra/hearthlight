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
  it('guides new players through the first plays', () => {
    const sim = new Sim(RUN_DEFAULT_SEEDS[0].seed);
    const snap = sim.getRunSnapshot();
    expect(getTip(snap)?.id).toBe('w-goal');
    const html = (seenTips: string[]) => renderToStaticMarkup(<PlanningDock {...({ snap, tips: true, seenTips } as unknown as GameHudProps)} />);
    expect(html([])).toContain('Raiders walk this path to your Fire');
    expect(html(['w-goal'])).not.toContain('Raiders walk this path to your Fire');
    expect(renderDock(sim)).not.toContain('Raiders walk this path to your Fire');
    playSelectedCard(sim);
    const next = getTip(sim.getRunSnapshot(), ['w-goal']);
    expect(next).not.toBeNull();
    expect(next!.id).not.toBe('w-goal');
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
