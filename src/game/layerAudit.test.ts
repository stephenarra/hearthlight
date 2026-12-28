import { describe, expect, it } from 'vitest';
import { runSystemLayerAudit } from './layerAudit';

const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env;
const runAudit = env?.AUDIT === '1';

describe.skipIf(!runAudit)('system-wide layer ablation audit', () => {
  it('audits charters, cards, rules, maps, landmarks, seasons, and pacts', () => {
    const seedsPerCell = Number(env?.AUDIT_SEEDS ?? '12');
    const report = runSystemLayerAudit({ seedsPerCell });
    console.log(`\n${report}\n`);
    expect(report.length).toBeGreaterThan(0);
  }, 300_000);
});
