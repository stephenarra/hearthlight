import { RUN_LOOP_FIRE_RATE_BONUS, RUN_LOOP_PATCH_BONUS, RUN_PLAYS_PER_DAY } from '../game/rules';
import type { BossForecast, Snapshot } from '../game/runTypes';

/** Secondary controls stay out of the way while a player learns the basics. */
export const PATH_CONTROLS_DAY = 3;
export const SAVE_CARD_DAY = 2;

export const LOOP_HELP = `Link two Lanterns to each other and the Fire to make a loop. Towers inside shoot ${Math.round(RUN_LOOP_FIRE_RATE_BONUS * 100)}% faster and Patches earn +${RUN_LOOP_PATCH_BONUS}.`;

export const showPathControls = (s: Snapshot) =>
  s.day >= PATH_CONTROLS_DAY || s.redrawingPath || s.selectedPathIndex !== null;

export interface Tip { id: string; text: string }

/** The one lesson that fits what a new player is looking at right now. */
export function getTip(s: Snapshot): Tip | null {
  if (s.phase !== 'DAY_PHASE' || s.runRuleChoices.length) return null;
  const card = s.activeCard;
  const canBuy = s.handCards.length > s.playsLeft && s.berries >= s.extraPlayCost;

  if (s.day === 1) {
    if (s.playsLeft === 0) return { id: 'night', text: 'You’re ready. Start the night and watch your defenses work.' };
    if (card?.kind === 'path' && s.playsLeft === s.playsMax) {
      return { id: 'goal', text: `Keep the Fire lit for ${s.maxDays} nights. Raiders walk the paths to reach it. Start by making their path longer, so towers get more time to shoot.` };
    }
    if (s.playsLeft === s.playsMax) return { id: 'build', text: `Now play ${RUN_PLAYS_PER_DAY} cards on colored ground. Color shows your light. An Acorn Tower beside the path stops raiders.` };
  }
  if (s.day <= 4) {
    if (s.playsLeft === 0 && canBuy) return { id: 'extra', text: 'Spare berries buy extra plays. Use them to build more before night.' };
    if (card?.kind === 'lantern') return { id: 'light', text: 'Colored ground is lit. You can only build in light, and towers only hit raiders in light.' };
    if (card?.kind === 'path' && s.day === PATH_CONTROLS_DAY) return { id: 'redraw', text: 'New: Redraw lets you move the end of a path instead of extending it.' };
    if (s.day === 2 && card?.kind === 'path') return { id: 'forecast', text: 'Open “Tonight” at the top to see what each raider does.' };
  }
  if (s.lightCount >= 3 && s.stats.loopsBuilt === 0 && card?.kind === 'lantern') return { id: 'loops', text: LOOP_HELP };
  return null;
}

export const bossRoute = (b: BossForecast) =>
  b.paths.length > 1 ? `Paths ${b.paths.join(' & ')}` : b.paths.length ? `Path ${b.paths[0]}` : 'by air';
export const bossHit = (b: BossForecast) => `−${b.fireDamage} health${b.count > 1 ? ' each' : ''}`;
