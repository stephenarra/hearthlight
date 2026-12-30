import {
  CARDINAL_DIRS,
  GRID_SIZE,
  FIRE_LIGHT_RADIUS,
  FIRE_POS,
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
  /** Optional custom Fire coordinate (defaults to FIRE_POS { x: 5, y: 5 }). */
  firePos?: GridPos;
  /** Orthogonally connected water tiles (river ribbon, delta, or compact ponds). */
  creek: GridPos[];
  /** Creek tiles crossed by starter Timber Bridges next to the village (2 or 3). */
  bridges: GridPos[];
  /** Dry village tiles forming cobble stubs from Fire (5,5) toward each bridge/approach. */
  cobbleStubs: GridPos[];
  /** Optional elevated ridge tiles set to elevation 0.28 (for high_hill). */
  highGround?: GridPos[];
  /** Impassable rocky cliff wall tiles forming natural valley chokepoints. */
  cliffs?: GridPos[];
  /** When true, do not extend edge creek tiles to the outer border (keeps interior ponds as ponds). */
  preservePonds?: boolean;
  /** When true, skip the automatic edge-to-Fire bridge carving pass (preserves island bands). */
  skipAutoBridge?: boolean;
  /** Pre-built neutral stone road tiles in 12x12 scaled coordinates. */
  causewayTiles?: [number, number][];
  /** Dry tile in the 3x3 starter village for the initial lit Lantern. */
  starterLantern: GridPos;
  /** Dry tile in the 3x3 starter village for the initial Berry Patch. */
  starterBerry: GridPos;
  /** Primary cozy cottage inside the 3x3 starter village. */
  starterCottage: GridPos;
  /** Optional second cottage just beside the village on dry ground. */
  extraCottage: GridPos;
}

/**
 * Hand-verified map templates around FIRE_POS (5,5) across 4 distinct archetypes:
 * - winding_creek (3 templates): continuous edge-to-edge creek ribbon with 2 bridges
 * - forked_river (1 template): Y-shaped branching delta wrapping 3 sides with 3 bridges
 * - high_hill (1 template): gentle shorter creek (2 bridges) + elevated ridge ring
 *
 * Each template:
 * - never touches (5,5)
 * - preserves dry village tiles for starter lantern, berry patch, and cottages
 * - leaves all non-creek outer edge midpoints connected to (5,5) via dry land or bridges
 */
const BASE_GRID_SIZE = 10;

function scaleTemplateToGrid(t: CreekTemplate): CreekTemplate {
  const pad = Math.floor((GRID_SIZE - BASE_GRID_SIZE) / 2);
  if (pad <= 0) return t;
  const shift = (p: GridPos): GridPos => ({ x: p.x + pad, y: p.y + pad });
  const creek: GridPos[] = [];
  const seen = new Set<string>();
  const addCreek = (p: GridPos) => {
    if (!isInBounds(p.x, p.y)) return;
    const k = tileKey(p.x, p.y);
    if (seen.has(k)) return;
    seen.add(k);
    creek.push(p);
  };
  for (const p of t.creek) {
    const sp = shift(p);
    addCreek(sp);
    if (!t.preservePonds) {
      if (p.x === 0) for (let x = sp.x - 1; x >= 0; x--) addCreek({ x, y: sp.y });
      if (p.x === BASE_GRID_SIZE - 1) for (let x = sp.x + 1; x < GRID_SIZE; x++) addCreek({ x, y: sp.y });
      if (p.y === 0) for (let y = sp.y - 1; y >= 0; y--) addCreek({ x: sp.x, y });
      if (p.y === BASE_GRID_SIZE - 1) for (let y = sp.y + 1; y < GRID_SIZE; y++) addCreek({ x: sp.x, y });
    }
  }
  return {
    ...t,
    firePos: t.firePos ? shift(t.firePos) : undefined,
    creek,
    bridges: t.bridges.map(shift),
    cobbleStubs: t.cobbleStubs.map(shift),
    highGround: t.highGround?.map(shift),
    cliffs: t.cliffs?.map(shift),
    starterLantern: shift(t.starterLantern),
    starterBerry: shift(t.starterBerry),
    starterCottage: shift(t.starterCottage),
    extraCottage: shift(t.extraCottage),
  };
}

const CREEK_TEMPLATES: CreekTemplate[] = (
[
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
    name: 'forked_river',
    archetype: 'forked_river',
    // Y-shaped branching delta wrapping West, South, and East with trimmer bends and cleaner West room.
    creek: [
      { x: 0, y: 4 }, { x: 1, y: 4 }, { x: 1, y: 5 }, { x: 1, y: 6 },
      { x: 1, y: 7 }, { x: 1, y: 8 }, { x: 2, y: 8 }, { x: 3, y: 8 },
      { x: 4, y: 8 }, { x: 5, y: 8 }, { x: 6, y: 8 }, { x: 7, y: 8 },
      { x: 8, y: 8 }, { x: 8, y: 7 }, { x: 8, y: 6 }, { x: 8, y: 5 },
      { x: 9, y: 5 },
      // South delta stem branching from (6,8)
      { x: 6, y: 9 },
    ],
    bridges: [{ x: 1, y: 6 }, { x: 5, y: 8 }, { x: 8, y: 6 }],
    cobbleStubs: [{ x: 4, y: 5 }, { x: 5, y: 6 }, { x: 6, y: 5 }],
    starterLantern: { x: 4, y: 4 },
    starterBerry: { x: 6, y: 4 },
    starterCottage: { x: 4, y: 6 },
    extraCottage: { x: 6, y: 6 },
  },
  {
    name: 'high_hill',
    archetype: 'high_hill',
    // Gentle shorter creek along the southern edge + elevated ridge crescent ~2 tiles from Fire.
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
    firePos: { x: 3, y: 6 },
    // Roomier SW corner bastion (~47 dry tiles) guarded on the north and east flanks with a sweeping NE frontier.
    creek: [
      { x: 0, y: 2 }, { x: 1, y: 2 }, { x: 2, y: 2 }, { x: 3, y: 2 },
      { x: 4, y: 2 }, { x: 4, y: 3 }, { x: 5, y: 3 }, { x: 5, y: 4 },
      { x: 5, y: 5 }, { x: 5, y: 6 }, { x: 5, y: 7 }, { x: 5, y: 8 },
      { x: 5, y: 9 },
    ],
    bridges: [{ x: 2, y: 2 }, { x: 5, y: 6 }],
    cobbleStubs: [{ x: 3, y: 5 }, { x: 4, y: 6 }],
    starterLantern: { x: 2, y: 5 },
    starterBerry: { x: 2, y: 7 },
    starterCottage: { x: 4, y: 7 },
    extraCottage: { x: 2, y: 6 },
  },
  {
    name: 'twin_bridges',
    archetype: 'twin_bridges',
    firePos: { x: 2, y: 5 },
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
    firePos: { x: 5, y: 5 },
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
  {
    name: 'twin_isles',
    archetype: 'twin_isles',
    firePos: { x: 5, y: 4 },
    skipAutoBridge: true,
    // Two parallel horizontal creeks splitting the board into 3 island bands.
    creek: [
      { x: 0, y: 2 }, { x: 1, y: 2 }, { x: 2, y: 2 }, { x: 3, y: 2 },
      { x: 4, y: 2 }, { x: 5, y: 2 }, { x: 6, y: 2 }, { x: 7, y: 2 },
      { x: 8, y: 2 }, { x: 9, y: 2 },
      { x: 0, y: 7 }, { x: 1, y: 7 }, { x: 2, y: 7 }, { x: 3, y: 7 },
      { x: 4, y: 7 }, { x: 5, y: 7 }, { x: 6, y: 7 }, { x: 7, y: 7 },
      { x: 8, y: 7 }, { x: 9, y: 7 },
    ],
    bridges: [{ x: 3, y: 2 }, { x: 7, y: 7 }],
    cobbleStubs: [{ x: 4, y: 4 }, { x: 6, y: 5 }],
    starterLantern: { x: 4, y: 3 },
    starterBerry: { x: 6, y: 3 },
    starterCottage: { x: 4, y: 5 },
    extraCottage: { x: 6, y: 4 },
  },
  {
    name: 'stone_gorge',
    archetype: 'stone_gorge',
    firePos: { x: 5, y: 5 },
    // Twin cliff corridors creating serpentine firing lanes with a light southern brook.
    creek: [
      { x: 2, y: 8 }, { x: 3, y: 8 }, { x: 4, y: 8 }, { x: 5, y: 8 },
      { x: 6, y: 8 }, { x: 7, y: 8 },
    ],
    bridges: [{ x: 4, y: 8 }, { x: 6, y: 8 }],
    cobbleStubs: [{ x: 5, y: 6 }, { x: 6, y: 5 }],
    highGround: [
      { x: 4, y: 3 }, { x: 5, y: 3 }, { x: 6, y: 3 },
    ],
    cliffs: [
      // NW ridge
      { x: 0, y: 1 }, { x: 1, y: 1 }, { x: 2, y: 1 }, { x: 2, y: 2 },
      // NE ridge
      { x: 7, y: 1 }, { x: 8, y: 1 }, { x: 9, y: 1 }, { x: 7, y: 2 },
      // Mid-west canyon wall
      { x: 1, y: 4 }, { x: 2, y: 4 },
      // Mid-east canyon wall
      { x: 7, y: 4 }, { x: 8, y: 4 },
      // SW bastion
      { x: 0, y: 7 }, { x: 1, y: 7 },
      // SE bastion
      { x: 8, y: 7 }, { x: 9, y: 7 },
    ],
    starterLantern: { x: 4, y: 4 },
    starterBerry: { x: 6, y: 4 },
    starterCottage: { x: 4, y: 6 },
    extraCottage: { x: 6, y: 6 },
  },
  {
    name: 'ancient_causeway',
    archetype: 'ancient_causeway',
    firePos: { x: 5, y: 5 },
    // Gentle southern creek plus a pre-built neutral stone road sweeping past the village.
    creek: [
      { x: 0, y: 7 }, { x: 1, y: 7 }, { x: 2, y: 7 }, { x: 2, y: 8 },
      { x: 3, y: 8 }, { x: 4, y: 8 }, { x: 5, y: 8 }, { x: 6, y: 8 },
      { x: 7, y: 8 }, { x: 8, y: 8 }, { x: 8, y: 9 },
    ],
    bridges: [{ x: 3, y: 8 }, { x: 6, y: 8 }],
    cobbleStubs: [{ x: 5, y: 6 }, { x: 4, y: 5 }],
    causewayTiles: [
      [1, 4], [2, 4], [3, 4], [4, 4], [5, 4], [6, 4],
      [7, 4], [8, 4], [9, 4], [9, 5], [9, 6], [9, 7],
      [10, 7],
    ],
    cliffs: [
      { x: 1, y: 1 }, { x: 2, y: 1 }, { x: 3, y: 1 },
    ],
    starterLantern: { x: 4, y: 4 },
    starterBerry: { x: 6, y: 4 },
    starterCottage: { x: 4, y: 6 },
    extraCottage: { x: 6, y: 6 },
  },
  {
    name: 'mire_pools',
    archetype: 'mire_pools',
    firePos: { x: 5, y: 5 },
    preservePonds: true,
    // Four scattered interior ponds tucked between rich dry soil islands.
    creek: [
      // NW pond
      { x: 1, y: 2 }, { x: 2, y: 2 }, { x: 2, y: 3 },
      // NE pond
      { x: 7, y: 1 }, { x: 8, y: 1 }, { x: 7, y: 2 },
      // SW pond
      { x: 2, y: 7 }, { x: 3, y: 7 }, { x: 2, y: 8 }, { x: 3, y: 8 },
      // SE pond
      { x: 7, y: 6 }, { x: 8, y: 6 }, { x: 8, y: 7 },
    ],
    bridges: [{ x: 3, y: 7 }, { x: 7, y: 6 }],
    cobbleStubs: [{ x: 4, y: 6 }, { x: 6, y: 6 }],
    starterLantern: { x: 5, y: 4 },
    starterBerry: { x: 5, y: 6 },
    starterCottage: { x: 4, y: 4 },
    extraCottage: { x: 6, y: 4 },
  },
  {
    name: 'third_path',
    archetype: 'third_path',
    firePos: { x: 5, y: 5 },
    // Wide open woodland on west, north, and east (plus south) for Path 1, 2, and 3 without collisions.
    creek: [
      { x: 6, y: 9 }, { x: 6, y: 8 }, { x: 7, y: 8 }, { x: 8, y: 8 },
      { x: 9, y: 8 },
    ],
    bridges: [{ x: 6, y: 8 }, { x: 8, y: 8 }],
    cobbleStubs: [{ x: 5, y: 4 }, { x: 4, y: 5 }],
    starterLantern: { x: 4, y: 4 },
    starterBerry: { x: 6, y: 4 },
    starterCottage: { x: 4, y: 6 },
    extraCottage: { x: 6, y: 6 },
  },
] as CreekTemplate[]).map(scaleTemplateToGrid);

const FIXED_SEED_TEMPLATE_NAMES: Record<number, string> = {
  1: 'sw_to_east',
  8: 'nw_to_south',
  6: 'north_to_southeast',
  12: 'forked_river',
  14: 'high_hill',
  2: 'corner_refuge',
  9021: 'twin_bridges',
  9003: 'open_clearing',
  701: 'twin_isles',
  702: 'stone_gorge',
  703: 'ancient_causeway',
  704: 'mire_pools',
  705: 'third_path',
};

const EDGE_MID = Math.floor(GRID_SIZE / 2);
const CANDIDATE_EDGE_TILES: GridPos[] = [EDGE_MID - 2, EDGE_MID - 1, EDGE_MID, EDGE_MID + 1].flatMap((i) => [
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

function quadrantOf(pos: GridPos, firePos: GridPos = FIRE_POS): string {
  const qx = pos.x >= firePos.x ? 'E' : 'W';
  const qy = pos.y >= firePos.y ? 'S' : 'N';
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
  firePos: GridPos = FIRE_POS,
): Record<string, GridPos> {
  const isCenteredFire = sameTile(firePos, FIRE_POS);
  const maxFireDist = isCenteredFire ? 6.4 : 7.4;
  const minLanternDist = LANTERN_LIGHT_RADIUS + 0.25; // strictly dormant at start
  const minPairDist = 3.2;

  const isEligibleBase = (
    pos: GridPos,
    requireInner: boolean,
    minFireDist: number,
    maxDist: number,
  ): boolean => {
    if (!isInBounds(pos.x, pos.y)) return false;
    if (requireInner && !isOnInnerBoard(pos)) return false;
    const tile = grid[pos.y][pos.x];
    if (tile.terrain === 'creek' || tile.isCliff || tile.isCauseway) return false;
    if (tile.placed) return false;
    if (tile.tileId !== 'meadow') return false;
    // Keep both banks around starter bridges clear of landmark models.
    if (CARDINAL_DIRS.some((d) => {
      const x = pos.x + d.x;
      const y = pos.y + d.y;
      return isInBounds(x, y) && grid[y][x].tileId === 'bridge';
    })) return false;
    const dFire = gridDist(pos, firePos);
    if (dFire < minFireDist || dFire > maxDist) return false;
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
    minFireDist: number,
    maxDist: number,
  ): Record<string, GridPos> | null => {
    const candidates: GridPos[] = [];
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const p = { x, y };
        if (isEligibleBase(p, requireInner, minFireDist, maxDist)) candidates.push(p);
      }
    }

    const hasWatermill = landmarkOrder.includes('old_watermill');
    const orderedIds: LandmarkKind[] = hasWatermill
      ? ['old_watermill', ...landmarkOrder.filter((id) => id !== 'old_watermill')]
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
        const q0 = quadrantOf(p0, firePos);
        for (const p1 of otherCandidates) {
          if (gridDist(p0, p1) < minPairDist) continue;
          const q1 = quadrantOf(p1, firePos);
          if (mode === 'all' && q1 === q0) continue;

          for (const p2 of otherCandidates) {
            if (gridDist(p0, p2) < minPairDist) continue;
            if (gridDist(p1, p2) < minPairDist) continue;
            const q2 = quadrantOf(p2, firePos);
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
    findTriple(true, 4.2, maxFireDist) ??
    findTriple(false, 4.2, maxFireDist) ??
    findTriple(true, 3.16, maxFireDist) ??
    findTriple(false, 3.16, maxFireDist) ??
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
  const orderedIds = landmarkOrder.includes('old_watermill')
    ? ['old_watermill' as const, ...landmarkOrder.filter((id) => id !== 'old_watermill')]
    : landmarkOrder;
  for (const id of orderedIds) {
    const index = id === 'old_watermill'
      ? Math.max(0, available.findIndex((pos) => isOrthogonallyAdjacentToCreek(pos, creekSet)))
      : 0;
    const [pos] = available.splice(index, 1);
    if (!pos) throw new Error('Not enough safe tiles for landmarks');
    result[id] = pos;
  }
  return result;
}

function makeBaseTile(x: number, y: number, firePos: GridPos, rng: () => number): TileNode {
  const distFromFire = gridDist({ x, y }, firePos);
  const edgeLift = Math.max(0, (distFromFire - 2.0) * 0.025);
  const jitter = (rng() - 0.5) * 0.06;
  const elevation = Math.min(0.24, Math.max(0.08, 0.11 + edgeLift + jitter));

  return {
    gridPos: { x, y },
    terrain: 'wilderness',
    tileId: 'meadow',
    placed: false,
    elevation,
    hp: 0,
    maxHp: 0,
    baseLightRadius: 0,
    currentLightRadius: 0,
    isConnectedToFire: false,
    isPutOut: false,
    wasDamagedThisNight: false,
    linkedNeighbors: [],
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
  tile.isPutOut = false;
  tile.placed = true;
}

/**
 * Generates a deterministic 10x10 woodland map (`grid[y][x]`) with:
 * - Fire at (5,5)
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
  firePos: GridPos;
} {
  const resolvedSeed =
    seed !== undefined ? seed >>> 0 : Math.floor(Math.random() * 0x7fffffff) >>> 0;
  const rng = createRng(resolvedSeed);

  const rngTemplateIdx = Math.floor(rng() * CREEK_TEMPLATES.length);
  const pinnedName = FIXED_SEED_TEMPLATE_NAMES[resolvedSeed];
  const pinnedIdx = pinnedName
    ? CREEK_TEMPLATES.findIndex((t) => t.name === pinnedName)
    : -1;
  const templateIndex = pinnedIdx >= 0 ? pinnedIdx : rngTemplateIdx;
  const template = CREEK_TEMPLATES[templateIndex];
  const firePos: GridPos = template.firePos ? { ...template.firePos } : { ...FIRE_POS };

  // Build 10x10 grid indexed as grid[y][x].
  const grid: TileNode[][] = [];
  for (let y = 0; y < GRID_SIZE; y++) {
    const row: TileNode[] = [];
    for (let x = 0; x < GRID_SIZE; x++) {
      row.push(makeBaseTile(x, y, firePos, rng));
    }
    grid.push(row);
  }

  // Carve continuous Creek ribbon.
  const creekTiles: GridPos[] = template.creek.map((p) => ({ x: p.x, y: p.y }));
  const creekSet = new Set<string>();
  for (const pos of creekTiles) {
    if (pos.x === firePos.x && pos.y === firePos.y) continue;
    const tile = grid[pos.y][pos.x];
    tile.terrain = 'creek';
    tile.elevation = 0;
    tile.tileId = 'meadow';
    creekSet.add(tileKey(pos.x, pos.y));
  }

  // Establish cleared 3x3 starter village around the Fire.
  for (let y = firePos.y - 1; y <= firePos.y + 1; y++) {
    for (let x = firePos.x - 1; x <= firePos.x + 1; x++) {
      if (!isInBounds(x, y)) continue;
      const tile = grid[y][x];
      if (tile.terrain === 'creek') continue;
      tile.terrain = 'village';
      tile.placed = true;
      tile.elevation = 0.1 + rng() * 0.04;
    }
  }

  // Apply elevated ridge tiles (e.g. high_hill archetype) on dry non-Fire land.
  if (template.highGround) {
    for (const pos of template.highGround) {
      if (!isInBounds(pos.x, pos.y)) continue;
      if (pos.x === firePos.x && pos.y === firePos.y) continue;
      const tile = grid[pos.y][pos.x];
      if (tile.terrain === 'creek') continue;
      tile.elevation = 0.28;
    }
  }

  // Apply rocky cliff wall tiles backing the valley to form organic chokepoints.
  if (template.cliffs) {
    for (const pos of template.cliffs) {
      if (!isInBounds(pos.x, pos.y)) continue;
      if (pos.x === firePos.x && pos.y === firePos.y) continue;
      const tile = grid[pos.y][pos.x];
      if (tile.terrain === 'creek' || tile.placed) continue;
      tile.isCliff = true;
      tile.elevation = 0.34;
    }
  }

  // Apply pre-built neutral causeway road tiles (12x12 coordinates).
  if (template.causewayTiles) {
    for (const [cx, cy] of template.causewayTiles) {
      if (!isInBounds(cx, cy)) continue;
      if (cx === firePos.x && cy === firePos.y) continue;
      const tile = grid[cy][cx];
      if (tile.terrain === 'creek' || tile.isCliff) continue;
      tile.isCauseway = true;
      tile.terrain = 'wilderness';
      tile.elevation = 0.12;
    }
  }

  // Place Fire.
  const fire = grid[firePos.y][firePos.x];
  fire.terrain = 'village';
  fire.elevation = 0.12;
  applyStructure(fire, 'fire');
  fire.baseLightRadius = FIRE_LIGHT_RADIUS;
  fire.currentLightRadius = FIRE_LIGHT_RADIUS;
  fire.isConnectedToFire = true;

  // Place starter Timber Bridges and cobble approaches.
  for (const pos of template.cobbleStubs) {
    const tile = grid[pos.y][pos.x];
    if (tile.terrain !== 'creek') {
      tile.terrain = 'village';
      applyStructure(tile, 'path');
    }
  }
  for (const pos of template.bridges) {
    const tile = grid[pos.y][pos.x];
    tile.terrain = 'creek';
    tile.elevation = 0;
    applyStructure(tile, 'bridge');
  }

  // Place starter village props: lantern post (creates glowing link on frame 1),
  // berry patch (Day 1 economy), and cozy cottages.
  const lanternTile = grid[template.starterLantern.y][template.starterLantern.x];
  if (lanternTile.terrain !== 'creek') {
    lanternTile.terrain = 'village';
    applyStructure(lanternTile, 'lantern');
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
  if (extraCottage.terrain !== 'creek' && extraCottage.tileId === 'meadow') {
    extraCottage.terrain = 'village';
    applyStructure(extraCottage, 'cottage');
  }

  // Safety pass: verify every candidate edge spawn tile (3..6 on all 4 edges) has a
  // land/bridge route to Fire. If any were ever sealed off, bridge the closest creek tile along that axis.
  if (!template.skipAutoBridge) {
    for (const spawn of CANDIDATE_EDGE_TILES) {
      const edgeTile = grid[spawn.y][spawn.x];
      if (edgeTile.terrain === 'creek') continue;
      if (isReachableByLandOrBridge(grid, spawn, firePos)) continue;
      const dx = Math.sign(firePos.x - spawn.x);
      const dy = Math.sign(firePos.y - spawn.y);
      let cx = spawn.x;
      let cy = spawn.y;
      while (cx !== firePos.x || cy !== firePos.y) {
        const t = grid[cy][cx];
        if (t.terrain === 'creek' && t.tileId !== 'bridge') {
          applyStructure(t, 'bridge');
        }
        if (cx !== firePos.x) cx += dx;
        else if (cy !== firePos.y) cy += dy;
      }
    }
  } else {
    // Preserve intentional island bands, while still ensuring Fire is reachable from
    // at least one outer edge via a valid crossing if no starter bridge already opens it.
    const anyReachable = CANDIDATE_EDGE_TILES.some(
      (spawn) => grid[spawn.y][spawn.x].terrain !== 'creek' && isReachableByLandOrBridge(grid, spawn, firePos),
    );
    if (!anyReachable) {
      const target = CANDIDATE_EDGE_TILES.find((spawn) => grid[spawn.y][spawn.x].terrain !== 'creek');
      if (target) {
        const dx = Math.sign(firePos.x - target.x);
        const dy = Math.sign(firePos.y - target.y);
        let cx = target.x;
        let cy = target.y;
        while (cx !== firePos.x || cy !== firePos.y) {
          const t = grid[cy][cx];
          if (t.terrain === 'creek' && t.tileId !== 'bridge') {
            applyStructure(t, 'bridge');
          }
          if (cx !== firePos.x) cx += dx;
          else if (cy !== firePos.y) cy += dy;
        }
      }
    }
  }

  // Place 3 Dormant Landmarks in the outer sepia ring:
  // Keep seed 1 as the classic trio for consistent default previews.
  // For all other seeds, shuffle all 5 landmarks and pick 3.
  const allLandmarks: LandmarkKind[] = [
    'old_watermill',
    'hollow_oak',
    'blackberry_bush',
    'sunken_bell',
    'old_bee_house',
  ];
  let landmarkOrder: LandmarkKind[];
  if (resolvedSeed === 1) {
    landmarkOrder = ['old_watermill', 'hollow_oak', 'blackberry_bush'];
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
    firePos,
  );

  const landmarks: LandmarkNode[] = landmarkOrder.map((landmarkId) => {
    const pos = lmPositions[landmarkId];
    const spec = LANDMARK_SPECS[landmarkId];
    const tile = grid[pos.y][pos.x];
    tile.landmarkId = landmarkId;
    tile.placed = false;
    tile.terrain = 'wilderness';
    tile.tileId = 'meadow';
    if (landmarkId === 'hollow_oak') {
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
      shrineReady: landmarkId === 'sunken_bell' ? true : undefined,
    };
  });

  // Establish the opening light network and visibility.
  recomputeNetwork(grid, landmarks, [], 0);
  for (let y = 0; y < GRID_SIZE; y++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      const tile = grid[y][x];
      tile.currentLightRadius =
        tile.isConnectedToFire && !tile.isPutOut ? tile.baseLightRadius : 0;
    }
  }

  return {
    grid,
    landmarks,
    creekTiles,
    seed: resolvedSeed,
    mapArchetype: template.archetype,
    firePos,
  };
}
