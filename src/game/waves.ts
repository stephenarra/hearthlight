import { GRID_SIZE, HEARTH_POS } from './constants';
import { createRng } from './mapGen';
import {
  findNearestBerryOrEconomy,
  findNearestLitLantern,
  findPath,
} from './pathfinding';
import type {
  EdgeSide,
  EnemyKind,
  GridPos,
  LandmarkNode,
  NightWeather,
  SpawnGroupPlan,
  TileNode,
  WavePlan,
} from './types';

interface DayWaveTemplate {
  edges: number;
  weasels: number;
  stoats: number;
  crows: number;
  flavorText: string;
  weather: NightWeather;
  nightTitle?: string;
  bossKind?: 'stoat_boss' | 'briarback_boss';
}

const DAY_WAVE_TABLE: Record<number, DayWaveTemplate> = {
  1: {
    edges: 1,
    weasels: 6,
    stoats: 0,
    crows: 0,
    flavorText: 'A handful of weasel scouts sniff the clearing edge.',
    weather: 'clear',
  },
  2: {
    edges: 1,
    weasels: 9,
    stoats: 0,
    crows: 0,
    flavorText: 'The pack returns bolder along the twilight lane.',
    weather: 'clear',
  },
  3: {
    edges: 1,
    weasels: 11,
    stoats: 1,
    crows: 0,
    flavorText: 'A lone Stoat Bruiser stalks the pack—guard your lanterns!',
    weather: 'clear',
  },
  4: {
    edges: 2,
    weasels: 10,
    stoats: 2,
    crows: 0,
    flavorText: 'Thick fog curls along the creek, dimming every lamp.',
    weather: 'fog',
    nightTitle: 'Foggy Dusk',
  },
  5: {
    edges: 2,
    weasels: 13,
    stoats: 3,
    crows: 0,
    flavorText: 'Heavy paws test the bridges while runners flank.',
    weather: 'clear',
  },
  6: {
    edges: 2,
    weasels: 14,
    stoats: 3,
    crows: 0,
    flavorText: 'The Lantern Thief prowls out of the brambles to snuff your lights!',
    weather: 'boss_night',
    nightTitle: 'The Lantern Thief',
    bossKind: 'stoat_boss',
  },
  7: {
    edges: 2,
    weasels: 16,
    stoats: 3,
    crows: 4,
    flavorText: 'Crow Swoopers circle overhead, eyeing your Berry Patches!',
    weather: 'clear',
  },
  8: {
    edges: 2,
    weasels: 18,
    stoats: 4,
    crows: 10,
    flavorText: 'A dark murmuration sweeps across the hollow—wings beat fast!',
    weather: 'murmuration',
    nightTitle: 'Murmuration',
  },
  9: {
    edges: 3,
    weasels: 24,
    stoats: 5,
    crows: 8,
    flavorText: 'Three borders stir—hold the string-lights together!',
    weather: 'clear',
  },
  10: {
    edges: 3,
    weasels: 26,
    stoats: 6,
    crows: 8,
    flavorText: 'The Pale Stag marches on the Central Hearth! Hold until Dawn.',
    weather: 'boss_night',
    nightTitle: 'The Pale Stag',
    bossKind: 'briarback_boss',
  },
};

const ALL_EDGES: EdgeSide[] = ['north', 'east', 'south', 'west'];

function edgePos(edge: EdgeSide, index: number): GridPos {
  switch (edge) {
    case 'north':
      return { x: index, y: 0 };
    case 'east':
      return { x: GRID_SIZE - 1, y: index };
    case 'south':
      return { x: index, y: GRID_SIZE - 1 };
    case 'west':
      return { x: 0, y: index };
  }
}

/**
 * Picks a clean non-creek, non-landmark spawn tile on the specified board edge.
 * Prefers indices 3..6 away from corners; falls back to 1..8 then 0..9 if needed.
 */
export function getEdgeSpawnTile(
  edge: EdgeSide,
  grid: TileNode[][],
  rng?: () => number,
): GridPos {
  const ranges: number[][] = [
    [3, 4, 5, 6],
    [1, 2, 7, 8],
    [0, 9],
  ];

  for (const indices of ranges) {
    const valid: GridPos[] = [];
    for (const idx of indices) {
      const pos = edgePos(edge, idx);
      const tile = grid[pos.y][pos.x];
      if (tile.terrain === 'creek') continue;
      if (tile.landmarkId) continue;
      valid.push(pos);
    }
    if (valid.length > 0) {
      if (rng) {
        return valid[Math.floor(rng() * valid.length)];
      }
      return valid[Math.floor(valid.length / 2)];
    }
  }

  return edgePos(edge, 4);
}

function distributeCount(total: number, buckets: number): number[] {
  const out = new Array<number>(buckets).fill(0);
  for (let i = 0; i < total; i++) {
    out[i % buckets] += 1;
  }
  return out;
}

function getDayTemplate(day: number): DayWaveTemplate {
  if (day <= 1) return DAY_WAVE_TABLE[1];
  if (day <= 10) return DAY_WAVE_TABLE[day];
  const extra = day - 10;
  let weather: NightWeather = 'clear';
  let nightTitle: string | undefined;
  let bossKind: 'stoat_boss' | 'briarback_boss' | undefined;
  if (day % 5 === 0) {
    weather = 'boss_night';
    bossKind = day % 10 === 0 ? 'briarback_boss' : 'stoat_boss';
    nightTitle = bossKind === 'briarback_boss' ? 'The Pale Stag Returns' : 'The Lantern Thief Returns';
  } else if (day % 4 === 0) {
    weather = 'fog';
    nightTitle = 'Foggy Dusk';
  } else if (day % 3 === 0) {
    weather = 'murmuration';
    nightTitle = 'Murmuration';
  }
  return {
    edges: 3,
    weasels: 28 + extra * 4,
    stoats: 6 + extra * 2,
    crows: (weather === 'murmuration' ? 14 : 9) + extra * 2,
    flavorText: `Night ${day}: the dark deepens beyond the ridge.`,
    weather,
    nightTitle,
    bossKind,
  };
}

/**
 * Recomputes dynamic enemy `previewPaths` for every group in a WavePlan
 * based on the current grid, bridges, paths, lit lanterns, and economy tiles.
 */
export function recomputeWavePreviews(
  plan: WavePlan,
  grid: TileNode[][],
  landmarks: LandmarkNode[],
): WavePlan {
  const groups: SpawnGroupPlan[] = plan.groups.map((group) => {
    const previewPaths: Partial<Record<EnemyKind, GridPos[]>> = {};

    if ((group.enemyCounts.weasel ?? 0) > 0) {
      previewPaths.weasel = findPath(grid, group.spawnTile, HEARTH_POS, {
        mode: 'enemy_ground',
      });
    }
    if ((group.enemyCounts.stoat ?? 0) > 0) {
      const target = findNearestLitLantern(grid, group.spawnTile) ?? HEARTH_POS;
      previewPaths.stoat = findPath(grid, group.spawnTile, target, {
        mode: 'enemy_ground',
      });
    }
    if ((group.enemyCounts.stoat_boss ?? 0) > 0) {
      const target = findNearestLitLantern(grid, group.spawnTile) ?? HEARTH_POS;
      previewPaths.stoat_boss = findPath(grid, group.spawnTile, target, {
        mode: 'enemy_ground',
      });
    }
    if ((group.enemyCounts.briarback_boss ?? 0) > 0) {
      previewPaths.briarback_boss = findPath(grid, group.spawnTile, HEARTH_POS, {
        mode: 'enemy_ground',
      });
    }
    if ((group.enemyCounts.crow ?? 0) > 0) {
      const target =
        findNearestBerryOrEconomy(grid, landmarks, group.spawnTile) ?? HEARTH_POS;
      previewPaths.crow = findPath(grid, group.spawnTile, target, {
        mode: 'enemy_flying',
      });
    }

    return {
      edge: group.edge,
      spawnTile: { x: group.spawnTile.x, y: group.spawnTile.y },
      enemyCounts: { ...group.enemyCounts },
      previewPaths,
    };
  });

  return {
    day: plan.day,
    groups,
    totalEnemies: plan.totalEnemies,
    flavorText: plan.flavorText,
    weather: plan.weather,
    nightTitle: plan.nightTitle,
    bossKind: plan.bossKind,
  };
}

/**
 * Builds the deterministic WavePlan for a given day (1–10 pacing table & endless)
 * with initial enemy route previews.
 */
export function buildWavePlan(
  day: number,
  grid: TileNode[][],
  landmarks: LandmarkNode[],
  seed: number,
): WavePlan {
  const rng = createRng((seed ^ Math.imul(day, 2654435761)) >>> 0);
  const spec = getDayTemplate(day);

  // Fisher-Yates shuffle of board edges for deterministic multi-flank selection.
  const shuffledEdges = ALL_EDGES.slice();
  for (let i = shuffledEdges.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [shuffledEdges[i], shuffledEdges[j]] = [shuffledEdges[j], shuffledEdges[i]];
  }
  const chosenEdges = shuffledEdges.slice(0, spec.edges);

  const weaselCounts = distributeCount(spec.weasels, chosenEdges.length);
  const stoatCounts = distributeCount(spec.stoats, chosenEdges.length);
  const crowCounts = distributeCount(spec.crows, chosenEdges.length);

  const groups: SpawnGroupPlan[] = chosenEdges.map((edge, idx) => {
    const spawnTile = getEdgeSpawnTile(edge, grid, rng);
    const enemyCounts: Partial<Record<EnemyKind, number>> = {};
    if (weaselCounts[idx] > 0) enemyCounts.weasel = weaselCounts[idx];
    if (stoatCounts[idx] > 0) enemyCounts.stoat = stoatCounts[idx];
    if (crowCounts[idx] > 0) enemyCounts.crow = crowCounts[idx];
    if (idx === 0 && spec.bossKind) {
      enemyCounts[spec.bossKind] = 1;
    }

    return {
      edge,
      spawnTile,
      enemyCounts,
      previewPaths: {},
    };
  });

  const basePlan: WavePlan = {
    day,
    groups,
    totalEnemies: spec.weasels + spec.stoats + spec.crows + (spec.bossKind ? 1 : 0),
    flavorText: spec.flavorText,
    weather: spec.weather,
    nightTitle: spec.nightTitle,
    bossKind: spec.bossKind,
  };

  return recomputeWavePreviews(basePlan, grid, landmarks);
}

export interface QueuedSpawn {
  delay: number;
  kind: EnemyKind;
  edge: EdgeSide;
  spawnTile: GridPos;
}

/**
 * Expands a WavePlan into a staggered spawn queue spanning ~14–34 seconds,
 * interleaving flanks and enemy kinds for crisp 30–60s Night battles.
 */
export function expandWaveSpawnQueue(plan: WavePlan): QueuedSpawn[] {
  const buckets: Array<{ kind: EnemyKind; edge: EdgeSide; spawnTile: GridPos }> = [];

  // Spawn any bosses near the start so the Night opens dramatically.
  for (const g of plan.groups) {
    for (const bossKind of ['stoat_boss', 'briarback_boss'] as const) {
      const count = g.enemyCounts[bossKind] ?? 0;
      for (let i = 0; i < count; i++) {
        buckets.push({ kind: bossKind, edge: g.edge, spawnTile: { ...g.spawnTile } });
      }
    }
  }

  // Interleave across groups and kinds (weasels lead, stoats anchor, crows swoop in).
  const maxPerGroup = plan.groups.reduce((max, g) => {
    const count =
      (g.enemyCounts.weasel ?? 0) +
      (g.enemyCounts.stoat ?? 0) +
      (g.enemyCounts.crow ?? 0);
    return Math.max(max, count);
  }, 0);

  const remaining = plan.groups.map((g) => ({
    edge: g.edge,
    spawnTile: { x: g.spawnTile.x, y: g.spawnTile.y },
    weasel: g.enemyCounts.weasel ?? 0,
    stoat: g.enemyCounts.stoat ?? 0,
    crow: g.enemyCounts.crow ?? 0,
  }));

  for (let round = 0; round < maxPerGroup; round++) {
    for (const r of remaining) {
      let picked: EnemyKind | null = null;
      // Bias early arrivals toward weasels, weaving in stoats and crows throughout.
      if (round % 3 === 1 && r.stoat > 0) picked = 'stoat';
      else if (round % 3 === 2 && r.crow > 0) picked = 'crow';
      else if (r.weasel > 0) picked = 'weasel';
      else if (r.crow > 0) picked = 'crow';
      else if (r.stoat > 0) picked = 'stoat';

      if (picked) {
        r[picked] -= 1;
        buckets.push({ kind: picked, edge: r.edge, spawnTile: { ...r.spawnTile } });
      }
    }
  }

  const total = buckets.length;
  if (total === 0) return [];

  const duration = Math.min(34, Math.max(14, 10 + total * 0.55));
  const startDelay = plan.day <= 2 ? 1.1 : 0.4;
  const span = Math.max(0, duration - startDelay);
  const step = total > 1 ? span / (total - 1) : 0;

  return buckets.map((item, idx) => ({
    delay: Number((startDelay + idx * step).toFixed(3)),
    kind: item.kind,
    edge: item.edge,
    spawnTile: item.spawnTile,
  }));
}
