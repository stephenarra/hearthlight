import * as THREE from 'three';
import { GRID_SIZE, TILE_SIZE, gridToWorld } from '../game/constants';
import type { EnemyKind, GridPos, TileNode } from '../game/types';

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
  const tip = root?.querySelector('.hud-tip')?.getBoundingClientRect();
  const night = (root?.querySelector('.hud-night-bar') ?? root?.querySelector('.hud-inspect-bar'))?.getBoundingClientRect();
  const header = root?.querySelector('.hud-top-bar')?.getBoundingClientRect();
  const landscape = width > height && height <= 520 && !night;
  const side = Math.min(22, width * 0.025);
  const bottom = night ? height - night.top + 8 : tray ? height - Math.min(tray.top, landscape ? Infinity : tip?.top ?? Infinity) + 18 : 167;
  return {
    top: Math.min(height * 0.32, (header?.bottom || (landscape ? 50 : 78)) + 6),
    bottom: landscape ? 12 : Math.min(height * 0.56, bottom),
    left: side,
    right: landscape ? (tray ? width - tray.left + 6 : Math.min(width * 0.42, 232)) : side,
  };
}

function addFootprint(points: THREE.Vector3[], pos: GridPos, radius: number, height: number) {
  const { x, z } = gridToWorld(pos.x, pos.y);
  for (const dx of [-radius, radius]) {
    for (const dz of [-radius, radius]) {
      points.push(new THREE.Vector3(x + dx, 0, z + dz), new THREE.Vector3(x + dx, height, z + dz));
    }
  }
}

/** What the default framing must show: the lit clearing, legal spots, and the
 * entrance raiders use. */
export function getBoardBounds(
  grid: TileNode[][],
  canBuild: (pos: GridPos) => boolean,
  pathheads: readonly { tiles: GridPos[] }[] = [],
  /** Trim the border and leave out ground nothing stands on yet. */
  close = false,
) {
  const edge = TILE_SIZE * (close ? 0.4 : 0.92);
  const points: THREE.Vector3[] = [];
  for (const row of grid) for (const tile of row) {
    if (tile.isConnectedToFire || tile.placed) {
      addFootprint(points, tile.gridPos, edge, 1.55);
    } else if (!tile.isCliff && canBuild(tile.gridPos)) {
      addFootprint(points, tile.gridPos, TILE_SIZE * 0.76, 0.55);
    }
  }
  // Ground worth steering for, as far as the path could go in the next few days.
  const fire = grid.flat().find((t) => t.tileId === 'fire')?.gridPos;
  if (fire && !close) for (const { isCliff, isBramble, gridPos: p } of grid.flat()) {
    if ((isCliff || isBramble) && Math.hypot(p.x - fire.x, p.y - fire.y) <= 5) addFootprint(points, p, TILE_SIZE * 0.76, 0.55);
  }
  for (const head of pathheads) {
    // Wide enough for the words that hang over the entrance
    if (head.tiles[0]) addFootprint(points, head.tiles[0], close ? TILE_SIZE * 1.5 : edge, 1.55);
  }

  return points;
}

/** Every tile plus the badges that stand just outside the border. */
export function getMapBounds() {
  const points: THREE.Vector3[] = [];
  for (const x of [0, GRID_SIZE - 1]) {
    for (const y of [0, GRID_SIZE - 1]) addFootprint(points, { x, y }, TILE_SIZE * 1.6, 1.6);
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

/** Height of the plane the camera target slides on. */
export const GROUND_Y = 0.12;
/** Closest zoom: a tile is about this wide on screen. */
export const MAX_TILE_PX = 120;
/** Default framing never shows tiles smaller than this. */
export const DESKTOP_MIN_TILE_PX = 52;

export interface BoardCamera { x: number; z: number; distance: number }

/** Screen width of a tile's x edge at the camera target. */
export function getTilePixels(distance: number, direction: THREE.Vector3, fov: number, height: number) {
  const across = Math.sqrt(Math.max(0, 1 - direction.x * direction.x));
  return TILE_SIZE * across * height / (2 * distance * Math.tan(THREE.MathUtils.degToRad(fov * 0.5)));
}

export function getDistanceForTilePixels(pixels: number, direction: THREE.Vector3, fov: number, height: number) {
  return getTilePixels(1, direction, fov, height) / pixels;
}

/** Restate a fit as a target on the ground; the picture is unchanged. */
export function toGroundCamera(fit: { target: THREE.Vector3; distance: number }, direction: THREE.Vector3): BoardCamera {
  const slide = (fit.target.y - GROUND_Y) / direction.y;
  return {
    x: fit.target.x - direction.x * slide,
    z: fit.target.z - direction.z * slide,
    distance: fit.distance + slide,
  };
}

/** How small a tile may get before the view moves in and lets the edges go. Phones show about
 * 8 tiles across the free room: big enough to tap, and the path's next spots still fit. Nights
 * show a little more, so raiders are seen coming. */
export function getMinTilePixels(width: number, height: number, viewport: ReturnType<typeof getBoardViewport>, planning: boolean) {
  if (Math.min(width, height) > 520) return DESKTOP_MIN_TILE_PX;
  return Math.min(width - viewport.left - viewport.right, height) / (planning ? 8 : 9);
}

/** The opening view: everything that matters, but never too small to play. */
export function getDefaultCamera(
  fit: BoardCamera,
  direction: THREE.Vector3,
  fov: number,
  height: number,
  minTilePixels: number,
): BoardCamera {
  const closest = getDistanceForTilePixels(minTilePixels, direction, fov, height);
  if (fit.distance <= closest) return fit;
  return { x: fit.x, z: fit.z, distance: closest };
}

/** Slide the view just far enough to show `points`, without zooming. For small
 * screens, where the whole village does not fit but the spots to press must. */
export function showPoints(
  view: BoardCamera,
  points: THREE.Vector3[],
  direction: THREE.Vector3,
  fov: number,
  width: number,
  height: number,
  viewport: ReturnType<typeof getBoardViewport>,
): BoardCamera {
  if (!points.length) return view;
  const right = new THREE.Vector3().crossVectors(THREE.Object3D.DEFAULT_UP, direction).normalize();
  const up = new THREE.Vector3().crossVectors(direction, right).normalize();
  const target = new THREE.Vector3(view.x, GROUND_Y, view.z);
  const unitsPerPixel = 2 * view.distance * Math.tan(THREE.MathUtils.degToRad(fov * 0.5)) / height;
  const slide = (axis: THREE.Vector3, free: number) => {
    const along = points.map(p => p.dot(axis) - target.dot(axis));
    const low = Math.min(...along), high = Math.max(...along), half = Math.max(1, free) * unitsPerPixel * 0.5;
    if (high - low > 2 * half) return (low + high) / 2;
    return high > half ? high - half : low < -half ? low + half : 0;
  };
  target.addScaledVector(right, slide(right, width - viewport.left - viewport.right))
    .addScaledVector(up, slide(up, height - viewport.top - viewport.bottom));
  return { ...toGroundCamera({ target, distance: view.distance }, direction), distance: view.distance };
}

/** Keep the zoom in range and the target on the map, so every edge is reachable. */
export function clampCamera(camera: BoardCamera, minDistance: number, maxDistance: number): BoardCamera {
  const reach = GRID_SIZE * TILE_SIZE / 2 + 1.5;
  const clamp = THREE.MathUtils.clamp;
  return {
    x: clamp(camera.x, -reach, reach),
    z: clamp(camera.z, -reach, reach),
    distance: clamp(camera.distance, minDistance, maxDistance),
  };
}

/** Multiplier on camera distance. Proportional to the scroll, so trackpads are
 * smooth; a trackpad pinch arrives as a small ctrl+wheel. */
export function getWheelZoomFactor(deltaY: number, deltaMode = 0, ctrlKey = false) {
  const pixels = deltaY * (deltaMode === 1 ? 16 : deltaMode === 2 ? 400 : 1);
  return Math.exp(THREE.MathUtils.clamp(pixels, -200, 200) * (ctrlKey ? 0.01 : 0.0016));
}

export interface EdgeArrow {
  x: number;
  y: number;
  /** Degrees clockwise from pointing right. */
  angle: number;
  enemies: { kind: EnemyKind; count: number }[];
  /** World spot to centre on when pressed. */
  worldX: number;
  worldZ: number;
}

export interface ScreenFigure { kind: EnemyKind; count: number; x: number; y: number; worldX: number; worldZ: number }

export interface Box { left: number; top: number; right: number; bottom: number }

const ARROW_HEIGHT = 40;
const MAX_ARROWS = 4;

/** Rough drawn size of a marker; matches .board-arrow in GameHud.css. */
export function getArrowWidth(kinds: number, compact: boolean) {
  return compact ? 24 + 38 * kinds : 36 + 52 * kinds;
}

/** Arrows on the border of the free area for raiders whose badge is outside it.
 * Markers that would collide are merged, and none sits on the zoom buttons. */
export function getEdgeArrows(figures: ScreenFigure[], area: Box, compact = false, blocked?: Box): EdgeArrow[] {
  const cx = (area.left + area.right) / 2;
  const cy = (area.top + area.bottom) / 2;
  const clamp = THREE.MathUtils.clamp;
  function place(arrow: EdgeArrow, screenX: number, screenY: number) {
    const width = getArrowWidth(arrow.enemies.length, compact);
    const dx = screenX - cx;
    const dy = screenY - cy;
    const halfW = Math.max(1, (area.right - area.left - width) / 2);
    const halfH = Math.max(1, (area.bottom - area.top - ARROW_HEIGHT) / 2);
    const scale = Math.min(halfW / Math.max(1e-6, Math.abs(dx)), halfH / Math.max(1e-6, Math.abs(dy)));
    let x = cx + dx * scale;
    const y = cy + dy * scale;
    if (blocked && x + width / 2 > blocked.left && x - width / 2 < blocked.right &&
      y + ARROW_HEIGHT / 2 > blocked.top && y - ARROW_HEIGHT / 2 < blocked.bottom) {
      x = blocked.left > cx ? blocked.left - width / 2 - 4 : blocked.right + width / 2 + 4;
    }
    arrow.x = Math.round(clamp(x, area.left, area.right));
    arrow.y = Math.round(y);
    arrow.angle = Math.round(Math.atan2(dy, dx) * 180 / Math.PI);
  }
  const marks = figures
    .filter(f => f.x < area.left || f.x > area.right || f.y < area.top || f.y > area.bottom)
    .map(f => {
      const arrow: EdgeArrow = { x: 0, y: 0, angle: 0, enemies: [{ kind: f.kind, count: f.count }], worldX: f.worldX, worldZ: f.worldZ };
      place(arrow, f.x, f.y);
      return { arrow, x: f.x, y: f.y };
    });
  function merge(i: number, j: number) {
    const a = marks[i].arrow;
    for (const enemy of marks[j].arrow.enemies) {
      const same = a.enemies.find(e => e.kind === enemy.kind);
      if (same) same.count += enemy.count;
      else a.enemies.push({ ...enemy });
    }
    marks.splice(j, 1);
    place(a, marks[i].x, marks[i].y);
  }
  function mergeColliding() {
    for (let i = 0; i < marks.length; i++) {
      for (let j = i + 1; j < marks.length; j++) {
        const a = marks[i].arrow, b = marks[j].arrow;
        const reach = (getArrowWidth(a.enemies.length, compact) + getArrowWidth(b.enemies.length, compact)) / 2;
        if (Math.abs(a.x - b.x) >= reach + 4 || Math.abs(a.y - b.y) >= ARROW_HEIGHT + 4) continue;
        merge(i, j);
        // The wider marker may now touch an earlier one, so start over.
        i = -1;
        break;
      }
    }
  }
  mergeColliding();
  // Too many to read: join the two that point most nearly the same way.
  while (marks.length > MAX_ARROWS) {
    let best = [0, 1], closest = Infinity;
    for (let i = 0; i < marks.length; i++) {
      for (let j = i + 1; j < marks.length; j++) {
        const gap = Math.abs((marks[i].arrow.angle - marks[j].arrow.angle + 540) % 360 - 180);
        if (gap < closest) { closest = gap; best = [i, j]; }
      }
    }
    merge(best[0], best[1]);
    mergeColliding();
  }
  return marks.map(m => m.arrow);
}

export interface BoardControls {
  zoomIn(): void;
  zoomOut(): void;
  focus(worldX: number, worldZ: number): void;
}

export interface RelicMarker {
  kind: 'ember' | 'root';
  x: number;
  y: number;
  /** Degrees clockwise from pointing right. */
  angle: number;
  worldX: number;
  worldZ: number;
}

export type HudFocus = 'boss_lights' | 'relics' | 'bees' | null;

/** Link between the 3D board and the map buttons drawn by the HUD. */
let arrows: EdgeArrow[] = [];
let arrowKey = '[]';
let relics: RelicMarker[] = [];
let relicKey = '[]';
let moved = false;
let hudFocus: HudFocus = null;
let relicPulseUntil = 0;
const listeners = new Set<() => void>();
export const boardUi = {
  controls: null as BoardControls | null,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  },
  getArrows: () => arrows,
  getRelics: () => relics,
  /** The player has moved or zoomed the map away from the automatic framing. */
  getMoved: () => moved,
  getHudFocus: () => hudFocus,
  setHudFocus(next: HudFocus) {
    hudFocus = next;
  },
  getRelicPulseUntil: () => relicPulseUntil,
  pulseRelics(ms = 2200) {
    relicPulseUntil = Math.max(relicPulseUntil, performance.now() + ms);
  },
  setMoved(next: boolean) {
    if (next === moved) return;
    moved = next;
    listeners.forEach(listener => listener());
  },
  setArrows(next: EdgeArrow[]) {
    const key = JSON.stringify(next);
    if (key === arrowKey) return;
    arrowKey = key;
    arrows = next;
    listeners.forEach(listener => listener());
  },
  setRelics(next: RelicMarker[]) {
    const key = JSON.stringify(next);
    if (key === relicKey) return;
    relicKey = key;
    relics = next;
    listeners.forEach(listener => listener());
  },
};
