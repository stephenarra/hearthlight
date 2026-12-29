import {
  CARDINAL_DIRS,
  GRID_SIZE,
  HEARTH_LIGHT_RADIUS,
  HEARTH_POS,
  LANTERN_LIGHT_RADIUS,
  LANDMARK_SPECS,
  TILE_SPECS,
  gridDist,
  isInBounds,
  sameTile,
  tileKey,
} from './constants';
import { recomputeNetwork } from './network';
import type { GridPos, LandmarkKind, LandmarkNode, MapArchetype, TileNode } from './types';

/**
 * Grid coordinate convention:
 * The board is GRID_SIZE x GRID_SIZE (10x10), indexed as grid[y][x]
 * where `y` is the row (0 = north edge .. 9 = south edge)
 * and `x` is the column (0 = west edge .. 9 = east edge).
 */

interface CreekTemplate {
  name: string;
  archetype: MapArchetype;
  /** Optional custom Hearth coordinate (defaults to HEARTH_POS { x: 5, y: 5 }). */
  hearthPos?: GridPos;
  /** Orthogonally connected water tiles (river ribbon, delta, or compact ponds). */
  creek: GridPos[];
  /** Creek tiles crossed by starter Timber Bridges next to the village (2 or 3). */
  bridges: GridPos[];
  /** Dry village tiles forming cobble stubs from Hearth (5,5) toward each bridge/approach. */
  cobbleStubs: GridPos[];
  /** Optional elevated ridge tiles set to elevation 0.28 (for highland_ridge). */
  highGround?: GridPos[];
  /** Impassable rocky cliff wall tiles forming natural valley chokepoints. */
  cliffs?: GridPos[];
  /** Dry tile in the 3x3 starter village for the initial lit Lantern Post. */
  starterLantern: GridPos;
  /** Dry tile in the 3x3 starter village for the initial Berry Patch. */
  starterBerry: GridPos;
  /** Primary cozy cottage inside the 3x3 starter village. */
  starterCottage: GridPos;
  /** Optional second cottage just beside the village on dry ground. */
  extraCottage: GridPos;
}

/**
 * Hand-verified map templates around HEARTH_POS (5,5) across 4 distinct archetypes:
 * - winding_creek (3 templates): continuous edge-to-edge creek ribbon with 2 bridges
 * - forked_delta (1 template): Y-shaped branching delta wrapping 3 sides with 3 bridges
 * - highland_ridge (1 template): gentle shorter creek (2 bridges) + elevated ridge ring
 *
 * Each template:
 * - never touches (5,5)
 * - preserves dry village tiles for starter lantern, berry patch, and cottages
 * - leaves all non-creek outer edge midpoints connected to (5,5) via dry land or bridges
 */
const CREEK_TEMPLATES: CreekTemplate[] = [
  {
    name: 'sw_to_east',
    archetype: 'winding_creek',
    // Natural meandering river sweeping SW -> SE -> East with 2 bridges; rocky cliff bluff backs the NW ridge.
    creek: [
      { x: 0, y: 8 }, { x: 1, y: 8 }, { x: 2, y: 8 }, { x: 2, y: 7 },
      { x: 3, y: 7 }, { x: 4, y: 7 }, { x: 5, y: 7 }, { x: 6, y: 7 },
      { x: 7, y: 7 }, { x: 7, y: 6 }, { x: 7, y: 5 }, { x: 8, y: 5 },
      { x: 8, y: 4 }, { x: 9, y: 4 },
    ],
    bridges: [{ x: 4, y: 7 }, { x: 7, y: 5 }],
    cobbleStubs: [{ x: 5, y: 6 }, { x: 6, y: 5 }],
    cliffs: [
      { x: 1, y: 1 }, { x: 2, y: 1 }, { x: 3, y: 1 }, { x: 4, y: 1 },
      { x: 1, y: 2 }, { x: 2, y: 2 }, { x: 3, y: 2 }, { x: 4, y: 2 },
    ],
    starterLantern: { x: 4, y: 4 },
    starterBerry: { x: 4, y: 6 },
    starterCottage: { x: 6, y: 4 },
    extraCottage: { x: 3, y: 5 },
  },
  {
    name: 'nw_to_south',
    archetype: 'winding_creek',
    // Natural S-bend river sweeping NW -> West -> South -> East with 2 bridges; rocky cliff bluff backs the NE ridge.
    creek: [
      { x: 0, y: 3 }, { x: 1, y: 3 }, { x: 2, y: 3 }, { x: 2, y: 4 },
      { x: 2, y: 5 }, { x: 2, y: 6 }, { x: 3, y: 6 }, { x: 3, y: 7 },
      { x: 4, y: 7 }, { x: 5, y: 7 }, { x: 6, y: 7 }, { x: 6, y: 8 },
      { x: 7, y: 8 }, { x: 8, y: 8 }, { x: 9, y: 8 },
    ],
    bridges: [{ x: 2, y: 5 }, { x: 5, y: 7 }],
    cobbleStubs: [{ x: 4, y: 5 }, { x: 5, y: 6 }],
    cliffs: [
      { x: 5, y: 1 }, { x: 6, y: 1 }, { x: 7, y: 1 }, { x: 8, y: 1 },
      { x: 6, y: 2 }, { x: 7, y: 2 }, { x: 8, y: 2 }, { x: 8, y: 3 },
    ],
    starterLantern: { x: 6, y: 4 },
    starterBerry: { x: 4, y: 6 },
    starterCottage: { x: 4, y: 4 },
    extraCottage: { x: 7, y: 5 },
  },
  {
    name: 'forked_delta',
    archetype: 'forked_delta',
    // Y-shaped branching delta wrapping West, South, and East with room around the 3x3 village.
    creek: [
      { x: 0, y: 2 }, { x: 1, y: 2 }, { x: 2, y: 2 }, { x: 2, y: 3 },
      { x: 2, y: 4 }, { x: 2, y: 5 }, { x: 2, y: 6 }, { x: 2, y: 7 },
      { x: 2, y: 8 }, { x: 3, y: 8 }, { x: 4, y: 8 }, { x: 5, y: 8 },
      { x: 6, y: 8 }, { x: 7, y: 8 }, { x: 8, y: 8 }, { x: 8, y: 7 },
      { x: 8, y: 6 }, { x: 8, y: 5 }, { x: 8, y: 4 }, { x: 8, y: 3 },
      { x: 9, y: 3 },
      // South delta stem branching from (6,8)
      { x: 6, y: 9 },
    ],
    bridges: [{ x: 2, y: 5 }, { x: 5, y: 8 }, { x: 8, y: 5 }],
    cobbleStubs: [{ x: 4, y: 5 }, { x: 5, y: 6 }, { x: 6, y: 5 }],
    starterLantern: { x: 4, y: 4 },
    starterBerry: { x: 6, y: 4 },
    starterCottage: { x: 4, y: 6 },
    extraCottage: { x: 6, y: 6 },
  },
  {
    name: 'highland_ridge',
    archetype: 'highland_ridge',
    // Gentle shorter creek along the southern edge + elevated ridge crescent ~2 tiles from Hearth.
    creek: [
      { x: 0, y: 8 }, { x: 1, y: 8 }, { x: 2, y: 8 }, { x: 2, y: 7 },
      { x: 3, y: 7 }, { x: 4, y: 7 }, { x: 5, y: 7 }, { x: 6, y: 7 },
      { x: 7, y: 7 }, { x: 7, y: 8 }, { x: 8, y: 8 }, { x: 9, y: 8 },
    ],
    bridges: [{ x: 4, y: 7 }, { x: 6, y: 7 }],
    cobbleStubs: [{ x: 4, y: 6 }, { x: 6, y: 6 }],
    highGround: [
      { x: 3, y: 3 }, { x: 4, y: 3 }, { x: 5, y: 3 }, { x: 6, y: 3 },
      { x: 7, y: 3 }, { x: 3, y: 4 }, { x: 3, y: 5 }, { x: 7, y: 5 },
    ],
    cliffs: [
      { x: 2, y: 2 }, { x: 3, y: 2 }, { x: 4, y: 2 },
      { x: 6, y: 2 }, { x: 7, y: 2 }, { x: 8, y: 2 },
    ],
    starterLantern: { x: 4, y: 4 },
    starterBerry: { x: 6, y: 4 },
    starterCottage: { x: 5, y: 4 },
    extraCottage: { x: 7, y: 4 },
  },
  {
    name: 'north_to_southeast',
    archetype: 'winding_creek',
    // Curve around the west and south of the village, keeping both bridge approaches.
    creek: [
      { x: 2, y: 0 }, { x: 2, y: 1 }, { x: 2, y: 2 }, { x: 3, y: 2 },
      { x: 3, y: 3 }, { x: 3, y: 4 }, { x: 3, y: 5 }, { x: 3, y: 6 },
      { x: 3, y: 7 }, { x: 4, y: 7 }, { x: 5, y: 7 }, { x: 6, y: 7 },
      { x: 7, y: 7 }, { x: 8, y: 7 }, { x: 9, y: 7 },
    ],
    bridges: [{ x: 3, y: 3 }, { x: 6, y: 7 }],
    cobbleStubs: [{ x: 5, y: 6 }, { x: 5, y: 4 }],
    starterLantern: { x: 4, y: 4 },
    starterBerry: { x: 6, y: 4 },
    starterCottage: { x: 4, y: 6 },
    extraCottage: { x: 6, y: 6 },
  },
  {
    name: 'corner_refuge',
    archetype: 'corner_refuge',
    hearthPos: { x: 2, y: 7 },
    // Gentle curving creek guarding the Hearth's north and east flanks, opening a sweeping NE frontier.
    creek: [
      { x: 0, y: 4 }, { x: 1, y: 4 }, { x: 2, y: 4 }, { x: 3, y: 4 },
      { x: 3, y: 5 }, { x: 4, y: 5 }, { x: 4, y: 6 }, { x: 4, y: 7 },
      { x: 4, y: 8 }, { x: 5, y: 8 }, { x: 5, y: 9 },
    ],
    bridges: [{ x: 2, y: 4 }, { x: 4, y: 7 }],
    cobbleStubs: [{ x: 2, y: 6 }, { x: 3, y: 7 }],
    starterLantern: { x: 1, y: 6 },
    starterBerry: { x: 1, y: 8 },
    starterCottage: { x: 3, y: 8 },
    extraCottage: { x: 1, y: 7 },
  },
  {
    name: 'twin_bridges',
    archetype: 'twin_bridges',
    hearthPos: { x: 2, y: 5 },
    // Vertical meandering creek dividing the valley down columns 4..5 with 2 narrow choke bridges.
    creek: [
      { x: 5, y: 0 }, { x: 5, y: 1 }, { x: 4, y: 1 }, { x: 4, y: 2 },
      { x: 4, y: 3 }, { x: 4, y: 4 }, { x: 5, y: 4 }, { x: 5, y: 5 },
      { x: 5, y: 6 }, { x: 4, y: 6 }, { x: 4, y: 7 }, { x: 4, y: 8 },
      { x: 5, y: 8 }, { x: 5, y: 9 },
    ],
    bridges: [{ x: 4, y: 3 }, { x: 4, y: 7 }],
    cobbleStubs: [{ x: 3, y: 5 }, { x: 3, y: 4 }],
    starterLantern: { x: 1, y: 4 },
    starterBerry: { x: 1, y: 6 },
    starterCottage: { x: 3, y: 6 },
    extraCottage: { x: 2, y: 6 },
  },
  {
    name: 'open_clearing',
    archetype: 'open_clearing',
    hearthPos: { x: 5, y: 5 },
    // Wide open meadow with a compact southern creek and zero cliffs.
    creek: [
      { x: 2, y: 8 }, { x: 3, y: 8 }, { x: 4, y: 8 }, { x: 5, y: 8 },
      { x: 6, y: 8 }, { x: 7, y: 8 },
    ],
    bridges: [{ x: 4, y: 8 }, { x: 6, y: 8 }],
    cobbleStubs: [{ x: 5, y: 6 }, { x: 6, y: 5 }],
    starterLantern: { x: 4, y: 4 },
    starterBerry: { x: 6, y: 4 },
    starterCottage: { x: 4, y: 6 },
    extraCottage: { x: 6, y: 6 },
  },
];

const CANDIDATE_EDGE_TILES: GridPos[] = [3, 4, 5, 6].flatMap((i) => [
  { x: i, y: 0 }, // north
  { x: GRID_SIZE - 1, y: i }, // east
  { x: i, y: GRID_SIZE - 1 }, // south
  { x: 0, y: i }, // west
]);

/** Deterministic seeded PRNG (Mulberry32) with restorable state. */
export function createRng(seed: number) {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return Object.assign(next, {
    getState: () => state,
    setState: (savedState: number) => { state = savedState >>> 0; },
  });
}

function quadrantOf(pos: GridPos, hearthPos: GridPos = HEARTH_POS): string {
  const qx = pos.x >= hearthPos.x ? 'E' : 'W';
  const qy = pos.y >= hearthPos.y ? 'S' : 'N';
  return `${qy}${qx}`;
}

function isOrthogonallyAdjacentToCreek(pos: GridPos, creekSet: Set<string>): boolean {
  return CARDINAL_DIRS.some((d) => creekSet.has(tileKey(pos.x + d.x, pos.y + d.y)));
}

function isOnInnerBoard(pos: GridPos): boolean {
  return pos.x >= 1 && pos.x <= GRID_SIZE - 2 && pos.y >= 1 && pos.y <= GRID_SIZE - 2;
}

function isReachableByLandOrBridge(grid: TileNode[][], start: GridPos, goal: GridPos): boolean {
  const visited = new Set<string>([tileKey(start.x, start.y)]);
  const queue: GridPos[] = [start];

  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (cur.x === goal.x && cur.y === goal.y) return true;

    for (const dir of CARDINAL_DIRS) {
      const nx = cur.x + dir.x;
      const ny = cur.y + dir.y;
      if (!isInBounds(nx, ny)) continue;
      const key = tileKey(nx, ny);
      if (visited.has(key)) continue;

      const tile = grid[ny][nx];
      const isGoal = nx === goal.x && ny === goal.y;
      if (!isGoal && tile.terrain === 'creek' && tile.tileId !== 'bridge') continue;
      if (!isGoal && (tile.tileId === 'cottage' || tile.isCliff)) continue;

      visited.add(key);
      queue.push({ x: nx, y: ny });
    }
  }

  return false;
}

function chooseLandmarkPositions(
  grid: TileNode[][],
  creekSet: Set<string>,
  starterLantern: GridPos,
  rng: () => number,
  landmarkOrder: LandmarkKind[],
  hearthPos: GridPos = HEARTH_POS,
): Record<string, GridPos> {
  const isCenteredHearth = sameTile(hearthPos, HEARTH_POS);
  const maxHearthDist = isCenteredHearth ? 5.4 : 6.8;
  const minLanternDist = LANTERN_LIGHT_RADIUS + 0.25; // strictly dormant at start
  const minPairDist = 3.2;

  const isEligibleBase = (
    pos: GridPos,
    requireInner: boolean,
    minHearthDist: number,
    maxDist: number,
  ): boolean => {
    if (!isInBounds(pos.x, pos.y)) return false;
    if (requireInner && !isOnInnerBoard(pos)) return false;
    const tile = grid[pos.y][pos.x];
    if (tile.terrain === 'creek' || tile.isCliff) return false;
    if (tile.placed) return false;
    if (tile.tileId !== 'empty') return false;
    // Keep both banks around starter bridges clear of landmark models.
    if (CARDINAL_DIRS.some((d) => {
      const x = pos.x + d.x;
      const y = pos.y + d.y;
      return isInBounds(x, y) && grid[y][x].tileId === 'bridge';
    })) return false;
    const dHearth = gridDist(pos, hearthPos);
    if (dHearth < minHearthDist || dHearth > maxDist) return false;
    if (gridDist(pos, starterLantern) <= minLanternDist) return false;
    return true;
  };

  const shuffle = <T>(items: T[]): T[] => {
    const out = items.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  };

  const findTriple = (
    requireInner: boolean,
    minHearthDist: number,
    maxDist: number,
  ): Record<string, GridPos> | null => {
    const candidates: GridPos[] = [];
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const p = { x, y };
        if (isEligibleBase(p, requireInner, minHearthDist, maxDist)) candidates.push(p);
      }
    }

    const hasWatermill = landmarkOrder.includes('abandoned_watermill');
    const orderedIds: LandmarkKind[] = hasWatermill
      ? ['abandoned_watermill', ...landmarkOrder.filter((id) => id !== 'abandoned_watermill')]
      : landmarkOrder.slice();

    const creekAdjacent = shuffle(
      candidates.filter((p) => isOrthogonallyAdjacentToCreek(p, creekSet)),
    );
    const otherCandidates = shuffle(candidates);
    const primaryCandidates =
      hasWatermill && creekAdjacent.length > 0 ? creekAdjacent : otherCandidates;

    const [lm0, lm1, lm2] = orderedIds;

    // Prefer all 3 landmarks in distinct quadrants, then 2 quadrants, then any well-spaced triple.
    for (const mode of ['all', 'two', 'any'] as const) {
      for (const p0 of primaryCandidates) {
        const q0 = quadrantOf(p0, hearthPos);
        for (const p1 of otherCandidates) {
          if (gridDist(p0, p1) < minPairDist) continue;
          const q1 = quadrantOf(p1, hearthPos);
          if (mode === 'all' && q1 === q0) continue;

          for (const p2 of otherCandidates) {
            if (gridDist(p0, p2) < minPairDist) continue;
            if (gridDist(p1, p2) < minPairDist) continue;
            const q2 = quadrantOf(p2, hearthPos);
            if (mode !== 'any' && (q2 === q0 || q2 === q1)) continue;

            return {
              [lm0]: p0,
              [lm1]: p1,
              [lm2]: p2,
            };
          }
        }
      }
    }

    return null;
  };

  const picked =
    findTriple(true, 3.6, maxHearthDist) ??
    findTriple(false, 3.6, maxHearthDist) ??
    findTriple(true, 3.16, maxHearthDist) ??
    findTriple(false, 3.16, maxHearthDist) ??
    findTriple(false, 3.16, 8.0);
  if (picked) return picked;

  // Relax spacing only as a last resort, while retaining bridge clearance and
  // the watermill's preference for a creek bank.
  const available: GridPos[] = [];
  for (let y = 0; y < GRID_SIZE; y++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      const pos = { x, y };
      if (isEligibleBase(pos, false, 3.16, 12.0)) available.push(pos);
    }
  }
  const result: Record<string, GridPos> = {};
  const orderedIds = landmarkOrder.includes('abandoned_watermill')
    ? ['abandoned_watermill' as const, ...landmarkOrder.filter((id) => id !== 'abandoned_watermill')]
    : landmarkOrder;
  for (const id of orderedIds) {
    const index = id === 'abandoned_watermill'
      ? Math.max(0, available.findIndex((pos) => isOrthogonallyAdjacentToCreek(pos, creekSet)))
      : 0;
    const [pos] = available.splice(index, 1);
    if (!pos) throw new Error('Not enough safe tiles for landmarks');
    result[id] = pos;
  }
  return result;
}

function makeBaseTile(x: number, y: number, hearthPos: GridPos, rng: () => number): TileNode {
  const distFromHearth = gridDist({ x, y }, hearthPos);
  const edgeLift = Math.max(0, (distFromHearth - 2.0) * 0.025);
  const jitter = (rng() - 0.5) * 0.06;
  const elevation = Math.min(0.24, Math.max(0.08, 0.11 + edgeLift + jitter));

  return {
    gridPos: { x, y },
    terrain: 'wilderness',
    tileId: 'empty',
    placed: false,
    elevation,
    hp: 0,
    maxHp: 0,
    baseLightRadius: 0,
    currentLightRadius: 0,
    isConnectedToHearth: false,
    isSnuffed: false,
    wasDamagedThisNight: false,
    tetheredNeighbors: [],
    fireCooldown: 0,
    placedAtTime: 0,
    variant: rng(),
  };
}

function applyStructure(tile: TileNode, tileId: TileNode['tileId']): void {
  const spec = TILE_SPECS[tileId];
  tile.tileId = tileId;
  tile.hp = spec.maxHp;
  tile.maxHp = spec.maxHp;
  tile.baseLightRadius = spec.baseLightRadius;
  tile.isSnuffed = false;
  tile.placed = true;
}

/**
 * Generates a deterministic 10x10 Hearthlight map (`grid[y][x]`) with:
 * - Central Hearth at (5,5)
 * - Cleared 3x3 village around (5,5) with starter cottages, berry patch, and lantern post
 * - Continuous orthogonally connected winding Creek with 2 starter Timber Bridges
 * - 3 Dormant Landmarks in distinct outer regions (all unlit at run start)
 * - Verified land/bridge connectivity from all 4 outer edge midpoints to (5,5)
 */
export function generateMap(seed?: number): {
  grid: TileNode[][];
  landmarks: LandmarkNode[];
  creekTiles: GridPos[];
  seed: number;
  mapArchetype: MapArchetype;
  hearthPos: GridPos;
} {
  const resolvedSeed =
    seed !== undefined ? seed >>> 0 : Math.floor(Math.random() * 0x7fffffff) >>> 0;
  const rng = createRng(resolvedSeed);

  const rngTemplateIdx = Math.floor(rng() * CREEK_TEMPLATES.length);
  const templateIndex = resolvedSeed === 1 ? 0 : rngTemplateIdx;
  const template = CREEK_TEMPLATES[templateIndex];
  const hearthPos: GridPos = template.hearthPos ? { ...template.hearthPos } : { ...HEARTH_POS };

  // Build 10x10 grid indexed as grid[y][x].
  const grid: TileNode[][] = [];
  for (let y = 0; y < GRID_SIZE; y++) {
    const row: TileNode[] = [];
    for (let x = 0; x < GRID_SIZE; x++) {
      row.push(makeBaseTile(x, y, hearthPos, rng));
    }
    grid.push(row);
  }

  // Carve continuous Creek ribbon.
  const creekTiles: GridPos[] = template.creek.map((p) => ({ x: p.x, y: p.y }));
  const creekSet = new Set<string>();
  for (const pos of creekTiles) {
    if (pos.x === hearthPos.x && pos.y === hearthPos.y) continue;
    const tile = grid[pos.y][pos.x];
    tile.terrain = 'creek';
    tile.elevation = 0;
    tile.tileId = 'empty';
    creekSet.add(tileKey(pos.x, pos.y));
  }

  // Establish cleared 3x3 starter village around the Hearth.
  for (let y = hearthPos.y - 1; y <= hearthPos.y + 1; y++) {
    for (let x = hearthPos.x - 1; x <= hearthPos.x + 1; x++) {
      if (!isInBounds(x, y)) continue;
      const tile = grid[y][x];
      if (tile.terrain === 'creek') continue;
      tile.terrain = 'village';
      tile.placed = true;
      tile.elevation = 0.1 + rng() * 0.04;
    }
  }

  // Apply elevated ridge tiles (e.g. highland_ridge archetype) on dry non-Hearth land.
  if (template.highGround) {
    for (const pos of template.highGround) {
      if (!isInBounds(pos.x, pos.y)) continue;
      if (pos.x === hearthPos.x && pos.y === hearthPos.y) continue;
      const tile = grid[pos.y][pos.x];
      if (tile.terrain === 'creek') continue;
      tile.elevation = 0.28;
    }
  }

  // Apply rocky cliff wall tiles backing the valley to form organic chokepoints.
  if (template.cliffs) {
    for (const pos of template.cliffs) {
      if (!isInBounds(pos.x, pos.y)) continue;
      if (pos.x === hearthPos.x && pos.y === hearthPos.y) continue;
      const tile = grid[pos.y][pos.x];
      if (tile.terrain === 'creek' || tile.placed) continue;
      tile.isCliff = true;
      tile.elevation = 0.34;
    }
  }

  // Place Central Hearth.
  const hearth = grid[hearthPos.y][hearthPos.x];
  hearth.terrain = 'village';
  hearth.elevation = 0.12;
  applyStructure(hearth, 'hearth');
  hearth.baseLightRadius = HEARTH_LIGHT_RADIUS;
  hearth.currentLightRadius = HEARTH_LIGHT_RADIUS;
  hearth.isConnectedToHearth = true;

  // Place starter Timber Bridges and cobble approaches.
  for (const pos of template.cobbleStubs) {
    const tile = grid[pos.y][pos.x];
    if (tile.terrain !== 'creek') {
      tile.terrain = 'village';
      applyStructure(tile, 'cobble_path');
    }
  }
  for (const pos of template.bridges) {
    const tile = grid[pos.y][pos.x];
    tile.terrain = 'creek';
    tile.elevation = 0;
    applyStructure(tile, 'bridge');
  }

  // Place starter village props: lantern post (creates glowing tether on frame 1),
  // berry patch (Day 1 economy), and cozy cottages.
  const lanternTile = grid[template.starterLantern.y][template.starterLantern.x];
  if (lanternTile.terrain !== 'creek') {
    lanternTile.terrain = 'village';
    applyStructure(lanternTile, 'lantern_post');
  }

  const berryTile = grid[template.starterBerry.y][template.starterBerry.x];
  if (berryTile.terrain !== 'creek') {
    berryTile.terrain = 'village';
    applyStructure(berryTile, 'berry_patch');
  }

  const cottageTile = grid[template.starterCottage.y][template.starterCottage.x];
  if (cottageTile.terrain !== 'creek') {
    cottageTile.terrain = 'village';
    applyStructure(cottageTile, 'cottage');
  }

  const extraCottage = grid[template.extraCottage.y][template.extraCottage.x];
  if (extraCottage.terrain !== 'creek' && extraCottage.tileId === 'empty') {
    extraCottage.terrain = 'village';
    applyStructure(extraCottage, 'cottage');
  }

  // Safety pass: verify every candidate edge spawn tile (3..6 on all 4 edges) has a
  // land/bridge route to Hearth. If any were ever sealed off, bridge the closest creek tile along that axis.
  for (const spawn of CANDIDATE_EDGE_TILES) {
    const edgeTile = grid[spawn.y][spawn.x];
    if (edgeTile.terrain === 'creek') continue;
    if (isReachableByLandOrBridge(grid, spawn, hearthPos)) continue;
    const dx = Math.sign(hearthPos.x - spawn.x);
    const dy = Math.sign(hearthPos.y - spawn.y);
    let cx = spawn.x;
    let cy = spawn.y;
    while (cx !== hearthPos.x || cy !== hearthPos.y) {
      const t = grid[cy][cx];
      if (t.terrain === 'creek' && t.tileId !== 'bridge') {
        applyStructure(t, 'bridge');
      }
      if (cx !== hearthPos.x) cx += dx;
      else if (cy !== hearthPos.y) cy += dy;
    }
  }

  // Place 3 Dormant Landmarks in the outer sepia ring:
  // Keep seed 1 as the classic trio for consistent default previews.
  // For all other seeds, shuffle all 5 landmarks and pick 3.
  const allLandmarks: LandmarkKind[] = [
    'abandoned_watermill',
    'ancient_hollow_oak',
    'wild_blackberry_thicket',
    'sunken_bell_shrine',
    'old_apiary',
  ];
  let landmarkOrder: LandmarkKind[];
  if (resolvedSeed === 1) {
    landmarkOrder = ['abandoned_watermill', 'ancient_hollow_oak', 'wild_blackberry_thicket'];
  } else {
    const shuffled = allLandmarks.slice();
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    landmarkOrder = shuffled.slice(0, 3);
  }
  const lmPositions = chooseLandmarkPositions(
    grid,
    creekSet,
    template.starterLantern,
    rng,
    landmarkOrder,
    hearthPos,
  );

  const landmarks: LandmarkNode[] = landmarkOrder.map((landmarkId) => {
    const pos = lmPositions[landmarkId];
    const spec = LANDMARK_SPECS[landmarkId];
    const tile = grid[pos.y][pos.x];
    tile.landmarkId = landmarkId;
    tile.placed = false;
    tile.terrain = 'wilderness';
    tile.tileId = 'empty';
    if (landmarkId === 'ancient_hollow_oak') {
      tile.elevation = 0.28;
    }

    return {
      gridPos: { x: pos.x, y: pos.y },
      landmarkId,
      name: spec.name,
      description: spec.description,
      darkEffect: spec.darkEffect,
      isLit: false,
      berryYield: spec.berryYield,
      fireCooldown: 0,
      shrineReady: landmarkId === 'sunken_bell_shrine' ? true : undefined,
    };
  });

  // Rich Outer Soil: deterministically pick 5 dry, non-cliff, non-landmark, empty tiles
  // strictly outside Hearth light, preferring tiles adjacent to creeks or near landmarks.
  const richEligible: GridPos[] = [];
  for (let y = 0; y < GRID_SIZE; y++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      const tile = grid[y][x];
      if (tile.terrain === 'creek' || tile.isCliff || tile.landmarkId) continue;
      if (tile.placed || tile.tileId !== 'empty') continue;
      const p = { x, y };
      if (gridDist(p, hearthPos) < 3.2) continue;
      richEligible.push(p);
    }
  }
  const preferredRich: GridPos[] = [];
  const otherRich: GridPos[] = [];
  for (const p of richEligible) {
    const nearCreek = isOrthogonallyAdjacentToCreek(p, creekSet);
    const nearLandmark = landmarks.some((lm) => gridDist(p, lm.gridPos) <= 2.0);
    if (nearCreek || nearLandmark) preferredRich.push(p);
    else otherRich.push(p);
  }
  const shuffleRich = (arr: GridPos[]): GridPos[] => {
    const out = arr.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  };
  const orderedRich = [...shuffleRich(preferredRich), ...shuffleRich(otherRich)];
  const pickedRich: GridPos[] = [];
  for (const p of orderedRich) {
    if (pickedRich.length >= 5) break;
    if (pickedRich.every((prev) => gridDist(p, prev) >= 1.5)) {
      pickedRich.push(p);
    }
  }
  if (pickedRich.length < 5) {
    for (const p of orderedRich) {
      if (pickedRich.length >= 5) break;
      if (!pickedRich.some((prev) => sameTile(p, prev))) {
        pickedRich.push(p);
      }
    }
  }
  for (const p of pickedRich) {
    grid[p.y][p.x].isRichSoil = true;
  }

  // Establish the opening light network and visibility.
  recomputeNetwork(grid, landmarks, [], 0);
  for (let y = 0; y < GRID_SIZE; y++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      const tile = grid[y][x];
      tile.currentLightRadius =
        tile.isConnectedToHearth && !tile.isSnuffed ? tile.baseLightRadius : 0;
    }
  }

  return {
    grid,
    landmarks,
    creekTiles,
    seed: resolvedSeed,
    mapArchetype: template.archetype,
    hearthPos,
  };
}
