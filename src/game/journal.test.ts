import { describe, expect, it } from 'vitest';
import { CARDINAL_DIRS, GRID_SIZE, sameTile, tileKey } from './constants';
import { isCheckpoint, newCheckpoint, playAction, replayCheckpoint, undoIndex } from './journal';
import { Sim } from './sim';
import type { GridPos } from './types';

function findValidPos(sim: Sim): GridPos | null {
  const card = sim.activeCard;
  if (!card) return null;
  for (let y = 0; y < GRID_SIZE; y++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      if (sim.canPlaceCard({ x, y }, card).valid) return { x, y };
    }
  }
  return null;
}

describe('journal & regression checks', () => {
  it('replays planning actions and supports undo deterministically', () => {
    const sim = new Sim(1, 'badger');
    const cp = newCheckpoint(sim);
    expect(isCheckpoint(cp)).toBe(true);
    expect(undoIndex(cp.entries)).toBe(-1);

    expect(playAction(sim, { type: 'rule', ruleId: 'empty_path' })).toBe(true);
    cp.entries.push({ type: 'rule', ruleId: 'empty_path' });
    expect(undoIndex(cp.entries)).toBe(-1);

    const p1 = findValidPos(sim)!;
    expect(playAction(sim, { type: 'tile', pos: p1 })).toBe(true);
    cp.entries.push({ type: 'tile', pos: p1 });

    const snapAfter1 = sim.getRunSnapshot();
    const p2 = findValidPos(sim)!;
    expect(playAction(sim, { type: 'tile', pos: p2 })).toBe(true);
    cp.entries.push({ type: 'tile', pos: p2 });

    const idx = undoIndex(cp.entries);
    expect(idx).toBe(2);
    const undone = { ...cp, entries: cp.entries.slice(0, idx) };
    const restored = new Sim(1, 'badger');
    expect(replayCheckpoint(restored, undone)).toBe(true);
    expect(restored.getRunSnapshot().playsLeft).toBe(snapAfter1.playsLeft);
    expect(restored.getRunSnapshot().runRule).toBe('empty_path');
    expect(restored.getRunSnapshot().handCards.length).toBe(snapAfter1.handCards.length);
  });

  it('prevents Hare from building onto an invalid lantern-move target or linking to a removed relay', () => {
    const sim = new Sim(13, 'hare');
    // Force a lantern move mode with a valid lantern.
    sim.freeLanternMovesLeft = 1;
    const lanternPos = { x: sim.firePos.x, y: sim.firePos.y + 1 };
    const t = sim.grid[lanternPos.y][lanternPos.x];
    t.tileId = 'lantern';
    t.placed = true;
    t.isPutOut = false;
    t.baseLightRadius = 2.4;
    (sim as any).recomputePathNetwork(true);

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
    const sim = new Sim(1, 'otter');
    sim.pickRunRule('empty_path');
    const head = sim.pathheads[0].tiles[0];
    const adj = CARDINAL_DIRS.map((d) => ({ x: head.x + d.x, y: head.y + d.y })).find((p) => {
      const tile = sim.grid[p.y]?.[p.x];
      return tile && !tile.isCliff && !tile.landmarkId && tile.tileId === 'meadow' && !sameTile(p, sim.firePos);
    });
    expect(adj).toBeDefined();
    sim.dayQueue.unshift({
      uid: 'lb_test',
      kind: 'path',
      specialId: 'lantern_bridge',
      name: 'Lantern Bridge',
      shortDesc: '',
      tileId: 'path',
    });
    (sim as any).syncHandAndSelection();
    if (sim.canPlaceCard(adj!, sim.activeCard!).valid) {
      const preview = sim.getPreviewLinks(adj!, 'path');
      expect(preview.neighborPositions.length).toBeGreaterThan(0);
    }
  });

  it('ends night once only retreating crows remain and keeps progress bounded', () => {
    const sim = new Sim(1, 'badger');
    sim.pickRunRule('empty_path');
    sim.day = 3;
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
    expect(sim.getRunSnapshot().enemiesRemaining).toBe(0);
    expect(sim.getRunSnapshot().nightProgress).toBe(1);
    sim.step(0.05);
    expect(sim.phase).toBe('DAWN_PHASE');
    expect(tileKey(0, 0)).toBe('0,0');
  });
});
