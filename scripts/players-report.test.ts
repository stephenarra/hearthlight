import { expect, it } from 'vitest';
import type { DayFacts, NightFacts, RunInfo } from '../src/game/dayFacts';
import type { RunRecord } from '../src/game/journal';
import type { Visit } from '../src/visit';
import { range, report, type BotRun, type Row } from './players-report';

const NOW = Date.parse('2027-02-01T12:00:00Z');
const at = '2027-01-30T10:00:00.000Z';
const row = <T,>(data: T, more = {}): Row<T> => ({ at, seen: at, who: 'player', data, ...more });
const visit = (id: string, more: Partial<Visit> = {}): Row<Visit> => row({ id, build: 'b', touch: false, screen: [1, 1, 1], readyMs: 1000, assetsMs: 1000, status: 'ready', contextLost: 0, quality: 'high', frameMs: 16, errors: [], ...more });

/** A day on which `cards` were played: L for a Lantern, B for an Acorn Tower. */
function days(cards: string[], lost = 0, more: Partial<DayFacts> = {}): DayFacts[] {
  let lanterns = 0, acorns = 0;
  return cards.map((c, i) => {
    lanterns += c.split('L').length - 1; acorns += c.split('B').length - 1;
    const l = i === cards.length - 1 ? lost : 0;
    const night: NightFacts = { fireHp: 10, forecast: l, lanterns, acorns, hives: 0, onHighGround: 0, path: 5, relic: null, pickedUp: 1, pathLeft: 0, playsLeft: 2 - c.length, result: { lost: l, through: l ? { weasel: 1 } : {} } };
    return { undos: 0, refused: {}, hitViews: 0, forecastOpens: 0, ...more, night };
  });
}
let id = 0;
function run(facts: DayFacts[], result: 'won' | 'lost' | 'left' | null, info: Partial<RunInfo> = {}, more = {}): Row<RunRecord> {
  const day = facts.length;
  return row({
    rules: 'now', seed: 1, modifier: null, finishedAt: null, ...(result === 'left' ? { left: true as const } : {}),
    result: result === 'won' || result === 'lost' ? { won: result === 'won', day, fireHp: 0 } : null,
    checkpoint: { version: 5, seed: 1, day, entries: [{ type: 'night' }], facts,
      info: { id: `run${id++}`, visit: 'v1', n: 1, source: 'random', fromDay: 1, startedAt: at, rules: 'now', builds: [], modifier: null, raider: 'boar', ground: 'cliff', ...info } },
  }, more);
}
const bots: BotRun[] = [{ rules: 'now', label: 'none', policy: 'free', raider: 'boar', won: true, day: 9, lifts: 18, a: 3, h: 9, mix: { BL: 3, BB: 6 } }, { rules: 'old', label: 'none', policy: 'free', raider: 'boar', won: false, day: 9, lifts: 0, a: 1, h: 1, mix: {} }];
const show = (runs: Row<RunRecord>[], visits = [visit('v1')], options = {}) => report({ visits, runs }, bots, { now: NOW, ...options }).replace(/ {2,}/g, ' ');

it('counts players beside the bots on the same rules', () => {
  const text = show([run(days(['BL', 'BL', 'BL', 'BL'], 10), 'lost'), run(days(['BL', 'BB']), 'won'), run(days(['BB'], 10), 'lost', { source: 'menu' })]);
  // Wins count random maps only; cards count every map.
  expect(text).toContain('No rule: players 1 of 2 (50%) 71% 29% 0% 0% 0% 0% 1.0 0%');
  expect(text).toContain('bot, planning 1 of 1 (100%) 33% 67% 0% 0% 0% 0% 2.0 75%');
  expect(text).toContain('Same cards every day, in runs of 4 nights or more: 1 of 1 (100%). Most often BL');
  expect(text).toContain('No rule, Boars 1 of 2 (50%)');
});

it('does not count the days a retry copied', () => {
  const facts = days(['BL', 'BL', 'LL'], 0, { refused: { dark: 2 } });
  const text = show([run(facts.slice(0, 2), 'lost', { n: 1 }), run(facts, 'won', { n: 2, source: 'retry', fromDay: 3 })]);
  expect(text).toContain('building in the dark 2 of 2 (100%) 100% 6');
  expect(text).toContain('Won 0, lost 1, left unfinished 0');
  expect(text).toContain('After a loss (1): retried a day 100%');
  expect(text).toContain('No rule: players 0 of 1 (0%) 67% 0% 33%');
});

it('tells a run that was left from one still being played', () => {
  const text = show([run(days(['BL']), null), run(days(['BL']), null, {}, { seen: new Date(NOW - 60_000).toISOString() }), run(days(['BL']), 'left')]);
  expect(text).toContain('left unfinished 2, maybe still playing 1');
});

it('spots a wrong forecast, but not the night the Fire goes out', () => {
  const lost = days(['BL'], 10); lost[0].night!.forecast = 25;
  expect(show([run(lost, 'lost')])).not.toContain('BUG');
  const wrong = days(['BL'], 3); wrong[0].night!.forecast = 1;
  expect(show([run(wrong, null)])).toContain('BUG: the forecast was wrong on 1 nights');
});

it('leaves out the owner, older rules and made-up runs', () => {
  const old = run(days(['BL']), 'won'); old.data.rules = 'old'; old.at = '2027-01-02T00:00:00.000Z';
  const fake = run([{ undos: -1 } as DayFacts], 'won');
  const text = show([run(days(['BL']), 'won', {}, { who: 'owner' }), run(days(['BL']), 'lost'), old, fake, row({} as RunRecord)]);
  expect(text).toContain('1 visits, 2 runs');
  expect(text).toContain('Not shown: 1 runs by the owner');
  expect(text).toContain('Set aside: 2 runs');
  expect(text).toContain('1 runs on older rules left out');
  expect(text).toContain('No rule: players 0 of 1');
  expect(show([old], [], { since: '2027-01-15' })).toContain('Nothing to report yet');
});

it('gives wide ranges to small samples', () => {
  expect(range(5, 10).map((x) => Math.round(100 * x))).toEqual([24, 76]);
  expect(range(0, 0)).toEqual([0, 1]);
});
