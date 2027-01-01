// Replays an exported run file night by night: npm run replay -- <file.json>
// Each run uses the saved copy of the rules it was played on, if this computer has one.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { findCopy, saveRulesCopy } from './rules-copy.mjs';

if (!process.argv[2]) {
  console.error('Usage: npm run replay -- <file.json>');
  process.exit(1);
}

const now = await saveRulesCopy();
const tempDir = mkdtempSync(join(tmpdir(), 'replay-'));
try {
  for (const run of JSON.parse(readFileSync(process.argv[2], 'utf8')).runs) {
    const build = run.checkpoint.info?.builds.at(-1);
    const copy = build ? findCopy(build) : null;
    if (!copy) console.log(build ? `No copy of build ${build} here, and main can't make one, so this uses today's rules.` : "This run doesn't say which build it was played on, so this uses today's rules.");
    const input = join(tempDir, 'run.json');
    writeFileSync(input, JSON.stringify({ runs: [run] }));
    const res = spawnSync(process.execPath, [copy ?? now.file, input], { stdio: 'inherit' });
    if (res.status !== 0) process.exitCode = res.status ?? 1;
  }
} finally {
  rmSync(tempDir, { recursive: true, force: true });
}
