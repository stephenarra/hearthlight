// Keeps a runnable copy of the rules for each build, so an exported run still replays after the
// rules change. Used by vite.config.ts and `npm run replay`.
import { createHash } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { rolldown } from 'rolldown';

const root = resolve(import.meta.dirname, '..');
// Not in git. A build from a clean commit can be made again from that commit.
const folder = join(root, 'balance-reports/rules-copies');

/**
 * The full name of a commit, if it is part of main. Anyone can send a run that names any commit, and
 * git may hold a stranger's, such as a fetched pull request. Never run code from one of those.
 */
export function commitOnMain(name, cwd = root) {
  if (!/^[0-9a-f]{7,40}$/.test(name)) return null;
  const git = (...args) => spawnSync('git', args, { cwd, encoding: 'utf8' });
  const commit = git('rev-parse', '--verify', '--quiet', `${name}^{commit}`).stdout?.trim();
  if (!commit?.startsWith(name)) return null;
  return ['refs/heads/main', 'refs/remotes/origin/main'].some((main) => git('merge-base', '--is-ancestor', commit, main).status === 0) ? commit : null;
}

/**
 * The rules a build was played on, or null. A build is named "<rules hash>-<commit>", with "+" after
 * the commit if files had changed since. Builds made elsewhere, such as the live game, are made again
 * from their commit.
 */
export function findCopy(build) {
  const [, hash, name] = /^([0-9a-f]{10})-(\w+\+?)$/.exec(build) ?? [];
  if (!hash) return null;
  const saved = join(folder, `${hash}.mjs`);
  if (existsSync(saved)) return saved;
  const commit = commitOnMain(name);
  if (!commit) return null;
  // Kept under the commit it really came from, so a made-up hash can't pass it off as another build.
  const file = join(folder, `commit-${commit}.mjs`);
  if (!existsSync(file) && !rebuild(commit, file)) return null;
  if (hashOf(readFileSync(file)) !== hash) console.log(`The rules from commit ${name} don't match build ${build} exactly. Either the build tools changed since, or the run is made up.`);
  return file;
}

const hashOf = (code) => createHash('sha256').update(code).digest('hex').slice(0, 10);

function rebuild(commit, file) {
  const dir = mkdtempSync(join(tmpdir(), 'rules-'));
  try {
    const tar = execFileSync('git', ['archive', commit, 'src', 'scripts'], { cwd: root, maxBuffer: 1e9, stdio: ['ignore', 'pipe', 'ignore'] });
    execFileSync('tar', ['-x', '-C', dir], { input: tar });
    symlinkSync(join(root, 'node_modules'), join(dir, 'node_modules'));
    const script = "import('./scripts/rules-copy.mjs').then(m => m.bundleRules()).then(code => process.stdout.write(code))";
    const code = execFileSync(process.execPath, ['-e', script], { cwd: dir, maxBuffer: 1e9, stdio: ['ignore', 'pipe', 'ignore'] });
    mkdirSync(folder, { recursive: true });
    writeFileSync(file, code);
    return true;
  } catch { return false; } finally { rmSync(dir, { recursive: true, force: true }); }
}

/** The replay script and the rules as they are now, in one file. */
export async function bundleRules() {
  const bundle = await rolldown({ cwd: root, input: join(root, 'scripts/replay-weave.ts'), platform: 'node' });
  const { output } = await bundle.generate({ format: 'esm', minify: true });
  await bundle.close();
  return output[0].code;
}

/** Bundles the replay script with the rules as they are now, keeps the copy, and names it. */
export async function saveRulesCopy() {
  const code = await bundleRules();
  const hash = hashOf(code);
  let commit = 'nogit';
  try {
    const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    commit = git('rev-parse', '--short', 'HEAD') + (git('status', '--porcelain', '--', 'src', 'scripts') ? '+' : '');
  } catch { /* not a git checkout */ }
  const build = `${hash}-${commit}`;
  const file = join(folder, `${hash}.mjs`);
  if (!existsSync(file)) {
    mkdirSync(folder, { recursive: true });
    writeFileSync(file, code);
  }
  return { build, file };
}
