import { describe, expect, it } from 'vitest';
import { GRID_SIZE } from './constants';
import { isCheckpoint, isRunRecord, readRunRecord, newCheckpoint, playAction, replayCheckpoint, undoIndex } from './journal';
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

    const p1 = findValidPos(sim)!;
    expect(playAction(sim, { type: 'tile', pos: p1 })).toBe(true);
    cp.entries.push({ type: 'tile', pos: p1 });

    const snapAfter1 = sim.getRunSnapshot();
    const p2 = findValidPos(sim)!;
    expect(playAction(sim, { type: 'tile', pos: p2 })).toBe(true);
    cp.entries.push({ type: 'tile', pos: p2 });

    const idx = undoIndex(cp.entries);
    expect(idx).toBe(1);
    const undone = { ...cp, entries: cp.entries.slice(0, idx) };
    const restored = new Sim(1);
    expect(replayCheckpoint(restored, undone)).toBe(true);
    expect(restored.getRunSnapshot().pathLeft).toBe(snapAfter1.pathLeft);
    expect(restored.getRunSnapshot().handCards.length).toBe(snapAfter1.handCards.length);
  });

  it('restores planning snapshots in place identically to replayCheckpoint (preserving grid identity)', () => {
    const sim = new Sim(7);
    const gridRef = sim.grid;
    const cp = newCheckpoint(sim);
    const p1 = findValidPos(sim)!;
    expect(playAction(sim, { type: 'tile', pos: p1 })).toBe(true);
    cp.entries.push({ type: 'tile', pos: p1 });

    // Advance one night so Undo would otherwise re-simulate combat.
    sim.ringBell();
    while ((sim.phase as string) === 'NIGHT_PHASE') sim.step(0.05);
    cp.entries.push({ type: 'night' });
    if ((sim.phase as string) === 'DAWN_PHASE') {
      sim.continueFromDawn();
      cp.entries.push({ type: 'dawn', reward: null });
      cp.day = sim.day;
    }

    const beforeUndo = sim.capturePlanningSnapshot();
    const expectedSnap = sim.getRunSnapshot();
    const p2 = findValidPos(sim)!;
    expect(playAction(sim, { type: 'tile', pos: p2 })).toBe(true);
    expect(sim.getRunSnapshot().pathLeft !== expectedSnap.pathLeft || sim.getRunSnapshot().playsLeft !== expectedSnap.playsLeft).toBe(true);

    sim.restorePlanningSnapshot(beforeUndo);
    expect(sim.grid).toBe(gridRef);
    expect(sim.getRunSnapshot()).toEqual(expectedSnap);

    const replayed = new Sim(7);
    expect(replayCheckpoint(replayed, cp)).toBe(true);
    expect(sim.pathheads).toEqual(replayed.pathheads);
    expect(sim.links).toEqual(replayed.links);
    expect(sim.playsLeft).toBe(replayed.playsLeft);
    expect(sim.pathLeft).toBe(replayed.pathLeft);
    expect(sim.liftsLeft).toBe(replayed.liftsLeft);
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
    expect([replayed.seed, replayed.fireHp]).toEqual([12, a.sim.fireHp]);
  });


  it('reads runs saved before modifiers and raiders were renamed', () => {
    const night = { result: { lost: 6, through: { stoat: 1, briarback_boss: 1, brute_boss: 1, mole: 2 } } };
    const old = {
      rules: 'r3-old', seed: 1, rule: null, result: null, finishedAt: null,
      checkpoint: { version: 5, seed: 1, day: 5, entries: [{ type: 'night' }], info: { id: 'a', flip: 'thorn' }, facts: [null, { night }] },
    };
    const before = JSON.stringify(old);
    const run = readRunRecord(old)!;
    expect(run.modifier).toBeNull();
    expect(run.checkpoint.info!.modifier).toBe('thorn');
    expect(run.checkpoint.facts![1]!.night!.result!.through).toEqual({ raccoon: 1, pale_stag: 1, root_brute: 1, mole: 2 });
    expect(JSON.stringify(old)).toBe(before);
    expect(readRunRecord(run)).toEqual(run);
    for (const bad of [null, 'x', {}, { ...old, seed: 2 }]) expect(readRunRecord(bad)).toBeNull();
  });

  it('turns down saves from older versions and removed moves without crashing', () => {
    const fresh = newCheckpoint(new Sim(1));
    // An old save still loads as a record, but no longer replays. Those named an animal.
    for (const version of [1, 2] as const) {
      const old = { ...fresh, version, keeper: 'hare' };
      expect(isCheckpoint(old)).toBe(true);
      expect(replayCheckpoint(new Sim(1), old)).toBe(false);
      expect(isRunRecord({ rules: 'r2-old', checkpoint: old, result: null, seed: 1, keeper: 'hare', modifier: 'crossfire', finishedAt: null })).toBe(true);
    }

    const removed = [
      { type: 'trade' }, { type: 'draw' }, { type: 'tower', mode: 'move' },
      { type: 'rule', ruleId: 'crossfire' }, { type: 'arm_lantern', active: true }, { type: 'pocket' }, { type: 'extra_play' },
    ];
    for (const entry of removed) {
      const cp = { ...fresh, entries: [entry as never] };
      expect(replayCheckpoint(new Sim(1), cp), entry.type).toBe(false);
    }
  });

});
