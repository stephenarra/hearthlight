import { describe, expect, it } from 'vitest';
import {
  APIARY_DAMAGE_BONUS,
  BRAMBLE_SLOW_FACTOR,
  CHARTER_SPECS,
  EXTRA_TILE_COST,
  GRID_SIZE,
  HARE_PERSONAL_LIGHT,
  HEARTH_POS,
  LANDMARK_SPECS,
  LANTERN_LIGHT_RADIUS,
  SHRINE_DAMAGE,
  SHRINE_STUN_DURATION,
  SLOW_MO_SCALE,
  STAINED_GLASS_TETHER_RANGE,
  TETHER_RANGE,
  WATERMILL_RAID_PENALTY,
  getDailySeed,
  getUpgradeCostForLevel,
  gridDist,
  isInBounds,
} from './constants';
import { generateMap } from './mapGen';
import { recomputeNetwork } from './network';
import { canPlaceTile, findPath, getBrambleSlowAt, getTileSynergies, isAdjacentToBramble } from './pathfinding';
import { GameSim } from './sim';
import type { EnemyState, GridPos, SimEvent, TileNode } from './types';
import { buildWavePlan, expandWaveSpawnQueue } from './waves';

function makeTestSim(seed = 42): GameSim {
  const sim = new GameSim(seed);
  sim.startGame(seed);
  sim.drainEvents();
  return sim;
}

function advance(sim: GameSim, seconds: number, stepSize = 0.05): void {
  const steps = Math.max(1, Math.ceil(seconds / stepSize));
  const dt = seconds / steps;
  for (let i = 0; i < steps; i++) {
    sim.step(dt);
  }
}

function findAdjacentEmptyDry(sim: GameSim): GridPos | null {
  for (let y = 0; y < GRID_SIZE; y++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      const check = canPlaceTile(sim.grid, { x, y }, 'lantern_post');
      if (check.valid && sim.grid[y][x].tileId === 'empty') {
        return { x, y };
      }
    }
  }
  return null;
}

function findAutoBridgeCreekTile(sim: GameSim): GridPos | null {
  for (let y = 0; y < GRID_SIZE; y++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      const check = canPlaceTile(sim.grid, { x, y }, 'cobble_path');
      if (check.valid && check.willAutoBridge) {
        return { x, y };
      }
    }
  }
  return null;
}

function injectEnemy(
  sim: GameSim,
  overrides: Partial<EnemyState> & { kind: EnemyState['kind']; pos: { x: number; y: number } },
): EnemyState {
  const enemy: EnemyState = {
    id: `test_${Math.random().toString(36).slice(2, 8)}`,
    path: [],
    pathIndex: 0,
    hp: 40,
    maxHp: 40,
    damage: 15,
    moveSpeed: 1.0,
    attackCooldown: 0,
    attackInterval: 0.5,
    targetTile: { x: HEARTH_POS.x, y: HEARTH_POS.y },
    targetSquadId: null,
    slowTimer: 0,
    slowFactor: 0,
    facingAngle: 0,
    attackAnimTimer: 0,
    hitFlashTimer: 0,
    isFlying: overrides.kind === 'crow',
    knockbackTimer: 0,
    knockbackVel: { x: 0, y: 0 },
    ...overrides,
  };
  (sim as unknown as { enemies: EnemyState[] }).enemies.push(enemy);
  return enemy;
}

function clearNightEnemiesAndQueue(sim: GameSim): void {
  const internal = sim as unknown as { enemies: EnemyState[]; spawnQueue: unknown[] };
  internal.enemies = [];
  internal.spawnQueue = [];
}

function placeStructureDirect(
  sim: GameSim,
  pos: GridPos,
  tileId: TileNode['tileId'],
  hp = 45,
): TileNode {
  const tile = sim.grid[pos.y][pos.x];
  tile.terrain = 'village';
  tile.tileId = tileId;
  tile.placed = true;
  tile.isSnuffed = false;
  tile.hp = hp;
  tile.maxHp = hp;
  tile.baseLightRadius = tileId === 'lantern_post' ? LANTERN_LIGHT_RADIUS : tileId === 'squirrel_belfry' ? 1.0 : 0;
  tile.currentLightRadius = 0.05;
  recomputeNetwork(sim.grid, sim.landmarks, sim.tethers, sim.simTime);
  return tile;
}

function findPathableChainToward(from: GridPos, target: GridPos, sim: GameSim): GridPos[] {
  const dist = gridDist(from, target);
  const steps = Math.max(1, Math.ceil(dist / 1.8));
  const pts: GridPos[] = [];
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const gx = Math.max(0, Math.min(GRID_SIZE - 1, Math.round(from.x + (target.x - from.x) * t)));
    const gy = Math.max(0, Math.min(GRID_SIZE - 1, Math.round(from.y + (target.y - from.y) * t)));
    if (isInBounds(gx, gy) && !sim.grid[gy][gx].landmarkId && sim.grid[gy][gx].tileId !== 'hearth') {
      pts.push({ x: gx, y: gy });
    }
  }
  return pts;
}

describe('Hearthlight v2.0 GameSim', () => {
  // -------------------------------------------------------------------------
  // Milestone 1: Grid, Hearth, Landmarks, Tether & Light Sources
  // -------------------------------------------------------------------------
  it('M1: initializes 10x10 grid with Hearth at (5,5), 3 dormant landmarks, and Hare light aura', () => {
    const sim = new GameSim(101);
    expect(sim.phase).toBe('TITLE');
    expect(sim.grid.length).toBe(10);
    expect(sim.grid[0].length).toBe(10);

    const hearth = sim.grid[HEARTH_POS.y][HEARTH_POS.x];
    expect(hearth.tileId).toBe('hearth');
    expect(hearth.isConnectedToHearth).toBe(true);

    expect(sim.landmarks.length).toBe(3);
    for (const lm of sim.landmarks) {
      expect(lm.isLit).toBe(false);
    }

    const hare = sim.squads.find((s) => s.species === 'hare');
    expect(hare).toBeDefined();
    expect(hare!.personalLightRadius).toBe(HARE_PERSONAL_LIGHT);

    const lightSources = sim.getLightSources();
    expect(lightSources.some((l) => Math.abs(l.radius - HARE_PERSONAL_LIGHT) < 0.01)).toBe(true);
  });

  it('M1: placing Lantern Posts extends tethers & blooms watercolor onto a dormant landmark', () => {
    const sim = makeTestSim(101);
    expect(sim.phase).toBe('DAY_PHASE');
    expect(sim.berries).toBe(CHARTER_SPECS.hearthwardens.startingBerries);

    const initialTethers = sim.tethers.filter((t) => t.isLit).length;
    expect(initialTethers).toBeGreaterThanOrEqual(1);

    const lm = sim.landmarks[0];
    expect(lm.isLit).toBe(false);

    // Place a lantern post directly within TETHER_RANGE of Hearth and within light range of landmark.
    const chain = findPathableChainToward(HEARTH_POS, lm.gridPos, sim);
    for (const pos of chain) {
      placeStructureDirect(sim, pos, 'lantern_post');
    }
    const net = recomputeNetwork(sim.grid, sim.landmarks, sim.tethers, sim.simTime);
    sim.tethers = net.tethers;

    // Also test real card placement on an adjacent empty dry tile.
    const lanternCard = sim.hand.find((c) => c.tileId === 'lantern_post');
    expect(lanternCard).toBeDefined();
    const emptyPos = findAdjacentEmptyDry(sim);
    expect(emptyPos).not.toBeNull();
    sim.selectCard(lanternCard!.uid);
    const placed = sim.placeCardAt(emptyPos!);
    expect(placed).toBe(true);

    const events = sim.drainEvents();
    expect(events.some((e: SimEvent) => e.type === 'TILE_PLACED')).toBe(true);
    expect(sim.tethers.filter((t) => t.isLit).length).toBeGreaterThan(initialTethers);

    // Ensure at least one landmark was lit by the chain (pick closest candidate if needed).
    const nearLmPos: GridPos = {
      x: Math.max(0, Math.min(9, lm.gridPos.x + (lm.gridPos.x > 5 ? -1 : 1))),
      y: lm.gridPos.y,
    };
    const bridgePos: GridPos = {
      x: Math.round((HEARTH_POS.x + nearLmPos.x) / 2),
      y: Math.round((HEARTH_POS.y + nearLmPos.y) / 2),
    };
    if (gridDist(HEARTH_POS, bridgePos) <= TETHER_RANGE) {
      placeStructureDirect(sim, bridgePos, 'lantern_post');
    }
    if (gridDist(bridgePos, nearLmPos) <= TETHER_RANGE) {
      placeStructureDirect(sim, nearLmPos, 'lantern_post');
    }
    const net2 = recomputeNetwork(sim.grid, sim.landmarks, sim.tethers, sim.simTime);
    sim.tethers = net2.tethers;
    expect(lm.isLit).toBe(true);

    // Step simulation so light radii smoothly bloom upward.
    const tile = sim.grid[emptyPos!.y][emptyPos!.x];
    const startRadius = tile.currentLightRadius;
    advance(sim, 0.5);
    expect(tile.currentLightRadius).toBeGreaterThan(startRadius);
  });

  // -------------------------------------------------------------------------
  // Milestone 2: Day/Night Loop, Auto-Bridge, Weasels, Game Over & Dawn
  // -------------------------------------------------------------------------
  it('M2: Day Phase has no timer, auto-bridges creek tiles, and transitions cleanly to Night', () => {
    const sim = makeTestSim(202);
    advance(sim, 30);
    expect(sim.phase).toBe('DAY_PHASE');

    const cobbleCard = sim.hand.find((c) => c.tileId === 'cobble_path');
    expect(cobbleCard).toBeDefined();
    const creekSpot = findAutoBridgeCreekTile(sim);
    expect(creekSpot).not.toBeNull();

    sim.selectCard(cobbleCard!.uid);
    const ok = sim.placeCardAt(creekSpot!);
    expect(ok).toBe(true);
    expect(sim.grid[creekSpot!.y][creekSpot!.x].tileId).toBe('bridge');

    const events = sim.drainEvents();
    expect(events.some((e) => e.type === 'TILE_PLACED' && e.isAutoBridge)).toBe(true);

    expect(sim.ringDuskBell()).toBe(true);
    expect(sim.phase).toBe('NIGHT_PHASE');
    expect(sim.drainEvents().some((e) => e.type === 'DUSK_BELL')).toBe(true);

    // Advance until Weasels spawn.
    advance(sim, 2.0);
    expect(sim.enemies.length).toBeGreaterThan(0);
    expect(sim.enemies.some((e) => e.kind === 'weasel')).toBe(true);
  });

  it('M2: Weasels damage Hearth and trigger GAME_OVER at 0 HP', () => {
    const sim = makeTestSim(203);
    sim.ringDuskBell();
    clearNightEnemiesAndQueue(sim);
    sim.hearthHp = 1;

    // Move squads away so Weasel reaches Hearth unblocked.
    for (const s of sim.squads) {
      s.pos = { x: 0, y: 0 };
      s.currentTile = { x: 0, y: 0 };
    }

    injectEnemy(sim, {
      kind: 'weasel',
      pos: { x: HEARTH_POS.x + 0.2, y: HEARTH_POS.y },
      path: [{ x: HEARTH_POS.x, y: HEARTH_POS.y }],
      pathIndex: 0,
      targetTile: { x: HEARTH_POS.x, y: HEARTH_POS.y },
    });

    advance(sim, 0.5);
    expect(sim.hearthHp).toBe(0);
    expect(sim.phase).toBe('GAME_OVER');
    expect(sim.drainEvents().some((e) => e.type === 'GAME_OVER')).toBe(true);
  });

  // -------------------------------------------------------------------------
  // Milestone 3: Slow-Mo, Badger Shieldwall, Otter Creek Speed, Belfry Light Gate
  // -------------------------------------------------------------------------
  it('M3: Night squad selection triggers 0.2x slow-mo and stays selected after move until deselected', () => {
    const sim = makeTestSim(301);
    sim.ringDuskBell();
    const badger = sim.squads.find((s) => s.species === 'badger')!;

    sim.selectSquad(badger.id);
    expect(sim.timeScale).toBe(SLOW_MO_SCALE);

    sim.issueSquadMove(badger.id, { x: HEARTH_POS.x, y: HEARTH_POS.y });
    expect(sim.selectedSquadId).toBe(badger.id);
    expect(sim.timeScale).toBe(SLOW_MO_SCALE);

    sim.handleEscape();
    expect(sim.selectedSquadId).toBeNull();
    expect(sim.timeScale).toBe(1);
  });

  it('M3: Badger Oak Shieldwall blocks Weasels & reduces damage taken', () => {
    const sim = makeTestSim(302);
    sim.ringDuskBell();
    clearNightEnemiesAndQueue(sim);

    const badger = sim.squads.find((s) => s.species === 'badger')!;
    const hare = sim.squads.find((s) => s.species === 'hare')!;
    hare.pos = { x: 0, y: 0 };
    hare.currentTile = { x: 0, y: 0 };

    badger.pos = { x: 4, y: 5 };
    badger.currentTile = { x: 4, y: 5 };
    const startHp = badger.hp;

    expect(sim.triggerSquadAbility(badger.id)).toBe(true);
    expect(badger.shieldwallActive).toBe(true);

    const weasel = injectEnemy(sim, {
      kind: 'weasel',
      pos: { x: 3.45, y: 5 },
      hp: 500,
      maxHp: 500,
      damage: 20,
      attackInterval: 0.4,
      path: [{ x: HEARTH_POS.x, y: HEARTH_POS.y }],
      pathIndex: 0,
      targetTile: { x: HEARTH_POS.x, y: HEARTH_POS.y },
    });

    advance(sim, 0.9);
    // Blocked: should not have walked past badger toward Hearth.
    expect(weasel.pos.x).toBeLessThan(4.0);
    // Damage taken: 20 * 0.8 * 0.4 = 6.4 -> ~6 per hit (much less than 20!).
    const dmgTaken = startHp - badger.hp;
    expect(dmgTaken).toBeGreaterThan(0);
    expect(dmgTaken).toBeLessThanOrEqual(16);
  });

  it('M3: Otter swims unbridged creek faster than dry land speed', () => {
    const sim = makeTestSim(303);
    sim.berries = 20;
    expect(sim.recruitSquad('otter')).toBe(true);
    const otter = sim.squads.find((s) => s.species === 'otter')!;

    // Find an unbridged creek tile with room to step east (x < 9).
    let creekPos: GridPos | null = null;
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE - 1; x++) {
        const t = sim.grid[y][x];
        if (t.terrain === 'creek' && t.tileId !== 'bridge') {
          creekPos = { x, y };
          break;
        }
      }
      if (creekPos) break;
    }
    expect(creekPos).not.toBeNull();
    expect(creekPos!.x).toBeLessThan(9);

    sim.ringDuskBell();
    clearNightEnemiesAndQueue(sim);
    // Keep a distant enemy alive so Dawn doesn't end the night immediately.
    injectEnemy(sim, {
      kind: 'weasel',
      pos: { x: 9, y: 0 },
      hp: 500,
      maxHp: 500,
      moveSpeed: 0,
    });

    otter.pos = { x: creekPos!.x, y: creekPos!.y };
    otter.currentTile = { x: creekPos!.x, y: creekPos!.y };
    otter.path = [{ x: creekPos!.x + 1, y: creekPos!.y }];
    // Make sure next tile is far enough to measure 0.2s burst.
    const startX = otter.pos.x;
    advance(sim, 0.2);
    const creekDist = Math.abs(otter.pos.x - startX);
    expect(creekDist).toBeGreaterThan(otter.moveSpeed * 0.2 * 1.2);
  });

  it('M3: Squirrel Belfry fires ONLY when connected to Hearth light', () => {
    const sim = makeTestSim(304);
    // Pick a far corner tile outside Hearth and starter lantern light.
    const darkCorner: GridPos = { x: 0, y: 0 };
    const belfry = placeStructureDirect(sim, darkCorner, 'squirrel_belfry');
    expect(belfry.isConnectedToHearth).toBe(false);

    sim.ringDuskBell();
    clearNightEnemiesAndQueue(sim);
    for (const s of sim.squads) {
      s.pos = { x: 9, y: 9 };
      s.currentTile = { x: 9, y: 9 };
    }

    injectEnemy(sim, {
      kind: 'weasel',
      pos: { x: 1.0, y: 0.0 },
      hp: 200,
      maxHp: 200,
      moveSpeed: 0,
    });
    sim.drainEvents();

    // Unlit: must stay silent.
    advance(sim, 2.0);
    expect(sim.drainEvents().filter((e) => e.type === 'PROJECTILE_FIRED').length).toBe(0);

    // Connect light via a valid tether chain from Hearth (5,5) -> (4,4) -> (3,3) -> (2,2) -> (1,1).
    placeStructureDirect(sim, { x: 4, y: 4 }, 'lantern_post');
    placeStructureDirect(sim, { x: 3, y: 3 }, 'lantern_post');
    placeStructureDirect(sim, { x: 2, y: 2 }, 'lantern_post');
    placeStructureDirect(sim, { x: 1, y: 1 }, 'lantern_post');
    sim.tethers = recomputeNetwork(sim.grid, sim.landmarks, sim.tethers, sim.simTime).tethers;
    expect(belfry.isConnectedToHearth).toBe(true);

    advance(sim, 1.5);
    expect(sim.drainEvents().filter((e) => e.type === 'PROJECTILE_FIRED').length).toBeGreaterThan(0);
  });

  // -------------------------------------------------------------------------
  // Milestone 4: Stoat Snuff -> Tether Snap -> Hare Kindle Dash Relight,
  // Crows, Dawn Berry Payout, and Full 10-Day Victory!
  // -------------------------------------------------------------------------
  it('M4: Stoat snuffs Lantern Post, snapping tether & darkening landmark; Hare Kindle Dash relights it', () => {
    const sim = makeTestSim(401);
    const lm = sim.landmarks[0];

    // Place a single test lantern adjacent to a landmark and chained to Hearth.
    const chain = findPathableChainToward(HEARTH_POS, lm.gridPos, sim);
    for (const p of chain) {
      placeStructureDirect(sim, p, 'lantern_post', 20);
    }
    const targetLanternPos = chain[chain.length - 1];
    sim.tethers = recomputeNetwork(sim.grid, sim.landmarks, sim.tethers, sim.simTime).tethers;
    expect(sim.grid[targetLanternPos.y][targetLanternPos.x].isConnectedToHearth).toBe(true);

    sim.ringDuskBell();
    clearNightEnemiesAndQueue(sim);
    for (const s of sim.squads) {
      s.pos = { x: 9, y: 9 };
      s.currentTile = { x: 9, y: 9 };
    }

    injectEnemy(sim, {
      kind: 'stoat',
      pos: { x: targetLanternPos.x, y: targetLanternPos.y },
      hp: 300,
      maxHp: 300,
      damage: 25,
      attackInterval: 0.3,
      targetTile: { ...targetLanternPos },
    });

    advance(sim, 1.0);
    const lanternTile = sim.grid[targetLanternPos.y][targetLanternPos.x];
    expect(lanternTile.isSnuffed).toBe(true);
    const events = sim.drainEvents();
    expect(events.some((e) => e.type === 'LANTERN_SNUFFED')).toBe(true);
    expect(events.some((e) => e.type === 'TETHER_SNAPPED')).toBe(true);

    // Hare Kindle Dash relights the snuffed lantern post!
    const hare = sim.squads.find((s) => s.species === 'hare')!;
    const relightOk = sim.triggerSquadAbility(hare.id, targetLanternPos);
    expect(relightOk).toBe(true);
    expect(lanternTile.isSnuffed).toBe(false);
    expect(lanternTile.isConnectedToHearth).toBe(true);
    expect(sim.drainEvents().some((e) => e.type === 'LANTERN_RELIT')).toBe(true);
  });

  it('M4: Crow Swooper ignores creek and tramples Berry Patch; Dawn calculates full payout & heals', () => {
    const sim = makeTestSim(1);
    // Light Abandoned Watermill & Wild Blackberry Thicket.
    const mill = sim.landmarks.find((l) => l.landmarkId === 'abandoned_watermill')!;
    const thicket = sim.landmarks.find((l) => l.landmarkId === 'wild_blackberry_thicket')!;
    const putBeside = (lmPos: GridPos) => {
      for (const d of [
        { x: 1, y: 0 },
        { x: -1, y: 0 },
        { x: 0, y: 1 },
        { x: 0, y: -1 },
      ]) {
        const nx = lmPos.x + d.x;
        const ny = lmPos.y + d.y;
        if (
          isInBounds(nx, ny) &&
          sim.grid[ny][nx].terrain !== 'creek' &&
          !sim.grid[ny][nx].landmarkId &&
          sim.grid[ny][nx].tileId !== 'berry_patch'
        ) {
          placeStructureDirect(sim, { x: nx, y: ny }, 'lantern_post');
          break;
        }
      }
    };
    const chainTo = (target: GridPos) => {
      for (const p of findPathableChainToward(HEARTH_POS, target, sim)) {
        const tile = sim.grid[p.y][p.x];
        if (!tile.landmarkId && tile.tileId !== 'hearth' && tile.tileId !== 'berry_patch') {
          placeStructureDirect(sim, p, 'lantern_post');
        } else if (tile.tileId === 'berry_patch') {
          putBeside(p);
        }
      }
    };
    chainTo(mill.gridPos);
    chainTo(thicket.gridPos);
    sim.tethers = recomputeNetwork(sim.grid, sim.landmarks, sim.tethers, sim.simTime).tethers;
    if (!mill.isLit) putBeside(mill.gridPos);
    if (!thicket.isLit) putBeside(thicket.gridPos);
    sim.tethers = recomputeNetwork(sim.grid, sim.landmarks, sim.tethers, sim.simTime).tethers;
    expect(mill.isLit).toBe(true);
    expect(thicket.isLit).toBe(true);

    // Damage & KO Badger to verify Dawn recovery + Thicket heal.
    const badger = sim.squads.find((s) => s.species === 'badger')!;
    badger.hp = 0;
    badger.isKnockedOut = true;

    // Find starter berry patch.
    let berryPos: GridPos | null = null;
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        if (sim.grid[y][x].tileId === 'berry_patch') berryPos = { x, y };
      }
    }
    expect(berryPos).not.toBeNull();

    sim.ringDuskBell();
    clearNightEnemiesAndQueue(sim);

    injectEnemy(sim, {
      kind: 'crow',
      pos: { x: berryPos!.x, y: berryPos!.y },
      targetTile: { ...berryPos! },
      isFlying: true,
    });

    advance(sim, 0.25);
    expect(sim.grid[berryPos!.y][berryPos!.x].wasDamagedThisNight).toBe(true);
    expect(sim.drainEvents().some((e) => e.type === 'BERRY_TRAMPLED')).toBe(true);

    // Clear crow so Dawn triggers.
    clearNightEnemiesAndQueue(sim);
    advance(sim, 0.1);

    expect(sim.phase).toBe('DAWN_PHASE');
    expect(sim.dawnReport).not.toBeNull();
    expect(sim.dawnReport!.berryPatchBonus).toBe(0); // was trampled
    expect(sim.dawnReport!.recoveredSquads).toContain(badger.name);
    expect(badger.isKnockedOut).toBe(false);
    expect(badger.hp).toBeGreaterThan(0);
    expect(sim.dawnReport!.totalBerriesEarned).toBeGreaterThanOrEqual(
      sim.dawnReport!.baseBerryBonus + sim.dawnReport!.berryPatchYield,
    );
  });

  it('M4: surviving Days 1 through 10 reaches VICTORY cleanly', () => {
    const sim = makeTestSim(403);
    for (let d = 1; d <= 10; d++) {
      expect(sim.phase).toBe('DAY_PHASE');
      expect(sim.day).toBe(d);
      expect(sim.ringDuskBell()).toBe(true);
      expect(sim.phase).toBe('NIGHT_PHASE');
      clearNightEnemiesAndQueue(sim);
      advance(sim, 0.1);

      if (d < 10) {
        expect(sim.phase).toBe('DAWN_PHASE');
        if (sim.pendingBoonChoices.length > 0) {
          expect(sim.continueFromDawn()).toBe(false);
          expect(sim.pickBoon(sim.pendingBoonChoices[0])).toBe(true);
        }
        expect(sim.continueFromDawn()).toBe(true);
      } else {
        expect(sim.phase).toBe('VICTORY');
      }
    }
    expect(sim.drainEvents().some((e) => e.type === 'GAME_VICTORY')).toBe(true);
  });

  // -------------------------------------------------------------------------
  // v2.0 Simulation Upgrade Tests
  // -------------------------------------------------------------------------
  it('Bramble Hedge is passable for ground raiders and slows when standing on or adjacent', () => {
    const sim = makeTestSim(501);
    const bramblePos: GridPos = { x: 4, y: 5 };
    placeStructureDirect(sim, bramblePos, 'bramble_hedge', 60);

    // Surround Hearth completely with bramble_hedge on dry neighbors to confirm passability.
    for (const d of [
      { x: 1, y: 0 },
      { x: -1, y: 0 },
      { x: 0, y: 1 },
      { x: 0, y: -1 },
    ]) {
      const nx = HEARTH_POS.x + d.x;
      const ny = HEARTH_POS.y + d.y;
      if (isInBounds(nx, ny)) {
        placeStructureDirect(sim, { x: nx, y: ny }, 'bramble_hedge', 60);
      }
    }

    const path = findPath(sim.grid, { x: 2, y: 5 }, HEARTH_POS, { mode: 'enemy_ground' });
    expect(path.length).toBeGreaterThan(0);
    expect(path[path.length - 1]).toEqual(HEARTH_POS);

    // Standing directly on or adjacent to bramble triggers slow.
    expect(isAdjacentToBramble(sim.grid, bramblePos.x, bramblePos.y)).toBe(true);
    expect(isAdjacentToBramble(sim.grid, bramblePos.x - 1, bramblePos.y)).toBe(true);
    expect(isAdjacentToBramble(sim.grid, 0, 0)).toBe(false);

    // Verify movement speed slows on bramble.
    sim.ringDuskBell();
    clearNightEnemiesAndQueue(sim);
    for (const s of sim.squads) {
      s.pos = { x: 9, y: 9 };
      s.currentTile = { x: 9, y: 9 };
    }
    const runner = injectEnemy(sim, {
      kind: 'weasel',
      pos: { x: bramblePos.x, y: bramblePos.y },
      moveSpeed: 1.0,
      path: [{ x: bramblePos.x + 1, y: bramblePos.y }],
      pathIndex: 0,
      targetTile: { x: HEARTH_POS.x, y: HEARTH_POS.y },
    });
    advance(sim, 0.25);
    const moved = runner.pos.x - bramblePos.x;
    expect(moved).toBeCloseTo(1.0 * (1 - BRAMBLE_SLOW_FACTOR) * 0.25, 1);
  });

  it('Hare 1.5-tile lantern aura powers a dark Squirrel Belfry', () => {
    const sim = makeTestSim(502);
    const darkCorner: GridPos = { x: 0, y: 0 };
    const belfry = placeStructureDirect(sim, darkCorner, 'squirrel_belfry');
    expect(belfry.isConnectedToHearth).toBe(false);

    sim.ringDuskBell();
    clearNightEnemiesAndQueue(sim);
    const hare = sim.squads.find((s) => s.species === 'hare')!;
    const badger = sim.squads.find((s) => s.species === 'badger')!;
    badger.pos = { x: 9, y: 9 };
    badger.currentTile = { x: 9, y: 9 };

    // Keep Hare far away first -> dark belfry stays silent.
    hare.pos = { x: 8, y: 8 };
    hare.currentTile = { x: 8, y: 8 };
    injectEnemy(sim, {
      kind: 'weasel',
      pos: { x: 1.8, y: 0.0 },
      hp: 200,
      maxHp: 200,
      moveSpeed: 0,
    });
    sim.drainEvents();
    advance(sim, 1.6);
    expect(sim.drainEvents().filter((e) => e.type === 'PROJECTILE_FIRED').length).toBe(0);

    // Move Hare within 1.5 tiles -> dark belfry fires!
    hare.pos = { x: 0, y: 1 };
    hare.currentTile = { x: 0, y: 1 };
    advance(sim, 1.6);
    expect(sim.drainEvents().filter((e) => e.type === 'PROJECTILE_FIRED').length).toBeGreaterThan(0);
  });

  it('supports direct squad-to-squad switching in DAY_PHASE and NIGHT_PHASE', () => {
    const sim = makeTestSim(503);
    const badger = sim.squads.find((s) => s.species === 'badger')!;
    const hare = sim.squads.find((s) => s.species === 'hare')!;

    // DAY_PHASE switch
    sim.selectSquad(badger.id);
    expect(sim.selectedSquadId).toBe(badger.id);
    sim.handleTileLeftClick(hare.currentTile);
    expect(sim.selectedSquadId).toBe(hare.id);

    // NIGHT_PHASE switch (does not issue move onto Hare)
    sim.ringDuskBell();
    sim.selectSquad(badger.id);
    expect(sim.selectedSquadId).toBe(badger.id);
    sim.handleTileLeftClick(hare.currentTile);
    expect(sim.selectedSquadId).toBe(hare.id);
    expect(badger.path.length).toBe(0);
  });

  it('repairAll refuses to charge berries when nothing needs repair', () => {
    const sim = makeTestSim(504);
    const startBerries = sim.berries;
    expect(sim.getSnapshot().needsRepair).toBe(false);
    expect(sim.repairAll()).toBe(false);
    expect(sim.berries).toBe(startBerries);

    // Damage hearth -> now repairable (Hearthwardens start with Long Ember: 1-berry repair).
    sim.hearthHp = 8;
    expect(sim.getSnapshot().needsRepair).toBe(true);
    expect(sim.repairAll()).toBe(true);
    expect(sim.berries).toBe(startBerries - sim.getSnapshot().repairCost);
    expect(sim.hearthHp).toBe(10);
  });

  it('scales extraTileCost and squadUpgradeCosts dynamically', () => {
    const sim = makeTestSim(505);
    sim.berries = 50;
    const snap0 = sim.getSnapshot();
    expect(snap0.extraTileCost).toBe(EXTRA_TILE_COST);

    expect(sim.buyExtraTile()).toBe(true);
    expect(sim.getSnapshot().extraTileCost).toBe(EXTRA_TILE_COST + 2);

    const badger = sim.squads.find((s) => s.species === 'badger')!;
    expect(sim.getSnapshot().squadUpgradeCosts[badger.id]).toBe(getUpgradeCostForLevel(1));
    expect(sim.upgradeSquad(badger.id)).toBe(true);
    expect(badger.level).toBe(2);
    expect(sim.getSnapshot().squadUpgradeCosts[badger.id]).toBe(getUpgradeCostForLevel(2));
  });

  it('Crow raiding a lit Watermill sets raidedThisNight and reduces Dawn payout', () => {
    const sim = makeTestSim(506);
    const mill = sim.landmarks.find((l) => l.landmarkId === 'abandoned_watermill')!;
    for (const p of findPathableChainToward(HEARTH_POS, mill.gridPos, sim)) {
      if (!sim.grid[p.y][p.x].landmarkId && sim.grid[p.y][p.x].tileId !== 'hearth') {
        placeStructureDirect(sim, p, 'lantern_post');
      }
    }
    sim.tethers = recomputeNetwork(sim.grid, sim.landmarks, sim.tethers, sim.simTime).tethers;
    if (!mill.isLit) {
      for (const d of [
        { x: 1, y: 0 },
        { x: -1, y: 0 },
        { x: 0, y: 1 },
        { x: 0, y: -1 },
      ]) {
        const nx = mill.gridPos.x + d.x;
        const ny = mill.gridPos.y + d.y;
        if (isInBounds(nx, ny) && sim.grid[ny][nx].terrain !== 'creek' && !sim.grid[ny][nx].landmarkId) {
          placeStructureDirect(sim, { x: nx, y: ny }, 'lantern_post');
          break;
        }
      }
      sim.tethers = recomputeNetwork(sim.grid, sim.landmarks, sim.tethers, sim.simTime).tethers;
    }
    expect(mill.isLit).toBe(true);

    sim.ringDuskBell();
    clearNightEnemiesAndQueue(sim);
    injectEnemy(sim, {
      kind: 'crow',
      pos: { x: mill.gridPos.x, y: mill.gridPos.y },
      targetTile: { ...mill.gridPos },
      isFlying: true,
    });

    advance(sim, 0.25);
    expect(mill.raidedThisNight).toBe(true);

    clearNightEnemiesAndQueue(sim);
    advance(sim, 0.1);
    expect(sim.phase).toBe('DAWN_PHASE');
    expect(sim.dawnReport!.watermillYield).toBe(
      LANDMARK_SPECS.abandoned_watermill.berryYield - WATERMILL_RAID_PENALTY,
    );
    expect(mill.raidedThisNight).toBe(false);
  });

  it('Otter River Ambush splashes enemies knocked onto unbridged creek and keeps them in bounds', () => {
    const sim = makeTestSim(507);
    sim.berries = 20;
    expect(sim.recruitSquad('otter')).toBe(true);
    const otter = sim.squads.find((s) => s.species === 'otter')!;

    // Find a dry tile adjacent to an unbridged creek tile.
    let dryPos: GridPos | null = null;
    let creekPos: GridPos | null = null;
    for (let y = 1; y < GRID_SIZE - 1 && !dryPos; y++) {
      for (let x = 1; x < GRID_SIZE - 1 && !dryPos; x++) {
        const t = sim.grid[y][x];
        if (t.terrain !== 'creek' && t.tileId !== 'cottage' && t.tileId !== 'hearth') {
          for (const d of [
            { x: 1, y: 0 },
            { x: -1, y: 0 },
            { x: 0, y: 1 },
            { x: 0, y: -1 },
          ]) {
            const nx = x + d.x;
            const ny = y + d.y;
            const nt = sim.grid[ny][nx];
            if (nt.terrain === 'creek' && nt.tileId !== 'bridge') {
              dryPos = { x, y };
              creekPos = { x: nx, y: ny };
              break;
            }
          }
        }
      }
    }
    expect(dryPos).not.toBeNull();
    expect(creekPos).not.toBeNull();

    sim.ringDuskBell();
    clearNightEnemiesAndQueue(sim);
    otter.pos = { x: dryPos!.x, y: dryPos!.y };
    otter.currentTile = { x: dryPos!.x, y: dryPos!.y };

    const dirX = creekPos!.x - dryPos!.x;
    const dirY = creekPos!.y - dryPos!.y;
    const victim = injectEnemy(sim, {
      kind: 'weasel',
      pos: { x: dryPos!.x + dirX * 0.4, y: dryPos!.y + dirY * 0.4 },
      hp: 200,
      maxHp: 200,
      moveSpeed: 0,
    });

    sim.selectSquad(otter.id);
    expect(sim.timeScale).toBe(SLOW_MO_SCALE);
    expect(sim.triggerSquadAbility(otter.id, dryPos!)).toBe(true);
    // Keeps squad selected in slow-mo after casting (clears armed state); deselecting resumes 1.0x.
    expect(sim.selectedSquadId).toBe(otter.id);
    expect(sim.armedAbilitySquadId).toBeNull();
    expect(sim.timeScale).toBe(SLOW_MO_SCALE);
    sim.selectSquad(null);
    expect(sim.timeScale).toBe(1);

    const hpAfterAmbush = victim.hp;
    advance(sim, 0.3);
    const events = sim.drainEvents();
    expect(events.some((e) => e.type === 'FLOATING_TEXT' && e.text === 'SPLASH!')).toBe(true);
    expect(victim.hp).toBeLessThan(hpAfterAmbush);
    expect(victim.slowTimer).toBeGreaterThan(0);
    // Never stranded inside bounds or on cottage.
    expect(victim.pos.x).toBeGreaterThanOrEqual(0.1);
    expect(victim.pos.x).toBeLessThanOrEqual(GRID_SIZE - 1.1);
    expect(victim.pos.y).toBeGreaterThanOrEqual(0.1);
    expect(victim.pos.y).toBeLessThanOrEqual(GRID_SIZE - 1.1);
  });

  it('Day 3 wave includes 1 lone Stoat Bruiser', () => {
    const sim = makeTestSim(508);
    const plan = buildWavePlan(3, sim.grid, sim.landmarks, sim.seed);
    const totalStoats = plan.groups.reduce((sum, g) => sum + (g.enemyCounts.stoat ?? 0), 0);
    expect(totalStoats).toBe(1);
  });

  // -------------------------------------------------------------------------
  // Hearthlight v2.0 Depth: Synergies, Boons, Landmarks, Weather, Bosses, Endless
  // -------------------------------------------------------------------------
  it('computes adjacency synergies and applies choke bramble 50% slow', () => {
    const sim = makeTestSim(1);
    // Find a dry tile orthogonally adjacent to a bridge -> choke_bramble + irrigated_berry.
    let bridgeAdj: GridPos | null = null;
    for (let y = 0; y < GRID_SIZE && !bridgeAdj; y++) {
      for (let x = 0; x < GRID_SIZE && !bridgeAdj; x++) {
        const t = sim.grid[y][x];
        if (t.terrain !== 'creek' && t.tileId === 'empty') {
          for (const d of [
            { x: 1, y: 0 },
            { x: -1, y: 0 },
            { x: 0, y: 1 },
            { x: 0, y: -1 },
          ]) {
            const nx = x + d.x;
            const ny = y + d.y;
            if (isInBounds(nx, ny) && sim.grid[ny][nx].tileId === 'bridge') {
              bridgeAdj = { x, y };
              break;
            }
          }
        }
      }
    }
    expect(bridgeAdj).not.toBeNull();
    const berryTags = getTileSynergies(sim.grid, sim.landmarks, bridgeAdj!, 'berry_patch');
    expect(berryTags.some((t) => t.id === 'irrigated_berry')).toBe(true);
    const brambleTags = getTileSynergies(sim.grid, sim.landmarks, bridgeAdj!, 'bramble_hedge');
    expect(brambleTags.some((t) => t.id === 'choke_bramble')).toBe(true);

    // Place choke bramble and verify 50% slow.
    placeStructureDirect(sim, bridgeAdj!, 'bramble_hedge', 60);
    expect(getBrambleSlowAt(sim.grid, bridgeAdj!.x, bridgeAdj!.y)).toBe(0.5);

    // High-watch belfry near Hearth.
    const belfryTags = getTileSynergies(sim.grid, sim.landmarks, { x: 4, y: 5 }, 'squirrel_belfry');
    expect(belfryTags.some((t) => t.id === 'high_watch_belfry')).toBe(true);

    // Lantern chain preview linking an unlit landmark.
    const lm = sim.landmarks[0];
    const besideLm = {
      x: Math.max(0, Math.min(GRID_SIZE - 1, lm.gridPos.x + (lm.gridPos.x > 5 ? -1 : 1))),
      y: lm.gridPos.y,
    };
    const chainTags = getTileSynergies(
      sim.grid,
      sim.landmarks,
      besideLm,
      'lantern_post',
      10, // force a connected relay in range to isolate the landmark-link tag check
    );
    expect(chainTags.some((t) => t.id === 'lantern_chain')).toBe(true);
  });

  it('Day 1, 4, 7 Dawns offer 3 Boon choices; Stained Glass expands tether range & Braided Wick saves lantern at 1 HP', () => {
    const sim = makeTestSim(1);
    sim.day = 1;
    sim.ringDuskBell();
    clearNightEnemiesAndQueue(sim);
    advance(sim, 0.1);

    expect(sim.phase).toBe('DAWN_PHASE');
    expect(sim.pendingBoonChoices.length).toBe(3);
    expect(sim.dawnReport!.boonChoicesOffered?.length).toBe(3);
    expect(sim.continueFromDawn()).toBe(false);

    const chosen = sim.pendingBoonChoices[0];
    expect(sim.pickBoon(chosen)).toBe(true);
    expect(sim.activeBoons).toContain(chosen);
    expect(sim.pendingBoonChoices.length).toBe(0);
    expect(sim.continueFromDawn()).toBe(true);

    // Confirm Day 4 and Day 7 offer boons too (and Day 2 does not).
    sim.day = 2;
    sim.ringDuskBell();
    clearNightEnemiesAndQueue(sim);
    advance(sim, 0.1);
    expect(sim.pendingBoonChoices.length).toBe(0);
    sim.continueFromDawn();

    sim.day = 4;
    sim.ringDuskBell();
    clearNightEnemiesAndQueue(sim);
    advance(sim, 0.1);
    expect(sim.pendingBoonChoices.length).toBe(3);
    sim.pickBoon(sim.pendingBoonChoices[0]);
    sim.continueFromDawn();

    sim.day = 7;
    sim.ringDuskBell();
    clearNightEnemiesAndQueue(sim);
    advance(sim, 0.1);
    expect(sim.pendingBoonChoices.length).toBe(3);
    sim.pickBoon(sim.pendingBoonChoices[0]);
    sim.continueFromDawn();

    // Test Stained Glass tether range directly.
    sim.activeBoons.push('stained_glass');
    expect(sim.getTetherRange()).toBe(STAINED_GLASS_TETHER_RANGE);
    const farLantern: GridPos = { x: HEARTH_POS.x + 3, y: HEARTH_POS.y };
    placeStructureDirect(sim, farLantern, 'lantern_post', 10);
    sim.tethers = recomputeNetwork(
      sim.grid,
      sim.landmarks,
      sim.tethers,
      sim.simTime,
      sim.getTetherRange(),
    ).tethers;
    expect(sim.grid[farLantern.y][farLantern.x].isConnectedToHearth).toBe(true);

    // Test Braided Wick saves a lantern post once per night at 1 HP.
    sim.activeBoons.push('braided_wick');
    sim.ringDuskBell();
    clearNightEnemiesAndQueue(sim);
    for (const s of sim.squads) {
      s.pos = { x: 0, y: 0 };
      s.currentTile = { x: 0, y: 0 };
    }
    sim.grid[farLantern.y][farLantern.x].hp = 5;
    injectEnemy(sim, {
      kind: 'stoat',
      pos: { x: farLantern.x, y: farLantern.y },
      hp: 300,
      maxHp: 300,
      damage: 25,
      attackInterval: 1.0,
      targetTile: { ...farLantern },
    });
    advance(sim, 0.25);
    expect(sim.grid[farLantern.y][farLantern.x].isSnuffed).toBe(false);
    expect(sim.grid[farLantern.y][farLantern.x].hp).toBe(1);
    expect(sim.grid[farLantern.y][farLantern.x].wickSavedThisNight).toBe(true);
    expect(sim.drainEvents().some((e) => e.type === 'FLOATING_TEXT' && e.text === 'WICK SAVED!')).toBe(true);
  });

  it('Sunken Bell Shrine tolls & stuns raiders once per night while lit', () => {
    const sim = makeTestSim(1);
    sim.landmarks.push({
      gridPos: { x: 2, y: 5 },
      landmarkId: 'sunken_bell_shrine',
      name: 'Sunken Bell Shrine',
      description: LANDMARK_SPECS.sunken_bell_shrine.description,
      isLit: true,
      berryYield: 0,
      fireCooldown: 0,
      shrineReady: true,
    });
    sim.grid[5][2].landmarkId = 'sunken_bell_shrine';

    sim.ringDuskBell();
    clearNightEnemiesAndQueue(sim);
    for (const s of sim.squads) {
      s.pos = { x: 9, y: 9 };
      s.currentTile = { x: 9, y: 9 };
    }

    const r1 = injectEnemy(sim, { kind: 'weasel', pos: { x: 2.5, y: 5 }, hp: 100, maxHp: 100, moveSpeed: 0 });
    const r2 = injectEnemy(sim, { kind: 'weasel', pos: { x: 1.5, y: 5 }, hp: 100, maxHp: 100, moveSpeed: 0 });

    advance(sim, 0.1);
    expect(sim.landmarks.find((l) => l.landmarkId === 'sunken_bell_shrine')!.shrineReady).toBe(false);
    expect(r1.hp).toBe(100 - SHRINE_DAMAGE);
    expect(r2.hp).toBe(100 - SHRINE_DAMAGE);
    expect(r1.stunTimer).toBeCloseTo(SHRINE_STUN_DURATION, 1);
    expect(sim.drainEvents().some((e) => e.type === 'BELL_TOLL')).toBe(true);
  });

  it('Old Apiary boosts friendly squad damage while lit', () => {
    const sim = makeTestSim(1);
    sim.landmarks.push({
      gridPos: { x: 4, y: 5 },
      landmarkId: 'old_apiary',
      name: 'Old Apiary',
      description: LANDMARK_SPECS.old_apiary.description,
      isLit: true,
      berryYield: 0,
      fireCooldown: 0,
    });
    sim.grid[5][4].landmarkId = 'old_apiary';
    // Put a lantern beside hearth/apiary so network keeps it lit.
    placeStructureDirect(sim, { x: 4, y: 4 }, 'lantern_post');

    sim.ringDuskBell();
    clearNightEnemiesAndQueue(sim);
    const badger = sim.squads.find((s) => s.species === 'badger')!;
    const hare = sim.squads.find((s) => s.species === 'hare')!;
    hare.pos = { x: 9, y: 9 };
    hare.currentTile = { x: 9, y: 9 };
    badger.pos = { x: 5, y: 4 };
    badger.currentTile = { x: 5, y: 4 };

    const target = injectEnemy(sim, { kind: 'weasel', pos: { x: 5.4, y: 4 }, hp: 200, maxHp: 200, moveSpeed: 0 });
    const expectedDmg = Math.round(badger.damage * (1 + APIARY_DAMAGE_BONUS));
    advance(sim, 0.1);
    expect(target.hp).toBe(200 - expectedDmg);
  });

  it('Wave Director schedules varied archetypes, forecastTags, mid-boss (Day 5/6), and Pale Stag (Day 10)', () => {
    const sim = makeTestSim(1);
    const seenMidBossDays = new Set<number>();
    const seenDay4Weathers = new Set<string>();
    const seenDay1Archetypes = new Set<string>();

    for (let s = 1; s <= 24; s++) {
      const m = new GameSim(s);
      m.startGame(s);
      const d1 = buildWavePlan(1, m.grid, m.landmarks, m.seed);
      expect(d1.archetype).toBeDefined();
      expect(d1.forecastTag).toBeTruthy();
      seenDay1Archetypes.add(d1.archetype!);

      const d4 = buildWavePlan(4, m.grid, m.landmarks, m.seed);
      seenDay4Weathers.add(d4.weather);

      const d5 = buildWavePlan(5, m.grid, m.landmarks, m.seed);
      const d6 = buildWavePlan(6, m.grid, m.landmarks, m.seed);
      const hasMid5 = d5.bossKind === 'stoat_boss';
      const hasMid6 = d6.bossKind === 'stoat_boss';
      expect(hasMid5 !== hasMid6).toBe(true);
      seenMidBossDays.add(hasMid5 ? 5 : 6);

      const d10 = buildWavePlan(10, m.grid, m.landmarks, m.seed);
      expect(d10.archetype).toBe('boss_night');
      expect(['boss_night', 'fog']).toContain(d10.weather);
      expect(d10.bossKind).toBe('briarback_boss');
      expect(expandWaveSpawnQueue(d10).some((q) => q.kind === 'briarback_boss')).toBe(true);
    }

    expect(seenMidBossDays.size).toBe(2);
    expect(seenDay4Weathers.size).toBeGreaterThanOrEqual(2);
    expect(seenDay1Archetypes.size).toBeGreaterThanOrEqual(2);

    // Also verify seed 1 Day 10 has Pale Stag and forecast tag
    const day10 = buildWavePlan(10, sim.grid, sim.landmarks, sim.seed);
    expect(day10.forecastTag).toBeTruthy();
    expect(day10.bossKind).toBe('briarback_boss');
  });

  it('continueEndless transitions cleanly from Day 10 VICTORY into Day 11 DAY_PHASE', () => {
    const sim = makeTestSim(1);
    sim.day = 10;
    sim.ringDuskBell();
    clearNightEnemiesAndQueue(sim);
    advance(sim, 0.1);
    expect(sim.phase).toBe('VICTORY');

    expect(sim.continueEndless()).toBe(true);
    expect(sim.endlessMode).toBe(true);
    expect(sim.victoryPath).toBeNull();
    expect(sim.day).toBe(11);
    expect(sim.phase).toBe('DAY_PHASE');
    expect(sim.wavePlan.day).toBe(11);
  });

  // -------------------------------------------------------------------------
  // 2-Step Ability Targeting, Patrol Leash, Bramble DPS & 3 Victory Paths
  // -------------------------------------------------------------------------
  it('supports 2-step ability arming, cancel via R-Click/Esc, and instant Badger self-cast', () => {
    const sim = makeTestSim(701);
    sim.ringDuskBell();
    clearNightEnemiesAndQueue(sim);

    const hare = sim.squads.find((s) => s.species === 'hare')!;
    const badger = sim.squads.find((s) => s.species === 'badger')!;

    // Arm Hare -> enters targeting state without firing yet
    expect(sim.armAbility(hare.id)).toBe(true);
    expect(sim.selectedSquadId).toBe(hare.id);
    expect(sim.armedAbilitySquadId).toBe(hare.id);
    expect(hare.abilityCooldownRemaining).toBe(0);

    // Right-click cancels targeting first without deselecting squad
    expect(sim.handleTileRightClick({ x: 3, y: 3 })).toBe(true);
    expect(sim.armedAbilitySquadId).toBeNull();
    expect(sim.selectedSquadId).toBe(hare.id);

    // Second right-click deselects cleanly (no accidental blind cast)
    expect(sim.handleTileRightClick({ x: 3, y: 3 })).toBe(true);
    expect(sim.selectedSquadId).toBeNull();
    expect(hare.abilityCooldownRemaining).toBe(0);

    // Arm & left-click casts at chosen target tile and stays selected
    expect(sim.armAbility(hare.id)).toBe(true);
    const dest: GridPos = { x: 4, y: 5 };
    expect(sim.handleTileLeftClick(dest)).toBe(true);
    expect(sim.armedAbilitySquadId).toBeNull();
    expect(sim.selectedSquadId).toBe(hare.id);
    expect(hare.abilityCooldownRemaining).toBeGreaterThan(0);

    // Badger Shieldwall self-casts immediately on armAbility
    expect(sim.armAbility(badger.id)).toBe(true);
    expect(badger.shieldwallActive).toBe(true);
    expect(sim.armedAbilitySquadId).toBeNull();
    expect(sim.selectedSquadId).toBe(badger.id);
  });

  it('patrol leash intercepts threats within anchorTile radius and returns afterward', () => {
    const sim = makeTestSim(702);
    sim.ringDuskBell();
    clearNightEnemiesAndQueue(sim);

    const badger = sim.squads.find((s) => s.species === 'badger')!;
    const anchor: GridPos = { x: 4, y: 5 };
    badger.pos = { ...anchor };
    badger.currentTile = { ...anchor };
    badger.anchorTile = { ...anchor };
    badger.path = [];
    badger.isIntercepting = false;

    // Place stationary enemy 1.5 tiles from anchor (inside PATROL_LEASH_RADIUS=2.0)
    injectEnemy(sim, {
      kind: 'weasel',
      pos: { x: 3, y: 5 },
      hp: 300,
      maxHp: 300,
      moveSpeed: 0,
      damage: 0,
    });

    advance(sim, 0.8);
    expect(badger.anchorTile).toEqual(anchor);
    expect(badger.pos.x).toBeLessThan(anchor.x - 0.1);

    // Once threat is cleared, squad returns to anchorTile
    clearNightEnemiesAndQueue(sim);
    injectEnemy(sim, {
      kind: 'weasel',
      pos: { x: 0, y: 0 },
      hp: 300,
      maxHp: 300,
      moveSpeed: 0,
    });
    advance(sim, 1.8);
    expect(gridDist(badger.pos, anchor)).toBeLessThan(0.6);
  });

  it('Bramble Hedge deals thorn chip damage to ground enemies passing through', () => {
    const sim = makeTestSim(703);
    const brambleTile: GridPos = { x: 4, y: 5 };
    placeStructureDirect(sim, brambleTile, 'bramble_hedge', 60);

    sim.ringDuskBell();
    clearNightEnemiesAndQueue(sim);
    // Keep squads away so only Bramble deals damage
    for (const sq of sim.squads) {
      sq.pos = { x: 0, y: 0 };
      sq.currentTile = { x: 0, y: 0 };
      sq.anchorTile = { x: 0, y: 0 };
    }

    const e = injectEnemy(sim, {
      kind: 'stoat',
      pos: { x: brambleTile.x, y: brambleTile.y },
      hp: 100,
      maxHp: 100,
      moveSpeed: 0,
      damage: 0,
    });

    advance(sim, 1.2);
    expect(e.hp).toBeLessThan(100);
  });

  it('achieves Grand Illumination victory after 3 consecutive dawns with all landmarks lit', () => {
    const sim = makeTestSim(704);
    for (const lm of sim.landmarks) {
      const near: GridPos = {
        x: Math.max(0, Math.min(9, lm.gridPos.x + (lm.gridPos.x > 5 ? -1 : 1))),
        y: lm.gridPos.y,
      };
      for (const pos of findPathableChainToward(HEARTH_POS, lm.gridPos, sim)) {
        placeStructureDirect(sim, pos, 'lantern_post');
      }
      if (!sim.grid[near.y][near.x].landmarkId && sim.grid[near.y][near.x].tileId !== 'hearth') {
        placeStructureDirect(sim, near, 'lantern_post');
      }
    }
    const net = recomputeNetwork(sim.grid, sim.landmarks, sim.tethers, sim.simTime);
    sim.tethers = net.tethers;
    expect(sim.landmarks.every((l) => l.isLit)).toBe(true);

    // Hold Night 1 -> Dawn streak 1 (pick Day 1 boon so continueFromDawn advances)
    sim.ringDuskBell();
    clearNightEnemiesAndQueue(sim);
    advance(sim, 0.1);
    expect(sim.phase).toBe('DAWN_PHASE');
    expect(sim.illuminationStreak).toBe(1);
    if (sim.pendingBoonChoices.length > 0) sim.pickBoon(sim.pendingBoonChoices[0]);
    sim.continueFromDawn();

    // Hold Night 2 -> Dawn streak 2
    sim.ringDuskBell();
    clearNightEnemiesAndQueue(sim);
    advance(sim, 0.1);
    expect(sim.phase).toBe('DAWN_PHASE');
    expect(sim.illuminationStreak).toBe(2);
    if (sim.pendingBoonChoices.length > 0) sim.pickBoon(sim.pendingBoonChoices[0]);
    sim.continueFromDawn();

    // Hold Night 3 -> Grand Illumination Victory!
    sim.ringDuskBell();
    clearNightEnemiesAndQueue(sim);
    advance(sim, 0.1);
    expect(sim.phase).toBe('VICTORY');
    expect(sim.victoryPath).toBe('illumination');
    expect(sim.illuminationStreak).toBe(3);
  });

  it('achieves Bountiful Harvest victory by offering 90 berries into the Feast Hearth', () => {
    const sim = makeTestSim(705);
    sim.berries = 90;
    for (let i = 0; i < 6; i++) {
      expect(sim.offerFeastBerries()).toBe(true);
    }
    expect(sim.harvestOffered).toBe(90);
    expect(sim.berries).toBe(0);
    expect(sim.phase).toBe('VICTORY');
    expect(sim.victoryPath).toBe('harvest');
    expect(sim.offerFeastBerries()).toBe(false);
  });

  it('applies Starting Charters (squads, berries, starting boon, harvest goal, and full recruit pool)', () => {
    const sim = new GameSim(801);
    sim.setCharter('riverfolk');
    expect(sim.squads.map((s) => s.species)).toEqual(['otter', 'squirrel']);
    expect(sim.activeBoons).toContain('river_current');
    sim.startGame();
    expect(sim.berries).toBe(11);
    expect(sim.getSnapshot().availableRecruits).toEqual(['badger', 'hare']);
    expect(sim.recruitSquad('badger')).toBe(true);
    expect(sim.squads.some((s) => s.species === 'badger')).toBe(true);

    const foragers = new GameSim(802);
    foragers.setCharter('foragers');
    foragers.startGame();
    expect(foragers.berries).toBe(16);
    expect(foragers.getSnapshot().harvestGoal).toBe(75);

    const lampliters = new GameSim(803);
    lampliters.setCharter('lampliters');
    lampliters.startGame();
    expect(lampliters.activeBoons).toContain('stained_glass');
    expect(lampliters.getTetherRange()).toBe(STAINED_GLASS_TETHER_RANGE);
  });

  it('applies new Dawn Boon effects (crows_tithe, gilded_feast, long_ember, briar_blood, wayfarers_bell, starlit_spire)', () => {
    const sim = makeTestSim(810);
    sim.activeBoons.push('crows_tithe', 'gilded_feast', 'long_ember', 'briar_blood', 'wayfarers_bell', 'starlit_spire');

    expect(sim.getSnapshot().harvestGoal).toBe(75);
    expect(sim.getSnapshot().rerollCost).toBe(3);
    expect(sim.getSnapshot().repairCost).toBe(1);

    // Wayfarer's Bell reduces ability cooldown by 25%
    const badger = sim.squads.find((s) => s.species === 'badger')!;
    sim.ringDuskBell();
    expect(sim.triggerSquadAbility(badger.id)).toBe(true);
    expect(badger.abilityCooldownRemaining).toBeCloseTo(badger.abilityCooldown * 0.75, 2);

    // Crow's Tithe grants +1 berry immediately on crow kill
    const berriesBefore = sim.berries;
    const crow = injectEnemy(sim, { kind: 'crow', pos: { x: 5.5, y: 4.5 }, hp: 1, maxHp: 42, moveSpeed: 0 });
    sim.squads.find((s) => s.species === 'hare')!.pos = { x: 5.5, y: 4.5 };
    // Trigger damage via acorn/bramble-independent direct squad hit
    const hare = sim.squads.find((s) => s.species === 'hare')!;
    hare.attackCooldown = 0;
    advance(sim, 0.1);
    if (crow.hp > 0) advance(sim, 0.5);
    expect(sim.berries).toBeGreaterThanOrEqual(berriesBefore + 1);
  });

  it('generates all 4 map archetypes with rotating landmarks (including runs without watermill)', () => {
    const seenArchetypes = new Set<string>();
    const seenWithoutMill = { count: 0 };
    const seenLandmarks = new Set<string>();

    for (let s = 1; s <= 120; s++) {
      const m = generateMap(s);
      seenArchetypes.add(m.mapArchetype);
      expect(m.grid[HEARTH_POS.y][HEARTH_POS.x].tileId).toBe('hearth');
      expect(m.grid[HEARTH_POS.y][HEARTH_POS.x].terrain).not.toBe('creek');
      expect(m.landmarks.length).toBe(3);
      for (const lm of m.landmarks) {
        seenLandmarks.add(lm.landmarkId);
        expect(lm.isLit).toBe(false);
      }
      if (!m.landmarks.some((l) => l.landmarkId === 'abandoned_watermill')) {
        seenWithoutMill.count += 1;
      }
    }

    expect(seenArchetypes).toEqual(
      new Set(['winding_creek', 'forked_delta', 'highland_ridge', 'twin_ponds']),
    );
    expect(seenLandmarks.size).toBe(5);
    expect(seenWithoutMill.count).toBeGreaterThan(0);
  });

  it('applies seasonal gameplay twists for spring and frost plus deterministic daily seeds', () => {
    // Daily seed stability
    const d1 = getDailySeed(new Date('2026-12-27T01:00:00Z'));
    const d2 = getDailySeed(new Date('2026-12-27T23:59:59Z'));
    const d3 = getDailySeed(new Date('2026-12-28T00:00:00Z'));
    expect(d1).toBe(d2);
    expect(d1).not.toBe(d3);

    // Spring: +15% weasels and +1 estimated berry income per lit berry patch
    const sim = makeTestSim(1);
    const autumnWeasels = sim.wavePlan.groups.reduce((acc, g) => acc + (g.enemyCounts.weasel ?? 0), 0);
    const autumnEst = sim.getSnapshot().estimatedBerryIncome;
    sim.setSeasonTheme('spring');
    const springWeasels = sim.wavePlan.groups.reduce((acc, g) => acc + (g.enemyCounts.weasel ?? 0), 0);
    const springEst = sim.getSnapshot().estimatedBerryIncome;
    expect(springWeasels).toBeGreaterThan(autumnWeasels);
    expect(springEst).toBeGreaterThan(autumnEst);

    // Frost: Stoats spawn with +10% HP and ground enemies slow on bridge/creek
    sim.setSeasonTheme('frost');
    sim.ringDuskBell();
    const stoat = injectEnemy(sim, { kind: 'stoat', pos: { x: 5, y: 7 }, hp: 100, maxHp: 100 });
    expect(stoat.kind).toBe('stoat');
    const bridgePos = { x: 5, y: 7 };
    expect(sim.grid[bridgePos.y][bridgePos.x].tileId).toBe('bridge');
    const xBefore = stoat.pos.x;
    const yBefore = stoat.pos.y;
    advance(sim, 0.25);
    const movedFrost = Math.hypot(stoat.pos.x - xBefore, stoat.pos.y - yBefore);

    const simAut = makeTestSim(1);
    simAut.setSeasonTheme('autumn');
    simAut.ringDuskBell();
    const stoatAut = injectEnemy(simAut, { kind: 'stoat', pos: { x: 5, y: 7 }, hp: 100, maxHp: 100 });
    const axBefore = stoatAut.pos.x;
    const ayBefore = stoatAut.pos.y;
    advance(simAut, 0.25);
    const movedAutumn = Math.hypot(stoatAut.pos.x - axBefore, stoatAut.pos.y - ayBefore);
    expect(movedFrost).toBeLessThan(movedAutumn);
  });

  it('Cobble Path allows building over with other cards and boosts squad speed', () => {
    const sim = makeTestSim(42);
    const cobbleSpot = (() => {
      for (let y = 0; y < GRID_SIZE; y++) {
        for (let x = 0; x < GRID_SIZE; x++) {
          if (sim.grid[y][x].tileId === 'cobble_path') return { x, y };
        }
      }
      return null;
    })();
    expect(cobbleSpot).not.toBeNull();

    // Cannot place cobble on cobble, can place other structures over it.
    expect(canPlaceTile(sim.grid, cobbleSpot!, 'cobble_path').valid).toBe(false);
    const lanternCheck = canPlaceTile(sim.grid, cobbleSpot!, 'lantern_post');
    expect(lanternCheck.valid).toBe(true);
    expect(lanternCheck.reason).toBe('Replaces cobble path');

    // Speed boost on cobble vs plain grass/village tile.
    const simCobble = makeTestSim(42);
    simCobble.ringDuskBell();
    const squadC = simCobble.squads[0];
    const startTile = { x: 4, y: 5 };
    simCobble.grid[startTile.y][startTile.x].tileId = 'cobble_path';
    simCobble.grid[startTile.y][startTile.x].placed = true;
    simCobble.grid[startTile.y][startTile.x].terrain = 'village';
    squadC.pos = { x: startTile.x, y: startTile.y };
    squadC.currentTile = { ...startTile };
    squadC.path = [{ x: startTile.x + 1, y: startTile.y }];
    squadC.shieldwallActive = false;
    advance(simCobble, 0.2);
    const cobbleDist = Math.hypot(squadC.pos.x - startTile.x, squadC.pos.y - startTile.y);

    const simPlain = makeTestSim(42);
    simPlain.ringDuskBell();
    const squadP = simPlain.squads[0];
    simPlain.grid[startTile.y][startTile.x].tileId = 'empty';
    simPlain.grid[startTile.y][startTile.x].placed = true;
    simPlain.grid[startTile.y][startTile.x].terrain = 'village';
    squadP.pos = { x: startTile.x, y: startTile.y };
    squadP.currentTile = { ...startTile };
    squadP.path = [{ x: startTile.x + 1, y: startTile.y }];
    squadP.shieldwallActive = false;
    advance(simPlain, 0.2);
    const plainDist = Math.hypot(squadP.pos.x - startTile.x, squadP.pos.y - startTile.y);

    expect(cobbleDist).toBeGreaterThan(plainDist * 1.25);

    // Actually building a lantern over cobble replaces the tile cleanly.
    const lanternCard = sim.hand.find((c) => c.tileId === 'lantern_post');
    expect(lanternCard).toBeDefined();
    sim.selectCard(lanternCard!.uid);
    expect(sim.placeCardAt(cobbleSpot!)).toBe(true);
    expect(sim.grid[cobbleSpot!.y][cobbleSpot!.x].tileId).toBe('lantern_post');
  });

  it('escalates recruit costs as the roster grows and applies difficulty Pacts', () => {
    const sim = makeTestSim(7);
    expect(sim.squads.length).toBe(2);
    const thirdCost = sim.getRecruitCost('squirrel');
    expect(thirdCost).toBe(13); // base 10 + 3 for 3rd squad

    sim.berries = 30;
    expect(sim.recruitSquad('squirrel')).toBe(true);
    expect(sim.squads.length).toBe(3);
    expect(sim.getRecruitCost('otter')).toBe(16); // base 8 + 8 for 4th squad

    const baseRepair = sim.getRepairCost();
    sim.setPacts(['costly_mending', 'deep_fog', 'lean_harvest', 'night_swarm']);
    expect(sim.getRepairCost()).toBe(baseRepair + 2);
    expect(sim.getSnapshot().activePacts).toHaveLength(4);
  });

  it('makes the first cobble_path each day free and emits FREE PATH! on dry tiles', () => {
    const sim = makeTestSim(11);
    const startPlacements = sim.placementsLeft;
    const spot = findAdjacentEmptyDry(sim);
    expect(spot).not.toBeNull();

    sim.hand = [
      { uid: 'free_p1', tileId: 'cobble_path', name: 'Cobble Path', shortDesc: '', cost: 0 },
      { uid: 'paid_p2', tileId: 'cobble_path', name: 'Cobble Path', shortDesc: '', cost: 0 },
    ];
    sim.selectCard('free_p1');
    expect(sim.placeCardAt(spot!)).toBe(true);
    expect(sim.freePathUsedToday).toBe(true);
    expect(sim.placementsLeft).toBe(startPlacements);

    const events = sim.drainEvents();
    expect(
      events.some((e) => e.type === 'FLOATING_TEXT' && e.text === 'FREE PATH!'),
    ).toBe(true);

    const secondSpot = findAdjacentEmptyDry(sim);
    expect(secondSpot).not.toBeNull();
    sim.selectCard('paid_p2');
    expect(sim.placeCardAt(secondSpot!)).toBe(true);
    expect(sim.placementsLeft).toBe(startPlacements - 1);
  });

  it('applies Hearth Brazier healing aura and Beehive double-bee synergy near Berry Patch', () => {
    const sim = makeTestSim(21);
    const brazierPos: GridPos = { x: HEARTH_POS.x - 1, y: HEARTH_POS.y };
    const hivePos: GridPos = { x: HEARTH_POS.x + 1, y: HEARTH_POS.y };
    const berryPos: GridPos = { x: HEARTH_POS.x + 1, y: HEARTH_POS.y + 1 };

    placeStructureDirect(sim, brazierPos, 'hearth_brazier');
    placeStructureDirect(sim, hivePos, 'bee_hive');
    placeStructureDirect(sim, berryPos, 'berry_patch');

    expect(
      getTileSynergies(sim.grid, sim.landmarks, hivePos, 'bee_hive').some(
        (t) => t.id === 'berry_beehive',
      ),
    ).toBe(true);

    const squad = sim.squads[0];
    squad.pos = { x: brazierPos.x, y: brazierPos.y };
    squad.currentTile = { ...brazierPos };
    squad.hp = Math.floor(squad.maxHp * 0.5);
    const hpBefore = squad.hp;

    sim.ringDuskBell();
    clearNightEnemiesAndQueue(sim);
    injectEnemy(sim, { kind: 'crow', pos: { x: hivePos.x + 1, y: hivePos.y } });
    advance(sim, 0.5);

    expect(squad.hp).toBeGreaterThan(hpBefore);
    const stings = sim.drainEvents().filter((e) => e.type === 'APIARY_STING');
    expect(stings.length).toBeGreaterThanOrEqual(2);
  });
});
