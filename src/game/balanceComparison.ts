import { actionEntropy, OPENING_PRIORITY_DAYS, runHolisticScenario, type HolisticRun } from './holisticMetrics';
import { CHARTER_SPECS, SPECIAL_CARD_IDS, sameTile } from './constants';
import type { SquadSpecies } from './types';
import type { ComparisonPlan } from './comparisonPlan';

interface PairedRun {
  seedSet: string;
  baseline: HolisticRun;
  candidate: HolisticRun;
}

const mean = (values: number[]) => values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
const rate = (count: number, total: number) => total ? count / total : null;
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

function percentile(values: number[], fraction: number) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length ? sorted[Math.ceil(fraction * sorted.length) - 1] : null;
}

export function summarizeBalanceRuns(runs: HolisticRun[]) {
  const days = runs.flatMap(run => run.days);
  const midgame = days.filter(day => day.day >= 4 && day.day <= 7);
  const midgameNights = midgame.flatMap(day => day.nightOutcome ? [{ ...day.nightOutcome, hearthBeforeNight: day.hearthBeforeNight }] : []);
  const daySeven = midgame.filter(day => day.day === 7);
  const nights = days.flatMap(day => day.nightOutcome ? [day.nightOutcome.activity] : []);
  const towerDays = sum(days.map(day => day.towersAtDusk.acorn + day.towersAtDusk.hive));
  const nightTowers = sum(days.filter(day => day.nightOutcome).map(day => day.towersAtDusk.acorn + day.towersAtDusk.hive));
  const towerActivity = nights.flatMap(night => Object.values(night.towers));
  const litTowerTime = sum(towerActivity.map(tower => tower.litSeconds));
  const cashAtDusk = days.filter(day => day.nightOutcome && day.endBerries > 0);
  const squads: SquadSpecies[] = ['badger', 'hare', 'otter', 'squirrel'];
  const wins = runs.filter(run => run.result.win);
  const losses = runs.filter(run => !run.result.win && run.endPhase === 'GAME_OVER');
  const clutchWins = wins.filter(run => run.result.hearthHp !== null && run.result.hearthHp <= 3).length;
  const nearMissLosses = losses.filter(run => run.result.endDay >= 7).length;
  const earlyLosses = losses.filter(run => run.result.endDay <= 3).length;
  const bruisedEarlyRuns = runs.filter(run => run.days.some(day => day.day <= 6 && day.nightOutcome && day.nightOutcome.hearthHp < day.hearthBeforeNight));
  const recoveredRuns = bruisedEarlyRuns.filter(run => run.result.endDay >= 8 || run.result.win).length;
  const decisions = sum(days.map(day => day.decisionPoints));
  const cardKinds = Object.keys(runs[0].result.cardsPlacedByKind) as (keyof HolisticRun['result']['cardsPlacedByKind'])[];
  const cardPlays = Object.fromEntries(cardKinds.map(kind => [
    kind, runs.reduce((total, run) => total + run.result.cardsPlacedByKind[kind], 0),
  ]));
  const openings = new Map<string, Set<string>>();
  const mapWinningStrategies = new Map<string, Set<string>>();
  for (const run of wins) {
    if (run.strategy === 'random') continue;
    const { seed, charterId, seasonTheme } = run.result;
    const key = `${seed}/${charterId}/${seasonTheme}`;
    const signatures = openings.get(key) ?? new Set();
    signatures.add(run.days.slice(0, 3).flatMap(day => day.chosenKinds).sort().join(','));
    openings.set(key, signatures);
    const strats = mapWinningStrategies.get(key) ?? new Set();
    strats.add(run.strategy);
    mapWinningStrategies.set(key, strats);
  }
  const byStrategy = new Map<string, { wins: number; runs: number }>();
  for (const run of runs) {
    const entry = byStrategy.get(run.strategy) ?? { wins: 0, runs: 0 };
    entry.runs++;
    if (run.result.win) entry.wins++;
    byStrategy.set(run.strategy, entry);
  }
  const nonRandomRates = [...byStrategy.entries()].filter(([name]) => name !== 'random').map(([, v]) => v.wins / v.runs);
  const staticRates = [...byStrategy.entries()].filter(([name]) => name !== 'random' && name !== 'adaptive').map(([, v]) => v.wins / v.runs);
  const adaptiveEntry = byStrategy.get('adaptive');
  const adaptiveWinRate = adaptiveEntry ? adaptiveEntry.wins / adaptiveEntry.runs : null;
  const bestStaticWinRate = staticRates.length ? Math.max(...staticRates) : null;
  const adaptationLift = adaptiveWinRate !== null && bestStaticWinRate !== null ? adaptiveWinRate - bestStaticWinRate : null;
  const randomEntry = byStrategy.get('random');
  const randomWinRate = randomEntry ? randomEntry.wins / randomEntry.runs : null;
  const bestSmartWinRate = nonRandomRates.length ? Math.max(...nonRandomRates) : null;
  const agencySpread = bestSmartWinRate !== null && randomWinRate !== null ? bestSmartWinRate - randomWinRate : null;
  const activeStrategies = nonRandomRates.filter(r => r > 0).length;
  // Draft health: Shannon entropy, HHI, and Bayesian-shrunk win-rate delta per special card.
  const baseWinRate = runs.length ? wins.length / runs.length : 0;
  const priorWeight = 50;
  const pickCounts = SPECIAL_CARD_IDS.map(id => runs.filter(run => run.specialChoices.includes(id)).length);
  const totalPicks = sum(pickCounts);
  const draftShares = totalPicks > 0 ? pickCounts.map(c => c / totalPicks) : [];
  const draftEntropy = draftShares.length ? -draftShares.filter(s => s > 0).reduce((acc, s) => acc + s * Math.log2(s), 0) : 0;
  const draftHhi = draftShares.length ? sum(draftShares.map(s => s * s)) : 0;
  const playCounts = SPECIAL_CARD_IDS.map(id => days.reduce((s, d) => s + d.specialPlayed.filter(c => c === id).length, 0));
  const sortedPlays = [...playCounts].filter(n => n > 0).sort((a, b) => a - b);
  const medianPlays = sortedPlays.length ? sortedPlays[Math.floor(sortedPlays.length / 2)] : 0;
  // Best-strategy switch rate across active run modifiers.
  const modLeads = new Map<string, string>();
  const modRates = new Map<string, Map<string, { w: number; n: number }>>();
  for (const run of runs) {
    if (!run.runModifier || run.strategy === 'random' || run.strategy === 'adaptive') continue;
    const sm = modRates.get(run.runModifier) ?? new Map();
    const cur = sm.get(run.strategy) ?? { w: 0, n: 0 };
    cur.n++; if (run.result.win) cur.w++;
    sm.set(run.strategy, cur);
    modRates.set(run.runModifier, sm);
  }
  for (const [mod, sm] of modRates) {
    const best = [...sm.entries()].sort((a, b) => (b[1].w / b[1].n) - (a[1].w / a[1].n))[0];
    if (best) modLeads.set(mod, best[0]);
  }
  const distinctModWinners = new Set(modLeads.values()).size;
  const byCharter = new Map<string, { wins: number; runs: number }>();
  for (const run of runs) {
    const entry = byCharter.get(run.charterId) ?? { wins: 0, runs: 0 };
    entry.runs++;
    if (run.result.win) entry.wins++;
    byCharter.set(run.charterId, entry);
  }
  const charterRates = [...byCharter.values()].map(v => v.wins / v.runs);
  const charterSpread = charterRates.length >= 2 ? Math.max(...charterRates) - Math.min(...charterRates) : null;
  const byMap = new Map<string, { wins: number; runs: number }>();
  for (const run of runs) {
    const key = run.result.mapArchetype;
    const entry = byMap.get(key) ?? { wins: 0, runs: 0 };
    entry.runs++;
    if (run.result.win) entry.wins++;
    byMap.set(key, entry);
  }
  const mapRates = [...byMap.values()].map(v => v.wins / v.runs);
  const mapSpread = mapRates.length >= 2 ? Math.max(...mapRates) - Math.min(...mapRates) : null;
  return {
    runs: runs.length,
    wins: wins.length,
    winRate: wins.length / runs.length,
    clutchWinRate: rate(clutchWins, wins.length),
    nearMissLossRate: rate(nearMissLosses, losses.length),
    earlyLossRate: rate(earlyLosses, losses.length),
    recoveryRate: rate(recoveredRuns, bruisedEarlyRuns.length),
    agencySpread,
    adaptationLift,
    draftEntropy,
    draftHhi,
    distinctModWinners,
    medianSpecialPlays: medianPlays,
    activeStrategies,
    charterSpread,
    mapSpread,
    meanWinningStrategiesPerMap: mean([...mapWinningStrategies.values()].map(s => s.size)),
    winsByPath: {
      illumination: wins.filter(run => run.result.victoryPath === 'illumination').length,
      harvest: wins.filter(run => run.result.victoryPath === 'harvest').length,
      hearthkeeper: wins.filter(run => run.result.victoryPath === 'hearthkeeper').length,
    },
    unfinished: runs.filter(run => !['VICTORY', 'GAME_OVER'].includes(run.endPhase)).length,
    endDay: mean(runs.map(run => run.result.endDay)),
    hearthHp: mean(runs.map(run => run.result.hearthHp)),
    dawnBerries: mean(days.map(day => day.startBerries)),
    duskBerries: mean(days.map(day => day.endBerries)),
    duskBerriesP90: percentile(days.map(day => day.endBerries), 0.9),
    endBankP90: percentile(runs.map(run => run.endBerries), 0.9),
    grossIncomePerDay: rate(sum(runs.map(run => run.dawnYield)), days.length),
    litPatchIncomePerDay: rate(sum(runs.map(run => run.litPatchYield)), days.length),
    buildsPerDay: mean(days.map(day => day.builds)),
    buildingUpgradesPerDay: mean(days.map(day => day.buildingUpgrades)),
    placementSpend: sum(days.map(day => day.spendBuild)),
    buildingUpgradeSpend: sum(days.map(day => day.spendBuildingUpgrade)),
    unspentWithoutUsefulPurchaseRate: rate(cashAtDusk.filter(day => !day.duskUsefulKinds.length).length, cashAtDusk.length),
    duskDaysWithCash: cashAtDusk.length,
    towersPerDusk: rate(towerDays, days.length),
    acornTowerShare: rate(sum(days.map(day => day.towersAtDusk.acorn)), towerDays),
    upgradedTowerShare: rate(sum(days.map(day => day.towersAtDusk.upgraded)), towerDays),
    hearthTowerShare: rate(sum(days.map(day => day.towersAtDusk.nearHearth)), towerDays),
    meanTowerHearthDistance: rate(sum(days.map(day => day.towersAtDusk.totalHearthDistance)), towerDays),
    idleTowerRate: rate(nightTowers - sum(towerActivity.map(tower => tower.active)), nightTowers),
    darkTowerTimeRate: rate(sum(towerActivity.map(tower => tower.darkSeconds)),
      litTowerTime + sum(towerActivity.map(tower => tower.darkSeconds))),
    crewedLitTowerTimeRate: rate(sum(towerActivity.map(tower => tower.crewedLitSeconds)), litTowerTime),
    repairSpend: sum(days.map(day => day.spendRepair)),
    lightOrHearthRepairSpend: sum(days.map(day => day.repairResults.berriesForLightOrHearth)),
    repairedPosts: sum(days.map(day => day.repairResults.postsRelit)),
    towersPoweredByRepairs: sum(days.map(day => day.repairResults.towersPowered)),
    postsSnuffed: sum(nights.map(night => night.postsSnuffed)),
    hareRelights: { manual: sum(nights.map(night => night.hareRelights.manual)), auto: sum(nights.map(night => night.hareRelights.auto)) },
    squadCasts: squads.map(species => ({
      species,
      reservedNights: nights.filter(night => night.reserved.includes(species)).length,
      manual: sum(nights.map(night => night.casts.manual[species] ?? 0)),
      auto: sum(nights.map(night => night.casts.auto[species] ?? 0)),
    })),
    runsReachingDayFour: days.filter(day => day.day === 4).length,
    openingDawnBerries: mean(days.filter(day => day.day <= OPENING_PRIORITY_DAYS).flatMap(day => day.nightOutcome?.dawnBerries ?? [])),
    openingPriorityDays: days.filter(day => day.openingPriorityPlayed).length,
    armorPlays: days.filter(day => day.squadUpgradePlayed === 'armor').length,
    attackPlays: days.filter(day => day.squadUpgradePlayed === 'attack').length,
    daySevenRuns: daySeven.length,
    daySevenPlacements: mean(daySeven.map(day => day.boardPlacements)),
    daySevenDuskBerries: mean(daySeven.map(day => day.endBerries)),
    midgameTradeoffDays: rate(midgame.filter(day => day.trainingTradeoffPoints > 0).length, midgame.length),
    midgameHearthHitNights: rate(midgameNights.filter(night => night.hearthHp < night.hearthBeforeNight).length, midgameNights.length),
    midgameLowHearthNights: rate(midgameNights.filter(night => night.hearthHp <= night.hearthMaxHp * 0.3).length, midgameNights.length),
    trainingPerDay: mean(days.map(day => day.trainings)),
    repairsPerDay: mean(days.map(day => day.repairs)),
    feastsPerDay: mean(days.map(day => day.feasts)),
    zeroActionDays: days.filter(day => !day.chosenKinds.length).length,
    multiOptionRate: rate(sum(days.map(day => day.choicePoints)), decisions),
    buildTrainingAvailableRate: rate(sum(days.map(day => day.buildTrainPoints)), decisions),
    tradeoffTrainingChosen: sum(days.map(day => day.trainingTradeoffChosenTrain)),
    tradeoffBuildingChosen: sum(days.map(day => day.trainingTradeoffChosenBuild)),
    tradeoffDays: rate(days.filter(day => day.trainingTradeoffPoints > 0).length, days.length),
    earlyTradeoffDays: rate(days.filter(day => day.day <= 3 && day.trainingTradeoffPoints > 0).length, days.filter(day => day.day <= 3).length),
    repairShortfall: rate(days.filter(day => day.repairUnaffordable).length, days.filter(day => day.repairNeeded).length),
    repeatedRepairDays: days.filter(day => day.repairs > 1).length,
    playedDays: days.length,
    distinctWinningOpeningMaps: [...openings.values()].filter(signatures => signatures.size >= 2).length,
    cardPlays,
    effectiveBuildingKinds: actionEntropy(Object.values(cardPlays)).effectiveKinds,
    distinctSpecialPicks: SPECIAL_CARD_IDS.filter(id => runs.some(run => run.specialChoices.includes(id))).length,
    totalSpecialPlays: days.reduce((sum, day) => sum + day.specialPlayed.length, 0),
    topWinningStrategies: (() => {
      const winners = new Map<string, Set<string>>();
      for (const run of wins) {
        if (run.strategy === 'random') continue;
        const key = `${run.result.seed}/${run.result.charterId}`;
        const set = winners.get(key) ?? new Set<string>();
        set.add(run.strategy);
        winners.set(key, set);
      }
      return winners.size;
    })(),
    specials: Object.fromEntries(SPECIAL_CARD_IDS.map(id => {
      const withCard = runs.filter(run => run.specialChoices.includes(id));
      const cardWins = withCard.filter(run => run.result.win).length;
      const shrunkWr = (cardWins + baseWinRate * priorWeight) / (withCard.length + priorWeight);
      const played = days.reduce((sum, day) => sum + day.specialPlayed.filter(card => card === id).length, 0);
      return [id, {
        picked: withCard.length,
        pickShare: totalPicks > 0 ? withCard.length / totalPicks : 0,
        shrunkDelta: shrunkWr - baseWinRate,
        drawn: days.reduce((sum, day) => sum + day.specialDrawn.filter(card => card === id).length, 0),
        played,
        autoPickFlag: medianPlays > 0 && played > medianPlays * 2.5,
      }];
    })),
    synergyLifts: (() => {
      const mods = [...new Set(runs.flatMap(run => run.runModifier ? [run.runModifier] : []))];
      const out: { pair: string; n: number; lift: number }[] = [];
      if (baseWinRate <= 0) return out;
      for (const mod of mods) {
        const mRuns = runs.filter(r => r.runModifier === mod);
        const pM = mRuns.length ? mRuns.filter(r => r.result.win).length / mRuns.length : 0;
        for (const id of SPECIAL_CARD_IDS) {
          const cRuns = runs.filter(r => r.specialChoices.includes(id));
          const pC = cRuns.length ? cRuns.filter(r => r.result.win).length / cRuns.length : 0;
          const both = mRuns.filter(r => r.specialChoices.includes(id));
          if (both.length < 10 || pM <= 0 || pC <= 0) continue;
          const pBoth = both.filter(r => r.result.win).length / both.length;
          out.push({ pair: `${mod} + ${id}`, n: both.length, lift: (pBoth * baseWinRate) / (pM * pC) });
        }
      }
      return out.sort((a, b) => b.lift - a.lift);
    })(),
  };
}

function compare(pairs: PairedRun[]) {
  const matchedDaySeven = pairs.flatMap(pair => {
    const baseline = pair.baseline.days.find(day => day.day === 7);
    const candidate = pair.candidate.days.find(day => day.day === 7);
    return baseline && candidate ? [{ baseline, candidate }] : [];
  });
  const changedTowerSites = matchedDaySeven.map(({ baseline, candidate }) => {
    const oldSites = baseline.towersAtDusk.positions;
    const newSites = candidate.towersAtDusk.positions;
    return {
      added: newSites.filter(pos => !oldSites.some(site => sameTile(site, pos))).length,
      removed: oldSites.filter(pos => !newSites.some(site => sameTile(site, pos))).length,
    };
  });
  return {
    matchedDaySevenRuns: matchedDaySeven.length,
    matchedDaySevenPlacementDelta: mean(matchedDaySeven.map(pair => pair.candidate.boardPlacements - pair.baseline.boardPlacements)),
    matchedDaySevenAddedTowerSites: mean(changedTowerSites.map(change => change.added)),
    matchedDaySevenRemovedTowerSites: mean(changedTowerSites.map(change => change.removed)),
    baseline: summarizeBalanceRuns(pairs.map(pair => pair.baseline)),
    candidate: summarizeBalanceRuns(pairs.map(pair => pair.candidate)),
    winsGained: pairs.filter(pair => !pair.baseline.result.win && pair.candidate.result.win).length,
    winsLost: pairs.filter(pair => pair.baseline.result.win && !pair.candidate.result.win).length,
  };
}

function groupPairs(pairs: PairedRun[], key: (pair: PairedRun) => string) {
  const groups = new Map<string, PairedRun[]>();
  for (const pair of pairs) {
    const label = key(pair);
    const group = groups.get(label) ?? [];
    group.push(pair);
    groups.set(label, group);
  }
  return [...groups].map(([name, group]) => ({ name, ...compare(group) }));
}

function compareNightThreats(pairs: PairedRun[]) {
  const nights = pairs.flatMap(pair => pair.baseline.days.flatMap(baseline => {
    if (baseline.day < 3 || !baseline.waveArchetype || !baseline.nightOutcome) return [];
    const candidate = pair.candidate.days.find(day => day.day === baseline.day);
    if (candidate?.waveArchetype !== baseline.waveArchetype || !candidate.nightOutcome) return [];
    return [{
      archetype: baseline.waveArchetype,
      baseline: { ...baseline.nightOutcome, hearthHit: baseline.nightOutcome.hearthHp < baseline.hearthBeforeNight },
      candidate: { ...candidate.nightOutcome, hearthHit: candidate.nightOutcome.hearthHp < candidate.hearthBeforeNight },
    }];
  }));
  return [...new Set(nights.map(night => night.archetype))].sort().map(archetype => {
    const group = nights.filter(night => night.archetype === archetype);
    const summarizeSide = (profile: 'baseline' | 'candidate') => ({
      hearthHitRate: mean(group.map(night => Number(night[profile].hearthHit))),
      damagedPatches: mean(group.map(night => night[profile].damagedPatches)),
      snuffedLanterns: mean(group.map(night => night[profile].snuffedLanterns)),
      acorns: mean(group.map(night => night[profile].activity.towers.squirrel_belfry.attacks)),
      stings: mean(group.map(night => night[profile].activity.towers.bee_hive.attacks)),
      hareRelights: mean(group.map(night => night[profile].activity.hareRelights.auto + night[profile].activity.hareRelights.manual)),
      dawnBerries: mean(group.flatMap(night => {
        const { baseline, candidate } = night;
        return baseline.dawnBerries === null || candidate.dawnBerries === null ? [] : [night[profile].dawnBerries!];
      })),
    });
    return { archetype, nights: group.length, baseline: summarizeSide('baseline'), candidate: summarizeSide('candidate') };
  });
}

export function integrityIssues(run: HolisticRun, profile: string): string[] {
  const label = `${profile} · seed ${run.seed} · ${run.charterId} · ${run.result.seasonTheme} · ${run.strategy}`;
  const issues = [];
  if (!['VICTORY', 'GAME_OVER'].includes(run.endPhase)) issues.push(`${label} · stopped in ${run.endPhase}`);
  for (const day of run.days) {
    const spent = day.spendBuild + day.spendBuildingUpgrade + day.spendTrain + day.spendRepair + day.spendFeast;
    if (day.endBerries < 0 || day.startBerries - day.endBerries !== spent) issues.push(`${label} · day ${day.day} berry accounting failed`);
    if (day.deck && day.deck.drawn !== day.deck.used + day.deck.left) issues.push(`${label} · day ${day.day} card accounting failed`);
  }
  if (sum(Object.values(run.result.cardsPlacedByKind)) !== sum(run.days.map(day => day.builds))) {
    issues.push(`${label} · placement accounting failed`);
  }
  return issues;
}

export function runBalanceComparison(plan: ComparisonPlan, onSeedSet?: (name: string, pairs: number) => void) {
  const pairs: PairedRun[] = [];
  const failures: string[] = [];
  const botSettings = (profile: ComparisonPlan['baseline']) => ({
    towerStartDay: profile.botTowerStartDay ?? 1, openingPriority: profile.botOpeningPriority,
    preferStaffedTowerUpgrades: profile.botPreferStaffedTowerUpgrades ?? false,
    preferPatchGuards: profile.botPreferPatchGuards ?? true,
    nightPolicy: profile.botNightPolicy,
  });
  const baselineBot = botSettings(plan.baseline);
  const candidateBot = botSettings(plan.candidate);
  const sameRules = JSON.stringify(plan.baseline.rules) === JSON.stringify(plan.candidate.rules)
    && JSON.stringify(baselineBot) === JSON.stringify(candidateBot);
  for (const set of plan.seedSets) {
    onSeedSet?.(set.name, set.seeds.length * plan.charters.length * plan.seasons.length * plan.strategies.length);
    for (const seed of set.seeds) for (const charterId of plan.charters) {
      for (const seasonTheme of plan.seasons) for (const strategy of plan.strategies) {
        const scenario = { seed, charterId, seasonTheme, strategy };
        const baseline = runHolisticScenario({ ...scenario, berryCardRules: plan.baseline.rules, ...baselineBot });
        const candidate = runHolisticScenario({ ...scenario, berryCardRules: plan.candidate.rules, ...candidateBot });
        failures.push(
          ...integrityIssues(baseline, 'baseline'),
          ...integrityIssues(candidate, 'candidate'),
        );
        if (baseline.result.mapArchetype !== candidate.result.mapArchetype) {
          failures.push(`Mismatched map archetype · seed ${seed} · ${charterId} · ${seasonTheme} · ${strategy}`);
        }
        if (sameRules && JSON.stringify(baseline) !== JSON.stringify(candidate)) {
          failures.push(`Identical rules and bot settings produced different runs · seed ${seed} · ${charterId} · ${seasonTheme} · ${strategy}`);
        }
        pairs.push({ seedSet: set.name, baseline, candidate });
      }
    }
  }
  return {
    schemaVersion: 2,
    plan,
    charterStartingBerries: Object.fromEntries(plan.charters.map(id => [id, CHARTER_SPECS[id].startingBerries])),
    distinctSeeds: plan.seedSets.reduce((sum, set) => sum + set.seeds.length, 0),
    overall: compare(pairs),
    breakdowns: {
      seedSet: groupPairs(pairs, pair => pair.seedSet),
      charter: groupPairs(pairs, pair => pair.baseline.charterId),
      season: groupPairs(pairs, pair => pair.baseline.result.seasonTheme),
      strategy: groupPairs(pairs, pair => pair.baseline.strategy),
      map: groupPairs(pairs, pair => pair.baseline.result.mapArchetype),
      modifier: groupPairs(pairs, pair => pair.candidate.runModifier ?? 'none'),
    },
    nightThreats: compareNightThreats(pairs),
    failures,
    pairs,
  };
}

export type ComparisonReport = ReturnType<typeof runBalanceComparison>;

const cell = (value: string) => value.replaceAll('|', '\\|');
const formatNumber = (value: number | null) => value === null ? '—' : value.toFixed(2);
const formatRate = (value: number | null) => value === null ? '—' : `${(value * 100).toFixed(1)}%`;

export function formatBalanceComparison(report: ComparisonReport): string {
  const { baseline, candidate, winsGained, winsLost } = report.overall;
  const rows = [
    ['Win rate', formatRate(baseline.winRate), formatRate(candidate.winRate)],
    ['Agency spread (best smart − random)', formatRate(baseline.agencySpread), formatRate(candidate.agencySpread)],
    ['Adaptation lift (adaptive − best static)', formatRate(baseline.adaptationLift), formatRate(candidate.adaptationLift)],
    ['Distinct winning-lead strategies across modifiers', baseline.distinctModWinners, candidate.distinctModWinners],
    ['Draft entropy (bits) / HHI', `${formatNumber(baseline.draftEntropy)} / ${formatNumber(baseline.draftHhi)}`, `${formatNumber(candidate.draftEntropy)} / ${formatNumber(candidate.draftHhi)}`],
    ['Active non-random winning strategies', baseline.activeStrategies, candidate.activeStrategies],
    ['Charter win-rate spread', formatRate(baseline.charterSpread), formatRate(candidate.charterSpread)],
    ['Map archetype win-rate spread', formatRate(baseline.mapSpread), formatRate(candidate.mapSpread)],
    ['Clutch wins (≤3 Hearth HP)', formatRate(baseline.clutchWinRate), formatRate(candidate.clutchWinRate)],
    ['Near-miss losses (day 7+)', formatRate(baseline.nearMissLossRate), formatRate(candidate.nearMissLossRate)],
    ['Early losses (days 1–3)', formatRate(baseline.earlyLossRate), formatRate(candidate.earlyLossRate)],
    ['Recovery rate (hit days 1–6 → day 8+)', formatRate(baseline.recoveryRate), formatRate(candidate.recoveryRate)],
    ['Effective building kinds (2^H)', formatNumber(baseline.effectiveBuildingKinds), formatNumber(candidate.effectiveBuildingKinds)],
    ['Mean winning strategies per won map', formatNumber(baseline.meanWinningStrategiesPerMap), formatNumber(candidate.meanWinningStrategiesPerMap)],
    ['Runs reaching day 4', baseline.runsReachingDayFour, candidate.runsReachingDayFour],
    ['Illumination wins', baseline.winsByPath.illumination, candidate.winsByPath.illumination],
    ['Harvest wins', baseline.winsByPath.harvest, candidate.winsByPath.harvest],
    ['Hearthkeeper wins', baseline.winsByPath.hearthkeeper, candidate.winsByPath.hearthkeeper],
    ['New placements per day', formatNumber(baseline.buildsPerDay), formatNumber(candidate.buildsPerDay)],
    ['Building upgrades per day', formatNumber(baseline.buildingUpgradesPerDay), formatNumber(candidate.buildingUpgradesPerDay)],
    ['Berries spent on new placements', baseline.placementSpend, candidate.placementSpend],
    ['Berries spent on building upgrades', baseline.buildingUpgradeSpend, candidate.buildingUpgradeSpend],
    ['Runs reaching day 7', baseline.daySevenRuns, candidate.daySevenRuns],
    ['Placed tiles at dusk on day 7', formatNumber(baseline.daySevenPlacements), formatNumber(candidate.daySevenPlacements)],
    ['Berries at dusk on day 7', formatNumber(baseline.daySevenDuskBerries), formatNumber(candidate.daySevenDuskBerries)],
    ['Days 4–7 with a build/training budget conflict', formatRate(baseline.midgameTradeoffDays), formatRate(candidate.midgameTradeoffDays)],
    ['Nights 4–7 with Hearth damage', formatRate(baseline.midgameHearthHitNights), formatRate(candidate.midgameHearthHitNights)],
    ['Nights 4–7 ending at ≤30% Hearth HP (including defeats)', formatRate(baseline.midgameLowHearthNights), formatRate(candidate.midgameLowHearthNights)],
    ['Training per day', formatNumber(baseline.trainingPerDay), formatNumber(candidate.trainingPerDay)],
    ['Early days with a build/training budget conflict', formatRate(baseline.earlyTradeoffDays), formatRate(candidate.earlyTradeoffDays)],
    ['Dusks with berries left', baseline.duskDaysWithCash, candidate.duskDaysWithCash],
    ['Share of those dusks with no useful purchase in reach', formatRate(baseline.unspentWithoutUsefulPurchaseRate), formatRate(candidate.unspentWithoutUsefulPurchaseRate)],
    ['Days without purchases', baseline.zeroActionDays, candidate.zeroActionDays],
    ['Gross berries earned per day', formatNumber(baseline.grossIncomePerDay), formatNumber(candidate.grossIncomePerDay)],
    ['Days unable to afford any repair when needed', formatRate(baseline.repairShortfall), formatRate(candidate.repairShortfall)],
    ['Berries spent on repairs', baseline.repairSpend, candidate.repairSpend],
    ['Berries spent on repairs that restored light, lantern HP or Hearth HP', baseline.lightOrHearthRepairSpend, candidate.lightOrHearthRepairSpend],
    ['Posts relit with repairs', baseline.repairedPosts, candidate.repairedPosts],
    ['Towers powered by repairs', baseline.towersPoweredByRepairs, candidate.towersPoweredByRepairs],
    ['Towers at dusk', formatNumber(baseline.towersPerDusk), formatNumber(candidate.towersPerDusk)],
    ['Acorn share of towers', formatRate(baseline.acornTowerShare), formatRate(candidate.acornTowerShare)],
    ['Tier 2 share of towers', formatRate(baseline.upgradedTowerShare), formatRate(candidate.upgradedTowerShare)],
    ['Towers within the Hearth’s light radius', formatRate(baseline.hearthTowerShare), formatRate(candidate.hearthTowerShare)],
    ['Mean tower distance from Hearth in tiles', formatNumber(baseline.meanTowerHearthDistance), formatNumber(candidate.meanTowerHearthDistance)],
    ['Towers that never attacked on their night', formatRate(baseline.idleTowerRate), formatRate(candidate.idleTowerRate)],
    ['Tower time spent dark', formatRate(baseline.darkTowerTimeRate), formatRate(candidate.darkTowerTimeRate)],
    ['Lit tower time with an awake squad within crew radius', formatRate(baseline.crewedLitTowerTimeRate), formatRate(candidate.crewedLitTowerTimeRate)],
    ['Posts snuffed during combat', baseline.postsSnuffed, candidate.postsSnuffed],
    ['Hare relights from auto casts', baseline.hareRelights.auto, candidate.hareRelights.auto],
    ['Hare relights from scripted casts', baseline.hareRelights.manual, candidate.hareRelights.manual],
    ['Dusk berries, 90th percentile', formatNumber(baseline.duskBerriesP90), formatNumber(candidate.duskBerriesP90)],
    ['Distinct special cards picked', baseline.distinctSpecialPicks, candidate.distinctSpecialPicks],
    ['Special cards played', baseline.totalSpecialPlays, candidate.totalSpecialPlays],
    ['Maps with two distinct winning openings', baseline.distinctWinningOpeningMaps, candidate.distinctWinningOpeningMaps],
    ['Unfinished runs', baseline.unfinished, candidate.unfinished],
  ];
  if (report.plan.baseline.botOpeningPriority || report.plan.candidate.botOpeningPriority) {
    rows.push(
      ['Days the bot played its opening priority', baseline.openingPriorityDays, candidate.openingPriorityDays],
      ['Berries earned per dawn in the opening', formatNumber(baseline.openingDawnBerries), formatNumber(candidate.openingDawnBerries)],
    );
  }
  if (report.plan.baseline.rules.squadUpgradeCards || report.plan.candidate.rules.squadUpgradeCards) {
    rows.push(['Armor played', baseline.armorPlays, candidate.armorPlays], ['Attack played', baseline.attackPlays, candidate.attackPlays]);
  }
  const output = [
    `# ${report.plan.baseline.name} vs. ${report.plan.candidate.name}`,
    '',
    `Scenario pairs: ${report.pairs.length}. Distinct seeds: ${report.distinctSeeds}. The candidate gained ${winsGained} wins and lost ${winsLost}.`,
    '',
    '| Metric | Baseline | Candidate |',
    '| --- | ---: | ---: |',
    ...rows.map(row => `| ${row.join(' | ')} |`),
    '',
    `Among the ${report.overall.matchedDaySevenRuns} pairs where both runs reached day 7, the average change in placed tiles was ${formatNumber(report.overall.matchedDaySevenPlacementDelta)} (candidate minus baseline).`,
    '',
    `In those pairs, the candidate occupied ${formatNumber(report.overall.matchedDaySevenAddedTowerSites)} new tower sites and vacated ${formatNumber(report.overall.matchedDaySevenRemovedTowerSites)} old ones on average.`,
    '',
    'A useful purchase at dusk uses the current budget and legal targets. The estimate checks lit route coverage for a tower, a lit patch site, a connected post that expands light, a lit building upgrade, or an available train, repair, Path or Feast. Crew time measures proximity. Idle counts use attacks observed during each night.',
    '',
    '| Group | Pairs | Baseline wins | Candidate wins | Gained | Lost |',
    '| --- | ---: | ---: | ---: | ---: | ---: |',
  ];
  for (const [dimension, groups] of Object.entries(report.breakdowns)) for (const group of groups) {
    output.push(`| ${dimension} · ${cell(group.name)} | ${group.baseline.runs} | ${group.baseline.wins} | ${group.candidate.wins} | ${group.winsGained} | ${group.winsLost} |`);
  }
  output.push('', '## Threats by wave', '',
    'These averages use matched nights from day 3 onward. Dawn income uses only pairs with a payout on both sides.', '',
    '| Wave | Matched nights | Hearth hit rate | Lanterns out at finish | Patches damaged | Dawn berries | Acorns fired | Hive stings | Hare relights |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |');
  for (const { archetype, nights, baseline, candidate } of report.nightThreats) {
    const change = (key: 'snuffedLanterns' | 'damagedPatches' | 'dawnBerries' | 'acorns' | 'stings' | 'hareRelights') =>
      `${formatNumber(baseline[key])} → ${formatNumber(candidate[key])}`;
    output.push(`| ${archetype.replaceAll('_', ' ')} | ${nights} | ${formatRate(baseline.hearthHitRate)} → ${formatRate(candidate.hearthHitRate)} | ${change('snuffedLanterns')} | ${change('damagedPatches')} | ${change('dawnBerries')} | ${change('acorns')} | ${change('stings')} | ${change('hareRelights')} |`);
  }
  output.push('', '## Special card picks, plays & draft health', '',
    '| Special card | Runs picked | Pick share (cand) | Shrunk Δ (cand) | Played (base → cand) | Flag |',
    '| --- | ---: | ---: | ---: | ---: | --- |');
  for (const id of SPECIAL_CARD_IDS) {
    const cs = candidate.specials[id];
    const sign = cs.shrunkDelta >= 0 ? '+' : '';
    const flag = cs.autoPickFlag ? 'AUTO-PICK?' : cs.picked > 0 && cs.pickShare < 0.05 ? 'LOW PICK' : '';
    output.push(`| ${id.replaceAll('_', ' ')} | ${baseline.specials[id].picked} → ${cs.picked} | ${formatRate(cs.pickShare)} | ${sign}${(cs.shrunkDelta * 100).toFixed(1)}pp | ${baseline.specials[id].played} → ${cs.played} | ${flag} |`);
  }
  if (candidate.synergyLifts.length) {
    output.push('', '## Top modifier × specialty synergy lifts (candidate)', '',
      '| Pair | Runs | Synergy lift |',
      '| --- | ---: | ---: |');
    for (const row of candidate.synergyLifts.slice(0, 6)) {
      output.push(`| ${row.pair.replaceAll('_', ' ')} | ${row.n} | ${row.lift.toFixed(2)}× |`);
    }
  }
  output.push('', '## Squad powers', '',
    '| Squad | Nights reserved | Auto casts | Scripted casts |',
    '| --- | ---: | ---: | ---: |');
  baseline.squadCasts.forEach((from, i) => {
    const to = candidate.squadCasts[i];
    output.push(`| ${from.species} | ${from.reservedNights} → ${to.reservedNights} | ${from.auto} → ${to.auto} | ${from.manual} → ${to.manual} |`);
  });
  const rules = report.plan.baseline.rules;
  const candidateRules = report.plan.candidate.rules;
  const changes = Object.keys(rules).filter(key => {
    const field = key as keyof typeof rules;
    return JSON.stringify(rules[field]) !== JSON.stringify(candidateRules[field]);
  });
  output.push('', '## Rules under test', '');
  if (changes.length === 0) output.push('The resolved rule profiles are identical.');
  for (const key of changes) {
    const field = key as keyof typeof rules;
    const display = (value: unknown) => value === null ? 'charter default' : JSON.stringify(value);
    output.push(`- \`${key}\` changed from \`${display(rules[field])}\` to \`${display(candidateRules[field])}\`.`);
  }
  const baselineTowerDay = report.plan.baseline.botTowerStartDay ?? 1;
  const candidateTowerDay = report.plan.candidate.botTowerStartDay ?? 1;
  if (baselineTowerDay !== candidateTowerDay) {
    output.push(`Bots can first buy Acorn Towers, Beehives and Lookout Belfries on day ${baselineTowerDay} in the baseline and day ${candidateTowerDay} in the candidate. Draws and prices use the same rules.`);
  }
  const baselineOpening = report.plan.baseline.botOpeningPriority;
  const candidateOpening = report.plan.candidate.botOpeningPriority;
  if (baselineOpening || candidateOpening) {
    output.push(`On days 1–${OPENING_PRIORITY_DAYS}, the first affordable priority purchase is ${baselineOpening ?? 'the usual policy choice'} for the baseline and ${candidateOpening ?? 'the usual policy choice'} for the candidate. Repairs can precede it. The rest of the day and the following days use the normal bot policy.`);
  }
  if ((report.plan.baseline.botPreferStaffedTowerUpgrades ?? false) !== (report.plan.candidate.botPreferStaffedTowerUpgrades ?? false)) {
    const side = report.plan.candidate.botPreferStaffedTowerUpgrades ? 'candidate' : 'baseline';
    output.push(`The ${side} bot gives an affordable, lit tower upgrade extra priority when an awake squad is within crew radius during planning.`);
  }
  if ((report.plan.baseline.botPreferPatchGuards ?? true) !== (report.plan.candidate.botPreferPatchGuards ?? true)) {
    const side = report.plan.candidate.botPreferPatchGuards === false ? 'candidate' : 'baseline';
    output.push(`The ${side} bot drops the preference for posting squads beside lit patches. Patrol and combat rules are identical.`);
  }
  if (report.plan.baseline.botNightPolicy || report.plan.candidate.botNightPolicy) {
    output.push(`Night policy is ${report.plan.baseline.botNightPolicy ?? 'periodic commands and auto-cast'} in the baseline and ${report.plan.candidate.botNightPolicy ?? 'periodic commands and auto-cast'} in the candidate. The reserve policy holds Kindle Dash for a snuffed post and Shieldwall for a ground cluster on a bridge near an eligible Badger post.`);
  }
  output.push('', 'Both sides use the live simulator. Bot outcomes and choice counts are diagnostics. Day averages include only runs that reached those days.', '');
  if (report.failures.length) output.push('## Integrity failures', '', ...report.failures.map(failure => `- ${failure}`), '');
  return output.join('\n');
}
