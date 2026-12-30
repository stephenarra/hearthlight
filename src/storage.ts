import { isCheckpoint, type Checkpoint } from './game/journal';

const prefix = 'game.';
const legacyPrefix = 'hearthlight.trailcraft.';
export type SoundSettings = { muted: boolean; effects: number; ambience: number };
export type WinBook = Record<string, number>;
export type BestRuns = {
  bestDay: number;
  bestFireHp: number;
  totalWins: number;
  dailyBestDay: Record<string, number>;
  bestByKeeper: Partial<Record<string, number>>;
};

function readRaw(key: string): string | null {
  return localStorage.getItem(prefix + key) ?? localStorage.getItem(legacyPrefix + key);
}

function read(key: string): unknown {
  try { return JSON.parse(readRaw(key) ?? 'null'); }
  catch { return null; }
}

export function writeLocal(
  key: 'run' | 'sound' | 'wins' | 'best',
  value: Checkpoint | SoundSettings | WinBook | BestRuns | null,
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

export function readSound(): SoundSettings {
  const values = read('sound') as Partial<SoundSettings> | null;
  const level = (v?: number) => typeof v === 'number' && v >= 0 && v <= 1 ? v : 1;
  return { muted: values?.muted === true, effects: level(values?.effects), ambience: level(values?.ambience) };
}

export function readWins(): WinBook {
  const wins = read('wins');
  if (!wins || typeof wins !== 'object') return {};
  return Object.fromEntries(Object.entries(wins).filter(([key, count]) =>
    /^\d+:[a-z]+$/.test(key) && Number.isSafeInteger(count) && count > 0));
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
    bestByKeeper: mapNums(raw?.bestByKeeper),
  };
}

export function recordBestRun(opts: {
  day: number;
  fireHp: number;
  won: boolean;
  keeperId: string;
  dailyKey?: string;
}): BestRuns {
  const prev = readBestRuns();
  const next: BestRuns = {
    bestDay: Math.max(prev.bestDay, opts.day),
    bestFireHp: opts.won ? Math.max(prev.bestFireHp, opts.fireHp) : prev.bestFireHp,
    totalWins: prev.totalWins + (opts.won ? 1 : 0),
    dailyBestDay: { ...prev.dailyBestDay },
    bestByKeeper: { ...prev.bestByKeeper },
  };
  const keeperBest = next.bestByKeeper[opts.keeperId] ?? 0;
  if (opts.day > keeperBest) next.bestByKeeper[opts.keeperId] = opts.day;
  if (opts.dailyKey) {
    const prevDaily = next.dailyBestDay[opts.dailyKey] ?? 0;
    if (opts.day > prevDaily) next.dailyBestDay[opts.dailyKey] = opts.day;
  }
  writeLocal('best', next);
  return next;
}
