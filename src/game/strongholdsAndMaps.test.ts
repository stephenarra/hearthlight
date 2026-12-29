import { describe, expect, it } from 'vitest';
import { LANDMARK_SPECS, RICH_SOIL_BERRY_BONUS } from './constants';
import { generateMap } from './mapGen';
import { recomputeNetwork } from './network';
import { GameSim } from './sim';
import { buildWavePlan } from './waves';

describe('contested strongholds, varied maps, rich outer ground, and streamlined core', () => {
  it('generates all 6 map archetypes with off-center Hearths, darkEffect strongholds, and 5 Rich Soil tiles', () => {
    const archetypes = new Set<string>();
    const hearthPositions = new Set<string>();
    for (let seed = 1; seed <= 60; seed++) {
      const m = generateMap(seed);
      archetypes.add(m.mapArchetype);
      hearthPositions.add(`${m.hearthPos.x},${m.hearthPos.y}`);
      expect(m.landmarks).toHaveLength(3);
      for (const lm of m.landmarks) {
        expect(lm.isLit).toBe(false);
        expect(lm.darkEffect).toBe(LANDMARK_SPECS[lm.landmarkId].darkEffect);
      }
      const rich = m.grid.flat().filter(t => t.isRichSoil);
      expect(rich).toHaveLength(5);
      for (const tile of rich) {
        expect(Math.hypot(tile.gridPos.x - m.hearthPos.x, tile.gridPos.y - m.hearthPos.y)).toBeGreaterThanOrEqual(3.2);
      }
    }
    expect(archetypes).toEqual(new Set([
      'winding_creek', 'forked_delta', 'highland_ridge', 'corner_refuge', 'twin_bridges', 'open_clearing',
    ]));
    expect(hearthPositions.size).toBeGreaterThanOrEqual(3);
  });

  it('adds +1 stoat for dark Sunken Bell and +1 crow for dark Old Bee House in buildWavePlan', () => {
    const m = generateMap(1);
    const basePlan = buildWavePlan(3, m.grid, m.landmarks, 1, false, null, false, false);
    m.landmarks[0].landmarkId = 'sunken_bell_shrine';
    m.landmarks[0].isLit = false;
    m.landmarks[1].landmarkId = 'old_apiary';
    m.landmarks[1].isLit = false;
    m.landmarks[2].landmarkId = 'abandoned_watermill';
    m.landmarks[2].isLit = true;
    const contested = buildWavePlan(3, m.grid, m.landmarks, 1, false, null, false, true);
    expect(contested.totalEnemies - basePlan.totalEnemies).toBe(2);
    const sumKind = (plan: typeof basePlan, kind: 'stoat' | 'crow') =>
      plan.groups.reduce((s, g) => s + (g.enemyCounts[kind] ?? 0), 0);
    expect(sumKind(contested, 'stoat') - sumKind(basePlan, 'stoat')).toBe(1);
    expect(sumKind(contested, 'crow') - sumKind(basePlan, 'crow')).toBe(1);
  });

  it('grants +2 extra Dawn berries for lit safe Berry Patches on Rich Soil', () => {
    const sim = new GameSim(1, 'berry-cards', { runModifiersEnabled: false, richOuterGroundEnabled: true });
    sim.startGame(1);
    const richTile = sim.grid.flat().find(t => t.isRichSoil)!;
    // Clear existing starter berry patches and place one on richTile + one plain patch in Hearth light.
    for (const row of sim.grid) {
      for (const t of row) {
        if (t.tileId === 'berry_patch') t.tileId = 'empty';
      }
    }
    const plainTile = sim.grid[sim.hearthPos.y][sim.hearthPos.x - 1];
    plainTile.tileId = 'berry_patch';
    plainTile.placed = true;
    plainTile.wasDamagedThisNight = false;
    richTile.tileId = 'berry_patch';
    richTile.placed = true;
    richTile.wasDamagedThisNight = false;
    // Place a connected lantern right beside richTile and bridge back to Hearth if needed.
    const steps = 2;
    for (let i = 1; i <= steps; i++) {
      const lx = Math.round(sim.hearthPos.x + (richTile.gridPos.x - sim.hearthPos.x) * (i / steps));
      const ly = Math.round(sim.hearthPos.y + (richTile.gridPos.y - sim.hearthPos.y) * (i / steps));
      if (lx === richTile.gridPos.x && ly === richTile.gridPos.y) continue;
      if (lx === sim.hearthPos.x && ly === sim.hearthPos.y) continue;
      const lt = sim.grid[ly][lx];
      lt.tileId = 'lantern_post';
      lt.terrain = 'village';
      lt.isCliff = false;
      lt.placed = true;
      lt.isSnuffed = false;
      lt.baseLightRadius = 2.5;
    }
    const nearRich = sim.grid.flat().find(t =>
      t.tileId === 'empty' && t.terrain !== 'creek' && !t.isCliff &&
      Math.hypot(t.gridPos.x - richTile.gridPos.x, t.gridPos.y - richTile.gridPos.y) <= 2.2 &&
      Math.hypot(t.gridPos.x - sim.hearthPos.x, t.gridPos.y - sim.hearthPos.y) <= 4.5,
    );
    if (nearRich) {
      nearRich.tileId = 'lantern_post';
      nearRich.placed = true;
      nearRich.isSnuffed = false;
      nearRich.baseLightRadius = 2.5;
    }
    recomputeNetwork(sim.grid, sim.landmarks, [], 0, 2.5, 1.0, true);
    expect(richTile.isConnectedToHearth).toBe(true);

    sim.ringDuskBell();
    (sim as unknown as { spawnQueue: unknown[]; enemies: unknown[] }).spawnQueue = [];
    (sim as unknown as { spawnQueue: unknown[]; enemies: unknown[] }).enemies = [];
    for (let i = 0; sim.phase === 'NIGHT_PHASE' && i < 60; i++) sim.step(0.05);
    expect(sim.phase).toBe('DAWN_PHASE');
    // Plain patch = 2 (1 base + 1 lit); Rich patch = 2 + RICH_SOIL_BERRY_BONUS (4).
    const sumPatches = sim.dawnReport!.berryPatchYield + sim.dawnReport!.berryPatchBonus;
    expect(sumPatches).toBe(4 + RICH_SOIL_BERRY_BONUS);
  });

  it('disables generic building upgrades and training by default, with real lantern repair cost (3 / 2 for Fire Guards)', () => {
    const sim = new GameSim(1, 'berry-cards', { runModifiersEnabled: false });
    sim.setCharter('riverfolk');
    sim.startGame(1);
    const snap = sim.getSnapshot();
    expect(snap.buildingUpgradesEnabled).toBe(false);
    expect(snap.trainingEnabled).toBe(false);
    expect(snap.trainingAvailable).toBe(false);
    expect(snap.upgradeableSquadIds).toEqual([]);
    expect(snap.repairCostPerTile).toBe(3);

    sim.berries = 20;
    const tower = sim.grid[sim.hearthPos.y][sim.hearthPos.x - 1];
    tower.tileId = 'squirrel_belfry';
    tower.placed = true;
    expect(sim.upgradeBuildingAt(tower.gridPos)).toBe(false);
    expect(sim.upgradeSquad(sim.squads[0].id)).toBe(false);

    const fg = new GameSim(1, 'berry-cards', { runModifiersEnabled: false });
    fg.setCharter('hearthwardens');
    fg.startGame(1);
    expect(fg.getRepairCostPerTile()).toBe(2);
  });
});
