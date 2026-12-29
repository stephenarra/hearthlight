import { integrityIssues, summarizeBalanceRuns } from './balanceComparison';
import type { parseUpgradeMatrixPlan } from './comparisonPlan';
import { runHolisticScenario, type BotUpgradePolicy, type HolisticRun } from './holisticMetrics';
import type { SquadUpgradeScaling } from './berryCardRules';

type MatrixPlan = ReturnType<typeof parseUpgradeMatrixPlan>;

interface ScalingProfile {
  name: string;
  split: boolean;
  scaling: SquadUpgradeScaling;
  costStep: number;
}

const PROFILES: ScalingProfile[] = [
  { name: 'Combined · Mult · Flat 4', split: false, scaling: 'multiplicative', costStep: 0 },
  { name: 'Split · Mult · Flat 4', split: true, scaling: 'multiplicative', costStep: 0 },
  { name: 'Split · Add · Flat 4', split: true, scaling: 'additive', costStep: 0 },
  { name: 'Split · Mult · +1/lvl', split: true, scaling: 'multiplicative', costStep: 1 },
  { name: 'Split · Add · +1/lvl', split: true, scaling: 'additive', costStep: 1 },
];

const POLICIES: BotUpgradePolicy[] = ['health_threshold', 'wave_aware'];

function countWins(runs: HolisticRun[]) {
  return runs.filter(run => run.result.win).length;
}

export function runScalingMatrix(plan: MatrixPlan, onVariant?: (name: string, runs: number) => void) {
  const cases = plan.seedSets.flatMap(set => set.seeds.flatMap(seed => plan.charters.flatMap(charterId =>
    plan.seasons.flatMap(seasonTheme => plan.strategies.map(strategy => ({
      seedSet: set.name, seed, charterId, seasonTheme, strategy,
    }))),
  )));
  const failures: string[] = [];
  const variants = POLICIES.flatMap(policy => PROFILES.map(profile => {
    const name = `${profile.name} (${policy === 'wave_aware' ? 'wave-aware' : 'HP-threshold'})`;
    onVariant?.(name, cases.length);
    const rules = {
      ...plan.rules,
      squadUpgradeCards: profile.split,
      squadUpgradeFullHeal: true,
      squadUpgradeRepeatable: true,
      squadUpgradeScaling: profile.scaling,
      squadUpgradeCostStep: profile.costStep,
    };
    const runs = cases.map(scenario => {
      const run = runHolisticScenario({ ...scenario, berryCardRules: rules, upgradePolicy: policy });
      failures.push(...integrityIssues(run, name));
      return run;
    });
    const days = runs.flatMap(run => run.days);
    const totalTrainings = days.reduce((sum, day) => sum + day.trainings, 0);
    const totalTrainSpend = days.reduce((sum, day) => sum + day.spendTrain, 0);
    return {
      name,
      profile: profile.name,
      policy,
      split: profile.split,
      scaling: profile.scaling,
      costStep: profile.costStep,
      runs,
      summary: summarizeBalanceRuns(runs),
      avgTrainCost: totalTrainings ? totalTrainSpend / totalTrainings : null,
      totalTrainings,
      squadsAtLevelFive: runs.filter(run => run.endSquadLevels.some(level => level >= 5)).length,
      peakSquadLevel: runs.reduce((peak, run) => Math.max(peak, ...run.endSquadLevels), 0),
      avgPeakLevel: runs.reduce((sum, run) => sum + Math.max(...run.endSquadLevels), 0) / runs.length,
      seedSets: Object.fromEntries(plan.seedSets.map(set => [
        set.name, countWins(runs.filter((_, i) => cases[i].seedSet === set.name)),
      ])),
    };
  }));

  const reference = variants[0];
  for (const variant of variants) {
    variant.runs.forEach((run, i) => {
      if (run.result.mapArchetype !== reference.runs[i].result.mapArchetype) {
        failures.push(`Mismatched map · ${variant.name} · ${run.seed} · ${run.charterId} · ${run.strategy}`);
      }
    });
  }

  const comparisons = POLICIES.flatMap(policy => {
    const group = variants.filter(variant => variant.policy === policy);
    const baseline = group.find(variant => !variant.split)!;
    const multFlat = group.find(variant => variant.split && variant.scaling === 'multiplicative' && variant.costStep === 0)!;
    const addFlat = group.find(variant => variant.split && variant.scaling === 'additive' && variant.costStep === 0)!;
    const multStep = group.find(variant => variant.split && variant.scaling === 'multiplicative' && variant.costStep === 1)!;
    const addStep = group.find(variant => variant.split && variant.scaling === 'additive' && variant.costStep === 1)!;
    const pair = (label: string, before: typeof baseline, after: typeof baseline) => ({
      policy,
      label,
      before: before.profile,
      after: after.profile,
      gains: countWins(after.runs.filter((_, i) => !before.runs[i].result.win)),
      losses: countWins(before.runs.filter((_, i) => !after.runs[i].result.win)),
    });
    return [
      pair('Split vs Combined (mult flat)', baseline, multFlat),
      pair('Add vs Mult (flat 4)', multFlat, addFlat),
      pair('+1/lvl vs Flat 4 (mult)', multFlat, multStep),
      pair('+1/lvl vs Flat 4 (add)', addFlat, addStep),
      pair('Add +1/lvl vs Mult flat', multFlat, addStep),
      pair('Add +1/lvl vs Combined mult flat', baseline, addStep),
      pair('Mult +1/lvl vs Combined mult flat', baseline, multStep),
      pair('Add flat vs Combined mult flat', baseline, addFlat),
    ];
  });

  const policyShifts = PROFILES.map(profile => {
    const before = variants.find(variant => variant.profile === profile.name && variant.policy === 'health_threshold')!;
    const after = variants.find(variant => variant.profile === profile.name && variant.policy === 'wave_aware')!;
    return {
      profile: profile.name,
      gains: countWins(after.runs.filter((_, i) => !before.runs[i].result.win)),
      losses: countWins(before.runs.filter((_, i) => !after.runs[i].result.win)),
      beforeArmor: before.summary.armorPlays,
      beforeAttack: before.summary.attackPlays,
      afterArmor: after.summary.armorPlays,
      afterAttack: after.summary.attackPlays,
    };
  });

  return { schemaVersion: 1, plan, cases, variants, comparisons, policyShifts, failures };
}

export function formatScalingMatrix(report: ReturnType<typeof runScalingMatrix>): string {
  const seedSets = report.plan.seedSets.map(set => set.name);
  const output = [
    '# Repeatable squad upgrade scaling & bot-policy comparison',
    '',
    `${report.variants.length} profile×policy variants × ${report.cases.length} matched cases. Every variant uses full heal and repeatable upgrades on the same seeds, charters, seasons, and strategies.`,
    '',
    '- **Mult**: compounds current stat (`×1.4` Armor, `×1.5` Attack, or `×1.22` HP / `×1.25` damage for Combined).',
    '- **Add**: adds fixed % of species base spec (`+40%` base HP, `+50%` base damage, or `+22%` / `+25%` Combined).',
    '- **Flat 4**: constant 4 berries per upgrade. **+1/lvl**: `4 + (level - 1)` per squad (so upgrading a low-level squad stays cheaper).',
    '- **wave-aware**: boosts Beehive vs. harvest waves and prefers Squirrel + Attack; boosts Acorn Tower vs. lantern/hearth waves and gives Badger/Otter Armor against hearth assaults.',
    '',
    `| Rules | Bot policy | Wins | ${seedSets.join(' | ')} | ≥2-opening maps | Day-7 tiles | Armor / Attack | Avg cost | Lv5+ runs | Peak lvl |`,
    `| --- | --- | ---: | ${seedSets.map(() => '---:').join(' | ')} | ---: | ---: | --- | ---: | ---: | ---: |`,
  ];
  for (const variant of report.variants) {
    const { summary, seedSets: wins } = variant;
    const splitMix = variant.split
      ? `${summary.armorPlays} / ${summary.attackPlays} (${Math.round((100 * summary.armorPlays) / Math.max(1, summary.armorPlays + summary.attackPlays))}% A)`
      : '—';
    output.push(`| ${variant.profile} | ${variant.policy} | ${summary.wins} | ${seedSets.map(set => wins[set]).join(' | ')} | ${summary.distinctWinningOpeningMaps} | ${summary.daySevenPlacements?.toFixed(2) ?? '—'} | ${splitMix} | ${variant.avgTrainCost?.toFixed(2) ?? '—'} | ${variant.squadsAtLevelFive} | ${variant.peakSquadLevel} |`);
  }
  output.push('', '## Win paths', '',
    '| Rules | Bot policy | Illumination | Harvest | Hearthkeeper |', '| --- | --- | ---: | ---: | ---: |');
  for (const variant of report.variants) {
    const { illumination, harvest, hearthkeeper } = variant.summary.winsByPath;
    output.push(`| ${variant.profile} | ${variant.policy} | ${illumination} | ${harvest} | ${hearthkeeper} |`);
  }
  output.push('', '## Matched comparisons', '',
    '| Bot policy | Comparison | Gains | Losses | Net |', '| --- | --- | ---: | ---: | ---: |');
  for (const row of report.comparisons) {
    output.push(`| ${row.policy} | ${row.label} | ${row.gains} | ${row.losses} | ${row.gains - row.losses} |`);
  }
  output.push('', '## Effect of wave-aware bot policy', '',
    '| Rules | Gains | Losses | Net | Armor/Attack (HP-threshold → wave-aware) |', '| --- | ---: | ---: | ---: | --- |');
  for (const row of report.policyShifts) {
    const mix = row.afterArmor + row.afterAttack > 0
      ? `${row.beforeArmor}/${row.beforeAttack} → ${row.afterArmor}/${row.afterAttack}`
      : '—';
    output.push(`| ${row.profile} | ${row.gains} | ${row.losses} | ${row.gains - row.losses} | ${mix} |`);
  }
  if (report.failures.length) output.push('', '## Integrity failures', '', ...report.failures.map(failure => `- ${failure}`));
  return output.join('\n') + '\n';
}
