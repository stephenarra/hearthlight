import { beforeEach, describe, expect, it, vi } from 'vitest';
import { nextRunNumber, readBestRuns, readRun, readWins, recordBestRun, saveWin } from './storage';

const store = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (key: string) => store.get(key) ?? null,
  setItem: (key: string, value: string) => { store.set(key, value); },
  removeItem: (key: string) => { store.delete(key); },
});
const stored = (key: string) => JSON.parse(store.get(key)!);
const put = (key: string, value: unknown) => store.set(key, JSON.stringify(value));

describe('saved data from when each run picked an animal', () => {
  beforeEach(() => store.clear());

  it('adds up old stamps per map without erasing them', () => {
    put('game.wins', { '1:badger': 2, '1:hare': 1, '12:otter': 4 });
    expect(readWins()).toEqual({ 1: 3, 12: 4 });
    saveWin(1);
    saveWin(14);
    expect(readWins()).toEqual({ 1: 4, 12: 4, 14: 1 });
    expect(stored('game.wins')).toMatchObject({ '1:badger': 2, '1:hare': 1, '12:otter': 4 });
  });

  it('reads stamps saved under the earlier name', () => {
    put('hearthlight.trailcraft.wins', { '2:squirrel': 3 });
    saveWin(2);
    expect(readWins()).toEqual({ 2: 4 });
  });

  it('keeps best and Daily results', () => {
    put('game.best', { bestDay: 7, bestFireHp: 5, totalWins: 2, dailyBestDay: { '2026-12-30': 6 }, bestByKeeper: { hare: 7 } });
    expect(readBestRuns()).toEqual({ bestDay: 7, bestFireHp: 5, totalWins: 2, dailyBestDay: { '2026-12-30': 6 }, mapBestDay: {} });
    recordBestRun({ seed: 1, day: 3, fireHp: 0, won: false });
    expect(readBestRuns()).toMatchObject({ bestDay: 7, totalWins: 2, dailyBestDay: { '2026-12-30': 6 } });
    expect(stored('game.best').bestByKeeper).toEqual({ hare: 7 });
  });

  it('still offers an old saved run, which then fails to replay with the usual message', () => {
    put('game.run', { version: 2, keeper: 'otter', seed: 1, day: 3, entries: [] });
    expect(readRun()).toMatchObject({ seed: 1, day: 3 });
  });
});

it('remembers the furthest night on each map', () => {
  store.clear();
  for (const [seed, day] of [[1, 6], [1, 4], [12, 2]]) recordBestRun({ seed, day, fireHp: 0, won: false });
  expect(readBestRuns().mapBestDay).toEqual({ 1: 6, 12: 2 });
});

it('counts runs on this device, and survives a damaged count', () => {
  store.clear();
  expect([nextRunNumber(), nextRunNumber()]).toEqual([1, 2]);
  put('game.runCount', 'lots');
  expect(nextRunNumber()).toBe(1);
});
