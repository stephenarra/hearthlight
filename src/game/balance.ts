import {
  ALL_CHARTER_IDS,
  CHARTER_SPECS,
  GRID_SIZE,
  HEARTH_POS,
} from './constants';
import { canPlaceTile } from './pathfinding';
import { GameSim } from './sim';
import type { BerryCardOverrides } from './berryCardRules';
import type {
  BoonId,
  CardTileKind,
  CharterId,
  GridPos,
  MapArchetype,
  SeasonTheme,
  SimEvent,
  SpecialCardId,
  TileCard,
  VictoryPath,
} from './types';

export type BotPolicy = 'greedy_lantern' | 'berry_economy' | 'tower_defense' | 'random';

export interface BalanceRunResult {
  seed: number;
  charterId: CharterId;
  seasonTheme: SeasonTheme;
  policy: BotPolicy;
  mapArchetype: MapArchetype;
  win: boolean;
  victoryPath: VictoryPath | null;
  endDay: number;
  hearthHp: number;
  squadCountAtEnd: number;
  dayFullRosterReached: number | null;
  litLandmarksAtEnd: number;
  totalLandmarks: number;
  avgDawnBerries: number;
  avgNightDurationSec: number;
  cardsPlacedByKind: Record<CardTileKind, number>;
  boonPicks: BoonId[];
}

export interface GroupSummary {
  label: string;
  runs: number;
  winRate: number;
  avgEndDay: number;
  avgFullRosterDay: number | null;
  avgLitLandmarks: number;
  victorySplits: Record<string, number>;
}

export interface BalanceReport {
  totalRuns: number;
  overallWinRate: number;
  avgEndDay: number;
  avgFullRosterDay: number | null;
  clutchWinRate: number;
  nearMissLossRate: number;
  agencySpread: number;
  avgDawnBerries: number;
  avgNightDurationSec: number;
  byCharter: GroupSummary[];
  bySeason: GroupSummary[];
  byPolicy: GroupSummary[];
  byArchetype: GroupSummary[];
  cardPlacements: Record<CardTileKind, number>;
  boonStats: Array<{ boonId: BoonId; picks: number; winRate: number }>;
}

function makeRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function distSq(a: GridPos, b: GridPos): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy;
}

export function getValidPositionsForCard(sim: GameSim, card: TileCard): GridPos[] {
  const positions: GridPos[] = [];
  const frontier = sim.isFrontierMode();
  for (let y = 0; y < GRID_SIZE; y++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      const check = canPlaceTile(sim.grid, { x, y }, card.tileId, frontier);
      if (check.valid) positions.push({ x, y });
    }
  }
  return positions;
}

export function scoreCardChoice(policy: BotPolicy, tileId: CardTileKind): number {
  if (policy === 'greedy_lantern') {
    const table: Record<CardTileKind, number> = {
      lantern_post: 5,
      squirrel_belfry: 3,
      bee_hive: 4,
      berry_patch: 3,
      cobble_path: 1,
    };
    return table[tileId];
  }
  if (policy === 'berry_economy') {
    const table: Record<CardTileKind, number> = {
      berry_patch: 6,
      lantern_post: 4,
      bee_hive: 3,
      squirrel_belfry: 2,
      cobble_path: 1,
    };
    return table[tileId];
  }
  if (policy === 'tower_defense') {
    const table: Record<CardTileKind, number> = {
      squirrel_belfry: 6,
      bee_hive: 5,
      lantern_post: 4,
      berry_patch: 2,
      cobble_path: 1,
    };
    return table[tileId];
  }
  return 1;
}

export function chooseTilePosition(
  sim: GameSim,
  policy: BotPolicy,
  card: TileCard,
  valid: GridPos[],
  rng: () => number,
): GridPos | null {
  if (valid.length === 0) return null;
  if (policy === 'random') {
    return valid[Math.floor(rng() * valid.length)];
  }

  const unlitLandmarks = sim.landmarks.filter((lm) => !lm.isLit);
  let best = valid[0];
  let bestScore = -Infinity;

  for (const pos of valid) {
    const tile = sim.grid[pos.y][pos.x];
    let score = 0;

    if (card.tileId === 'lantern_post') {
      // Push toward the nearest unlit landmark if any.
      if (unlitLandmarks.length > 0) {
        let minLandmarkDist = Infinity;
        for (const lm of unlitLandmarks) {
          const d = Math.sqrt(distSq(pos, lm.gridPos));
          if (d < minLandmarkDist) minLandmarkDist = d;
        }
        score += 20 - minLandmarkDist * 3;
      } else {
        score += Math.sqrt(distSq(pos, sim.hearthPos));
      }
      if (tile.isConnectedToHearth) score += 1.5;
    } else if (card.tileId === 'berry_patch') {
      // Prefer safe lit tiles close to the Hearth.
      score += tile.isConnectedToHearth ? 12 : 0;
      score += 8 - Math.sqrt(distSq(pos, sim.hearthPos));
    } else if (card.tileId === 'squirrel_belfry') {
      // Prefer lit tiles at mid-range from Hearth.
      const d = Math.sqrt(distSq(pos, sim.hearthPos));
      score += tile.isConnectedToHearth ? 14 : -4;
      score += 10 - Math.abs(d - 2.8) * 2.5;
    } else {
      const d = Math.sqrt(distSq(pos, sim.hearthPos));
      score += 6 - Math.abs(d - 3.0);
    }

    // Tiny tie-breaker jitter so runs don't clone identically.
    score += rng() * 0.25;
    if (score > bestScore) {
      bestScore = score;
      best = pos;
    }
  }

  return best;
}

export function playDayActions(
  sim: GameSim,
  policy: BotPolicy,
  rng: () => number,
  cardsPlacedByKind: Record<CardTileKind, number>,
): void {
  // Always repair damaged/snuffed tiles first when non-random.
  if (policy !== 'random' && sim.hasAnythingToRepair() && sim.berries >= sim.getRepairCost()) {
    sim.repairAll();
  }

  // Place available cards according to policy.
  let safety = 0;
  while (sim.placementsLeft > 0 && sim.hand.length > 0 && safety < 12) {
    safety++;
    const candidates = sim.hand
      .map((card) => ({ card, valid: getValidPositionsForCard(sim, card) }))
      .filter((entry) => entry.valid.length > 0);

    if (candidates.length === 0) break;

    candidates.sort((a, b) => {
      if (policy === 'random') return rng() - 0.5;
      return scoreCardChoice(policy, b.card.tileId) - scoreCardChoice(policy, a.card.tileId);
    });

    const chosen = candidates[0];
    const target = chooseTilePosition(sim, policy, chosen.card, chosen.valid, rng);
    if (!target) break;

    const wasLantern = sim.grid[target.y][target.x].tileId === 'lantern_post';
    sim.selectCard(chosen.card.uid);
    if (sim.placeCardAt(target)) {
      if (!wasLantern) cardsPlacedByKind[chosen.card.tileId]++;
    } else {
      break;
    }
  }

  // Economy policy pushes berries into Harvest offerings.
  if (policy === 'berry_economy') {
    while (sim.berries >= 15 && sim.harvestOffered < sim.getHarvestGoal()) {
      if (!sim.offerFeastBerries()) break;
    }
  }

  // Spend surplus berries on squad upgrades.
  if (policy !== 'random') {
    for (const squad of sim.squads) {
      if (sim.berries >= 11) {
        sim.upgradeSquad(squad.id);
      }
    }
  }
}

export function simulateSingleRun(options: {
  seed: number;
  charterId: CharterId;
  seasonTheme: SeasonTheme;
  policy: BotPolicy;
  dayActions?: typeof playDayActions;
  configureSim?: (sim: GameSim) => void;
  dawnActions?: (sim: GameSim) => void;
  afterNight?: (sim: GameSim) => void;
  onNightStart?: (sim: GameSim) => void;
  nightCommand?: (sim: GameSim, step: number) => void;
  onNightStep?: (sim: GameSim, events: SimEvent[], source: 'manual' | 'auto', elapsed: number) => void;
  economy?: 'classic' | 'berry-cards';
  openingBerries?: number;
  specialCardsEnabled?: boolean;
  berryCardRules?: BerryCardOverrides;
  chooseSpecialCard?: (choices: SpecialCardId[], sim: GameSim) => SpecialCardId;
  onFinish?: (sim: GameSim) => void;
}): BalanceRunResult {
  const { seed, charterId, seasonTheme, policy } = options;
  const rng = makeRng(seed ^ 0x9e3779b9);

  const rules = options.specialCardsEnabled === undefined
    ? options.berryCardRules
    : { ...options.berryCardRules, specialCardsEnabled: options.specialCardsEnabled };
  const sim = new GameSim(seed, options.economy ?? 'classic', rules);
  sim.setCharter(charterId);
  sim.setSeasonTheme(seasonTheme);
  sim.startGame(seed, options.openingBerries);
  options.configureSim?.(sim);
  sim.drainEvents();

  const cardsPlacedByKind: Record<CardTileKind, number> = {
    cobble_path: 0,
    lantern_post: 0,
    squirrel_belfry: 0,
    berry_patch: 0,
    bee_hive: 0,
  };
  const boonPicks: BoonId[] = [...sim.activeBoons];
  const dayFullRosterReached: number | null = sim.day;
  const dawnBerriesSamples: number[] = [];
  const nightDurationSamples: number[] = [];

  const MAX_SIM_DAYS = 14;
  const MAX_NIGHT_STEPS = 2400; // 120s of night at 0.05s/step

  let safetyDays = 0;
  while (sim.phase !== 'VICTORY' && sim.phase !== 'GAME_OVER' && safetyDays < MAX_SIM_DAYS) {
    safetyDays++;

    if (sim.phase === 'DAY_PHASE') {
      (options.dayActions ?? playDayActions)(sim, policy, rng, cardsPlacedByKind);
      sim.ringDuskBell();
      sim.drainEvents();
    }

    if (sim.phase === 'NIGHT_PHASE') {
      options.onNightStart?.(sim);
      let steps = 0;
      while (sim.phase === 'NIGHT_PHASE' && steps < MAX_NIGHT_STEPS) {
        steps++;
        if (options.nightCommand) {
          options.nightCommand(sim, steps);
        } else if (steps % 60 === 0 && sim.enemies.length > 0 && policy !== 'random') {
          for (const sq of sim.squads) {
            if (!sq.isKnockedOut && sq.abilityCooldownRemaining <= 0) {
              sim.triggerSquadAbility(sq.id);
              break;
            }
          }
        }
        if (options.onNightStep) {
          const commandEvents = sim.drainEvents();
          if (commandEvents.length) options.onNightStep(sim, commandEvents, 'manual', 0);
        }
        const nightElapsed = sim.nightElapsed;
        sim.step(0.05);
        if (options.onNightStep) {
          options.onNightStep(sim, sim.drainEvents(), 'auto', sim.nightElapsed - nightElapsed);
        } else if (steps % 20 === 0) sim.drainEvents();
      }
      nightDurationSamples.push(steps * 0.05);
      options.afterNight?.(sim);
      sim.drainEvents();
    }

    if (sim.phase === 'DAWN_PHASE') {
      options.dawnActions?.(sim);
      dawnBerriesSamples.push(sim.berries);
      if (sim.pendingBoonChoices.length > 0) {
        const pick =
          policy === 'random'
            ? sim.pendingBoonChoices[Math.floor(rng() * sim.pendingBoonChoices.length)]
            : sim.pendingBoonChoices[0];
        if (sim.pickBoon(pick)) {
          boonPicks.push(pick);
        }
      }
      if (sim.pendingSpecialChoices.length > 0) {
        const choices = [...sim.pendingSpecialChoices];
        const selected = options.chooseSpecialCard?.(choices, sim) ?? choices[0];
        if (!sim.pickSpecialCard(selected)) throw new Error(`Invalid special card choice: ${selected}`);
      }
      if (sim.pendingDraftChoices.length > 0) {
        const choices = [...sim.pendingDraftChoices];
        let pickIdx = 0;
        if (policy === 'random') {
          pickIdx = Math.floor(rng() * choices.length);
        } else {
          const structIds = choices.flatMap(opt => opt.kind === 'structure' ? [opt.id] : []);
          const preferredStruct = structIds.length > 0 && options.chooseSpecialCard
            ? options.chooseSpecialCard(structIds, sim)
            : undefined;
          const idx = preferredStruct
            ? choices.findIndex(opt => opt.kind === 'structure' && opt.id === preferredStruct)
            : -1;
          pickIdx = idx >= 0 ? idx : Math.floor(rng() * choices.length);
        }
        if (!sim.pickDraftOption(pickIdx)) sim.skipDraft();
      }
      sim.continueFromDawn();
      sim.drainEvents();
    }
  }

  options.onFinish?.(sim);
  return {
    seed,
    charterId,
    seasonTheme,
    policy,
    mapArchetype: sim.mapArchetype,
    win: sim.phase === 'VICTORY',
    victoryPath: sim.victoryPath,
    endDay: sim.day,
    hearthHp: sim.hearthHp,
    squadCountAtEnd: sim.squads.length,
    dayFullRosterReached,
    litLandmarksAtEnd: sim.landmarks.filter((lm) => lm.isLit).length,
    totalLandmarks: sim.landmarks.length,
    avgDawnBerries:
      dawnBerriesSamples.length > 0
        ? dawnBerriesSamples.reduce((s, v) => s + v, 0) / dawnBerriesSamples.length
        : sim.berries,
    avgNightDurationSec:
      nightDurationSamples.length > 0
        ? nightDurationSamples.reduce((s, v) => s + v, 0) / nightDurationSamples.length
        : 0,
    cardsPlacedByKind,
    boonPicks,
  };
}

function summarizeGroup(label: string, runs: BalanceRunResult[]): GroupSummary {
  const count = runs.length || 1;
  const wins = runs.filter((r) => r.win).length;
  const avgEndDay = runs.reduce((s, r) => s + r.endDay, 0) / count;
  const rosterDays = runs.map((r) => r.dayFullRosterReached).filter((d): d is number => d !== null);
  const avgFullRosterDay =
    rosterDays.length > 0 ? rosterDays.reduce((s, d) => s + d, 0) / rosterDays.length : null;
  const avgLitLandmarks = runs.reduce((s, r) => s + r.litLandmarksAtEnd, 0) / count;
  const victorySplits: Record<string, number> = {};
  for (const r of runs) {
    if (r.win) {
      const key = r.victoryPath ?? 'hearthkeeper';
      victorySplits[key] = (victorySplits[key] ?? 0) + 1;
    }
  }
  return {
    label,
    runs: runs.length,
    winRate: wins / count,
    avgEndDay,
    avgFullRosterDay,
    avgLitLandmarks,
    victorySplits,
  };
}

export function runBalanceSuite(options?: {
  runsPerCombo?: number;
  baseSeed?: number;
  charters?: CharterId[];
  seasons?: SeasonTheme[];
  policies?: BotPolicy[];
}): BalanceReport {
  const runsPerCombo = options?.runsPerCombo ?? 4;
  const baseSeed = options?.baseSeed ?? 1000;
  const charters = options?.charters ?? ALL_CHARTER_IDS;
  const seasons: SeasonTheme[] = options?.seasons ?? ['autumn', 'frost', 'spring'];
  const policies: BotPolicy[] = options?.policies ?? [
    'greedy_lantern',
    'berry_economy',
    'tower_defense',
    'random',
  ];

  const results: BalanceRunResult[] = [];
  let idx = 0;

  for (const charterId of charters) {
    for (const seasonTheme of seasons) {
      for (const policy of policies) {
        for (let i = 0; i < runsPerCombo; i++) {
          results.push(
            simulateSingleRun({
              seed: baseSeed + idx++ * 7919,
              charterId,
              seasonTheme,
              policy,
            }),
          );
        }
      }
    }
  }

  const groupBy = (keyFn: (r: BalanceRunResult) => string): GroupSummary[] => {
    const map = new Map<string, BalanceRunResult[]>();
    for (const r of results) {
      const k = keyFn(r);
      const list = map.get(k) ?? [];
      list.push(r);
      map.set(k, list);
    }
    return Array.from(map.entries()).map(([label, list]) => summarizeGroup(label, list));
  };

  const cardPlacements: Record<CardTileKind, number> = {
    cobble_path: 0,
    lantern_post: 0,
    squirrel_belfry: 0,
    berry_patch: 0,
    bee_hive: 0,
  };
  const boonAgg = new Map<BoonId, { picks: number; wins: number }>();

  for (const r of results) {
    for (const [k, v] of Object.entries(r.cardsPlacedByKind) as Array<[CardTileKind, number]>) {
      cardPlacements[k] += v;
    }
    for (const boonId of new Set(r.boonPicks)) {
      const entry = boonAgg.get(boonId) ?? { picks: 0, wins: 0 };
      entry.picks++;
      if (r.win) entry.wins++;
      boonAgg.set(boonId, entry);
    }
  }

  const overall = summarizeGroup('overall', results);
  const wins = results.filter((r) => r.win);
  const losses = results.filter((r) => !r.win);
  const clutchWinRate =
    wins.length > 0 ? wins.filter((r) => r.hearthHp <= 3).length / wins.length : 0;
  const nearMissLossRate =
    losses.length > 0 ? losses.filter((r) => r.endDay >= 7).length / losses.length : 0;
  const byPolicy = groupBy((r) => r.policy);
  const policyWinRates = byPolicy.map((p) => p.winRate);
  const agencySpread =
    policyWinRates.length > 1
      ? Math.max(...policyWinRates) - Math.min(...policyWinRates)
      : 0;
  const avgDawnBerries =
    results.length > 0
      ? results.reduce((s, r) => s + r.avgDawnBerries, 0) / results.length
      : 0;
  const avgNightDurationSec =
    results.length > 0
      ? results.reduce((s, r) => s + r.avgNightDurationSec, 0) / results.length
      : 0;

  const boonStats = Array.from(boonAgg.entries())
    .map(([boonId, e]) => ({
      boonId,
      picks: e.picks,
      winRate: e.picks > 0 ? e.wins / e.picks : 0,
    }))
    .sort((a, b) => b.winRate - a.winRate);

  return {
    totalRuns: results.length,
    overallWinRate: overall.winRate,
    avgEndDay: overall.avgEndDay,
    avgFullRosterDay: overall.avgFullRosterDay,
    clutchWinRate,
    nearMissLossRate,
    agencySpread,
    avgDawnBerries,
    avgNightDurationSec,
    byCharter: groupBy((r) => CHARTER_SPECS[r.charterId].name),
    bySeason: groupBy((r) => r.seasonTheme),
    byPolicy,
    byArchetype: groupBy((r) => r.mapArchetype),
    cardPlacements,
    boonStats,
  };
}

function pct(v: number): string {
  return `${(v * 100).toFixed(1)}%`;
}

function formatGroupTable(title: string, rows: GroupSummary[]): string {
  const lines = [`\n=== ${title} ===`];
  lines.push('Label              | Runs | Win%  | AvgDay | Full2@Day | AvgLit | Wins(I/H/S)');
  lines.push('-------------------+------+-------+--------+-----------+--------+------------');
  for (const r of rows) {
    const label = r.label.padEnd(18);
    const runs = String(r.runs).padStart(4);
    const win = pct(r.winRate).padStart(5);
    const day = r.avgEndDay.toFixed(1).padStart(6);
    const full4 = (r.avgFullRosterDay !== null ? r.avgFullRosterDay.toFixed(1) : 'n/a').padStart(9);
    const lit = r.avgLitLandmarks.toFixed(1).padStart(6);
    const v = `${r.victorySplits.illumination ?? 0}/${r.victorySplits.harvest ?? 0}/${r.victorySplits.hearthkeeper ?? 0}`;
    lines.push(`${label} | ${runs} | ${win} | ${day} | ${full4} | ${lit} | ${v}`);
  }
  return lines.join('\n');
}

export function formatBalanceReport(report: BalanceReport): string {
  const header = [
    `Hearthlight Balance Report (${report.totalRuns} headless runs)`,
    `Overall Win Rate: ${pct(report.overallWinRate)} | Avg End Day: ${report.avgEndDay.toFixed(2)} | Avg Day Full Roster (2/2): ${
      report.avgFullRosterDay !== null ? report.avgFullRosterDay.toFixed(2) : 'n/a'
    }`,
    `Engagement: Clutch Wins (≤3 HP): ${pct(report.clutchWinRate)} | Near-Miss Losses (Day 7+): ${pct(report.nearMissLossRate)} | Agency Spread: ${pct(report.agencySpread)}`,
    `Economy/Pace: Avg Dawn Berries: ${report.avgDawnBerries.toFixed(1)} | Avg Night Duration: ${report.avgNightDurationSec.toFixed(1)}s`,
  ].join('\n');

  const cards = [
    '\n=== Cards Placed ===',
    ...Object.entries(report.cardPlacements)
      .sort((a, b) => b[1] - a[1])
      .map(([k, v]) => `  ${k.padEnd(18)} ${v}`),
  ].join('\n');

  const boons = [
    '\n=== Boon Win Rate (when held) ===',
    ...report.boonStats.map(
      (b) => `  ${b.boonId.padEnd(20)} picks=${String(b.picks).padStart(3)}  win=${pct(b.winRate)}`,
    ),
  ].join('\n');

  return [
    header,
    formatGroupTable('By Charter', report.byCharter),
    formatGroupTable('By Season', report.bySeason),
    formatGroupTable('By Bot Policy', report.byPolicy),
    formatGroupTable('By Map Archetype', report.byArchetype),
    cards,
    boons,
  ].join('\n');
}
