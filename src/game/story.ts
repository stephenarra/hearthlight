import type { KeeperId } from './runTypes';
import type { BossEnemyKind } from './types';

const DAY_ONE_LINES: Record<KeeperId, string> = {
  badger: 'Keep the Fire tight and the lanterns stout. Nine nights till morning holds.',
  hare: 'I’ll keep the wicks moving. Let’s stretch the light before dark.',
  otter: 'Creek’s still cold and grey. Bridge it right and we’ll hold the crossing.',
  squirrel: 'I can see past the grey from up high. Give me a good perch.',
};

const BOSS_NIGHT_LINES: Record<KeeperId, Record<BossEnemyKind, string>> = {
  badger: {
    stoat_boss: 'Big raccoon’s hunting lanterns tonight. Brace the lights.',
    briarback_boss: 'The Pale Stag is on the road. Hold the Fire—morning’s close.',
    crow_boss: 'That flock’s got a leader. Guard the berries and hives.',
    gale_boss: 'Cold wind’s coming over the trees. Don’t let the Fire blink.',
    brute_boss: 'Something old and bark-bound is marching in. Slow it down.',
  },
  hare: {
    stoat_boss: 'The Lantern Thief’s quick. I’ll relight what I can.',
    briarback_boss: 'The Pale Stag brings the grey with it. Keep the light loops bright.',
    crow_boss: 'Crow Matriarch’s circling high. Watch the patches tonight.',
    gale_boss: 'Gale Warden wants to blow us dark. Link everything tight.',
    brute_boss: 'Rootbound Brute’s slow, but nothing stops it easy. Stretch the path.',
  },
  otter: {
    stoat_boss: 'Lantern Thief’s hugging the shortest line. Make it pay at the creek.',
    briarback_boss: 'The river went quiet. The Pale Stag’s coming tonight.',
    crow_boss: 'Crow Matriarch flies right past the bridges. Keep the hives lit.',
    gale_boss: 'Gale Warden’s bringing rough weather. Mind the crossings.',
    brute_boss: 'Rootbound Brute’s heavy enough to shake the banks. Give it a long walk.',
  },
  squirrel: {
    stoat_boss: 'Spotted the Lantern Thief at the edge. Watch your outer wicks.',
    briarback_boss: 'Antlers above the grey—The Pale Stag is almost here.',
    crow_boss: 'Crow Matriarch’s gathering the whole canopy. Light the hives.',
    gale_boss: 'Gale Warden’s riding the wind above our towers. Stay ready.',
    brute_boss: 'Rootbound Brute’s cracking branches down the trail. Take the long shots.',
  },
};

const BREACH_LINES: Record<KeeperId, string> = {
  badger: 'Took a knock, but the embers held. Patch it up before dusk.',
  hare: 'Too close last night. Let’s push the color back out.',
  otter: 'They slipped past the line. Time to turn the path.',
  squirrel: 'Saw them slip through the dark. We’ll catch them tonight.',
};

const SAFE_DAWN_LINES: Record<KeeperId, string> = {
  badger: 'Good night’s watch. Not a single spark lost.',
  hare: 'Lanterns held bright and the clearing feels warmer already.',
  otter: 'Creek’s running blue again. Calm morning.',
  squirrel: 'Quiet horizon for now. Keep building high.',
};

const VICTORY_LINES: Record<KeeperId, string> = {
  badger: 'Morning held. The whole valley remembered its color.',
  hare: 'Put the lanterns down—the sun’s doing the work now.',
  otter: 'The creek’s blue from bank to bank. Welcome back, neighbors.',
  squirrel: 'Every tree’s painted all the way to the ridge. We did it.',
};

const DEFEAT_LINES: Record<KeeperId, string> = {
  badger: 'The embers faded, but the clearing’s still worth trying again.',
  hare: 'Too dark this time. Tomorrow we stretch the light a little farther.',
  otter: 'The grey swept past the creek. Another run will hold it.',
  squirrel: 'Lost sight of the Fire in the dark. We’ll read the paths better next time.',
};

export function getDayOneStoryLine(keeper: KeeperId): string {
  return DAY_ONE_LINES[keeper];
}

export function getDawnStoryLine(
  keeper: KeeperId,
  opts: { fireDamage: number; nextBossKind?: BossEnemyKind | null; lanternsPutOut: number },
): string {
  if (opts.nextBossKind) return BOSS_NIGHT_LINES[keeper][opts.nextBossKind];
  if (opts.fireDamage > 0) return BREACH_LINES[keeper];
  if (opts.lanternsPutOut > 0 && keeper === 'badger') {
    return 'Lost a lantern, but the line held. Stand them back up before dusk.';
  }
  return SAFE_DAWN_LINES[keeper];
}

export function getResultStoryLine(keeper: KeeperId, victory: boolean): string {
  return victory ? VICTORY_LINES[keeper] : DEFEAT_LINES[keeper];
}
