import { FIRE_POS, gridToWorld, isInBounds } from '../game/constants';
import type { GridPos, TileNode } from '../game/types';

export const BRIDGE_HALF_LENGTH = 0.54;
export const FIRE_PROP_OFFSET = { x: -0.12, z: -0.12 };
export const LANTERN_LINK_HEIGHT = 0.71;
/** Where the iron frame over the Fire meets. The first strings of lights are tied here. */
export const HEARTH_TOP = 0.86;

const DIRECTIONS = [
  { x: 0, y: 1 },
  { x: 1, y: 0 },
  { x: 0, y: -1 },
  { x: -1, y: 0 },
];

type GroundPoint = { x: number; z: number };

function hasOpenGround(tile: TileNode | undefined): boolean {
  return Boolean(tile && tile.terrain !== 'creek' &&
    (tile.tileId === 'meadow' || tile.tileId === 'path'));
}

/** Trace painted footpaths through open ground on the starting board. */
export function getVillageFootpaths(
  grid: TileNode[][],
  bridgeRotation: (x: number, y: number) => number,
): GroundPoint[][] {
  const key = ({ x, y }: GridPos) => `${x},${y}`;
  const queue = [FIRE_POS];
  const previous = new Map<string, GridPos | null>([[key(FIRE_POS), null]]);
  for (const pos of queue) {
    for (const dir of DIRECTIONS) {
      const next = { x: pos.x + dir.x, y: pos.y + dir.y };
      const tile = grid[next.y]?.[next.x];
      if (!hasOpenGround(tile) || previous.has(key(next))) continue;
      previous.set(key(next), pos);
      queue.push(next);
    }
  }

  const paths: GroundPoint[][] = [];
  for (const tile of grid.flat()) {
    const { x, y } = tile.gridPos;
    const world = gridToWorld(x, y);
    let approach: GridPos | undefined;
    let endpoint: GroundPoint;
    if (tile.tileId === 'bridge') {
      const rotation = bridgeRotation(x, y);
      const dx = Math.cos(rotation);
      const dz = -Math.sin(rotation);
      const axis = Math.abs(dx) > Math.abs(dz) ? { x: Math.sign(dx), y: 0 } : { x: 0, y: Math.sign(dz) };
      approach = [1, -1]
        .map((side) => ({ x: x + axis.x * side, y: y + axis.y * side }))
        .filter((pos) => previous.has(key(pos)))
        .sort((a, b) => Math.hypot(a.x - FIRE_POS.x, a.y - FIRE_POS.y) -
          Math.hypot(b.x - FIRE_POS.x, b.y - FIRE_POS.y))[0];
      if (!approach) continue;
      const side = Math.sign((approach.x - x) * dx + (approach.y - y) * dz);
      endpoint = { x: world.x + dx * side * 0.49, z: world.z + dz * side * 0.49 };
    } else {
      continue;
    }

    if (!previous.has(key(approach))) continue;
    const path = [endpoint];
    for (let pos: GridPos | null = approach; pos; pos = previous.get(key(pos)) ?? null) {
      path.push(gridToWorld(pos.x, pos.y));
    }
    paths.push(path);
  }
  return paths;
}

/** Approximate the visible ground footprint, with clearance around it. */
export function structureClearance(tile: TileNode | undefined): number {
  if (!tile) return 0;
  switch (tile.tileId) {
    case 'fire':
    case 'acorn_tower':
      return 0.76;
    case 'beehive':
    case 'lantern':
      return 0.55;
    default:
      return 0;
  }
}

export function bridgeDeckHeight(along: number): number {
  return (0.12 + Math.cos(Math.min(Math.abs(along) / BRIDGE_HALF_LENGTH, 1) * Math.PI * 0.5) * 0.155) * 0.78;
}

export const PATH_SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;

/**
 * Where the road leaves a tile, per side in PATH_SIDES order: 0 = grass bank, 1 = it runs on, 2 = it fades into the
 * Fire's clearing. `route` is the steps raiders walk, ending at the Fire. Only those steps join, so two stretches
 * that touch never look like a shortcut.
 */
export function getPathLinks({ x, y }: GridPos, route: readonly GridPos[]): number[] {
  const at = route.findIndex((p) => p.x === x && p.y === y);
  const links = PATH_SIDES.map(([dx, dy]) => {
    const next = at < 0 ? -1 : [at - 1, at + 1].find((i) => route[i]?.x === x + dx && route[i].y === y + dy) ?? -1;
    return next < 0 ? 0 : next === route.length - 1 ? 2 : 1;
  });
  // The open end at the edge of the board is where the road comes in from the wood
  const outward = PATH_SIDES.findIndex(([dx, dy]) => !isInBounds(x + dx, y + dy));
  if (outward >= 0 && links.filter(Boolean).length < 2) links[outward] = 1;
  return links;
}
