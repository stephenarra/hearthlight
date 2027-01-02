import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Sim } from '../game/sim';
import { MAPS, RUN_PLAYS_PER_DAY, getCardCategoryMeta } from '../game/rules';
import { PATH_PER_DAY } from '../game/rules';
import type { GameHudProps } from './GameHud';
import { getTip, guideStep } from './tips';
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
  it.each(MAPS.map((m) => [m.label, m.seed] as const))('%s: the first day opens with the Fire spotlight, then three steps, each staying until it is done', (_, seed) => {
    const sim = new Sim(seed);
    const tip = (seen: string[] = ['w-fire']) => getTip(sim.getRunSnapshot(), seen);
    const html = (seenTips: string[] = ['w-fire']) =>
      renderToStaticMarkup(<PlanningDock {...({ snap: sim.getRunSnapshot(), tips: true, seenTips } as unknown as GameHudProps)} />);
    const intro = html([]);
    expect(intro).toContain('is-spotlight');
    expect(intro).toContain('Keep the Fire lit for');
    expect(intro).toContain('Got it');
    expect(intro).not.toContain('Start night');
    expect(html()).toContain('Make the path longer');
    expect(html()).not.toContain('Got it');
    expect(renderDock(sim)).not.toContain('Make the path longer');
    expect(tip(['w-start'])).toBeNull();
    for (let left = PATH_PER_DAY; left > 0; left--) {
      expect(tip()).toMatchObject({ step: 1, text: expect.stringContaining(`${left} to go`) });
      // Only the path until it is laid: nothing to skip ahead to
      expect(html()).not.toContain('Start night');
      expect(html()).not.toContain('Beehive</span>');
      playSelectedCard(sim);
    }
    expect(tip()?.step).toBe(2);
    expect(html()).not.toContain('Start night');
    expect(html(['w-start'])).toContain('Start night');

    // A building that hits nobody does not finish the step; one that does moves on to the forecast.
    const weapon = (on: Sim) => on.handCards.find((c) => c.kind === 'acorn' || c.kind === 'hive')!.uid;
    sim.selectCard(weapon(sim));
    const spots = sim.grid.flat().map((t) => t.gridPos).filter((p) => sim.canPlaceCard(p, sim.activeCard!).valid);
    const seenSteps = new Set<number | undefined>();
    for (const spot of spots) {
      const day = new Sim(seed);
      for (let i = 0; i < PATH_PER_DAY; i++) playSelectedCard(day);
      day.selectCard(weapon(day));
      day.setHoveredTile(spot);
      // Pointing at a spot is not placing: the screen must not change under the pointer
      expect(guideStep(day.getRunSnapshot(), true, ['w-fire'])).toBe(2);
      expect(day.handleTileLeftClick(spot)).toBe(true);
      const step = getTip(day.getRunSnapshot(), ['w-fire'])?.step;
      const hits = day.previewHits().hits.some((h) => h.hits.some((x) => x.kind === 'acorn' || x.kind === 'hive'));
      expect(step).toBe(hits ? 3 : 2);
      expect(guideStep(day.getRunSnapshot(), true, ['w-fire'])).toBe(hits ? null : 2);
      seenSteps.add(step);
    }
    expect(seenSteps).toContain(3);
  });

  it('does not treat spent plays as blocked cards', () => {
    const sim = new Sim(MAPS[0].seed);
    sim.forceModifier = 'none';
    sim.startGame(MAPS[0].seed);
    while (sim.pathCard) playSelectedCard(sim);
    const laid = renderDock(sim);
    // Removed controls stay gone.
    for (const gone of ['Shorten path', 'Pick up end', 'Path options', 'Redraw instead', 'Keep for tomorrow', 'Buy one extra play']) expect(laid).not.toContain(gone);

    for (let i = 0; i < RUN_PLAYS_PER_DAY; i++) {
      const card = sim.handCards.find(c => c.kind === 'lantern') ?? sim.handCards[0];
      sim.selectCard(card.uid);
      playSelectedCard(sim);
    }
    const spent = renderDock(sim);
    expect(spent).not.toContain('>Skip<');
    expect(spent).not.toContain('class="hud-danger"');
    expect(spent).toContain('Start night');
    expect(spent).not.toContain('No plays left today');

    // Picking another card and pointing at the map says why nothing happens
    sim.selectCard(sim.handCards[0].uid);
    sim.setHoveredTile(sim.firePos);
    expect(renderDock(sim)).toContain('No plays left today');
  });

  it('never holds a new player who has used every play', () => {
    for (const { seed } of MAPS) {
      const sim = new Sim(seed);
      expect(guideStep(sim.getRunSnapshot(), true, ['w-fire'])).toBe(1);
      expect(guideStep({ ...sim.getRunSnapshot(), playsLeft: 0 }, true, ['w-fire'])).toBeNull();
      expect(guideStep(sim.getRunSnapshot(), false, ['w-fire'])).toBeNull();
    }
  });

  it('only makes Start night stand out when nothing useful is left to do', () => {
    const sim = new Sim(MAPS[0].seed);
    expect(renderDock(sim)).not.toContain('storybook-btn--bell');
    const done = { ...sim.getRunSnapshot(), playsLeft: 0, pathLeft: 0 };
    expect(renderToStaticMarkup(<PlanningDock {...({ snap: done } as GameHudProps)} />)).toContain('storybook-btn--bell');
  });

  it('labels path and building cards by where they go', () => {
    expect(getCardCategoryMeta({ kind: 'path' })).toMatchObject({ family: 'path', placement: 'End of path' });
    expect(getCardCategoryMeta({ kind: 'lantern' })).toMatchObject({ family: 'building', placement: 'Near light' });
    expect(getCardCategoryMeta({ kind: 'acorn' })).toMatchObject({ family: 'building', placement: 'In light' });

    const sim = new Sim(MAPS[0].seed);
    const html = renderDock(sim);
    expect(html).toContain('hud-hand-divider');
    expect(html).toContain('End of path');
  });

  it('formats the Day 2 relic tip with each relic as its own item', () => {
    const sim = new Sim(MAPS[0].seed);
    const snap = { ...sim.getRunSnapshot(), day: 2 };
    const html = renderToStaticMarkup(<PlanningDock {...({ snap, tips: true, seenTips: ['w-start'] } as unknown as GameHudProps)} />);
    expect(html).toContain('has-items');
    expect(html).toContain('tip-items');
    expect(html).toContain('Ember Heart');
    expect(html).toContain('Glowroot');
    expect(html).toContain('Two relics sleep in the dark.');
  });
});
