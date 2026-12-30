import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const tempDir = mkdtempSync(join(tmpdir(), 'llm-playtest-'));
const outfile = join(tempDir, 'llm-playtest.mjs');

try {
  const { rolldown } = await import(pathToFileURL(resolve('node_modules/rolldown/dist/index.mjs')).href);
  const bundle = await rolldown({
    input: resolve('scripts/llm-playtest.ts'),
    platform: 'node',
  });
  await bundle.write({
    file: outfile,
    format: 'esm',
  });
  await bundle.close();
  const res = spawnSync(process.execPath, [outfile, ...process.argv.slice(2)], {
    stdio: 'inherit',
  });
  process.exitCode = res.status ?? 1;
} finally {
  rmSync(tempDir, { recursive: true, force: true });
}
