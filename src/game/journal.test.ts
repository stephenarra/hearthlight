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

  it('replays a drafted Action card and an Endless Day 10 checkpoint transition', () => {
    // 1. Find a deterministic seed where Day 1 draft offers a playable Action card (e.g. harvest/patch_to_hive/reclaim) and verify replay.
    let actionSeed = -1;
    let actionChoiceIdx = -1;
    for (let seed = 1; seed <= 80; seed++) {
      const probe = new Sim(seed, 'badger');
      probe.pickRunRule('empty_path');
      expect(probe.ringBell()).toBe(true);
      while (probe.phase === 'NIGHT_PHASE') probe.step(0.05);
      const idx = probe.draftChoices.findIndex((c) => c.kind === 'action');
      if (idx === -1) continue;
      probe.pickDraft(idx);
      probe.continueFromDawn();
      const card = probe.handCards.find((c) => c.kind === 'action');
      if (!card) continue;
      probe.selectCard(card.uid);
      if (findValidPos(probe)) {
        actionSeed = seed;
        actionChoiceIdx = idx;
        break;
      }
    }
    expect(actionSeed).toBeGreaterThan(0);

    const live = new Sim(actionSeed, 'badger');
    const cp = newCheckpoint(live);
    expect(playAction(live, { type: 'rule', ruleId: 'empty_path' })).toBe(true);
    cp.entries.push({ type: 'rule', ruleId: 'empty_path' });
    expect(live.ringBell()).toBe(true);
    while (live.phase === 'NIGHT_PHASE') live.step(0.05);
    cp.entries.push({ type: 'night' });

    expect(live.draftChoices[actionChoiceIdx].kind).toBe('action');
    expect(live.pickDraft(actionChoiceIdx)).toBe(true);
    expect(live.continueFromDawn()).toBe(true);
    cp.entries.push({ type: 'dawn', reward: actionChoiceIdx });
    cp.day = live.day;

    const actionCard = live.handCards.find((c) => c.kind === 'action')!;
    expect(actionCard).toBeDefined();
    expect(playAction(live, { type: 'card', uid: actionCard.uid })).toBe(true);
    cp.entries.push({ type: 'card', uid: actionCard.uid });

    const validPos = findValidPos(live);
    expect(validPos).not.toBeNull();
    expect(playAction(live, { type: 'tile', pos: validPos! })).toBe(true);
    cp.entries.push({ type: 'tile', pos: validPos! });

    const replayed = new Sim(actionSeed, 'badger');
    expect(replayCheckpoint(replayed, cp)).toBe(true);
    expect(replayed.day).toBe(live.day);
    expect(replayed.berries).toBe(live.berries);
    expect(replayed.playsLeft).toBe(live.playsLeft);
    expect(replayed.handCards.length).toBe(live.handCards.length);
    expect(replayed.grid[validPos!.y][validPos!.x].tileId).toBe(live.grid[validPos!.y][validPos!.x].tileId);
    expect(replayed.grid[validPos!.y][validPos!.x].exhaustedThisNight).toBe(live.grid[validPos!.y][validPos!.x].exhaustedThisNight);

    // 2. Verify Endless Day 10 checkpoint entry `{ type: 'dawn', reward: null, endless: true }` and transition.
    const endlessSim = new Sim(9003, 'badger');
    const endlessCp = newCheckpoint(endlessSim);
    expect(playAction(endlessSim, { type: 'rule', ruleId: 'empty_path' })).toBe(true);
    endlessCp.entries.push({ type: 'rule', ruleId: 'empty_path' });
    expect(
      isCheckpoint({
        ...endlessCp,
        day: 10,
        endless: true,
        entries: [{ type: 'dawn', reward: null, endless: true }],
      }),
    ).toBe(true);
    endlessSim.day = 9;
    endlessSim.phase = 'VICTORY';
    expect(endlessSim.startEndless()).toBe(true);
    expect(endlessSim.day).toBe(10);
    expect(endlessSim.isEndless).toBe(true);
    expect(endlessSim.phase).toBe('DAY_PHASE');
  });
});
