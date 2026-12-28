import {
  ALL_BOON_IDS,
  ALL_CHARTER_IDS,
  CHARTER_SPECS,
  GRID_SIZE,
  HEARTH_POS,
  getUpgradeCostForLevel,
} from './constants';

const ALL_SPECIES: SquadSpecies[] = ['badger', 'hare', 'otter', 'squirrel'];
import { canPlaceTile } from './pathfinding';
import { GameSim } from './sim';
import type {
  BoonId,
  CardTileKind,
  CharterId,
  GridPos,
  MapArchetype,
  PactId,
  SeasonTheme,
  SquadSpecies,
  TileCard,
  VictoryPath,
} from './types';

export type MetricPolicy = 'greedy_lantern' | 'berry_economy' | 'tower_defense' | 'random';

export const SMART_POLICIES: MetricPolicy[] = [
  'greedy_lantern',
  'berry_economy',
  'tower_defense',
];

export const ALL_METRIC_POLICIES: MetricPolicy[] = [...SMART_POLICIES, 'random'];

export const ALL_SPECIES_PAIRS: Array<[SquadSpecies, SquadSpecies]> = [
  ['badger', 'hare'],
  ['badger', 'otter'],
  ['badger', 'squirrel'],
  ['hare', 'otter'],
  ['hare', 'squirrel'],
  ['otter', 'squirrel'],
];

/**
 * Explicit design targets for Hearthlight.
 * Re-run `npm run metrics` (or `npm run metrics:strict`) after any balance,
 * charter, charm, or roster change to verify no regressions.
 */
export const DESIGN_TARGETS = {
  /** Target band for smart-policy win rate across a balanced game. */
  smartWinRateMin: 0.35,
  smartWinRateMax: 0.65,
  /** Smart policies should meaningfully outperform random play. */
  minAgencySpread: 0.25,
  /** Max allowed win-rate gap between best and worst charter / selectable team. */
  maxCharterSpread: 0.15,
  /** Every kept mechanic (upgrades, abilities, Dawn boons) should earn its complexity. */
  minMechanicWinDelta: 0.05,
  /** Starting / Dawn boons shouldn't be dead weight or runaway auto-picks vs baseline. */
  minBoonWinDelta: 0.05,
  maxBoonWinDelta: 0.2,
  /** When testing locked 2-species rosters, worst pair must stay viable and balanced. */
  minPairWinRate: 0.25,
  maxPairSpread: 0.2,
  /** Removing any single species shouldn't collapse win rate far worse than others. */
  maxSpeciesDropSpread: 0.12,
  /** Exciting finishes: meaningful share of wins are close calls (<= 3 Hearth HP). */
  minClutchWinRate: 0.15,
  /** Losses should mostly happen after getting invested (Day 7+). */
  minNearMissLossRate: 0.35,
} as const;

export interface MetricRunConfig {
  seed: number;
  policy: MetricPolicy;
  charterId?: CharterId;
  customSquads?: SquadSpecies[];
  squadPowerMult?: number;
  startingBerries?: number;
  startingBoon?: BoonId | null; // undefined = charter default, null = none
  seasonTheme?: SeasonTheme;
  pacts?: PactId[];
  bannedCards?: CardTileKind[];
  allowRepair?: boolean;
  allowReroll?: boolean;
  allowFeast?: boolean;
  allowFog?: boolean;
  allowUpgrades?: boolean;
  allowAbilities?: boolean;
  dawnBoons?: boolean;
}

export interface MetricRunResult {
  win: boolean;
  victoryPath: VictoryPath | null;
  endDay: number;
  hearthHp: number;
  litLandmarks: number;
  mapArchetype?: MapArchetype;
  cardsPlaced: Record<CardTileKind, number>;
  rerollsUsed: number;
  policy: MetricPolicy;
}

export interface GroupMetrics {
  label: string;
  runs: number;
  winRate: number;
  smartWinRate: number;
  byPolicy: Record<MetricPolicy, number>;
  agencySpread: number;
  avgEndDay: number;
  avgLitLandmarks: number;
  clutchWinRate: number;
  nearMissLossRate: number;
  illuminationWins: number;
  harvestWins: number;
  hearthkeeperWins: number;
}

export interface GateCheck {
  id: string;
  label: string;
  passed: boolean;
  actual: string;
  target: string;
}

export interface DesignMetricsReport {
  seedsPerCell: number;
  baseSeed: number;
  charters: GroupMetrics[];
  rosterModes: GroupMetrics[];
  mechanicAblation: GroupMetrics[];
  speciesDrop: GroupMetrics[];
  duplicatePairs: GroupMetrics[];
  boonIsolation: GroupMetrics[];
  gates: GateCheck[];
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

function getValidPositions(sim: GameSim, card: TileCard): GridPos[] {
  const out: GridPos[] = [];
  for (let y = 0; y < GRID_SIZE; y++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      if (canPlaceTile(sim.grid, { x, y }, card.tileId).valid) {
        out.push({ x, y });
      }
    }
  }
  return out;
}

function scoreCardChoice(policy: MetricPolicy, tileId: CardTileKind): number {
  if (policy === 'greedy_lantern') {
    return {
      lantern_post: 5,
      bee_hive: 4,
      squirrel_belfry: 3,
      berry_patch: 3,
      cobble_path: 1,
    }[tileId];
  }
  if (policy === 'berry_economy') {
    return {
      berry_patch: 6,
      lantern_post: 4,
      bee_hive: 3,
      squirrel_belfry: 2,
      cobble_path: 1,
    }[tileId];
  }
  if (policy === 'tower_defense') {
    return {
      squirrel_belfry: 6,
      bee_hive: 5,
      lantern_post: 4,
      berry_patch: 2,
      cobble_path: 1,
    }[tileId];
  }
  return 1;
}

function chooseTilePosition(
  sim: GameSim,
  policy: MetricPolicy,
  card: TileCard,
  valid: GridPos[],
  rng: () => number,
): GridPos | null {
  if (valid.length === 0) return null;
  if (policy === 'random') return valid[Math.floor(rng() * valid.length)];

  const unlit = sim.landmarks.filter((lm) => !lm.isLit);
  let best = valid[0];
  let bestScore = -Infinity;

  for (const pos of valid) {
    const tile = sim.grid[pos.y][pos.x];
    const d = Math.hypot(pos.x - HEARTH_POS.x, pos.y - HEARTH_POS.y);
    let score = 0;

    if (card.tileId === 'lantern_post') {
      if (unlit.length > 0) {
        const minD = Math.min(
          ...unlit.map((lm) => Math.hypot(pos.x - lm.gridPos.x, pos.y - lm.gridPos.y)),
        );
        score += 20 - minD * 3;
      } else {
        score += d;
      }
      if (tile.isConnectedToHearth) score += 1.5;
    } else if (card.tileId === 'berry_patch') {
      score += (tile.isConnectedToHearth ? 12 : 0) + (8 - d);
    } else if (card.tileId === 'squirrel_belfry') {
      score += (tile.isConnectedToHearth ? 14 : -4) + (10 - Math.abs(d - 2.8) * 2.5);
    } else {
      score += 6 - Math.abs(d - 3.0);
    }

    score += rng() * 0.25;
    if (score > bestScore) {
      bestScore = score;
      best = pos;
    }
  }
  return best;
}

function setExactSquads(sim: GameSim, speciesList: SquadSpecies[], powerMult = 1.0): void {
  const simAny = sim as unknown as {
    findStarterSquadTile: (occupied: GridPos[]) => GridPos;
    createSquad: (sp: SquadSpecies, pos: GridPos) => (typeof sim.squads)[number];
    syncThicketBonus: (heal?: boolean) => void;
  };
  sim.squads = [];
  const occupied: GridPos[] = [];
  for (const sp of speciesList) {
    const pos = simAny.findStarterSquadTile(occupied);
    occupied.push(pos);
    const sq = simAny.createSquad(sp, pos);
    if (powerMult !== 1.0) {
      sq.baseMaxHp = Math.round(sq.baseMaxHp * powerMult);
      sq.maxHp = sq.baseMaxHp;
      sq.hp = sq.baseMaxHp;
      sq.damage = Math.round(sq.damage * powerMult);
    }
    sim.squads.push(sq);
    sim.discoveredIds.add(sp);
  }
  simAny.syncThicketBonus(false);
}

export function runMetricSim(cfg: MetricRunConfig): MetricRunResult {
  const rng = makeRng(cfg.seed ^ 0x9e3779b9);
  const sim = new GameSim(cfg.seed);
  const charterId = cfg.charterId ?? 'hearthwardens';
  sim.setCharter(charterId);
  sim.setSeasonTheme(cfg.seasonTheme ?? 'autumn');
  if (cfg.pacts) sim.setPacts(cfg.pacts);
  sim.startGame(cfg.seed);
  sim.drainEvents();

  if (cfg.startingBerries !== undefined) sim.berries = cfg.startingBerries;
  if (cfg.startingBoon === null) sim.activeBoons = [];
  else if (cfg.startingBoon !== undefined) sim.activeBoons = [cfg.startingBoon];
  if (cfg.customSquads) setExactSquads(sim, cfg.customSquads, cfg.squadPowerMult ?? 1.0);

  const allowRepair = cfg.allowRepair ?? true;
  const allowReroll = cfg.allowReroll ?? false;
  const allowFeast = cfg.allowFeast ?? true;
  const allowFog = cfg.allowFog ?? true;
  const allowUpgrades = cfg.allowUpgrades ?? true;
  const allowAbilities = cfg.allowAbilities ?? true;
  const dawnBoons = cfg.dawnBoons ?? true;
  const bannedSet = cfg.bannedCards && cfg.bannedCards.length > 0 ? new Set(cfg.bannedCards) : null;
  const allCardKinds: CardTileKind[] = [
    'cobble_path',
    'lantern_post',
    'squirrel_belfry',
    'berry_patch',
    'bee_hive',
  ];
  const allowedCards = bannedSet
    ? allCardKinds.filter((c) => !bannedSet.has(c))
    : allCardKinds;
  const simAny = sim as unknown as {
    drawWeightedCard: (allowed?: ReadonlyArray<CardTileKind>) => TileCard;
  };
  const scrubBannedHand = () => {
    if (!bannedSet || allowedCards.length === 0) return;
    sim.hand = sim.hand.map((card) =>
      bannedSet.has(card.tileId) ? simAny.drawWeightedCard(allowedCards) : card,
    );
  };
  const cardsPlaced: Record<CardTileKind, number> = {
    cobble_path: 0,
    lantern_post: 0,
    squirrel_belfry: 0,
    berry_patch: 0,
    bee_hive: 0,
  };
  let rerollsUsed = 0;

  for (let safetyDays = 0; safetyDays < 14 && sim.phase !== 'VICTORY' && sim.phase !== 'GAME_OVER'; safetyDays++) {
    if (sim.phase === 'DAY_PHASE') {
      scrubBannedHand();

      if (allowRepair && cfg.policy !== 'random' && sim.hasAnythingToRepair() && sim.berries >= sim.getRepairCost()) {
        sim.repairAll();
      }

      if (allowReroll && cfg.policy !== 'random' && sim.hand.length > 0 && sim.berries >= sim.getRerollCost() + 4) {
        const bestScore = Math.max(...sim.hand.map((c) => scoreCardChoice(cfg.policy, c.tileId)));
        if (bestScore <= 3 && sim.rerollHand()) {
          rerollsUsed++;
          scrubBannedHand();
        }
      }

      for (let s = 0; s < 12 && sim.placementsLeft > 0 && sim.hand.length > 0; s++) {
        const cands = sim.hand
          .map((card) => ({ card, valid: getValidPositions(sim, card) }))
          .filter((e) => e.valid.length > 0);
        if (cands.length === 0) break;
        cands.sort((a, b) =>
          cfg.policy === 'random'
            ? rng() - 0.5
            : scoreCardChoice(cfg.policy, b.card.tileId) - scoreCardChoice(cfg.policy, a.card.tileId),
        );
        const chosen = cands[0];
        const target = chooseTilePosition(sim, cfg.policy, chosen.card, chosen.valid, rng);
        if (!target) break;
        sim.selectCard(chosen.card.uid);
        if (!sim.placeCardAt(target)) break;
        cardsPlaced[chosen.card.tileId]++;
      }

      if (allowFeast && cfg.policy === 'berry_economy') {
        while (sim.berries >= 15 && sim.harvestOffered < sim.getHarvestGoal()) {
          if (!sim.offerFeastBerries()) break;
        }
      }

      if (cfg.policy !== 'random' && allowUpgrades) {
        for (const sq of sim.squads) {
          if (sim.berries >= getUpgradeCostForLevel(sq.level) + 2) {
            sim.upgradeSquad(sq.id);
          }
        }
      }

      sim.ringDuskBell();
      sim.drainEvents();
      if (!allowFog && sim.wavePlan.weather === 'fog') {
        sim.wavePlan = { ...sim.wavePlan, weather: 'clear' };
      }
    }

    if (sim.phase === 'NIGHT_PHASE') {
      for (let st = 0; st < 2400 && sim.phase === 'NIGHT_PHASE'; st++) {
        if (allowAbilities && st > 0 && st % 60 === 0 && sim.enemies.length > 0 && cfg.policy !== 'random') {
          for (const sq of sim.squads) {
            if (!sq.isKnockedOut && sq.abilityCooldownRemaining <= 0) {
              sim.triggerSquadAbility(sq.id);
              break;
            }
          }
        }
        sim.step(0.05);
        if (st % 20 === 0) sim.drainEvents();
      }
      sim.drainEvents();
    }

    if (sim.phase === 'DAWN_PHASE') {
      if (sim.pendingBoonChoices.length > 0) {
        if (!dawnBoons) {
          sim.pendingBoonChoices = [];
        } else {
          const pick =
            cfg.policy === 'random'
              ? sim.pendingBoonChoices[Math.floor(rng() * sim.pendingBoonChoices.length)]
              : sim.pendingBoonChoices[0];
          sim.pickBoon(pick);
        }
      }
      sim.continueFromDawn();
      sim.drainEvents();
    }
  }

  return {
    win: sim.phase === 'VICTORY',
    victoryPath: sim.victoryPath,
    endDay: sim.day,
    hearthHp: sim.hearthHp,
    litLandmarks: sim.landmarks.filter((lm) => lm.isLit).length,
    mapArchetype: sim.mapArchetype,
    cardsPlaced,
    rerollsUsed,
    policy: cfg.policy,
  };
}

export function summarize(label: string, runs: MetricRunResult[]): GroupMetrics {
  const n = runs.length || 1;
  const wins = runs.filter((r) => r.win);
  const losses = runs.filter((r) => !r.win);
  const byPolicy = {} as Record<MetricPolicy, number>;
  for (const p of ALL_METRIC_POLICIES) {
    const sub = runs.filter((r) => r.policy === p);
    byPolicy[p] = sub.length ? sub.filter((r) => r.win).length / sub.length : 0;
  }
  const smartRuns = runs.filter((r) => r.policy !== 'random');
  const smartWinRate = smartRuns.length
    ? smartRuns.filter((r) => r.win).length / smartRuns.length
    : 0;
  const policyRates = Object.values(byPolicy);
  const agencySpread = Math.max(...policyRates) - Math.min(...policyRates);

  return {
    label,
    runs: runs.length,
    winRate: wins.length / n,
    smartWinRate,
    byPolicy,
    agencySpread,
    avgEndDay: runs.reduce((s, r) => s + r.endDay, 0) / n,
    avgLitLandmarks: runs.reduce((s, r) => s + r.litLandmarks, 0) / n,
    clutchWinRate: wins.length ? wins.filter((r) => r.hearthHp <= 3).length / wins.length : 0,
    nearMissLossRate: losses.length ? losses.filter((r) => r.endDay >= 7).length / losses.length : 0,
    illuminationWins: wins.filter((r) => r.victoryPath === 'illumination').length,
    harvestWins: wins.filter((r) => r.victoryPath === 'harvest').length,
    hearthkeeperWins: wins.filter((r) => r.victoryPath === 'hearthkeeper').length,
  };
}

export function pct(v: number): string {
  return `${(v * 100).toFixed(1)}%`;
}

export function pp(v: number): string {
  return `${v >= 0 ? '+' : ''}${(v * 100).toFixed(1)}pp`;
}

export function runDesignMetricsSuite(options?: {
  seedsPerCell?: number;
  baseSeed?: number;
}): DesignMetricsReport {
  const seedsPerCell = options?.seedsPerCell ?? 12;
  const baseSeed = options?.baseSeed ?? 55000;
  const seeds = Array.from({ length: seedsPerCell }, (_, i) => baseSeed + i * 7919);

  const runGroup = (
    label: string,
    builder: (seed: number, policy: MetricPolicy) => MetricRunConfig,
    policies: MetricPolicy[] = ALL_METRIC_POLICIES,
  ): GroupMetrics => {
    const out: MetricRunResult[] = [];
    for (const seed of seeds) {
      for (const policy of policies) {
        out.push(runMetricSim(builder(seed, policy)));
      }
    }
    return summarize(label, out);
  };

  // 1. Live charters (as currently configured: 2x2 from Day 1, exclusive starting Charm)
  const charters = ALL_CHARTER_IDS.map((charterId) =>
    runGroup(CHARTER_SPECS[charterId].name, (seed, policy) => ({
      seed,
      policy,
      charterId,
    })),
  );

  // 2. Roster modes (no boon, 12 berries)
  const rosterModes: GroupMetrics[] = [
    runGroup('2x badger + 2x hare', (seed, policy) => ({
      seed, policy, customSquads: ['badger', 'badger', 'hare', 'hare'], startingBoon: null, startingBerries: 12,
    })),
    runGroup('all4 from Day 1', (seed, policy) => ({
      seed, policy, customSquads: ['badger', 'hare', 'otter', 'squirrel'], startingBoon: null, startingBerries: 12,
    })),
  ];

  // 3. Core mechanic ablation on all4
  const mechanicAblation: GroupMetrics[] = [
    runGroup('all4 FULL (up+ab+dawn)', (seed, policy) => ({
      seed, policy, customSquads: ['badger', 'hare', 'otter', 'squirrel'], startingBoon: null, startingBerries: 12, allowUpgrades: true, allowAbilities: true, dawnBoons: true,
    })),
    runGroup('no upgrades', (seed, policy) => ({
      seed, policy, customSquads: ['badger', 'hare', 'otter', 'squirrel'], startingBoon: null, startingBerries: 12, allowUpgrades: false, allowAbilities: true, dawnBoons: true,
    })),
    runGroup('no abilities', (seed, policy) => ({
      seed, policy, customSquads: ['badger', 'hare', 'otter', 'squirrel'], startingBoon: null, startingBerries: 12, allowUpgrades: true, allowAbilities: false, dawnBoons: true,
    })),
    runGroup('no dawn boons', (seed, policy) => ({
      seed, policy, customSquads: ['badger', 'hare', 'otter', 'squirrel'], startingBoon: null, startingBerries: 12, allowUpgrades: true, allowAbilities: true, dawnBoons: false,
    })),
  ];

  // 4. Individual species value (drop 1 from all4)
  const speciesDrop = ALL_SPECIES.map((drop) => {
    const kept = ALL_SPECIES.filter((sp) => sp !== drop);
    return runGroup(`drop ${drop}`, (seed, policy) => ({
      seed, policy, customSquads: kept, startingBoon: null, startingBerries: 12,
    }));
  });

  // 5. Locked 2-species rosters (2x2 duplicate squads, no power hack needed)
  const dupPairs: Array<[SquadSpecies, SquadSpecies]> = [
    ['badger', 'hare'],
    ['badger', 'squirrel'],
    ['hare', 'otter'],
    ['otter', 'squirrel'],
  ];
  const duplicatePairs = dupPairs.map(([a, b]) =>
    runGroup(`2x ${a} + 2x ${b}`, (seed, policy) => ({
      seed, policy, customSquads: [a, a, b, b], startingBoon: null, startingBerries: 12,
    })),
  );

  // 6. Isolated starting boon impact (all4, no Dawn boons, 12 berries)
  const boonIsolation: GroupMetrics[] = [
    runGroup('BASELINE (no boons)', (seed, policy) => ({
      seed, policy, customSquads: ['badger', 'hare', 'otter', 'squirrel'], startingBoon: null, startingBerries: 12, dawnBoons: false,
    }), SMART_POLICIES),
    ...ALL_BOON_IDS.map((boonId) =>
      runGroup(boonId, (seed, policy) => ({
        seed, policy, customSquads: ['badger', 'hare', 'otter', 'squirrel'], startingBoon: boonId, startingBerries: 12, dawnBoons: false,
      }), SMART_POLICIES),
    ),
  ];

  // Regression Gates
  const charterRates = charters.map((c) => c.smartWinRate);
  const charterSpread = Math.max(...charterRates) - Math.min(...charterRates);
  const avgSmartWin = charterRates.reduce((a, b) => a + b, 0) / charterRates.length;
  const avgAgency = charters.reduce((a, b) => a + b.agencySpread, 0) / charters.length;
  const avgClutch = charters.reduce((a, b) => a + b.clutchWinRate, 0) / charters.length;
  const avgNearMiss = charters.reduce((a, b) => a + b.nearMissLossRate, 0) / charters.length;

  const fullAll4 = mechanicAblation[0];
  const mechChecks: GateCheck[] = mechanicAblation.slice(1).map((m) => {
    const delta = fullAll4.smartWinRate - m.smartWinRate;
    return {
      id: `mech_${m.label.replace(/\s+/g, '_')}`,
      label: `Mechanic adds value: ${m.label.replace(/^no /, '')}`,
      passed: delta >= DESIGN_TARGETS.minMechanicWinDelta,
      actual: pp(delta),
      target: `>= ${pp(DESIGN_TARGETS.minMechanicWinDelta)}`,
    };
  });

  const speciesRates = speciesDrop.map((s) => s.smartWinRate);
  const speciesSpread = Math.max(...speciesRates) - Math.min(...speciesRates);

  const pairRates = duplicatePairs.map((p) => p.smartWinRate);
  const minPairRate = Math.min(...pairRates);
  const pairSpread = Math.max(...pairRates) - minPairRate;

  const boonBaseline = boonIsolation[0].smartWinRate;
  const boonDeltas = boonIsolation.slice(1).map((b) => ({
    label: b.label,
    delta: b.smartWinRate - boonBaseline,
  }));
  const deadBoons = boonDeltas.filter((b) => b.delta < DESIGN_TARGETS.minBoonWinDelta);
  const outlierBoons = boonDeltas.filter((b) => b.delta > DESIGN_TARGETS.maxBoonWinDelta);

  const gates: GateCheck[] = [
    {
      id: 'smart_win_rate',
      label: 'Charter smart-policy win rate',
      passed:
        avgSmartWin >= DESIGN_TARGETS.smartWinRateMin &&
        avgSmartWin <= DESIGN_TARGETS.smartWinRateMax,
      actual: pct(avgSmartWin),
      target: `${pct(DESIGN_TARGETS.smartWinRateMin)}–${pct(DESIGN_TARGETS.smartWinRateMax)}`,
    },
    {
      id: 'agency_spread',
      label: 'Agency spread (best − worst policy)',
      passed: avgAgency >= DESIGN_TARGETS.minAgencySpread,
      actual: pct(avgAgency),
      target: `>= ${pct(DESIGN_TARGETS.minAgencySpread)}`,
    },
    {
      id: 'charter_parity',
      label: 'Charter win-rate spread',
      passed: charterSpread <= DESIGN_TARGETS.maxCharterSpread,
      actual: pct(charterSpread),
      target: `<= ${pct(DESIGN_TARGETS.maxCharterSpread)}`,
    },
    {
      id: 'clutch_wins',
      label: 'Clutch win rate (<= 3 HP)',
      passed: avgClutch >= DESIGN_TARGETS.minClutchWinRate,
      actual: pct(avgClutch),
      target: `>= ${pct(DESIGN_TARGETS.minClutchWinRate)}`,
    },
    {
      id: 'near_miss_losses',
      label: 'Near-miss loss rate (Day 7+)',
      passed: avgNearMiss >= DESIGN_TARGETS.minNearMissLossRate,
      actual: pct(avgNearMiss),
      target: `>= ${pct(DESIGN_TARGETS.minNearMissLossRate)}`,
    },
    ...mechChecks,
    {
      id: 'species_parity',
      label: 'Drop-1 species parity spread',
      passed: speciesSpread <= DESIGN_TARGETS.maxSpeciesDropSpread,
      actual: pct(speciesSpread),
      target: `<= ${pct(DESIGN_TARGETS.maxSpeciesDropSpread)}`,
    },
    {
      id: 'locked_pair_viability',
      label: 'Locked 2-species min win rate (2×2)',
      passed: minPairRate >= DESIGN_TARGETS.minPairWinRate,
      actual: pct(minPairRate),
      target: `>= ${pct(DESIGN_TARGETS.minPairWinRate)}`,
    },
    {
      id: 'locked_pair_parity',
      label: 'Locked 2-species spread (2×2)',
      passed: pairSpread <= DESIGN_TARGETS.maxPairSpread,
      actual: pct(pairSpread),
      target: `<= ${pct(DESIGN_TARGETS.maxPairSpread)}`,
    },
    {
      id: 'boon_dead_weight',
      label: 'No dead-weight boons (< +5pp)',
      passed: deadBoons.length === 0,
      actual: deadBoons.length === 0 ? 'none' : deadBoons.map((b) => `${b.label}(${pp(b.delta)})`).join(', '),
      target: '0 boons',
    },
    {
      id: 'boon_outliers',
      label: 'No runaway boons (> +20pp)',
      passed: outlierBoons.length === 0,
      actual: outlierBoons.length === 0 ? 'none' : outlierBoons.map((b) => `${b.label}(${pp(b.delta)})`).join(', '),
      target: '0 boons',
    },
  ];

  return {
    seedsPerCell,
    baseSeed,
    charters,
    rosterModes,
    mechanicAblation,
    speciesDrop,
    duplicatePairs,
    boonIsolation,
    gates,
  };
}

export function formatTable(title: string, rows: GroupMetrics[]): string {
  const lines = [`\n=== ${title} ===`];
  lines.push('Label                      | Win%  | Smart | GL  BE  TD  RD  | Sprd | Lit  | Cl% | NM% | I/H/S');
  lines.push('---------------------------+-------+-------+-----------------+------+------+-----+-----+------');
  for (const r of rows) {
    const p = r.byPolicy;
    const g = (v: number) => `${Math.round(v * 100)}`.padStart(3);
    lines.push(
      `${r.label.padEnd(26)} | ${pct(r.winRate).padStart(5)} | ${pct(r.smartWinRate).padStart(5)} | ${g(p.greedy_lantern)} ${g(p.berry_economy)} ${g(p.tower_defense)} ${g(p.random)} | ${pct(r.agencySpread).padStart(4)} | ${r.avgLitLandmarks.toFixed(2)} | ${Math.round(r.clutchWinRate * 100).toString().padStart(2)}% | ${Math.round(r.nearMissLossRate * 100).toString().padStart(2)}% | ${r.illuminationWins}/${r.harvestWins}/${r.hearthkeeperWins}`,
    );
  }
  return lines.join('\n');
}

export function formatDesignMetricsReport(report: DesignMetricsReport): string {
  const boonBase = report.boonIsolation[0]?.smartWinRate ?? 0;
  const boonLines = [
    `\n=== Boon Isolation (all4, no Dawn boons, baseline smart=${pct(boonBase)}) ===`,
    ...report.boonIsolation.slice(1).map((b) => {
      const delta = b.smartWinRate - boonBase;
      const flag =
        delta > DESIGN_TARGETS.maxBoonWinDelta
          ? '  [OUTLIER]'
          : delta < DESIGN_TARGETS.minBoonWinDelta
            ? '  [WEAK]'
            : '';
      return `  ${b.label.padEnd(20)} smart=${pct(b.smartWinRate).padStart(5)} (${pp(delta).padStart(7)})  I/H/S=${b.illuminationWins}/${b.harvestWins}/${b.hearthkeeperWins}${flag}`;
    }),
  ].join('\n');

  const gateLines = [
    '\n=== Regression Gates ===',
    ...report.gates.map(
      (g) => `  [${g.passed ? 'PASS' : 'FAIL'}] ${g.label.padEnd(38)} actual=${g.actual.padEnd(28)} target=${g.target}`,
    ),
    `\nPassed ${report.gates.filter((g) => g.passed).length}/${report.gates.length} gates.`,
  ].join('\n');

  return [
    `Hearthlight Design Metrics (seedsPerCell=${report.seedsPerCell}, baseSeed=${report.baseSeed})`,
    formatTable('Live Charters', report.charters),
    formatTable('Roster Modes (paired, no boon, no bias)', report.rosterModes),
    formatTable('Mechanic Ablation (all4)', report.mechanicAblation),
    formatTable('Drop-1 Species Parity', report.speciesDrop),
    formatTable('Locked 2-Species (2x2 duplicates)', report.duplicatePairs),
    boonLines,
    gateLines,
  ].join('\n');
}
