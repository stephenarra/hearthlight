import { integrityIssues, summarizeBalanceRuns } from './balanceComparison';
import type { parseUpgradeMatrixPlan } from './comparisonPlan';
import { runHolisticScenario, type HolisticRun } from './holisticMetrics';

type MatrixPlan = ReturnType<typeof parseUpgradeMatrixPlan>;
const FACTORS = ['split', 'heal', 'repeatable'] as const;
const SETTINGS = [false, true] as const;

function countWins(runs: HolisticRun[]) {
  return runs.filter(run => run.result.win).length;
}

export function runUpgradeMatrix(plan: MatrixPlan, onVariant?: (name: string, runs: number) => void) {
  const cases = plan.seedSets.flatMap(set => set.seeds.flatMap(seed => plan.charters.flatMap(charterId =>
    plan.seasons.flatMap(seasonTheme => plan.strategies.map(strategy => ({
      seedSet: set.name, seed, charterId, seasonTheme, strategy,
    }))),
  )));
  const failures: string[] = [];
  const variants = SETTINGS.flatMap(split => SETTINGS.flatMap(heal => SETTINGS.map(repeatable => {
    const name = `${split ? 'Armor / Attack' : 'Combined'} · ${heal ? 'Full heal' : 'Keep wounds'} · ${repeatable ? 'Repeatable' : 'Once per squad'}`;
    onVariant?.(name, cases.length);
    const rules = {
      ...plan.rules, squadUpgradeCards: split, squadUpgradeFullHeal: heal, squadUpgradeRepeatable: repeatable,
    };
    const runs = cases.map(scenario => {
      const run = runHolisticScenario({ ...scenario, berryCardRules: rules });
      failures.push(...integrityIssues(run, name));
      return run;
    });
    return {
      name, split, heal, repeatable, runs,
      summary: summarizeBalanceRuns(runs),
      squadsAtLevelFive: runs.filter(run => run.endSquadLevels.some(level => level >= 5)).length,
      peakSquadLevel: runs.reduce((peak, run) => Math.max(peak, ...run.endSquadLevels), 0),
      seedSets: Object.fromEntries(plan.seedSets.map(set => [
        set.name, countWins(runs.filter((_, i) => cases[i].seedSet === set.name)),
      ])),
    };
  })));
  const reference = variants.find(variant => !variant.split && variant.heal && variant.repeatable)!;
  for (const variant of variants) {
    variant.runs.forEach((run, i) => {
      if (run.result.mapArchetype !== reference.runs[i].result.mapArchetype) {
        failures.push(`Mismatched map · ${variant.name} · ${run.seed} · ${run.charterId} · ${run.strategy}`);
      }
    });
  }
  const effects = FACTORS.flatMap(factor => variants.filter(variant => !variant[factor]).map(before => {
    const after = variants.find(variant => variant[factor]
      && FACTORS.every(other => other === factor || variant[other] === before[other]))!;
    const winsGained = countWins(after.runs.filter((_, i) => !before.runs[i].result.win));
    const winsLost = countWins(before.runs.filter((_, i) => !after.runs[i].result.win));
    return { factor, before: before.name, after: after.name, winsGained, winsLost };
  }));
  const maps = [...new Set(reference.runs.map(run => run.result.mapArchetype))].sort();
  const personas = maps.flatMap(map => plan.strategies.map(persona => ({
    map,
    persona,
    cases: reference.runs.filter(run => run.result.mapArchetype === map && run.strategy === persona).length,
    wins: variants.map(variant => countWins(variant.runs.filter(run => run.result.mapArchetype === map && run.strategy === persona))),
  }))).filter(row => row.cases > 0);
  const gainsAgainstLive = variants.map(variant => ({
    name: variant.name,
    gains: countWins(variant.runs.filter((_, i) => !reference.runs[i].result.win)),
    losses: countWins(reference.runs.filter((_, i) => !variant.runs[i].result.win)),
  }));
  return { schemaVersion: 1, plan, cases, variants, effects, personas, gainsAgainstLive, failures };
}

export function formatUpgradeMatrix(report: ReturnType<typeof runUpgradeMatrix>): string {
  const seedSets = report.plan.seedSets.map(set => set.name);
  const output = [
    '# Full-campaign squad upgrade matrix',
    '',
    `${report.variants.length} rule combinations × ${report.cases.length} matched cases. The same seed, charter, season, and bot policy are used for every variant. Profiles use the live tower prices and an unforced opening.`,
    '',
    'Combined Training raises base HP by 22% and damage by 25%. Split cards give Armor (+40% base HP) or Attack (+50% basic damage). The bot picks Armor below 65% HP and Attack otherwise. Repeat purchases multiply the current stat. Each card costs the same, and only one purchase is allowed per day.',
    '',
    `| Rules | Wins | ${seedSets.join(' | ')} | Maps with ≥2 winning openings | Night 4–7 near defeats | Placed tiles on day 7 | Runs with a level 5+ squad | Peak level |`,
    `| --- | ---: | ${seedSets.map(() => '---:').join(' | ')} | ---: | ---: | ---: | ---: | ---: |`,
  ];
  for (const { name, summary, seedSets: wins, squadsAtLevelFive, peakSquadLevel } of report.variants) {
    const low = summary.midgameLowHearthNights;
    output.push(`| ${name} | ${summary.wins} | ${seedSets.map(set => wins[set]).join(' | ')} | ${summary.distinctWinningOpeningMaps} | ${low === null ? '—' : (100 * low).toFixed(1) + '%'} | ${summary.daySevenPlacements?.toFixed(2) ?? '—'} | ${squadsAtLevelFive} | ${peakSquadLevel} |`);
  }
  output.push('', '## Matched changes', '',
    'Each row turns one rule on and holds the other two fixed. The live rules are Combined, Full heal, and Repeatable.', '',
    '| Rule changed | Before | Wins gained | Wins lost | Net |', '| --- | --- | ---: | ---: | ---: |');
  for (const { factor, before, winsGained, winsLost } of report.effects) {
    output.push(`| ${factor} | ${before} | ${winsGained} | ${winsLost} | ${winsGained - winsLost} |`);
  }
  output.push('', '## Winners by map and bot policy', '',
    'Numbers give wins for the highest-scoring variant or tied variants in each map and policy group. The raw report includes all variants.', '',
    '| Map | Bot policy | Cases per variant | Wins | Highest-scoring rules |', '| --- | --- | ---: | ---: | --- |');
  for (const { map, persona, cases, wins } of report.personas) {
    const best = Math.max(...wins);
    output.push(`| ${map} | ${persona} | ${cases} | ${best} | ${best ? report.variants.filter((_, i) => wins[i] === best).map(variant => variant.name).join(' / ') : '—'} |`);
  }
  if (report.failures.length) output.push('', '## Integrity failures', '', ...report.failures.map(failure => `- ${failure}`));
  return output.join('\n') + '\n';
}
