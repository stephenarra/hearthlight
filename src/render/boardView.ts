import * as THREE from 'three';
import { GRID_SIZE, TILE_SIZE, gridToWorld } from '../game/constants';
import type { EdgeSide, GridPos, LandmarkNode, WavePlan } from '../game/types';

export const BOARD_OUTWARD: Record<EdgeSide, readonly [x: number, z: number]> = {
  north: [0, -1],
  south: [0, 1],
  east: [1, 0],
  west: [-1, 0],
};

export function getBoardViewport(width: number, height: number) {
  // Reserve the compact planning tray even at night so the map stays put.
  const shortLandscape = width > height && height <= 500;
  const top = shortLandscape ? 48 : Math.min(82, Math.round(height * 0.10));
  const bottom = shortLandscape
    ? Math.round(height * 0.24)
    : Math.round(165 + (height - 720) * (25 / 180));
  return {
    top,
    bottom: Math.min(bottom, Math.round(height * 0.40)),
    side: Math.min(32, width * 0.04),
  };
}

export function getBoardBounds(
  landmarks: LandmarkNode[],
  gates: { edge: EdgeSide; spawnTile: GridPos }[],
  wave: WavePlan,
): THREE.Vector3[] {
  const points: THREE.Vector3[] = [];
  const half = GRID_SIZE * TILE_SIZE / 2;
  for (const x of [-half, half]) {
    for (const z of [-half, half]) {
      points.push(new THREE.Vector3(x, 0, z), new THREE.Vector3(x, 0.55, z));
    }
  }

  for (const { gridPos } of landmarks) {
    const { x, z } = gridToWorld(gridPos.x, gridPos.y);
    points.push(new THREE.Vector3(x, 2.4, z));
  }
  for (const { edge, spawnTile } of gates) {
    const { x, z } = gridToWorld(spawnTile.x, spawnTile.y);
    const [dx, dz] = BOARD_OUTWARD[edge];
    points.push(new THREE.Vector3(x + dx * 0.8, 1.15, z + dz * 0.8));
  }
  for (const { edge, spawnTile, enemyCounts } of wave.groups) {
    const { x, z } = gridToWorld(spawnTile.x, spawnTile.y);
    const [dx, dz] = BOARD_OUTWARD[edge];
    const markers = Object.values(enemyCounts).filter((count) => (count ?? 0) > 0).length;
    if (!markers) continue;
    const halfRow = (markers - 1) * 0.75 + 0.55;
    for (const side of [-halfRow, halfRow]) {
      points.push(new THREE.Vector3(x + dx * 3.55 - dz * side, 0.28, z + dz * 3.55 + dx * side));
      points.push(new THREE.Vector3(x + dx * 3.55 - dz * side, 1.53, z + dz * 3.55 + dx * side));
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
  const fitX = tan * Math.max(1, width - 2 * viewport.side) / height;
  const fitY = tan * Math.max(1, height - viewport.top - viewport.bottom) / height;
  let distance = 0;
  for (const point of points) {
    const x = Math.abs(point.dot(right) - centerX);
    const y = Math.abs(point.dot(up) - centerY);
    distance = Math.max(distance, point.dot(direction) + Math.max(x / fitX, y / fitY));
  }
  return { distance, target, viewShiftY: (viewport.bottom - viewport.top) * 0.5 };
}
