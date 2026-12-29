import { describe, expect, it } from 'vitest';
import { FRONTIER_PALETTE_ORDER, PLACEMENTS_PER_DAY, SHORT_CAMPAIGN_MAPS, SHORT_CAMPAIGN_NIGHTS } from './constants';
import { PlanningHistory, readPlan } from './planning';
import { GameSim } from './sim';

function start(seed: number) {
  const sim = new GameSim(seed, 'berry-cards', { shortCampaign: true });
  sim.startGame(seed);
  return sim;
}

describe('short campaign', () => {
  it.each(SHORT_CAMPAIGN_MAPS)('starts a six-night run on $archetype with a reusable build tray', ({ seed, archetype }) => {
    const sim = start(seed);
    expect(sim.mapArchetype).toBe(archetype);
    expect(sim.maxDays).toBe(SHORT_CAMPAIGN_NIGHTS);
    expect(sim.getSnapshot()).toMatchObject({ harvestWinMode: 'off', illuminationGoal: 0 });
    expect(sim.hand.map(card => card.tileId)).toEqual(FRONTIER_PALETTE_ORDER);

    const history = new PlanningHistory();
    history.observe(sim);
    const tower = sim.hand.find(card => card.tileId === 'squirrel_belfry')!;
    for (let build = 0; build < PLACEMENTS_PER_DAY; build++) {
      const site = sim.grid.flat().find(tile => sim.getCardPlacement(tile.gridPos, tower).valid)!;
      sim.selectCard(tower.uid);
      expect(sim.placeCardAt(site.gridPos)).toBe(true);
      expect(sim.hand).toContain(tower);
      history.observe(sim);
    }
    expect(sim.getCardPlacement(sim.hearthPos, tower).reason).toBe('No builds left today');
    const saved = readPlan(JSON.stringify(sim.savePlan()))!;
    const copy = start(seed);
    copy.restorePlan(saved);
    expect(copy.placementsLeft).toBe(0);
    expect(history.undo(sim)).toBe(true);
    expect(sim.placementsLeft).toBe(1);
  });

  it('offers a specialty after the first night and saves the pick before starting Day 2', () => {
    const sim = start(SHORT_CAMPAIGN_MAPS[0].seed);
    sim.ringDuskBell();
    for (let step = 0; sim.phase === 'NIGHT_PHASE' && step < 2400; step++) sim.step(0.05);
    expect(sim.phase).toBe('DAWN_PHASE');
    expect(sim.pendingBoonChoices).toHaveLength(0);
    expect(sim.pendingDraftChoices).toHaveLength(0);
    expect(sim.pendingSpecialChoices).toHaveLength(3);
    const history = new PlanningHistory();
    history.observe(sim);
    const choice = sim.pendingSpecialChoices[0];
    expect(sim.pickSpecialCard(choice)).toBe(true);
    const saved = history.observe(sim)!;
    const resumed = start(sim.seed);
    resumed.restorePlan(saved);
    expect(resumed.continueFromDawn()).toBe(true);
    expect(resumed.hand.some(card => card.specialCardId === choice)).toBe(true);
    expect(resumed.placementsLeft).toBe(PLACEMENTS_PER_DAY);
  });
});
