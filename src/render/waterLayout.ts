import { CARDINAL_DIRS, GRID_SIZE, TILE_SIZE, gridToWorld } from '../game/constants';
import type { GridPos, TileNode } from '../game/types';

export interface CreekPath {
  cells: GridPos[];
  extendStart: boolean;
  extendEnd: boolean;
}

interface Pond {
  cells: GridPos[];
  x: number;
  z: number;
  radiusX: number;
  radiusZ: number;
}

const key = ({ x, y }: GridPos) => y * GRID_SIZE + x;
const isBorder = ({ x, y }: GridPos) =>
  x === 0 || y === 0 || x === GRID_SIZE - 1 || y === GRID_SIZE - 1;

export function traceWaterLayout(grid: TileNode[][]) {
  const cells = new Map<number, GridPos>();
  for (const row of grid) {
    for (const tile of row) {
      if (tile.terrain === 'creek') cells.set(key(tile.gridPos), tile.gridPos);
    }
  }

  const neighbors = new Map<GridPos, GridPos[]>();
  for (const cell of cells.values()) {
    const adjacent = CARDINAL_DIRS.flatMap(({ x, y }) => {
      const nx = cell.x + x;
      const ny = cell.y + y;
      const next = nx >= 0 && nx < GRID_SIZE ? cells.get(key({ x: nx, y: ny })) : undefined;
      return next ? [next] : [];
    });
    neighbors.set(cell, adjacent);
  }

  const paths: CreekPath[] = [];
  const ponds: Pond[] = [];
  const junctions = new Set<GridPos>();
  const unassigned = new Set(cells.values());
  for (const first of unassigned) {
    const component = [first];
    unassigned.delete(first);
    for (const cell of component) {
      for (const next of neighbors.get(cell)!) {
        if (unassigned.delete(next)) component.push(next);
      }
    }

    const xs = component.map(({ x }) => x);
    const ys = component.map(({ y }) => y);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const width = maxX - minX + 1;
    const height = maxY - minY + 1;
    // The compact inland pools occupy filled rectangles of creek tiles.
    if (width > 1 && height > 1 && width * height === component.length && !component.some(isBorder)) {
      ponds.push({
        cells: component,
        ...gridToWorld((minX + maxX) / 2, (minY + maxY) / 2),
        radiusX: width * TILE_SIZE * 0.5,
        radiusZ: height * TILE_SIZE * 0.5,
      });
      continue;
    }

    const endpoints = component.filter((cell) => neighbors.get(cell)!.length <= 1);
    for (const cell of component) {
      if (neighbors.get(cell)!.length > 2) junctions.add(cell);
    }
    const remaining = new Map(component.map((cell) => [cell, new Set(neighbors.get(cell)!)]));
    let start = endpoints.find(isBorder) ?? endpoints[0] ?? first;
    // Consume edges in both directions so a branch can share a junction with the main ribbon.
    while (true) {
      const ordered = [start];
      let current = start;
      while (remaining.get(current)!.size > 0) {
        const next = remaining.get(current)!.values().next().value!;
        remaining.get(current)!.delete(next);
        remaining.get(next)!.delete(current);
        ordered.push(next);
        current = next;
      }
      paths.push({
        cells: ordered,
        extendStart: endpoints.includes(start),
        extendEnd: endpoints.includes(current),
      });
      const branch = component.find((cell) => remaining.get(cell)!.size > 0);
      if (!branch) break;
      start = branch;
    }
  }
  return { paths, ponds, junctions };
}
