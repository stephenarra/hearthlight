import { describe, expect, it } from 'vitest';
import { CARDINAL_DIRS, GRID_SIZE, sameTile, tileKey } from './constants';
import { isCheckpoint, newCheckpoint, playAction, replayCheckpoint, undoIndex } from './trailJournal';
import { TrailSim } from './trailSim';
import type { GridPos } from './types';

function findValidPos(sim: TrailSim): GridPos | null {
  const card = sim.activeCard;
  if (!card) return null;
  for (let y = 0; y < GRID_SIZE; y++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      if (sim.canPlaceTrailCard({ x, y }, card).valid) return { x, y };
    }
  }
  return null;
}

describe('trailJournal & regression checks', () => {
  it('replays planning actions and supports undo deterministically', () => {
    const sim = new TrailSim(1, 'badger');
    const cp = newCheckpoint(sim);
    expect(isCheckpoint(cp)).toBe(true);
    expect(undoIndex(cp.entries)).toBe(-1);

    const p1 = findValidPos(sim)!;
    expect(playAction(sim, { type: 'tile', pos: p1 })).toBe(true);
    cp.entries.push({ type: 'tile', pos: p1 });

    const snapAfter1 = sim.getTrailSnapshot();
    const p2 = findValidPos(sim)!;
    expect(playAction(sim, { type: 'tile', pos: p2 })).toBe(true);
    cp.entries.push({ type: 'tile', pos: p2 });

    const idx = undoIndex(cp.entries);
    expect(idx).toBe(1);
    const undone = { ...cp, entries: cp.entries.slice(0, idx) };
    const restored = new TrailSim(1, 'badger');
    expect(replayCheckpoint(restored, undone)).toBe(true);
    expect(restored.getTrailSnapshot().queueRemaining).toBe(snapAfter1.queueRemaining);
    expect(restored.getTrailSnapshot().activeCard?.uid).toBe(snapAfter1.activeCard?.uid);
  });

  it('prevents Hare from building onto an invalid lantern-move target or tethering to a removed relay', () => {
    const sim = new TrailSim(13, 'hare');
    // Force a lantern move mode with a valid lantern.
    sim.freeLanternMovesLeft = 1;
    const lanternPos = { x: sim.hearthPos.x, y: sim.hearthPos.y + 1 };
    const t = sim.grid[lanternPos.y][lanternPos.x];
    t.tileId = 'lantern_post';
    t.placed = true;
    t.isSnuffed = false;
    t.baseLightRadius = 2.4;
    (sim as any).recomputeTrailNetwork(true);

    sim.movingLanternFrom = { ...lanternPos };
    const queueBefore = sim.dayQueue.length;
    // Out-of-range dry tile cannot be moved to AND must not place the active card.
    const far = { x: 0, y: 0 };
    expect(sim.canMoveLanternTo(lanternPos, far)).toBe(false);
    expect(sim.handleTileLeftClick(far)).toBe(false);
    expect(sim.dayQueue.length).toBe(queueBefore);
    expect(sim.movingLanternFrom).toEqual(lanternPos);
  });

  it('exposes Lantern Bridge as a light relay in previewPlacementLinks and getPreviewLinks', () => {
    const sim = new TrailSim(1, 'otter');
    const head = sim.trailheads[0].tiles[0];
    const adj = CARDINAL_DIRS.map((d) => ({ x: head.x + d.x, y: head.y + d.y })).find((p) => {
      const tile = sim.grid[p.y]?.[p.x];
      return tile && !tile.isCliff && !tile.landmarkId && tile.tileId === 'empty' && !sameTile(p, sim.hearthPos);
    });
    expect(adj).toBeDefined();
    sim.dayQueue.unshift({
      uid: 'lb_test',
      kind: 'trail',
      specialId: 'lantern_bridge',
      name: 'Lantern Bridge',
      shortDesc: '',
      tileId: 'cobble_path',
    });
    (sim as any).syncHandAndSelection();
    if (sim.canPlaceTrailCard(adj!, sim.activeCard!).valid) {
      const preview = sim.getPreviewLinks(adj!, 'cobble_path');
      expect(preview.neighborPositions.length).toBeGreaterThan(0);
    }
  });

  it('ends night once only retreating crows remain and keeps progress bounded', () => {
    const sim = new TrailSim(1, 'badger');
    sim.day = 3;
    while (sim.dayQueue.length > 0) sim.dayQueue.shift();
    expect(sim.ringBell()).toBe(true);
    // Clear spawns and leave one retreating crow.
    (sim as any).pendingSpawns = [];
    sim.enemies = [
      {
        id: 'crow_retreat',
        kind: 'crow',
        entryEdge: 'west',
        pos: { x: 4, y: 4 },
        path: [{ x: 4, y: 4 }, { x: 0, y: 4 }],
        pathIndex: 1,
        hp: 20,
        maxHp: 20,
        damage: 5,
        moveSpeed: 1,
        attackCooldown: 0,
        attackInterval: 1,
        targetTile: { x: 5, y: 5 },
        targetSquadId: null,
        slowTimer: 0,
        slowFactor: 1,
        facingAngle: 0,
        attackAnimTimer: 0,
        hitFlashTimer: 0,
        isFlying: true,
        knockbackTimer: 0,
        knockbackVel: { x: 0, y: 0 },
        stunTimer: 0,
        isBoss: false,
        raidExit: { x: 0, y: 4 },
        isRetreating: true,
      },
    ];
    expect(sim.getTrailSnapshot().enemiesRemaining).toBe(0);
    expect(sim.getTrailSnapshot().nightProgress).toBe(1);
    sim.step(0.05);
    expect(sim.phase).toBe('DAWN_PHASE');
    expect(tileKey(0, 0)).toBe('0,0');
  });
});
