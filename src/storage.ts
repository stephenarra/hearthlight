import { MODIFIERS_IN_PLAY, type RunChoice } from './game/rules';
import { isCheckpoint, readRunRecord, type Checkpoint, type RunRecord } from './game/journal';

const prefix = 'game.';
const legacyPrefix = 'hearthlight.trailcraft.';
export type SoundSettings = { muted: boolean; effects: number; ambience: number; music: number };
/** Wins per map, keyed by seed. */
export type WinBook = Record<string, number>;
export type BestRuns = {
  bestDay: number;
  bestFireHp: number;
  totalWins: number;
  dailyBestDay: Record<string, number>;
  /** Furthest night reached per map, keyed by seed. */
  mapBestDay: Record<string, number>;
};

function readRaw(key: string): string | null {
  return localStorage.getItem(prefix + key) ?? localStorage.getItem(legacyPrefix + key);
}

function read(key: string): unknown {
  try { return JSON.parse(readRaw(key) ?? 'null'); }
  catch { return null; }
}

export function writeLocal(
  key: 'choice' | 'run' | 'sound' | 'wins' | 'best' | 'tips' | 'runCount' | 'share',
  value: RunChoice | Checkpoint | SoundSettings | WinBook | BestRuns | string[] | number | boolean | null,
): boolean {
  try {
    if (value === null) {
      localStorage.removeItem(prefix + key);
      localStorage.removeItem(legacyPrefix + key);
    } else {
      localStorage.setItem(prefix + key, JSON.stringify(value));
      localStorage.removeItem(legacyPrefix + key);
    }
    return true;
  } catch {
    // Private or quota-limited browsing still allows an in-memory session.
    return false;
  }
}

export function readRun(): Checkpoint | null {
  const run = read('run');
  return isCheckpoint(run) ? run : null;
}

/** The map and modifier last picked. null before the first pick. */
export function readChoice(): RunChoice | null {
  const c = read('choice') as Partial<RunChoice> | null;
  if (!c || !(c.seed === null || (typeof c.seed === 'number' && c.seed === c.seed >>> 0))) return null;
  return { seed: c.seed, modifier: MODIFIERS_IN_PLAY.find(m => m === c.modifier) ?? null };
}

export function readSound(): SoundSettings {
  const values = read('sound') as Partial<SoundSettings> | null;
  const level = (v: number | undefined, unset: number) => typeof v === 'number' && v >= 0 && v <= 1 ? v : unset;
  return {
    muted: values?.muted === true,
    effects: level(values?.effects, 1),
    ambience: level(values?.ambience, 1),
    music: level(values?.music, 0.6),
  };
}

// Stored wins are keyed by seed. Older saves split each map by animal
// ("12:hare"); those entries stay where they are and are added up on reading.
function storedWins(): WinBook {
  const wins = read('wins');
  if (!wins || typeof wins !== 'object') return {};
  return Object.fromEntries(Object.entries(wins).filter(([key, count]) =>
    /^\d+(:[a-z]+)?$/.test(key) && Number.isSafeInteger(count) && count > 0));
}

export function readWins(): WinBook {
  const totals: WinBook = {};
  for (const [key, count] of Object.entries(storedWins())) {
    const seed = key.split(':')[0];
    totals[seed] = (totals[seed] ?? 0) + count;
  }
  return totals;
}

export function saveWin(seed: number): void {
  const wins = storedWins();
  wins[seed] = (wins[seed] ?? 0) + 1;
  writeLocal('wins', wins);
}

export function readBestRuns(): BestRuns {
  const raw = read('best') as Partial<BestRuns> | null;
  const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0;
  const mapNums = (obj: unknown): Record<string, number> => {
    if (!obj || typeof obj !== 'object') return {};
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(obj)) {
      if (typeof v === 'number' && Number.isSafeInteger(v) && v > 0) out[k] = v;
    }
    return out;
  };
  return {
    bestDay: num(raw?.bestDay),
    bestFireHp: num(raw?.bestFireHp),
    totalWins: num(raw?.totalWins),
    dailyBestDay: mapNums(raw?.dailyBestDay),
    mapBestDay: mapNums(raw?.mapBestDay),
  };
}

export function recordBestRun(opts: {
  day: number;
  fireHp: number;
  won: boolean;
  seed: number;
  dailyKey?: string;
}): BestRuns {
  const prev = readBestRuns();
  const next: BestRuns = {
    bestDay: Math.max(prev.bestDay, opts.day),
    bestFireHp: opts.won ? Math.max(prev.bestFireHp, opts.fireHp) : prev.bestFireHp,
    totalWins: prev.totalWins + (opts.won ? 1 : 0),
    dailyBestDay: { ...prev.dailyBestDay },
    mapBestDay: { ...prev.mapBestDay, [opts.seed]: Math.max(prev.mapBestDay[opts.seed] ?? 0, opts.day) },
  };
  if (opts.dailyKey) {
    const prevDaily = next.dailyBestDay[opts.dailyKey] ?? 0;
    if (opts.day > prevDaily) next.dailyBestDay[opts.dailyKey] = opts.day;
  }
  // Keep any fields an older version stored.
  writeLocal('best', { ...(read('best') as object | null), ...next });
  return next;
}

export function readSeenTips(): string[] {
  const seen = read('tips');
  return Array.isArray(seen) ? seen.filter((id): id is string => typeof id === 'string') : [];
}

/** Whether to share play data. null if the player has not been told about it yet. */
export function readShare(): boolean | null {
  const share = read('share');
  return typeof share === 'boolean' ? share : null;
}

/** Counts a new run and says which one it is on this device. */
export function nextRunNumber(): number {
  const before = read('runCount');
  // Players from before this was counted have at least their stored runs.
  const n = (Number.isSafeInteger(before) && (before as number) > 0 ? before as number : readRuns().length) + 1;
  writeLocal('runCount', n);
  return n;
}

export const MAX_STORED_RUNS = 20;
// Keeps this session's finished runs exportable when the browser can't save.
let unsavedRuns: RunRecord[] | null = null;

/** Oldest first. Damaged entries are dropped. */
export function readRuns(): RunRecord[] {
  if (unsavedRuns) return unsavedRuns;
  const runs = read('runs');
  return Array.isArray(runs) ? runs.flatMap((run) => readRunRecord(run) ?? []).slice(-MAX_STORED_RUNS) : [];
}

export function saveFinishedRun(record: RunRecord): boolean {
  const next = record.checkpoint;
  const runs = readRuns();
  const all = [...runs, record].slice(-MAX_STORED_RUNS);
  // When storage is full, give up the oldest runs first.
  for (let kept = all; kept.length; kept = kept.slice(1)) {
    try {
      localStorage.setItem(prefix + 'runs', JSON.stringify(kept));
      unsavedRuns = null;
      return true;
    } catch { /* try fewer */ }
  }
  unsavedRuns = all;
  return false;
}
