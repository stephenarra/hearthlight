import { describe, expect, it } from 'vitest';
import { newCheckpoint, playAction, replayCheckpoint } from './journal';
import {
  RUN_DEFAULT_SEEDS, RUN_MIDBOSS_DAY, RUN_MIDBOSS_HEAL, RUN_TWIN_BOSS_FIRE_DAMAGE,
  getEnemyName, rollBossArc,
} from './rules';
import { Sim } from './sim';
import type { GridPos } from './types';

const playNight = (sim: Sim) => {
  sim.ringBell();
  while (sim.phase === 'NIGHT_PHASE') sim.step(0.05);
};

function spawn(sim: Sim, kind: string, pos: GridPos, pathheadIndex = 0) {
  (sim as any).spawnEnemy({ time: 0, kind, pathheadIndex, edge: 'west', spawnPos: pos, path: [pos] });
  return sim.enemies[sim.enemies.length - 1];
}

describe('run pacing', () => {
  it('always deals an Acorn Tower on Day 1', () => {
    for (const { seed } of RUN_DEFAULT_SEEDS) {
      expect(new Sim(seed).handCards.some(c => c.kind === 'acorn')).toBe(true);
    }
  });

  it('replays a rule chosen on Day 2', () => {
    const sim = new Sim(1);
    const cp = newCheckpoint(sim);
    playNight(sim);
    sim.continueFromDawn();
    const action = { type: 'rule' as const, ruleId: sim.runRuleChoices[1] };
    expect(playAction(sim, action)).toBe(true);
    cp.entries.push({ type: 'night' }, { type: 'dawn', reward: null }, action);
    cp.day = 2;
    const copy = new Sim(1);
    expect(replayCheckpoint(copy, cp)).toBe(true);
    expect(copy.runRule).toBe(action.ruleId);
  });

  it('forecasts both Twin Raccoon paths and names them consistently', () => {
    const sim = new Sim(1);
    expect(rollBossArc(1)).toBe('siege');
    const forecast = sim.getRunSnapshot().bossForecast!;
    expect(forecast).toMatchObject({ day: RUN_MIDBOSS_DAY, count: 2, paths: [1, 2], fireDamage: RUN_TWIN_BOSS_FIRE_DAMAGE });
    expect(getEnemyName('stoat_boss', 2)).toBe('Twin Raccoon');
    expect(getEnemyName('stoat_boss', 1)).toBe('The Lantern Thief');

    (sim as any).beginDay(RUN_MIDBOSS_DAY);
    const boss = spawn(sim, 'stoat_boss', sim.firePos, 1);
    boss.pathIndex = boss.path.length;
    (sim as any).updateEnemies(0.05);
    expect(sim.fireHp).toBe(sim.fireMaxHp - RUN_TWIN_BOSS_FIRE_DAMAGE);
    expect(sim.bossOutcome).toBe('Twin Raccoon reached the Fire on Path 2.');
  });

  it('restores Fire health after surviving the mid-run boss', () => {
    const sim = new Sim(1);
    sim.day = RUN_MIDBOSS_DAY;
    sim.fireHp = 4;
    (sim as any).resolveDawn();
    expect(sim.fireHp).toBe(4 + RUN_MIDBOSS_HEAL);
    expect(sim.dawnReport?.bossHealed).toBe(RUN_MIDBOSS_HEAL);
  });

  it('previews the path tiles a tower would cover', () => {
    const sim = new Sim(1);
    const tower = sim.handCards.find(c => c.kind === 'acorn')!;
    sim.selectCard(tower.uid);
    const spot = sim.grid.flat().map(t => t.gridPos)
      .find(p => sim.canPlaceCard(p, tower).valid && sim.getTowerWaveForecast('acorn_tower', p).routes.length > 0)!;
    sim.setHoveredTile(spot);
    expect(sim.hoverInfo?.covered?.length).toBeGreaterThanOrEqual(2);
    expect(sim.hoverInfo?.hints[0]).toMatch(/^Covers \d+ path tiles$/);
    expect(sim.getTowerWaveForecast('acorn_tower', spot).routes).toHaveLength(1);
  });

  it('says how much health a boss had left when the Fire went out', () => {
    const lose = (hp: number[]) => {
      const sim = new Sim(1);
      sim.pickRunRule('crossfire');
      (sim as any).beginDay(RUN_MIDBOSS_DAY);
      expect(sim.ringBell()).toBe(true);
      (sim as any).pendingSpawns = [];
      sim.fireHp = 1;
      hp.forEach((share, i) => {
        const boss = spawn(sim, 'stoat_boss', sim.firePos, i);
        boss.hp = boss.maxHp * share;
        if (i === 0) boss.pathIndex = boss.path.length;
      });
      while (sim.phase === 'NIGHT_PHASE') sim.step(0.05);
      expect(sim.phase).toBe('GAME_OVER');
      return sim.bossHealthLeft;
    };
    expect(lose([0.114])).toBe('The other Twin Raccoon had 12% health left.');
    expect(lose([0.114, 1])).toBe('The Twin Raccoons had 12% and 100% health left.');
    expect(new Sim(1).bossHealthLeft).toBe('');
  });

  it('shows what unlit Landmarks give while a Lantern is in hand', () => {
    const sim = new Sim(1);
    expect(sim.activeCard?.kind).toBe('path');
    expect(sim.getLandmarkRewards()).toEqual([]);
    const lantern = (sim as any).makeCard('lantern');
    sim.handCards.push(lantern);
    sim.selectCard(lantern.uid);
    const unlit = sim.landmarks.filter((lm) => !lm.isLit);
    expect(unlit.length).toBeGreaterThan(0);
    expect(sim.getLandmarkRewards().map((r) => r.pos)).toEqual(unlit.map((lm) => lm.gridPos));
    for (const lm of sim.landmarks) lm.isLit = true;
    expect(sim.getLandmarkRewards()).toEqual([]);
  });
});
