/**
 * Explains a night where the Fire lost health. Every sentence is checked against
 * the board; when nothing useful can be proven, there is no suggestion.
 */
import { RUN_LINK_RANGE } from './rules';
import { BEEHIVE_RANGE, ENEMY_SPECS, RUN_MOLE_SURFACE_TILES, gridDist, sameTile, tileKey } from './constants';
import { isPointLit, isTileLitByPosition, previewPlacementLinks } from './network';
import type { Breach } from './runTypes';
import type { Sim } from './sim';
import type { EnemyKind, GridPos, TileNode } from './types';

export interface LossAdvice {
  /** Where raiders got through, worst first. */
  hits: string[];
  suggestion: string | null;
}

interface Group {
  kind: EnemyKind;
  pathNumber: number | null;
  count: number;
  damage: number;
  breaches: Breach[];
}

function spec(kind: EnemyKind): { name?: string; isFlying?: boolean } | undefined {
  return (ENEMY_SPECS as Record<string, { name?: string; isFlying?: boolean }>)[kind];
}

function subject({ kind, count }: Group): string {
  const name = (spec(kind)?.name ?? kind.charAt(0).toUpperCase() + kind.slice(1)).replace(/ (Runner|Raider|Flyer)$/, '');
  if (kind.endsWith('_boss') && count === 1) return name.startsWith('The ') ? name : `The ${name}`;
  return `${count} ${name}${count === 1 ? '' : 's'}`;
}

function sentence(group: Group): string {
  return group.pathNumber === null
    ? `${subject(group)} reached the Fire.`
    : `${subject(group)} got through on Path ${group.pathNumber}.`;
}

function groupBreaches(breaches: Breach[]): Group[] {
  const groups = new Map<string, Group>();
  for (const b of breaches) {
    const key = `${b.kind}|${b.pathNumber}`;
    const group = groups.get(key) ?? { kind: b.kind, pathNumber: b.pathNumber, count: 0, damage: 0, breaches: [] };
    group.count++;
    group.damage += b.damage;
    group.breaches.push(b);
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) => b.damage - a.damage || b.count - a.count);
}

const allTiles = (sim: Sim): TileNode[] => sim.grid.flat();

const workingTowers = (sim: Sim) => allTiles(sim).filter((t) =>
  (t.tileId === 'acorn_tower' || t.tileId === 'beehive') && t.isConnectedToFire && !t.isPutOut);

/** Spots where a new building could legally go, ignoring cost and plays. */
function openSpots(sim: Sim): TileNode[] {
  const paths = new Set(sim.pathheads.flatMap((th) => th.tiles.map((p) => tileKey(p.x, p.y))));
  return allTiles(sim).filter((t) => t.tileId === 'meadow' && t.terrain !== 'creek' && !t.isCliff &&
    !t.landmarkId && !t.isCauseway && !paths.has(tileKey(t.gridPos.x, t.gridPos.y)));
}

const litSpots = (sim: Sim) => openSpots(sim).filter((t) => isTileLitByPosition(sim.grid, t.gridPos));

function towerSpotReaching(sim: Sim, tiles: GridPos[]): boolean {
  return litSpots(sim).some((t) =>
    sim.getTowerCoverage('acorn_tower', t.gridPos).some((p) => tiles.some((q) => sameTile(p, q))));
}

function lanternSpotReaching(sim: Sim, tiles: GridPos[]): boolean {
  return openSpots(sim).some((t) =>
    previewPlacementLinks(sim.grid, [], t.gridPos, 'lantern', RUN_LINK_RANGE).neighborPositions.length > 0 &&
    sim.getLanternCoverageGain(t.gridPos).some((p) => tiles.some((q) => sameTile(p, q))));
}

function groundAdvice(sim: Sim, group: Group, over: boolean): string | null {
  const path = sim.pathheads[group.pathNumber! - 1]?.tiles;
  if (!path?.length) return null;
  // Towers only matter to a mole once it has come up near the Fire.
  const mole = group.kind === 'mole';
  const route = mole ? path.slice(-RUN_MOLE_SURFACE_TILES) : path;
  const towers = workingTowers(sim).map((t) => sim.getTowerCoverage(t.tileId, t.gridPos));
  const covered = new Set(towers.flat().map((p) => tileKey(p.x, p.y)));
  const isCovered = (p: GridPos) => covered.has(tileKey(p.x, p.y));
  // Routes run from the path's outer tip to the Fire.
  let start = route.length;
  while (start > 0 && !isCovered(route[start - 1])) start--;
  const gap = route.slice(start);

  if (gap.length >= 2) {
    const fact = start === 0 && !mole
      ? `No tower covers Path ${group.pathNumber}.`
      : `No tower covers the last ${gap.length} tiles.`;
    if (towerSpotReaching(sim, gap)) {
      return `${fact} ${over ? 'Next time, build' : 'Build'} an Acorn Tower that reaches ${start === 0 && !mole ? 'it' : 'them'}.`;
    }
    if (lanternSpotReaching(sim, gap)) {
      return `${fact} A Lantern nearby ${over ? 'would have lit' : 'would light'} some of them for your towers.`;
    }
    return fact;
  }

  const reaching = towers.filter((tiles) => tiles.some((p) => route.some((q) => sameTile(p, q)))).length;
  if (reaching === 1 && towerSpotReaching(sim, route)) {
    return `Only one tower reaches ${mole ? 'where they come up' : 'this path'}. A second one ${over ? 'would have added' : 'would add'} damage.`;
  }
  const count = route.filter(isCovered).length;
  if (count * 2 < route.length) {
    return `Your towers cover only ${count} of ${route.length} tiles ${mole ? 'where they come up' : 'on this path'}.`;
  }
  return null;
}

function flyerAdvice(sim: Sim, group: Group, over: boolean): string | null {
  const anywhere = sim.runRule === 'great_swarm';
  const hives = workingTowers(sim).filter((t) => t.tileId === 'beehive');
  // Is any lit point of a route these flyers took inside a Beehive's range?
  const reaches = (from: GridPos) => group.breaches.some(({ path }) => {
    const [a, b] = [path[0], path[path.length - 1]];
    if (!a || !b) return false;
    const steps = Math.max(1, Math.ceil(gridDist(a, b) * 4));
    for (let i = 0; i <= steps; i++) {
      const p = { x: a.x + (b.x - a.x) * i / steps, y: a.y + (b.y - a.y) * i / steps };
      if (isPointLit(sim.grid, sim.landmarks, undefined, p.x, p.y) && (anywhere || gridDist(from, p) <= BEEHIVE_RANGE)) return true;
    }
    return false;
  });
  const reachingSpot = litSpots(sim).some((t) => reaches(t.gridPos));
  if (!reachingSpot) return null;
  if (!hives.length) {
    const prey = group.kind === 'crow' ? 'Crows' : 'flying raiders';
    return over ? `Beehives sting ${prey} first. Build one next time.` : `A Beehive stings ${prey} first. Build one near their way in.`;
  }
  if (!hives.some((t) => reaches(t.gridPos))) {
    return over ? 'No Beehive covered the way they flew in.' : 'No Beehive covers the way they flew in. Build one that does.';
  }
  return over ? 'Your Beehives needed help. One more would have added stings.' : 'Your Beehives need help. One more would add stings.';
}

export function getLossAdvice(sim: Sim): LossAdvice | null {
  if (sim.phase !== 'DAWN_PHASE' && sim.phase !== 'GAME_OVER') return null;
  if (!sim.breaches.length || sim.breaches.every((b) => b.damage <= 0)) return null;
  const groups = groupBreaches(sim.breaches);
  const over = sim.phase === 'GAME_OVER';
  let suggestion: string | null = null;
  // Advice about a minor leak would point the player away from the real one.
  for (const group of groups.filter((g) => g.damage * 2 >= groups[0].damage)) {
    const flying = group.pathNumber === null || !!spec(group.kind)?.isFlying;
    const advice = flying ? flyerAdvice(sim, group, over) : groundAdvice(sim, group, over);
    if (advice) {
      suggestion = `${sentence(group)} ${advice}`;
      break;
    }
  }
  return { hits: groups.map(sentence), suggestion };
}
