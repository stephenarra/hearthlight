import { expect, it } from 'vitest';
import { GRID_SIZE } from './constants';
import { addNightResult, factsFor, nightFacts, refusalCode } from './dayFacts';
import { rewindTo } from './hindsight';
import { newCheckpoint, nightEntry, playAction, replayCheckpoint } from './journal';
import { Sim } from './sim';

const spots = Array.from({ length: GRID_SIZE ** 2 }, (_, i) => ({ x: i % GRID_SIZE, y: Math.floor(i / GRID_SIZE) }));

it('gives every refused click a reason, and none to clicks that work', () => {
  const codes = new Set<string>();
  for (const seed of [1, 2, 14]) for (const kind of ['path', 'lantern', 'acorn', 'hive']) for (const pos of spots) {
    const sim = new Sim(seed);
    const card = [sim.pathCard, ...sim.handCards].find((c) => c?.kind === kind);
    if (!card) continue;
    playAction(sim, { type: 'card', uid: card.uid });
    const code = refusalCode(sim, pos);
    expect(playAction(sim, { type: 'tile', pos })).toBe(code === null);
    if (code) codes.add(code);
  }
  for (const code of ['dark', 'not_path_end', 'lantern_far', 'taken']) expect(codes).toContain(code);
});

it('records each night the way it went, and keeps earlier days on a retry', () => {
  const sim = new Sim(1);
  const run = newCheckpoint(sim);
  while (sim.phase === 'DAY_PHASE') {
    const day = factsFor(run, sim.day);
    const night = day.night = nightFacts(sim);
    sim.ringBell();
    while ((sim.phase as string) === 'NIGHT_PHASE') sim.step(0.05);
    addNightResult(night, sim);
    run.entries.push(nightEntry(sim));
    if (sim.continueFromDawn()) { run.entries.push({ type: 'dawn', reward: null }); run.day = sim.day; }
  }
  const nights = run.facts!.map((f) => f!.night!);
  expect(nights.length).toBeGreaterThan(1);
  for (const n of nights.slice(0, -1)) expect(n.result!.lost).toBe(n.forecast);
  expect(nights.at(-1)!.result!.lost).toBe(nights.at(-1)!.fireHp);
  expect(nights[0].result!.through).toEqual({ weasel: 2 });

  const retry = rewindTo(run, 2);
  expect(retry.facts).toEqual(run.facts!.slice(0, 1));
  expect(replayCheckpoint(new Sim(1), retry)).toBe(true);
});
