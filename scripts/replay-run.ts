// Prints a day-by-day log of exported runs: npm run replay -- <file.json>
import { readFileSync } from 'node:fs';
import { RULES_VERSION, isRunRecord, replayCheckpoint, type JournalEntry, type RunRecord } from '../src/game/journal';
import { getLossAdvice } from '../src/game/lossAdvice';
import { RUN_RULE_SPECS } from '../src/game/rules';
import { ENEMY_SPECS } from '../src/game/constants';
import { Sim } from '../src/game/sim';
import type { Card } from '../src/game/runTypes';

const seconds = (ms: number) => {
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`;
};
const names = (cards: (Card | null)[]) => cards.filter(Boolean).map((c) => c!.name).join(', ') || 'none';
const at = (p: { x: number; y: number }) => `(${p.x},${p.y})`;

/** Returns the log, or null if the record no longer replays to what was recorded. */
function describe(record: RunRecord): string[] | null {
  const sim = new Sim(record.seed);
  const lines: string[] = [];
  let matches = true;
  let openDay = 0;
  let extraPlays = 0;
  let before: { card: Card | null } | null = null;
  const held = () => [sim.pathCard, ...sim.handCards, sim.getRunSnapshot().pocketCard];
  const holds = (uid: string) => held().some((c) => c?.uid === uid);

  const startDay = () => {
    if (openDay === sim.day) return;
    openDay = sim.day;
    extraPlays = 0;
    lines.push('', `Day ${sim.day}  (Fire ${sim.fireHp}, ${sim.berries} berries)`);
    lines.push(`  Rule: ${sim.runRule ? RUN_RULE_SPECS[sim.runRule].name : 'not chosen yet'}`);
    lines.push(`  Hand: ${names([sim.pathCard, ...sim.handCards])}`);
  };
  const endDay = () => {
    if (extraPlays) lines.push(`  Extra plays bought: ${extraPlays}`);
    const t = record.checkpoint.times?.[openDay - 1];
    lines.push(t
      ? `  Time: ${seconds(t.plan + t.night + t.dawn)} (planning ${seconds(t.plan)}, night ${seconds(t.night)}, dawn ${seconds(t.dawn)})`
      : '  Time: not recorded');
    openDay = 0;
  };

  const observe = (entry: JournalEntry, stage: 'before' | 'after') => {
    if (stage === 'before') {
      if (entry.type !== 'dawn') startDay();
      before = { card: sim.activeCard };
      if (entry.type === 'night') lines.push(`  Unplayed: ${names([sim.pathCard, ...sim.handCards])}`);
      if (entry.type === 'dawn' && entry.endless) lines.push('', 'Continued into Endless.');
      else if (entry.type === 'dawn' && sim.draftChoices.length) {
        lines.push(`  Draft offered: ${sim.draftChoices.map((c) => c.name).join(', ')}`);
        lines.push(`  Draft picked: ${typeof entry.reward === 'number' ? sim.draftChoices[entry.reward]?.name : 'berries instead'}`);
      }
      return;
    }
    const prior = before!;
    switch (entry.type) {
      case 'rule': lines.push(`  Chose rule: ${RUN_RULE_SPECS[entry.ruleId].name}`); break;
      case 'tile':
        if (prior.card && !holds(prior.card.uid)) lines.push(`  Played ${prior.card.name} at ${at(entry.pos)}`);
        else lines.push(`  Used ${at(entry.pos)}`);
        break;
      case 'pocket': lines.push(`  Saved or swapped: ${prior.card?.name ?? 'card'}`); break;
      case 'skip': lines.push(`  Skipped blocked card: ${prior.card?.name ?? 'card'}`); break;
      case 'extra_play': extraPlays++; break;
      case 'night': {
        // Nights saved before this check existed have no numbers to compare.
        if ((entry.fireHp ?? sim.fireHp) !== sim.fireHp || (entry.berries ?? sim.berries) !== sim.berries) matches = false;
        const hits = new Map<string, number>();
        for (const b of sim.breaches) {
          const who = `${(ENEMY_SPECS as Record<string, { name: string }>)[b.kind]?.name ?? b.kind}${b.pathNumber === null ? ' by air' : ` on Path ${b.pathNumber}`}`;
          hits.set(who, (hits.get(who) ?? 0) + b.damage);
        }
        const lost = [...hits].map(([who, damage]) => `${who} −${damage}`).join(', ');
        lines.push(`  Night: Fire ${lost ? `lost health to ${lost}` : 'safe'} (${sim.fireHp} left)`);
        const advice = getLossAdvice(sim)?.suggestion;
        if (advice) lines.push(`  Advice: ${advice}`);
        // The last night of a run has no dawn screen entry.
        if (sim.phase !== 'DAWN_PHASE') endDay();
        break;
      }
      case 'dawn': if (openDay) endDay(); break;
    }
  };

  const ok = replayCheckpoint(sim, record.checkpoint, observe);
  const r = record.result;
  if (!ok || !matches || (r && (r.day !== sim.day || r.fireHp !== sim.fireHp))) return null;
  if (openDay) endDay();
  return lines;
}

const file = process.argv[2];
if (!file) {
  console.error('Usage: npm run replay -- <file.json>');
  process.exit(1);
}
let runs: unknown[];
try {
  runs = JSON.parse(readFileSync(file, 'utf8')).runs;
  if (!Array.isArray(runs)) throw new Error('no runs list');
} catch (error) {
  console.error(`Could not read ${file} as an exported run file: ${(error as Error).message}`);
  process.exit(1);
}

runs.forEach((run, i) => {
  console.log(`\n=== Run ${i + 1} of ${runs.length} ===`);
  if (!isRunRecord(run)) {
    console.log('This entry is damaged and was skipped.');
    process.exitCode = 1;
    return;
  }
  const r = run.result;
  console.log(`Seed ${run.seed} · ${r ? `${r.won ? 'Won' : 'Lost'} on Day ${r.day}, Fire ${r.fireHp}` : `In progress, Day ${run.checkpoint.day}`}${run.finishedAt ? ` · finished ${run.finishedAt}` : ''}`);
  let lines: string[] | null = null;
  try { lines = describe(run); } catch { /* reported below */ }
  if (!lines) {
    console.log(run.rules === RULES_VERSION
      ? 'This run does not replay to what was recorded, even though the rules numbers match. The game code has probably changed. No log shown.'
      : `This run was recorded under different rules (${run.rules}, now ${RULES_VERSION}) and no longer replays. No log shown.`);
    process.exitCode = 1;
    return;
  }
  if (run.rules !== RULES_VERSION) console.log(`Note: recorded under different rules (${run.rules}, now ${RULES_VERSION}). Every night's Fire and berries still match.`);
  console.log('Spots are (column,row), counted from the top left starting at 0.');
  console.log(lines.join('\n'));
});
