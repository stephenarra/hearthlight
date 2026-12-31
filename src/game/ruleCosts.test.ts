import { describe, expect, it } from 'vitest';
import {
  RUN_BURNING_ROAD_ACORN_DAMAGE_MULT, RUN_BURNING_ROAD_BASE_DPS,
  RUN_BURNING_ROAD_PER_TILE_DPS,
  RUN_CROSSFIRE_HIVE_DAMAGE_MULT, RUN_EMPTY_PATH_BESIDE_PATH_DAMAGE_MULT,
  RUN_EMPTY_PATH_BRAMBLE_DPS, RUN_GREAT_SWARM_ACORN_DAMAGE_MULT,
  RUN_LAST_LIGHT_ACORN_DAMAGE_MULT, RUN_LAST_LIGHT_BLAST_DAMAGE, RUN_RULE_IDS, RUN_RULE_SPECS,
  RUN_THORN_GARDEN_ACORN_DAMAGE_MULT, describeDamageCut,
} from './rules';
import { Sim } from './sim';
import type { RunRuleId } from './runTypes';
import type { EnemyKind, EnemyState, GridPos, TileKind } from './types';

/** A sim with an empty, flat patch around the Fire, so only what a test builds is there. */
function bareSim(rule: RunRuleId | null) {
  const sim = new Sim(1);
  sim.runRule = rule;
  const f = sim.firePos;
  for (let dy = -3; dy <= 3; dy++) {
    for (let dx = -3; dx <= 3; dx++) {
      const t = sim.grid[f.y + dy]?.[f.x + dx];
      if (!t || (dx === 0 && dy === 0)) continue;
      Object.assign(t, { tileId: 'meadow', terrain: 'village', elevation: 0, isCliff: false, landmarkId: undefined, isCauseway: false });
    }
  }
  sim.landmarks.forEach((lm) => (lm.isLit = false));
  const at = (dx: number, dy: number): GridPos => ({ x: f.x + dx, y: f.y + dy });
  return { sim, at };
}

function build(sim: Sim, pos: GridPos, tileId: TileKind) {
  Object.assign(sim.grid[pos.y][pos.x], { tileId, isConnectedToFire: true, isPutOut: false, fireCooldown: 0, wasDamagedThisNight: false });
}

function spawn(sim: Sim, kind: EnemyKind, pos: GridPos): EnemyState {
  (sim as any).spawnEnemy({ time: 0, kind, pathheadIndex: 0, edge: 'west', spawnPos: pos, path: [pos, sim.firePos] });
  const enemy = sim.enemies[sim.enemies.length - 1];
  enemy.hp = enemy.maxHp = 5000;
  return enemy;
}

/** One volley from every building: direct damage plus acorns in flight. */
function volley(sim: Sim) {
  const before = sim.enemies.reduce((sum, e) => sum + e.hp, 0);
  (sim as any).updateDefenses(0.05);
  return before - sim.enemies.reduce((sum, e) => sum + e.hp, 0) +
    sim.projectiles.reduce((sum, p) => sum + p.damage, 0);
}

describe('run rule costs', () => {
  it('states each rule’s cost in its player text, from the same constants', () => {
    const cuts: Record<RunRuleId, number> = {
      empty_path: RUN_EMPTY_PATH_BESIDE_PATH_DAMAGE_MULT,
      crossfire: RUN_CROSSFIRE_HIVE_DAMAGE_MULT,
      last_light: RUN_LAST_LIGHT_ACORN_DAMAGE_MULT,
      burning_road: RUN_BURNING_ROAD_ACORN_DAMAGE_MULT,
      thorn_garden: RUN_THORN_GARDEN_ACORN_DAMAGE_MULT,
      great_swarm: RUN_GREAT_SWARM_ACORN_DAMAGE_MULT,
    };
    for (const rule of RUN_RULE_IDS) {
      expect(cuts[rule]).toBeLessThan(1);
      expect(RUN_RULE_SPECS[rule].shortDesc).toContain(describeDamageCut(cuts[rule]));
    }
  });
});

describe('run rule gains', () => {
  /** Damage one second on a path tile deals to a raider standing still. */
  function ground(rule: RunRuleId, straight: number) {
    const { sim, at } = bareSim(rule);
    const tiles = Array.from({ length: straight }, (_, i) => at(i - 3, -2));
    for (const p of tiles) sim.grid[p.y][p.x].tileId = 'path';
    sim.pathheads.splice(1);
    Object.assign(sim.pathheads[0], { tiles, active: true });
    const enemy = spawn(sim, 'weasel', tiles[1]);
    enemy.moveSpeed = 0;
    enemy.path = [tiles[1], tiles[1]];
    enemy.pathIndex = 1;
    (sim as any).updateEnemies(1);
    return 5000 - enemy.hp;
  }

  it('burns raiders on straight path under Burning Road', () => {
    expect(ground('burning_road', 4)).toBeCloseTo(RUN_BURNING_ROAD_BASE_DPS + 3 * RUN_BURNING_ROAD_PER_TILE_DPS);
  });

  it('grows brambles beside paths under Empty Path', () => {
    // The tile has empty ground above and below it.
    expect(ground('empty_path', 4)).toBeCloseTo(2 * RUN_EMPTY_PATH_BRAMBLE_DPS);
  });

  it('pierces a whole row under Crossfire, and never aims off the rows and columns', () => {
    const run = (rule: RunRuleId | null, spots: Array<[number, number]>) => {
      const { sim, at } = bareSim(rule);
      build(sim, at(1, -1), 'acorn_tower');
      for (const [dx, dy] of spots) spawn(sim, 'weasel', at(dx, dy));
      volley(sim);
      return sim.enemies.filter((e) => e.hp < e.maxHp).length;
    };
    expect(run('crossfire', [[0, -1], [-1, -1]])).toBe(2);
    expect(run('crossfire', [[-1, -2]])).toBe(0);
    const { sim, at } = bareSim('crossfire');
    build(sim, at(1, -1), 'acorn_tower');
    spawn(sim, 'weasel', at(-1, -2));
    expect(volley(sim)).toBe(0);
  });

  it('blasts raiders from a lost Lantern under Last Light', () => {
    const lost = (rule: RunRuleId | null) => {
      const { sim, at } = bareSim(rule);
      build(sim, at(-1, -1), 'lantern');
      const enemy = spawn(sim, 'weasel', at(-1, -1));
      (sim as any).putOutLanternAt(at(-1, -1));
      return 5000 - enemy.hp;
    };
    expect(lost('last_light') - lost(null)).toBe(RUN_LAST_LIGHT_BLAST_DAMAGE);
  });
});
