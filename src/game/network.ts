import { GRID_SIZE, FIRE_POS, MAX_LIGHTS, LINK_RANGE, gridToWorld, isInBounds } from './constants';
import type { CardTileKind, GridPos, LightSource, LightLink, TileNode } from './types';

const LINK_EPS = 0.01;
const TILE_LIGHT_EPS = 0.05;
const SNAPPED_LINK_RETENTION_SEC = 2.5;

/** Finds the Fire tile on a grid (falls back to FIRE_POS). */
export function findFirePos(grid: TileNode[][]): GridPos {
  for (let y = 0; y < grid.length; y++) {
    const row = grid[y];
    for (let x = 0; x < row.length; x++) {
      if (row[x].tileId === 'fire') return row[x].gridPos;
    }
  }
  return FIRE_POS;
}

function comparePos(a: GridPos, b: GridPos): number {
  if (a.x !== b.x) return a.x - b.x;
  return a.y - b.y;
}

function canonicalPair(a: GridPos, b: GridPos): { from: GridPos; to: GridPos } {
  if (comparePos(a, b) <= 0) {
    return { from: { x: a.x, y: a.y }, to: { x: b.x, y: b.y } };
  }
  return { from: { x: b.x, y: b.y }, to: { x: a.x, y: a.y } };
}

/**
 * Returns a canonical sorted edge identifier `"x1,y1-x2,y2"`.
 */
export function linkId(a: GridPos, b: GridPos): string {
  const { from, to } = canonicalPair(a, b);
  return `${from.x},${from.y}-${to.x},${to.y}`;
}

/**
 * Returns true if the tile actively relays String-Light Links in the BFS network.
 * The Fire and Lanterns relay light.
 */
export function isLightSourceNode(tile: TileNode): boolean {
  if (tile.tileId === 'fire') return true;
  if (tile.tileId === 'lantern') return true;
  return false;
}

export interface NetworkUpdateResult {
  links: LightLink[];
  connectedNodes: GridPos[];
  newlyConnectedLinks: LightLink[];
  newlySnappedLinks: LightLink[];
}

export function recomputeNetwork(
  grid: TileNode[][],
  prevLinks: LightLink[],
  nowTime: number,
  linkRange: number = LINK_RANGE,
): NetworkUpdateResult {
  // 1. Reset network flags and gather active relay nodes.
  const relayNodes: TileNode[] = [];
  for (let y = 0; y < GRID_SIZE; y++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      const tile = grid[y][x];
      tile.isConnectedToFire = false;
      tile.linkedNeighbors = [];
      if (isLightSourceNode(tile)) {
        relayNodes.push(tile);
      }
    }
  }

  // 2. Build relay adjacency within linkRange (integer-indexed, squared-dist filter).
  const relayCount = relayNodes.length;
  const adj: number[][] = new Array(relayCount);
  const relayIdxByCell = new Int16Array(GRID_SIZE * GRID_SIZE);
  relayIdxByCell.fill(-1);
  for (let i = 0; i < relayCount; i++) {
    adj[i] = [];
    const p = relayNodes[i].gridPos;
    relayIdxByCell[p.y * GRID_SIZE + p.x] = i;
  }
  const maxLinkDist = linkRange + LINK_EPS;
  const maxLinkDistSq = maxLinkDist * maxLinkDist;
  for (let i = 0; i < relayCount; i++) {
    const ap = relayNodes[i].gridPos;
    for (let j = i + 1; j < relayCount; j++) {
      const bp = relayNodes[j].gridPos;
      const dx = ap.x - bp.x;
      const dy = ap.y - bp.y;
      if (dx * dx + dy * dy <= maxLinkDistSq) {
        adj[i].push(j);
        adj[j].push(i);
      }
    }
  }

  // 3. BFS starting from the Fire tile using index cursor (no shift, no string keys).
  const connectedNodes: GridPos[] = [];
  const connectedRelayTiles: TileNode[] = [];
  const connectedRelayIndices: number[] = [];
  const visited = new Uint8Array(relayCount);
  const firePos = findFirePos(grid);
  const queue: number[] = [];

  const fireIdx = isInBounds(firePos.x, firePos.y)
    ? relayIdxByCell[firePos.y * GRID_SIZE + firePos.x]
    : -1;
  if (fireIdx !== -1) {
    visited[fireIdx] = 1;
    queue.push(fireIdx);
  }

  if (queue.length > 0) {
    let head = 0;

    while (head < queue.length) {
      const curIdx = queue[head++];
      const cur = relayNodes[curIdx];
      cur.isConnectedToFire = true;
      connectedRelayTiles.push(cur);
      connectedRelayIndices.push(curIdx);
      connectedNodes.push({ x: cur.gridPos.x, y: cur.gridPos.y });

      const neighbors = adj[curIdx];
      for (let ni = 0; ni < neighbors.length; ni++) {
        const nextIdx = neighbors[ni];
        if (!visited[nextIdx]) {
          visited[nextIdx] = 1;
          queue.push(nextIdx);
        }
      }
    }
  }

  // 4. Populate linkedNeighbors and active link edge map between connected relays.
  const activeEdges = new Map<string, { from: GridPos; to: GridPos }>();
  for (let i = 0; i < connectedRelayIndices.length; i++) {
    const aIdx = connectedRelayIndices[i];
    const a = relayNodes[aIdx];
    const neighbors = adj[aIdx];
    for (let ni = 0; ni < neighbors.length; ni++) {
      const bIdx = neighbors[ni];
      if (!visited[bIdx]) continue;
      const b = relayNodes[bIdx];
      a.linkedNeighbors.push({ x: b.gridPos.x, y: b.gridPos.y });
      const id = linkId(a.gridPos, b.gridPos);
      if (!activeEdges.has(id)) {
        activeEdges.set(id, canonicalPair(a.gridPos, b.gridPos));
      }
    }
    a.linkedNeighbors.sort(comparePos);
  }

  // 5. Mark passive tiles within any connected relay node's light radius as lit.
  //    Relay nodes (fire/lantern) strictly follow BFS connectivity.
  const connectedCount = connectedRelayTiles.length;
  const relayX = new Float64Array(connectedCount);
  const relayY = new Float64Array(connectedCount);
  const relayRadSq = new Float64Array(connectedCount);
  for (let i = 0; i < connectedCount; i++) {
    const relay = connectedRelayTiles[i];
    relayX[i] = relay.gridPos.x;
    relayY[i] = relay.gridPos.y;
    const r = relay.baseLightRadius + TILE_LIGHT_EPS;
    relayRadSq[i] = r * r;
  }

  for (let y = 0; y < GRID_SIZE; y++) {
    const row = grid[y];
    for (let x = 0; x < GRID_SIZE; x++) {
      const tile = row[x];
      if (tile.isConnectedToFire || isLightSourceNode(tile)) {
        continue;
      }
      for (let i = 0; i < connectedCount; i++) {
        const dx = x - relayX[i];
        const dy = y - relayY[i];
        if (dx * dx + dy * dy <= relayRadSq[i]) {
          tile.isConnectedToFire = true;
          break;
        }
      }
    }
  }

  // 6. Reconcile link edges, retaining recently snapped edges for 2.5s animation.
  const prevById = new Map<string, LightLink>();
  for (const edge of prevLinks) {
    prevById.set(edge.id, edge);
  }

  const links: LightLink[] = [];
  const newlyConnectedLinks: LightLink[] = [];
  const newlySnappedLinks: LightLink[] = [];

  for (const [id, pair] of activeEdges.entries()) {
    const prev = prevById.get(id);
    if (prev && prev.isLit) {
      links.push({
        id,
        from: pair.from,
        to: pair.to,
        isLit: true,
        snappedAt: null,
        createdAt: prev.createdAt,
      });
    } else {
      const created: LightLink = {
        id,
        from: pair.from,
        to: pair.to,
        isLit: true,
        snappedAt: null,
        createdAt: nowTime,
      };
      links.push(created);
      newlyConnectedLinks.push(created);
    }
  }

  for (const prev of prevLinks) {
    if (activeEdges.has(prev.id)) continue;
    if (prev.isLit) {
      const snapped: LightLink = {
        id: prev.id,
        from: { x: prev.from.x, y: prev.from.y },
        to: { x: prev.to.x, y: prev.to.y },
        isLit: false,
        snappedAt: nowTime,
        createdAt: prev.createdAt,
      };
      links.push(snapped);
      newlySnappedLinks.push(snapped);
    } else if (
      prev.snappedAt !== null &&
      nowTime - prev.snappedAt < SNAPPED_LINK_RETENTION_SEC
    ) {
      links.push({
        id: prev.id,
        from: { x: prev.from.x, y: prev.from.y },
        to: { x: prev.to.x, y: prev.to.y },
        isLit: false,
        snappedAt: prev.snappedAt,
        createdAt: prev.createdAt,
      });
    }
  }

  links.sort((a, b) => a.id.localeCompare(b.id));

  return {
    links,
    connectedNodes,
    newlyConnectedLinks,
    newlySnappedLinks,
  };
}

function tileLightHeightAndIntensity(tile: TileNode): { y: number; intensity: number } {
  switch (tile.tileId) {
    case 'fire':
      return { y: tile.elevation + 0.55, intensity: 1.0 };
    case 'lantern':
      return { y: tile.elevation + 0.65, intensity: 1.0 };
    case 'acorn_tower':
      return { y: tile.elevation + 0.85, intensity: 0.78 };
    case 'beehive':
      return { y: tile.elevation + 0.65, intensity: 0.68 };
    default:
      return { y: tile.elevation + 0.4, intensity: 0.8 };
  }
}

/**
 * Computes up to MAX_LIGHTS (32) active shader LightSources sorted by radius descending.
 */
export function computeLightSources(grid: TileNode[][]): LightSource[] {
  const sources: LightSource[] = [];

  for (let y = 0; y < GRID_SIZE; y++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      const tile = grid[y][x];
      if (tile.currentLightRadius > 0.01) {
        const world = gridToWorld(x, y);
        const { y: heightY, intensity } = tileLightHeightAndIntensity(tile);
        sources.push({
          x: world.x,
          y: heightY,
          z: world.z,
          radius: tile.currentLightRadius,
          intensity,
        });
      }
    }
  }

  // Glowing brambles are many and small, so they give way first
  return sources.sort((a, b) => b.radius - a.radius).slice(0, MAX_LIGHTS);
}

/**
 * Returns true if the given grid tile is lit by the Fire network.
 */
export function isTileLitByPosition(
  grid: TileNode[][],
  pos: GridPos,
): boolean {
  if (!isInBounds(pos.x, pos.y)) return false;
  if (grid[pos.y][pos.x].isConnectedToFire) return true;

  return false;
}

/**
 * Deterministic check for whether continuous grid point (x, y) lies inside active light
 * from the Fire network.
 * Uses baseLightRadius (not animated currentLightRadius) so
 * combat outcomes are independent of frame rate and game speed.
 */
export function isPointLit(
  grid: TileNode[][],
  x: number,
  y: number,
): boolean {
  for (let gy = 0; gy < GRID_SIZE; gy++) {
    const row = grid[gy];
    for (let gx = 0; gx < GRID_SIZE; gx++) {
      const tile = row[gx];
      if (!tile.isConnectedToFire || tile.baseLightRadius <= 0.01) continue;
      const radius = tile.baseLightRadius;
      const dx = x - gx;
      const dy = y - gy;
      if (dx * dx + dy * dy <= radius * radius) return true;
    }
  }

  return false;
}

/** Share of the whole map that is lit, 0 to 1. */
export function litShare(grid: TileNode[][]): number {
  const lights: { x: number; y: number; rSq: number }[] = [];
  for (let gy = 0; gy < GRID_SIZE; gy++) {
    const row = grid[gy];
    for (let gx = 0; gx < GRID_SIZE; gx++) {
      const tile = row[gx];
      if (!tile.isConnectedToFire || tile.baseLightRadius <= 0.01) continue;
      lights.push({ x: gx, y: gy, rSq: tile.baseLightRadius * tile.baseLightRadius });
    }
  }
  if (lights.length === 0) return 0;
  let lit = 0;
  for (let y = 0; y < GRID_SIZE; y++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      for (let i = 0; i < lights.length; i++) {
        const l = lights[i];
        const dx = x - l.x;
        const dy = y - l.y;
        if (dx * dx + dy * dy <= l.rSq) {
          lit++;
          break;
        }
      }
    }
  }
  return lit / (GRID_SIZE * GRID_SIZE);
}

/**
 * Previews which connected relay nodes would link to a newly placed Lantern
 */
export function previewPlacementLinks(
  grid: TileNode[][],
  pos: GridPos,
  tileId: CardTileKind,
  linkRange: number = LINK_RANGE,
): { neighborPositions: GridPos[] } {
  if (tileId !== 'lantern' || !isInBounds(pos.x, pos.y)) {
    return { neighborPositions: [] };
  }

  const maxLinkDist = linkRange + LINK_EPS;
  const maxLinkDistSq = maxLinkDist * maxLinkDist;
  const px = pos.x;
  const py = pos.y;
  const neighborPositions: GridPos[] = [];

  for (let y = 0; y < GRID_SIZE; y++) {
    const dy = py - y;
    const dySq = dy * dy;
    if (dySq > maxLinkDistSq) continue;
    const row = grid[y];
    for (let x = 0; x < GRID_SIZE; x++) {
      const tile = row[x];
      if (!tile.isConnectedToFire || !isLightSourceNode(tile)) continue;
      if (x === px && y === py) continue;
      const dx = px - x;
      if (dx * dx + dySq <= maxLinkDistSq) {
        neighborPositions.push({ x, y });
      }
    }
  }

  return { neighborPositions };
}
