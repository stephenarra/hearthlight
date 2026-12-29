import { readPlan, type PlanningSave } from './game/planning';
import type { HudSnapshot } from './game/types';

const campaign = 'hearthlight_campaign_v1';
const short = 'hearthlight_short_campaign_v1';
const daily = 'hearthlight_daily_v1';
const best = 'hearthlight_daily_best_v1';
const mix = 'hearthlight_mix_v1';

function read(key: string) {
  try { return localStorage.getItem(key); } catch { return null; }
}

function write(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
    return true;
  } catch { return false; }
}

export function todayUTC() { return new Date().toISOString().slice(0, 10); }

export function readRun(date?: string, shortCampaign = false): PlanningSave | null {
  if (shortCampaign) return readPlan(read(short));
  if (!date) return readPlan(read(campaign));
  const stored = read(daily);
  return stored?.startsWith(date + '/') ? readPlan(stored.slice(date.length + 1)) : null;
}

export function writeRun(plan: PlanningSave | null, date?: string, shortCampaign = false) {
  if (shortCampaign) return write(short, plan ? JSON.stringify(plan) : null);
  return write(date ? daily : campaign, plan ? (date ? date + '/' : '') + JSON.stringify(plan) : null);
}

export function readMix(): [number, number] {
  try {
    const values = JSON.parse(read(mix) ?? 'null');
    if (Array.isArray(values) && values.length === 2 &&
        values.every(n => Number.isFinite(n) && n >= 0 && n <= 1)) return [values[0], values[1]];
  } catch { /* fall back to the original mix */ }
  return [1, 1];
}

export function writeMix(levels: [number, number]) {
  write(mix, JSON.stringify(levels));
}

export function dailyRecord(date: string, result?: HudSnapshot): string | undefined {
  let previous;
  try { previous = JSON.parse(read(best) ?? 'null'); } catch { /* no valid record */ }
  if (previous?.date !== date || typeof previous.text !== 'string' || !Number.isFinite(previous.score)) previous = undefined;
  if (!result || result.endlessMode) return previous?.text;
  // Prefer a win, then an earlier finish and a healthier Hearth. For losses prefer survival.
  const win = result.phase === 'VICTORY';
  const score = win ? (result.maxDays * 2 - result.day + 1) * (result.hearthMaxHp + 1) + result.hearthHp : result.day;
  if (previous && previous.score >= score) return previous.text;
  const text = win ? `Won on day ${result.day} · ${result.hearthHp} Hearth HP` : `Reached day ${result.day}`;
  write(best, JSON.stringify({ date, score, text }));
  return text;
}
