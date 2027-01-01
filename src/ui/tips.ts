import { fireLoss } from '../game/rules';
import { RUN_MAX_DAYS, STAG_NIGHT, MODIFIERS, RELICS, GROUND_TEXT, terrainMix, SPECIAL_RAIDER_ADVICE, SPECIAL_RAIDER_FROM, SPECIAL_RAIDER_NAME } from '../game/rules';
import type { Snapshot } from '../game/runTypes';
import type { PortraitName } from './icons';


/** A step stays until the player has done it. Other tips have a "Got it" button. */
export interface Tip { id: string; text: string; step?: 1 | 2 | 3; pictures?: PortraitName[] }

/** The first day, one step at a time: path, building, forecast. */
function firstDay(s: Snapshot): Tip {
  const id = 'w-start';
  const isWeapon = (kind: string) => kind === 'acorn' || kind === 'hive';
  const hits = [...s.placedHits.hits, ...s.placedHits.special.hits].some((h) => h.hits.some((x) => isWeapon(x.kind)));
  const weapons = s.handCards.some((c) => isWeapon(c.kind));
  const boxedIn = s.activeCard?.kind === 'path' && s.activeCardUnplaceable;
  if (s.pathLeft > 0 && !boxedIn) {
    return { id, step: 1, text: `Raiders walk this path to your fire. Make it longer: ${s.activeCard?.kind === 'path' ? '' : 'pick Path, then '}pick a green spot. (${s.pathLeft} to go)` };
  }
  if (!hits && s.playsLeft > 0 && weapons) {
    const rule = s.modifier === 'bees' ? ` ${MODIFIERS.bees.text}` : '';
    return { id, step: 2, text: `Now place a Beehive or Acorn Tower on a marked spot next to the path.${rule}` };
  }
  if (!hits && !s.playsLeft) return { id, step: 2, text: 'Nothing can hit raiders yet. Press Undo, then build next to the path.' };
  if (!fireLoss(s.placedHits.falls)) return { id, step: 3, text: 'All raiders stopped! Press Start night.' };
  return { id, step: 3, text: `Tonight (top) shows who gets through. ${s.playsLeft && weapons ? 'Build more towers, then start the night.' : 'Press Start night when you’re ready.'}` };
}

/** On the first day, the step that must be done before the rest of the screen appears.
 * Never holds a player who has no plays left to do it with. */
export function guideStep(s: Snapshot, tips = false, seen?: readonly string[]): 1 | 2 | null {
  const step = tips && s.playsLeft > 0 ? getTip(s, seen)?.step : null;
  return step === 1 || step === 2 ? step : null;
}

/** The one lesson that fits what a new player is looking at right now. */
export function getTip(s: Snapshot, seen: readonly string[] = []): Tip | null {
  const fresh = (id: string) => !seen.includes(id);
  if (s.phase !== 'DAY_PHASE') return null;
  if (s.day === 1) return fresh('w-start') ? firstDay(s) : null;
  // One tip a day, most useful first. What the cards and hints already say comes last.
  const [ground, otherGround] = terrainMix(s.seed) === 'bramble' ? ['bramble', 'high'] as const : ['high', 'bramble'] as const;
  const stag: Tip = { id: 'w-stag', pictures: ['pale_stag'], text: `The Pale Stag comes ${s.day === STAG_NIGHT ? 'tonight' : 'tomorrow'}. Lanterns next to the path will go out. Add a Lantern on a green spot, 2 tiles away, and it stays lit.` };
  const brute: Tip = { id: 'w-brute', pictures: ['root_brute'], text: `The Root Brute comes ${s.day === RUN_MAX_DAYS ? 'tonight' : `on Night ${RUN_MAX_DAYS}`}. It walks straight from the path’s end to the fire. End the path where that line passes your towers.` };
  const tips: (Tip | false | null)[] = [
    s.day >= RUN_MAX_DAYS - 2 && brute,
    s.day === STAG_NIGHT && stag,
    s.day === SPECIAL_RAIDER_FROM && { id: `w-${s.runRaider}`, text: `${SPECIAL_RAIDER_NAME[s.runRaider]}s start tonight. ${SPECIAL_RAIDER_ADVICE[s.runRaider]}` },
    s.modifier === 'bees' && { id: 'w-modifier-bees', text: `Modifier: ${MODIFIERS.bees.name}. ${MODIFIERS.bees.text}` },
    s.relics.length > 0 && !s.relicAwake && { id: 'w-relic', pictures: ['ember', 'root'] as PortraitName[], text: `Two old relics sleep in the dark. Put a Lantern near one to wake it. ${RELICS.ember.name}: ${RELICS.ember.short.toLowerCase()}. ${RELICS.root.name}: ${RELICS.root.short.toLowerCase()}. You only get one!` },
    s.day === STAG_NIGHT - 1 && stag,
    s.modifier && s.modifier !== 'bees' && { id: `w-modifier-${s.modifier}`, text: `Modifier: ${MODIFIERS[s.modifier].name}. ${MODIFIERS[s.modifier].text}` },
    { id: 'w-mix', text: 'Same building twice in a row does half damage. Mix them up!' },
    s.liftsLeft > 0 && s.modifier !== 'thorn' && { id: 'w-lift', text: 'Want the path somewhere else? Tap the ring at its end to take a tile back.' },
    { id: 'w-view', text: 'Tap a raider at the top to see where it gets hit.' },
    { id: `w-ground-${ground}`, text: GROUND_TEXT[ground] },
    { id: 'w-hit', text: 'Buildings hit each time a raider enters reach. Loop the path to hit twice!' },
    { id: `w-ground-${otherGround}`, text: GROUND_TEXT[otherGround] },
  ];
  return tips.find((tip): tip is Tip => !!tip && fresh(tip.id)) ?? null;
}
