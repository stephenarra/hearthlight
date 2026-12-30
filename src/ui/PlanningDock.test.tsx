import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Sim } from '../game/sim';
import { RUN_DEFAULT_SEEDS, RUN_PLAYS_PER_DAY, getCardCategoryMeta } from '../game/rules';
import type { GameHudProps } from './GameHud';
import { PlanningDock } from './PlanningDock';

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
  it('suggests the available light source when the opening bridge is out of reach', () => {
    const sim = new Sim(RUN_DEFAULT_SEEDS[0].seed, 'otter');
    sim.pickRunRule(sim.runRuleChoices[0]);
    const lantern = sim.handCards.find(c => c.kind === 'lantern')!;
    expect(renderDock(sim)).toContain(`Try ${lantern.name} near a path tip first.`);
    sim.selectCard(lantern.uid);
    playSelectedCard(sim);
    sim.selectCard(sim.pathCard!.uid);
    expect(renderDock(sim)).toContain('Pick a mark by a path tip.');
  });

  it('offers path controls, then card saving, without treating spent plays as blocked cards', () => {
    const sim = new Sim(RUN_DEFAULT_SEEDS[0].seed, 'badger');
    sim.pickRunRule(sim.runRuleChoices[0]);
    const opening = renderDock(sim);
    expect(opening).toContain('Path options');
    expect(opening).not.toContain('Save for later');

    playSelectedCard(sim);
    expect(sim.playsLeft).toBe(RUN_PLAYS_PER_DAY);
    const hand = renderDock(sim);
    expect(hand).not.toContain('Path options');
    expect(hand).toContain('Save for later');

    for (let i = 0; i < RUN_PLAYS_PER_DAY; i++) playSelectedCard(sim);
    const spent = renderDock(sim);
    expect(spent).not.toContain('>Skip<');
    expect(spent).toContain('Start night');
    expect(spent).toContain('Buy one extra play');
  });

  it('shows the saved card and distinguishes taking it from swapping it', () => {
    const sim = new Sim(RUN_DEFAULT_SEEDS[0].seed, 'badger');
    sim.pickRunRule(sim.runRuleChoices[0]);
    const card = sim.handCards[0];
    sim.selectCard(card.uid);
    expect(sim.pocketOrSwapActiveCard()).toBe(true);
    expect(renderDock(sim)).toContain('Swap for ' + card.name);
    sim.selectCard(sim.pathCard!.uid);
    expect(renderDock(sim)).toContain('Take ' + card.name);
  });

  it('distinguishes permanent, tonight, and board-action cards by duration and placement', () => {
    expect(getCardCategoryMeta({ kind: 'path' })).toMatchObject({
      family: 'path',
      duration: 'Permanent',
      placement: 'Path tip',
      isTemporary: false,
    });
    expect(getCardCategoryMeta({ kind: 'lantern' })).toMatchObject({
      family: 'building',
      duration: 'Permanent',
      placement: 'Links to light',
      isTemporary: false,
    });
    expect(getCardCategoryMeta({ kind: 'acorn' })).toMatchObject({
      family: 'building',
      duration: 'Permanent',
      placement: 'Lit tile',
      isTemporary: false,
    });
    expect(getCardCategoryMeta({ kind: 'tactic', tacticId: 'berry_bait' })).toMatchObject({
      family: 'tactic',
      duration: 'Tonight (5 hits)',
      placement: 'On path',
      isTemporary: true,
    });
    expect(getCardCategoryMeta({ kind: 'tactic', tacticId: 'loose_swarm' })).toMatchObject({
      family: 'tactic',
      duration: 'Tonight',
      placement: 'Path or lit',
      isTemporary: true,
    });
    expect(getCardCategoryMeta({ kind: 'action', actionId: 'shift_fire' })).toMatchObject({
      family: 'action',
      duration: 'Tonight',
      placement: 'On Tower',
      isTemporary: true,
    });

    const sim = new Sim(RUN_DEFAULT_SEEDS[0].seed, 'badger');
    sim.pickRunRule(sim.runRuleChoices[0]);
    const html = renderDock(sim);
    expect(html).toContain('hud-hand-divider');
    expect(html).toContain('Permanent');
    expect(html).toContain('Path tip');
  });
});
