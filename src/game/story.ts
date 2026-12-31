import type { BossEnemyKind } from './types';

// The four neighbors take turns, so every line has to read fine for any of them.
const SPEAKERS = ['Badger', 'Hare', 'Otter', 'Squirrel'] as const;

const BOSS_NIGHT_LINES: Record<BossEnemyKind, string> = {
  stoat_boss: 'Big raccoons are after the lanterns tonight. Brace the lights.',
  briarback_boss: 'The Pale Stag is on the road. Hold the Fire, morning’s close.',
  crow_boss: 'That flock’s got a leader. Guard the berries and hives.',
  gale_boss: 'Gale Warden wants to blow us dark. Link everything tight.',
  brute_boss: 'Rootbound Brute’s slow, but hard to stop. Stretch the path.',
};

export function getDawnStoryLine(
  day: number,
  opts: { fireDamage: number; nextBossKind?: BossEnemyKind | null; lanternsPutOut: number },
): { speaker: string; line: string } {
  const line = opts.nextBossKind ? BOSS_NIGHT_LINES[opts.nextBossKind]
    : opts.fireDamage > 0 ? 'Too close last night. Let’s push the color back out.'
    : opts.lanternsPutOut > 0 ? 'Lost a lantern, but the line held. Let’s raise another before dusk.'
    : 'A quiet morning. Not a single spark lost.';
  return { speaker: SPEAKERS[day % SPEAKERS.length], line };
}
