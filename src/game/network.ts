import {
  GRID_SIZE,
  HEARTH_POS,
  LANTERN_LIGHT_RADIUS,
  MAX_LIGHTS,
  TETHER_RANGE,
  gridDist,
  gridToWorld,
  isInBounds,
  tileKey,
} from './constants';
import type {
  CardTileKind,
  GridPos,
  LandmarkNode,
  LightSource,
  SquadState,
  TemporaryLight,
  TetherEdge,
  TileNode,
} from './types';

const TETHER_EPS = 0.01;
const TILE_LIGHT_EPS = 0.05;
const LANDMARK_LIGHT_EPS = 0.15;
const SNAPPED_TETHER_RETENTION_SEC = 2.5;
const LANDMARK_LIT_RADIUS = 1.85;

/** Finds the Hearth tile on a grid (falls back to HEARTH_POS). */
export function findHearthPos(grid: TileNode[][]): GridPos {
  for (let y = 0; y < grid.length; y++) {
    const row = grid[y];
    for (let x = 0; x < row.length; x++) {
      if (row[x].tileId === 'hearth') return row[x].gridPos;
    }
  }
  return HEARTH_POS;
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
export function tetherId(a: GridPos, b: GridPos): string {
  const { from, to } = canonicalPair(a, b);
  return `${from.x},${from.y}-${to.x},${to.y}`;
}

/**
 * Returns true if the tile actively relays String-Light Tethers in the BFS network.
 * Hearths, unextinguished Lantern Posts and Lantern Bridges relay light.
 */
export function isLightSourceNode(tile: TileNode): boolean {
  if (tile.tileId === 'hearth') return true;
  if (tile.tileId === 'lantern_post' || tile.trailSpecialId === 'lantern_bridge') return !tile.isSnuffed;
  return false;
}

export interface NetworkUpdateResult {
  tethers: TetherEdge[];
  connectedNodes: GridPos[];
  newlyLitLandmarks: LandmarkNode[];
  newlyDarkenedLandmarks: LandmarkNode[];
  newlyConnectedTethers: TetherEdge[];
  newlySnappedTethers: TetherEdge[];
}

/**
 * Recomputes the Hearth-rooted String-Light Tether graph via BFS.
 *
 * Updates `tile.isConnectedToHearth` and `tile.tetheredNeighbors` in place,
 * updates `landmark.isLit` in place, and reconciles active vs recently snapped
 * `TetherEdge` records. Note: `tile.currentLightRadius` is left untouched so
 * the simulation/renderer can smoothly tween watercolor bloom & drain.
 */
export function distPointToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  return Math.sqrt(pointToSegDistSq(px, py, ax, ay, bx, by));
}

function pointToSegDistSq(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const vx = bx - ax;
  const vy = by - ay;
  const lenSq = vx * vx + vy * vy;
  if (lenSq <= 1e-9) return (px - ax) * (px - ax) + (py - ay) * (py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / lenSq));
  const dx = px - (ax + t * vx);
  const dy = py - (ay + t * vy);
  return dx * dx + dy * dy;
}

function orient2d(ax: number, ay: number, bx: number, by: number, cx: number, cy: number): number {
  return (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
}

function segmentsIntersectOrTouch(
  ax: number, ay: number, bx: number, by: number,
  cx: number, cy: number, dx: number, dy: number,
): boolean {
  const eps = 1e-6;
  const o1 = orient2d(ax, ay, bx, by, cx, cy);
  const o2 = orient2d(ax, ay, bx, by, dx, dy);
  const o3 = orient2d(cx, cy, dx, dy, ax, ay);
  const o4 = orient2d(cx, cy, dx, dy, bx, by);
  if ((o1 > eps && o2 < -eps || o1 < -eps && o2 > eps) && (o3 > eps && o4 < -eps || o3 < -eps && o4 > eps)) {
    return true;
  }
  return (
    (Math.abs(o1) <= eps && pointToSegDistSq(cx, cy, ax, ay, bx, by) <= 1e-6) ||
    (Math.abs(o2) <= eps && pointToSegDistSq(dx, dy, ax, ay, bx, by) <= 1e-6) ||
    (Math.abs(o3) <= eps && pointToSegDistSq(ax, ay, cx, cy, dx, dy) <= 1e-6) ||
    (Math.abs(o4) <= eps && pointToSegDistSq(bx, by, cx, cy, dx, dy) <= 1e-6)
  );
}

export function getClosedLoopEdgeIds(tethers: TetherEdge[]): Set<string> {
  const litEdges = tethers.filter((e) => e.isLit && e.snappedAt === null);
  const adj = new Map<string, Set<string>>();
  for (const e of litEdges) {
    const a = tileKey(e.from.x, e.from.y);
    const b = tileKey(e.to.x, e.to.y);
    let setA = adj.get(a);
    if (!setA) { setA = new Set(); adj.set(a, setA); }
    setA.add(b);
    let setB = adj.get(b);
    if (!setB) { setB = new Set(); adj.set(b, setB); }
    setB.add(a);
  }
  const queue: string[] = [];
  for (const [node, nbs] of adj.entries()) {
    if (nbs.size <= 1) queue.push(node);
  }
  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++];
    const nbs = adj.get(cur);
    if (!nbs) continue;
    for (const nb of nbs) {
      const nbSet = adj.get(nb);
      if (!nbSet) continue;
      nbSet.delete(cur);
      if (nbSet.size === 1) queue.push(nb);
    }
    nbs.clear();
  }
  const out = new Set<string>();
  for (const e of litEdges) {
    const a = tileKey(e.from.x, e.from.y);
    const b = tileKey(e.to.x, e.to.y);
    if ((adj.get(a)?.size ?? 0) >= 2 && (adj.get(b)?.size ?? 0) >= 2) {
      out.add(e.id);
    }
  }
  return out;
}

/**
 * Computes which tiles lie inside or on the boundary of any closed loop (cycle)
 * in the connected relay tether graph using 2-core pruning + boundary flood-fill.
 */
function markRingLitTiles(
  grid: TileNode[][],
  relayNodes: TileNode[],
  adj: number[][],
  visited: Uint8Array,
): void {
  const n = relayNodes.length;
  const deg = new Int16Array(n);
  const inCore = new Uint8Array(n);
  const queue: number[] = [];
  for (let i = 0; i < n; i++) {
    if (!visited[i]) continue;
    let d = 0;
    for (const nb of adj[i]) if (visited[nb]) d++;
    deg[i] = d;
    inCore[i] = 1;
    if (d <= 1) queue.push(i);
  }
  // Repeatedly peel degree-<=1 leaves to leave only nodes belonging to cycles (or paths between cycles).
  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++];
    if (!inCore[cur]) continue;
    inCore[cur] = 0;
    for (const nb of adj[cur]) {
      if (!inCore[nb]) continue;
      deg[nb]--;
      if (deg[nb] <= 1) queue.push(nb);
    }
  }
  // Collect 2-core edges.
  const coreEdges: { ax: number; ay: number; bx: number; by: number }[] = [];
  for (let i = 0; i < n; i++) {
    if (!inCore[i]) continue;
    const ap = relayNodes[i].gridPos;
    for (const j of adj[i]) {
      if (j <= i || !inCore[j]) continue;
      const bp = relayNodes[j].gridPos;
      coreEdges.push({ ax: ap.x, ay: ap.y, bx: bp.x, by: bp.y });
    }
  }
  if (coreEdges.length < 3) return;

  const isOnCore = (x: number, y: number): boolean => {
    for (let i = 0; i < coreEdges.length; i++) {
      const e = coreEdges[i];
      if (pointToSegDistSq(x, y, e.ax, e.ay, e.bx, e.by) <= 0.04) return true;
    }
    return false;
  };
  const stepCrossesCore = (x: number, y: number, nx: number, ny: number): boolean => {
    for (let i = 0; i < coreEdges.length; i++) {
      const e = coreEdges[i];
      if (segmentsIntersectOrTouch(x, y, nx, ny, e.ax, e.ay, e.bx, e.by)) return true;
    }
    return false;
  };

  // Flood-fill from outer border tiles that are NOT on the 2-core boundary.
  const exterior = new Uint8Array(GRID_SIZE * GRID_SIZE);
  const flood: number[] = [];
  for (let y = 0; y < GRID_SIZE; y++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      if (x !== 0 && x !== GRID_SIZE - 1 && y !== 0 && y !== GRID_SIZE - 1) continue;
      if (isOnCore(x, y)) continue;
      const id = y * GRID_SIZE + x;
      exterior[id] = 1;
      flood.push(id);
    }
  }
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  let fh = 0;
  while (fh < flood.length) {
    const id = flood[fh++];
    const x = id % GRID_SIZE;
    const y = (id - x) / GRID_SIZE;
    for (let d = 0; d < 4; d++) {
      const nx = x + dirs[d][0];
      const ny = y + dirs[d][1];
      if (nx < 0 || nx >= GRID_SIZE || ny < 0 || ny >= GRID_SIZE) continue;
      const nid = ny * GRID_SIZE + nx;
      if (exterior[nid]) continue;
      if (isOnCore(nx, ny)) continue;
      if (stepCrossesCore(x, y, nx, ny)) continue;
      exterior[nid] = 1;
      flood.push(nid);
    }
  }

  // Every tile not reachable from the exterior is inside or on a closed lantern loop.
  for (let y = 0; y < GRID_SIZE; y++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      if (!exterior[y * GRID_SIZE + x]) {
        grid[y][x].isInLightLoop = true;
      }
    }
  }
}

export function recomputeNetwork(
  grid: TileNode[][],
  landmarks: LandmarkNode[],
  prevTethers: TetherEdge[],
  nowTime: number,
  tetherRange: number = TETHER_RANGE,
  lightRadiusMultiplier: number = 1.0,
  detectLoops: boolean = false,
): NetworkUpdateResult {
  // 1. Reset network flags and gather active relay nodes.
  const relayNodes: TileNode[] = [];
  for (let y = 0; y < GRID_SIZE; y++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      const tile = grid[y][x];
      tile.isConnectedToHearth = false;
      tile.isInLightLoop = false;
      tile.tetheredNeighbors = [];
      if (isLightSourceNode(tile)) {
        relayNodes.push(tile);
      }
    }
  }

  // 2. Build relay adjacency within tetherRange (integer-indexed, squared-dist filter).
  const relayCount = relayNodes.length;
  const adj: number[][] = new Array(relayCount);
  const relayIdxByCell = new Int16Array(GRID_SIZE * GRID_SIZE);
  relayIdxByCell.fill(-1);
  for (let i = 0; i < relayCount; i++) {
    adj[i] = [];
    const p = relayNodes[i].gridPos;
    relayIdxByCell[p.y * GRID_SIZE + p.x] = i;
  }
  const maxTetherDist = tetherRange + TETHER_EPS;
  const maxTetherDistSq = maxTetherDist * maxTetherDist;
  for (let i = 0; i < relayCount; i++) {
    const ap = relayNodes[i].gridPos;
    for (let j = i + 1; j < relayCount; j++) {
      const bp = relayNodes[j].gridPos;
      const dx = ap.x - bp.x;
      const dy = ap.y - bp.y;
      if (dx * dx + dy * dy <= maxTetherDistSq) {
        adj[i].push(j);
        adj[j].push(i);
      }
    }
  }

  // 3. BFS starting from the Hearth tile using index cursor (no shift, no string keys).
  const connectedNodes: GridPos[] = [];
  const connectedRelayTiles: TileNode[] = [];
  const connectedRelayIndices: number[] = [];
  const visited = new Uint8Array(relayCount);
  const hearthPos = findHearthPos(grid);
  const queue: number[] = [];

  const hearthIdx = isInBounds(hearthPos.x, hearthPos.y)
    ? relayIdxByCell[hearthPos.y * GRID_SIZE + hearthPos.x]
    : -1;
  if (hearthIdx !== -1) {
    visited[hearthIdx] = 1;
    queue.push(hearthIdx);
  }

  if (queue.length > 0) {
    let head = 0;

    while (head < queue.length) {
      const curIdx = queue[head++];
      const cur = relayNodes[curIdx];
      cur.isConnectedToHearth = true;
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

  // 4. Populate tetheredNeighbors and active tether edge map between connected relays.
  const activeEdges = new Map<string, { from: GridPos; to: GridPos }>();
  for (let i = 0; i < connectedRelayIndices.length; i++) {
    const aIdx = connectedRelayIndices[i];
    const a = relayNodes[aIdx];
    const neighbors = adj[aIdx];
    for (let ni = 0; ni < neighbors.length; ni++) {
      const bIdx = neighbors[ni];
      if (!visited[bIdx]) continue;
      const b = relayNodes[bIdx];
      a.tetheredNeighbors.push({ x: b.gridPos.x, y: b.gridPos.y });
      const id = tetherId(a.gridPos, b.gridPos);
      if (!activeEdges.has(id)) {
        activeEdges.set(id, canonicalPair(a.gridPos, b.gridPos));
      }
    }
    a.tetheredNeighbors.sort(comparePos);
  }

  if (detectLoops) {
    markRingLitTiles(grid, relayNodes, adj, visited);
  }

  // 5. Mark passive tiles within any connected relay node's light radius as lit.
  //    Relay nodes (hearth/lantern_post) and snuffed lanterns strictly follow BFS connectivity.
  const connectedCount = connectedRelayTiles.length;
  const relayX = new Float64Array(connectedCount);
  const relayY = new Float64Array(connectedCount);
  const relayRadSq = new Float64Array(connectedCount);
  for (let i = 0; i < connectedCount; i++) {
    const relay = connectedRelayTiles[i];
    relayX[i] = relay.gridPos.x;
    relayY[i] = relay.gridPos.y;
    const r = relay.baseLightRadius * lightRadiusMultiplier + TILE_LIGHT_EPS;
    relayRadSq[i] = r * r;
  }

  for (let y = 0; y < GRID_SIZE; y++) {
    const row = grid[y];
    for (let x = 0; x < GRID_SIZE; x++) {
      const tile = row[x];
      if (tile.isConnectedToHearth || tile.isSnuffed || isLightSourceNode(tile)) {
        continue;
      }
      for (let i = 0; i < connectedCount; i++) {
        const dx = x - relayX[i];
        const dy = y - relayY[i];
        if (dx * dx + dy * dy <= relayRadSq[i]) {
          tile.isConnectedToHearth = true;
          break;
        }
      }
    }
  }

  // 6. Update landmarks and detect newly lit / darkened transitions.
  const newlyLitLandmarks: LandmarkNode[] = [];
  const newlyDarkenedLandmarks: LandmarkNode[] = [];
  for (const landmark of landmarks) {
    const wasLit = landmark.isLit;
    const nowLit = connectedRelayTiles.some(
      (relay) =>
        gridDist(landmark.gridPos, relay.gridPos) <=
        relay.baseLightRadius * lightRadiusMultiplier + LANDMARK_LIGHT_EPS,
    );
    landmark.isLit = nowLit;
    if (!wasLit && nowLit) {
      newlyLitLandmarks.push(landmark);
    } else if (wasLit && !nowLit) {
      newlyDarkenedLandmarks.push(landmark);
    }
  }

  // 7. Reconcile tether edges, retaining recently snapped edges for 2.5s animation.
  const prevById = new Map<string, TetherEdge>();
  for (const edge of prevTethers) {
    prevById.set(edge.id, edge);
  }

  const tethers: TetherEdge[] = [];
  const newlyConnectedTethers: TetherEdge[] = [];
  const newlySnappedTethers: TetherEdge[] = [];

  for (const [id, pair] of activeEdges.entries()) {
    const prev = prevById.get(id);
    if (prev && prev.isLit) {
      tethers.push({
        id,
        from: pair.from,
        to: pair.to,
        isLit: true,
        snappedAt: null,
        createdAt: prev.createdAt,
      });
    } else {
      const created: TetherEdge = {
        id,
        from: pair.from,
        to: pair.to,
        isLit: true,
        snappedAt: null,
        createdAt: nowTime,
      };
      tethers.push(created);
      newlyConnectedTethers.push(created);
    }
  }

  for (const prev of prevTethers) {
    if (activeEdges.has(prev.id)) continue;
    if (prev.isLit) {
      const snapped: TetherEdge = {
        id: prev.id,
        from: { x: prev.from.x, y: prev.from.y },
        to: { x: prev.to.x, y: prev.to.y },
        isLit: false,
        snappedAt: nowTime,
        createdAt: prev.createdAt,
      };
      tethers.push(snapped);
      newlySnappedTethers.push(snapped);
    } else if (
      prev.snappedAt !== null &&
      nowTime - prev.snappedAt < SNAPPED_TETHER_RETENTION_SEC
    ) {
      tethers.push({
        id: prev.id,
        from: { x: prev.from.x, y: prev.from.y },
        to: { x: prev.to.x, y: prev.to.y },
        isLit: false,
        snappedAt: prev.snappedAt,
        createdAt: prev.createdAt,
      });
    }
  }

  tethers.sort((a, b) => a.id.localeCompare(b.id));

  return {
    tethers,
    connectedNodes,
    newlyLitLandmarks,
    newlyDarkenedLandmarks,
    newlyConnectedTethers,
    newlySnappedTethers,
  };
}

function tileLightHeightAndIntensity(tile: TileNode): { y: number; intensity: number } {
  switch (tile.tileId) {
    case 'hearth':
      return { y: tile.elevation + 0.55, intensity: 1.0 };
    case 'lantern_post':
      return { y: tile.elevation + 0.65, intensity: 1.0 };
    case 'squirrel_belfry':
      return { y: tile.elevation + 0.85, intensity: 0.78 };
    case 'bee_hive':
      return { y: tile.elevation + 0.65, intensity: 0.68 };
    case 'cottage':
      return { y: tile.elevation + 0.45, intensity: 0.72 };
    default:
      return { y: tile.elevation + 0.4, intensity: 0.8 };
  }
}

/**
 * Computes up to MAX_LIGHTS (32) active shader LightSources sorted by radius descending.
 * Optionally accepts `landmarks` to match exact `landmark.isLit` state; if omitted,
 * falls back to `tile.landmarkId !== undefined && tile.isConnectedToHearth`.
 */
export function computeLightSources(
  grid: TileNode[][],
  squads: SquadState[],
  landmarks?: LandmarkNode[],
  lightRadiusMultiplier: number = 1.0,
  tempLights?: TemporaryLight[],
): LightSource[] {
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
          radius: tile.currentLightRadius * lightRadiusMultiplier,
          intensity,
        });
      } else if (!landmarks && tile.landmarkId !== undefined && tile.isConnectedToHearth) {
        const world = gridToWorld(x, y);
        sources.push({
          x: world.x,
          y: tile.elevation + 0.7,
          z: world.z,
          radius: LANDMARK_LIT_RADIUS * lightRadiusMultiplier,
          intensity: 0.92,
        });
      }
    }
  }

  if (landmarks) {
    for (const lm of landmarks) {
      if (!lm.isLit) continue;
      if (!isInBounds(lm.gridPos.x, lm.gridPos.y)) continue;
      const tile = grid[lm.gridPos.y][lm.gridPos.x];
      const world = gridToWorld(lm.gridPos.x, lm.gridPos.y);
      sources.push({
        x: world.x,
        y: tile.elevation + 0.7,
        z: world.z,
        radius: LANDMARK_LIT_RADIUS * lightRadiusMultiplier,
        intensity: 0.92,
      });
    }
  }

  for (const squad of squads) {
    if (squad.isKnockedOut || squad.personalLightRadius <= 0.01) continue;
    const world = gridToWorld(squad.pos.x, squad.pos.y);
    sources.push({
      x: world.x,
      y: 0.45,
      z: world.z,
      radius: squad.personalLightRadius,
      intensity: 0.9,
    });
  }

  if (tempLights) {
    for (const tl of tempLights) {
      if (tl.remaining <= 0 || tl.radius <= 0.01) continue;
      const world = gridToWorld(tl.pos.x, tl.pos.y);
      sources.push({
        x: world.x,
        y: 0.9,
        z: world.z,
        radius: tl.radius,
        intensity: 1.0,
      });
    }
  }

  sources.sort((a, b) => {
    if (b.radius !== a.radius) return b.radius - a.radius;
    return b.intensity - a.intensity;
  });

  return sources.slice(0, MAX_LIGHTS);
}

/**
 * Returns true if the given grid tile is lit by the Hearth network or a living squad aura.
 */
export function isTileLitByPosition(
  grid: TileNode[][],
  pos: GridPos,
  squads?: SquadState[],
): boolean {
  if (!isInBounds(pos.x, pos.y)) return false;
  if (grid[pos.y][pos.x].isConnectedToHearth) return true;

  if (squads) {
    for (const squad of squads) {
      if (squad.isKnockedOut || squad.personalLightRadius <= 0.01) continue;
      const dist = Math.hypot(squad.pos.x - pos.x, squad.pos.y - pos.y);
      if (dist <= squad.personalLightRadius + TILE_LIGHT_EPS) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Deterministic check for whether continuous grid point (x, y) lies inside active light
 * from the Hearth network, lit landmarks, or living squads with a personal lantern.
 * Uses baseLightRadius * lightRadiusMultiplier (not animated currentLightRadius) so
 * combat outcomes are independent of frame rate and game speed.
 */
export function isPointLit(
  grid: TileNode[][],
  landmarks: LandmarkNode[] | undefined,
  squads: SquadState[] | undefined,
  x: number,
  y: number,
  lightRadiusMultiplier = 1,
  tempLights?: TemporaryLight[],
): boolean {
  for (let gy = 0; gy < GRID_SIZE; gy++) {
    const row = grid[gy];
    for (let gx = 0; gx < GRID_SIZE; gx++) {
      const tile = row[gx];
      if (!tile.isConnectedToHearth || tile.isSnuffed || tile.baseLightRadius <= 0.01) continue;
      const radius = tile.baseLightRadius * lightRadiusMultiplier;
      const dx = x - gx;
      const dy = y - gy;
      if (dx * dx + dy * dy <= radius * radius) return true;
    }
  }

  if (landmarks) {
    const lmRadius = LANDMARK_LIT_RADIUS * lightRadiusMultiplier;
    const lmRadiusSq = lmRadius * lmRadius;
    for (const lm of landmarks) {
      if (!lm.isLit) continue;
      const dx = x - lm.gridPos.x;
      const dy = y - lm.gridPos.y;
      if (dx * dx + dy * dy <= lmRadiusSq) return true;
    }
  }

  if (squads) {
    for (const squad of squads) {
      if (squad.isKnockedOut || squad.personalLightRadius <= 0.01) continue;
      const dx = x - squad.pos.x;
      const dy = y - squad.pos.y;
      const rad = squad.personalLightRadius;
      if (dx * dx + dy * dy <= rad * rad) return true;
    }
  }

  if (tempLights) {
    for (const tl of tempLights) {
      if (tl.remaining <= 0 || tl.radius <= 0.01) continue;
      const dx = x - tl.pos.x;
      const dy = y - tl.pos.y;
      if (dx * dx + dy * dy <= tl.radius * tl.radius) return true;
    }
  }

  return false;
}

function smoothFalloff(dist: number, radius: number): number {
  if (radius <= 0.01 || dist >= radius) return 0;
  const t = Math.max(0, Math.min(1, 1 - dist / radius));
  return t * t * (3 - 2 * t);
}

/**
 * Returns normalized continuous light coverage in [0, 1] at continuous grid coords (x, y).
 */
export function getLightCoverageAt(
  grid: TileNode[][],
  x: number,
  y: number,
  squads?: SquadState[],
): number {
  let maxCoverage = 0;

  for (let gy = 0; gy < GRID_SIZE; gy++) {
    for (let gx = 0; gx < GRID_SIZE; gx++) {
      const tile = grid[gy][gx];
      const radius = tile.currentLightRadius;
      if (radius <= 0.01) continue;
      const dist = Math.hypot(x - gx, y - gy);
      const coverage = smoothFalloff(dist, radius);
      if (coverage > maxCoverage) maxCoverage = coverage;
    }
  }

  if (squads) {
    for (const squad of squads) {
      if (squad.isKnockedOut || squad.personalLightRadius <= 0.01) continue;
      const dist = Math.hypot(x - squad.pos.x, y - squad.pos.y);
      const coverage = smoothFalloff(dist, squad.personalLightRadius);
      if (coverage > maxCoverage) maxCoverage = coverage;
    }
  }

  return Math.max(0, Math.min(1, maxCoverage));
}

/**
 * Previews which connected relay nodes would tether to a newly placed Lantern Post
 * and which currently dormant landmarks would be illuminated by it.
 */
export function previewPlacementLinks(
  grid: TileNode[][],
  landmarks: LandmarkNode[],
  pos: GridPos,
  tileId: CardTileKind,
  tetherRange: number = TETHER_RANGE,
  lightRadius: number = LANTERN_LIGHT_RADIUS,
): { neighborPositions: GridPos[]; wouldLightLandmarks: string[] } {
  if (tileId !== 'lantern_post' || !isInBounds(pos.x, pos.y)) {
    return { neighborPositions: [], wouldLightLandmarks: [] };
  }

  const maxTetherDist = tetherRange + TETHER_EPS;
  const maxTetherDistSq = maxTetherDist * maxTetherDist;
  const px = pos.x;
  const py = pos.y;
  const neighborPositions: GridPos[] = [];

  for (let y = 0; y < GRID_SIZE; y++) {
    const dy = py - y;
    const dySq = dy * dy;
    if (dySq > maxTetherDistSq) continue;
    const row = grid[y];
    for (let x = 0; x < GRID_SIZE; x++) {
      const tile = row[x];
      if (!tile.isConnectedToHearth || !isLightSourceNode(tile)) continue;
      if (x === px && y === py) continue;
      const dx = px - x;
      if (dx * dx + dySq <= maxTetherDistSq) {
        neighborPositions.push({ x, y });
      }
    }
  }

  const wouldLightLandmarks: string[] = [];
  if (neighborPositions.length > 0) {
    const lmRad = lightRadius + LANDMARK_LIGHT_EPS;
    const lmRadSq = lmRad * lmRad;
    for (let i = 0; i < landmarks.length; i++) {
      const lm = landmarks[i];
      if (lm.isLit) continue;
      const dx = px - lm.gridPos.x;
      const dy = py - lm.gridPos.y;
      if (dx * dx + dy * dy <= lmRadSq) {
        wouldLightLandmarks.push(lm.name);
      }
    }
  }

  return { neighborPositions, wouldLightLandmarks };
}
