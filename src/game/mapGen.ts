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
  /** Orthogonally connected water tiles (river ribbon, delta, or compact ponds). */
  creek: GridPos[];
  /** Creek tiles crossed by starter Timber Bridges next to the village (2 or 3). */
  bridges: GridPos[];
  /** Dry village tiles forming cobble stubs from Hearth (5,5) toward each bridge/approach. */
  cobbleStubs: GridPos[];
  /** Optional elevated ridge tiles set to elevation 0.28 (for highland_ridge). */
  highGround?: GridPos[];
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
 * - winding_creek (4 templates): continuous edge-to-edge creek ribbon with 2 bridges
 * - forked_delta (1 template): Y-shaped branching delta wrapping 3 sides with 3 bridges
 * - highland_ridge (1 template): gentle shorter creek (2 bridges) + elevated ridge ring
 * - twin_ponds (1 template): two separate compact 6-tile ponds with wide open center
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
    creek: [
      { x: 0, y: 7 }, { x: 1, y: 7 }, { x: 2, y: 7 }, { x: 3, y: 7 },
      { x: 4, y: 7 }, { x: 5, y: 7 }, { x: 6, y: 7 }, { x: 7, y: 7 },
      { x: 7, y: 6 }, { x: 7, y: 5 }, { x: 7, y: 4 }, { x: 8, y: 4 },
      { x: 8, y: 3 }, { x: 9, y: 3 },
    ],
    bridges: [{ x: 5, y: 7 }, { x: 7, y: 5 }],
    cobbleStubs: [{ x: 5, y: 6 }, { x: 6, y: 5 }],
    starterLantern: { x: 4, y: 4 },
    starterBerry: { x: 4, y: 6 },
    starterCottage: { x: 6, y: 4 },
    extraCottage: { x: 3, y: 4 },
  },
  {
    name: 'nw_to_south',
    archetype: 'winding_creek',
    creek: [
      { x: 0, y: 3 }, { x: 1, y: 3 }, { x: 2, y: 3 }, { x: 3, y: 3 },
      { x: 3, y: 4 }, { x: 3, y: 5 }, { x: 3, y: 6 }, { x: 4, y: 6 },
      { x: 4, y: 7 }, { x: 5, y: 7 }, { x: 6, y: 7 }, { x: 6, y: 8 },
      { x: 6, y: 9 },
    ],
    bridges: [{ x: 3, y: 5 }, { x: 5, y: 7 }],
    cobbleStubs: [{ x: 4, y: 5 }, { x: 5, y: 6 }],
    starterLantern: { x: 6, y: 4 },
    starterBerry: { x: 6, y: 6 },
    starterCottage: { x: 4, y: 4 },
    extraCottage: { x: 7, y: 4 },
  },
  {
    name: 'north_to_sw',
    archetype: 'winding_creek',
    creek: [
      { x: 6, y: 0 }, { x: 6, y: 1 }, { x: 6, y: 2 }, { x: 7, y: 2 },
      { x: 7, y: 3 }, { x: 7, y: 4 }, { x: 7, y: 5 }, { x: 7, y: 6 },
      { x: 6, y: 6 }, { x: 6, y: 7 }, { x: 5, y: 7 }, { x: 4, y: 7 },
      { x: 3, y: 7 }, { x: 3, y: 8 }, { x: 2, y: 8 }, { x: 1, y: 8 },
      { x: 0, y: 8 },
    ],
    bridges: [{ x: 7, y: 5 }, { x: 5, y: 7 }],
    cobbleStubs: [{ x: 6, y: 5 }, { x: 5, y: 6 }],
    starterLantern: { x: 4, y: 4 },
    starterBerry: { x: 4, y: 6 },
    starterCottage: { x: 6, y: 4 },
    extraCottage: { x: 3, y: 4 },
  },
  {
    name: 'south_to_ne',
    archetype: 'winding_creek',
    creek: [
      { x: 2, y: 9 }, { x: 2, y: 8 }, { x: 2, y: 7 }, { x: 3, y: 7 },
      { x: 3, y: 6 }, { x: 3, y: 5 }, { x: 3, y: 4 }, { x: 4, y: 4 },
      { x: 4, y: 3 }, { x: 5, y: 3 }, { x: 6, y: 3 }, { x: 7, y: 3 },
      { x: 7, y: 2 }, { x: 8, y: 2 }, { x: 8, y: 1 }, { x: 9, y: 1 },
    ],
    bridges: [{ x: 3, y: 5 }, { x: 5, y: 3 }],
    cobbleStubs: [{ x: 4, y: 5 }, { x: 5, y: 4 }],
    starterLantern: { x: 6, y: 6 },
    starterBerry: { x: 4, y: 6 },
    starterCottage: { x: 6, y: 4 },
    extraCottage: { x: 7, y: 6 },
  },
  {
    name: 'forked_delta',
    archetype: 'forked_delta',
    // Y-shaped branching delta wrapping West, South, and East of (5,5) with a stem exiting (6,9).
    // All 3 bridges have dry land on opposite cardinal sides and keep every edge connected.
    creek: [
      { x: 0, y: 3 }, { x: 1, y: 3 }, { x: 2, y: 3 }, { x: 3, y: 3 },
      { x: 3, y: 4 }, { x: 3, y: 5 }, { x: 3, y: 6 }, { x: 3, y: 7 },
      { x: 4, y: 7 }, { x: 5, y: 7 }, { x: 6, y: 7 }, { x: 7, y: 7 },
      { x: 7, y: 6 }, { x: 7, y: 5 }, { x: 7, y: 4 }, { x: 7, y: 3 },
      { x: 8, y: 3 }, { x: 9, y: 3 },
      // South delta stem branching from (6,7)
      { x: 6, y: 8 }, { x: 6, y: 9 },
    ],
    bridges: [{ x: 3, y: 5 }, { x: 5, y: 7 }, { x: 7, y: 5 }],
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
    starterLantern: { x: 4, y: 4 },
    starterBerry: { x: 6, y: 4 },
    starterCottage: { x: 5, y: 4 },
    extraCottage: { x: 7, y: 4 },
  },
  {
    name: 'twin_ponds',
    archetype: 'twin_ponds',
    // Two separate compact 6-tile ponds (NW and SE) with wide open central approaches.
    creek: [
      // NW pond (3x2)
      { x: 1, y: 2 }, { x: 2, y: 2 }, { x: 3, y: 2 },
      { x: 1, y: 3 }, { x: 2, y: 3 }, { x: 3, y: 3 },
      // SE pond (3x2)
      { x: 6, y: 7 }, { x: 7, y: 7 }, { x: 8, y: 7 },
      { x: 6, y: 8 }, { x: 7, y: 8 }, { x: 8, y: 8 },
    ],
    bridges: [{ x: 3, y: 3 }, { x: 6, y: 7 }],
    cobbleStubs: [{ x: 5, y: 6 }, { x: 5, y: 4 }],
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

/**
 * Deterministic seeded PRNG (Mulberry32). Returns values in [0, 1).
 */
export function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function quadrantOf(pos: GridPos): string {
  const qx = pos.x >= HEARTH_POS.x ? 'E' : 'W';
  const qy = pos.y >= HEARTH_POS.y ? 'S' : 'N';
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
      if (!isGoal && tile.tileId === 'cottage') continue;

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
): Record<string, GridPos> {
  const minHearthDist = 3.16; // strictly outside Hearth's 3.0 + 0.15 radius
  const maxHearthDist = 4.6;
  const minLanternDist = LANTERN_LIGHT_RADIUS + 0.25; // strictly dormant at start
  const minPairDist = 3.2;

  const isEligibleBase = (pos: GridPos, requireInner: boolean): boolean => {
    if (!isInBounds(pos.x, pos.y)) return false;
    if (requireInner && !isOnInnerBoard(pos)) return false;
    const tile = grid[pos.y][pos.x];
    if (tile.terrain === 'creek') return false;
    if (tile.placed) return false;
    if (tile.tileId !== 'empty') return false;
    const dHearth = gridDist(pos, HEARTH_POS);
    if (dHearth < minHearthDist || dHearth > maxHearthDist) return false;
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

  const findTriple = (requireInner: boolean): Record<string, GridPos> | null => {
    const candidates: GridPos[] = [];
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const p = { x, y };
        if (isEligibleBase(p, requireInner)) candidates.push(p);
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

    // First pass: prefer all 3 landmarks in distinct quadrants.
    for (const distinctAll of [true, false]) {
      for (const p0 of primaryCandidates) {
        const q0 = quadrantOf(p0);
        for (const p1 of otherCandidates) {
          if (gridDist(p0, p1) < minPairDist) continue;
          const q1 = quadrantOf(p1);
          if (distinctAll && q1 === q0) continue;

          for (const p2 of otherCandidates) {
            if (gridDist(p0, p2) < minPairDist) continue;
            if (gridDist(p1, p2) < minPairDist) continue;
            const q2 = quadrantOf(p2);
            if (q2 === q0 || q2 === q1) continue;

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

  const picked = findTriple(true) ?? findTriple(false);
  if (picked) return picked;

  // Deterministic ultimate fallback guaranteed to satisfy adjacency on template 0.
  return {
    [landmarkOrder[0]]: { x: 8, y: 2 },
    [landmarkOrder[1]]: { x: 2, y: 2 },
    [landmarkOrder[2]]: { x: 2, y: 8 },
  };
}

function makeBaseTile(x: number, y: number, rng: () => number): TileNode {
  const distFromHearth = gridDist({ x, y }, HEARTH_POS);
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
} {
  const resolvedSeed =
    seed !== undefined ? seed >>> 0 : Math.floor(Math.random() * 0x7fffffff) >>> 0;
  const rng = createRng(resolvedSeed);

  const templateIndex = Math.floor(rng() * CREEK_TEMPLATES.length);
  const template = CREEK_TEMPLATES[templateIndex];

  // Build 10x10 grid indexed as grid[y][x].
  const grid: TileNode[][] = [];
  for (let y = 0; y < GRID_SIZE; y++) {
    const row: TileNode[] = [];
    for (let x = 0; x < GRID_SIZE; x++) {
      row.push(makeBaseTile(x, y, rng));
    }
    grid.push(row);
  }

  // Carve continuous Creek ribbon.
  const creekTiles: GridPos[] = template.creek.map((p) => ({ x: p.x, y: p.y }));
  const creekSet = new Set<string>();
  for (const pos of creekTiles) {
    if (pos.x === HEARTH_POS.x && pos.y === HEARTH_POS.y) continue;
    const tile = grid[pos.y][pos.x];
    tile.terrain = 'creek';
    tile.elevation = 0;
    tile.tileId = 'empty';
    creekSet.add(tileKey(pos.x, pos.y));
  }

  // Establish cleared 3x3 starter village around (5,5).
  for (let y = HEARTH_POS.y - 1; y <= HEARTH_POS.y + 1; y++) {
    for (let x = HEARTH_POS.x - 1; x <= HEARTH_POS.x + 1; x++) {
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
      if (pos.x === HEARTH_POS.x && pos.y === HEARTH_POS.y) continue;
      const tile = grid[pos.y][pos.x];
      if (tile.terrain === 'creek') continue;
      tile.elevation = 0.28;
    }
  }

  // Place Central Hearth at (5,5).
  const hearth = grid[HEARTH_POS.y][HEARTH_POS.x];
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
      isLit: false,
      berryYield: spec.berryYield,
      fireCooldown: 0,
      shrineReady: landmarkId === 'sunken_bell_shrine' ? true : undefined,
    };
  });

  // Safety pass: verify every candidate edge spawn tile (3..6 on all 4 edges) has a
  // land/bridge route to Hearth. If any were ever sealed off, bridge the closest creek tile along that axis.
  for (const spawn of CANDIDATE_EDGE_TILES) {
    const edgeTile = grid[spawn.y][spawn.x];
    if (edgeTile.terrain === 'creek' || edgeTile.landmarkId) continue;
    if (isReachableByLandOrBridge(grid, spawn, HEARTH_POS)) continue;
    const dx = Math.sign(HEARTH_POS.x - spawn.x);
    const dy = Math.sign(HEARTH_POS.y - spawn.y);
    let cx = spawn.x;
    let cy = spawn.y;
    while (cx !== HEARTH_POS.x || cy !== HEARTH_POS.y) {
      const t = grid[cy][cx];
      if (t.terrain === 'creek' && t.tileId !== 'bridge') {
        applyStructure(t, 'bridge');
      }
      if (cx !== HEARTH_POS.x) cx += dx;
      else if (cy !== HEARTH_POS.y) cy += dy;
    }
  }

  // Compute initial light network and initialize currentLightRadius so frame 1 glows immediately.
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
  };
}
