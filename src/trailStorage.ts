import { isCheckpoint, type Checkpoint } from './game/trailJournal';

const prefix = 'hearthlight.trailcraft.';
export type SoundSettings = { muted: boolean; effects: number; ambience: number };
export type WinBook = Record<string, number>;

function read(key: string): unknown {
  try { return JSON.parse(localStorage.getItem(prefix + key) ?? 'null'); }
  catch { return null; }
}

export function writeLocal(key: 'run' | 'sound' | 'wins', value: Checkpoint | SoundSettings | WinBook | null): boolean {
  try {
    if (value === null) localStorage.removeItem(prefix + key);
    else localStorage.setItem(prefix + key, JSON.stringify(value));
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
