import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
// @ts-expect-error plain JavaScript
import { commitOnMain, findCopy } from './rules-copy.mjs';

it('only trusts commits on main, never a fetched pull request', () => {
  const dir = mkdtempSync(join(tmpdir(), 'trust-'));
  try {
    const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', ...args], { cwd: dir, encoding: 'utf8' }).trim();
    const commit = (text: string) => { git('commit', '-q', '--allow-empty', '-m', text); return git('rev-parse', 'HEAD'); };
    git('init', '-q', '-b', 'main');
    const old = commit('old'), latest = commit('latest');
    git('checkout', '-q', '-b', 'pull-request');
    const stranger = commit('stranger');
    expect(commitOnMain(old.slice(0, 7), dir)).toBe(old);
    expect(commitOnMain(latest, dir)).toBe(latest);
    for (const bad of [stranger, stranger.slice(0, 7), '0'.repeat(40), 'main', '--help', `${old.slice(0, 7)}+`]) expect(commitOnMain(bad, dir), bad).toBeNull();
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

it('finds no copy for a made-up build name', () => {
  for (const bad of ['', '../../evil-abc', '0000000000-../../x', '0000000000-nogit', `0000000000-${'0'.repeat(40)}`]) expect(findCopy(bad), bad).toBeNull();
});
