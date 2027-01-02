import { BOSS_SPECS, MODIFIERS, RELICS, RUN_MAX_DAYS, SPECIAL_RAIDER_ADVICE, SPECIAL_RAIDER_FROM, SPECIAL_RAIDER_NAME, fireLoss, getEnemyName, upcomingBoss } from '../game/rules';
import type { RunRaiderKind } from '../game/types';
import type { Snapshot } from '../game/runTypes';
import type { SpotlightId } from '../render/boardView';
import type { PortraitName } from './icons';


/** A step stays until the player has done it. Other tips have a "Got it" button. */
export interface TipItem { picture: PortraitName; name: string; text: string }
export interface Tip {
  id: string;
  text: string;
  step?: 1 | 2 | 3;
  pictures?: PortraitName[];
  enemy?: RunRaiderKind;
  fireIcon?: boolean;
  items?: TipItem[];
  spotlight?: SpotlightId;
}

/** The first day, one step at a time: path, building, forecast. */
function firstDay(s: Snapshot): Tip {
  const id = 'w-start';
  const isWeapon = (kind: string) => kind === 'acorn' || kind === 'hive';
  const hits = [...s.placedHits.hits, ...s.placedHits.special.hits].some((h) => h.hits.some((x) => isWeapon(x.kind)));
  const weapons = s.handCards.some((c) => isWeapon(c.kind));
  const boxedIn = s.activeCard?.kind === 'path' && s.activeCardUnplaceable;
  if (s.pathLeft > 0 && !boxedIn) {
    return { id, step: 1, text: `Make the path longer: ${s.activeCard?.kind === 'path' ? '' : 'pick Path, then '}pick a green spot. (${s.pathLeft} to go)` };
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
  if (s.day === 1) {
    if (fresh('w-fire') && fresh('w-start')) {
      return {
        id: 'w-fire',
        spotlight: 'fire',
        fireIcon: true,
        text: `Keep the Fire lit for ${s.maxDays ?? RUN_MAX_DAYS} nights. Raiders walk from the dark arch toward it, and towers only work in the light.`,
      };
    }
    return fresh('w-start') ? firstDay(s) : null;
  }
  // One high-signal spotlight tip a day, only when it first matters. Global rules live in the Run Stamp, ribbon, and hover hints.
  const boss = upcomingBoss(s.day, s.bosses);
  const tips: (Tip | false | null)[] = [
    boss?.alert === 'tonight' && {
      id: `w-boss-${boss.kind}`,
      spotlight: boss.kind,
      pictures: [boss.kind],
      text: `${getEnemyName(boss.kind)} tonight. ${BOSS_SPECS[boss.kind].plan}`,
    },
    s.day === SPECIAL_RAIDER_FROM && {
      id: `w-${s.runRaider}`,
      spotlight: s.runRaider,
      enemy: s.runRaider,
      text: `${SPECIAL_RAIDER_NAME[s.runRaider]}s start tonight. ${SPECIAL_RAIDER_ADVICE[s.runRaider]}`,
    },
    s.relics.length > 0 && !s.relicAwake && {
      id: 'w-relic',
      spotlight: 'relics',
      text: 'Two relics sleep in the dark. Put a Lantern near one to wake it. The other stays asleep.',
      items: s.relics.map((r) => ({ picture: r.kind, name: RELICS[r.kind].name, text: RELICS[r.kind].text })),
    },
  ];
  return tips.find((tip): tip is Tip => !!tip && fresh(tip.id)) ?? null;
}
