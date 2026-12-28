import { describe, expect, it } from 'vitest';
import { GRID_SIZE } from './constants';
import { generateMap } from './mapGen';
import { computeLightSources, previewPlacementLinks, recomputeNetwork } from './network';
import { canPlaceTile, findPath } from './pathfinding';
import { GameSim } from './sim';
import type { GridPos, LightSource, TileNode } from './types';
import { recomputeWavePreviews } from './waves';
import { LightMapField } from '../render/lightmap';

const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env;
const runPerf = env?.PERF === '1';

interface BenchStats {
  name: string;
  unit: string;
  iterations: number;
  meanMs: number;
  p50Ms: number;
  p95Ms: number;
  maxMs: number;
  opsPerSec: number;
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor(sorted.length * p)));
  return sorted[idx];
}

function bench(name: string, unit: string, warmup: number, iterations: number, fn: (i: number) => void): BenchStats {
  for (let i = 0; i < warmup; i++) {
    fn(i);
  }
  const samples = new Array<number>(iterations);
  for (let i = 0; i < iterations; i++) {
    const t0 = performance.now();
    fn(i);
    samples[i] = performance.now() - t0;
  }
  samples.sort((a, b) => a - b);
  let sum = 0;
  for (let i = 0; i < iterations; i++) sum += samples[i];
  const meanMs = sum / iterations;
  return {
    name,
    unit,
    iterations,
    meanMs,
    p50Ms: percentile(samples, 0.5),
    p95Ms: percentile(samples, 0.95),
    maxMs: samples[iterations - 1],
    opsPerSec: meanMs > 0 ? 1000 / meanMs : Infinity,
  };
}

function formatStats(results: BenchStats[]): string {
  const header = [
    'Benchmark'.padEnd(28),
    'Mean (ms)'.padStart(10),
    'P50 (ms)'.padStart(10),
    'P95 (ms)'.padStart(10),
    'Max (ms)'.padStart(10),
    'Ops/s'.padStart(10),
  ].join(' | ');
  const sep = '-'.repeat(header.length);
  const rows = results.map((r) =>
    [
      r.name.padEnd(28),
      r.meanMs.toFixed(4).padStart(10),
      r.p50Ms.toFixed(4).padStart(10),
      r.p95Ms.toFixed(4).padStart(10),
      r.maxMs.toFixed(4).padStart(10),
      r.opsPerSec.toFixed(0).padStart(10),
    ].join(' | '),
  );
  return [header, sep, ...rows].join('\n');
}

function createBusySim(seed: number): GameSim {
  const sim = new GameSim(seed);
  sim.startGame();

  // Place a realistic mid/late-game network of lanterns, paths, and towers
  const lanternCoords: GridPos[] = [
    { x: 5, y: 2 },
    { x: 7, y: 4 },
    { x: 4, y: 7 },
    { x: 2, y: 4 },
    { x: 7, y: 2 },
    { x: 2, y: 7 },
    { x: 8, y: 6 },
    { x: 1, y: 2 },
    { x: 6, y: 8 },
    { x: 3, y: 1 },
  ];
  for (const pos of lanternCoords) {
    const tile = sim.grid[pos.y][pos.x];
    if (tile.tileId === 'empty' && tile.terrain !== 'creek') {
      tile.tileId = 'lantern_post';
      tile.placed = true;
      tile.baseLightRadius = 2.6;
      tile.currentLightRadius = 2.6;
      tile.isSnuffed = false;
    }
  }
  const pathCoords: GridPos[] = [
    { x: 4, y: 3 },
    { x: 5, y: 3 },
    { x: 6, y: 3 },
    { x: 4, y: 5 },
    { x: 5, y: 5 },
    { x: 6, y: 5 },
    { x: 3, y: 4 },
    { x: 6, y: 4 },
  ];
  for (const pos of pathCoords) {
    const tile = sim.grid[pos.y][pos.x];
    if (tile.tileId === 'empty') {
      tile.tileId = tile.terrain === 'creek' ? 'bridge' : 'cobble_path';
      tile.placed = true;
    }
  }
  const towerCoords: GridPos[] = [
    { x: 3, y: 3 },
    { x: 6, y: 2 },
    { x: 5, y: 6 },
    { x: 3, y: 6 },
  ];
  for (const pos of towerCoords) {
    const tile = sim.grid[pos.y][pos.x];
    if (tile.tileId === 'empty' && tile.terrain !== 'creek') {
      tile.tileId = 'squirrel_belfry';
      tile.placed = true;
    }
  }

  recomputeNetwork(sim.grid, sim.landmarks, sim.tethers, sim.simTime);
  return sim;
}

describe('performance benchmark harness', () => {
  it.skipIf(!runPerf)(
    'measures CPU hot paths and prints baseline table',
    () => {
      const results: BenchStats[] = [];

      // 1. Map generation
      results.push(
        bench('mapGen (1 seed)', 'ms', 5, 40, (i) => {
          generateMap(1000 + i);
        }),
      );

      // Prepare busy mid/late game sim
      const sim = createBusySim(424242);

      // 2. Network BFS recomputation
      let prevTethers = sim.tethers;
      results.push(
        bench('recomputeNetwork (dense)', 'ms', 20, 400, (i) => {
          const res = recomputeNetwork(sim.grid, sim.landmarks, prevTethers, 10 + i * 0.01);
          prevTethers = res.tethers;
        }),
      );

      // 3. Pathfinding batch (20 ground + 10 squad + 10 otter queries)
      const pathQueries: Array<{ start: GridPos; goal: GridPos; mode: 'enemy_ground' | 'squad' | 'otter' }> = [
        { start: { x: 0, y: 0 }, goal: { x: 4, y: 4 }, mode: 'enemy_ground' },
        { start: { x: 9, y: 0 }, goal: { x: 4, y: 4 }, mode: 'enemy_ground' },
        { start: { x: 0, y: 9 }, goal: { x: 4, y: 4 }, mode: 'enemy_ground' },
        { start: { x: 9, y: 9 }, goal: { x: 4, y: 4 }, mode: 'enemy_ground' },
        { start: { x: 0, y: 4 }, goal: { x: 9, y: 5 }, mode: 'squad' },
        { start: { x: 1, y: 8 }, goal: { x: 8, y: 1 }, mode: 'squad' },
        { start: { x: 0, y: 5 }, goal: { x: 9, y: 4 }, mode: 'otter' },
        { start: { x: 2, y: 0 }, goal: { x: 7, y: 9 }, mode: 'otter' },
      ];
      results.push(
        bench('findPath (8 queries)', 'ms', 20, 300, () => {
          for (let q = 0; q < pathQueries.length; q++) {
            const pq = pathQueries[q];
            findPath(sim.grid, pq.start, pq.goal, { mode: pq.mode });
          }
        }),
      );

      // 4. Wave preview recomputation (hovering cobble path)
      results.push(
        bench('recomputeWavePreviews', 'ms', 10, 200, (i) => {
          const hx = (i * 3) % GRID_SIZE;
          const hy = (i * 7) % GRID_SIZE;
          const previewGrid: TileNode[][] = sim.grid.map((row, y) =>
            y === hy
              ? row.map((cell, x) =>
                  x === hx ? { ...cell, tileId: 'cobble_path', placed: true } : cell,
                )
              : row,
          );
          recomputeWavePreviews(sim.wavePlan, previewGrid, sim.landmarks);
        }),
      );

      // 5. Day-phase valid tiles overlay scan (10x10 canPlaceTile + previewPlacementLinks)
      results.push(
        bench('dayValidTilesScan (10x10)', 'ms', 20, 400, () => {
          let count = 0;
          for (let gy = 0; gy < GRID_SIZE; gy++) {
            for (let gx = 0; gx < GRID_SIZE; gx++) {
              const p = { x: gx, y: gy };
              const check = canPlaceTile(sim.grid, p, 'lantern_post');
              if (!check.valid) continue;
              const links = previewPlacementLinks(sim.grid, sim.landmarks, p, 'lantern_post');
              if (links.neighborPositions.length > 0 || links.wouldLightLandmarks.length > 0) {
                count++;
              }
            }
          }
          expect(count).toBeGreaterThanOrEqual(0);
        }),
      );

      // 6. computeLightSources
      results.push(
        bench('computeLightSources', 'ms', 20, 500, () => {
          computeLightSources(sim.grid, sim.squads, sim.landmarks);
        }),
      );

      // 7. LightMapField.update (128x128 CPU texture bake + 3 ripples)
      const lightMap = new LightMapField();
      const lights: LightSource[] = computeLightSources(sim.grid, sim.squads, sim.landmarks);
      // Add extra synthetic lights to simulate late-game density (20 total)
      while (lights.length < 20) {
        const idx = lights.length;
        lights.push({
          x: ((idx * 37) % 10) - 4.5,
          y: 0.65,
          z: ((idx * 53) % 10) - 4.5,
          radius: 2.4,
          intensity: 0.9,
        });
      }
      lightMap.triggerRipple(0, 0, 3.0, 100);
      lightMap.triggerRipple(-2.5, 2.0, 2.8, 100);
      lightMap.triggerRipple(2.2, -1.8, 2.6, 100);
      results.push(
        bench('LightMapField.update (20L)', 'ms', 15, 200, (i) => {
          lightMap.update(lights, 10 + i * 0.016, 0.0);
        }),
      );
      // Also measure static/idle lightmap update (0 ripples)
      const staticLightMap = new LightMapField();
      results.push(
        bench('LightMapField.static (20L)', 'ms', 15, 200, (i) => {
          staticLightMap.update(lights, 10 + i * 0.016, 0.0);
        }),
      );

      // 8. Night-phase sim.step() (busy wave)
      const nightSim = createBusySim(90909);
      nightSim.ringDuskBell();
      // Warm up into wave combat
      for (let t = 0; t < 180; t++) {
        nightSim.step(1 / 60);
        nightSim.drainEvents();
      }
      results.push(
        bench('sim.step (night combat)', 'ms', 30, 300, () => {
          nightSim.step(1 / 60);
          nightSim.drainEvents();
        }),
      );

      // 9. getSnapshot() serialization
      results.push(
        bench('sim.getSnapshot', 'ms', 20, 400, () => {
          nightSim.getSnapshot();
        }),
      );

      console.log('\n=== Hearthlight CPU Performance Report ===\n' + formatStats(results) + '\n');
      if (env?.PERF_JSON === '1') {
        console.log('PERF_JSON=' + JSON.stringify(results));
      }
      lightMap.dispose();
      staticLightMap.dispose();
      expect(results.length).toBeGreaterThan(0);
    },
    60_000,
  );
});
