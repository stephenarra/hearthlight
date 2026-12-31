/**
 * Balance metrics. Run through `npm run balance` (scripts/metrics.mjs).
 *
 * The bot separates what it BELIEVES (which rule and run raider it plays for)
 * from what the run actually is, so we can ask whether adapting beats one fixed plan.
 * See docs/metrics.md for how to read the output.
 */
import { spawn } from 'node:child_process';
import { GRID_SIZE, HIGH_GROUND_ELEVATION, CARDINAL_DIRS, NEIGHBOR_8_DIRS, isInBounds, sameTile, tileKey } from '../src/game/constants';
import * as CONSTANTS from '../src/game/constants';
import * as RULES from '../src/game/rules';
import { Sim } from '../src/game/sim';
import type { GridPos } from '../src/game/types';
import type { Card, DraftOption, RunRuleId } from '../src/game/runTypes';

const { RUN_DEFAULT_SEEDS, RUN_RELIC_IDS, RUN_RELIC_SPECS, RUN_RULE_IDS, RUN_SPECIAL_IDS, RUN_SPECIAL_SPECS } = RULES;

/** Run raiders, if this version of the game has them. */
const RAIDERS: readonly string[] = (RULES as any).RUN_RAIDER_KINDS ?? [];
/** Path tiles (counted from the Fire) that a Mole still has to walk above ground. */
const INNER_TILES: number = (CONSTANTS as any).RUN_MOLE_SURFACE_TILES ?? 4;

// ───────────────────────────── strategies ─────────────────────────────

/** The general plan a bot follows. Rule and raider knowledge is layered on top. */
type Style = 'none' | 'straight' | 'winding' | 'close' | 'long' | 'bridges';
type Policy = 'random' | 'greedy_short' | 'turtle' | 'synergy';
type Switch = 'on' | 'off' | 'wrong';

interface Strategy {
  policy: Policy;
  style: Style;
  /** Rule it plays for: the real one once chosen, a wrong one, a fixed one, or none. */
  rule: 'adapt' | 'wrong' | RunRuleId | null;
  raider: Switch;
}

/** What the bot believes on this turn. Nothing here has to match the real run. */
interface Brain {
  policy: Policy;
  style: Style;
  rule: RunRuleId | null;
  raider: string | null;
}

const fixed = (style: Style, rule: RunRuleId | null = null): Strategy => ({ policy: 'synergy', style, rule, raider: 'off' });
/** The strongest general plan (winding), deviating only where rule or raider ask. */
const ADAPTED: Strategy = { policy: 'synergy', style: 'winding', rule: 'adapt', raider: 'on' };

/** Complete strategies that ignore the run's rule and raider. */
const FIXED: Record<string, Strategy> = {
  'winding path': fixed('winding'),
  'balanced': fixed('none'),
  'straight lanes': fixed('straight'),
  'close to Fire': fixed('close'),
  'long path': fixed('long'),
  'bridges': fixed('bridges'),
  ...Object.fromEntries(RUN_RULE_IDS.map((r) => [`always ${r}`, fixed('winding', r)])),
};

const STRATEGIES: Record<string, Strategy> = {
  adapted: ADAPTED,
  ...FIXED,
  'adapted, no rule': { ...ADAPTED, rule: null },
  'adapted, wrong rule': { ...ADAPTED, rule: 'wrong' },
  'adapted, no raider': { ...ADAPTED, raider: 'off' },
  'adapted, wrong raider': { ...ADAPTED, raider: 'wrong' },
  random: { ...fixed('none'), policy: 'random' },
  greedy_short: { ...fixed('none'), policy: 'greedy_short' },
  turtle: { ...fixed('none'), policy: 'turtle' },
};

/** Every plan that competes in the plan-choice test. */
const PLANS = ['adapted', ...Object.keys(FIXED)];

function brainFor(sim: Sim, st: Strategy, actual: RunRuleId): Brain {
  const next = <T,>(list: readonly T[], item: T, step: number) => list[(list.indexOf(item) + step) % list.length];
  const chosen = ((sim as any).runRule as RunRuleId | null) ?? null;
  const rule = st.rule === 'adapt' ? chosen
    : st.rule === 'wrong' ? (chosen ? next(RUN_RULE_IDS, actual, 1 + (sim.seed % (RUN_RULE_IDS.length - 1))) : null)
      : st.rule;
  const realRaider: string | null = (sim as any).runRaider ?? null;
  const raider = !realRaider || st.raider === 'off' ? null : st.raider === 'on' ? realRaider : next(RAIDERS, realRaider, 1);
  return { policy: st.policy, style: st.style, rule, raider };
}

// ───────────────────────────── board helpers ─────────────────────────────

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

/** Path tiles near the Fire that a tower at `pos` would cover. */
function innerCoverage(sim: Sim, tileId: 'acorn_tower' | 'beehive', pos: GridPos): number {
  const inner = new Set(sim.pathheads.flatMap((th) => th.tiles.slice(-INNER_TILES).map((p) => tileKey(p.x, p.y))));
  return sim.getTowerCoverage(tileId, pos).filter((p) => inner.has(tileKey(p.x, p.y))).length;
}

function distToCreek(sim: Sim, pos: GridPos): number {
  let best = 99;
  for (let y = 0; y < GRID_SIZE; y++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      if (sim.grid[y][x].terrain === 'creek') best = Math.min(best, Math.abs(x - pos.x) + Math.abs(y - pos.y));
    }
  }
  return best;
}

// ───────────────────────────── scoring ─────────────────────────────

function scoreTowerPlacement(sim: Sim, tileId: 'acorn_tower' | 'beehive', pos: GridPos, brain: Brain): number {
  const t = sim.grid[pos.y][pos.x];
  const { policy, style, rule } = brain;
  const distFire = Math.hypot(pos.x - sim.firePos.x, pos.y - sim.firePos.y);
  const distPath = distToNearestPath(sim, pos);
  const moleBonus = brain.raider === 'mole' ? innerCoverage(sim, tileId, pos) * 2.5 : 0;
  const coverage = sim.getTowerCoverage(tileId, pos);
  const onBridges = () => coverage.filter((p) => sim.grid[p.y][p.x].tileId === 'bridge').length;
  // A tower that cannot reach any path tile is a wasted card.
  const idle = coverage.length === 0 && policy !== 'turtle' ? -10 : 0;
  if (tileId === 'acorn_tower') {
    let score = 0;
    if (rule === 'empty_path') {
      score = -distPath * 2.2 + (isNextToPath(sim, pos) ? -10 : 6);
    } else if (rule === 'crossfire' || style === 'straight') {
      score = sim.getCrossfireLaneCount(pos) * 3.8 + (t.elevation >= HIGH_GROUND_ELEVATION ? 4 : 0);
    } else {
      score = -distPath * 3.5;
    }
    if (policy === 'turtle') score -= distFire * 1.5;
    if (style === 'close') score -= distFire * 1.5;
    if (t.elevation >= HIGH_GROUND_ELEVATION) score += 5;
    if (rule !== 'empty_path') {
      const adjPath = countAdjacent(sim, pos, (x, y) => sim.grid[y][x].tileId === 'path' || sim.grid[y][x].tileId === 'bridge', true);
      score += adjPath * (style === 'winding' ? 3.5 : 2.5);
    }
    if (t.isInLightLoop) score += 3;
    if (policy !== 'turtle') score += Math.min(6, coverage.length) * 1.5;
    if (style === 'bridges') score += onBridges() * 2.5;
    return score + moleBonus + idle;
  }
  const adjPatch = countAdjacent(sim, pos, (x, y) => sim.grid[y][x].tileId === 'berry_patch', true);
  let score = adjPatch * 8 + (t.isInLightLoop ? 2 : 0);
  if (rule === 'great_swarm') {
    // Safe deep hives share the entire connected light network.
    score += (distPath >= 2.2 ? 6.0 : -3.0) + adjPatch * 2.0 + (t.isInLightLoop ? 4.0 : 0) + (t.isConnectedToFire ? 4.0 : 0);
  } else {
    score -= distPath * 1.2;
  }
  if (rule === 'empty_path' && isNextToPath(sim, pos)) score -= 6;
  if (style === 'close') score -= distFire * 1.2;
  if (waveHasCrows(sim)) score += 6;
  return score + moleBonus + idle;
}

function scoreLanternSpot(sim: Sim, pos: GridPos, brain: Brain, specialId?: string): number {
  const { policy, style, rule } = brain;
  const distFire = Math.hypot(pos.x - sim.firePos.x, pos.y - sim.firePos.y);
  const distPath = distToNearestPath(sim, pos);
  if (policy === 'turtle') return -distFire * 4;
  const preview = sim.getPreviewLinks(pos, 'lantern', specialId === 'prism_post' ? 'prism_post' : undefined);
  const linkCount = preview.neighborPositions.length;
  let score = preview.wouldLightLandmarks.length * 10;
  if (linkCount >= 2) score += 3;
  if (rule === 'empty_path' && isNextToPath(sim, pos)) score -= 7.5;
  if (rule === 'last_light' && distPath <= 1.6) score += 8.0;
  if (rule === 'great_swarm' && linkCount >= 2) score += 5.0;
  if (rule === 'thorn_garden' && distPath <= 1.8) score += 3.5;
  if (style === 'close') score -= distFire * 0.8;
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
    }
  }
  score += rule === 'great_swarm' ? unlitGain * 1.8 : unlitGain;
  score += sim.getLanternCoverageGain(pos).length * 3;
  if (distPath <= 2.0 && rule !== 'empty_path' && rule !== 'great_swarm') score += 2.5;
  if ((sim as any).loopCount < 2 && linkCount >= 2) score += 2;
  return score;
}

function scorePathPos(sim: Sim, pos: GridPos, brain: Brain, rng: () => number): number {
  const t = sim.grid[pos.y][pos.x];
  const { policy, style, rule } = brain;
  const distFire = Math.hypot(pos.x - sim.firePos.x, pos.y - sim.firePos.y);
  const isBridge = t.terrain === 'creek';
  const matchingTh = sim.pathheads.find((th) => Math.abs(th.tiles[0].x - pos.x) + Math.abs(th.tiles[0].y - pos.y) === 1);
  const lenScore = matchingTh ? (policy === 'greedy_short' ? -matchingTh.tiles.length * 3 : -matchingTh.tiles.length * 1.2) : -5;
  if (policy === 'turtle') return -distFire * 3 + (isBridge ? 2 : 0) + (t.isConnectedToFire ? 4 : 0);
  if (policy === 'greedy_short') return lenScore + (isBridge ? 2 : 0) + rng() * 0.1;

  let score = lenScore;
  if (t.isCauseway && !(sim as any).usedCausewayTiles?.has(tileKey(pos.x, pos.y))) score += 18.0;
  if (isBridge) score += 6;
  if (t.isConnectedToFire) score += 3.0;
  // Winding through light keeps raiders slow and under fire.
  if (t.isConnectedToFire) score += 4 + Math.min(3, sim.countTowersCovering(pos)) * 3;
  if (t.elevation >= HIGH_GROUND_ELEVATION) score -= 2.5;

  const isCorner = Boolean(
    matchingTh && matchingTh.tiles.length >= 2 &&
    (matchingTh.tiles[0].x - matchingTh.tiles[1].x !== pos.x - matchingTh.tiles[0].x ||
      matchingTh.tiles[0].y - matchingTh.tiles[1].y !== pos.y - matchingTh.tiles[0].y),
  );
  const openNext = countEmptyPathNeighbors(sim, pos);
  const nearTowers = countAdjacent(sim, pos, (x, y) => sim.grid[y][x].tileId === 'acorn_tower' || sim.grid[y][x].tileId === 'beehive', true);
  const inTowerLane = () => sim.grid.flat().some((nt) =>
    nt.tileId === 'acorn_tower' && (nt.gridPos.x === pos.x || nt.gridPos.y === pos.y) &&
    Math.hypot(nt.gridPos.x - pos.x, nt.gridPos.y - pos.y) <= 5.5,
  );

  // The general plan.
  switch (style) {
    case 'straight':
      score += (isCorner ? -3 : 7) + (inTowerLane() ? 5 : 0) + nearTowers * 2;
      break;
    case 'winding':
      score += (isCorner ? 8 : -2) + nearTowers * 3 + openNext;
      break;
    case 'close':
      score += -distFire * 2.5 + Math.min(4, sim.countTowersCovering(pos)) * 2 + nearTowers * 2;
      break;
    case 'long':
      // Leave room to keep growing and reach outward; never dead-end.
      score += openNext * 3 + distFire * 1.5 + nearTowers * 1.5 + (isCorner ? 1 : 0) - (openNext === 0 ? 20 : 0);
      break;
    case 'bridges':
      score += (isBridge ? 22 : Math.max(0, 5 - distToCreek(sim, pos)) * 3) + nearTowers * 2 + (isCorner ? 2 : 0);
      break;
    default:
      // Balanced: curve near towers and outer Lanterns.
      score += nearTowers * 3 + (isCorner ? 3 : 0);
      score += countAdjacent(sim, pos, (x, y) => sim.grid[y][x].tileId === 'lantern' && !sim.grid[y][x].isPutOut, true) * 3.5;
  }
  // What the rule asks for on top of it.
  switch (rule) {
    case 'empty_path':
      score += openNext * 3.5;
      break;
    case 'crossfire':
      score += (inTowerLane() ? 7 : 0) - (isCorner ? 4 : 0);
      break;
    case 'burning_road':
      score += isCorner ? -12 : 10;
      break;
    case 'thorn_garden':
      score += countAdjacent(sim, pos, (x, y) => sim.grid[y][x].tileId === 'berry_patch', true) * 4.5;
      break;
    case 'great_swarm':
      score += t.isConnectedToFire ? 4.5 : 0;
      break;
    case 'last_light':
      score += countAdjacent(sim, pos, (x, y) => sim.grid[y][x].tileId === 'lantern' && !sim.grid[y][x].isPutOut, true) * 3.5;
      break;
  }
  if (brain.raider === 'boar') score += isCorner ? 10 : -5;
  if (openNext === 0) score -= 8;
  else if (openNext === 1) score -= 1.5;
  return score + rng() * 0.05;
}

function scorePos(sim: Sim, card: Card, pos: GridPos, brain: Brain, rng: () => number): number {
  const t = sim.grid[pos.y][pos.x];
  const { policy, style, rule } = brain;
  const distFire = Math.hypot(pos.x - sim.firePos.x, pos.y - sim.firePos.y);
  const distPath = distToNearestPath(sim, pos);
  if (policy === 'random') return rng();

  if (card.kind === 'path') return scorePathPos(sim, pos, brain, rng);
  if (card.kind === 'lantern') return scoreLanternSpot(sim, pos, brain, card.specialId) + rng() * 0.05;
  if (card.kind === 'acorn') return scoreTowerPlacement(sim, 'acorn_tower', pos, brain) + rng() * 0.05;

  if (card.kind === 'hive') {
    let score = scoreTowerPlacement(sim, 'beehive', pos, brain);
    if (card.specialId === 'briar_hive') {
      const adjPatch = countAdjacent(sim, pos, (x, y) => sim.grid[y][x].tileId === 'berry_patch', true);
      score += adjPatch > 0 ? 12 : -15;
    }
    if (rule === 'great_swarm') score += 4;
    return score + rng() * 0.05;
  }

  if (card.kind === 'patch') {
    let score = 0;
    const adjCreek = countAdjacent(sim, pos, (x, y) => sim.grid[y][x].terrain === 'creek' || sim.grid[y][x].tileId === 'bridge', false);
    if (adjCreek > 0) score += style === 'bridges' ? 9 : 5;
    score += countAdjacent(sim, pos, (x, y) => sim.grid[y][x].tileId === 'beehive', true) * 4;
    if (rule === 'empty_path' && isNextToPath(sim, pos)) score -= 8;
    if (rule === 'thorn_garden') {
      if (distToNearestActivePath(sim, pos) <= 2.4) score += 7.5;
      if (isNextToPath(sim, pos)) score += 5.0;
    }
    if (card.specialId === 'thorn_orchard') score -= distPath * 2.2;
    if (t.isInLightLoop) score += 3;
    if (policy === 'turtle') score -= distFire * 2;
    if (style === 'close') score -= distFire;
    return score + rng() * 0.05;
  }

  return 0;
}

// ───────────────────────────── drafting ─────────────────────────────

/**
 * Value of a first-draft pick to this bot: win-rate change in percentage points
 * against skipping, measured by `npm run balance -- --derive-draft` (each item is
 * forced as the first draft, later drafts are skipped, same maps). Regenerate it
 * whenever cards change and paste the printed table here. Items at or below 0 are
 * worse than taking the skip berries and are never picked.
 */
const DRAFT_VALUE: Record<string, number> = {
  briar_hive: 26.7,
  flare_post: 13.2,
  winding_curse: 5.6,
  watchfire: 5.2,
  spark_lantern: 5.2,
  corner_trap: 1.4,
  ember_berries: 0.3,
  golden_link: -0.3,
  thorn_orchard: -1.7,
  crow_berries: -1.7,
  bell_post: -1.7,
  loop_power: -2.1,
  lookout: -2.1,
  bramble_gate: -2.8,
  barricade: -3.1,
  royal_jelly: -4.5,
  prism_post: -5.2,
  overgrowth: -5.2,
  bouncing_acorns: -5.6,
  tidebreaker: -7.3,
  millwheel: -7.6,
  lantern_bridge: -7.6,
};

const draftKey = (c: any): string => c.relicId ?? c.specialId;

type DraftMode = 'value' | 'random' | 'skip';

function pickDraft(choices: DraftOption[], mode: DraftMode, rng: () => number): number | 'skip' {
  if (mode === 'skip' || choices.length === 0) return 'skip';
  if (mode === 'random') return Math.floor(rng() * choices.length);
  let best: number | 'skip' = 'skip';
  let bestValue = 0;
  choices.forEach((c, i) => {
    const v = DRAFT_VALUE[draftKey(c)] ?? 0;
    if (v > bestValue) { bestValue = v; best = i; }
  });
  return best;
}

/** The option the game would offer for this item, so role / replaces fields are real. */
function forcedOption(sim: Sim, id: string): DraftOption | null {
  const pool: Array<{ option: DraftOption }> = (sim as any).getDraftPool();
  return pool.find((p) => draftKey(p.option) === id)?.option ?? null;
}

const ITEM_IDS: string[] = [...RUN_RELIC_IDS, ...RUN_SPECIAL_IDS];

// ───────────────────────────── one run ─────────────────────────────

interface Job {
  seed: number;
  rule: RunRuleId;
  raider: string | null;
  strategy: string;
  draft: DraftMode;
  /** Item forced as the first draft ('none' = skip it). Only used to derive DRAFT_VALUE. */
  first?: string;
  /** A system switched off for this run (see SYSTEMS). */
  without?: string;
}

interface Result {
  won: boolean;
  day: number;
  /** Nights survived, plus the share of Fire health left after a win (0 to 10). */
  score: number;
  plays: Record<string, number>;
  build: Record<string, number>;
  /** The forced item was never offered in this run, so it says nothing about it. */
  missing?: boolean;
}

/** Switch one system off without touching the game code. Each entry patches a fresh Sim. */
const dropFromDraft = (s: any, ids: readonly string[]) => {
  const pool = s.getDraftPool.bind(s);
  s.getDraftPool = (...a: unknown[]) => pool(...a).filter((p: any) => !ids.includes(draftKey(p.option)));
};
const SYSTEMS: Record<string, (s: any) => void> = {
  'relics': (s) => dropFromDraft(s, RUN_RELIC_IDS),
  'drafted special buildings': (s) => dropFromDraft(s, RUN_SPECIAL_IDS),
  'landmark bonuses': (s) => { s.landmarks = []; },
  'Loop bonuses': (s) => {
    const f = s.recomputePathNetwork.bind(s);
    s.recomputePathNetwork = (snap?: boolean) => { f(snap); s.loopCount = 0; for (const row of s.grid) for (const t of row) t.isInLightLoop = false; };
    s.recomputePathNetwork(true);
  },
  'extra plays': (s) => { s.buyExtraPlay = () => false; },
  'run rule': () => {},
  'rule damage cut': (s) => { s.getRuleDamageMult = () => 1; },
};

const cardKey = (c: Card): string => c.specialId ?? c.kind;

/** Play the best placement among `cards`. Returns the card played, or null. */
function playBest(sim: Sim, cards: Card[], brain: Brain, rng: () => number): Card | null {
  let best: { card: Card; pos: GridPos; score: number } | null = null;
  // Identical cards score identically, so look at one of each.
  for (const card of new Map(cards.map((c) => [cardKey(c), c])).values()) {
    for (const p of getAllValid(sim, card)) {
      const score = scorePos(sim, card, p, brain, rng);
      if (!best || score > best.score) best = { card, pos: p, score };
    }
  }
  if (!best) return null;
  sim.selectCard(best.card.uid);
  if (!sim.placeActiveCardAt(best.pos)) {
    sim.handleEscape();
    return null;
  }
  return best.card;
}

function runOne(job: Job): Result {
  const st = STRATEGIES[job.strategy];
  const sim = new Sim(job.seed);
  if (job.raider) (sim as any).runRaider = job.raider;
  if (job.without) SYSTEMS[job.without](sim);
  let salt = 0;
  for (const ch of `${job.strategy}|${job.draft}`) salt = (salt * 31 + ch.charCodeAt(0)) >>> 0;
  const rng = makeRng(job.seed * 997 + RUN_RULE_IDS.indexOf(job.rule) * 13 + (st.policy === 'random' || job.draft === 'random' ? salt : 0));
  const plays: Record<string, number> = {};
  const note = (c: Card | null) => { if (c) plays[cardKey(c)] = (plays[cardKey(c)] ?? 0) + 1; };
  let firstDraftDone = false;
  let missing = false;

  let guard = 0;
  while (sim.phase !== 'VICTORY' && sim.phase !== 'GAME_OVER' && guard++ < 50) {
    if (sim.phase === 'DAY_PHASE') {
      if (sim.runRuleChoices.length > 0) sim.pickRunRule(job.rule);
      if (job.without === 'run rule') (sim as any).runRule = null;
      const brain = brainFor(sim, st, job.rule);
      let pathGuard = 0;
      while (sim.pathCard && pathGuard++ < 10) {
        const card = sim.pathCard;
        const valid = getAllValid(sim, card);
        if (valid.length === 0) break;
        let bp = valid[0], bs = -1e9;
        for (const p of valid) {
          const score = scorePos(sim, card, p, brain, rng);
          if (score > bs) { bs = score; bp = p; }
        }
        sim.selectCard(card.uid);
        if (!sim.placeActiveCardAt(bp)) break;
        note(card);
      }

      let inner = 0;
      while (sim.phase === 'DAY_PHASE' && inner++ < 12) {
        if (sim.playsLeft <= 0) {
          const snap = sim.getRunSnapshot();
          const buys = brain.policy === 'synergy';
          if (!(buys && sim.handCards.length > 0 && sim.berries >= snap.extraPlayCost + 3 && sim.buyExtraPlay())) break;
        }
        const played = playBest(sim, sim.handCards, brain, rng);
        if (!played) break;
        note(played);
      }

      // Arming Lanterns is a button the game shows, so every strategy presses it.
      if (sim.armLanternsLeft > 0) {
        const candidates: { pos: GridPos; dist: number }[] = [];
        for (let y = 0; y < GRID_SIZE; y++) {
          for (let x = 0; x < GRID_SIZE; x++) {
            if (!sim.canArmLanternAt({ x, y })) continue;
            const dist = distToNearestPath(sim, { x, y });
            if (dist <= 2.6) candidates.push({ pos: { x, y }, dist });
          }
        }
        candidates.sort((a, b) => a.dist - b.dist);
        for (const c of candidates) {
          if (sim.armLanternsLeft <= 0) break;
          sim.armLanternAt(c.pos);
        }
      }
      if (!sim.ringBell()) break;
    } else if (sim.phase === 'NIGHT_PHASE') {
      let elapsed = 0;
      while (sim.phase === 'NIGHT_PHASE' && elapsed < 120) {
        sim.step(0.05);
        elapsed += 0.05;
      }
    } else if (sim.phase === 'DAWN_PHASE') {
      const choices = sim.getRunSnapshot().draftChoices;
      if (choices.length > 0) {
        if (job.first !== undefined && !firstDraftDone) {
          const option = job.first === 'none' ? null : forcedOption(sim, job.first);
          if (option) { (sim as any).draftChoices = [option]; sim.pickDraft(0); }
          else { missing = job.first !== 'none'; sim.skipDraft(); }
        } else {
          const pick = pickDraft(choices, job.draft, rng);
          if (pick === 'skip') sim.skipDraft();
          else sim.pickDraft(pick);
        }
        firstDraftDone = true;
      }
      if (!sim.continueFromDawn()) break;
    } else {
      break;
    }
  }

  const build: Record<string, number> = {};
  const specials: Map<string, string> | undefined = (sim as any).structureSpecials;
  for (let y = 0; y < GRID_SIZE; y++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      const id = sim.grid[y][x].tileId;
      if (id === 'lantern' || id === 'acorn_tower' || id === 'beehive' || id === 'berry_patch' || id === 'bridge') {
        const k = specials?.get(tileKey(x, y)) ?? id;
        build[k] = (build[k] ?? 0) + 1;
      }
    }
  }
  const won = sim.phase === 'VICTORY';
  const score = won ? 9 + sim.fireHp / sim.fireMaxHp : sim.day - 1;
  return { won, day: sim.day, score, plays, build, missing };
}

// ───────────────────────────── worker pool ─────────────────────────────

const argv = process.argv.slice(2);

function runWorker(): void {
  let input = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (d: string) => (input += d));
  process.stdin.on('end', () => {
    const jobs = JSON.parse(input) as Job[];
    process.stdout.write(JSON.stringify(jobs.map(runOne)));
  });
}

const jobKey = (j: Job) => `${j.seed}|${j.rule}|${j.raider}|${j.strategy}|${j.draft}|${j.first ?? ''}|${j.without ?? ''}`;
const cache = new Map<string, Result>();

async function runAll(jobs: Job[], workers: number): Promise<Result[]> {
  const todo = [...new Map(jobs.filter((j) => !cache.has(jobKey(j))).map((j) => [jobKey(j), j])).values()];
  const shards: Job[][] = Array.from({ length: workers }, () => []);
  todo.forEach((j, i) => shards[i % workers].push(j));
  await Promise.all(shards.filter((s) => s.length).map((shard) => new Promise<void>((done, fail) => {
    const child = spawn(process.execPath, [process.argv[1], '--worker'], { stdio: ['pipe', 'pipe', 'inherit'] });
    const chunks: Buffer[] = [];
    child.stdout.on('data', (d: Buffer) => chunks.push(d));
    child.on('close', (code: number) => {
      if (code !== 0) return fail(new Error(`metrics worker exited with ${code}`));
      (JSON.parse(Buffer.concat(chunks).toString()) as Result[]).forEach((r, i) => cache.set(jobKey(shard[i]), r));
      done();
    });
    child.stdin.end(JSON.stringify(shard));
  })));
  return jobs.map((j) => cache.get(jobKey(j))!);
}

// ───────────────────────────── statistics ─────────────────────────────

/** Two-sided 95% t value for n clusters. */
function t95(n: number): number {
  const small = [0, 0, 12.71, 4.3, 3.18, 2.78, 2.57, 2.45, 2.36, 2.31, 2.26, 2.23, 2.2, 2.18, 2.16, 2.14, 2.13, 2.12, 2.11, 2.1, 2.09, 2.09, 2.08, 2.07, 2.07, 2.06, 2.06, 2.06, 2.05, 2.05, 2.05];
  return small[n] ?? (n < 60 ? 2.02 : 1.98);
}

const mean = (a: number[]) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0);
const sd = (a: number[]) => (a.length > 1 ? Math.sqrt(a.reduce((s, v) => s + (v - mean(a)) ** 2, 0) / (a.length - 1)) : 0);

interface Estimate { mean: number; half: number; n: number }

/** Mean and 95% interval, treating each map as one independent observation. */
function byMap(values: Array<{ seed: number; value: number }>): Estimate {
  const groups = new Map<number, number[]>();
  for (const v of values) (groups.get(v.seed) ?? groups.set(v.seed, []).get(v.seed)!).push(v.value);
  const means = [...groups.values()].map(mean);
  return { mean: mean(means), half: (t95(means.length) * sd(means)) / Math.sqrt(means.length), n: values.length };
}

function paired(cells: Job[], a: (j: Job) => Job, b: (j: Job) => Job): Estimate {
  return byMap(cells.map((c) => ({ seed: c.seed, value: 100 * (Number(cache.get(jobKey(a(c)))!.won) - Number(cache.get(jobKey(b(c)))!.won)) })));
}

const rateOf = (jobs: Job[]): Estimate => byMap(jobs.map((j) => ({ seed: j.seed, value: 100 * Number(cache.get(jobKey(j))!.won) })));
const fmtRate = (e: Estimate) => `${e.mean.toFixed(1).padStart(5)}% ±${e.half.toFixed(1)}`;
const fmtGap = (e: Estimate) =>
  `${e.mean >= 0 ? '+' : ''}${e.mean.toFixed(1)}pp  (95% ${(e.mean - e.half).toFixed(1)} to ${(e.mean + e.half).toFixed(1)})` +
  (Math.abs(e.mean) <= e.half ? '  — too close to call' : '');

const quantile = (sorted: number[], q: number) => {
  const i = (sorted.length - 1) * q;
  return sorted[Math.floor(i)] + (sorted[Math.ceil(i)] - sorted[Math.floor(i)]) * (i - Math.floor(i));
};

/**
 * How different the groups' mixes are: the share (0–100%) of one group's plays or
 * buildings that would have to change to match another group's, averaged over all
 * pairs of groups. The chance level is the same number after shuffling the group
 * labels among runs on each map.
 */
function mixDifference(jobs: Job[], label: (j: Job) => string, field: 'plays' | 'build') {
  const rows = jobs.map((j) => {
    const counts = cache.get(jobKey(j))![field];
    const total = Object.values(counts).reduce((s, v) => s + v, 0) || 1;
    return { seed: j.seed, label: label(j), share: Object.entries(counts).map(([k, v]) => [k, v / total] as const) };
  });
  const distance = (labels: string[]) => {
    const groups = new Map<string, { n: number; sum: Map<string, number> }>();
    rows.forEach((r, i) => {
      const g = groups.get(labels[i]) ?? groups.set(labels[i], { n: 0, sum: new Map() }).get(labels[i])!;
      g.n++;
      for (const [k, v] of r.share) g.sum.set(k, (g.sum.get(k) ?? 0) + v);
    });
    const list = [...groups.values()];
    const pairs: number[] = [];
    for (let a = 0; a < list.length; a++) {
      for (let b = a + 1; b < list.length; b++) {
        const keys = new Set([...list[a].sum.keys(), ...list[b].sum.keys()]);
        let d = 0;
        for (const k of keys) d += Math.abs((list[a].sum.get(k) ?? 0) / list[a].n - (list[b].sum.get(k) ?? 0) / list[b].n);
        pairs.push(50 * d);
      }
    }
    return mean(pairs);
  };
  const labels = rows.map((r) => r.label);
  const rng = makeRng(4242);
  const bySeed = new Map<number, number[]>();
  rows.forEach((r, i) => (bySeed.get(r.seed) ?? bySeed.set(r.seed, []).get(r.seed)!).push(i));
  const chance: number[] = [];
  for (let n = 0; n < 20; n++) {
    const shuffled = labels.slice();
    for (const idx of bySeed.values()) {
      for (let i = idx.length - 1; i > 0; i--) {
        const k = Math.floor(rng() * (i + 1));
        [shuffled[idx[i]], shuffled[idx[k]]] = [shuffled[idx[k]], shuffled[idx[i]]];
      }
    }
    chance.push(distance(shuffled));
  }
  return { real: distance(labels), chance: mean(chance) };
}

// ───────────────────────────── experiment ─────────────────────────────

/** Three disjoint map sets: pick strategies, report results, derive draft values. */
const mapSet = (base: number, n: number) => Array.from({ length: n }, (_, i) => base + i * 7919);
const SELECT_BASE = 60013, REPORT_BASE = 50021, DERIVE_BASE = 70001;

/** Every rule × raider on each map. */
function mapCells(seeds: number[], strategy: string): Job[] {
  const raiders = RAIDERS.length ? RAIDERS : [null];
  return seeds.flatMap((seed) => RUN_RULE_IDS.flatMap((rule) => raiders.map((raider) => (
    { seed, rule, raider, strategy, draft: 'value' as DraftMode }
  ))));
}

/** `--only a,b` re-measures just those items, for checking a trim. */
async function deriveDraft(workers: number, maps: number): Promise<void> {
  const only = argv.includes('--only') ? argv[argv.indexOf('--only') + 1].split(',') : null;
  const unknown = only?.filter((id) => !ITEM_IDS.includes(id)) ?? [];
  if (unknown.length) throw new Error(`Unknown item: ${unknown.join(', ')}`);
  const ids = only ?? ITEM_IDS;
  const seeds = mapSet(DERIVE_BASE, maps);
  const cells = mapCells(seeds, 'winding path').map((c) => ({ ...c, draft: 'skip' as DraftMode }));
  const jobs = ['none', ...ids].flatMap((first) => cells.map((c) => ({ ...c, first })));
  await runAll(jobs, workers);
  const rows = ids.map((id) => {
    const used = cells.filter((c) => !cache.get(jobKey({ ...c, first: id }))!.missing);
    return { id, offered: used.length, est: used.length ? paired(used, (c) => ({ ...c, first: id }), (c) => ({ ...c, first: 'none' })) : null };
  }).sort((a, b) => (b.est?.mean ?? -999) - (a.est?.mean ?? -999));
  console.log(`Draft value = win-rate change vs skipping the first draft (${maps} maps, up to ${cells.length} paired runs per item)\n`);
  for (const r of rows) console.log(`  ${r.id.padEnd(17)} ${r.est ? `${r.est.mean.toFixed(1).padStart(6)} ±${r.est.half.toFixed(1)}  n=${r.offered}` : 'never offered'}`);
  console.log('\nPaste into DRAFT_VALUE:');
  console.log(rows.filter((r) => r.est).map((r) => `  ${r.id}: ${r.est!.mean.toFixed(1)},`).join('\n'));
}

interface Mode {
  name: 'quick' | 'default' | 'full';
  /** Selection maps. Plans clearly behind after the first stage are dropped. */
  select: number[];
  report: number;
}

const MODES: Record<Mode['name'], Mode> = {
  quick: { name: 'quick', select: [3, 5], report: 18 },
  default: { name: 'default', select: [16], report: 24 },
  full: { name: 'full', select: [48], report: 64 },
};

const situationKey = (j: Job) => `${j.rule}|${j.raider}`;
const SHORT_RULE: Record<string, string> = { empty_path: 'Em', crossfire: 'Cf', last_light: 'LL', burning_road: 'BR', thorn_garden: 'TG', great_swarm: 'GS' };
const shortSituation = (key: string) => {
  const [rule, raider] = key.split('|');
  return (SHORT_RULE[rule] ?? rule.slice(0, 2)) + (raider === 'null' ? '' : raider[0].toUpperCase());
};

const result = (j: Job) => cache.get(jobKey(j))!;
const meanScore = (jobs: Job[]) => mean(jobs.map((j) => result(j).score));
/** Paired difference in graded score (nights survived + Fire health). */
function pairedScore(cells: Job[], a: (j: Job) => Job, b: (j: Job) => Job): Estimate {
  return byMap(cells.map((c) => ({ seed: c.seed, value: result(a(c)).score - result(b(c)).score })));
}
const fmtPoints = (e: Estimate) =>
  `${e.mean >= 0 ? '+' : ''}${e.mean.toFixed(2)} (${(e.mean - e.half).toFixed(2)} to ${(e.mean + e.half).toFixed(2)})` +
  (Math.abs(e.mean) <= e.half ? '  — too close to call' : '');

/**
 * THE HEADLINE: the adapted bot against the strongest plan that never adapts.
 * "Strongest" is the best fixed plan on these very maps, which works against the
 * adapted bot. The interval resamples maps and picks the strongest plan again each
 * time, so it includes the luck of which plan came out on top.
 */
function printHeadline(cells: Job[], plans: string[]): void {
  const line = (s = '') => console.log(s);
  const fixedPlans = plans.filter((n) => n !== 'adapted');
  const seeds = [...new Set(cells.map((c) => c.seed))];
  const bySeed = new Map(seeds.map((seed) => [seed, cells.filter((c) => c.seed === seed)]));
  line('\n=== HEADLINE: adapted bot − strongest plan that never adapts ===');
  line(`${seeds.length} maps, ${cells.length} paired runs. Strongest = best of ${fixedPlans.length} fixed plans on these same maps.`);
  for (const [title, value, unit, digits] of [
    ['win rate', (r: Result) => 100 * Number(r.won), 'pp', 1],
    ['score', (r: Result) => r.score, '', 2],
  ] as const) {
    const perMap = (plan: string) => seeds.map((seed) => mean(bySeed.get(seed)!.map((c) => value(result({ ...c, strategy: plan })))));
    const adapted = perMap('adapted');
    const others = fixedPlans.map((n) => ({ n, v: perMap(n) }));
    const strongest = others.map((o) => ({ n: o.n, m: mean(o.v) })).sort((a, b) => b.m - a.m)[0];
    const rng = makeRng(90210);
    const gaps: number[] = [];
    for (let i = 0; i < 4000; i++) {
      const draw = seeds.map(() => Math.floor(rng() * seeds.length));
      const avg = (v: number[]) => draw.reduce((sum, k) => sum + v[k], 0) / draw.length;
      gaps.push(avg(adapted) - Math.max(...others.map((o) => avg(o.v))));
    }
    gaps.sort((a, b) => a - b);
    const gap = mean(adapted) - strongest.m;
    const low = quantile(gaps, 0.025), high = quantile(gaps, 0.975);
    line(`  ${title.padEnd(9)} adapted ${mean(adapted).toFixed(digits)} vs "${strongest.n}" ${strongest.m.toFixed(digits)}:  ${gap >= 0 ? '+' : ''}${gap.toFixed(digits)}${unit}  (95% ${low.toFixed(digits)} to ${high.toFixed(digits)})${low <= 0 && high >= 0 ? '  — too close to call' : ''}`);
  }
}

/** Win % of every plan in every situation; * marks a picked plan. */
function printTable(cells: Job[], plans: string[], pick: Record<string, string>): void {
  const line = (s = '') => console.log(s);
  const situations = [...new Set(cells.map(situationKey))];
  const as = (plan: string) => (c: Job): Job => ({ ...c, strategy: plan });
  const width = Math.max(...plans.map((n) => n.length)) + 2;
  line('  ' + 'plan'.padEnd(width) + situations.map((k) => shortSituation(k).padStart(6)).join('') + '    all  score');
  const rows = plans.map((n) => ({ n, all: rateOf(cells.map(as(n))).mean })).sort((a, b) => b.all - a.all);
  for (const { n, all } of rows) {
    const text = situations.map((k) => {
      const rate = 100 * mean(cells.filter((c) => situationKey(c) === k).map((c) => Number(result(as(n)(c)).won)));
      return `${rate.toFixed(0)}${pick[k] === n ? '*' : ' '}`.padStart(6);
    }).join('');
    line('  ' + n.padEnd(width) + text + `${all.toFixed(0).padStart(6)}  ${meanScore(cells.map(as(n))).toFixed(2)}`);
  }
  const names = Object.entries(SHORT_RULE).map(([rule, short]) => `${short} ${rule}`).join(', ');
  const maps = new Set(cells.map((c) => c.seed)).size;
  line(`  ${names}${RAIDERS.length ? '; ' + RAIDERS.map((r) => `${r[0].toUpperCase()} ${r}`).join(', ') : ''}. Each cell is ${maps} runs (about ±${(100 * Math.sqrt(0.16 / maps) * 2).toFixed(0)}pp), so read patterns, not single cells.`);
}

/** The headline plus the tuning guardrails, on the report maps only (no picking needed). */
async function check(workers: number, maps: number, offset: number): Promise<void> {
  const line = (s = '') => console.log(s);
  const cells = mapCells(mapSet(REPORT_BASE + offset, maps), 'adapted');
  const as = (plan: string) => (c: Job): Job => ({ ...c, strategy: plan });
  await runAll([...PLANS, 'random'].flatMap((n) => cells.map(as(n))), workers);
  line(`=== Unfaded Wood check (${maps} maps, map offset ${offset}) ===`);
  line(`Game code: ${process.env.METRICS_GAME_HASH ?? 'unknown'}`);
  printHeadline(cells, PLANS);
  line('');
  printTable(cells, PLANS, {});
  const rate = (jobs: Job[]) => 100 * mean(jobs.map((j) => Number(result(j).won)));
  line('\n--- Guardrails ---');
  line('  adapted by rule:    ' + RUN_RULE_IDS.map((r) => `${r} ${rate(cells.filter((c) => c.rule === r)).toFixed(1)}%`).join(' · '));
  line('  adapted by raider:  ' + RAIDERS.map((r) => `${r} ${rate(cells.filter((c) => c.raider === r)).toFixed(1)}%`).join(' · '));
  const lost = cells.map(result).filter((r) => !r.won);
  line(`  adapted losses:     ${lost.length}/${cells.length}, by night ` + Array.from({ length: 9 }, (_, i) => `N${i + 1}:${lost.filter((r) => r.day === i + 1).length}`).join(' '));
  const early = PLANS.map((n) => cells.map(as(n)).filter((j) => !result(j).won && result(j).day <= 3).length).reduce((a, b) => a + b, 0);
  line(`  Night 1–3 losses, all plans: ${early}/${cells.length * PLANS.length}`);
  line(`  random policy:      ${rate(cells.map(as('random'))).toFixed(1)}%`);
}

/** Share of runs lost by Night 3, per rule: as it is, without the rule's damage cut, and without the rule. */
async function earlyLosses(workers: number, maps: number, offset: number): Promise<void> {
  const plans = ['adapted', 'winding path', 'balanced', 'straight lanes'];
  const variants: Array<[string, string | undefined]> = [['as is', undefined], ['no damage cut', 'rule damage cut'], ['no rule', 'run rule']];
  const cells = mapCells(mapSet(REPORT_BASE + offset, maps), 'adapted');
  const jobs = (rule: RunRuleId, without: string | undefined) =>
    plans.flatMap((strategy) => cells.filter((c) => c.rule === rule).map((c) => ({ ...c, strategy, without })));
  await runAll(RUN_RULE_IDS.flatMap((rule) => variants.flatMap(([, without]) => jobs(rule, without))), workers);
  console.log(`Runs lost by Night 3 (${maps} maps, map offset ${offset}, plans: ${plans.join(', ')})`);
  console.log(`Game code: ${process.env.METRICS_GAME_HASH ?? 'unknown'}\n`);
  console.log('rule'.padEnd(15) + variants.map(([name]) => name.padStart(15)).join(''));
  for (const rule of RUN_RULE_IDS) {
    console.log(rule.padEnd(15) + variants.map(([, without]) => {
      const lost = jobs(rule, without).map((j) => { const r = result(j); return Number(!r.won && r.day <= 3); });
      return `${(100 * mean(lost)).toFixed(1)}%`.padStart(15);
    }).join(''));
  }
}

/**
 * The plan-choice test: is picking a plan per situation (rule × raider) better than
 * using one plan everywhere? Plans are picked on selection maps and judged on others.
 */
async function planChoice(workers: number, mode: Mode, offset: number) {
  const selectSeeds = mapSet(SELECT_BASE + offset, mode.select.reduce((a, b) => a + b, 0));
  const reportSeeds = mapSet(REPORT_BASE + offset, mode.report);
  const situations = [...new Set(mapCells([0], 'adapted').map(situationKey))];
  const on = (seeds: number[], plan: string) => mapCells(seeds, plan);
  const inSituation = (key: string) => (j: Job) => situationKey(j) === key;

  let plans = PLANS.slice();
  let used = 0;
  const dropped: string[] = [];
  for (const [stage, count] of mode.select.entries()) {
    used += count;
    const seeds = selectSeeds.slice(0, used);
    await runAll(plans.flatMap((n) => on(seeds, n)), workers);
    if (stage === mode.select.length - 1) break;
    // Keep anything near the top overall or for any rule, so specialists survive.
    const keep = new Set(['adapted']);
    const top = (filter: (j: Job) => boolean, n: number) => plans
      .map((p) => ({ p, s: meanScore(on(seeds, p).filter(filter)) }))
      .sort((a, b) => b.s - a.s).slice(0, n).forEach(({ p }) => keep.add(p));
    top(() => true, 4);
    for (const rule of RUN_RULE_IDS) top((j) => j.rule === rule, 2);
    dropped.push(...plans.filter((p) => !keep.has(p)));
    plans = plans.filter((p) => keep.has(p));
  }

  const bestOf = (names: string[], filter: (j: Job) => boolean) =>
    names.map((p) => ({ p, s: meanScore(on(selectSeeds, p).filter(filter)) })).sort((a, b) => b.s - a.s)[0].p;
  const single = bestOf(plans, () => true);
  const pick = Object.fromEntries(situations.map((k) => [k, bestOf(plans, inSituation(k))])) as Record<string, string>;
  const bestFixed = bestOf(plans.filter((p) => p !== 'adapted'), () => true);

  // The same test without the adapted bot, so the answer does not rest on it.
  const fixedPlans = plans.filter((p) => p !== 'adapted');
  const fixedPick = Object.fromEntries(situations.map((k) => [k, bestOf(fixedPlans, inSituation(k))])) as Record<string, string>;

  const cells = on(reportSeeds, 'adapted');
  const as = (plan: string) => (c: Job): Job => ({ ...c, strategy: plan });
  const fixedPortfolio = (c: Job): Job => ({ ...c, strategy: fixedPick[situationKey(c)] });
  const portfolio = (c: Job): Job => ({ ...c, strategy: pick[situationKey(c)] });
  const shown = plans;
  await runAll(shown.flatMap((n) => cells.map(as(n))), workers);

  const selectionCells = on(selectSeeds, 'adapted');
  const selectionGain = paired(selectionCells, portfolio, as(single));
  return { selectSeeds, reportSeeds, situations, plans: shown, dropped, single, pick, bestFixed, cells, as, portfolio, fixedPortfolio, fixedPick, inSituation, selectionGain };
}

function printPlanChoice(p: Awaited<ReturnType<typeof planChoice>>, mode: Mode): void {
  const { situations, plans, dropped, single, pick, bestFixed, cells, as, portfolio, fixedPortfolio, fixedPick, inSituation } = p;
  const line = (s = '') => console.log(s);

  printHeadline(cells, plans);
  line('\n--- (a) DOES THE BEST PLAN DEPEND ON THE SITUATION? ---');
  const singleRate = rateOf(cells.map(as(single)));
  const distinct = new Set(Object.values(pick)).size;
  line(`Situation = run rule × raider (${situations.length}). Plans and picks come from ${p.selectSeeds.length} selection maps; results from ${p.reportSeeds.length} other maps (${cells.length} paired runs).`);
  line(`  one plan everywhere: "${single}"`.padEnd(52) + `${fmtRate(singleRate)} win · score ${meanScore(cells.map(as(single))).toFixed(2)}`);
  line(`  a plan picked per situation (${distinct} different plans)`.padEnd(52) + `${fmtRate(rateOf(cells.map(portfolio)))} win · score ${meanScore(cells.map(portfolio)).toFixed(2)}`);
  line(`Picking per situation − one plan, win rate:  ${fmtGap(paired(cells, portfolio, as(single)))}`);
  line(`Picking per situation − one plan, score:     ${fmtPoints(pairedScore(cells, portfolio, as(single)))}`);
  line(`Same test with fixed plans only (${new Set(Object.values(fixedPick)).size} picked, against "${bestFixed}"):`);
  line(`  win rate:  ${fmtGap(paired(cells, fixedPortfolio, as(bestFixed)))}`);
  line(`  score:     ${fmtPoints(pairedScore(cells, fixedPortfolio, as(bestFixed)))}`);
  line(`Adapted bot − best fixed ("${bestFixed}"), win rate:  ${fmtGap(paired(cells, (c) => c, as(bestFixed)))}`);
  line(`Adapted bot − best fixed ("${bestFixed}"), score:     ${fmtPoints(pairedScore(cells, (c) => c, as(bestFixed)))}`);
  // A baseline picked on few maps can be the wrong one, which flatters every gap against it.
  for (const [baseline, among] of [[single, plans], [bestFixed, plans.filter((n) => n !== 'adapted')]] as const) {
    const rates = among.map((n) => ({ n, rate: rateOf(cells.map(as(n))).mean })).sort((a, b) => b.rate - a.rate);
    const behind = rates[0].rate - rateOf(cells.map(as(baseline))).mean;
    if (behind > 0) line(`BASELINE WARNING: "${rates[0].n}" beat "${baseline}" by ${behind.toFixed(1)}pp on the report maps, so gaps against "${baseline}" are flattered by up to that much.`);
    if (single === bestFixed) break;
  }
  line(`On the selection maps the same picks looked ${p.selectionGain.mean >= 0 ? '+' : ''}${p.selectionGain.mean.toFixed(1)}pp better; that figure is inflated by picking and is not evidence.`);
  if (singleRate.mean > 75 || singleRate.mean < 25) {
    line(`CEILING WARNING: the best plan wins ${singleRate.mean.toFixed(0)}% (${singleRate.mean > 75 ? 'over 75%' : 'under 25%'}), so win-rate gaps are squeezed. Trust the score line more, and expect gaps to grow when difficulty is mid-range.`);
  }

  line('\n  Win % by plan and situation (report maps). * = the plan picked for that situation on the selection maps.');
  printTable(cells, plans, pick);
  if (dropped.length) line(`  Dropped early on selection maps as clearly behind: ${dropped.join(', ')}.`);

  if (mode.name !== 'quick') {
    const width = Math.max(...plans.map((n) => n.length)) + 2;
    line('\n  Per situation: picked plan − the one plan (report maps, win rate)');
    for (const k of situations) {
      const rc = cells.filter(inSituation(k));
      line(`    ${shortSituation(k).padEnd(5)} ${pick[k].padEnd(width)} ${pick[k] === single ? 'same plan' : fmtGap(paired(rc, portfolio, as(single)))}`);
    }
  }
}

async function report(workers: number, mode: Mode, offset: number): Promise<void> {
  const full = mode.name === 'full';
  const line = (s = '') => console.log(s);
  const header = () => {
    line(`=== Unfaded Wood balance (${mode.name} run${offset ? `, map offset ${offset}` : ''}) ===`);
    line(`Game code: ${process.env.METRICS_GAME_HASH ?? 'unknown'} · run raiders: ${RAIDERS.length ? RAIDERS.join(', ') : 'not in this build'}`);
    line('Intervals are 95% and treat each map as one observation. Score = nights survived + share of Fire left (0 to 10).');
    line('Numbers describe these bots, not human players.');
  };

  const choice = await planChoice(workers, mode, offset);
  if (mode.name === 'quick') {
    header();
    printPlanChoice(choice, mode);
    return;
  }

  // The other sections follow the adapted bot on a subset of the report maps.
  const reportSeeds = mapSet(REPORT_BASE + offset, full ? 64 : 16);
  const curated = RUN_DEFAULT_SEEDS.map((e) => e.seed);
  const cells = mapCells(reportSeeds, 'adapted');
  const as = (strategy: string) => (c: Job): Job => ({ ...c, strategy });
  const switches = Object.keys(STRATEGIES).filter((n) => n.startsWith('adapted, ')
    && (full || !n.includes('wrong'))
    && (RAIDERS.length || !n.includes('raider')));
  const curatedCells = mapCells(curated, 'adapted');
  const oldPolicies = ['random', 'greedy_short', 'turtle'];
  const oldCells = mapCells(reportSeeds.slice(0, reportSeeds.length / 2), 'adapted');
  await runAll([
    ...cells, ...curatedCells,
    ...switches.flatMap((n) => cells.map(as(n))),
    ...cells.map((c) => ({ ...c, draft: 'skip' as DraftMode })),
    ...cells.map((c) => ({ ...c, draft: 'random' as DraftMode })),
    ...oldPolicies.flatMap((n) => oldCells.map(as(n))),
  ], workers);

  header();
  printPlanChoice(choice, mode);
  line('\n  What each part of the adapted bot is worth (adapted − adapted without it):');
  for (const n of switches) line(`    ${n.padEnd(24)} ${fmtGap(paired(cells, (c) => c, as(n)))}`);

  line('\n--- (b) DRAFT GAP (adapted bot) ---');
  const draft = (d: DraftMode) => (c: Job): Job => ({ ...c, draft: d });
  line(`  value-table draft ${fmtRate(rateOf(cells))} · random ${fmtRate(rateOf(cells.map(draft('random'))))} · always skip ${fmtRate(rateOf(cells.map(draft('skip'))))}`);
  line(`  value table − always skip:     ${fmtGap(paired(cells, (c) => c, draft('skip')))}`);
  line(`  random draft − always skip:    ${fmtGap(paired(cells, draft('random'), draft('skip')))}`);
  line(`  value table − random draft:    ${fmtGap(paired(cells, (c) => c, draft('random')))}`);

  line('\n--- (c) MAP FAIRNESS (adapted bot) ---');
  const fairness = (title: string, jobs: Job[], seeds: number[]) => {
    const per = seeds.map((seed) => {
      const rs = jobs.filter((j) => j.seed === seed);
      return { seed, rate: 100 * mean(rs.map((j) => Number(cache.get(jobKey(j))!.won))), n: rs.length };
    });
    const rates = per.map((p) => p.rate).sort((a, b) => a - b);
    const p = mean(rates) / 100;
    const luck = 100 * Math.sqrt((p * (1 - p)) / per[0].n);
    line(`  ${title}: ${seeds.length} maps × ${per[0].n} runs · average ${mean(rates).toFixed(0)}%`);
    line(`    min ${rates[0].toFixed(0)}% · 10th pct ${quantile(rates, 0.1).toFixed(0)}% · 90th pct ${quantile(rates, 0.9).toFixed(0)}% · max ${rates[rates.length - 1].toFixed(0)}%`);
    line(`    spread between maps ±${sd(rates).toFixed(0)}pp; if every map were equally hard, luck alone would give about ±${luck.toFixed(0)}pp`);
    return per;
  };
  fairness('Random maps', cells, reportSeeds);
  const perCurated = fairness('Curated maps', curatedCells, curated);
  line('    ' + perCurated.map((p) => `${RUN_DEFAULT_SEEDS.find((e) => e.seed === p.seed)!.label} ${p.rate.toFixed(0)}%`).join(' · '));

  line('\n--- (d) HOW DIFFERENT ARE BUILDS AND PLAYS? (adapted bot, report maps) ---');
  line('  Share of one group\'s cards (or final buildings) that would need to change to match another\'s.');
  line('  "chance" is the same number with the group labels shuffled; only the excess is a real difference.');
  const groups: Array<[string, (j: Job) => string]> = [['rules', (j) => j.rule]];
  if (RAIDERS.length) groups.push(['run raiders', (j) => j.raider!]);
  for (const [title, label] of groups) {
    const p = mixDifference(cells, label, 'plays');
    const b = mixDifference(cells, label, 'build');
    line(`  between ${title.padEnd(12)} cards played ${p.real.toFixed(1)}% (chance ${p.chance.toFixed(1)}%) · final buildings ${b.real.toFixed(1)}% (chance ${b.chance.toFixed(1)}%)`);
  }

  line('\n--- (e) LOSSES BY NIGHT (report maps) ---');
  for (const plan of [...new Set(['adapted', choice.single, choice.bestFixed])]) {
    const jobs = cells.map(as(plan));
    const title = plan;
    const lost = jobs.map((j) => cache.get(jobKey(j))!).filter((r) => !r.won);
    const counts = Array.from({ length: 9 }, (_, i) => lost.filter((r) => r.day === i + 1).length);
    line(`  ${title.padEnd(28)} ${lost.length}/${jobs.length} lost: ` + counts.map((c, i) => `N${i + 1}:${c}`).join(' '));
  }

  line(`\n--- Secondary: simple policies (${oldCells.length} runs each) ---`);
  for (const n of oldPolicies) line(`  ${n.padEnd(14)} ${fmtRate(rateOf(oldCells.map(as(n))))}`);
}

/** Win-rate change for each plan, and for the gap between them, with one system off. */
async function without(workers: number, maps: number, offset: number): Promise<void> {
  // One raider per cell, alternating, so the same budget covers twice the maps.
  const cells = mapCells(mapSet(REPORT_BASE + offset, maps), 'adapted').filter((_, i) => (i >> 1) % 2 === i % 2);
  const names = Object.keys(SYSTEMS);
  const plans = ['adapted', 'winding path'];
  await runAll([undefined, ...names].flatMap((off) => plans.flatMap((strategy) => cells.map((c) => ({ ...c, strategy, without: off })))), workers);
  const get = (c: Job, strategy: string, off?: string) => cache.get(jobKey({ ...c, strategy, without: off }))!;
  const win = (c: Job, p: string, w?: string) => 100 * Number(get(c, p, w).won);
  const est = (f: (c: Job) => number) => byMap(cells.map((c) => ({ seed: c.seed, value: f(c) })));
  const f = (e: Estimate, d = 1) => `${e.mean >= 0 ? '+' : ''}${e.mean.toFixed(d)} ±${e.half.toFixed(d)}`.padStart(15);
  console.log(`One system switched off at a time (${maps} maps, ${cells.length} paired runs per plan). Changes are in percentage points.`);
  console.log(`With everything on: ${plans.map((p) => `${p} ${est((c) => win(c, p)).mean.toFixed(1)}%`).join(', ')}; gap ${f(est((c) => win(c, 'adapted') - win(c, 'winding path'))).trim()}\n`);
  console.log(`${'Without'.padEnd(28)}${['adapted wins', 'winding wins', 'adapted gap', 'adapted score'].map((h) => h.padStart(15)).join('')}`);
  for (const n of names) {
    const d = (p: string) => (c: Job) => win(c, p, n) - win(c, p);
    console.log(n.padEnd(28) + plans.map((p) => f(est(d(p)))).join('') + f(est((c) => d('adapted')(c) - d('winding path')(c)))
      + f(est((c) => get(c, 'adapted', n).score - get(c, 'adapted').score), 2));
  }
}

async function main(): Promise<void> {
  if (argv.includes('--worker')) return runWorker();
  const started = Date.now();
  const option = (name: string, fallback: number) => (argv.includes(name) ? Number(argv[argv.indexOf(name) + 1]) : fallback);
  const workers = Math.max(1, Math.min(6, option('--jobs', 4)));
  // Shifts every map set, to repeat a test on fresh maps.
  const offset = option('--offset', 0);
  const mode = MODES[argv.includes('--quick') ? 'quick' : argv.includes('--full') ? 'full' : 'default'];
  if (argv.includes('--check')) await check(workers, option('--maps', 48), offset);
  else if (argv.includes('--derive-draft')) await deriveDraft(workers, mode.name === 'full' ? 48 : 24);
  else if (argv.includes('--early')) await earlyLosses(workers, option('--maps', 48), offset);
  else if (argv.includes('--without')) await without(workers, option('--maps', 48), offset);
  else await report(workers, mode, offset);
  // stderr, so two runs of the same code produce identical stdout.
  console.error(`\n${cache.size} runs in ${((Date.now() - started) / 1000).toFixed(0)}s on ${workers} processes.`);
}

main();
