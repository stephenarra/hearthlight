import { describe, expect, it } from 'vitest';
import { formatBalanceReport, runBalanceSuite } from './balance';

const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env;
const runBalance = env?.BALANCE === '1';

describe('headless balance suite', () => {
  it.skipIf(!runBalance)('runs Monte Carlo simulation and prints report', () => {
    const runsPerCombo = Number(env?.BALANCE_RUNS ?? '3');
    const report = runBalanceSuite({ runsPerCombo });
    console.log('\n' + formatBalanceReport(report) + '\n');
    expect(report.totalRuns).toBeGreaterThan(0);
  }, 120_000);
});
