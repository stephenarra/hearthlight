import { describe, expect, it } from 'vitest';
import { RELOCATION_COST } from './constants';
import { PlanningHistory, readPlan } from './planning';
import { GameSim } from './sim';

function start() {
  const sim = new GameSim(1, 'berry-cards', { runDeckEnabled: false, buildingUpgradesEnabled: true, trainingEnabled: true });
  sim.startGame(1);
  return sim;
}

function defend(sim: GameSim) {
  expect(sim.ringDuskBell()).toBe(true);
  for (let frame = 0; sim.phase === 'NIGHT_PHASE' && frame < 2400; frame++) sim.step(0.05);
  expect(sim.phase).toBe('DAWN_PHASE');
}

function resume(sim: GameSim) {
  const copy = start();
  const saved = readPlan(JSON.stringify(sim.savePlan()));
  expect(saved).not.toBeNull();
  copy.restorePlan(saved!);
  return copy;
}

describe('campaign planning', () => {
  it('reverses purchases, posts and training without recording hover or crossing dusk', () => {
    const sim = start();
    const history = new PlanningHistory();
    const initial = history.observe(sim);
    const card = sim.hand.find(c => c.tileId === 'squirrel_belfry')!;
    const spot = sim.grid.flat().find(t => sim.getCardPlacement(t.gridPos, card).valid)!.gridPos;
    sim.selectCard(card.uid);
    sim.setHoveredTile(spot);
    expect(history.observe(sim)).toBeNull();
    expect(sim.placeCardAt(spot)).toBe(true);
    const placed = history.observe(sim);
    const squad = sim.squads[0];
    expect(sim.issueSquadMove(squad.id, spot)).toBe(true);
    const posted = history.observe(sim);
    expect(sim.upgradeSquad(squad.id)).toBe(true);
    history.observe(sim);
    for (const expected of [posted, placed, initial]) {
      expect(history.undo(sim)).toBe(true);
      expect(history.observe(sim)).toEqual(expected);
    }
    expect(history.canUndo).toBe(false);
    sim.toggleReserve(squad.id);
    history.observe(sim);
    expect(history.canUndo).toBe(true);
    sim.ringDuskBell();
    history.observe(sim);
    expect(history.undo(sim)).toBe(false);
    expect(history.canUndo).toBe(false);
  });

  it('moves an upgraded building once, leaves terrain in place and charges only on success', () => {
    const sim = start();
    const patch = sim.grid.flat().find(t => t.tileId === 'berry_patch')!;
    const card = sim.hand.find(c => c.tileId === patch.tileId)!;
    const dest = sim.grid.flat().find(t => sim.getCardPlacement(t.gridPos, card).valid)!;
    const elevation = dest.elevation;
    expect(sim.upgradeBuildingAt(patch.gridPos)).toBe(true);
    const before = sim.berries;
    const hp = patch.hp;
    expect(sim.moveBuilding(patch.gridPos, sim.hearthPos)).toBe(false);
    expect(sim.berries).toBe(before);
    expect(sim.moveBuilding(patch.gridPos, dest.gridPos)).toBe(true);
    expect(dest).toMatchObject({ tileId: 'berry_patch', hp, tier: 2, elevation });
    expect(patch.tileId).toBe('empty');
    expect(sim.berries).toBe(before - RELOCATION_COST);
    const saved = resume(sim);
    expect(saved.moveBuilding(dest.gridPos, patch.gridPos)).toBe(false);
    expect(sim.ringDuskBell()).toBe(true);
    expect(sim.moveBuilding(dest.gridPos, patch.gridPos)).toBe(false);
  });

  it('reproduces the same next wave and charm choices and never duplicates the reward', () => {
    const sim = start();
    sim.toggleReserve(sim.squads[1].id);
    sim.upgradeSquad(sim.squads[0].id);
    const copy = resume(sim);
    expect(copy.reservedAbilities).toEqual(sim.reservedAbilities);
    defend(sim);
    defend(copy);
    expect(copy.dawnReport).toEqual(sim.dawnReport);
    expect(copy.pendingBoonChoices).toEqual(sim.pendingBoonChoices);
    const boon = sim.pendingBoonChoices[0];
    expect(sim.pickBoon(boon)).toBe(true);
    const atDawn = resume(sim);
    expect(atDawn.pickBoon(boon)).toBe(false);
    expect(atDawn.continueFromDawn()).toBe(true);
    sim.continueFromDawn();
    expect(atDawn.wavePlan).toEqual(sim.wavePlan);
    expect(atDawn.berries).toBe(sim.berries);
    expect(atDawn.hand).toEqual(sim.hand);
    expect(atDawn.getRngState()).toEqual(sim.getRngState());
  });

  it('ignores corrupt and incompatible saves', () => {
    for (const raw of [null, 'x', '{}', '{"version":1}', '{"version":0}']) expect(readPlan(raw)).toBeNull();
  });

  it('round-trips runModifier and unlockedSpecialCards through savePlan and restorePlan', () => {
    const sim = start();
    sim.unlockedSpecialCards = ['beacon_lantern', 'briar_hive'];
    const saved = readPlan(JSON.stringify(sim.savePlan()));
    expect(saved).not.toBeNull();
    expect(saved!.state.runModifier).toBe(sim.runModifier);
    expect(saved!.state.unlockedSpecialCards).toEqual(['beacon_lantern', 'briar_hive']);

    const copy = new GameSim(42, 'berry-cards', { runModifiersEnabled: false });
    copy.startGame(42);
    copy.restorePlan(saved!);
    expect(copy.runModifier).toBe(sim.runModifier);
    expect(copy.unlockedSpecialCards).toEqual(['beacon_lantern', 'briar_hive']);
  });
});
