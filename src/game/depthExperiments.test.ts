import { describe, expect, it } from 'vitest';
import { recomputeNetwork } from './network';
import { GameSim } from './sim';

function createSim(overrides: Record<string, unknown>) {
  const sim = new GameSim(1, 'berry-cards', overrides);
  sim.startGame(1);
  return sim;
}

describe('depth experiments (opt-in)', () => {
  it('detects closed lantern loops accurately and ignores open chains', () => {
    const sim = createSim({ lanternLoopsEnabled: true });
    const g = sim.grid;
    for (const row of g) {
      for (const t of row) {
        if (t.tileId === 'lantern_post') {
          t.tileId = 'empty';
          t.baseLightRadius = 0;
        }
      }
    }
    const clearPlace = (x: number, y: number, tileId: 'lantern_post' | 'empty') => {
      const t = g[y][x];
      t.tileId = tileId;
      t.terrain = 'village';
      t.isCliff = false;
      t.isSnuffed = false;
      t.placed = true;
      t.baseLightRadius = tileId === 'lantern_post' ? 2.5 : 0;
    };

    // Hearth is at (5,5). Build an open L-chain: (5,3) -> (3,3) (no loop).
    clearPlace(5, 3, 'lantern_post');
    clearPlace(3, 3, 'lantern_post');
    recomputeNetwork(g, sim.landmarks, [], 0, 2.5, 1.0, true);
    expect(g[4][4].isInLightLoop).toBe(false);

    // Close the loop with (3,5): (5,5)-(5,3)-(3,3)-(3,5)-(5,5) encloses (4,4).
    clearPlace(3, 5, 'lantern_post');
    recomputeNetwork(g, sim.landmarks, [], 0, 2.5, 1.0, true);
    expect(g[4][4].isInLightLoop).toBe(true);
    expect(g[2][2].isInLightLoop).toBe(false);
    expect(g[7][7].isInLightLoop).toBe(false);

    // Snuff one corner to break the loop -> interior immediately stops being ring-lit.
    g[3][3].isSnuffed = true;
    recomputeNetwork(g, sim.landmarks, [], 0, 2.5, 1.0, true);
    expect(g[4][4].isInLightLoop).toBe(false);
  });

  it('detects triangular lantern loops enclosing a center tile', () => {
    const sim = createSim({ lanternLoopsEnabled: true });
    const g = sim.grid;
    // Triangle (5,5) - (7,4) - (5,3) encloses (6,4).
    for (const [x, y] of [[7, 4], [5, 3]]) {
      g[y][x].tileId = 'lantern_post';
      g[y][x].terrain = 'village';
      g[y][x].isCliff = false;
      g[y][x].isSnuffed = false;
      g[y][x].placed = true;
      g[y][x].baseLightRadius = 2.5;
    }
    recomputeNetwork(g, sim.landmarks, [], 0, 2.5, 1.0, true);
    expect(g[4][6].isInLightLoop).toBe(true);
    expect(g[4][2].isInLightLoop).toBe(false);
  });

  it('grants permanent growth stacks to adjacent towers when Berry Patches pay at Dawn', () => {
    const sim = createSim({ patchBuffsTowers: true });
    const patch = sim.grid.flat().find(t => t.tileId === 'berry_patch')!;
    const adj = sim.grid[patch.gridPos.y][patch.gridPos.x + 1] ?? sim.grid[patch.gridPos.y][patch.gridPos.x - 1];
    adj.tileId = 'squirrel_belfry';
    adj.placed = true;
    adj.isSnuffed = false;
    adj.growthStacks = 0;

    expect(sim.ringDuskBell()).toBe(true);
    for (let i = 0; sim.phase === 'NIGHT_PHASE' && i < 2400; i++) sim.step(0.05);
    expect(sim.phase).toBe('DAWN_PHASE');
    expect(adj.growthStacks).toBe(1);
  });

  it('blasts nearby raiders when snuffedLanternBurst is enabled', () => {
    const sim = createSim({ snuffedLanternBurst: true });
    const spot = sim.grid.flat().find(t => t.tileId === 'empty' && t.terrain !== 'creek' && !t.isCliff && Math.hypot(t.gridPos.x - 5, t.gridPos.y - 5) === 2)!;
    spot.tileId = 'lantern_post';
    spot.placed = true;
    spot.hp = 1;
    spot.maxHp = 45;
    spot.isSnuffed = false;
    spot.baseLightRadius = 2.5;
    sim.ringDuskBell();
    // Spawn a low-HP stoat right on the lantern tile and let it snuff the lantern.
    (sim as unknown as { enemies: Record<string, unknown>[] }).enemies = [
      {
        id: 'stoat-test',
        kind: 'stoat',
        pos: { x: spot.gridPos.x, y: spot.gridPos.y },
        path: [],
        pathIndex: 0,
        hp: 100,
        maxHp: 100,
        damage: 99,
        moveSpeed: 0.6,
        attackCooldown: 0,
        attackInterval: 1,
        targetTile: { ...spot.gridPos },
        targetSquadId: null,
        slowTimer: 0,
        slowFactor: 0,
        facingAngle: 0,
        attackAnimTimer: 0,
        hitFlashTimer: 0,
        isFlying: false,
        knockbackTimer: 0,
        knockbackVel: { x: 0, y: 0 },
      },
    ];
    for (let i = 0; i < 6 && !spot.isSnuffed; i++) sim.step(0.05);
    expect(spot.isSnuffed).toBe(true);
    const enemy = (sim as unknown as { enemies: { hp: number; slowFactor: number }[] }).enemies[0];
    expect(enemy.hp).toBeLessThanOrEqual(80);
    expect(enemy.slowFactor).toBeGreaterThanOrEqual(0.4);
  });

  it('prevents towers from shooting unlit raiders until a lantern or Hare reveals them', () => {
    const sim = createSim({ enemiesRequireLight: true });
    // Clear extra starter lanterns & cottages so (2,5) is safely outside Hearth light (radius 2.3).
    for (const row of sim.grid) {
      for (const t of row) {
        if (t.tileId === 'lantern_post' || t.tileId === 'cottage') {
          t.tileId = 'empty';
          t.baseLightRadius = 0;
        }
      }
    }
    const tower = sim.grid[5][4]; // Lit by Hearth at (5,5), range 2.5 covers (2,5).
    tower.tileId = 'squirrel_belfry';
    tower.placed = true;
    tower.isSnuffed = false;
    tower.fireCooldown = 0;
    recomputeNetwork(sim.grid, sim.landmarks, [], 0, 2.5, 1.0, true);
    sim.squads.forEach(s => { s.pos = { x: 5, y: 5 }; s.currentTile = { x: 5, y: 5 }; s.anchorTile = { x: 5, y: 5 }; });

    sim.ringDuskBell();
    // Place an unlit weasel at (2,5): within Acorn Tower range (2.0 <= 2.5), outside Hearth light (3.0 > 2.3).
    const testWeasel = {
      id: 'dark-weasel',
      kind: 'weasel',
      pos: { x: 2, y: 5 },
      path: [{ x: 2, y: 5 }],
      pathIndex: 1,
      hp: 500,
      maxHp: 500,
      damage: 0,
      moveSpeed: 0,
      attackCooldown: 99,
      attackInterval: 1,
      targetTile: { x: 2, y: 5 },
      targetSquadId: null,
      slowTimer: 0,
      slowFactor: 0,
      facingAngle: 0,
      attackAnimTimer: 0,
      hitFlashTimer: 0,
      isFlying: false,
      knockbackTimer: 0,
      knockbackVel: { x: 0, y: 0 },
    };
    (sim as unknown as { enemies: Record<string, unknown>[] }).enemies = [testWeasel];
    (sim as unknown as { spawnQueue: unknown[] }).spawnQueue = [];
    for (let i = 0; i < 15; i++) sim.step(0.05);
    expect(testWeasel.hp).toBe(500);

    // Move a Hare within 1.5 tiles to reveal the weasel with its personal lantern -> tower fires!
    const hare = sim.squads.find(s => s.species === 'hare') ?? sim.squads[0];
    hare.personalLightRadius = 1.5;
    hare.isKnockedOut = false;
    hare.pos = { x: 2.5, y: 5 };
    hare.currentTile = { x: 2, y: 5 };
    hare.anchorTile = { x: 2, y: 5 };
    for (let i = 0; i < 20; i++) sim.step(0.05);
    expect(testWeasel.hp).toBeLessThan(500);
  });

  it('pays 0 at Dawn for dark or raided Berry Patches under Exposed Economy', () => {
    const sim = createSim({ requireLitSafePatchForYield: true });
    for (const row of sim.grid) {
      for (const t of row) {
        if (t.tileId === 'berry_patch' || t.tileId === 'lantern_post') {
          t.tileId = 'empty';
          t.baseLightRadius = 0;
        }
      }
    }
    const darkPatch = sim.grid[0][0];
    darkPatch.tileId = 'berry_patch';
    darkPatch.placed = true;
    darkPatch.wasDamagedThisNight = false;
    const raidedPatch = sim.grid[4][5]; // Inside Hearth light, but raided.
    raidedPatch.tileId = 'berry_patch';
    raidedPatch.placed = true;
    raidedPatch.wasDamagedThisNight = true;
    recomputeNetwork(sim.grid, sim.landmarks, [], 0, 2.5, 1.0, true);
    sim.ringDuskBell();
    raidedPatch.wasDamagedThisNight = true;
    (sim as unknown as { spawnQueue: unknown[]; enemies: unknown[] }).spawnQueue = [];
    (sim as unknown as { spawnQueue: unknown[]; enemies: unknown[] }).enemies = [];
    for (let i = 0; sim.phase === 'NIGHT_PHASE' && i < 60; i++) sim.step(0.05);
    expect(sim.phase).toBe('DAWN_PHASE');
    expect(sim.dawnReport?.berryPatchYield).toBe(0);
    expect(sim.dawnReport?.berryPatchesUnlit).toBe(1);
    expect(sim.dawnReport?.berryPatchesRaided).toBe(1);
  });

  it('escalates training cost by +1 berry per level under squadUpgradeCostStep: 1', () => {
    const sim = createSim({ squadUpgradeCostStep: 1, runModifiersEnabled: false });
    expect(sim.getTrainingCost(1)).toBe(3);
    expect(sim.getTrainingCost(2)).toBe(4);
    expect(sim.getTrainingCost(3)).toBe(5);
  });
});
