import { describe, expect, it } from 'vitest';
import { formatDesignMetricsReport, runDesignMetricsSuite } from './designMetrics';

const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env;
const runMetrics = env?.METRICS === '1';
const strict = env?.METRICS_STRICT === '1';

describe('design metrics & regression gates', () => {
  it.skipIf(!runMetrics)(
    'runs paired-seed ablation suite and evaluates targets',
    () => {
      const seedsPerCell = Number(env?.METRICS_SEEDS ?? '12');
      const report = runDesignMetricsSuite({ seedsPerCell });
      console.log('\n' + formatDesignMetricsReport(report) + '\n');
      expect(report.gates.length).toBeGreaterThan(0);

      if (strict) {
        const failed = report.gates.filter((g) => !g.passed);
        expect(
          failed.map((g) => `${g.label}: actual=${g.actual}, target=${g.target}`),
        ).toEqual([]);
      }
    },
    300_000,
  );
});
