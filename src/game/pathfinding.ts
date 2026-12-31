import { CARDINAL_DIRS, isInBounds } from './constants';
import type { CardTileKind, GridPos, TileNode } from './types';

function isOrthogonallyAdjacentToPlaced(grid: TileNode[][], pos: GridPos): boolean {
  return CARDINAL_DIRS.some((dir) => {
    const nx = pos.x + dir.x;
    const ny = pos.y + dir.y;
    return isInBounds(nx, ny) && grid[ny][nx].placed;
  });
}

/**
 * Validates whether `cardTileId` can be placed at `pos` under expansion,
 * auto-bridge, and road-protection rules.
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

  if (
    tile.tileId === 'lantern' ||
    tile.tileId === 'acorn_tower' ||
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
