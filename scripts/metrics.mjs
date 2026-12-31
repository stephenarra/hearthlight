import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const tempDir = mkdtempSync(join(tmpdir(), 'metrics-'));
const outfile = join(tempDir, 'metrics.mjs');

// Fingerprint of the game code, so numbers can be tied to the version that produced them.
function gameHash() {
  const hash = createHash('sha256');
  for (const name of readdirSync('src/game').sort()) {
    if (name.endsWith('.ts') && !name.endsWith('.test.ts')) hash.update(name).update(readFileSync(join('src/game', name)));
  }
  return hash.digest('hex').slice(0, 10);
}

try {
  const before = gameHash();
  const { rolldown } = await import(pathToFileURL(resolve('node_modules/rolldown/dist/index.mjs')).href);
  const bundle = await rolldown({
    input: resolve('scripts/metrics.ts'),
    platform: 'node',
  });
  await bundle.write({
    file: outfile,
    format: 'esm',
  });
  await bundle.close();
  const res = spawnSync(process.execPath, [outfile, ...process.argv.slice(2)], {
    stdio: 'inherit',
    env: { ...process.env, METRICS_GAME_HASH: before },
  });
  process.exitCode = res.status ?? 1;
  if (gameHash() !== before) {
    console.error('\nWARNING: src/game changed while this ran. Run it again before trusting these numbers.');
    process.exitCode = 1;
  }
} finally {
  rmSync(tempDir, { recursive: true, force: true });
}
