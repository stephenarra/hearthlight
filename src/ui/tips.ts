import { RUN_PLAYS_PER_DAY } from '../game/rules';
import { WEAVE_FLIPS, WEAVE_RELIC_TEXT, WEAVE_GROUND_TEXT, WEAVE_PATH_PER_DAY, weaveMap, WEAVE_SPECIAL_ADVICE, WEAVE_SPECIAL_FROM, WEAVE_SPECIAL_NAME } from '../game/weave';
import type { Snapshot } from '../game/runTypes';


export interface Tip { id: string; text: string }

/** The one lesson that fits what a new player is looking at right now. */
export function getTip(s: Snapshot, seen: readonly string[] = []): Tip | null {
  const fresh = (id: string) => !seen.includes(id);
  if (s.phase !== 'DAY_PHASE') return null;
  const card = s.activeCard;
  if (s.day === 1) {
    if (s.playsLeft === 0) return { id: 'w-night', text: 'At the top you can see who gets stopped tonight and who needs more damage. Start the night when you’re ready.' };
    if (card?.kind === 'path' && s.playsLeft === RUN_PLAYS_PER_DAY && s.pathLeft === WEAVE_PATH_PER_DAY && fresh('w-goal')) return { id: 'w-goal', text: `Raiders walk this path to your Fire. Lay ${s.pathLeft} more path tiles, then add buildings beside it.` };
    if (s.flip && fresh(`w-flip-${s.flip}`)) return { id: `w-flip-${s.flip}`, text: `This map’s rule is ${WEAVE_FLIPS[s.flip].name}. ${WEAVE_FLIPS[s.flip].text}` };
    const ground = weaveMap(s.seed);
    if (card?.kind === 'path' && fresh(`w-ground-${ground}`)) return { id: `w-ground-${ground}`, text: ground === 'bramble' ? WEAVE_GROUND_TEXT.bramble : WEAVE_GROUND_TEXT.high };
    const id = `w-${s.runRaider}`;
    if (fresh(id)) return { id, text: `${WEAVE_SPECIAL_NAME[s.runRaider]}s come from Night ${WEAVE_SPECIAL_FROM}. ${WEAVE_SPECIAL_ADVICE[s.runRaider]}` };
    return { id: 'w-hit', text: 'A building hits each raider once when it walks into reach. If the path leaves and comes back, it hits again.' };
  }
  if (s.day === 2 && s.relics.length && !s.relicAwake && fresh('w-relic')) return { id: 'w-relic', text: WEAVE_RELIC_TEXT };
  if (s.day === 2 && fresh('w-ground-bramble')) return { id: 'w-ground-bramble', text: WEAVE_GROUND_TEXT.bramble };
  if (s.day === 2 && fresh('w-ground-cliff')) return { id: 'w-ground-cliff', text: WEAVE_GROUND_TEXT.high };
  if (fresh('w-view')) return { id: 'w-view', text: 'Pick a raider at the top to see every hit it takes along the path.' };
  if (s.liftsLeft > 0 && s.flip !== 'thorn' && fresh('w-lift')) return { id: 'w-lift', text: 'Click the ring on the end of the path to pick it up, then lay it somewhere better. Bring it back past your buildings for more hits.' };
  if (fresh('w-mix')) return { id: 'w-mix', text: 'The same kind of building twice in a row does half damage. Pick a raider at the top to check: small, pale marks are half hits.' };
  return null;
}
