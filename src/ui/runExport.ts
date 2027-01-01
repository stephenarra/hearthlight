import type { Hindsight } from '../game/hindsight';
import { createContext } from 'react';
import { RULES_VERSION, type RunRecord } from '../game/journal';
import { RUN_MAX_DAYS } from '../game/rules';
import { visit } from '../visit';

/** Extra run details for the sheets, without widening the HUD's props. */
export const RunReportContext = createContext<{
  /** Menu: the run in progress and stored runs. End of run: the run just finished. */
  exportRun: ((scope: 'finished' | 'all') => void) | null;
  /** How a lost run compares with earlier tries on the same map. */
  mapBest: string | null;
  /** After a loss: the night worth playing again, once it has been worked out. */
  hindsight: Hindsight | null;
  retryDay: ((day: number) => void) | null;
}>({ exportRun: null, mapBest: null, hindsight: null, retryDay: null });

/** `before` is the furthest night reached on this map in earlier runs, 0 if none. */
export function describeMapBest(day: number, before: number, wonBefore: boolean): string | null {
  if (day > RUN_MAX_DAYS) return null;
  if (wonBefore) return `You have won on this map before.`;
  if (!before) return null;
  if (day > before) return `Your furthest on this map. Before this: Night ${before}.`;
  return day === before ? 'As far as your best on this map.' : `Your best on this map: Night ${before}.`;
}

export function runExportFile(runs: RunRecord[]) {
  return { game: 'unfaded-wood', format: 1, rules: RULES_VERSION, visit, runs };
}

/** Saves a file on the player's device. */
export function downloadRuns(runs: RunRecord[]): void {
  const url = URL.createObjectURL(new Blob([JSON.stringify(runExportFile(runs))], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `unfaded-wood-runs-${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
