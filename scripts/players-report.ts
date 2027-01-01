// Turns runs and visits from real players into the report printed by `npm run players`.
// Each section answers one question from docs/metrics.md. Percentages always come with their counts.
import type { DayFacts, RunInfo } from '../src/game/dayFacts';
import { readRunRecord, type RunRecord } from '../src/game/journal';
import { RUN_MAX_DAYS, getEnemyName } from '../src/game/rules';
import type { EnemyKind } from '../src/game/types';
import { MODIFIERS, SPECIAL_RAIDER_NAME, type Modifier } from '../src/game/rules';
import type { Visit } from '../src/visit';

export interface Row<T> { at: string; seen: string; who: string; data: T }
export interface PlayerData { visits: Row<Visit>[]; runs: Row<RunRecord>[] }
/** One bot run from `npm run balance`. */
export interface BotRun { rules?: string; label: string; policy: string; raider: string; won: boolean; day: number; lifts: number; a: number; h: number; mix: Record<string, number> }

/** Fewer visits than this, and the runs should be read one by one. */
const ENOUGH = 30;
/** A run heard from this recently may still be going. */
const STILL_PLAYING_MS = 6 * 3600_000;

const REFUSED: Record<string, string> = {
  outside: 'off the map', no_plays: 'no plays left today', path_high_ground: 'path up high ground', already_path: 'already a path',
  bridge_beside: 'bridge next to a bridge', bridge_shape: 'bridge over a bend', taken: 'spot taken', not_path_end: 'path not at its end',
  creek: 'building in the creek', goat_high_ground: 'building on high ground (Goat Path)', relic: 'on a relic', bramble: 'building on brambles',
  lantern_far: 'Lantern too far from light', dark: 'building in the dark',
};

const median = (list: number[], at = 0.5) => list.length ? [...list].sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(at * list.length))] : NaN;
const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);
const percent = (x: number, n: number) => n ? `${Math.round(100 * x / n)}%` : '–';
const of = (x: number, n: number) => `${x} of ${n}${n ? ` (${percent(x, n)})` : ''}`;
/** 95% range for a share (Wilson). Treats runs as separate, so it is too narrow if a few people play many. */
export function range(x: number, n: number): [number, number] {
  if (!n) return [0, 1];
  const z = 1.96, p = x / n, mid = p + z * z / (2 * n), half = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)), d = 1 + z * z / n;
  return [Math.max(0, (mid - half) / d), Math.min(1, (mid + half) / d)];
}
const won = (x: number, n: number) => {
  if (!n) return 'no runs';
  const [lo, hi] = range(x, n);
  return `${of(x, n)}, likely ${Math.round(100 * lo)}–${Math.round(100 * hi)}%`;
};

interface Run { id: string; row: Row<RunRecord>; info: RunInfo; end: 'won' | 'lost' | 'left' | 'playing'; day: number; days: { day: number; facts: DayFacts; cards: string | null }[]; placed: boolean; nights: number }

const count = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 1e6;
function goodFacts(f: DayFacts | null): boolean {
  if (f === null) return true;
  if (typeof f !== 'object' || ![f.undos, f.hitViews, f.forecastOpens].every(count) || !f.refused || !Object.values(f.refused).every(count)) return false;
  const n = f.night;
  return !n || ([n.fireHp, n.forecast, n.lanterns, n.acorns, n.hives, n.pickedUp, n.playsLeft].every(count) &&
    (!n.result || (count(n.result.lost) && !!n.result.through && Object.values(n.result.through).every(count))));
}

/** Null if the record is damaged or made up: anyone can send to the public address. */
function readRun(row: Row<RunRecord>, now: number): Run | null {
  const r = readRunRecord(row.data);
  if (!r) return null;
  row = { ...row, data: r };
  const { info, facts = [], entries } = r.checkpoint;
  if (!info || typeof info !== 'object' || typeof info.id !== 'string' || !count(info.n) || !(info.raider in SPECIAL_RAIDER_NAME) || !(info.modifier === null || info.modifier in MODIFIERS)) return null;
  if (!Array.isArray(facts) || facts.length > RUN_MAX_DAYS || !facts.every(goodFacts)) return null;
  const from = info.fromDay ?? 1;
  const days = facts.flatMap((f, i) => {
    if (!f || i + 1 < from) return [];
    const before = i ? facts[i - 1]?.night : { lanterns: 0, acorns: 0, hives: 0 };
    let cards: string | null = null;
    if (f.night && before) {
      const l = f.night.lanterns - before.lanterns, b = f.night.acorns + f.night.hives - before.acorns - before.hives;
      // Same letters as the bot report.
      if (l >= 0 && b >= 0 && l + b <= 4) cards = 'B'.repeat(b) + 'L'.repeat(l) || '-';
    }
    return [{ day: i + 1, facts: f, cards }];
  });
  const end = r.result ? (r.result.won ? 'won' : 'lost') : r.left || now - Date.parse(row.seen) > STILL_PLAYING_MS ? 'left' : 'playing';
  return { id: info.id, row, info, end, day: r.result?.day ?? r.checkpoint.day, days, placed: entries.some((e) => e.type === 'tile') || days.some((d) => d.facts.undos > 0), nights: facts.filter((f) => f?.night?.result).length };
}

const rule = (modifier: string | null) => modifier ? MODIFIERS[modifier as Modifier]?.name ?? modifier : 'No rule';
const table = (rows: string[][]) => {
  const widths = rows[0].map((_, i) => Math.max(...rows.map((r) => r[i].length)));
  return rows.map((r) => '  ' + r.map((c, i) => i ? c.padStart(widths[i]) : c.padEnd(widths[i])).join('   ').trimEnd());
};
const tally = (list: string[]) => Object.entries(Object.groupBy(list, (x) => x)).map(([k, v]) => [k, v!.length] as const).sort((a, b) => b[1] - a[1]);
const MIXES = ['BL', 'BB', 'LL', 'B', 'L', '-'];

export function report(data: PlayerData, bots: BotRun[], { who = 'player', since = '', now = Date.now() } = {}): string {
  const out: string[] = [];
  const section = (title: string, lines: string[]) => out.push('', title, ...lines);
  const mine = <T,>(rows: Row<T>[]) => rows.filter((r) => (who === 'all' || r.who === who) && r.at >= since);
  const visits = mine(data.visits).map((v) => v.data).filter((v) => v && typeof v === 'object' && typeof v.id === 'string');
  const all = mine(data.runs).map((r) => readRun(r, now));
  const runs = all.filter((r) => r !== null);
  const hidden = data.runs.length - all.length, damaged = all.length - runs.length;

  out.push(`${visits.length} visits, ${runs.length} runs, ${runs.filter((r) => r.info.n === 1).length} devices playing for the first time`);
  if (hidden) out.push(`Not shown: ${hidden} runs by ${who === 'player' ? 'the owner' : 'others'} or before the start date.`);
  if (damaged) out.push(`Set aside: ${damaged} runs that are damaged, made up, or from before runs had notes.`);
  if (!runs.length && !visits.length) { out.push('Nothing to report yet.'); return out.join('\n'); }
  if (visits.length < ENOUGH) out.push(`Fewer than ${ENOUGH} visits: don't trust the percentages. Read single runs (last section) and look for the same mistake twice.`);

  const loads = [['Phones and tablets', true], ['Computers', false]] as const;
  section('Does it load and run well?', [
    ...table([['', 'visits', 'failed', 'lost graphics', 'ready (middle)', 'ready (slowest 10%)', 'lowered quality', 'ms per frame'],
      ...loads.flatMap(([name, touch]) => {
        const v = visits.filter((x) => !!x.touch === touch);
        if (!v.length) return [];
        const ready = v.map((x) => x.readyMs).filter(count), frames = v.map((x) => x.frameMs).filter(count);
        const s = (ms: number) => Number.isNaN(ms) ? '–' : (ms / 1000).toFixed(1) + 's';
        // Touch devices start on 'balanced', computers on 'high'.
        return [[name, String(v.length), String(v.filter((x) => x.status === 'error').length), String(v.filter((x) => x.contextLost > 0).length), s(median(ready)), s(median(ready, 0.9)),
          String(v.filter((x) => x.quality === 'low' || (!touch && x.quality === 'balanced')).length), frames.length ? median(frames).toFixed(0) : '–']];
      })]),
    ...(visits.some((v) => v.status === 'loading') ? [`  ${of(visits.filter((v) => v.status === 'loading').length, visits.length)} left before it was ready`] : []),
    ...tally(visits.flatMap((v) => Array.isArray(v.errors) ? v.errors.map(String) : [])).slice(0, 5).map(([e, n]) => `  Error in ${n} ${n === 1 ? 'visit' : 'visits'}: ${e.slice(0, 110)}`),
  ]);

  const started = new Set(runs.map((r) => r.info.visit));
  const firsts = runs.filter((r) => r.info.n === 1);
  section('Do new players get going?', [
    `  Visits that started a run: ${of(visits.filter((v) => started.has(v.id)).length, visits.length)}`,
    `  First runs on a device: ${firsts.length}`,
    ...([['laid a tile or played a card', (r: Run) => r.placed || r.nights > 0], ['finished Night 1', (r: Run) => r.nights >= 1], ['finished Night 3', (r: Run) => r.nights >= 3], ['played to the end', (r: Run) => r.end === 'won' || r.end === 'lost']] as const)
      .map(([name, test]) => `    ${name}: ${of(firsts.filter(test).length, firsts.length)}`),
  ]);

  const days = runs.flatMap((r) => r.days.map((d) => ({ ...d, run: r })));
  const codes = [...new Set(days.flatMap((d) => Object.keys(d.facts.refused)))];
  const refused = codes.map((code) => {
    const hit = days.filter((d) => d.facts.refused[code]);
    return { code, clicks: sum(hit.map((d) => d.facts.refused[code])), runs: new Set(hit.map((d) => d.run)).size, day1: new Set(hit.filter((d) => d.day === 1).map((d) => d.run)).size };
  }).sort((a, b) => b.runs - a.runs || b.clicks - a.clicks);
  const dayOnes = days.filter((d) => d.day === 1).length;
  section('Which rule confuses people?', [
    ...(refused.length ? table([['Refused clicks', 'runs with one', 'on Day 1', 'clicks'],
      ...refused.slice(0, 8).map((r) => [REFUSED[r.code] ?? r.code.slice(0, 30), of(r.runs, runs.length), percent(r.day1, dayOnes), String(r.clicks)])]) : ['  No refused clicks.']),
    `  Undos: ${days.length ? (sum(days.map((d) => d.facts.undos)) / days.length).toFixed(1) : '–'} a day`,
  ]);

  const nights = days.filter((d) => d.facts.night);
  const looked = (d: { facts: DayFacts }) => d.facts.hitViews + d.facts.forecastOpens > 0;
  const leaks = nights.filter((d) => d.facts.night!.forecast > 0), unused = leaks.filter((d) => d.facts.night!.playsLeft > 0);
  // On the night the Fire goes out, the run stops before the rest arrive.
  const wrong = nights.filter((d) => { const n = d.facts.night!; return n.result && n.result.lost !== Math.min(n.forecast, n.fireHp); });
  section('Do they use the forecast?', [
    `  Days with a closer look at a raider or the forecast: ${of(nights.filter(looked).length, nights.length)}`,
    `  Nights started knowing the Fire would be hurt: ${of(leaks.length, nights.length)}`,
    `    with cards still to play: ${of(unused.length, leaks.length)}`,
    `    without a closer look that day: ${of(leaks.filter((d) => !looked(d)).length, leaks.length)}`,
    ...(wrong.length ? [`  BUG: the forecast was wrong on ${wrong.length} nights. First: ${wrong[0].run.id}, Night ${wrong[0].day}`] : []),
  ]);

  const fresh = runs.filter((r) => r.info.source !== 'retry');
  const playing = fresh.filter((r) => r.end === 'playing').length;
  section('Where do runs end? (retries left out)', [
    `  Won ${fresh.filter((r) => r.end === 'won').length}, lost ${fresh.filter((r) => r.end === 'lost').length}, left unfinished ${fresh.filter((r) => r.end === 'left').length}${playing ? `, maybe still playing ${playing}` : ''}`,
    ...table([['Day', 'reached', 'lost here', 'left here', 'who got through on the losing night'],
      ...Array.from({ length: RUN_MAX_DAYS }, (_, i) => i + 1).flatMap((day) => {
        const here = fresh.filter((r) => r.day === day), lost = here.filter((r) => r.end === 'lost');
        const reached = fresh.filter((r) => r.day >= day).length;
        if (!reached) return [];
        const by = tally(lost.flatMap((r) => Object.keys(r.days.at(-1)?.facts.night?.result?.through ?? {})));
        return [[String(day), String(reached), lost.length ? `${lost.length} (${percent(lost.length, reached)})` : '0', here.some((r) => r.end === 'left') ? of(here.filter((r) => r.end === 'left').length, reached).replace(` of ${reached}`, '') : '0',
          by.slice(0, 3).map(([k, n]) => `${getEnemyName(k as EnemyKind) ?? k} ${n}`).join(', ')]];
      })]),
  ]);

  // Win rates and habits only mean something within one version of the rules.
  const rules = [...runs].sort((a, b) => b.row.at.localeCompare(a.row.at))[0]?.row.data.rules;
  const current = fresh.filter((r) => r.row.data.rules === rules);
  const sameBots = bots.filter((b) => b.rules === rules);
  const modifiers = [...new Set([...current.map((r) => r.info.modifier ?? 'none')])].sort((a, b) => a === 'none' ? -1 : b === 'none' ? 1 : a.localeCompare(b));
  const ended = (r: Run) => r.end === 'won' || r.end === 'lost';
  const chance = (r: Run) => r.info.source === 'random' || r.info.source === 'new';
  const line = (name: string, wins: string, mix: string[], lifts: number, nightCount: number, acorns: number, hives: number) =>
    [name, wins, ...MIXES.map((m) => percent(mix.filter((x) => x === m).length, mix.length)), nightCount ? (lifts / nightCount).toFixed(1) : '–', percent(hives, acorns + hives)];
  const BOT: Record<string, string> = { free: 'bot, planning', blindModifier: 'bot, ignores the modifier', alt: 'bot, fixed routine', habit: 'bot, same every day' };
  const play = modifiers.flatMap((modifier) => {
    const mineHere = current.filter((r) => (r.info.modifier ?? 'none') === modifier);
    // Days played in a retry are real choices too. Its village isn't all its own, so it stays out of the rest.
    const d = runs.filter((r) => r.row.data.rules === rules && (r.info.modifier ?? 'none') === modifier).flatMap((r) => r.days).filter((x) => x.facts.night);
    const done = mineHere.filter((r) => chance(r) && ended(r));
    const last = mineHere.flatMap((r) => r.days.at(-1)?.facts.night ?? []);
    const policies = Object.entries(Object.groupBy(sameBots.filter((b) => b.label === modifier && !(modifier === 'none' && b.policy === 'blindModifier')), (b) => b.policy));
    return [
      line(`${rule(modifier === 'none' ? null : modifier)}: players`, done.length ? of(done.filter((r) => r.end === 'won').length, done.length) : '–', d.flatMap((x) => x.cards ?? []), sum(d.map((x) => x.facts.night!.pickedUp)), d.length, sum(last.map((n) => n.acorns)), sum(last.map((n) => n.hives))),
      ...policies.map(([p, b]) => line(`  ${BOT[p] ?? 'bot, ' + p}`, of(b!.filter((x) => x.won).length, b!.length), b!.flatMap((x) => Object.entries(x.mix).flatMap(([m, n]) => Array<string>(n).fill(m))), sum(b!.map((x) => x.lifts)), sum(b!.map((x) => x.day)), sum(b!.map((x) => x.a)), sum(b!.map((x) => x.h)))),
    ];
  });
  const long = current.filter((r) => r.days.filter((d) => d.cards).length >= 4);
  const same = long.filter((r) => new Set(r.days.flatMap((d) => d.cards ?? [])).size === 1);
  const old = fresh.length - current.length;
  section('Do players change plans, like the planning bot?', [
    `  Newest rules only (${rules})${old ? `; ${old} runs on older rules left out` : ''}. Wins count finished runs on random maps.`,
    ...table([['', 'wins', ...MIXES, 'picked up a day', 'Beehives'], ...play]),
    '  Columns are the cards played in a day: L Lantern, B building, - none.',
    `  Same cards every day, in runs of 4 nights or more: ${of(same.length, long.length)}${same.length ? `. Most often ${tally(same.map((r) => r.days.find((d) => d.cards)!.cards!))[0][0]}` : ''}`,
    ...(sameBots.length ? [] : ['  No bot results for these rules. Run `npm run balance`, then this again.']),
  ]);

  const onChance = current.filter((r) => chance(r) && ended(r));
  const groups = Object.entries(Object.groupBy(onChance, (r) => `${rule(r.info.modifier)}, ${SPECIAL_RAIDER_NAME[r.info.raider]}s`)).sort();
  section('Are maps equally hard? (random maps, newest rules)', onChance.length ? [
    ...table([['', 'wins'], ...groups.map(([name, r]) => [name, won(r!.filter((x) => x.end === 'won').length, r!.length)])]),
    '  If the ranges overlap, it is too early to say the maps differ.',
  ] : ['  No finished runs on random maps yet.']);

  // Runs are numbered on each device, so the next number in the same visit is the next run.
  const byNumber = new Map(runs.map((r) => [`${r.info.visit} ${r.info.n}`, r]));
  const next: Record<string, string> = { retry: 'retried a day', replay: 'replayed the map', restart: 'replayed the map', new: 'started a new map' };
  const again = (end: 'won' | 'lost') => {
    const done = runs.filter((r) => r.end === end);
    return [`  After ${end === 'won' ? 'a win' : 'a loss'} (${done.length}): ${tally(done.map((r) => {
      const n = byNumber.get(`${r.info.visit} ${r.info.n + 1}`);
      return n ? next[n.info.source] ?? 'picked a map from the title' : 'no other run that visit';
    })).map(([k, n]) => `${k} ${percent(n, done.length)}`).join(', ') || '–'}`];
  };
  section('Do they want another go?', [...again('lost'), ...again('won')]);

  const read = [...fresh].filter((r) => r.end === 'left' || (r.end === 'lost' && r.info.n <= 2)).sort((a, b) => b.row.seen.localeCompare(a.row.seen)).slice(0, 8);
  section('Runs worth reading: left unfinished, or lost by a new player', read.length ? [
    ...table([['run', 'when', 'on device', 'map', 'ended', 'refused', 'undos'],
      ...read.map((r) => [r.id, r.row.seen.slice(0, 10), `#${r.info.n}`, `${rule(r.info.modifier)}, ${SPECIAL_RAIDER_NAME[r.info.raider]}`, `${r.end === 'left' ? 'left' : 'lost'} Day ${r.day}`,
        String(sum(r.days.flatMap((d) => Object.values(d.facts.refused)))), String(sum(r.days.map((d) => d.facts.undos)))])]),
    '  Watch one night by night: npm run players -- --run <run>',
  ] : ['  None.']);
  return out.join('\n');
}
