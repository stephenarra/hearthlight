import {
  BRAMBLE_SLOW_FACTOR,
  CARDINAL_DIRS,
  GRID_SIZE,
  HEARTH_POS,
  NEIGHBOR_8_DIRS,
  TETHER_RANGE,
  gridDist,
  isInBounds,
  manhattan,
  sameTile,
  tileKey,
} from './constants';
import { previewPlacementLinks } from './network';
import type { CardTileKind, GridPos, LandmarkNode, SynergyTag, TileNode } from './types';

export type PathMode = 'enemy_ground' | 'enemy_flying' | 'squad' | 'otter';

export interface FindPathOptions {
  mode: PathMode;
  allowUnplaced?: boolean;
  avoidOccupied?: Set<string>;
}

/**
 * Generates a direct straight-line tile sequence from `start` to `goal` (inclusive)
 * for flying units (Crow Swoopers ignore water, bridges, hedges, and cottages).
 */
function buildFlyingPath(start: GridPos, goal: GridPos): GridPos[] {
  const path: GridPos[] = [{ x: start.x, y: start.y }];
  let x0 = start.x;
  let y0 = start.y;
  const x1 = goal.x;
  const y1 = goal.y;

  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;

  while (x0 !== x1 || y0 !== y1) {
    const e2 = 2 * err;
    if (e2 > -dy) {
      err -= dy;
      x0 += sx;
    }
    if (e2 < dx) {
      err += dx;
      y0 += sy;
    }
    path.push({ x: x0, y: y0 });
  }

  return path;
}

function getStepCost(
  tile: TileNode,
  mode: PathMode,
  isGoal: boolean,
  allowUnplaced: boolean,
  avoidOccupied?: Set<string>,
): number {
  if (!isGoal && !allowUnplaced && !tile.placed) {
    return Infinity;
  }

  let baseCost: number;
  if (mode === 'enemy_ground') {
    if (!isGoal && tile.terrain === 'creek' && tile.tileId !== 'bridge') return Infinity;
    if (!isGoal && tile.tileId === 'cottage') {
      return Infinity;
    }
    if (tile.landmarkId && tile.landmarkId !== 'wild_blackberry_thicket') {
      baseCost = 8.5; // steer ground routes around solid landmark buildings
    } else if (tile.tileId === 'bramble_hedge') {
      baseCost = 2.2;
    } else if (tile.tileId === 'cobble_path' || tile.tileId === 'bridge' || tile.tileId === 'hearth') {
      baseCost = 1.0;
    } else if (tile.placed) {
      baseCost = 1.8;
    } else {
      baseCost = 2.2;
    }
  } else if (mode === 'otter') {
    if (!isGoal && tile.tileId === 'cottage') return Infinity;
    if (tile.terrain === 'creek' && tile.tileId !== 'bridge') {
      baseCost = 0.65; // Otters swim creeks at 150% speed
    } else if (
      tile.tileId === 'cobble_path' ||
      tile.tileId === 'bridge' ||
      tile.tileId === 'hearth'
    ) {
      baseCost = 1.0;
    } else if (tile.placed) {
      baseCost = 1.1;
    } else {
      baseCost = 1.2;
    }
  } else {
    // 'squad'
    if (!isGoal && tile.tileId === 'cottage') return Infinity;
    if (tile.terrain === 'creek' && tile.tileId !== 'bridge') {
      baseCost = 2.1; // non-otters strongly prefer bridges
    } else if (
      tile.tileId === 'cobble_path' ||
      tile.tileId === 'bridge' ||
      tile.tileId === 'hearth'
    ) {
      baseCost = 1.0;
    } else if (tile.placed) {
      baseCost = 1.15;
    } else {
      baseCost = 1.3;
    }
  }

  if (!isGoal && avoidOccupied && avoidOccupied.has(tileKey(tile.gridPos.x, tile.gridPos.y))) {
    baseCost += 2.5;
  }

  return baseCost;
}

function runAStar(
  grid: TileNode[][],
  start: GridPos,
  goal: GridPos,
  mode: PathMode,
  allowUnplaced: boolean,
  avoidOccupied?: Set<string>,
): GridPos[] {
  const heuristicWeight = mode === 'otter' ? 0.65 : 1.0;
  const startKey = tileKey(start.x, start.y);
  const goalKey = tileKey(goal.x, goal.y);

  const open: GridPos[] = [{ x: start.x, y: start.y }];
  const openSet = new Set<string>([startKey]);
  const closedSet = new Set<string>();
  const cameFrom = new Map<string, GridPos>();
  const gScore = new Map<string, number>([[startKey, 0]]);
  const fScore = new Map<string, number>([[startKey, manhattan(start, goal) * heuristicWeight]]);

  while (open.length > 0) {
    // Deterministic lowest-f tie-breaking: f -> h -> y -> x.
    let bestIdx = 0;
    let bestPos = open[0];
    let bestKey = tileKey(bestPos.x, bestPos.y);
    let bestF = fScore.get(bestKey) ?? Infinity;
    let bestH = manhattan(bestPos, goal) * heuristicWeight;

    for (let i = 1; i < open.length; i++) {
      const p = open[i];
      const k = tileKey(p.x, p.y);
      const f = fScore.get(k) ?? Infinity;
      const h = manhattan(p, goal) * heuristicWeight;
      if (
        f < bestF - 1e-9 ||
        (Math.abs(f - bestF) <= 1e-9 &&
          (h < bestH - 1e-9 ||
            (Math.abs(h - bestH) <= 1e-9 &&
              (p.y < bestPos.y || (p.y === bestPos.y && p.x < bestPos.x)))))
      ) {
        bestIdx = i;
        bestPos = p;
        bestKey = k;
        bestF = f;
        bestH = h;
      }
    }

    if (bestKey === goalKey) {
      const path: GridPos[] = [];
      let cur: GridPos | undefined = bestPos;
      while (cur) {
        path.push({ x: cur.x, y: cur.y });
        cur = cameFrom.get(tileKey(cur.x, cur.y));
      }
      path.reverse();
      return path;
    }

    open.splice(bestIdx, 1);
    openSet.delete(bestKey);
    closedSet.add(bestKey);

    const curG = gScore.get(bestKey) ?? Infinity;

    for (const dir of CARDINAL_DIRS) {
      const nx = bestPos.x + dir.x;
      const ny = bestPos.y + dir.y;
      if (!isInBounds(nx, ny)) continue;

      const nKey = tileKey(nx, ny);
      if (closedSet.has(nKey)) continue;

      const isGoal = nx === goal.x && ny === goal.y;
      const stepCost = getStepCost(grid[ny][nx], mode, isGoal, allowUnplaced, avoidOccupied);
      if (!Number.isFinite(stepCost)) continue;

      const tentativeG = curG + stepCost;
      const prevG = gScore.get(nKey) ?? Infinity;
      if (tentativeG < prevG - 1e-9) {
        cameFrom.set(nKey, bestPos);
        gScore.set(nKey, tentativeG);
        fScore.set(nKey, tentativeG + manhattan({ x: nx, y: ny }, goal) * heuristicWeight);
        if (!openSet.has(nKey)) {
          open.push({ x: nx, y: ny });
          openSet.add(nKey);
        }
      }
    }
  }

  return [];
}

/**
 * Finds a path from `start` to `goal` using deterministic A* (or straight-line for flyers).
 *
 * Convention: the returned array INCLUDES `start` at index 0 and `goal` at the final index.
 * Returns `[]` if `start`/`goal` are out of bounds or no valid path exists.
 */
export function findPath(
  grid: TileNode[][],
  start: GridPos,
  goal: GridPos,
  opts: FindPathOptions,
): GridPos[] {
  if (!isInBounds(start.x, start.y) || !isInBounds(goal.x, goal.y)) return [];
  if (sameTile(start, goal)) return [{ x: start.x, y: start.y }];

  if (opts.mode === 'enemy_flying') {
    return buildFlyingPath(start, goal);
  }

  const allowUnplaced = opts.allowUnplaced ?? true;
  const path = runAStar(grid, start, goal, opts.mode, allowUnplaced, opts.avoidOccupied);
  if (path.length > 0 || allowUnplaced) {
    return path;
  }

  // Fallback: relax allowUnplaced so units never get permanently stranded.
  return runAStar(grid, start, goal, opts.mode, true, opts.avoidOccupied);
}

/**
 * Finds the nearest lit, un-snuffed Lantern Post (targeted by Stoat Bruisers).
 */
export function findNearestLitLantern(grid: TileNode[][], from: GridPos): GridPos | null {
  let best: GridPos | null = null;
  let bestDist = Infinity;

  for (let y = 0; y < GRID_SIZE; y++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      const tile = grid[y][x];
      if (tile.tileId !== 'lantern_post' || tile.isSnuffed || !tile.isConnectedToHearth) {
        continue;
      }
      const d = gridDist(from, tile.gridPos);
      if (
        d < bestDist - 1e-9 ||
        (Math.abs(d - bestDist) <= 1e-9 &&
          best !== null &&
          (y < best.y || (y === best.y && x < best.x)))
      ) {
        bestDist = d;
        best = { x, y };
      }
    }
  }

  return best;
}

/**
 * Finds the nearest economy target for Crow Swoopers:
 * 1) undamaged `berry_patch` (not damaged this night and hp > 0)
 * 2) lit `abandoned_watermill`
 * 3) `null` (caller falls back to Hearth)
 */
export function findNearestBerryOrEconomy(
  grid: TileNode[][],
  landmarks: LandmarkNode[],
  from: GridPos,
): GridPos | null {
  let bestBerry: GridPos | null = null;
  let bestBerryDist = Infinity;

  for (let y = 0; y < GRID_SIZE; y++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      const tile = grid[y][x];
      if (tile.tileId !== 'berry_patch' || tile.wasDamagedThisNight || tile.hp <= 0) {
        continue;
      }
      const d = gridDist(from, tile.gridPos);
      if (
        d < bestBerryDist - 1e-9 ||
        (Math.abs(d - bestBerryDist) <= 1e-9 &&
          bestBerry !== null &&
          (y < bestBerry.y || (y === bestBerry.y && x < bestBerry.x)))
      ) {
        bestBerryDist = d;
        bestBerry = { x, y };
      }
    }
  }

  if (bestBerry) return bestBerry;

  let bestMill: GridPos | null = null;
  let bestMillDist = Infinity;
  for (const lm of landmarks) {
    if (lm.landmarkId !== 'abandoned_watermill' || !lm.isLit) continue;
    const d = gridDist(from, lm.gridPos);
    if (d < bestMillDist - 1e-9) {
      bestMillDist = d;
      bestMill = { x: lm.gridPos.x, y: lm.gridPos.y };
    }
  }

  return bestMill;
}

/**
 * Finds the nearest snuffed Lantern Post (used by Hare's Kindle Dash targeting).
 */
export function findNearestSnuffedLantern(grid: TileNode[][], from: GridPos): GridPos | null {
  let best: GridPos | null = null;
  let bestDist = Infinity;

  for (let y = 0; y < GRID_SIZE; y++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      const tile = grid[y][x];
      if (tile.tileId !== 'lantern_post' || !tile.isSnuffed) continue;
      const d = gridDist(from, tile.gridPos);
      if (
        d < bestDist - 1e-9 ||
        (Math.abs(d - bestDist) <= 1e-9 &&
          best !== null &&
          (y < best.y || (y === best.y && x < best.x)))
      ) {
        bestDist = d;
        best = { x, y };
      }
    }
  }

  return best;
}

/**
 * Returns true if the rounded tile `(Math.round(x), Math.round(y))` is a `bramble_hedge`
 * OR any orthogonal/diagonal neighbor around it contains a `bramble_hedge`.
 */
export function isAdjacentToBramble(grid: TileNode[][], x: number, y: number): boolean {
  const gx = Math.round(x);
  const gy = Math.round(y);
  if (isInBounds(gx, gy) && grid[gy][gx].tileId === 'bramble_hedge') return true;
  for (const dir of NEIGHBOR_8_DIRS) {
    const nx = gx + dir.x;
    const ny = gy + dir.y;
    if (!isInBounds(nx, ny)) continue;
    if (grid[ny][nx].tileId === 'bramble_hedge') return true;
  }
  return false;
}

/**
 * Returns the bramble slow factor applied to a ground raider at `(x, y)`.
 * Choke brambles orthogonally adjacent to a Timber Bridge apply 50% slow;
 * standard brambles apply BRAMBLE_SLOW_FACTOR (35%).
 */
export function getBrambleSlowAt(grid: TileNode[][], x: number, y: number): number {
  const gx = Math.round(x);
  const gy = Math.round(y);
  let foundStandard = false;

  const checkBramble = (bx: number, by: number): boolean => {
    if (!isInBounds(bx, by) || grid[by][bx].tileId !== 'bramble_hedge') return false;
    foundStandard = true;
    return CARDINAL_DIRS.some((d) => {
      const nx = bx + d.x;
      const ny = by + d.y;
      return isInBounds(nx, ny) && grid[ny][nx].tileId === 'bridge';
    });
  };

  if (checkBramble(gx, gy)) return 0.5;
  for (const dir of NEIGHBOR_8_DIRS) {
    if (checkBramble(gx + dir.x, gy + dir.y)) return 0.5;
  }
  return foundStandard ? BRAMBLE_SLOW_FACTOR : 0;
}

/**
 * Returns live adjacency/placement synergies for placing `tileId` at `pos`.
 */
export function getTileSynergies(
  grid: TileNode[][],
  landmarks: LandmarkNode[],
  pos: GridPos,
  tileId: CardTileKind,
  tetherRange: number = TETHER_RANGE,
): SynergyTag[] {
  if (!isInBounds(pos.x, pos.y)) return [];
  const tags: SynergyTag[] = [];

  if (tileId === 'berry_patch') {
    const nearWater = CARDINAL_DIRS.some((d) => {
      const nx = pos.x + d.x;
      const ny = pos.y + d.y;
      if (!isInBounds(nx, ny)) return false;
      const t = grid[ny][nx];
      return t.terrain === 'creek' || t.tileId === 'bridge';
    });
    if (nearWater) {
      tags.push({ id: 'irrigated_berry', label: '+1 Berry/day' });
    }
  } else if (tileId === 'bramble_hedge') {
    const nearBridge = CARDINAL_DIRS.some((d) => {
      const nx = pos.x + d.x;
      const ny = pos.y + d.y;
      return isInBounds(nx, ny) && grid[ny][nx].tileId === 'bridge';
    });
    if (nearBridge) {
      tags.push({ id: 'choke_bramble', label: 'Choke: 50% Slow' });
    }
  } else if (tileId === 'squirrel_belfry') {
    const nearHearth = gridDist(pos, HEARTH_POS) <= 1.5 + 1e-6;
    const nearOak = landmarks.some(
      (lm) => lm.landmarkId === 'ancient_hollow_oak' && gridDist(pos, lm.gridPos) <= 1.5 + 1e-6,
    );
    if (nearHearth || nearOak) {
      tags.push({ id: 'high_watch_belfry', label: '+0.5 Range' });
    }
  } else if (tileId === 'lantern_post') {
    const preview = previewPlacementLinks(grid, landmarks, pos, tileId, tetherRange);
    if (preview.neighborPositions.length >= 1 && preview.wouldLightLandmarks.length >= 1) {
      tags.push({ id: 'lantern_chain', label: 'Links Landmark!' });
    }
  } else if (tileId === 'bee_hive') {
    let nearBerry = false;
    for (let y = Math.max(0, pos.y - 1); y <= Math.min(GRID_SIZE - 1, pos.y + 1); y++) {
      for (let x = Math.max(0, pos.x - 1); x <= Math.min(GRID_SIZE - 1, pos.x + 1); x++) {
        if (x === pos.x && y === pos.y) continue;
        if (grid[y][x].tileId === 'berry_patch') {
          nearBerry = true;
          break;
        }
      }
      if (nearBerry) break;
    }
    if (nearBerry) {
      tags.push({ id: 'berry_beehive', label: '×2 Bees!' });
    }
  } else if (tileId === 'hearth_brazier') {
    let nearTower = false;
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const t = grid[y][x];
        if (
          (t.tileId === 'squirrel_belfry' || t.tileId === 'bee_hive') &&
          gridDist(pos, { x, y }) <= 1.6 + 1e-6
        ) {
          nearTower = true;
          break;
        }
      }
      if (nearTower) break;
    }
    if (
      !nearTower &&
      landmarks.some(
        (lm) => lm.landmarkId === 'ancient_hollow_oak' && gridDist(pos, lm.gridPos) <= 1.6 + 1e-6,
      )
    ) {
      nearTower = true;
    }
    if (nearTower) {
      tags.push({ id: 'brazier_warmth', label: '+25% Tower Rate' });
    }
  }

  return tags;
}

function isOrthogonallyAdjacentToPlaced(grid: TileNode[][], pos: GridPos): boolean {
  return CARDINAL_DIRS.some((dir) => {
    const nx = pos.x + dir.x;
    const ny = pos.y + dir.y;
    return isInBounds(nx, ny) && grid[ny][nx].placed;
  });
}

/**
 * Validates whether `cardTileId` can be placed at `pos` under expansion,
 * auto-bridge, road-protection, and snuffed-lantern relight rules.
 */
export function canPlaceTile(
  grid: TileNode[][],
  pos: GridPos,
  cardTileId: CardTileKind,
): { valid: boolean; reason?: string; willAutoBridge?: boolean } {
  if (!isInBounds(pos.x, pos.y)) {
    return { valid: false, reason: 'Out of bounds' };
  }

  const tile = grid[pos.y][pos.x];

  if (tile.landmarkId) {
    return { valid: false, reason: 'Cannot build on a landmark' };
  }
  if (tile.tileId === 'hearth') {
    return { valid: false, reason: 'Cannot replace the Hearth' };
  }
  if (tile.tileId === 'cottage') {
    return { valid: false, reason: 'Cottage occupies this tile' };
  }
  if (tile.tileId === 'bridge') {
    return { valid: false, reason: 'Bridge already spans this creek' };
  }

  // Allow repairing/relighting a snuffed Lantern Post with a Lantern Post card.
  if (tile.tileId === 'lantern_post' && tile.isSnuffed) {
    if (cardTileId === 'lantern_post') {
      return { valid: true, reason: 'Relights snuffed lantern' };
    }
    return { valid: false, reason: 'Use a Lantern Post to relight' };
  }

  if (
    tile.tileId === 'lantern_post' ||
    tile.tileId === 'squirrel_belfry' ||
    tile.tileId === 'berry_patch' ||
    tile.tileId === 'bramble_hedge' ||
    tile.tileId === 'hearth_brazier' ||
    tile.tileId === 'bee_hive'
  ) {
    return { valid: false, reason: 'Tile is already occupied' };
  }

  if (tile.tileId === 'cobble_path') {
    if (cardTileId === 'cobble_path') {
      return { valid: false, reason: 'Path already exists here' };
    }
    return { valid: true, reason: 'Replaces cobble path' };
  }

  // Auto-Bridge rule for unbridged creek tiles.
  if (tile.terrain === 'creek') {
    if (cardTileId !== 'cobble_path') {
      return { valid: false, reason: 'Requires dry ground' };
    }
    if (!tile.placed && !isOrthogonallyAdjacentToPlaced(grid, pos)) {
      return { valid: false, reason: 'Must adjoin cleared village' };
    }
    return { valid: true, willAutoBridge: true, reason: 'Auto-builds Timber Bridge' };
  }

  // Dry empty tile: must already be cleared village or orthogonally adjacent to placed tile.
  if (!tile.placed && !isOrthogonallyAdjacentToPlaced(grid, pos)) {
    return { valid: false, reason: 'Must adjoin cleared village' };
  }

  return { valid: true };
}
