import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Sim } from '../game/sim';
import { RUN_DEFAULT_SEEDS, RUN_PLAYS_PER_DAY, getCardCategoryMeta } from '../game/rules';
import type { GameHudProps } from './GameHud';
import { getTip } from './tips';
import { PlanningDock } from './PlanningDock';
import { AfterNight } from './GameSheets';

function renderDock(sim: Sim) {
  const props = { snap: sim.getRunSnapshot() } as GameHudProps;
  return renderToStaticMarkup(<PlanningDock {...props} />);
}

function playSelectedCard(sim: Sim) {
  const tile = sim.grid.flat().find(t => sim.canPlaceCard(t.gridPos, sim.activeCard!).valid);
  expect(tile).toBeDefined();
  expect(sim.handleTileLeftClick(tile!.gridPos)).toBe(true);
}

describe('planning controls', () => {
  it('guides new players through the first plays', () => {
    const sim = new Sim(RUN_DEFAULT_SEEDS[0].seed);
    const snap = sim.getRunSnapshot();
    expect(getTip(snap)?.id).toBe('goal');
    const html = (seenTips: string[]) => renderToStaticMarkup(<PlanningDock {...({ snap, tips: true, seenTips } as unknown as GameHudProps)} />);
    expect(html([])).toContain('Keep the Fire lit');
    expect(html(['goal'])).not.toContain('Keep the Fire lit');
    expect(renderDock(sim)).not.toContain('Keep the Fire lit');
    playSelectedCard(sim);
    expect(getTip(sim.getRunSnapshot())?.id).toBe('build');
  });

  it('suggests the available light source when the opening bridge is out of reach', () => {
    const sim = new Sim(RUN_DEFAULT_SEEDS[6].seed);
    sim.pickRunRule(sim.runRuleChoices[0]);
    sim.pathCard = (sim as any).makeCard('path', 'lantern_bridge');
    sim.selectCard(sim.pathCard!.uid);
    const lantern = sim.handCards.find(c => c.kind === 'lantern')!;
    expect(renderDock(sim)).toContain(`Try ${lantern.name} near the end of a path first.`);
    sim.selectCard(lantern.uid);
    playSelectedCard(sim);
    sim.selectCard(sim.pathCard!.uid);
    expect(renderDock(sim)).toContain('Pick a marked spot at the end of a path.');
  });

  it('offers path controls, then card saving, without treating spent plays as blocked cards', () => {
    const sim = new Sim(RUN_DEFAULT_SEEDS[0].seed);
    expect(renderDock(sim)).not.toContain('Path options');
    expect(renderDock(sim)).not.toContain('Buy one extra play');
    sim.pickRunRule('crossfire');
    (sim as any).beginDay(3);
    const opening = renderDock(sim);
    expect(opening).toContain('Redraw instead');
    expect(opening).not.toContain('aria-label="Path 1"');
    expect(opening).not.toContain('Keep for tomorrow');
    sim.selectPath(null, true);
    expect(renderDock(sim)).toContain('aria-label="Path 1"');
    sim.handleEscape();

    playSelectedCard(sim);
    expect(sim.playsLeft).toBe(RUN_PLAYS_PER_DAY);
    const hand = renderDock(sim);
    expect(hand).not.toContain('Path options');
    expect(hand).toContain('Keep for tomorrow');

    for (let i = 0; i < RUN_PLAYS_PER_DAY; i++) playSelectedCard(sim);
    const spent = renderDock(sim);
    expect(spent).not.toContain('>Skip<');
    expect(spent).toContain('Start night');
    expect(spent).toContain('Buy one extra play');
  });

  it('shows the saved card and distinguishes taking it from swapping it', () => {
    const sim = new Sim(RUN_DEFAULT_SEEDS[0].seed);
    sim.pickRunRule(sim.runRuleChoices[0]);
    sim.day = 2;
    const card = sim.handCards[0];
    sim.selectCard(card.uid);
    expect(sim.pocketOrSwapActiveCard()).toBe(true);
    expect(renderDock(sim)).toContain('Swap for ' + card.name);
    sim.selectCard(sim.pathCard!.uid);
    expect(renderDock(sim)).toContain('Take ' + card.name);
  });

  it('labels path and building cards by where they go', () => {
    expect(getCardCategoryMeta({ kind: 'path' })).toMatchObject({ family: 'path', placement: 'End of path' });
    expect(getCardCategoryMeta({ kind: 'lantern' })).toMatchObject({ family: 'building', placement: 'Near your light' });
    expect(getCardCategoryMeta({ kind: 'acorn' })).toMatchObject({ family: 'building', placement: 'In light' });

    const sim = new Sim(RUN_DEFAULT_SEEDS[0].seed);
    sim.pickRunRule(sim.runRuleChoices[0]);
    const html = renderDock(sim);
    expect(html).toContain('hud-hand-divider');
    expect(html).toContain('End of path');
  });
});

describe('dawn rewards', () => {
  it('labels why each option is offered and what it replaces', () => {
    const sim = new Sim(RUN_DEFAULT_SEEDS[0].seed);
    sim.pickRunRule(sim.runRuleChoices[0]);
    sim.ringBell();
    for (let i = 0; i < 9000 && sim.phase === 'NIGHT_PHASE'; i++) { sim.fireHp = sim.fireMaxHp; sim.step(1 / 60); }
    expect(sim.phase).toBe('DAWN_PHASE');
    const snap = sim.getRunSnapshot();
    const option = { rarity: 'common' as const, shortDesc: 'x' };
    const draftChoices = [
      { ...option, role: 'fits' as const, worksWith: 'Works with your 3 path corners', replaces: 'Acorn Tower', kind: 'card' as const, specialId: 'lookout' as const, cardKind: 'acorn' as const, name: 'Lookout' },
      { ...option, role: 'new' as const, replaces: null, kind: 'relic' as const, relicId: 'overgrowth' as const, name: 'Overgrowth' },
    ];
    const html = renderToStaticMarkup(<AfterNight {...({ snap: { ...snap, draftChoices } } as unknown as GameHudProps)} />);
    expect(html).toContain('Works with your 3 path corners');
    expect(html).toContain('Replaces Acorn Tower');
    expect(html).toContain('Something new');

    // A fit with nothing true to name gets no label, like an option with no role.
    const plain = [{ ...option, role: 'fits' as const, replaces: 'Lantern', kind: 'card' as const, specialId: 'watchfire' as const, cardKind: 'lantern' as const, name: 'Watchfire' }];
    const unlabelled = renderToStaticMarkup(<AfterNight {...({ snap: { ...snap, draftChoices: plain } } as unknown as GameHudProps)} />);
    expect(unlabelled).not.toContain('hud-draft-role');
    expect(unlabelled).toContain('Replaces Lantern');
  });
});
