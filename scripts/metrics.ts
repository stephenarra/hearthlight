import { GRID_SIZE, HIGH_GROUND_ELEVATION, CARDINAL_DIRS, NEIGHBOR_8_DIRS, isInBounds, sameTile } from '../src/game/constants';
import {
  RUN_ACTION_IDS,
  RUN_BOSS_ARC_IDS,
  RUN_BOSS_ARCS,
  RUN_DEFAULT_SEEDS,
  RUN_KEEPER_IDS,
  RUN_RULE_IDS,
} from '../src/game/rules';
import { Sim } from '../src/game/sim';
import type { GridPos } from '../src/game/types';
import type { ActionId, BossArcId, Card, CardPlayMode, KeeperId, DraftOption, RunRuleId } from '../src/game/runTypes';

type Policy = 'random' | 'greedy_short' | 'turtle' | 'synergy' | 'loop_snake';

const SEEDS = [1, 2, 3, 7, 13, 21, 9001, 9003, 9007, 9016, 9021, 9034];
const POLICIES: Policy[] = ['random', 'greedy_short', 'turtle', 'synergy', 'loop_snake'];

function makeRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function getAllValid(sim: Sim, card: Card): GridPos[] {
  const out: GridPos[] = [];
  for (let y = 0; y < GRID_SIZE; y++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      if (sim.canPlaceCard({ x, y }, card).valid) out.push({ x, y });
    }
  }
  return out;
}

function distToNearestPath(sim: Sim, pos: GridPos): number {
  let best = 99;
  for (const th of sim.pathheads) {
    for (const p of th.tiles) {
      const d = Math.hypot(p.x - pos.x, p.y - pos.y);
      if (d < best) best = d;
    }
  }
  return best;
}

function distToNearestActivePath(sim: Sim, pos: GridPos): number {
  let best = 99;
  for (const th of sim.pathheads) {
    if (!th.active) continue;
    for (const p of th.tiles) {
      const d = Math.hypot(p.x - pos.x, p.y - pos.y);
      if (d < best) best = d;
    }
  }
  return best < 99 ? best : distToNearestPath(sim, pos);
}

function countAdjacent(sim: Sim, pos: GridPos, pred: (x: number, y: number) => boolean, diag = true): number {
  const dirs = diag ? NEIGHBOR_8_DIRS : CARDINAL_DIRS;
  let c = 0;
  for (const d of dirs) {
    const nx = pos.x + d.x, ny = pos.y + d.y;
    if (isInBounds(nx, ny) && pred(nx, ny)) c++;
  }
  return c;
}

function countEmptyPathNeighbors(sim: Sim, pos: GridPos): number {
  return countAdjacent(sim, pos, (x, y) => {
    const nt = sim.grid[y][x];
    return nt.tileId === 'meadow' && nt.terrain !== 'creek' && !nt.isCliff && !nt.landmarkId;
  }, false);
}

function isNextToPath(sim: Sim, pos: GridPos): boolean {
  return countAdjacent(sim, pos, (x, y) => sim.grid[y][x].tileId === 'path' || sim.grid[y][x].tileId === 'bridge', false) > 0;
}

function countBuildings(sim: Sim): { lanterns: number; litLanterns: number; acorns: number; hives: number; patches: number } {
  let lanterns = 0, litLanterns = 0, acorns = 0, hives = 0, patches = 0;
  for (let y = 0; y < GRID_SIZE; y++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      const t = sim.grid[y][x];
      if (t.tileId === 'lantern') {
        lanterns++;
        if (!t.isPutOut && t.isConnectedToFire) litLanterns++;
      } else if (t.tileId === 'acorn_tower') acorns++;
      else if (t.tileId === 'beehive') hives++;
      else if (t.tileId === 'berry_patch') patches++;
    }
  }
  return { lanterns, litLanterns, acorns, hives, patches };
}

function waveHasCrows(sim: Sim): boolean {
  return sim.wavePlan.groups.some(g => (g.enemyCounts.crow ?? 0) > 0 || (g.enemyCounts.crow_boss ?? 0) > 0 || (g.enemyCounts.gale_boss ?? 0) > 0);
}

function scoreTacticPos(
  sim: Sim,
  tacticId: string,
  pos: GridPos,
  rule: RunRuleId,
  rng: () => number,
): number {
  const t = sim.grid[pos.y][pos.x];
  const distFire = Math.hypot(pos.x - sim.firePos.x, pos.y - sim.firePos.y);
  const nearFire = -distFire * 0.4;
  if (tacticId === 'loose_swarm') {
    const hasCrows = waveHasCrows(sim);
    return (hasCrows ? 12 : 4) + (t.tileId === 'fire' ? 2 : 0) + rng() * 0.05;
  }
  const isPath = t.tileId === 'path' || t.tileId === 'bridge';
  if (!isPath) return -50;
  const brambles = rule === 'empty_path' ? countEmptyPathNeighbors(sim, pos) : 0;
  const crossfireBonus = rule === 'crossfire' && tacticId === 'acorn_volley' ? sim.getCrossfireLaneCount(pos) * 0.8 : 0;
  const tightBerries = sim.berries < 4 ? 5 : 0;
  return 6.5 + tightBerries + brambles * 1.4 + crossfireBonus + nearFire + rng() * 0.05;
}

function scoreTowerPlacement(
  sim: Sim,
  tileId: 'acorn_tower' | 'beehive',
  pos: GridPos,
  policy: Policy,
  rule: RunRuleId,
): number {
  const t = sim.grid[pos.y][pos.x];
  const distFire = Math.hypot(pos.x - sim.firePos.x, pos.y - sim.firePos.y);
  const distPath = distToNearestPath(sim, pos);
  if (tileId === 'acorn_tower') {
    let score = 0;
    if (rule === 'crossfire') {
      score = sim.getCrossfireLaneCount(pos) * 3.8 + (t.elevation >= HIGH_GROUND_ELEVATION ? 4 : 0);
    } else if (rule === 'empty_path') {
      score = -distPath * 2.2 + (isNextToPath(sim, pos) ? -10 : 6);
    } else {
      score = -distPath * 3.5;
    }
    if (policy === 'turtle') score -= distFire * 1.5;
    if (t.elevation >= HIGH_GROUND_ELEVATION) score += 5;
    if (rule !== 'empty_path') {
      const adjPath = countAdjacent(sim, pos, (x, y) => sim.grid[y][x].tileId === 'path' || sim.grid[y][x].tileId === 'bridge', true);
      score += adjPath * 2.5;
    }
    if (t.isInLightLoop) score += 3;
    return score;
  }
  const adjPatch = countAdjacent(sim, pos, (x, y) => sim.grid[y][x].tileId === 'berry_patch', true);
  let score = adjPatch * 8 + (t.isInLightLoop ? 2 : 0);
  if (rule === 'great_swarm') {
    // Safe deep hives share the entire connected light network!
    score += (distPath >= 2.2 ? 6.0 : -3.0) + adjPatch * 2.0 + (t.isInLightLoop ? 4.0 : 0) + (t.isConnectedToFire ? 4.0 : 0);
  } else {
    score -= distPath * 1.2;
  }
  if (rule === 'empty_path' && isNextToPath(sim, pos)) score -= 6;
  if (waveHasCrows(sim)) score += 6;
  return score;
}

function scoreLanternSpot(
  sim: Sim,
  pos: GridPos,
  policy: Policy,
  rule: RunRuleId,
  specialId?: string,
): number {
  const distFire = Math.hypot(pos.x - sim.firePos.x, pos.y - sim.firePos.y);
  const distPath = distToNearestPath(sim, pos);
  if (policy === 'turtle') return -distFire * 4;
  const preview = sim.getPreviewLinks(pos, 'lantern', specialId === 'prism_post' ? 'prism_post' : undefined);
  const snap = sim.getRunSnapshot();
  const linkCount = preview.neighborPositions.length;
  let score = preview.wouldLightLandmarks.length * 10;
  if (policy === 'loop_snake' && linkCount >= 2) score += 9;
  if (linkCount >= 2) score += 3;
  if (rule === 'empty_path' && isNextToPath(sim, pos)) score -= 7.5;
  if (rule === 'last_light' && distPath <= 1.6) score += 8.0;
  if (rule === 'great_swarm' && linkCount >= 2) score += 5.0;
  if (rule === 'thorn_garden' && distPath <= 1.8) score += 3.5;
  if (specialId === 'prism_post') score += (distPath <= 1.8 ? 8 : 0);
  if (specialId === 'spark_lantern') score += (linkCount >= 2 ? 12 : -4) + (distPath <= 2.2 ? 5 : 0);
  if (specialId === 'flare_post') score += (distPath <= 1.8 ? 9 : 0) + (distFire >= 2.2 ? 3 : 0);
  if (specialId === 'watchfire') score += (distPath <= 2.0 ? 8 : 0);
  if (specialId === 'bell_post') {
    const nearTowers = countAdjacent(sim, pos, (x, y) => sim.grid[y][x].tileId === 'acorn_tower' || sim.grid[y][x].tileId === 'beehive', true);
    score += nearTowers * 6 + (distPath <= 2.2 ? 3 : 0);
  }
  let unlitGain = 0;
  for (let y = Math.max(0, Math.floor(pos.y - 2)); y <= Math.min(GRID_SIZE - 1, Math.ceil(pos.y + 2)); y++) {
    for (let x = Math.max(0, Math.floor(pos.x - 2)); x <= Math.min(GRID_SIZE - 1, Math.ceil(pos.x + 2)); x++) {
      const nt = sim.grid[y][x];
      if (!nt.isConnectedToFire && !nt.isCliff && nt.terrain !== 'creek' && Math.hypot(x - pos.x, y - pos.y) <= 2.5) {
        unlitGain += nt.elevation >= HIGH_GROUND_ELEVATION ? 2 : 0.6;
      }
      if (sim.keeperId === 'otter' && !nt.isConnectedToFire && (nt.terrain === 'creek' || nt.tileId === 'bridge') && Math.hypot(x - pos.x, y - pos.y) <= 2.5) {
        unlitGain += 0.9;
      }
    }
  }
  score += rule === 'great_swarm' ? unlitGain * 1.8 : unlitGain;
  if (distPath <= 2.0 && rule !== 'empty_path' && rule !== 'great_swarm') score += 2.5;
  if (snap.loopCount < 2 && linkCount >= 2) score += 2;
  return score;
}

function scorePos(
  sim: Sim,
  card: Card,
  pos: GridPos,
  policy: Policy,
  rule: RunRuleId,
  _mode: CardPlayMode,
  rng: () => number,
): number {
  const t = sim.grid[pos.y][pos.x];
  const distFire = Math.hypot(pos.x - sim.firePos.x, pos.y - sim.firePos.y);
  const distPath = distToNearestPath(sim, pos);
  if (policy === 'random') return rng();

  if (card.kind === 'tactic' && card.tacticId) {
    return scoreTacticPos(sim, card.tacticId, pos, rule, rng);
  }

  if (card.kind === 'action' && card.actionId) {
    const counts = countBuildings(sim);
    switch (card.actionId) {
      case 'harvest_patch': {
        if (sim.day >= 9) return -20;
        const adjCreek = countAdjacent(sim, pos, (x, y) => sim.grid[y][x].terrain === 'creek' || sim.grid[y][x].tileId === 'bridge', false) > 0;
        const urgency = sim.berries <= 2 ? 15 : sim.berries <= 5 ? 9 : sim.day <= 7 ? 5.5 : 1;
        return urgency + (adjCreek ? 2.5 : 0) + (t.isInLightLoop ? 2 : 0) + rng() * 0.05;
      }
      case 'echo_tactic': {
        if (!sim.lastTacticId) return -99;
        const bonus = sim.lastTacticId === 'fireline' || sim.lastTacticId === 'acorn_volley' ? 2.0 : 1.0;
        return scoreTacticPos(sim, sim.lastTacticId, pos, rule, rng) + bonus;
      }
      case 'snuff_draw': {
        if (counts.litLanterns <= 1) return -25;
        const nearPath = distToNearestActivePath(sim, pos) <= 2.1;
        if (rule === 'last_light') {
          return (nearPath ? 14 : 6) + (sim.handCards.length <= 2 ? 4 : 0) + rng() * 0.05;
        }
        if (sim.handCards.length <= 2 && counts.litLanterns >= 3) {
          return (nearPath ? -2 : 7.5) + rng() * 0.05;
        }
        return -8;
      }
      case 'patch_to_hive': {
        if (counts.patches < 2) return -15;
        const adjCreek = countAdjacent(sim, pos, (x, y) => sim.grid[y][x].terrain === 'creek' || sim.grid[y][x].tileId === 'bridge', false) > 0;
        const crows = waveHasCrows(sim);
        if (!crows && sim.day < 4) return -8;
        let s = (crows ? 11.5 : 3.5) + (adjCreek ? -3 : 2);
        if (rule === 'great_swarm') s += 4.5;
        if (rule === 'thorn_garden' && distToNearestActivePath(sim, pos) <= 2.4) s -= 6;
        return s + rng() * 0.05;
      }
      case 'reclaim_building': {
        const totalTowers = counts.acorns + counts.hives;
        const lowBerries = sim.berries <= 1;
        const excess = (t.tileId === 'berry_patch' && counts.patches >= 3) ||
          (t.tileId === 'acorn_tower' && counts.acorns >= 3) ||
          (t.tileId === 'beehive' && counts.hives >= 3) ||
          (t.tileId === 'lantern' && counts.litLanterns >= 5);
        if (!lowBerries && !excess) return -18;
        if ((t.tileId === 'acorn_tower' || t.tileId === 'beehive') && totalTowers <= 1) return -25;
        if (t.tileId === 'lantern' && counts.litLanterns <= 2) return -25;
        const isOut = t.tileId === 'lantern' && t.isPutOut;
        return (lowBerries ? 9 : 4.5) + (isOut ? 5 : 0) + (excess ? 3 : 0) + (t.tileId === 'berry_patch' ? 1.5 : 0) + rng() * 0.05;
      }
      case 'shift_fire':
        // Handled cleanly as a 2-click move in findBestShiftFire().
        return -99;
    }
  }

  if (card.kind === 'path') {
    const isBridge = t.terrain === 'creek';
    const matchingTh = sim.pathheads.find(th => Math.abs(th.tiles[0].x - pos.x) + Math.abs(th.tiles[0].y - pos.y) === 1);
    const lenScore = matchingTh ? (policy === 'greedy_short' ? -matchingTh.tiles.length * 3 : -matchingTh.tiles.length * 1.2) : -5;
    if (policy === 'turtle') {
      return -distFire * 3 + (isBridge ? (sim.keeperId === 'otter' ? 6 : 2) : 0) + (t.isConnectedToFire ? 4 : 0);
    }
    if (policy === 'greedy_short') {
      return lenScore + (isBridge ? (sim.keeperId === 'otter' ? 5 : 2) : 0) + rng() * 0.1;
    }

    let score = lenScore;
    if (isBridge) score += sim.keeperId === 'otter' ? 14 : 6;
    if (t.isConnectedToFire) score += 3.0;
    if (t.elevation >= HIGH_GROUND_ELEVATION) score -= 2.5;

    const isCorner = Boolean(
      matchingTh && matchingTh.tiles.length >= 2 &&
      (matchingTh.tiles[0].x - matchingTh.tiles[1].x !== pos.x - matchingTh.tiles[0].x ||
       matchingTh.tiles[0].y - matchingTh.tiles[1].y !== pos.y - matchingTh.tiles[0].y),
    );
    const openNext = countEmptyPathNeighbors(sim, pos);
    const nearTowers = countAdjacent(sim, pos, (x, y) => sim.grid[y][x].tileId === 'acorn_tower' || sim.grid[y][x].tileId === 'beehive', true);

    if (rule === 'empty_path') {
      score += openNext * 4.5;
      if (isCorner) score += 1.5;
      score += nearTowers * 1.2;
    } else if (rule === 'crossfire') {
      if (!isCorner) score += 5.0;
      const inTowerLane = sim.grid.flat().some(nt =>
        nt.tileId === 'acorn_tower' && (nt.gridPos.x === pos.x || nt.gridPos.y === pos.y) &&
        Math.hypot(nt.gridPos.x - pos.x, nt.gridPos.y - pos.y) <= 5.5,
      );
      if (inTowerLane) score += 7.0;
      score += nearTowers * 2.0;
    } else if (rule === 'burning_road') {
      // Strongly favor extending straight contiguous runs!
      if (!isCorner) score += 9.0;
      else score -= 4.0;
      score += nearTowers * 2.0;
    } else if (rule === 'thorn_garden') {
      const nearPatch = countAdjacent(sim, pos, (x, y) => sim.grid[y][x].tileId === 'berry_patch', true);
      score += nearPatch * 4.5 + nearTowers * 2.5;
      if (isCorner) score += 2.0;
    } else if (rule === 'great_swarm') {
      score += (t.isConnectedToFire ? 4.5 : 0) + (isCorner ? 2.5 : 0) + nearTowers * 1.8;
    } else {
      // last_light: curve near outer lanterns
      score += nearTowers * (policy === 'loop_snake' ? 5 : 3);
      if (isCorner) score += policy === 'loop_snake' ? 6 : 3;
      const nearLantern = countAdjacent(sim, pos, (x, y) => sim.grid[y][x].tileId === 'lantern' && !sim.grid[y][x].isPutOut, true);
      score += nearLantern * 3.5;
    }
    if (openNext === 0) score -= 8;
    else if (openNext === 1) score -= 1.5;
    return score + rng() * 0.05;
  }

  if (card.kind === 'lantern') {
    return scoreLanternSpot(sim, pos, policy, rule, card.specialId) + rng() * 0.05;
  }

  if (card.kind === 'acorn') {
    return scoreTowerPlacement(sim, 'acorn_tower', pos, policy, rule) + rng() * 0.05;
  }

  if (card.kind === 'hive') {
    let score = scoreTowerPlacement(sim, 'beehive', pos, policy, rule);
    if (card.specialId === 'briar_hive') {
      const adjPatch = countAdjacent(sim, pos, (x, y) => sim.grid[y][x].tileId === 'berry_patch', true);
      score += adjPatch > 0 ? 12 : -15;
    }
    return score + rng() * 0.05;
  }

  if (card.kind === 'patch') {
    let score = 0;
    const adjCreek = countAdjacent(sim, pos, (x, y) => sim.grid[y][x].terrain === 'creek' || sim.grid[y][x].tileId === 'bridge', false);
    if (adjCreek > 0) score += sim.keeperId === 'otter' ? 9 : 5;
    const adjHive = countAdjacent(sim, pos, (x, y) => sim.grid[y][x].tileId === 'beehive', true);
    score += adjHive * 4;
    if (rule === 'empty_path' && isNextToPath(sim, pos)) score -= 8;
    if (rule === 'thorn_garden') {
      const activeDist = distToNearestActivePath(sim, pos);
      if (activeDist <= 2.4) score += 7.5;
      if (isNextToPath(sim, pos)) score += 5.0;
    }
    if (card.specialId === 'thorn_orchard') score -= distPath * 2.2;
    if (t.isInLightLoop) score += 3;
    if (policy === 'turtle') score -= distFire * 2;
    return score + rng() * 0.05;
  }

  return 0;
}

function findBestShiftFire(
  sim: Sim,
  card: Card,
  policy: Policy,
  rule: RunRuleId,
): { from: GridPos; to: GridPos; score: number } | null {
  if (policy === 'random') return null;
  const towers: GridPos[] = [];
  for (let y = 0; y < GRID_SIZE; y++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      const t = sim.grid[y][x];
      if (t.tileId === 'acorn_tower' || t.tileId === 'beehive') {
        towers.push({ x, y });
      }
    }
  }
  if (towers.length === 0) return null;

  let best: { from: GridPos; to: GridPos; score: number } | null = null;
  const isBossNight = sim.day === 5 || sim.day === 9;
  const chargeBonus = isBossNight ? 10 : sim.day >= 4 ? 7.5 : 4.5;

  for (const from of towers) {
    const tileId = sim.grid[from.y][from.x].tileId as 'acorn_tower' | 'beehive';
    const curScore = scoreTowerPlacement(sim, tileId, from, policy, rule);
    sim.selectCard(card.uid);
    if (!sim.placeActiveCardAt(from)) {
      sim.handleEscape();
      continue;
    }
    const dests = getAllValid(sim, card).filter(p => !sameTile(p, from));
    for (const to of dests) {
      const dstScore = scoreTowerPlacement(sim, tileId, to, policy, rule);
      const gain = dstScore - curScore + chargeBonus;
      if (gain > 5.0 && (!best || gain > best.score)) {
        best = { from, to, score: gain };
      }
    }
    sim.handleEscape();
  }
  return best;
}

function tryHareFreeLanternMove(
  sim: Sim,
  policy: Policy,
  rule: RunRuleId,
): { moved: boolean; relit: boolean } {
  if (sim.keeperId !== 'hare' || sim.freeLanternMovesLeft <= 0 || policy === 'random') {
    return { moved: false, relit: false };
  }

  // Priority 1: Relight any put-out Lantern by moving it to the best linked tile!
  const putOut: GridPos[] = [];
  const lit: GridPos[] = [];
  for (let y = 0; y < GRID_SIZE; y++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      const t = sim.grid[y][x];
      if (t.tileId === 'lantern') {
        if (t.isPutOut) putOut.push({ x, y });
        else lit.push({ x, y });
      }
    }
  }

  if (putOut.length > 0) {
    let best: { from: GridPos; to: GridPos; score: number } | null = null;
    for (const from of putOut) {
      for (let y = 0; y < GRID_SIZE; y++) {
        for (let x = 0; x < GRID_SIZE; x++) {
          const to = { x, y };
          if (!sim.canMoveLanternTo(from, to)) continue;
          const s = scoreLanternSpot(sim, to, policy, rule);
          if (!best || s > best.score) best = { from, to, score: s };
        }
      }
    }
    if (best && sim.moveLantern(best.from, best.to)) {
      return { moved: true, relit: true };
    }
  }

  // Priority 2: If no put-out lantern, only reposition a lit lantern for a clear landmark/coverage win.
  if (lit.length >= 2 && sim.landmarks.some(l => !l.isLit)) {
    let best: { from: GridPos; to: GridPos; score: number } | null = null;
    for (const from of lit.slice(0, 6)) {
      const curScore = scoreLanternSpot(sim, from, policy, rule);
      for (let y = 0; y < GRID_SIZE; y++) {
        for (let x = 0; x < GRID_SIZE; x++) {
          const to = { x, y };
          if (sameTile(from, to) || !sim.canMoveLanternTo(from, to)) continue;
          const preview = sim.getPreviewLinks(to, 'lantern');
          if (preview.wouldLightLandmarks.length === 0) continue;
          const gain = scoreLanternSpot(sim, to, policy, rule) - curScore;
          if (gain >= 6 && (!best || gain > best.score)) {
            best = { from, to, score: gain };
          }
        }
      }
    }
    if (best && sim.moveLantern(best.from, best.to)) {
      return { moved: true, relit: false };
    }
  }

  return { moved: false, relit: false };
}

function pickDraftChoice(choices: DraftOption[], policy: Policy, rule: RunRuleId, rng: () => number): number | 'skip' {
  if (choices.length === 0) return 'skip';
  if (policy === 'random') return Math.floor(rng() * choices.length);
  const rank = (c: DraftOption): number => {
    if (c.kind === 'tactic') {
      if (c.tacticId === 'fireline') return 10;
      if (c.tacticId === 'acorn_volley') return 9;
      if (c.tacticId === 'berry_bait') return 9;
      if (c.tacticId === 'loose_swarm') return 9;
      return 8;
    }
    if (c.kind === 'action') {
      if (c.actionId === 'shift_fire') return 10;
      if (c.actionId === 'echo_tactic') return 10;
      if (c.actionId === 'snuff_draw') return rule === 'last_light' ? 12 : 9;
      if (c.actionId === 'harvest_patch') return 9;
      if (c.actionId === 'patch_to_hive') return rule === 'great_swarm' ? 11 : 8;
      if (c.actionId === 'reclaim_building') return 8;
      return 8;
    }
    if (c.kind === 'relic') {
      if (c.relicId === 'bouncing_acorns') return 12;
      if (c.relicId === 'loop_power') return policy === 'loop_snake' ? 13 : 11;
      if (c.relicId === 'royal_jelly') return rule === 'great_swarm' ? 13 : 10;
      if (c.relicId === 'ember_berries') return rule === 'last_light' ? 13 : 10;
      if (c.relicId === 'tidebreaker') return 11;
      if (c.relicId === 'golden_link') return policy === 'loop_snake' ? 12 : 9;
      if (c.relicId === 'overgrowth') return 10;
      if (c.relicId === 'winding_curse') return 10;
      if (c.relicId === 'crow_berries') return 8;
      if (c.relicId === 'short_wick') return rule === 'last_light' ? 12 : 8;
      if (c.relicId === 'river_song') return 8;
    } else {
      if (c.specialId === 'spark_lantern') return policy === 'loop_snake' ? 13 : 11;
      if (c.specialId === 'flare_post') return 11;
      if (c.specialId === 'thorn_orchard') return rule === 'thorn_garden' ? 13 : 11;
      if (c.specialId === 'corner_trap') return 12;
      if (c.specialId === 'lookout') return 9;
      if (c.specialId === 'prism_post') return policy === 'loop_snake' ? 11 : 8;
      if (c.specialId === 'watchfire') return 9;
      if (c.specialId === 'briar_hive') return rule === 'great_swarm' ? 12 : 9;
      if (c.specialId === 'lantern_bridge') return 9;
      if (c.specialId === 'bramble_gate') return 8;
      if (c.specialId === 'barricade') return 8;
      if (c.specialId === 'millwheel') return 6;
    }
    return 5;
  };
  let bestIdx = 0;
  let bestScore = -99;
  choices.forEach((c, i) => {
    const s = rank(c);
    if (s > bestScore) { bestScore = s; bestIdx = i; }
  });
  return bestIdx;
}

interface RunResult {
  seed: number;
  keeper: KeeperId;
  policy: Policy;
  rule: RunRuleId;
  bossArc: BossArcId;
  won: boolean;
  day: number;
  fireHp: number;
  berriesEnd: number;
  maxBerries: number;
  pathLen: number;
  bridges: number;
  loops: number;
  landmarksLit: number;
  putOut: number;
  towersBuilt: number;
  tonightPlays: number;
  actionsPlayed: number;
  actionCounts: Partial<Record<ActionId, number>>;
  hareMoves: number;
  hareRelights: number;
  emptyBrambleEnd: number;
  firstPath: string;
  firstTower: string;
  waveDurations: number[];
  reachedDay4: boolean;
  reachedDay8: boolean;
}

function playBestFromHand(
  sim: Sim,
  policy: Policy,
  rule: RunRuleId,
  rng: () => number,
): { mode: CardPlayMode; pos: GridPos; actionId?: ActionId } | null {
  let best: {
    uid: string;
    mode: CardPlayMode;
    pos: GridPos;
    score: number;
    actionId?: ActionId;
    shiftTo?: GridPos;
  } | null = null;

  for (const card of sim.handCards) {
    if (card.kind === 'action' && card.actionId === 'shift_fire') {
      const move = findBestShiftFire(sim, card, policy, rule);
      if (move && (!best || move.score > best.score)) {
        best = {
          uid: card.uid,
          mode: 'build',
          pos: move.from,
          shiftTo: move.to,
          score: move.score,
          actionId: 'shift_fire',
        };
      }
      continue;
    }
    const mode: CardPlayMode = card.kind === 'tactic' ? 'tonight' : 'build';
    const valid = getAllValid(sim, card);
    if (valid.length === 0) continue;
    for (const p of valid) {
      const sc = scorePos(sim, card, p, policy, rule, mode, rng);
      if (!best || sc > best.score) {
        best = { uid: card.uid, mode, pos: p, score: sc, actionId: card.actionId };
      }
    }
  }
  if (!best) return null;
  if (best.actionId && best.score < 0 && policy !== 'random') return null;

  sim.selectCard(best.uid);
  if (best.shiftTo) {
    if (sim.placeActiveCardAt(best.pos) && sim.placeActiveCardAt(best.shiftTo)) {
      return { mode: 'build', pos: best.shiftTo, actionId: 'shift_fire' };
    }
    sim.handleEscape();
    return null;
  }
  if (sim.placeActiveCardAt(best.pos)) {
    return { mode: best.mode, pos: best.pos, actionId: best.actionId };
  }
  return null;
}

function runOne(seed: number, keeper: KeeperId, policy: Policy, rule: RunRuleId): RunResult {
  const sim = new Sim(seed, keeper);
  const rng = makeRng(seed * 997 + RUN_KEEPER_IDS.indexOf(keeper) * 31 + POLICIES.indexOf(policy) * 7 + RUN_RULE_IDS.indexOf(rule) * 13);
  sim.pickRunRule(rule);

  let maxBerries = sim.berries;
  let tonightPlays = 0;
  let actionsPlayed = 0;
  const actionCounts: Partial<Record<ActionId, number>> = {};
  let hareMoves = 0;
  let hareRelights = 0;
  let firstPath = 'none';
  let firstTower = 'none';
  const waveDurations: number[] = [];

  let guard = 0;
  while (sim.phase !== 'VICTORY' && sim.phase !== 'GAME_OVER' && guard++ < 50) {
    if (sim.phase === 'DAY_PHASE') {
      // 0. If Hare has a put-out lantern to relight, move it right away so lit ground opens up.
      if (sim.keeperId === 'hare' && sim.freeLanternMovesLeft > 0) {
        const res = tryHareFreeLanternMove(sim, policy, rule);
        if (res.moved) hareMoves++;
        if (res.relit) hareRelights++;
      }

      // 1. Place guaranteed free path card first.
      if (sim.pathCard) {
        const valid = getAllValid(sim, sim.pathCard);
        if (valid.length > 0) {
          let bp = valid[0], bs = -1e9;
          for (const p of valid) {
            const sc = scorePos(sim, sim.pathCard, p, policy, rule, 'build', rng);
            if (sc > bs) { bs = sc; bp = p; }
          }
          sim.selectCard(sim.pathCard.uid);
          sim.setPlayMode('build');
          if (sim.placeActiveCardAt(bp) && sim.day === 1 && firstPath === 'none') {
            firstPath = `${bp.x},${bp.y}`;
          }
        }
      }

      // 2. Spend available plays from hand (smart policies can also buy 1 extra play when rich).
      let inner = 0;
      while (sim.phase === 'DAY_PHASE' && inner++ < 12) {
        if (sim.playsLeft <= 0) {
          const snap = sim.getRunSnapshot();
          if ((policy === 'synergy' || policy === 'loop_snake') && sim.handCards.length > 0 && sim.berries >= snap.extraPlayCost + 3) {
            if (!sim.buyExtraPlay()) break;
          } else {
            break;
          }
        }
        const played = playBestFromHand(sim, policy, rule, rng);
        if (!played) break;
        if (played.actionId) {
          actionsPlayed++;
          actionCounts[played.actionId] = (actionCounts[played.actionId] ?? 0) + 1;
        } else if (played.mode === 'tonight') {
          tonightPlays++;
        }
        if (sim.day === 1 && firstTower === 'none' && !played.actionId && played.mode === 'build') {
          firstTower = `${played.pos.x},${played.pos.y}`;
        }
      }

      // 3. Re-try Hare free move if unused (e.g. lantern was just built or snuffed by snuff_draw).
      if (sim.keeperId === 'hare' && sim.freeLanternMovesLeft > 0) {
        const res = tryHareFreeLanternMove(sim, policy, rule);
        if (res.moved) hareMoves++;
        if (res.relit) hareRelights++;
      }

      // 4. In Last Light, arm available lit lanterns nearest to active paths (prefer outer traps).
      if (rule === 'last_light' && sim.armLanternsLeft > 0) {
        const candidates: { pos: GridPos; dist: number }[] = [];
        for (let y = 0; y < GRID_SIZE; y++) {
          for (let x = 0; x < GRID_SIZE; x++) {
            if (!sim.canArmLanternAt({ x, y })) continue;
            const d = distToNearestPath(sim, { x, y });
            if (d <= 2.6) candidates.push({ pos: { x, y }, dist: d });
          }
        }
        candidates.sort((a, b) => a.dist - b.dist);
        for (const c of candidates) {
          if (sim.armLanternsLeft <= 0) break;
          sim.armLanternAt(c.pos);
        }
      }

      if (sim.berries > maxBerries) maxBerries = sim.berries;
      if (!sim.ringBell()) break;
    } else if (sim.phase === 'NIGHT_PHASE') {
      let elapsed = 0;
      while (sim.phase === 'NIGHT_PHASE' && elapsed < 120) {
        sim.step(0.05);
        elapsed += 0.05;
      }
      waveDurations.push(elapsed);
    } else if (sim.phase === 'DAWN_PHASE') {
      const snap = sim.getRunSnapshot();
      if (snap.draftChoices.length > 0) {
        const pick = pickDraftChoice(snap.draftChoices, policy, rule, rng);
        if (pick === 'skip') sim.skipDraft();
        else sim.pickDraft(pick);
      }
      if (sim.berries > maxBerries) maxBerries = sim.berries;
      sim.continueFromDawn();
    }
  }

  let towersBuilt = 0;
  for (let y = 0; y < GRID_SIZE; y++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      const t = sim.grid[y][x];
      if (t.tileId === 'acorn_tower' || t.tileId === 'beehive') towersBuilt++;
    }
  }

  const snap = sim.getRunSnapshot();
  return {
    seed, keeper, policy, rule,
    bossArc: snap.bossArc,
    won: sim.phase === 'VICTORY',
    day: sim.day,
    fireHp: sim.fireHp,
    berriesEnd: sim.berries,
    maxBerries,
    pathLen: snap.totalPathLength,
    bridges: snap.stats.bridgesBuilt,
    loops: snap.stats.loopsBuilt,
    landmarksLit: snap.landmarks.filter(l => l.isLit).length,
    putOut: snap.stats.lanternsPutOut,
    towersBuilt,
    tonightPlays,
    actionsPlayed,
    actionCounts,
    hareMoves,
    hareRelights,
    emptyBrambleEnd: sim.getEmptyPathBrambleTiles().length,
    firstPath,
    firstTower,
    waveDurations,
    reachedDay4: sim.day >= 4 || sim.phase === 'VICTORY',
    reachedDay8: sim.day >= 8 || sim.phase === 'VICTORY',
  };
}

const pct = (n: number, d: number) => d ? `${((n / d) * 100).toFixed(1)}%` : '0.0%';
const avg = (arr: number[]) => arr.length ? (arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(2) : '0';

const tStart = Date.now();
const results: RunResult[] = [];
for (const seed of SEEDS) {
  for (const keeper of RUN_KEEPER_IDS) {
    for (const policy of POLICIES) {
      const rule = RUN_RULE_IDS[(seed + RUN_KEEPER_IDS.indexOf(keeper)) % RUN_RULE_IDS.length];
      results.push(runOne(seed, keeper, policy, rule));
    }
  }
}

console.log(`=== RUN METRICS (${results.length} runs: ${SEEDS.length} seeds × ${RUN_KEEPER_IDS.length} keepers × ${POLICIES.length} policies) ===\n`);

console.log('--- WIN RATE BY POLICY ---');
for (const p of POLICIES) {
  const rs = results.filter(r => r.policy === p);
  const wins = rs.filter(r => r.won);
  console.log(`  ${p.padEnd(14)}: ${pct(wins.length, rs.length).padStart(6)} (${wins.length}/${rs.length}) | avgDay=${avg(rs.map(r => r.day))} | reachD4=${pct(rs.filter(r => r.reachedDay4).length, rs.length)} | avgPath=${avg(rs.map(r => r.pathLen))} | avgLoops=${avg(rs.map(r => r.loops))} | tactics=${avg(rs.map(r => r.tonightPlays))} | actions=${avg(rs.map(r => r.actionsPlayed))}`);
}

const byPolicyRate = POLICIES.map(p => {
  const rs = results.filter(r => r.policy === p);
  return rs.filter(r => r.won).length / rs.length;
});
console.log(`\nAgency spread (best - random): ${((Math.max(...byPolicyRate) - byPolicyRate[0]) * 100).toFixed(1)}pp`);

// Paired rule comparison across all 6 RUN_RULE_IDS on identical seeds & keepers (synergy policy)
console.log(`\n--- RULE COMPARISON & OPENING DIVERGENCE (synergy, paired seeds × ${RUN_RULE_IDS.length} rules) ---`);
const pairedBySeed = new Map<string, Record<RunRuleId, RunResult>>();
for (const seed of SEEDS) {
  for (const keeper of RUN_KEEPER_IDS) {
    const key = `${seed}:${keeper}`;
    const entry = {} as Record<RunRuleId, RunResult>;
    for (const rule of RUN_RULE_IDS) {
      entry[rule] = runOne(seed, keeper, 'synergy', rule);
    }
    pairedBySeed.set(key, entry);
  }
}

for (const rule of RUN_RULE_IDS) {
  const rs = [...pairedBySeed.values()].map(e => e[rule]);
  const w = rs.filter(r => r.won).length;
  console.log(`  ${rule.padEnd(13)}: ${pct(w, rs.length).padStart(6)} (${String(w).padStart(2)}/${rs.length}) | avgDay=${avg(rs.map(r => r.day))} | tactics=${avg(rs.map(r => r.tonightPlays))} | actions=${avg(rs.map(r => r.actionsPlayed))} | loops=${avg(rs.map(r => r.loops))}${rule === 'empty_path' ? ` | brambles=${avg(rs.map(r => r.emptyBrambleEnd))}` : ''}`);
}

let diffPath = 0;
let diffFirstBuild = 0;
for (const entry of pairedBySeed.values()) {
  const paths = new Set(RUN_RULE_IDS.map(r => entry[r].firstPath));
  const builds = new Set(RUN_RULE_IDS.map(r => entry[r].firstTower));
  if (paths.size > 1) diffPath++;
  if (builds.size > 1) diffFirstBuild++;
}
console.log(`\nOpening divergence across identical seeds (${pairedBySeed.size} seed×keeper pairs, all 6 rules):`);
console.log(`  Different Day-1 Path placement:   ${diffPath}/${pairedBySeed.size} (${pct(diffPath, pairedBySeed.size)})`);
console.log(`  Different Day-1 first Build spot: ${diffFirstBuild}/${pairedBySeed.size} (${pct(diffFirstBuild, pairedBySeed.size)})`);

const pairedAll = [...pairedBySeed.values()].flatMap(e => RUN_RULE_IDS.map(r => e[r]));

console.log('\n--- WIN RATE BY KEEPER (synergy, paired rules) ---');
const kRates: number[] = [];
for (const k of RUN_KEEPER_IDS) {
  const rs = pairedAll.filter(r => r.keeper === k);
  const w = rs.filter(r => r.won).length;
  kRates.push(w / Math.max(1, rs.length));
  const extra = k === 'hare'
    ? ` | hareMoves=${avg(rs.map(r => r.hareMoves))} (relights=${avg(rs.map(r => r.hareRelights))})`
    : k === 'otter'
      ? ` | bridges=${avg(rs.map(r => r.bridges))}`
      : '';
  console.log(`  ${k.padEnd(10)}: ${pct(w, rs.length).padStart(6)} (${String(w).padStart(2)}/${rs.length}) | avgDay=${avg(rs.map(r => r.day))}${extra}`);
}
console.log(`Keeper spread (max - min): ${((Math.max(...kRates) - Math.min(...kRates)) * 100).toFixed(1)}pp`);

console.log('\n--- BOSS ARC SPREAD (synergy, paired rules) ---');
const arcRates: number[] = [];
for (const arc of RUN_BOSS_ARC_IDS) {
  const rs = pairedAll.filter(r => r.bossArc === arc);
  const w = rs.filter(r => r.won).length;
  if (rs.length > 0) arcRates.push(w / rs.length);
  console.log(`  ${arc.padEnd(10)} (${RUN_BOSS_ARCS[arc].tagline.padEnd(32)}): ${pct(w, rs.length).padStart(6)} (${String(w).padStart(2)}/${rs.length}) | avgDay=${avg(rs.map(r => r.day))}`);
}
if (arcRates.length > 1) {
  console.log(`Boss Arc spread (max - min): ${((Math.max(...arcRates) - Math.min(...arcRates)) * 100).toFixed(1)}pp`);
}

console.log('\n--- ACTION CARD USAGE (synergy, paired rules) ---');
const totalActions = pairedAll.reduce((a, r) => a + r.actionsPlayed, 0);
const runsWithAction = pairedAll.filter(r => r.actionsPlayed > 0).length;
console.log(`  Total actions played: ${totalActions} across ${runsWithAction}/${pairedAll.length} runs (${avg(pairedAll.map(r => r.actionsPlayed))}/run)`);
const actionBreakdown = RUN_ACTION_IDS.map(id => {
  const count = pairedAll.reduce((a, r) => a + (r.actionCounts[id] ?? 0), 0);
  return `${id}:${count}`;
});
console.log(`  Breakdown: ${actionBreakdown.join('  ')}`);

console.log(`\n--- DEFAULT MAPS (${RUN_DEFAULT_SEEDS.length} maps, synergy × 4 keepers) ---`);
for (const entry of RUN_DEFAULT_SEEDS) {
  const rs: RunResult[] = [];
  for (const keeper of RUN_KEEPER_IDS) {
    const rule = RUN_RULE_IDS[(entry.seed + RUN_KEEPER_IDS.indexOf(keeper)) % RUN_RULE_IDS.length];
    rs.push(runOne(entry.seed, keeper, 'synergy', rule));
  }
  const w = rs.filter(r => r.won).length;
  console.log(`  ${String(entry.seed).padStart(4)} ${entry.label.padEnd(17)}: ${pct(w, rs.length).padStart(6)} (${w}/${rs.length}) | arc=${rs[0].bossArc.padEnd(7)} | avgDay=${avg(rs.map(r => r.day))} | path=${avg(rs.map(r => r.pathLen))} | br=${avg(rs.map(r => r.bridges))}`);
}

console.log('\n--- LOSS DAY DISTRIBUTION (synergy, paired rules) ---');
const lossesByDay: Record<number, number> = {};
for (const r of pairedAll.filter(x => !x.won)) {
  lossesByDay[r.day] = (lossesByDay[r.day] ?? 0) + 1;
}
console.log(' ', Object.entries(lossesByDay).sort((a, b) => Number(a[0]) - Number(b[0])).map(([d, c]) => `D${d}:${c}`).join('  '));
console.log(`\nElapsed: ${((Date.now() - tStart) / 1000).toFixed(2)}s`);
