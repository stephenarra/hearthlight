import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addTime, newCheckpoint, nightEntry, playAction, replayCheckpoint, runRecord, type Checkpoint, type RunRecord,
} from './journal';
import { Sim } from './sim';
import { MAX_STORED_RUNS, readRuns, saveFinishedRun } from '../storage';
import { runExportFile } from '../ui/runExport';

const store = new Map<string, string>();
let quota = Infinity;
beforeEach(() => {
  store.clear();
  quota = Infinity;
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (v.length > quota) throw new Error('QuotaExceededError');
      store.set(k, v);
    },
    removeItem: (k: string) => store.delete(k),
  });
});

/** Plays nights without building anything, so the Fire eventually goes out. */
function playUntilLoss(seed: number): { sim: Sim; checkpoint: Checkpoint } {
  const sim = new Sim(seed);
  const checkpoint = newCheckpoint(sim);
  while (sim.phase !== 'GAME_OVER' && sim.phase !== 'VICTORY') {
    if (sim.runRuleChoices.length) {
      const action = { type: 'rule' as const, ruleId: sim.runRuleChoices[0] };
      playAction(sim, action);
      checkpoint.entries.push(action);
    }
    expect(sim.ringBell()).toBe(true);
    while ((sim.phase as string) === 'NIGHT_PHASE') sim.step(0.05);
    checkpoint.entries.push(nightEntry(sim));
    addTime(checkpoint, sim.day, 'plan', 1500);
    if ((sim.phase as string) === 'DAWN_PHASE') {
      const reward = sim.draftChoices.length ? 'skip' as const : null;
      if (reward) expect(sim.skipDraft()).toBe(true);
      expect(sim.continueFromDawn()).toBe(true);
      checkpoint.entries.push({ type: 'dawn', reward });
      checkpoint.day = sim.day;
    }
  }
  return { sim, checkpoint };
}

const record = (seed: number): RunRecord => {
  const { sim, checkpoint } = playUntilLoss(seed);
  return runRecord(checkpoint, sim, { won: sim.phase === 'VICTORY', day: sim.day, fireHp: sim.fireHp });
};

describe('run records', () => {
  it('round trips a lost run through an export', () => {
    const run = record(1);
    expect(run.result!.won).toBe(false);
    const [exported] = JSON.parse(JSON.stringify(runExportFile([run]))).runs as RunRecord[];
    const replayed = new Sim(exported.seed);
    expect(replayCheckpoint(replayed, exported.checkpoint)).toBe(true);
    expect(replayed.phase).toBe('GAME_OVER');
    expect([replayed.day, replayed.fireHp]).toEqual([run.result!.day, run.result!.fireHp]);
    expect(exported.checkpoint.times![0]).toEqual({ plan: 1500, night: 0, dawn: 0 });
  });

  it('round trips a won run', () => {
    // Jumping to the last night keeps this quick; the journal still replays from Day 1.
    const sim = new Sim(1);
    const checkpoint = newCheckpoint(sim);
    for (let day = 1; day <= 9; day++) {
      if (sim.runRuleChoices.length) {
        const action = { type: 'rule' as const, ruleId: sim.runRuleChoices[0] };
        playAction(sim, action);
        checkpoint.entries.push(action);
      }
      sim.fireHp = 999;
      expect(sim.ringBell()).toBe(true);
      while ((sim.phase as string) === 'NIGHT_PHASE') sim.step(0.05);
      checkpoint.entries.push({ type: 'night' });
      if ((sim.phase as string) !== 'DAWN_PHASE') break;
      const reward = sim.draftChoices.length ? 0 : null;
      if (reward !== null) sim.pickDraft(reward);
      sim.continueFromDawn();
      checkpoint.entries.push({ type: 'dawn', reward });
      checkpoint.day = sim.day;
    }
    // The health cheat above isn't in the journal, so replay it the same way.
    const replayed = new Sim(1);
    expect(replayCheckpoint(replayed, checkpoint, (entry, stage) => {
      if (entry.type === 'night' && stage === 'before') replayed.fireHp = 999;
    })).toBe(true);
    expect(replayed.phase).toBe('VICTORY');
    expect([replayed.day, replayed.fireHp]).toEqual([sim.day, sim.fireHp]);
  });

  it('keeps the newest runs, ignoring damaged entries', () => {
    const run = record(1);
    store.set('game.runs', '{not json');
    expect(readRuns()).toEqual([]);
    store.set('game.runs', JSON.stringify([null, 4, { rules: 'x' }, run, { ...run, checkpoint: { ...run.checkpoint, entries: [null] } }]));
    expect(readRuns()).toHaveLength(1);
    for (let i = 0; i < MAX_STORED_RUNS + 3; i++) saveFinishedRun({ ...run, finishedAt: String(i) });
    expect(readRuns()).toHaveLength(MAX_STORED_RUNS);
    expect(readRuns().at(-1)!.finishedAt).toBe(String(MAX_STORED_RUNS + 2));
  });

  it('drops the oldest runs when storage is full, and keeps them in memory when it cannot save at all', () => {
    const run = record(1);
    quota = JSON.stringify([run]).length * 2 + 10;
    for (let i = 0; i < 4; i++) expect(saveFinishedRun({ ...run, finishedAt: String(i) })).toBe(true);
    expect(readRuns().map((r) => r.finishedAt)).toEqual(['2', '3']);
    quota = 0;
    expect(saveFinishedRun(run)).toBe(false);
    expect(readRuns()).toHaveLength(3);
    quota = Infinity;
    expect(saveFinishedRun(run)).toBe(true);
  });

  it('lets an Endless run replace the win it continued from', () => {
    const run = record(1);
    const win: RunRecord = { ...run, result: { won: true, day: 9, fireHp: 5 } };
    saveFinishedRun(win);
    saveFinishedRun({ ...win, checkpoint: { ...win.checkpoint, endless: true, entries: [...win.checkpoint.entries, { type: 'dawn', reward: null, endless: true }] } });
    expect(readRuns()).toHaveLength(1);
    expect(readRuns()[0].checkpoint.endless).toBe(true);
  });
});
