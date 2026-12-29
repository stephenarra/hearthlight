import { describe, expect, it } from 'vitest';
import { ALL_CHARTER_IDS, LEAN_STARTING_BERRIES, SPECIAL_CARD_IDS, STARTING_BERRIES, sameTile } from './constants';
import { GameSim } from './sim';
import { actionEntropy, runHolisticScenario, STRATEGIES, type HolisticRun, type TrialSpend, type Strategy } from './holisticMetrics';
import type { CardTileKind } from './types';

const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env;
const base = { seed: 1001, charterId: ALL_CHARTER_IDS[0], strategy: 'balanced' as const };
const mean = (xs: number[]) => xs.length ? xs.reduce((a,b) => a+b, 0) / xs.length : 0;
const pct = (n: number, d: number) => d ? (100 * n / d).toFixed(1) : '0.0';
const percentile = (xs: number[], q: number) => { const sorted = [...xs].sort((a,b) => a-b); return sorted.length ? sorted[Math.ceil(q * sorted.length) - 1] : 0; };
const sum = (xs: number[]) => xs.reduce((a,b) => a+b, 0);

describe('playable-system holistic metrics', () => {
  it('measures deterministic playable runs and conserves resources and cards', () => {
    const a = runHolisticScenario(base);
    expect(runHolisticScenario(base)).toEqual(a);
    expect(a.days.length).toBeGreaterThan(0);
    for (const day of a.days) {
      expect(day.startBerries - day.endBerries).toBe(day.spendBuild + day.spendBuildingUpgrade + day.spendTrain + day.spendRepair + day.spendFeast);
      expect(day.endBerries).toBeGreaterThanOrEqual(0);
      expect(day.choicePoints).toBeLessThanOrEqual(day.decisionPoints);
      expect(day.specialChosenPoints).toBeLessThanOrEqual(day.specialChoicePoints);
      expect(day.buildTrainPoints).toBeLessThanOrEqual(day.choicePoints);
      expect(day.buildTrainChosenBuild + day.buildTrainChosenTrain).toBeLessThanOrEqual(day.buildTrainPoints);
      expect(day.trainingTradeoffPoints).toBeLessThanOrEqual(day.buildTrainPoints);
      expect(day.trainingTradeoffChosenTrain + day.trainingTradeoffChosenBuild).toBeLessThanOrEqual(day.trainingTradeoffPoints);
    }
    expect(a.endPhase).toMatch(/VICTORY|GAME_OVER/);
  }, 30000);
  it('captures repeated same-day repairs when repairHealsHearth is enabled, and persists Hearth damage by default', () => {
    const live = new GameSim(1001, 'berry-cards'); live.startGame(1001);
    live.hearthHp = live.hearthMaxHp - 3; live.berries = 50;
    expect(live.hasAnythingToRepair()).toBe(false);
    expect(live.repairAll()).toBe(false);
    expect(live.hearthHp).toBe(live.hearthMaxHp - 3);

    const sim = new GameSim(1001, 'berry-cards', { repairHealsHearth: true }); sim.startGame(1001);
    sim.hearthHp = sim.hearthMaxHp - 3; sim.berries = 50;
    expect(sim.repairAll()).toBe(true);
    expect(sim.repairAll()).toBe(true);
    expect(sim.hearthHp).toBe(sim.hearthMaxHp - 1);
  });
  it('can disable training for a paired ablation', () => {
    const run = runHolisticScenario({ ...base, forbidTraining: true, berryCardRules: { squadUpgradesInDeck: false } });
    expect(run.days.every(day => day.trainings === 0 && day.deck === undefined)).toBe(true);
  });
  it('calculates effective action diversity with known distributions', () => {
    expect(actionEntropy([4, 0]).effectiveKinds).toBe(1);
    expect(actionEntropy([2, 2]).effectiveKinds).toBe(2);
    expect(actionEntropy([0, 0]).effectiveKinds).toBe(0);
  });
  it.skipIf(env?.HOLISTIC_POST_ABLATION !== '1')('compares saving, training, and buying a tower with and without changing an animal post', () => {
    const seeds = Number(env?.HOLISTIC_SEEDS ?? 40);
    const baseSeed = Number(env?.HOLISTIC_BASE_SEED ?? 9001);
    if (!Number.isInteger(seeds) || seeds < 1) throw new Error('HOLISTIC_SEEDS must be a positive integer');
    if (!Number.isInteger(baseSeed) || baseSeed < 0) throw new Error('HOLISTIC_BASE_SEED must be a non-negative integer');
    const spends: TrialSpend[] = ['train', 'tower', 'bank'];
    const multiLane = env?.HOLISTIC_POST_PHASE === 'multi_lane';
    const openings = ALL_CHARTER_IDS.flatMap(charterId => Array.from({ length: seeds }, (_, i) => ({
      seed: baseSeed + i * 7919, charterId, strategy: 'balanced' as const, openingBerries: LEAN_STARTING_BERRIES,
    })));
    const trials = openings.flatMap(settings => {
      const branch = (spend: TrialSpend, move: boolean) => runHolisticScenario({ ...settings, postTrial: { spend, move, multiLane } });
      const train = branch('train', false);
      const index = train.days.findIndex(day => day.postTrial);
      const trial = train.days[index]?.postTrial;
      if (!trial) return [];
      const branches = spends.map(spend => {
        const stay = spend === 'train' ? train : branch(spend, false);
        const move = branch(spend, true);
        const stayDay = stay.days[index];
        const moveDay = move.days[index];
        expect(moveDay.postTrial?.spend).toBe(spend);
        expect(stayDay.postTrial?.spend).toBe(spend);
        expect(moveDay.chosenKinds).toEqual(stayDay.chosenKinds);
        expect(moveDay.endBerries).toBe(stayDay.endBerries);
        expect(moveDay.forecastTower).toEqual(stayDay.forecastTower);
        return { spend, stay, move, index };
      });
      const plannedMove = branches[0].move.days[index].postTrial?.move;
      for (const { move } of branches) expect(move.days[index].postTrial?.move).toEqual(plannedMove);
      return [{ crows: trial.crows, moved: Boolean(plannedMove), branches }];
    });
    const moved = trials.filter(trial => trial.moved);
    const bothDawns = moved.filter(trial => trial.branches.every(branch => branch.stay.postTrialDawns.length === 2 && branch.move.postTrialDawns.length === 2));
    console.log(`${multiLane ? 'days 2–4 multi-lane' : 'opening'} posts: ${trials.length}/${openings.length} shared spending forks, ${moved.length} with a different post, ${bothDawns.length} with two dawns across all six branches`);
    for (const spend of spends) {
      const branches = bothDawns.map(trial => trial.branches.find(branch => branch.spend === spend)!);
      for (const post of ['stay', 'move'] as const) {
        const runs = branches.map(branch => branch[post]);
        const firstNight = runs.map(run => run.postTrialDawns[0]);
        const secondNight = runs.map(run => run.postTrialDawns[1]);
        console.log(`  ${spend} / ${post}: Hearth HP first=${mean(firstNight).toFixed(2)} second=${mean(secondNight).toFixed(2)}, dusk berries=${mean(branches.map(branch => branch[post].days[branch.index].endBerries)).toFixed(2)}, wins=${runs.filter(run => run.result.win).length}/${runs.length}`);
      }
      const gains = branches.filter(({ move, stay }) => move.postTrialDawns[1] > stay.postTrialDawns[1]).length;
      const losses = branches.filter(({ move, stay }) => move.postTrialDawns[1] < stay.postTrialDawns[1]).length;
      console.log(`    post move second-night HP better/worse=${gains}/${losses}`);
      console.log(`    survived two dawns stay/move=${moved.filter(trial => trial.branches.some(branch => branch.spend === spend && branch.stay.postTrialDawns.length === 2)).length}/${moved.filter(trial => trial.branches.some(branch => branch.spend === spend && branch.move.postTrialDawns.length === 2)).length} of ${moved.length}`);
    }
    for (const crows of [false, true]) {
      const trialsByWave = bothDawns.filter(trial => trial.crows === crows);
      for (const post of ['stay', 'move'] as const) {
        const best = { train: 0, tower: 0, bank: 0 };
        let tied = 0;
        for (const trial of trialsByWave) {
          const hp = Math.max(...trial.branches.map(branch => branch[post].postTrialDawns[1]));
          const leaders = trial.branches.filter(branch => branch[post].postTrialDawns[1] === hp);
          if (leaders.length === 1) best[leaders[0].spend]++;
          else tied++;
        }
        console.log(`  ${crows ? 'with crows' : 'ground only'} / ${post}: n=${trialsByWave.length}, uniquely best by second-night HP train/tower/bank=${best.train}/${best.tower}/${best.bank}, ties=${tied}`);
      }
    }
  }, 600000);
  it.skipIf(env?.HOLISTIC !== '1')('prints paired holistic report', () => {
    const seeds = Number(env?.HOLISTIC_SEEDS ?? 20);
    if (!Number.isInteger(seeds) || seeds < 1) throw new Error('HOLISTIC_SEEDS must be a positive integer');
    const baseSeed = Number(env?.HOLISTIC_BASE_SEED ?? 9001);
    if (!Number.isInteger(baseSeed) || baseSeed < 0) throw new Error('HOLISTIC_BASE_SEED must be a non-negative integer');
    const runs: HolisticRun[] = [];
    for (const charterId of ALL_CHARTER_IDS) for (let i = 0; i < seeds; i++) for (const strategy of STRATEGIES) {
      runs.push(runHolisticScenario({ seed: baseSeed + i * 7919, charterId, strategy }));
    }
    const allDays = runs.flatMap(r => r.days);
    const smart = runs.filter(r => r.strategy !== 'random');
    const smartDays = smart.flatMap(r => r.days);
    const winCount = (rs: HolisticRun[]) => rs.filter(r => r.result.win).length;
    const policy = (s: Strategy) => runs.filter(r => r.strategy === s);
    const category = (kind: string) => kind === 'train' || kind === 'repair' || kind === 'feast' ? kind : 'build';
    console.log(`${runs.length} runs: ${seeds} unique seeds × ${ALL_CHARTER_IDS.length} charters × ${STRATEGIES.length} strategies; base seed ${baseSeed}; autumn; actual playable rules`);
    for (const strategy of STRATEGIES) {
      const rs = policy(strategy), ds = rs.flatMap(r => r.days), wins = rs.filter(r => r.result.win), losses = rs.filter(r => r.endPhase === 'GAME_OVER');
      const counts = (['build','train','repair','feast'] as const).map(k => sum(ds.map(d => d.chosenKinds.filter(x => category(x) === k).length)));
      const diversity = actionEntropy(counts);
      console.log(`${strategy}: wins=${wins.length}/${rs.length} (${pct(wins.length, rs.length)}%), victory I/H/S=${['illumination','harvest','hearthkeeper'].map(x=>wins.filter(r=>r.result.victoryPath===x).length).join('/')}, game_over=${losses.length}, unfinished=${rs.filter(r=>!['GAME_OVER','VICTORY'].includes(r.endPhase)).length}, end_day=${mean(rs.map(r=>r.result.endDay)).toFixed(2)}, clutch=${wins.filter(r=>r.result.hearthHp<=3).length}/${wins.length}`);
      console.log(`  /day builds=${mean(ds.map(d=>d.builds)).toFixed(2)}, early_builds=${mean(ds.filter(d=>d.day<=3).map(d=>d.builds)).toFixed(2)}, building_upgrades=${mean(ds.map(d=>d.buildingUpgrades)).toFixed(2)}, train=${mean(ds.map(d=>d.trainings)).toFixed(2)}, repair=${mean(ds.map(d=>d.repairs)).toFixed(2)}, feast=${mean(ds.map(d=>d.feasts)).toFixed(2)}, chosen B/T/R/F=${counts.join('/')}, effective_categories=${diversity.effectiveKinds.toFixed(2)}, dawn/dusk berries=${mean(ds.map(d=>d.startBerries)).toFixed(1)}/${mean(ds.map(d=>d.endBerries)).toFixed(1)}, dusk_p90=${percentile(ds.map(d=>d.endBerries),.9)}, end_buildings=${mean(rs.map(r=>r.endBuildingCount)).toFixed(1)}`);
      console.log(`  initial_choices=${mean(ds.map(d=>d.choicesAtStart)).toFixed(2)}, 2+_choice_points=${pct(sum(ds.map(d=>d.choicePoints)),sum(ds.map(d=>d.decisionPoints)))}%, build_vs_train=${pct(sum(ds.map(d=>d.buildTrainPoints)),sum(ds.map(d=>d.decisionPoints)))}% (chosen training/build/other=${sum(ds.map(d=>d.buildTrainChosenTrain))}/${sum(ds.map(d=>d.buildTrainChosenBuild))}/${sum(ds.map(d=>d.buildTrainPoints-d.buildTrainChosenTrain-d.buildTrainChosenBuild))}), useful_purchases_at_dusk/day=${mean(ds.map(d=>d.duskUsefulKinds.length)).toFixed(2)}, repair_unaffordable=${ds.filter(d=>d.repairUnaffordable).length}/${ds.filter(d=>d.repairNeeded).length}, repeated_repair_days=${ds.filter(d=>d.repairs>1).length}/${ds.length}, first3_action_signatures=${new Set(rs.map(r=>r.days.slice(0,3).flatMap(d=>d.chosenKinds).sort().join(','))).size}`);
    }
    for (const charterId of ALL_CHARTER_IDS) {
      const rs = smart.filter(r => r.charterId === charterId);
      console.log(`charter ${charterId}: wins=${winCount(rs)}/${rs.length}, by_strategy=${STRATEGIES.filter(s=>s!=='random').map(s=>`${s}:${winCount(rs.filter(r=>r.strategy===s))}/${rs.filter(r=>r.strategy===s).length}`).join(' ')}`);
    }
    for (const day of [1,2,3,4,5,6,7,8,9,10]) {
      const ds = smartDays.filter(d=>d.day===day);
      if (ds.length) console.log(`day ${day}: n=${ds.length} builds=${mean(ds.map(d=>d.builds)).toFixed(2)} training=${mean(ds.map(d=>d.trainings)).toFixed(2)} start=${mean(ds.map(d=>d.startBerries)).toFixed(1)} dusk=${mean(ds.map(d=>d.endBerries)).toFixed(1)} patches=${mean(ds.map(d=>d.berryPatches)).toFixed(2)} lit=${mean(ds.map(d=>d.litPatches)).toFixed(2)} initial_choices=${mean(ds.map(d=>d.choicesAtStart)).toFixed(2)} training_tradeoff_days=${ds.filter(d=>d.trainingTradeoffPoints > 0).length}/${ds.length}`);
    }
    const cells = ALL_CHARTER_IDS.flatMap(charterId => Array.from({length:seeds}, (_, i) => smart.filter(r => r.charterId === charterId && r.seed === baseSeed+i*7919)));
    const variedOpening = cells.filter(cell => new Set(cell.map(r => r.days.slice(0,3).flatMap(d=>d.chosenKinds).sort().join(','))).size > 1).length;
    const differingWins = cells.filter(cell => cell.some(r=>r.result.win) && cell.some(r=>!r.result.win)).length;
    const viableTwo = cells.filter(cell => cell.filter(r=>r.result.win).length >= 2).length;
    const distinctWinningOpenings = cells.filter(cell => new Set(cell.filter(r => r.result.win).map(r => r.days.slice(0,3).flatMap(d=>d.chosenKinds).sort().join(','))).size >= 2).length;
    const allLose = cells.filter(cell => cell.every(r=>!r.result.win)).length;
    const cardKinds: CardTileKind[] = ['cobble_path','lantern_post','berry_patch','squirrel_belfry','bee_hive'];
    const cardCounts = cardKinds.map(kind => sum(smart.map(r=>r.result.cardsPlacedByKind[kind])));
    console.log(`paired cells=${cells.length}: varied_first3_composition=${variedOpening}, differing_win_outcomes=${differingWins}, 2+_winning_strategies=${viableTwo}, 2+_distinct_winning_openings=${distinctWinningOpenings}, all_lose=${allLose}`);
    console.log(`smart total wins=${winCount(smart)}/${smart.length}; all days=${allDays.length}; smart card plays=${cardKinds.map((k,i)=>`${k}:${cardCounts[i]}`).join(' ')}; card_mix_effective_kinds=${actionEntropy(cardCounts).effectiveKinds.toFixed(2)}; end_bank_p50/p90=${percentile(smart.map(r=>r.endBerries),.5)}/${percentile(smart.map(r=>r.endBerries),.9)}; dusk_bank_without_useful_purchase=${smartDays.filter(d=>d.endBerries > 0 && !d.duskUsefulKinds.length).length}; gross_dawn_yield/game_day=${(sum(smart.map(r=>r.dawnYield))/smartDays.length).toFixed(2)}; lit_patch_bonus/game_day=${(sum(smart.map(r=>r.litPatchYield))/smartDays.length).toFixed(2)}`);
    const specialRuns = smart.filter(r => r.specialChoices.length > 0);
    console.log(`special cards: offered_pick_runs=${specialRuns.length}/${smart.length}; special_draws=${smartDays.reduce((n,d)=>n+d.specialDrawn.length,0)}, special_plays=${smartDays.reduce((n,d)=>n+d.specialPlayed.length,0)}, special_chosen_when_competing=${sum(smartDays.map(d=>d.specialChosenPoints))}/${sum(smartDays.map(d=>d.specialChoicePoints))}`);
    for (const id of SPECIAL_CARD_IDS) {
      const selected = smart.filter(r=>r.specialChoices.includes(id));
      const drew = selected.filter(r=>r.days.some(d=>d.specialDrawn.includes(id)));
      const played = selected.filter(r=>r.days.some(d=>d.specialPlayed.includes(id)));
      const effect = id === 'riverside_patch' ? `extra_berries=${sum(selected.map(r=>r.specialStats.riversideBerries))}` : id === 'lookout_belfry' ? `boosted_shots=${sum(selected.map(r=>r.specialStats.lookoutShots))}` : `extra_landmark_links_at_placement=${sum(selected.map(r=>r.specialStats.beaconExtraLandmarkLinks))}`;
      console.log(`  ${id}: selected=${selected.length}, drew=${drew.length}, played=${played.length}, win_when_selected=${winCount(selected)}/${selected.length}, ${effect}`);
    }
    if (env?.HOLISTIC_SPECIAL_ABLATIONS === '1') {
      const cases = smart.filter(r => r.strategy === 'balanced' || r.strategy === 'expand' || r.strategy === 'defend');
      const controls = cases.map(original => ({ original, variant: runHolisticScenario({ seed: original.seed, charterId: original.charterId, strategy: original.strategy, specialsEnabled: false }) }));
      const gain = controls.filter(p=>p.original.result.win && !p.variant.result.win).length;
      const loss = controls.filter(p=>!p.original.result.win && p.variant.result.win).length;
      console.log(`special ablation: with=${winCount(cases)}/${cases.length}, no_specials=${controls.filter(p=>p.variant.result.win).length}/${cases.length}, special_gain/loss=${gain}/${loss}, first3_differ=${controls.filter(p=>p.original.days.slice(0,3).flatMap(d=>d.chosenKinds).sort().join(',') !== p.variant.days.slice(0,3).flatMap(d=>d.chosenKinds).sort().join(',')).length}`);
      for (const id of SPECIAL_CARD_IDS) {
        const forced = cases.map(original => ({ original, variant: runHolisticScenario({ seed: original.seed, charterId: original.charterId, strategy: original.strategy, forceSpecial: id }) }));
        const picked = forced.filter(p=>p.variant.specialChoices[0]===id);
        console.log(`  forced_first ${id}: all_wins=${forced.filter(p=>p.variant.result.win).length}/${forced.length}, reached_choice=${picked.length}, played=${picked.filter(p=>p.variant.days.some(d=>d.specialPlayed.includes(id))).length}, paired_gain/loss_vs_policy_choice=${forced.filter(p=>p.variant.result.win&&!p.original.result.win).length}/${forced.filter(p=>!p.variant.result.win&&p.original.result.win).length}`);
      }
    }
    if (env?.HOLISTIC_ABLATIONS === '1') {
      const cases = smart.filter(r => r.strategy === 'balanced' || r.strategy === 'expand' || r.strategy === 'defend');
      for (const [label, settings] of [['no_training', { forbidTraining: true }], ['nonpath_plus_one', { buildingSurcharge: 1 }]] as const) {
        const pairs = cases.map(original => ({ original, variant: runHolisticScenario({ seed: original.seed, charterId: original.charterId, strategy: original.strategy, ...settings }) }));
        const variants = pairs.map(p => p.variant), ds = variants.flatMap(r => r.days);
        const gained = pairs.filter(p => p.variant.result.win && !p.original.result.win).length;
        const lost = pairs.filter(p => !p.variant.result.win && p.original.result.win).length;
        console.log(`ablation ${label}: wins=${winCount(variants)}/${variants.length}, original=${winCount(cases)}/${cases.length}, paired_gain/loss=${gained}/${lost}, builds/day=${mean(ds.map(d=>d.builds)).toFixed(2)}, training/day=${mean(ds.map(d=>d.trainings)).toFixed(2)}, dusk_berries=${mean(ds.map(d=>d.endBerries)).toFixed(2)}`);
      }
    }
    if (env?.HOLISTIC_OPENING_ABLATION === '1') {
      const lean = smart.map(({ seed, charterId, strategy }) => runHolisticScenario({ seed, charterId, strategy, openingBerries: LEAN_STARTING_BERRIES }));
      for (const [budget, group] of [[STARTING_BERRIES, smart], [LEAN_STARTING_BERRIES, lean]] as const) {
        const openers = group.map(run => run.days[0]);
        const bothDawns = group.filter(run => run.earlyDawns.length === 2);
        console.log(`opening ${budget}: day1 builds=${mean(openers.map(d => d.builds)).toFixed(2)}, training=${sum(openers.map(d => d.trainings))}/${group.length}, tradeoff_runs=${openers.filter(d => d.trainingTradeoffPoints > 0).length}/${group.length}, tradeoff_points=${sum(openers.map(d => d.trainingTradeoffPoints))}, chose_training=${sum(openers.map(d => d.trainingTradeoffChosenTrain))}, chose_competing_build=${sum(openers.map(d => d.trainingTradeoffChosenBuild))}, dusk=${mean(openers.map(d => d.endBerries)).toFixed(2)}, two_dawns=${bothDawns.length}/${group.length}, wins=${winCount(group)}/${group.length}`);
        console.log(`  wins by strategy: ${STRATEGIES.filter(s => s !== 'random').map(strategy => {
          const runs = group.filter(run => run.strategy === strategy);
          return `${strategy}=${winCount(runs)}/${runs.length}`;
        }).join(' ')}`);
      }
      const gains = lean.filter((run, i) => run.result.win && !smart[i].result.win).length;
      const losses = lean.filter((run, i) => !run.result.win && smart[i].result.win).length;
      console.log(`opening paired lean gain/loss=${gains}/${losses}`);

      // Test the two branches from the first actual budget conflict, using the
      // same policy everywhere else. Sample up to three maps per charter.
      const branchCases = ALL_CHARTER_IDS.flatMap(charterId => lean.filter(run =>
        run.charterId === charterId && run.strategy === 'balanced' && run.days[0].trainingTradeoffPoints > 0,
      ).slice(0, 3));
      const branchRuns = branchCases.map(({ seed, charterId, strategy }) => {
        const settings = { seed, charterId, strategy, openingBerries: LEAN_STARTING_BERRIES };
        return {
          training: runHolisticScenario({ ...settings, openingTradeoffChoice: 'train' }),
          building: runHolisticScenario({ ...settings, openingTradeoffChoice: 'build' }),
        };
      });
      expect(branchRuns.every(pair => pair.training.days[0].forcedOpeningChoice && pair.building.days[0].forcedOpeningChoice)).toBe(true);
      const matchedDawns = branchRuns.filter(pair => pair.training.earlyDawns.length === 2 && pair.building.earlyDawns.length === 2);
      for (const key of ['training', 'building'] as const) {
        const ends = matchedDawns.map(pair => pair[key].earlyDawns[1]);
        console.log(`opening fork ${key}: both_reached_two_dawns=${matchedDawns.length}/${branchRuns.length}, night2 Hearth HP=${mean(ends.map(d => d.hearthHp)).toFixed(2)}, landmarks lit=${mean(ends.map(d => d.landmarksLit)).toFixed(2)}, berries earned=${mean(ends.map(d => d.berriesEarned)).toFixed(2)}, wins=${winCount(branchRuns.map(pair => pair[key]))}/${branchRuns.length}`);
      }
    }
    if (env?.HOLISTIC_FORECAST_ABLATION === '1') {
      const pairs = policy('balanced').map(({ seed, charterId, strategy }) => {
        const settings = { seed, charterId, strategy, openingBerries: LEAN_STARTING_BERRIES };
        const forecast = runHolisticScenario({ ...settings, openingTradeoffChoice: 'forecast_tower' });
        return {
          baseline: runHolisticScenario(settings),
          forecast,
          normalSite: forecast.days[0].forecastTower
            ? runHolisticScenario({ ...settings, openingTradeoffChoice: 'forecast_tower_normal_site' })
            : forecast,
        };
      });
      const changed = pairs.filter(pair => pair.forecast.days[0].forecastTower);
      const differentSites = changed.filter(pair => {
        const forecast = pair.forecast.days[0].forecastTower!;
        const normal = pair.normalSite.days[0].forecastTower!;
        expect(normal.kind).toBe(forecast.kind);
        return !sameTile(normal.position, forecast.position);
      });
      const allDawns = changed.filter(pair => [pair.baseline, pair.forecast, pair.normalSite].every(run => run.earlyDawns.length === 2));
      console.log(`forecast tower replaced training: ${changed.length}/${pairs.length} matched openings, changed tower site=${differentSites.length}/${changed.length}`);
      for (const key of ['baseline', 'normalSite', 'forecast'] as const) {
        const firstNight = allDawns.map(pair => pair[key].earlyDawns[0].hearthHp);
        const secondNight = allDawns.map(pair => pair[key].earlyDawns[1].hearthHp);
        console.log(`  ${key}: wins=${winCount(pairs.map(pair => pair[key]))}/${pairs.length}, changed_case_wins=${winCount(changed.map(pair => pair[key]))}/${changed.length}, two_dawns_matched=${allDawns.length}, Hearth HP night1=${mean(firstNight).toFixed(2)} night2=${mean(secondNight).toFixed(2)}`);
      }
      const siteGains = differentSites.filter(pair => pair.forecast.result.win && !pair.normalSite.result.win).length;
      const siteLosses = differentSites.filter(pair => !pair.forecast.result.win && pair.normalSite.result.win).length;
      console.log(`  same tower, forecast site vs. normal site: paired win gain/loss=${siteGains}/${siteLosses}`);
    }
    expect(runs).toHaveLength(seeds * ALL_CHARTER_IDS.length * STRATEGIES.length);
  }, 600000);
});
