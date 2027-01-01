import { RUN_PLAYS_PER_DAY, fireLoss } from '../game/rules';
import { WEAVE_FLIPS, WEAVE_RELIC_TEXT, WEAVE_GROUND_TEXT, weaveMap, WEAVE_SPECIAL_ADVICE, WEAVE_SPECIAL_FROM, WEAVE_SPECIAL_NAME } from '../game/weave';
import type { Snapshot } from '../game/runTypes';


/** A step stays until the player has done it. Other tips have a "Got it" button. */
export interface Tip { id: string; text: string; step?: 1 | 2 | 3 }

/** The first day, one step at a time: path, building, forecast. */
function firstDay(s: Snapshot): Tip {
  const id = 'w-start';
  const isWeapon = (kind: string) => kind === 'acorn' || kind === 'hive';
  const hits = [...s.weavePlan.hits, ...s.weavePlan.special.hits].some((h) => h.hits.some((x) => isWeapon(x.kind)));
  const weapons = s.handCards.some((c) => isWeapon(c.kind));
  const boxedIn = s.activeCard?.kind === 'path' && s.activeCardUnplaceable;
  if (s.pathLeft > 0 && !boxedIn) {
    const tiles = `${s.pathLeft} more path tile${s.pathLeft === 1 ? '' : 's'}`;
    return { id, step: 1, text: `Raiders walk this path to your Fire. ${s.activeCard?.kind === 'path' ? 'Lay' : 'Pick the Path card and lay'} ${tiles} on the green marks.` };
  }
  if (!hits && s.playsLeft > 0 && weapons) {
    const rule = s.flip === 'bees' ? ` ${WEAVE_FLIPS.bees.text}` : '';
    return { id, step: 2, text: `Pick a Beehive or Acorn Tower and place it on colored ground beside the path.${rule} Each card uses 1 of your ${RUN_PLAYS_PER_DAY} plays. Path tiles are free.` };
  }
  if (!hits && !s.playsLeft) return { id, step: 2, text: 'Nothing you built can hit raiders yet. Undo, then place a building on colored ground beside the path.' };
  if (!fireLoss(s.weavePlan.falls)) return { id, step: 3, text: 'Look at Tonight, at the top: every raider will be stopped. Start the night when you’re ready.' };
  return { id, step: 3, text: `Look at Tonight, at the top: it shows how much more damage raiders need. ${s.playsLeft && weapons ? 'Place another building beside the path to add more.' : 'What gets through will hurt the Fire. Start the night when you’re ready.'}` };
}

/** The one lesson that fits what a new player is looking at right now. */
export function getTip(s: Snapshot, seen: readonly string[] = []): Tip | null {
  const fresh = (id: string) => !seen.includes(id);
  if (s.phase !== 'DAY_PHASE') return null;
  if (s.day === 1) return fresh('w-start') ? firstDay(s) : null;
  // One tip a day, most useful first. What the cards and hints already say comes last.
  const [ground, otherGround] = weaveMap(s.seed) === 'bramble' ? ['bramble', 'high'] as const : ['high', 'bramble'] as const;
  const tips: (Tip | false | null)[] = [
    s.day === WEAVE_SPECIAL_FROM && { id: `w-${s.runRaider}`, text: `${WEAVE_SPECIAL_NAME[s.runRaider]}s come from Night ${WEAVE_SPECIAL_FROM}. ${WEAVE_SPECIAL_ADVICE[s.runRaider]}` },
    s.flip && { id: `w-flip-${s.flip}`, text: `This map’s rule is ${WEAVE_FLIPS[s.flip].name}. ${WEAVE_FLIPS[s.flip].text}` },
    s.relics.length > 0 && !s.relicAwake && { id: 'w-relic', text: WEAVE_RELIC_TEXT },
    { id: 'w-mix', text: 'The same kind of building twice in a row does half damage. Pick a raider at the top to check: small, pale marks are half hits.' },
    s.liftsLeft > 0 && s.flip !== 'thorn' && { id: 'w-lift', text: 'Click the ring on the end of the path to pick it up, then lay it somewhere better. Bring it back past your buildings for more hits.' },
    { id: 'w-view', text: 'Pick a raider at the top to see every hit it takes along the path.' },
    { id: `w-ground-${ground}`, text: WEAVE_GROUND_TEXT[ground] },
    { id: 'w-hit', text: 'A building hits each raider once when it walks into reach. If the path leaves and comes back, it hits again.' },
    { id: `w-ground-${otherGround}`, text: WEAVE_GROUND_TEXT[otherGround] },
  ];
  return tips.find((tip): tip is Tip => !!tip && fresh(tip.id)) ?? null;
}
