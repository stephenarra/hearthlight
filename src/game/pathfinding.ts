import { CARDINAL_DIRS, GRID_SIZE, gridDist, isInBounds } from './constants';
import type { CardTileKind, GridPos, TileNode } from './types';

/**
 * Finds the nearest putOut Lantern (used by Hare's Lantern Dash targeting).
 */
export function findNearestPutOutLantern(grid: TileNode[][], from: GridPos): GridPos | null {
  let best: GridPos | null = null;
  let bestDist = Infinity;

  for (let y = 0; y < GRID_SIZE; y++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      const tile = grid[y][x];
      if (tile.tileId !== 'lantern' || !tile.isPutOut) continue;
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

function isOrthogonallyAdjacentToPlaced(grid: TileNode[][], pos: GridPos): boolean {
  return CARDINAL_DIRS.some((dir) => {
    const nx = pos.x + dir.x;
    const ny = pos.y + dir.y;
    return isInBounds(nx, ny) && grid[ny][nx].placed;
  });
}

/**
 * Validates whether `cardTileId` can be placed at `pos` under expansion,
 * auto-bridge, road-protection, and putOut-lantern relight rules.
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
  if (tile.tileId === 'fire') {
    return { valid: false, reason: "Can't cover the Fire" };
  }
  if (tile.tileId === 'bridge') {
    return { valid: false, reason: 'Bridge is already here' };
  }

  // Allow repairing/relighting a putOut Lantern with a Lantern card.
  if (tile.tileId === 'lantern' && tile.isPutOut) {
    if (cardTileId === 'lantern') {
      return { valid: true, reason: 'Relights this lantern!' };
    }
    return { valid: false, reason: 'Use a Lantern to relight' };
  }

  if (
    tile.tileId === 'lantern' ||
    tile.tileId === 'acorn_tower' ||
    tile.tileId === 'berry_patch' ||
    tile.tileId === 'beehive'
  ) {
    return { valid: false, reason: 'Something is already here' };
  }

  if (frontierMode && tile.terrain === 'creek') {
    return { valid: false, reason: 'Needs dry ground' };
  }

  if (tile.tileId === 'path') {
    if (!frontierMode && cardTileId === 'path') {
      return { valid: false, reason: 'Path is already here' };
    }
    return { valid: true, reason: 'Replaces Path' };
  }

  // Auto-Bridge rule for unbridged creek tiles.
  if (tile.terrain === 'creek') {
    if (cardTileId !== 'path') {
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
