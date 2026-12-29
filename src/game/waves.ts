import { ENEMY_SPECS, GRID_SIZE, SHORT_CAMPAIGN_NIGHTS, sameTile } from './constants';
import { findHearthPos } from './network';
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
  RunModifierId,
  SpawnGroupPlan,
  TileNode,
  WaveArchetype,
  WavePlan,
  WaveObjective,
} from './types';

interface DayWaveSpec {
  edges: number;
  weasels: number;
  stoats: number;
  crows: number;
  flavorText: string;
  weather: NightWeather;
  archetype: WaveArchetype;
  forecastTag: string;
  nightTitle?: string;
  bossKind?: 'stoat_boss' | 'briarback_boss';
  preferCreekEdges?: boolean;
}

interface DirectorSchedule {
  midBossDay: 5 | 6;
  fogDays: Set<number>;
  earlyMurmuration: boolean;
  murmurationDay: number;
  finalBossWeather: 'clear' | 'fog';
  finalBossExtraCrows: boolean;
  day1Variant: 'runner_pack' | 'crow_scout';
  archetypesByDay: Record<number, WaveArchetype>;
}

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

function shuffleEdges(rng: () => number): EdgeSide[] {
  const shuffled = ALL_EDGES.slice();
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}

function countNearbyCreekTiles(edge: EdgeSide, grid: TileNode[][]): number {
  let score = 0;
  for (let depth = 0; depth < 3; depth++) {
    const weight = 3 - depth;
    for (let i = 0; i < GRID_SIZE; i++) {
      let x = i;
      let y = depth;
      if (edge === 'south') {
        x = i;
        y = GRID_SIZE - 1 - depth;
      } else if (edge === 'west') {
        x = depth;
        y = i;
      } else if (edge === 'east') {
        x = GRID_SIZE - 1 - depth;
        y = i;
      }
      const tile = grid[y]?.[x];
      if (!tile) continue;
      if (tile.terrain === 'creek' || tile.tileId === 'bridge') {
        score += weight;
      }
    }
  }
  return score;
}

export interface MapSpawnGate {
  edge: EdgeSide;
  spawnTile: GridPos;
}

function edgeCliffCount(edge: EdgeSide, grid: TileNode[][]): number {
  let count = 0;
  for (let depth = 1; depth <= 2; depth++) {
    for (let i = 1; i < GRID_SIZE - 1; i++) {
      let x = i;
      let y = depth;
      if (edge === 'south') { x = i; y = GRID_SIZE - 1 - depth; }
      else if (edge === 'west') { x = depth; y = i; }
      else if (edge === 'east') { x = GRID_SIZE - 1 - depth; y = i; }
      if (grid[y]?.[x]?.isCliff) count += 1;
    }
  }
  return count;
}

function edgeBridgeSpawn(edge: EdgeSide, grid: TileNode[][]): GridPos | null {
  let best: GridPos | null = null;
  let bestDist = Infinity;
  for (let y = 0; y < GRID_SIZE; y++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      if (grid[y][x].tileId !== 'bridge') continue;
      const cand =
        edge === 'north' ? { x, y: 0 } :
        edge === 'south' ? { x, y: GRID_SIZE - 1 } :
        edge === 'west' ? { x: 0, y } :
        { x: GRID_SIZE - 1, y };
      const t = grid[cand.y][cand.x];
      if (t.terrain === 'creek' || t.landmarkId) continue;
      const d = Math.abs(x - cand.x) + Math.abs(y - cand.y);
      if (d <= 3 && d < bestDist) {
        bestDist = d;
        best = cand;
      }
    }
  }
  return best;
}

/**
 * Returns the 2 permanent, clearly marked raider entry gates for a run's map.
 * Prefers open edges aligned with bridges and avoids cliff-backed scenic sides.
 */
export function getMapSpawnGates(grid: TileNode[][], seed: number): MapSpawnGate[] {
  const rng = createRng((seed ^ 0x47a7e51d) >>> 0);
  const shuffled = shuffleEdges(rng);
  const scored = shuffled.map((edge, order) => {
    const bridgePos = edgeBridgeSpawn(edge, grid);
    const cliffs = edgeCliffCount(edge, grid);
    const score = (bridgePos ? 6 : 0) + countNearbyCreekTiles(edge, grid) * 0.1 - cliffs * 2.5;
    return {
      edge,
      spawnTile: bridgePos ?? getEdgeSpawnTile(edge, grid, rng),
      score,
      order,
    };
  });
  scored.sort((a, b) => b.score - a.score || a.order - b.order);
  return scored.slice(0, 2).map(({ edge, spawnTile }) => ({ edge, spawnTile }));
}

function selectSpawnEdges(
  count: number,
  grid: TileNode[][],
  rng: () => number,
  preferCreekEdges: boolean,
): EdgeSide[] {
  const shuffled = shuffleEdges(rng);
  if (!preferCreekEdges) {
    return shuffled.slice(0, count);
  }
  const scored = shuffled.map((edge, order) => ({
    edge,
    score: countNearbyCreekTiles(edge, grid),
    order,
  }));
  scored.sort((a, b) => b.score - a.score || a.order - b.order);
  return scored.slice(0, count).map((entry) => entry.edge);
}

function pickFrom<T>(items: readonly T[], rng: () => number): T {
  return items[Math.floor(rng() * items.length)];
}

function pickNonRepeating(
  pool: WaveArchetype[],
  prev: WaveArchetype | undefined,
  rng: () => number,
): WaveArchetype {
  const filtered = pool.filter((a) => a !== prev);
  const candidates = filtered.length > 0 ? filtered : pool;
  return pickFrom(candidates, rng);
}

/**
 * Deterministic run-level macro schedule driven solely by `seed`.
 * Ensures each run has distinct pacing, weather beats, and archetype variety
 * without repeating the same non-boss archetype on consecutive days.
 */
function buildDirectorSchedule(seed: number): DirectorSchedule {
  const rng = createRng((seed ^ 0x51f15e3d) >>> 0);

  const midBossDay: 5 | 6 = rng() < 0.5 ? 5 : 6;

  const fogDays = new Set<number>();
  const earlyFog = rng() < 0.5 ? 3 : 4;
  fogDays.add(earlyFog);
  if (rng() < 0.55) {
    const lateFogCandidates = [7, 8].filter((d) => d !== midBossDay);
    if (lateFogCandidates.length > 0) {
      fogDays.add(pickFrom(lateFogCandidates, rng));
    }
  }

  const earlyMurmuration = rng() < 0.55;
  let murmurationDay = 8;
  if (earlyMurmuration) {
    const candidates = [5, 6, 7, 8].filter(
      (d) => d !== midBossDay && !fogDays.has(d),
    );
    if (candidates.length > 0) {
      murmurationDay = pickFrom(candidates, rng);
    }
  } else if (fogDays.has(8)) {
    murmurationDay = 7;
  }

  const finalBossWeather: 'clear' | 'fog' = rng() < 0.3 ? 'fog' : 'clear';
  const finalBossExtraCrows = finalBossWeather === 'clear' && rng() < 0.45;
  const day1Variant: 'runner_pack' | 'crow_scout' =
    rng() < 0.35 ? 'crow_scout' : 'runner_pack';

  const archetypesByDay: Record<number, WaveArchetype> = {
    1: day1Variant === 'crow_scout' ? 'murmuration' : 'runner_pack',
  };

  let prevNonBoss: WaveArchetype | undefined = archetypesByDay[1];

  for (let day = 2; day <= 9; day++) {
    if (day === midBossDay) {
      archetypesByDay[day] = 'boss_night';
      continue;
    }
    if (fogDays.has(day)) {
      archetypesByDay[day] = 'fog_bank';
      prevNonBoss = 'fog_bank';
      continue;
    }
    if (day === murmurationDay) {
      archetypesByDay[day] = 'murmuration';
      prevNonBoss = 'murmuration';
      continue;
    }

    let pool: WaveArchetype[];
    if (day === 2) {
      pool = ['runner_pack', 'lantern_raiders'];
    } else if (day <= 4) {
      pool = ['runner_pack', 'lantern_raiders', 'creek_flank'];
    } else if (day <= 6) {
      pool = ['lantern_raiders', 'creek_flank', 'runner_pack'];
    } else {
      pool = ['creek_flank', 'siege', 'lantern_raiders', 'runner_pack'];
      if (day === 9) {
        pool = ['siege', 'creek_flank', 'lantern_raiders'];
      }
    }

    const picked = pickNonRepeating(pool, prevNonBoss, rng);
    archetypesByDay[day] = picked;
    prevNonBoss = picked;
  }

  archetypesByDay[10] = 'boss_night';

  return {
    midBossDay,
    fogDays,
    earlyMurmuration,
    murmurationDay,
    finalBossWeather,
    finalBossExtraCrows,
    day1Variant,
    archetypesByDay,
  };
}

function getForecastTag(archetype: WaveArchetype, isDay1CrowScout = false, isFoggyBoss = false): string {
  if (isDay1CrowScout) return 'Crow Scout';
  if (isFoggyBoss) return 'Foggy Boss';
  switch (archetype) {
    case 'runner_pack':
      return 'Weasel Pack';
    case 'lantern_raiders':
      return 'Lantern Attack';
    case 'creek_flank':
      return 'Creek Attack';
    case 'fog_bank':
      return 'Foggy Night';
    case 'murmuration':
      return 'Crow Flock';
    case 'siege':
      return 'Two-Side Attack';
    case 'boss_night':
      return 'Boss Night';
  }
}

/** Smooth baseline threat budget roughly aligned with the original Day 1–10 curve. */
const DAY_BUDGET: Record<number, { weasels: number; stoats: number; crows: number; edges: number }> = {
  1: { weasels: 7, stoats: 0, crows: 0, edges: 1 },
  2: { weasels: 10, stoats: 0, crows: 0, edges: 1 },
  3: { weasels: 12, stoats: 1, crows: 0, edges: 1 },
  4: { weasels: 12, stoats: 3, crows: 2, edges: 2 },
  5: { weasels: 15, stoats: 3, crows: 3, edges: 2 },
  6: { weasels: 18, stoats: 4, crows: 4, edges: 2 },
  7: { weasels: 22, stoats: 5, crows: 6, edges: 3 },
  8: { weasels: 26, stoats: 6, crows: 10, edges: 3 },
  9: { weasels: 32, stoats: 8, crows: 12, edges: 3 },
  10: { weasels: 36, stoats: 9, crows: 12, edges: 3 },
};

function composeArchetypeSpec(
  day: number,
  archetype: WaveArchetype,
  schedule: DirectorSchedule,
): DayWaveSpec {
  const base = DAY_BUDGET[day] ?? DAY_BUDGET[10];

  if (day === 1) {
    if (schedule.day1Variant === 'crow_scout') {
      return {
        edges: 1,
        weasels: 5,
        stoats: 0,
        crows: 1,
        weather: 'clear',
        archetype: 'murmuration',
        forecastTag: getForecastTag('murmuration', true),
        flavorText: 'Five weasel scouts arrive beneath a single watchful crow.',
      };
    }
    return {
      edges: 1,
      weasels: 6,
      stoats: 0,
      crows: 0,
      weather: 'clear',
      archetype: 'runner_pack',
      forecastTag: getForecastTag('runner_pack'),
      flavorText: 'A handful of weasel scouts sniff the clearing edge.',
    };
  }

  if (archetype === 'boss_night') {
    if (day === schedule.midBossDay) {
      return {
        edges: 2,
        weasels: base.weasels,
        stoats: base.stoats,
        crows: base.crows,
        weather: 'boss_night',
        archetype: 'boss_night',
        forecastTag: getForecastTag('boss_night'),
        nightTitle: 'The Lantern Thief',
        bossKind: 'stoat_boss',
        flavorText: 'The Lantern Thief sneaks out to put out your lights!',
      };
    }
    const isFoggyBoss = schedule.finalBossWeather === 'fog';
    if (isFoggyBoss) {
      return {
        edges: 3,
        weasels: base.weasels - 4,
        stoats: base.stoats - 1,
        crows: base.crows - 2,
        weather: 'fog',
        archetype: 'boss_night',
        forecastTag: getForecastTag('boss_night', false, true),
        nightTitle: 'The Pale Stag',
        bossKind: 'briarback_boss',
        flavorText: 'Mist cloaks the hollow as The Pale Stag marches on the Hearth!',
      };
    }
    if (schedule.finalBossExtraCrows) {
      return {
        edges: 3,
        weasels: base.weasels - 4,
        stoats: base.stoats - 1,
        crows: base.crows + 4,
        weather: 'boss_night',
        archetype: 'boss_night',
        forecastTag: getForecastTag('boss_night'),
        nightTitle: 'The Pale Stag',
        bossKind: 'briarback_boss',
        flavorText: 'Wings darken the ridge as The Pale Stag leads a final assault!',
      };
    }
    return {
      edges: 3,
      weasels: base.weasels,
      stoats: base.stoats,
      crows: base.crows,
      weather: 'boss_night',
      archetype: 'boss_night',
      forecastTag: getForecastTag('boss_night'),
      nightTitle: 'The Pale Stag',
      bossKind: 'briarback_boss',
      flavorText: 'The Pale Stag marches on the Central Hearth! Hold until Dawn.',
    };
  }

  switch (archetype) {
    case 'runner_pack': {
      const weasels = base.weasels + (day >= 5 ? 4 : 2);
      const stoats = Math.max(0, base.stoats - 1);
      const crows = day >= 7 ? Math.max(2, base.crows - 2) : base.crows;
      return {
        edges: day >= 6 ? 2 : 1,
        weasels,
        stoats,
        crows,
        weather: 'clear',
        archetype,
        forecastTag: getForecastTag(archetype),
        flavorText:
          day === 2
            ? 'The weasel pack returns bolder along the twilight lane.'
            : 'Fast weasels swarm the clearing—hold the choke points!',
      };
    }
    case 'lantern_raiders': {
      const stoats = Math.max(1, base.stoats + (day >= 5 ? 2 : 1));
      const weasels = Math.max(4, base.weasels - (day >= 5 ? 3 : 2));
      const crows = day >= 7 ? Math.max(2, base.crows - 1) : 0;
      return {
        edges: day >= 4 ? 2 : 1,
        weasels,
        stoats,
        crows,
        weather: 'clear',
        archetype,
        forecastTag: getForecastTag(archetype),
        flavorText: 'Stoat raiders slip in with claws aimed straight at your lanterns!',
      };
    }
    case 'creek_flank': {
      const edges = day >= 9 ? 3 : 2;
      const weasels = base.weasels;
      const stoats = Math.max(1, base.stoats);
      const crows = day >= 7 ? Math.max(2, base.crows - 1) : 0;
      return {
        edges,
        weasels,
        stoats,
        crows,
        weather: 'clear',
        archetype,
        forecastTag: getForecastTag(archetype),
        preferCreekEdges: true,
        flavorText: 'Heavy paws test the bridges while weasels sneak along the creek.',
      };
    }
    case 'fog_bank': {
      const weasels = base.weasels;
      const stoats = base.stoats;
      const crows = day >= 7 ? Math.max(2, base.crows - 2) : 0;
      return {
        edges: day >= 4 ? 2 : 1,
        weasels,
        stoats,
        crows,
        weather: 'fog',
        archetype,
        forecastTag: getForecastTag(archetype),
        nightTitle: 'Foggy Dusk',
        flavorText: 'Thick fog dims every lamp—watch your lights!',
      };
    }
    case 'murmuration': {
      const crows = Math.max(day >= 7 ? 10 : 6, base.crows + 4);
      const weasels = Math.max(6, base.weasels - 4);
      const stoats = Math.max(1, base.stoats - 1);
      return {
        edges: 2,
        weasels,
        stoats,
        crows,
        weather: 'murmuration',
        archetype,
        forecastTag: getForecastTag(archetype),
        nightTitle: 'Crow Flock',
        flavorText: 'A big flock of crows swoops across the woods—wings beat fast!',
      };
    }
    case 'siege': {
      const edges = day >= 9 ? 3 : 2;
      const weasels = base.weasels + 2;
      const stoats = Math.max(3, base.stoats + 1);
      const crows = Math.max(4, base.crows);
      return {
        edges,
        weasels,
        stoats,
        crows,
        weather: 'clear',
        archetype,
        forecastTag: getForecastTag(archetype),
        nightTitle: edges >= 3 ? 'Three-Side Attack' : 'Two-Side Attack',
        flavorText:
          edges >= 3
            ? 'Three borders stir—hold your light lines together!'
            : 'Two sides attack at once—spread out your squads!',
      };
    }
  }
}

function getEndlessWaveSpec(day: number, seed: number): DayWaveSpec {
  const extra = day - 10;
  const rng = createRng((seed ^ Math.imul(day, 0x9e3779b1)) >>> 0);

  if (day % 5 === 0) {
    const isStag = day % 10 === 0;
    const bossKind = isStag ? 'briarback_boss' : 'stoat_boss';
    const foggy = isStag && rng() < 0.3;
    return {
      edges: 3,
      weasels: (foggy ? 24 : 28) + extra * 4,
      stoats: (foggy ? 5 : 6) + extra * 2,
      crows: (foggy ? 7 : 9) + extra * 2,
      weather: foggy ? 'fog' : 'boss_night',
      archetype: 'boss_night',
      forecastTag: getForecastTag('boss_night', false, foggy),
      nightTitle: isStag ? 'The Pale Stag Returns' : 'The Lantern Thief Returns',
      bossKind,
      flavorText: `Night ${day}: the dark deepens beyond the ridge.`,
    };
  }

  const endlessPool: WaveArchetype[] = [
    'runner_pack',
    'lantern_raiders',
    'creek_flank',
    'fog_bank',
    'murmuration',
    'siege',
  ];
  const prevRng = createRng((seed ^ Math.imul(day - 1, 0x9e3779b1)) >>> 0);
  const prevArchetype =
    (day - 1) % 5 === 0 || day - 1 <= 10
      ? undefined
      : endlessPool[Math.floor(prevRng() * endlessPool.length)];
  const archetype = pickNonRepeating(endlessPool, prevArchetype, rng);

  const baseWeasels = 28 + extra * 4;
  const baseStoats = 6 + extra * 2;
  const baseCrows = 9 + extra * 2;

  switch (archetype) {
    case 'runner_pack':
      return {
        edges: 3,
        weasels: baseWeasels + 6,
        stoats: Math.max(4, baseStoats - 2),
        crows: baseCrows,
        weather: 'clear',
        archetype,
        forecastTag: getForecastTag(archetype),
        flavorText: `Night ${day}: an endless tide of fast weasels floods the clearing.`,
      };
    case 'lantern_raiders':
      return {
        edges: 3,
        weasels: Math.max(18, baseWeasels - 4),
        stoats: baseStoats + 3,
        crows: baseCrows,
        weather: 'clear',
        archetype,
        forecastTag: getForecastTag(archetype),
        flavorText: `Night ${day}: stoats rush from the dark to put out your lamps.`,
      };
    case 'creek_flank':
      return {
        edges: 3,
        weasels: baseWeasels,
        stoats: baseStoats,
        crows: baseCrows,
        weather: 'clear',
        archetype,
        forecastTag: getForecastTag(archetype),
        preferCreekEdges: true,
        flavorText: `Night ${day}: raiders rush along the creek crossings.`,
      };
    case 'fog_bank':
      return {
        edges: 3,
        weasels: baseWeasels + 2,
        stoats: baseStoats + 2,
        crows: baseCrows - 2,
        weather: 'fog',
        archetype,
        forecastTag: getForecastTag(archetype),
        nightTitle: 'Foggy Dusk',
        flavorText: `Night ${day}: choking mist rolls across the hollow.`,
      };
    case 'murmuration':
      return {
        edges: 3,
        weasels: Math.max(16, baseWeasels - 4),
        stoats: Math.max(4, baseStoats - 1),
        crows: baseCrows + 7,
        weather: 'murmuration',
        archetype,
        forecastTag: getForecastTag(archetype),
        nightTitle: 'Crow Flock',
        flavorText: `Night ${day}: the sky turns black with circling crows.`,
      };
    case 'siege':
    default:
      return {
        edges: 3,
        weasels: baseWeasels + 3,
        stoats: baseStoats + 2,
        crows: baseCrows + 2,
        weather: 'clear',
        archetype: 'siege',
        forecastTag: getForecastTag('siege'),
        nightTitle: 'Three-Side Attack',
        flavorText: `Night ${day}: three sides attack at once!`,
      };
  }
}

function getDayWaveSpec(day: number, seed: number, shortCampaign: boolean): DayWaveSpec {
  const clampedDay = Math.max(1, day);
  if (clampedDay > 10) {
    return getEndlessWaveSpec(clampedDay, seed);
  }
  const schedule = buildDirectorSchedule(seed);
  const archetype = schedule.archetypesByDay[clampedDay] ?? 'runner_pack';
  if (shortCampaign && clampedDay === SHORT_CAMPAIGN_NIGHTS) {
    return composeArchetypeSpec(clampedDay, 'boss_night', { ...schedule, midBossDay: SHORT_CAMPAIGN_NIGHTS });
  }
  if (shortCampaign && clampedDay < SHORT_CAMPAIGN_NIGHTS && archetype === 'boss_night') {
    const fallback = schedule.archetypesByDay[clampedDay - 1] === 'creek_flank' ? 'lantern_raiders' : 'creek_flank';
    return composeArchetypeSpec(clampedDay, fallback, schedule);
  }
  return composeArchetypeSpec(clampedDay, archetype, schedule);
}

function targetPriority(kind: EnemyKind, objective?: WaveObjective) {
  if (objective === 'hearth') return 'hearth';
  if (objective === 'lantern' && kind === 'weasel') return 'lantern';
  return ENEMY_SPECS[kind].priority;
}

export function findWaveTarget(
  kind: EnemyKind,
  from: GridPos,
  grid: TileNode[][],
  landmarks: LandmarkNode[],
  objective?: WaveObjective,
  includeDamagedPatches = false,
): GridPos {
  const hearthPos = findHearthPos(grid);
  const priority = targetPriority(kind, objective);
  if (priority === 'lantern') return findNearestLitLantern(grid, from) ?? hearthPos;
  if (priority === 'berry') return findNearestBerryOrEconomy(grid, landmarks, from, includeDamagedPatches) ?? hearthPos;
  return hearthPos;
}

const enemyKinds = Object.keys(ENEMY_SPECS) as EnemyKind[];

export function getWaveRoutes(plan: WavePlan, hearthPos?: GridPos) {
  return plan.groups.flatMap(group => enemyKinds.flatMap(kind => {
    const count = group.enemyCounts[kind] ?? 0;
    const target = group.previewTargets[kind];
    if (!count || !target) return [];
    const priority = hearthPos && sameTile(target, hearthPos) ? 'hearth' : targetPriority(kind, plan.objective);
    return [{ edge: group.edge, kind, count, priority, path: group.previewPaths[kind] ?? [] }];
  }));
}

export function getRoutesInRange(plan: WavePlan, pos: GridPos, range: number) {
  // Paths include the spawn and first target. Use segments so a route that
  // passes between two tiles can still cross a defender's range.
  return getWaveRoutes(plan).filter(({ path }) => path.some((point, i) => {
    const next = path[i + 1];
    if (!next) return Math.hypot(point.x - pos.x, point.y - pos.y) <= range;
    const dx = next.x - point.x;
    const dy = next.y - point.y;
    const lengthSquared = dx * dx + dy * dy;
    if (!lengthSquared) return Math.hypot(point.x - pos.x, point.y - pos.y) <= range;
    const along = ((pos.x - point.x) * dx + (pos.y - point.y) * dy) / lengthSquared;
    const t = Math.max(0, Math.min(1, along));
    return Math.hypot(point.x + t * dx - pos.x, point.y + t * dy - pos.y) <= range;
  }));
}

export function recomputeWavePreviews(
  plan: WavePlan,
  grid: TileNode[][],
  landmarks: LandmarkNode[],
): WavePlan {
  const groups: SpawnGroupPlan[] = plan.groups.map((group) => {
    const previewPaths: SpawnGroupPlan['previewPaths'] = {};
    const previewTargets: SpawnGroupPlan['previewTargets'] = {};
    for (const kind of enemyKinds) {
      if (!group.enemyCounts[kind]) continue;
      // The harvest forecast shows tonight's first target. Prior damage
      // remains visible during planning but resets before spawns.
      const target = findWaveTarget(kind, group.spawnTile, grid, landmarks, plan.objective, plan.objective === 'harvest');
      previewTargets[kind] = { ...target };
      previewPaths[kind] = findPath(grid, group.spawnTile, target, {
        mode: ENEMY_SPECS[kind].isFlying ? 'enemy_flying' : 'enemy_ground',
      });
    }

    return {
      edge: group.edge,
      spawnTile: { x: group.spawnTile.x, y: group.spawnTile.y },
      enemyCounts: { ...group.enemyCounts },
      previewPaths,
      previewTargets,
    };
  });

  return { ...plan, groups };
}

const waveObjectives: Partial<Record<WaveArchetype, WaveObjective>> = {
  runner_pack: 'hearth',
  siege: 'hearth',
  lantern_raiders: 'lantern',
  murmuration: 'harvest',
};

const WAVE_OBJECTIVE_TEXT: Record<WaveObjective, string> = {
  hearth: 'The pack heads straight for the Hearth. Cover the approaches.',
  lantern: 'Weasels join the stoats in attacking lit lanterns. Protect the posts that power your defenses.',
  harvest: 'Crows strip the harvest from berry patches and fly off. Guard the patches from the air.',
};

/**
 * Builds the deterministic WavePlan for a given day (1–10 Wave Director & endless)
 * with initial enemy route previews.
 */
export function buildWavePlan(
  day: number,
  grid: TileNode[][],
  landmarks: LandmarkNode[],
  seed: number,
  objectivesEnabled = false,
  runModifier: RunModifierId | null = null,
  landmarkHeatEnabled = false,
  contestedStrongholdsEnabled = false,
  shortCampaign = false,
): WavePlan {
  const rng = createRng((seed ^ Math.imul(day, 2654435761)) >>> 0);
  const spec = { ...getDayWaveSpec(day, seed, shortCampaign) };
  if (runModifier === 'crow_season') {
    if (day <= 2) {
      spec.crows = Math.max(1, spec.crows);
    } else {
      spec.crows += 2;
    }
  }
  const objective = objectivesEnabled && day >= 3 ? waveObjectives[spec.archetype] : undefined;

  const gates = getMapSpawnGates(grid, seed);
  const gateCount = Math.min(gates.length, Math.max(1, spec.edges >= 2 ? 2 : 1));
  const chosenGates = gateCount === 2
    ? gates
    : [gates[Math.floor(rng() * gates.length)]];

  const weaselCounts = distributeCount(spec.weasels, chosenGates.length);
  const stoatCounts = distributeCount(spec.stoats, chosenGates.length);
  const crowCounts = distributeCount(spec.crows, chosenGates.length);

  const groups: SpawnGroupPlan[] = chosenGates.map((gate, idx) => {
    const { edge, spawnTile } = gate;
    const enemyCounts: Partial<Record<EnemyKind, number>> = {};
    if (weaselCounts[idx] > 0) enemyCounts.weasel = weaselCounts[idx];
    if (stoatCounts[idx] > 0) enemyCounts.stoat = stoatCounts[idx];
    if (crowCounts[idx] > 0) enemyCounts.crow = crowCounts[idx];
    if (idx === 0 && spec.bossKind) {
      enemyCounts[spec.bossKind] = 1;
    }

    return {
      edge,
      spawnTile: { ...spawnTile },
      enemyCounts,
      previewPaths: {},
      previewTargets: {},
    };
  });

  if (landmarkHeatEnabled) {
    for (const lm of landmarks) {
      if (!lm.isLit) continue;
      let nearestIdx = 0;
      let nearestDist = Infinity;
      for (let i = 0; i < groups.length; i++) {
        const g = groups[i].spawnTile;
        const d = Math.hypot(lm.gridPos.x - g.x, lm.gridPos.y - g.y);
        if (d < nearestDist) {
          nearestDist = d;
          nearestIdx = i;
        }
      }
      const counts = groups[nearestIdx].enemyCounts;
      if (day <= 3) {
        counts.weasel = (counts.weasel ?? 0) + 1;
      } else {
        counts.stoat = (counts.stoat ?? 0) + 1;
      }
    }
  }

  if (contestedStrongholdsEnabled) {
    for (const lm of landmarks) {
      if (lm.isLit) continue;
      if (lm.landmarkId !== 'sunken_bell_shrine' && lm.landmarkId !== 'old_apiary') continue;
      let nearestIdx = 0;
      let nearestDist = Infinity;
      for (let i = 0; i < groups.length; i++) {
        const g = groups[i].spawnTile;
        const d = Math.hypot(lm.gridPos.x - g.x, lm.gridPos.y - g.y);
        if (d < nearestDist) {
          nearestDist = d;
          nearestIdx = i;
        }
      }
      const counts = groups[nearestIdx].enemyCounts;
      if (lm.landmarkId === 'sunken_bell_shrine') {
        counts.stoat = (counts.stoat ?? 0) + 1;
      } else {
        counts.crow = (counts.crow ?? 0) + 1;
      }
    }
  }

  const totalEnemies = groups.reduce(
    (sum, g) => sum + Object.values(g.enemyCounts).reduce((a, b) => a + (b ?? 0), 0),
    0,
  );

  const basePlan: WavePlan = {
    day,
    groups,
    totalEnemies,
    flavorText: objective ? WAVE_OBJECTIVE_TEXT[objective] : spec.flavorText,
    objective,
    weather: spec.weather,
    nightTitle: spec.nightTitle,
    bossKind: spec.bossKind,
    archetype: spec.archetype,
    forecastTag: spec.forecastTag,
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
export function expandWaveSpawnQueue(plan: WavePlan, compressionPercent = 0): QueuedSpawn[] {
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
  const span = Math.max(0, duration - startDelay) * (1 - compressionPercent / 100);
  const step = total > 1 ? span / (total - 1) : 0;

  return buckets.map((item, idx) => ({
    delay: Number((startDelay + idx * step).toFixed(3)),
    kind: item.kind,
    edge: item.edge,
    spawnTile: item.spawnTile,
  }));
}
