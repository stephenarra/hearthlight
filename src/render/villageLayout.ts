import { HEARTH_POS, TILE_SIZE, gridToWorld } from '../game/constants';
import type { GridPos, TileNode } from '../game/types';

export const BRIDGE_HALF_LENGTH = 0.54;
export const HEARTH_PROP_OFFSET = { x: -0.12, z: -0.12 };
export const HEARTH_TETHER_ANCHOR = { x: 0.43, y: 0.86, z: -0.16 };
export const LANTERN_TETHER_HEIGHT = 0.71;

const DIRECTIONS = [
  { x: 0, y: 1 },
  { x: 1, y: 0 },
  { x: 0, y: -1 },
  { x: -1, y: 0 },
];

type GroundPoint = { x: number; z: number };

function hasOpenGround(tile: TileNode | undefined): boolean {
  return Boolean(tile && !tile.landmarkId && tile.terrain !== 'creek' &&
    (tile.tileId === 'empty' || tile.tileId === 'cobble_path'));
}

export function getCottagePlacement(tile: TileNode, grid: TileNode[][]) {
  const { x, y } = tile.gridPos;
  const hx = HEARTH_POS.x - x;
  const hz = HEARTH_POS.y - y;
  const distance = Math.hypot(hx, hz) || 1;
  let bestScore = -Infinity;
  let front = DIRECTIONS[0];
  for (const dir of DIRECTIONS) {
    const neighbor = grid[y + dir.y]?.[x + dir.x];
    const hasFrontage = neighbor && neighbor.terrain !== 'creek' && !neighbor.landmarkId &&
      neighbor.tileId !== 'cottage' && neighbor.tileId !== 'hearth';
    const score = (dir.x * hx + dir.y * hz) / distance + (hasFrontage ? 1 : 0);
    if (score > bestScore) {
      bestScore = score;
      front = dir;
    }
  }

  const variation = Math.sin(x * 6.13 + y * 2.31);
  const setback = 0.1 + 0.045 * variation;
  return {
    front,
    rotation: Math.atan2(front.x, front.y) + variation * 0.19,
    x: -front.x * setback + front.y * variation * 0.075,
    z: -front.y * setback - front.x * variation * 0.075,
    scale: 0.94 + 0.045 * variation,
  };
}

/** Trace painted footpaths through open ground on the starting board. */
export function getVillageFootpaths(
  grid: TileNode[][],
  bridgeRotation: (x: number, y: number) => number,
): GroundPoint[][] {
  const key = ({ x, y }: GridPos) => `${x},${y}`;
  const queue = [HEARTH_POS];
  const previous = new Map<string, GridPos | null>([[key(HEARTH_POS), null]]);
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
        .sort((a, b) => Math.hypot(a.x - HEARTH_POS.x, a.y - HEARTH_POS.y) -
          Math.hypot(b.x - HEARTH_POS.x, b.y - HEARTH_POS.y))[0];
      if (!approach) continue;
      const side = Math.sign((approach.x - x) * dx + (approach.y - y) * dz);
      endpoint = { x: world.x + dx * side * 0.49, z: world.z + dz * side * 0.49 };
    } else if (tile.tileId === 'cottage') {
      const placement = getCottagePlacement(tile, grid);
      approach = { x: x + placement.front.x, y: y + placement.front.y };
      endpoint = {
        x: world.x + placement.x + Math.sin(placement.rotation) * 0.37,
        z: world.z + placement.z + Math.cos(placement.rotation) * 0.37,
      };
    } else if (tile.tileId === 'berry_patch') {
      approach = DIRECTIONS.map((dir) => ({ x: x + dir.x, y: y + dir.y }))
        .find((pos) => previous.has(key(pos)));
      if (!approach) continue;
      endpoint = { x: world.x + (approach.x - x) * 0.34, z: world.z + (approach.y - y) * 0.34 };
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

/** Approximate the visible ground footprint, including clearance for a squad formation. */
export function structureClearance(tile: TileNode | undefined): number {
  if (!tile) return 0;
  if (tile.landmarkId) return 0.73;
  switch (tile.tileId) {
    case 'hearth':
    case 'cottage':
    case 'squirrel_belfry':
      return 0.76;
    case 'berry_patch':
      return 0.57;
    case 'bee_hive':
    case 'lantern_post':
      return 0.55;
    default:
      return 0;
  }
}

export function bridgeDeckHeight(along: number): number {
  return (0.12 + Math.cos(Math.min(Math.abs(along) / BRIDGE_HALF_LENGTH, 1) * Math.PI * 0.5) * 0.155) * 0.78;
}

export function getSquadStandingPoint(
  grid: TileNode[][],
  pos: GridPos,
  reserved: GroundPoint[],
): GroundPoint {
  const origin = gridToWorld(pos.x, pos.y);
  const gx = Math.round(pos.x);
  const gy = Math.round(pos.y);
  const tile = grid[gy]?.[gx];
  if (!tile || tile.terrain === 'creek') return origin;

  const obstacles: Array<GroundPoint & { radius: number }> = [];
  for (let y = gy - 2; y <= gy + 2; y++) {
    for (let x = gx - 2; x <= gx + 2; x++) {
      const neighbor = grid[y]?.[x];
      const radius = structureClearance(neighbor);
      if (radius === 0) continue;
      const point = gridToWorld(x, y);
      if (neighbor?.tileId === 'cottage') {
        const placement = getCottagePlacement(neighbor, grid);
        point.x += placement.x;
        point.z += placement.z;
      }
      obstacles.push({ ...point, radius });
    }
  }
  const scale = TILE_SIZE;
  const penalty = (point: GroundPoint) => {
    const x = Math.round(pos.x + (point.x - origin.x) / scale);
    const y = Math.round(pos.y + (point.z - origin.z) / scale);
    const ground = grid[y]?.[x];
    let cost = !ground || ground.terrain === 'creek' ? 12 : 0;
    for (const obstacle of obstacles) {
      cost += 14 * Math.max(0, obstacle.radius - Math.hypot(point.x - obstacle.x, point.z - obstacle.z));
    }
    for (const pointInUse of reserved) {
      cost += 10 * Math.max(0, 0.61 - Math.hypot(point.x - pointInUse.x, point.z - pointInUse.z));
    }
    return cost;
  };

  let best = origin;
  let bestScore = penalty(origin);
  if (bestScore === 0) return best;

  // Prefer the front of the scene and favor the porch when approaching a cottage.
  const firstAngle = tile.tileId === 'cottage'
    ? Math.PI / 2 - getCottagePlacement(tile, grid).rotation
    : 0.88;
  for (const radius of [0.34, 0.55, 0.75, 0.94, 1.13]) {
    if (radius > bestScore) break;
    for (let i = 0; i < 12; i++) {
      const angle = firstAngle + i * Math.PI / 6;
      const point = { x: origin.x + Math.cos(angle) * radius, z: origin.z + Math.sin(angle) * radius };
      const score = penalty(point) + radius + (1 - Math.cos(angle - firstAngle)) * 0.11;
      if (score < bestScore) {
        best = point;
        bestScore = score;
      }
    }
  }
  return best;
}

type GatheringMember = GroundPoint & { facing: number; gesture: number };

export interface Gathering {
  center: GroundPoint;
  members: GatheringMember[];
}

/** Fit a small group to one side of a prop, leaving the main approach open. */
export function getStructureGathering(
  grid: TileNode[][],
  tile: TileNode,
  reserved: GroundPoint[],
): Gathering {
  const { x, y } = tile.gridPos;
  const center = gridToWorld(x, y);
  const cottage = tile.tileId === 'cottage' ? getCottagePlacement(tile, grid) : undefined;
  const isHearth = tile.tileId === 'hearth';
  const offset = isHearth ? HEARTH_PROP_OFFSET : cottage;
  const prop = { x: center.x + (offset?.x ?? 0), z: center.z + (offset?.z ?? 0) };
  const isBerryPatch = tile.tileId === 'berry_patch';
  const front = cottage ? Math.PI / 2 - cottage.rotation : isBerryPatch ? Math.PI / 2 : 0.88;
  const minRadius = structureClearance(tile) - 0.2;

  // The berry plot has a break in its stone border on local +Z. Keep feet to
  // either side of the step, with the third critter along the flank of the plot.
  let slots = [[minRadius + 0.03, -0.23], [minRadius + 0.09, 0.16], [minRadius - 0.14, 0.43]];
  if (isBerryPatch) {
    slots = [[0.46, 0.25], [0.55, -0.20], [0.10, 0.50]];
  } else if (isHearth) {
    slots = [[0.49, -0.32], [0.56, 0.04], [0.43, 0.35]];
  }
  const obstacles: Array<GroundPoint & { radius: number }> = [];
  for (let gy = y - 1; gy <= y + 1; gy++) {
    for (let gx = x - 1; gx <= x + 1; gx++) {
      if (gx === x && gy === y) continue;
      const neighbor = grid[gy]?.[gx];
      const radius = structureClearance(neighbor);
      if (!radius) continue;
      const world = gridToWorld(gx, gy);
      const placement = neighbor.tileId === 'cottage' ? getCottagePlacement(neighbor, grid) : undefined;
      obstacles.push({
        x: world.x + (placement?.x ?? 0),
        z: world.z + (placement?.z ?? 0),
        radius: radius - 0.19,
      });
    }
  }

  let bestMembers: GroundPoint[] = [];
  let bestCost = Infinity;
  for (const extra of [0, 0.08, 0.18]) {
    for (const bend of [0, 1, -1, 2, -2, 3, -3, 4]) {
      const angle = front + bend * Math.PI / 4;
      const c = Math.cos(angle);
      const s = Math.sin(angle);
      let cost = extra * 3 + Math.abs(bend) * (isBerryPatch ? 0.34 : 0.1);
      const members = slots.map(([depth, lateral]) => ({
        x: prop.x + c * (depth + extra) - s * lateral,
        z: prop.z + s * (depth + extra) + c * lateral,
      }));
      for (const point of members) {
        const dx = point.x - center.x;
        const dz = point.z - center.z;
        const ground = grid[y + Math.round(dz / TILE_SIZE)]?.[x + Math.round(dx / TILE_SIZE)];
        if (!ground || ground.terrain === 'creek') cost += 12;
        const outside = Math.max(0, Math.max(Math.abs(dx), Math.abs(dz)) - TILE_SIZE * 0.48);
        cost += (isHearth ? 16 : 5) * outside;
        if (isHearth && ground?.tileId === 'cobble_path') cost += 1;
        if (isBerryPatch && dz > 0.30 && dz < 0.61 && Math.abs(dx) < 0.13) cost += 3;
        cost += 12 * Math.max(0, minRadius - Math.hypot(point.x - prop.x, point.z - prop.z));
        for (const obstacle of obstacles) {
          cost += 12 * Math.max(0, obstacle.radius - Math.hypot(point.x - obstacle.x, point.z - obstacle.z));
        }
        for (const other of reserved) {
          cost += 15 * Math.max(0, 0.32 - Math.hypot(point.x - other.x, point.z - other.z));
        }
      }
      if (cost < bestCost) {
        bestCost = cost;
        bestMembers = members;
      }
    }
  }

  const [first, second, lookout] = bestMembers;
  const facing = (from: GroundPoint, toward: GroundPoint) => Math.atan2(toward.x - from.x, toward.z - from.z);
  // Talk across the group, tend the berries or watch the village. Angle the
  // listener slightly toward the approach to keep the group visually open.
  const attention = [
    {
      facing: facing(first, isBerryPatch || isHearth ? prop : second),
      gesture: isBerryPatch ? 0.32 : 1,
    },
    { facing: facing(second, { x: first.x + 0.18, z: first.z + 0.24 }), gesture: 0.27 },
    { facing: facing(lookout, { x: lookout.x + 0.34, z: lookout.z + 0.52 }), gesture: 0 },
  ];
  return {
    center: {
      x: (first.x + second.x + lookout.x) / 3,
      z: (first.z + second.z + lookout.z) / 3,
    },
    members: bestMembers.map((point, i) => ({ ...point, ...attention[i] })),
  };
}
