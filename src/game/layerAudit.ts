import { ALL_CHARTER_IDS, ALL_PACT_IDS, CHARTER_SPECS, DECK_WEIGHTS } from './constants';
import {
  ALL_METRIC_POLICIES,
  SMART_POLICIES,
  formatTable,
  pct,
  pp,
  runMetricSim,
  summarize,
  type GroupMetrics,
  type MetricPolicy,
  type MetricRunConfig,
  type MetricRunResult,
} from './designMetrics';
import { generateMap } from './mapGen';
import type { CardTileKind, LandmarkKind, MapArchetype } from './types';

const ALL_CARDS = Object.keys(DECK_WEIGHTS) as CardTileKind[];
const ALL_ARCHETYPES: MapArchetype[] = [
  'winding_creek',
  'forked_delta',
  'highland_ridge',
  'corner_refuge',
  'twin_bridges',
  'open_clearing',
];
const ALL_LANDMARKS: LandmarkKind[] = [
  'abandoned_watermill',
  'ancient_hollow_oak',
  'wild_blackberry_thicket',
  'sunken_bell_shrine',
  'old_apiary',
];

function findSeedsPerArchetype(targetPerArchetype: number, startSeed = 10000): Record<MapArchetype, number[]> {
  const buckets: Record<MapArchetype, number[]> = {
    winding_creek: [],
    forked_delta: [],
    highland_ridge: [],
    corner_refuge: [],
    twin_bridges: [],
    open_clearing: [],
  };
  let seed = startSeed;
  while (ALL_ARCHETYPES.some((a) => buckets[a].length < targetPerArchetype) && seed < startSeed + 10000) {
    const map = generateMap(seed);
    if (buckets[map.mapArchetype].length < targetPerArchetype) {
      buckets[map.mapArchetype].push(seed);
    }
    seed += 13;
  }
  return buckets;
}

export function runSystemLayerAudit(options?: { seedsPerCell?: number; baseSeed?: number }): string {
  const seedsPerCell = options?.seedsPerCell ?? 14;
  const baseSeed = options?.baseSeed ?? 61000;
  const seeds = Array.from({ length: seedsPerCell }, (_, i) => baseSeed + i * 7919);

  const runGroup = (
    label: string,
    builder: (seed: number, policy: MetricPolicy) => MetricRunConfig,
    policies: MetricPolicy[] = ALL_METRIC_POLICIES,
    seedList: number[] = seeds,
  ): { metrics: GroupMetrics; runs: MetricRunResult[] } => {
    const runs: MetricRunResult[] = [];
    for (const seed of seedList) {
      for (const policy of policies) {
        runs.push(runMetricSim(builder(seed, policy)));
      }
    }
    return { metrics: summarize(label, runs), runs };
  };

  // 1. Live Charter Charm Lift (each 2x2 charter WITH vs WITHOUT its starting Charm)
  const charmLiftRows: string[] = [
    '\n=== 1. Charter Starting Charm Lift (real 2x2 roster, Dawn boons ON) ===',
    'Charter        | NoCharm | WithCharm | Delta   | I/H/S (no → with)    | Clutch',
    '---------------+---------+-----------+---------+----------------------+-------',
  ];
  for (const charterId of ALL_CHARTER_IDS) {
    const noCharm = runGroup(`${charterId}_none`, (seed, policy) => ({
      seed, policy, charterId, startingBoon: null,
    }), SMART_POLICIES).metrics;
    const withCharm = runGroup(`${charterId}_full`, (seed, policy) => ({
      seed, policy, charterId,
    }), SMART_POLICIES).metrics;
    const delta = withCharm.smartWinRate - noCharm.smartWinRate;
    const spec = CHARTER_SPECS[charterId];
    charmLiftRows.push(
      `${spec.name.padEnd(14)} | ${pct(noCharm.smartWinRate).padStart(7)} | ${pct(withCharm.smartWinRate).padStart(9)} | ${pp(delta).padStart(7)} | ${`${noCharm.illuminationWins}/${noCharm.harvestWins}/${noCharm.hearthkeeperWins}`.padEnd(8)} → ${`${withCharm.illuminationWins}/${withCharm.harvestWins}/${withCharm.hearthkeeperWins}`.padEnd(9)} | ${Math.round(noCharm.clutchWinRate * 100)}% → ${Math.round(withCharm.clutchWinRate * 100)}%`,
    );
  }

  // 2. Full Feature-Layer Ablation (on balanced baseline: 2x badger + 2x hare, no charm, 12 berries)
  const basePair = (seed: number, policy: MetricPolicy, overrides?: Partial<MetricRunConfig>): MetricRunConfig => ({
    seed,
    policy,
    customSquads: ['badger', 'badger', 'hare', 'hare'],
    startingBoon: null,
    startingBerries: 12,
    ...overrides,
  });

  const fullLayer = runGroup('FULL baseline', (seed, policy) => basePair(seed, policy));
  const layerGroups: Array<{ group: GroupMetrics; note: string }> = [
    { group: fullLayer.metrics, note: 'reference' },
    { group: runGroup('no repair/relight', (s, p) => basePair(s, p, { allowRepair: false })).metrics, note: 'economy sink' },
    { group: runGroup('no feast offering', (s, p) => basePair(s, p, { allowFeast: false })).metrics, note: 'victory path' },
    { group: runGroup('no fog weather', (s, p) => basePair(s, p, { allowFog: false })).metrics, note: 'weather layer' },
    { group: runGroup('no upgrades', (s, p) => basePair(s, p, { allowUpgrades: false })).metrics, note: 'progression' },
    { group: runGroup('no abilities', (s, p) => basePair(s, p, { allowAbilities: false })).metrics, note: 'micro layer' },
    { group: runGroup('no dawn boons', (s, p) => basePair(s, p, { dawnBoons: false })).metrics, note: 'roguelite layer' },
    { group: runGroup('WITH reroll enabled', (s, p) => basePair(s, p, { allowReroll: true })).metrics, note: 'optional sink' },
  ];

  const layerDeltaLines = [
    '\n=== 2. Feature-Layer Delta vs FULL (2x badger + 2x hare, no charm) ===',
    'Layer                  | Smart | Delta vs FULL | Agency | Cl% | NM% | I/H/S',
    '-----------------------+-------+---------------+--------+-----+-----+------',
    ...layerGroups.map(({ group }) => {
      const d = group.smartWinRate - fullLayer.metrics.smartWinRate;
      const tag = group.label === 'FULL baseline' ? '    ref' : pp(d).padStart(7);
      return `${group.label.padEnd(22)} | ${pct(group.smartWinRate).padStart(5)} | ${tag.padEnd(13)} | ${pct(group.agencySpread).padStart(6)} | ${Math.round(group.clutchWinRate * 100).toString().padStart(2)}% | ${Math.round(group.nearMissLossRate * 100).toString().padStart(2)}% | ${group.illuminationWins}/${group.harvestWins}/${group.hearthkeeperWins}`;
    }),
  ];

  // 3. Card Ban-1 Ablation (does every card type earn its deck slot?)
  const avgPlaced = (runs: MetricRunResult[], card: CardTileKind): number =>
    runs.reduce((s, r) => s + r.cardsPlaced[card], 0) / (runs.length || 1);

  const cardRows: string[] = [
    '\n=== 3. Card Ban-1 Ablation (2x badger + 2x hare, no charm) ===',
    'Card banned            | Smart | Delta vs FULL | AvgPlaced(FULL) | Agency | I/H/S',
    '-----------------------+-------+---------------+-----------------+--------+------',
  ];
  for (const card of ALL_CARDS) {
    const banned = runGroup(`ban ${card}`, (s, p) => basePair(s, p, { bannedCards: [card] })).metrics;
    const delta = banned.smartWinRate - fullLayer.metrics.smartWinRate;
    const flag = Math.abs(delta) < 0.03 ? '  [LOW IMPACT]' : delta > 0.06 ? '  [HURTS DECK]' : '';
    cardRows.push(
      `${card.padEnd(22)} | ${pct(banned.smartWinRate).padStart(5)} | ${pp(delta).padStart(7)}       | ${avgPlaced(fullLayer.runs, card).toFixed(2).padStart(15)} | ${pct(banned.agencySpread).padStart(6)} | ${banned.illuminationWins}/${banned.harvestWins}/${banned.hearthkeeperWins}${flag}`,
    );
  }

  // 4. Map Archetype Parity (equal stratified seeds per archetype!)
  const archSeeds = findSeedsPerArchetype(seedsPerCell);
  const archGroups: GroupMetrics[] = ALL_ARCHETYPES.map((arch) =>
    runGroup(arch, (s, p) => basePair(s, p), ALL_METRIC_POLICIES, archSeeds[arch]).metrics,
  );

  // 5. Landmark Presence (across the stratified map seeds!)
  const allArchSeedList = ALL_ARCHETYPES.flatMap((a) => archSeeds[a]);
  const lmRows: string[] = [
    '\n=== 5. Landmark Presence Impact (stratified across all 4 maps) ===',
    'Landmark                  | With% (n)    | Without% (n) | Delta',
    '--------------------------+--------------+--------------+--------',
  ];
  const lmRuns: Array<{ win: boolean; has: Set<LandmarkKind> }> = [];
  for (const seed of allArchSeedList) {
    const map = generateMap(seed);
    const has = new Set(map.landmarks.map((l) => l.landmarkId));
    for (const p of SMART_POLICIES) {
      const res = runMetricSim(basePair(seed, p));
      lmRuns.push({ win: res.win, has });
    }
  }
  for (const kind of ALL_LANDMARKS) {
    const w = lmRuns.filter((r) => r.has.has(kind));
    const wo = lmRuns.filter((r) => !r.has.has(kind));
    const wr = w.length ? w.filter((r) => r.win).length / w.length : 0;
    const wor = wo.length ? wo.filter((r) => r.win).length / wo.length : 0;
    lmRows.push(
      `${kind.padEnd(25)} | ${pct(wr).padStart(5)} (${String(w.length).padStart(3)})  | ${pct(wor).padStart(5)} (${String(wo.length).padStart(3)})  | ${pp(wr - wor).padStart(7)}`,
    );
  }

  // 6. Pact / Challenge Impact (each solo vs no-pact baseline)
  const pactGroups: GroupMetrics[] = [
    fullLayer.metrics,
    ...ALL_PACT_IDS.map((pact) =>
      runGroup(`pact: ${pact}`, (s, p) => basePair(s, p, { pacts: [pact] })).metrics,
    ),
  ];

  return [
    `Hearthlight Full System Layer Audit (seedsPerCell=${seedsPerCell}, baseSeed=${baseSeed})`,
    charmLiftRows.join('\n'),
    layerDeltaLines.join('\n'),
    cardRows.join('\n'),
    formatTable('4. Map Archetype Parity (equal seeds per map)', archGroups),
    lmRows.join('\n'),
    formatTable('6. Pact / Challenge Difficulty Impact (solo vs FULL)', pactGroups),
  ].join('\n');
}
