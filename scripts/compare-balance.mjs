import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { createServer } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));

function git(args) {
  try {
    return execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return null;
  }
}

async function main() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      out: { type: 'string' },
      scenarios: { type: 'boolean' },
      'upgrade-matrix': { type: 'boolean' },
      'scaling-matrix': { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  if (values.help) {
    console.log('Usage: npm run balance:compare -- [plan.json] [--out directory]');
    console.log('       npm run balance:compare -- --scenarios [--out directory]');
    console.log('       npm run balance:compare -- --upgrade-matrix [plan.json] [--out directory]');
    console.log('       npm run balance:compare -- --scaling-matrix [plan.json] [--out directory]');
    console.log('Defaults to balance/compare.json. Writes a new report directory under balance-reports/.');
    return;
  }
  if (positionals.length > 1) throw new Error('Supply at most one plan file. Use --help for usage.');
  const modeCount = [values.scenarios, values['upgrade-matrix'], values['scaling-matrix']].filter(Boolean).length;
  if (modeCount > 1) throw new Error('Choose only one of --scenarios, --upgrade-matrix, or --scaling-matrix.');
  if (values.scenarios && positionals.length) throw new Error('Practice scenarios use their own fixed setups. Omit the plan file.');
  const defaultPlan = values['upgrade-matrix'] || values['scaling-matrix'] ? 'upgrade-matrix.json' : 'compare.json';
  const planPath = positionals[0] ? resolve(positionals[0]) : join(root, 'balance', defaultPlan);
  const input = values.scenarios ? null : JSON.parse(await readFile(planPath, 'utf8'));
  const revision = git(['rev-parse', '--verify', 'HEAD']);
  const worktree = git(['status', '--porcelain']);
  const source = { revision, dirty: worktree === null ? null : worktree.length > 0, node: process.version };
  // Use the project's installed TS transformer without opening a listening server.
  const vite = await createServer({
    root,
    configFile: false,
    cacheDir: 'node_modules/.vite-balance',
    logLevel: 'error',
    server: { middlewareMode: true, watch: null, ws: false },
  });
  try {
    const parent = values.out ? resolve(values.out) : join(root, 'balance-reports');
    if (values['scaling-matrix']) {
      const { parseUpgradeMatrixPlan } = await vite.ssrLoadModule('/src/game/comparisonPlan.ts');
      const { runScalingMatrix, formatScalingMatrix } = await vite.ssrLoadModule('/src/game/scalingMatrix.ts');
      const plan = parseUpgradeMatrixPlan(input);
      const report = runScalingMatrix(plan, (name, runs) => console.log(`Running ${name}: ${runs} cases`));
      await mkdir(parent, { recursive: true });
      const folder = await mkdtemp(join(parent, 'scaling-matrix-'));
      await writeFile(join(folder, 'report.json'), JSON.stringify({ source, ...report }) + '\n');
      await writeFile(join(folder, 'report.md'), formatScalingMatrix(report));
      await writeFile(join(folder, 'plan.json'), JSON.stringify(plan, null, 2) + '\n');
      console.log(`Readable report: ${join(folder, 'report.md')}`);
      console.log(`Matched run data: ${join(folder, 'report.json')}`);
      console.log(`Repeatable plan: ${join(folder, 'plan.json')}`);
      if (report.failures.length) {
        console.error(`${report.failures.length} integrity failure(s). See the report for the affected scenarios.`);
        process.exitCode = 1;
      }
      return;
    }
    if (values['upgrade-matrix']) {
      const { parseUpgradeMatrixPlan } = await vite.ssrLoadModule('/src/game/comparisonPlan.ts');
      const { runUpgradeMatrix, formatUpgradeMatrix } = await vite.ssrLoadModule('/src/game/upgradeMatrix.ts');
      const plan = parseUpgradeMatrixPlan(input);
      const report = runUpgradeMatrix(plan, (name, runs) => console.log(`Running ${name}: ${runs} cases`));
      await mkdir(parent, { recursive: true });
      const folder = await mkdtemp(join(parent, 'upgrade-matrix-'));
      await writeFile(join(folder, 'report.json'), JSON.stringify({ source, ...report }) + '\n');
      await writeFile(join(folder, 'report.md'), formatUpgradeMatrix(report));
      await writeFile(join(folder, 'plan.json'), JSON.stringify(plan, null, 2) + '\n');
      console.log(`Readable report: ${join(folder, 'report.md')}`);
      console.log(`Matched run data: ${join(folder, 'report.json')}`);
      console.log(`Repeatable plan: ${join(folder, 'plan.json')}`);
      if (report.failures.length) {
        console.error(`${report.failures.length} integrity failure(s). See the report for the affected scenarios.`);
        process.exitCode = 1;
      }
      return;
    }
    if (values.scenarios) {
      const { runDecisionScenarioComparisons, formatDecisionScenarioComparisons } = await vite.ssrLoadModule('/src/game/decisionScenarioMetrics.ts');
      const report = runDecisionScenarioComparisons();
      await mkdir(parent, { recursive: true });
      const folder = await mkdtemp(join(parent, 'scenarios-'));
      await writeFile(join(folder, 'report.json'), JSON.stringify({ source, ...report }, null, 2) + '\n');
      await writeFile(join(folder, 'report.md'), formatDecisionScenarioComparisons(report));
      console.log(`Ran ${report.scenarios.reduce((total, trial) => total + trial.branches.length, 0)} branches across ${report.scenarios.length} practice scenarios.`);
      console.log(`Readable report: ${join(folder, 'report.md')}`);
      console.log(`Scenario run data: ${join(folder, 'report.json')}`);
      return;
    }
    const { parseComparisonPlan } = await vite.ssrLoadModule('/src/game/comparisonPlan.ts');
    const { runBalanceComparison, formatBalanceComparison } = await vite.ssrLoadModule('/src/game/balanceComparison.ts');
    const plan = parseComparisonPlan(input);
    const report = runBalanceComparison(plan, (name, pairs) => console.log(`Running ${name}: ${pairs} pairs`));
    const markdown = formatBalanceComparison(report);
    await mkdir(parent, { recursive: true });
    const folder = await mkdtemp(join(parent, 'comparison-'));
    await writeFile(join(folder, 'report.json'), JSON.stringify({ source, ...report }) + '\n');
    await writeFile(join(folder, 'report.md'), markdown);
    await writeFile(join(folder, 'plan.json'), JSON.stringify(plan, null, 2) + '\n');
    console.log(`\n${report.pairs.length} pairs. Candidate wins ${report.overall.candidate.wins} vs. ${report.overall.baseline.wins} baseline (+${report.overall.winsGained} / −${report.overall.winsLost} paired).\n`);
    console.log(`Readable report: ${join(folder, 'report.md')}`);
    console.log(`Matched run data: ${join(folder, 'report.json')}`);
    console.log(`Repeatable plan: ${join(folder, 'plan.json')}`);
    if (report.failures.length) {
      console.error(`${report.failures.length} integrity failure(s). See the report for the affected scenarios.`);
      process.exitCode = 1;
    }
  } finally {
    await vite.close();
  }
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
