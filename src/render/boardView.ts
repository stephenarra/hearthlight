import * as THREE from 'three';
import { GRID_SIZE, TILE_SIZE, gridToWorld } from '../game/constants';
import type { GridPos, TileNode, WavePlan } from '../game/types';

/** How far past the path tip a wave badge may travel, in tiles.
 * Far enough to clear the arch, short enough that every path reads the same. */
export const PATH_BADGE_LEAD_TILES = 2;

export interface PathBadgeProjection {
  edgePos: GridPos;
  normal: THREE.Vector3;
  blocked: boolean;
  reachedEdge: boolean;
  steps: number;
}

export interface PathBadgeAnchor {
  pos: GridPos;
  normal: THREE.Vector3;
  offset: number;
  blocked: boolean;
  onSpawnTile: boolean;
}

function isImpassableBadgeTile(tile: TileNode | undefined): boolean {
  return Boolean(tile && (tile.terrain === 'creek' || tile.isCliff));
}

function isDryBadgeTile(grid: TileNode[][] | undefined, pos: GridPos): boolean {
  if (!grid) return true;
  if (pos.x < 0 || pos.y < 0 || pos.x >= GRID_SIZE || pos.y >= GRID_SIZE) return true;
  return !isImpassableBadgeTile(grid[pos.y]?.[pos.x]);
}

/** Distance past `edgePos` (in grid tiles) where the wave badge sits.
 * Edge badges sit just outside the map border; inland and river-stopped
 * badges stay on the dry tile they reached. */
export function getPathBadgeOffset(projection: PathBadgeProjection): number {
  if (projection.reachedEdge) return 0.36;
  return 0;
}

/** Ray-project a path tip along `(dx, dy)` toward the outer map border,
 * stopping before any creek or cliff tile so badges never sit across a river.
 * Also stops after a short shared lead so badges stay a similar distance
 * from every pathhead. */
export function projectPathToMapEdge(
  pos: GridPos,
  dx: number,
  dy: number,
  grid?: TileNode[][],
): PathBadgeProjection {
  const max = GRID_SIZE - 1;
  const tx = dx > 0.01 ? (max - pos.x) / dx : dx < -0.01 ? -pos.x / dx : Infinity;
  const ty = dy > 0.01 ? (max - pos.y) / dy : dy < -0.01 ? -pos.y / dy : Infinity;
  const t = Math.min(tx, ty);
  if (!Number.isFinite(t) || t <= 0) {
    const dN = pos.y;
    const dS = max - pos.y;
    const dW = pos.x;
    const dE = max - pos.x;
    const m = Math.min(dN, dS, dW, dE);
    if (m === dW) return { edgePos: { x: 0, y: pos.y }, normal: new THREE.Vector3(-1, 0, 0), blocked: false, reachedEdge: true, steps: 0 };
    if (m === dE) return { edgePos: { x: max, y: pos.y }, normal: new THREE.Vector3(1, 0, 0), blocked: false, reachedEdge: true, steps: 0 };
    if (m === dN) return { edgePos: { x: pos.x, y: 0 }, normal: new THREE.Vector3(0, 0, -1), blocked: false, reachedEdge: true, steps: 0 };
    return { edgePos: { x: pos.x, y: max }, normal: new THREE.Vector3(0, 0, 1), blocked: false, reachedEdge: true, steps: 0 };
  }
  const ex = Math.max(0, Math.min(max, pos.x + dx * t));
  const ey = Math.max(0, Math.min(max, pos.y + dy * t));
  const normal = tx <= ty
    ? new THREE.Vector3(dx > 0 ? 1 : -1, 0, 0)
    : new THREE.Vector3(0, 0, dy > 0 ? 1 : -1);
  const edgeSteps = Math.round(Math.hypot(ex - pos.x, ey - pos.y));

  if (!grid) {
    const steps = Math.min(PATH_BADGE_LEAD_TILES, edgeSteps);
    if (steps >= edgeSteps) {
      return { edgePos: { x: ex, y: ey }, normal, blocked: false, reachedEdge: true, steps: edgeSteps };
    }
    const scale = edgeSteps > 0 ? steps / edgeSteps : 0;
    return {
      edgePos: { x: Math.round(pos.x + (ex - pos.x) * scale), y: Math.round(pos.y + (ey - pos.y) * scale) },
      normal,
      blocked: false,
      reachedEdge: false,
      steps,
    };
  }

  const totalDist = Math.hypot(ex - pos.x, ey - pos.y);
  const ux = totalDist > 1e-6 ? (ex - pos.x) / totalDist : 0;
  const uy = totalDist > 1e-6 ? (ey - pos.y) / totalDist : 0;
  const stepDist = 0.25;
  let lastClear: GridPos = { x: pos.x, y: pos.y };
  let lastClearKey = `${pos.x},${pos.y}`;
  let steps = 0;

  for (let d = stepDist; d <= totalDist + 1e-6; d += stepDist) {
    const clamped = Math.min(d, totalDist);
    const gx = Math.max(0, Math.min(max, Math.round(pos.x + ux * clamped)));
    const gy = Math.max(0, Math.min(max, Math.round(pos.y + uy * clamped)));
    const key = `${gx},${gy}`;
    if (key === lastClearKey) continue;
    const tile = grid[gy]?.[gx];
    if (isImpassableBadgeTile(tile)) {
      const blockedNormal =
        Math.abs(gx - lastClear.x) >= Math.abs(gy - lastClear.y) && gx !== lastClear.x
          ? new THREE.Vector3(gx > lastClear.x ? 1 : -1, 0, 0)
          : new THREE.Vector3(0, 0, gy > lastClear.y ? 1 : -1);
      return { edgePos: lastClear, normal: blockedNormal, blocked: true, reachedEdge: false, steps };
    }
    lastClear = { x: gx, y: gy };
    lastClearKey = key;
    steps++;
    if (steps >= PATH_BADGE_LEAD_TILES && (gx !== Math.round(ex) || gy !== Math.round(ey))) {
      return { edgePos: lastClear, normal, blocked: false, reachedEdge: false, steps };
    }
  }

  return { edgePos: { x: ex, y: ey }, normal, blocked: false, reachedEdge: true, steps };
}

/** Final badge tile for a path tip: short outward lead, never across water,
 * and a dry sideways step when the river sits immediately ahead. */
export function resolvePathBadgeAnchor(
  pos: GridPos,
  dx: number,
  dy: number,
  grid?: TileNode[][],
): PathBadgeAnchor {
  const projection = projectPathToMapEdge(pos, dx, dy, grid);
  if (projection.blocked && projection.steps === 0) {
    const tangentX = Math.abs(projection.normal.x) >= Math.abs(projection.normal.z) ? 0 : 1;
    const tangentY = tangentX === 0 ? 1 : 0;
    for (const sign of [1, -1]) {
      const side = { x: pos.x + tangentX * sign, y: pos.y + tangentY * sign };
      if (isDryBadgeTile(grid, side) && side.x >= 0 && side.y >= 0 && side.x < GRID_SIZE && side.y < GRID_SIZE) {
        return {
          pos: side,
          normal: projection.normal,
          offset: 0,
          blocked: true,
          onSpawnTile: false,
        };
      }
    }
    return {
      pos,
      normal: projection.normal,
      offset: 0.24,
      blocked: true,
      onSpawnTile: true,
    };
  }
  return {
    pos: projection.edgePos,
    normal: projection.normal,
    offset: getPathBadgeOffset(projection),
    blocked: projection.blocked,
    onSpawnTile: projection.edgePos.x === pos.x && projection.edgePos.y === pos.y,
  };
}

export function getBoardViewport(width: number, height: number, root?: ParentNode) {
  const tray = root?.querySelector('.hud-day-dock')?.getBoundingClientRect();
  const night = root?.querySelector('.hud-night-bar')?.getBoundingClientRect();
  const header = root?.querySelector('.hud-top-bar')?.getBoundingClientRect();
  const landscape = width > height && height <= 520 && !night;
  const side = Math.min(22, width * 0.025);
  const bottom = night ? height - night.top + 8 : tray ? height - tray.top + 18 : 167;
  return {
    top: Math.min(height * 0.32, (header?.bottom || (landscape ? 50 : 78)) + 6),
    bottom: landscape ? 12 : Math.min(height * 0.56, bottom),
    left: side,
    right: landscape ? (tray ? width - tray.left + 6 : Math.min(width * 0.42, 232)) : side,
  };
}

/** Keep the whole playable clearing, approaching groups and their labels in view.
 * The painted page outside this footprint is still reachable by zooming out. */
export function getBoardBounds(grid: TileNode[][], wave: WavePlan, canBuild: (pos: GridPos) => boolean) {
  const points: THREE.Vector3[] = [];
  function include(pos: GridPos, radius: number, height: number) {
    const { x, z } = gridToWorld(pos.x, pos.y);
    for (const dx of [-radius, radius]) {
      for (const dz of [-radius, radius]) {
        points.push(new THREE.Vector3(x + dx, 0, z + dz), new THREE.Vector3(x + dx, height, z + dz));
      }
    }
  }
  for (const row of grid) for (const tile of row) {
    if (tile.placed && !tile.landmarkId || tile.isConnectedToFire) {
      include(tile.gridPos, TILE_SIZE * 0.92, 1.55);
    } else if (!tile.isCliff && canBuild(tile.gridPos)) {
      include(tile.gridPos, TILE_SIZE * 0.76, 0.55);
    }
  }
  for (const group of wave.groups) {
    const kinds = Object.values(group.enemyCounts).filter(count => count > 0).length;
    include(group.spawnTile, TILE_SIZE * (1.02 + 0.36 * kinds), 1.58);
    // Keep edge-projected ground-wave badges in frame too.
    const refPath = Object.entries(group.previewPaths).find(([k, pts]) => k !== 'crow' && pts && pts.length >= 2)?.[1];
    if (refPath) {
      const anchor = resolvePathBadgeAnchor(
        group.spawnTile,
        refPath[0].x - refPath[1].x,
        refPath[0].y - refPath[1].y,
        grid,
      );
      include(
        { x: anchor.pos.x + anchor.normal.x * anchor.offset, y: anchor.pos.y + anchor.normal.z * anchor.offset },
        TILE_SIZE * (0.88 + 0.32 * kinds),
        1.58,
      );
    }
  }
  return points;
}

export function fitBoard(
  points: THREE.Vector3[],
  direction: THREE.Vector3,
  fov: number,
  width: number,
  height: number,
  viewport: ReturnType<typeof getBoardViewport>,
) {
  const right = new THREE.Vector3().crossVectors(THREE.Object3D.DEFAULT_UP, direction).normalize();
  const up = new THREE.Vector3().crossVectors(direction, right).normalize();
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const point of points) {
    const x = point.dot(right), y = point.dot(up);
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  const centerX = (minX + maxX) * 0.5, centerY = (minY + maxY) * 0.5;
  const target = right.clone().multiplyScalar(centerX).addScaledVector(up, centerY);
  const tan = Math.tan(THREE.MathUtils.degToRad(fov * 0.5));
  const fitX = tan * Math.max(1, width - viewport.left - viewport.right) / height;
  const fitY = tan * Math.max(1, height - viewport.top - viewport.bottom) / height;
  let distance = 0;
  for (const point of points) {
    const x = Math.abs(point.dot(right) - centerX);
    const y = Math.abs(point.dot(up) - centerY);
    distance = Math.max(distance, point.dot(direction) + Math.max(x / fitX, y / fitY));
  }
  return { distance, target, viewShiftX: (viewport.right - viewport.left) * 0.5, viewShiftY: (viewport.bottom - viewport.top) * 0.5 };
}
