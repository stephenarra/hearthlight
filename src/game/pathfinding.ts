import {
  CARDINAL_DIRS,
  GRID_SIZE,
  HEARTH_POS,
  HIGH_GROUND_ELEVATION,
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
    if (!isGoal && tile.isCliff) return Infinity;
    if (!isGoal && tile.terrain === 'creek' && tile.tileId !== 'bridge') return Infinity;
    if (!isGoal && tile.tileId === 'cottage') {
      return Infinity;
    }
    if (tile.landmarkId && tile.landmarkId !== 'wild_blackberry_thicket') {
      baseCost = 8.5; // steer ground routes around solid landmark buildings
    } else if (tile.tileId === 'cobble_path' || tile.tileId === 'bridge' || tile.tileId === 'hearth') {
      baseCost = 1.0;
    } else if (tile.placed && tile.tileId === 'empty') {
      baseCost = 2.0; // cleared village ground
    } else if (tile.placed) {
      baseCost = 4.0; // steer around player towers, lanterns, and patches when open lanes exist
    } else {
      baseCost = 3.0; // rough woodland
    }
  } else if (mode === 'otter') {
    if (!isGoal && (tile.tileId === 'cottage' || tile.isCliff)) return Infinity;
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
    if (!isGoal && (tile.tileId === 'cottage' || tile.isCliff)) return Infinity;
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

const GRID_CELLS = GRID_SIZE * GRID_SIZE;
const astarG = new Float64Array(GRID_CELLS);
const astarF = new Float64Array(GRID_CELLS);
const astarCameFrom = new Int16Array(GRID_CELLS);
const astarClosed = new Int32Array(GRID_CELLS);
const astarOpen = new Int32Array(GRID_CELLS);
const astarOpenList: number[] = [];
let astarStamp = 0;

function runAStar(
  grid: TileNode[][],
  start: GridPos,
  goal: GridPos,
  mode: PathMode,
  allowUnplaced: boolean,
  avoidOccupied?: Set<string>,
): GridPos[] {
  const heuristicWeight = mode === 'otter' ? 0.65 : 1.0;
  const startId = start.y * GRID_SIZE + start.x;
  const goalId = goal.y * GRID_SIZE + goal.x;
  const gx = goal.x;
  const gy = goal.y;

  // Bump generation stamp to avoid clearing typed arrays every call
  astarStamp = (astarStamp + 1) | 0;
  if (astarStamp <= 0) {
    astarStamp = 1;
    astarClosed.fill(0);
    astarOpen.fill(0);
  }
  const stamp = astarStamp;

  astarOpenList.length = 0;
  astarOpenList.push(startId);
  astarOpen[startId] = stamp;
  astarG[startId] = 0;
  astarF[startId] = (Math.abs(start.x - gx) + Math.abs(start.y - gy)) * heuristicWeight;
  astarCameFrom[startId] = -1;

  while (astarOpenList.length > 0) {
    // Deterministic lowest-f tie-breaking: f -> h -> y -> x.
    let bestIdx = 0;
    let bestId = astarOpenList[0];
    let bestX = bestId % GRID_SIZE;
    let bestY = (bestId - bestX) / GRID_SIZE;
    let bestF = astarF[bestId];
    let bestH = (Math.abs(bestX - gx) + Math.abs(bestY - gy)) * heuristicWeight;

    for (let i = 1; i < astarOpenList.length; i++) {
      const id = astarOpenList[i];
      const f = astarF[id];
      if (f > bestF + 1e-9) continue;
      const x = id % GRID_SIZE;
      const y = (id - x) / GRID_SIZE;
      const h = (Math.abs(x - gx) + Math.abs(y - gy)) * heuristicWeight;
      if (
        f < bestF - 1e-9 ||
        (Math.abs(f - bestF) <= 1e-9 &&
          (h < bestH - 1e-9 ||
            (Math.abs(h - bestH) <= 1e-9 &&
              (y < bestY || (y === bestY && x < bestX)))))
      ) {
        bestIdx = i;
        bestId = id;
        bestX = x;
        bestY = y;
        bestF = f;
        bestH = h;
      }
    }

    if (bestId === goalId) {
      const path: GridPos[] = [];
      let cur = bestId;
      while (cur !== -1) {
        const cx = cur % GRID_SIZE;
        const cy = (cur - cx) / GRID_SIZE;
        path.push({ x: cx, y: cy });
        cur = astarCameFrom[cur];
      }
      path.reverse();
      return path;
    }

    // Swap-pop removal (order in openList does not affect deterministic selection)
    const lastIdx = astarOpenList.length - 1;
    if (bestIdx !== lastIdx) {
      astarOpenList[bestIdx] = astarOpenList[lastIdx];
    }
    astarOpenList.length = lastIdx;
    astarOpen[bestId] = 0;
    astarClosed[bestId] = stamp;

    const curG = astarG[bestId];

    for (let d = 0; d < 4; d++) {
      const dir = CARDINAL_DIRS[d];
      const nx = bestX + dir.x;
      const ny = bestY + dir.y;
      if (nx < 0 || ny < 0 || nx >= GRID_SIZE || ny >= GRID_SIZE) continue;

      const nId = ny * GRID_SIZE + nx;
      if (astarClosed[nId] === stamp) continue;

      const isGoal = nId === goalId;
      const stepCost = getStepCost(grid[ny][nx], mode, isGoal, allowUnplaced, avoidOccupied);
      if (!Number.isFinite(stepCost)) continue;

      const tentativeG = curG + stepCost;
      const inOpen = astarOpen[nId] === stamp;
      const prevG = inOpen ? astarG[nId] : Infinity;
      if (tentativeG < prevG - 1e-9) {
        astarCameFrom[nId] = bestId;
        astarG[nId] = tentativeG;
        astarF[nId] = tentativeG + (Math.abs(nx - gx) + Math.abs(ny - gy)) * heuristicWeight;
        if (!inOpen) {
          astarOpenList.push(nId);
          astarOpen[nId] = stamp;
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
 * 2) `null` (caller falls back to Hearth)
 */
export function findNearestBerryOrEconomy(
  grid: TileNode[][],
  _landmarks: LandmarkNode[],
  from: GridPos,
  includeDamaged = false,
): GridPos | null {
  let bestBerry: GridPos | null = null;
  let bestBerryDist = Infinity;

  for (let y = 0; y < GRID_SIZE; y++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      const tile = grid[y][x];
      if (tile.tileId !== 'berry_patch' || (!includeDamaged && tile.wasDamagedThisNight) || tile.hp <= 0) {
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

  return bestBerry;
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
      tags.push({ id: 'irrigated_berry', label: '+1 Berry · Creek' });
    }
  } else if (tileId === 'squirrel_belfry') {
    const onHighGround = (grid[pos.y]?.[pos.x]?.elevation ?? 0) >= HIGH_GROUND_ELEVATION;
    const nearOak = landmarks.some(
      (lm) => lm.landmarkId === 'ancient_hollow_oak' && gridDist(pos, lm.gridPos) <= 1.5 + 1e-6,
    );
    if (onHighGround || nearOak) {
      tags.push({ id: 'high_watch_belfry', label: 'High ground or Oak: shoots farther!' });
    }
  } else if (tileId === 'lantern_post') {
    const preview = previewPlacementLinks(grid, landmarks, pos, tileId, tetherRange);
    if (preview.neighborPositions.length >= 1 && preview.wouldLightLandmarks.length >= 1) {
      tags.push({ id: 'lantern_chain', label: 'Lights Landmark!' });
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
      tags.push({ id: 'berry_beehive', label: 'Next to berries: 2 stings!' });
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
  frontierMode = false,
): { valid: boolean; reason?: string; willAutoBridge?: boolean } {
  if (!isInBounds(pos.x, pos.y)) {
    return { valid: false, reason: 'Out of bounds' };
  }

  const tile = grid[pos.y][pos.x];

  if (tile.landmarkId) {
    return { valid: false, reason: "Can't build on a Landmark" };
  }
  if (tile.isCliff) {
    return { valid: false, reason: 'Rocky cliff' };
  }
  if (tile.tileId === 'hearth') {
    return { valid: false, reason: "Can't cover the Hearth" };
  }
  if (tile.tileId === 'cottage') {
    return { valid: false, reason: 'A cottage is here' };
  }
  if (tile.tileId === 'bridge') {
    return { valid: false, reason: 'Bridge is already here' };
  }

  // Allow repairing/relighting a snuffed Lantern Post with a Lantern Post card.
  if (tile.tileId === 'lantern_post' && tile.isSnuffed) {
    if (cardTileId === 'lantern_post') {
      return { valid: true, reason: 'Relights this lantern!' };
    }
    return { valid: false, reason: 'Use a Lantern Post to relight' };
  }

  if (
    tile.tileId === 'lantern_post' ||
    tile.tileId === 'squirrel_belfry' ||
    tile.tileId === 'berry_patch' ||
    tile.tileId === 'bee_hive'
  ) {
    return { valid: false, reason: 'Something is already here' };
  }

  if (frontierMode && tile.terrain === 'creek') {
    return { valid: false, reason: 'Needs dry ground' };
  }

  if (tile.tileId === 'cobble_path') {
    if (!frontierMode && cardTileId === 'cobble_path') {
      return { valid: false, reason: 'Path is already here' };
    }
    return { valid: true, reason: 'Replaces Stone Path' };
  }

  // Auto-Bridge rule for unbridged creek tiles.
  if (tile.terrain === 'creek') {
    if (cardTileId !== 'cobble_path') {
      return { valid: false, reason: 'Needs dry ground (or use Path)' };
    }
    if (!tile.placed && !isOrthogonallyAdjacentToPlaced(grid, pos)) {
      return { valid: false, reason: 'Place next to your village' };
    }
    return { valid: true, willAutoBridge: true, reason: 'Builds a Bridge!' };
  }

  // Dry empty tile: must already be cleared village or orthogonally adjacent to placed tile.
  if (!tile.placed && !isOrthogonallyAdjacentToPlaced(grid, pos)) {
    return { valid: false, reason: 'Place next to your village' };
  }

  return { valid: true };
}
