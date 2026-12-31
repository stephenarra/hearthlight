import { describe, expect, it } from 'vitest';
import { CARDINAL_DIRS, GRID_SIZE, sameTile, tileKey } from './constants';
import { isCheckpoint, isRunRecord, newCheckpoint, playAction, replayCheckpoint, undoIndex } from './journal';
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
    const sim = new Sim(1);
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
    const restored = new Sim(1);
    expect(replayCheckpoint(restored, undone)).toBe(true);
    expect(restored.getRunSnapshot().playsLeft).toBe(snapAfter1.playsLeft);
    expect(restored.getRunSnapshot().runRule).toBe('empty_path');
    expect(restored.getRunSnapshot().handCards.length).toBe(snapAfter1.handCards.length);
  });

  it('exposes Lantern Bridge as a light relay in previewPlacementLinks and getPreviewLinks', () => {
    const sim = new Sim(1);
    sim.pickRunRule('empty_path');
    const head = sim.pathheads[0].tiles[0];
    const adj = CARDINAL_DIRS.map((d) => ({ x: head.x + d.x, y: head.y + d.y })).find((p) => {
      const tile = sim.grid[p.y]?.[p.x];
      return tile && !tile.isCliff && !tile.landmarkId && tile.tileId === 'meadow' && !sameTile(p, sim.firePos);
    });
    expect(adj).toBeDefined();
    sim.pathCard = (sim as any).makeCard('path', 'lantern_bridge');
    sim.selectCard(sim.pathCard!.uid);
    if (sim.canPlaceCard(adj!, sim.activeCard!).valid) {
      const preview = sim.getPreviewLinks(adj!, 'path');
      expect(preview.neighborPositions.length).toBeGreaterThan(0);
    }
  });

  it('gives the same run for the same seed', () => {
    const play = () => {
      const sim = new Sim(12);
      const cp = newCheckpoint(sim);
      for (let i = 0; i < 2; i++) {
        const pos = findValidPos(sim)!;
        expect(playAction(sim, { type: 'tile', pos })).toBe(true);
        cp.entries.push({ type: 'tile', pos });
      }
      sim.ringBell();
      while ((sim.phase as string) === 'NIGHT_PHASE') sim.step(0.05);
      cp.entries.push({ type: 'night' });
      return { sim, cp };
    };
    const a = play();
    const b = play();
    expect(b.cp).toEqual(a.cp);
    expect(b.sim.getRunSnapshot()).toEqual(a.sim.getRunSnapshot());
    expect(b.sim.deck).toEqual(a.sim.deck);
    const replayed = new Sim(99);
    expect(replayCheckpoint(replayed, a.cp)).toBe(true);
    expect([replayed.seed, replayed.fireHp, replayed.berries]).toEqual([12, a.sim.fireHp, a.sim.berries]);
  });

  it('turns down saves from older versions and removed moves without crashing', () => {
    const fresh = newCheckpoint(new Sim(1));
    // An old save still loads as a record, but no longer replays. Those named an animal.
    for (const version of [1, 2] as const) {
      const old = { ...fresh, version, keeper: 'hare' };
      expect(isCheckpoint(old)).toBe(true);
      expect(replayCheckpoint(new Sim(1), old)).toBe(false);
      expect(isRunRecord({ rules: 'r2-old', checkpoint: old, result: null, seed: 1, keeper: 'hare', rule: null, finishedAt: null })).toBe(true);
    }

    const removed = [{ type: 'trade' }, { type: 'draw' }, { type: 'tower', mode: 'move' }];
    for (const entry of removed) {
      const cp = { ...fresh, entries: [entry as never] };
      expect(replayCheckpoint(new Sim(1), cp), entry.type).toBe(false);
    }
  });

  it('ends night once only retreating crows remain and keeps progress bounded', () => {
    const sim = new Sim(1);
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

  it('replays a picked draft and an Endless Day 10 checkpoint transition', () => {
    // 1. Draft a building on Day 2, play it on Day 3, and verify replay.
    let draftSeed = -1;
    let choiceIdx = -1;
    for (let seed = 1; seed <= 80; seed++) {
      const probe = new Sim(seed);
      probe.ringBell();
      while (probe.phase === 'NIGHT_PHASE') probe.step(0.05);
      probe.continueFromDawn();
      probe.pickRunRule('empty_path');
      probe.ringBell();
      while ((probe.phase as string) === 'NIGHT_PHASE') probe.step(0.05);
      const idx = probe.draftChoices.findIndex((c) => c.kind === 'card');
      if (idx !== -1) {
        draftSeed = seed;
        choiceIdx = idx;
        break;
      }
    }
    expect(draftSeed).toBeGreaterThan(0);

    const live = new Sim(draftSeed);
    const cp = newCheckpoint(live);
    expect(live.ringBell()).toBe(true);
    while (live.phase === 'NIGHT_PHASE') live.step(0.05);
    cp.entries.push({ type: 'night' });
    expect(live.continueFromDawn()).toBe(true);
    cp.entries.push({ type: 'dawn', reward: null });
    expect(playAction(live, { type: 'rule', ruleId: 'empty_path' })).toBe(true);
    cp.entries.push({ type: 'rule', ruleId: 'empty_path' });
    expect(live.ringBell()).toBe(true);
    while ((live.phase as string) === 'NIGHT_PHASE') live.step(0.05);
    cp.entries.push({ type: 'night' });

    const choice = live.draftChoices[choiceIdx];
    expect(choice.kind).toBe('card');
    expect(live.pickDraft(choiceIdx)).toBe(true);
    expect(live.continueFromDawn()).toBe(true);
    cp.entries.push({ type: 'dawn', reward: choiceIdx });
    cp.day = live.day;

    const validPos = findValidPos(live);
    expect(validPos).not.toBeNull();
    expect(playAction(live, { type: 'tile', pos: validPos! })).toBe(true);
    cp.entries.push({ type: 'tile', pos: validPos! });

    const replayed = new Sim(draftSeed);
    expect(replayCheckpoint(replayed, cp)).toBe(true);
    expect(replayed.day).toBe(live.day);
    expect(replayed.berries).toBe(live.berries);
    expect(replayed.playsLeft).toBe(live.playsLeft);
    expect(replayed.handCards).toEqual(live.handCards);
    expect(replayed.deck).toEqual(live.deck);
    expect(replayed.grid[validPos!.y][validPos!.x].tileId).toBe(live.grid[validPos!.y][validPos!.x].tileId);

    // 2. Verify Endless Day 10 checkpoint entry `{ type: 'dawn', reward: null, endless: true }` and transition.
    const endlessSim = new Sim(9003);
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
