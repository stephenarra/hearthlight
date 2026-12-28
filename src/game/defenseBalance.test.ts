import { describe, expect, it } from 'vitest';
import { ENEMY_SPECS, HEARTH_POS } from './constants';
import { GameSim } from './sim';
import type { EnemyKind, EnemyState, GridPos } from './types';

type Defense = 'squirrel_belfry' | 'bee_hive';
type Wave = 'ground' | 'crows' | 'mixed';
type Internal = { stepTowers(dt: number): void; stepProjectiles(dt: number): void };

// Isolates one lit defense from squads, landmarks and pathfinding. Raiders approach
// along a straight lane and escape at the defense. This is a comparative stress
// test, not a full game or a model of player placement.
function runLane(defense: Defense, bonus: boolean, wave: Wave, interval: number) {
  const sim = new GameSim(42);
  sim.startGame(42);
  sim.landmarks = [];
  sim.squads = [];
  sim.enemies = [];
  sim.projectiles = [];
  for (const row of sim.grid) for (const tile of row) {
    if (tile.tileId === 'squirrel_belfry' || tile.tileId === 'bee_hive' || tile.tileId === 'berry_patch') tile.tileId = 'empty';
  }
  const pos: GridPos = { x: HEARTH_POS.x + (defense === 'squirrel_belfry' && bonus ? 1 : 3), y: HEARTH_POS.y };
  const tile = sim.grid[pos.y][pos.x];
  tile.tileId = defense;
  tile.isConnectedToHearth = true;
  tile.isSnuffed = false;
  tile.fireCooldown = 0;
  if (defense === 'bee_hive' && bonus) sim.grid[pos.y + 1][pos.x].tileId = 'berry_patch';
  const kinds: EnemyKind[] = wave === 'ground' ? ['weasel', 'weasel', 'stoat'] : wave === 'crows' ? ['crow'] : ['weasel', 'crow', 'stoat', 'crow'];
  const internal = sim as unknown as Internal;
  const dt = 0.05;
  let spawned = 0, escaped = 0;
  const enemies: EnemyState[] = [];
  const total = 12;
  for (let step = 0; step < 1000; step++) {
    const t = step * dt;
    while (spawned < total && t + 1e-6 >= spawned * interval) {
      const kind = kinds[spawned % kinds.length];
      const spec = ENEMY_SPECS[kind];
      const enemy: EnemyState = {
        id: `lane-${spawned}`, kind, pos: { x: pos.x + 3.5, y: pos.y }, path: [], pathIndex: 0,
        hp: spec.hp, maxHp: spec.hp, damage: spec.damage, moveSpeed: spec.moveSpeed,
        attackCooldown: 0, attackInterval: spec.attackInterval, targetTile: null, targetSquadId: null,
        slowTimer: 0, slowFactor: 0, facingAngle: 0, attackAnimTimer: 0, hitFlashTimer: 0,
        isFlying: spec.isFlying, knockbackTimer: 0, knockbackVel: { x: 0, y: 0 },
      };
      sim.enemies.push(enemy);
      enemies.push(enemy);
      spawned++;
    }
    internal.stepTowers(dt);
    internal.stepProjectiles(dt);
    for (const enemy of [...sim.enemies]) {
      enemy.pos.x -= enemy.moveSpeed * dt;
      if (enemy.pos.x <= pos.x) {
        escaped++;
        sim.enemies.splice(sim.enemies.indexOf(enemy), 1);
      }
    }
    if (spawned === total && sim.enemies.length === 0) break;
  }
  const damage = enemies.reduce((sum, enemy) => sum + enemy.maxHp - Math.max(0, enemy.hp), 0);
  return { stopped: total - escaped, damage };
}

const run = (defense: Defense, bonus: boolean, wave: Wave) =>
  [0.6, 0.9, 1.2].map((interval) => runLane(defense, bonus, wave, interval));

describe('targeted defense lane comparison', () => {
  it('compares matched ground, crow and mixed waves', () => {
    const waves: Wave[] = ['ground', 'crows', 'mixed'];
    const results = waves.map((wave) => ({ wave, tower: run('squirrel_belfry', false, wave), towerBonus: run('squirrel_belfry', true, wave), hive: run('bee_hive', false, wave), hiveBonus: run('bee_hive', true, wave) }));
    console.log('\nDefense lane results: stopped out of 12 and damage at 0.6s / 0.9s / 1.2s spawn intervals\n' + JSON.stringify(results, null, 2));
    const [ground, crows] = results;
    for (let i = 0; i < 3; i++) {
      expect(ground.tower[i].damage).toBeGreaterThan(ground.hive[i].damage);
      expect(ground.tower[i].damage).toBeGreaterThan(ground.hiveBonus[i].damage);
      expect(crows.hive[i].damage).toBeGreaterThan(crows.tower[i].damage);
      expect(crows.hiveBonus[i].damage).toBeGreaterThan(crows.hive[i].damage);
    }
  });
});
