/** Headless measurements against the actual playable berry-card rules. */
import { CARDINAL_DIRS, GUARD_CREW_RADIUS, HEARTH_LIGHT_RADIUS, HEARTH_POS, HIGH_GROUND_ELEVATION, HIGH_GROUND_SQUIRREL_RANGE_BONUS, NEIGHBOR_8_DIRS, SPECIAL_CARD_IDS, TILE_SPECS, gridDist, sameTile } from './constants';
import type { BerryCardOverrides } from './berryCardRules';
import { isTileLitByPosition } from './network';
import { findNearestSnuffedLantern } from './pathfinding';
import { chooseTilePosition, getValidPositionsForCard, simulateSingleRun } from './balance';
import type { BalanceRunResult, BotPolicy } from './balance';
import type { CardTileKind, CharterId, GridPos, SeasonTheme, SimEvent, SpecialCardId, SquadSpecies, SquadState, SquadUpgrade, TileCard, TileNode } from './types';
import type { GameSim } from './sim';
import { getWaveRoutes } from './waves';

export type Strategy = 'balanced' | 'expand' | 'defend' | 'light' | 'train' | 'synergy' | 'turtle' | 'adaptive' | 'random';
export const STRATEGIES: Strategy[] = ['balanced', 'expand', 'defend', 'light', 'train', 'synergy', 'turtle', 'adaptive', 'random'];
export const OPENING_PRIORITIES = ['tower', 'harvest', 'armor', 'attack'] as const;
export type OpeningPriority = typeof OPENING_PRIORITIES[number];
export const OPENING_PRIORITY_DAYS = 3;
type Kind = CardTileKind | SpecialCardId | 'train' | 'repair' | 'feast' | 'upgrade_building' | 'repair_tile';
type BuildAction = { kind: CardTileKind; card: TileCard; positions: GridPos[]; score: number };
type Action = BuildAction |
  { kind: 'train'; squadId: string; upgrade?: SquadUpgrade; score: number } |
  { kind: 'upgrade_building'; pos: GridPos; score: number } |
  { kind: 'repair_tile'; pos: GridPos; score: number } |
  { kind: 'repair' | 'feast'; score: number };
export type TrialSpend = 'train' | 'tower' | 'bank';
type PostMove = { squadId: string; from: GridPos; to: GridPos };
type TowerKind = 'squirrel_belfry' | 'bee_hive';
const isTower = (tileId: TileNode['tileId']): tileId is TowerKind => tileId === 'squirrel_belfry' || tileId === 'bee_hive';
type CastSource = 'manual' | 'auto';
export const NIGHT_POLICIES = ['auto_only', 'reserve_for_threat'] as const;
export type NightPolicy = typeof NIGHT_POLICIES[number];
type NightActivity = {
  reserved: SquadSpecies[];
  casts: Record<CastSource, Partial<Record<SquadSpecies, number>>>;
  hareRelights: Record<CastSource, number>;
  postsSnuffed: number;
  towers: Record<TowerKind, { attacks: number; active: number; darkSeconds: number; litSeconds: number; crewedLitSeconds: number }>;
};
type RepairResults = {
  postsRelit: number; towersPowered: number; patchesLit: number; landmarksLit: number;
  hearthHp: number; lanternHp: number; otherBuildingHp: number; berriesForLightOrHearth: number;
};
export interface DayMetric {
  day: number; startBerries: number; endBerries: number; builds: number; buildingUpgrades: number; trainings: number; repairs: number; feasts: number;
  spendBuild: number; spendBuildingUpgrade: number; spendTrain: number; spendRepair: number; spendFeast: number;
  deck?: { drawn: number; left: number; used: number };
  duskUsefulKinds: Kind[];
  repairNeeded: boolean; repairUnaffordable: boolean; repairResults: RepairResults;
  decisionPoints: number; choicePoints: number; specialChoicePoints: number; specialChosenPoints: number; buildTrainPoints: number; buildTrainChosenTrain: number; buildTrainChosenBuild: number; choiceSum: number; choicesAtStart: number;
  waveArchetype: GameSim['wavePlan']['archetype'];
  boardPlacements: number;
  towersAtDusk: { acorn: number; hive: number; upgraded: number; nearHearth: number; totalHearthDistance: number; positions: GridPos[] };
  hearthBeforeNight: number;
  nightOutcome?: { hearthHp: number; hearthMaxHp: number; damagedPatches: number; snuffedLanterns: number; dawnBerries: number | null; activity: NightActivity };
  trainingTradeoffPoints: number;
  trainingTradeoffChosenTrain: number;
  trainingTradeoffChosenBuild: number;
  forcedOpeningChoice: boolean;
  openingPriorityPlayed?: OpeningPriority;
  squadUpgradePlayed?: SquadUpgrade;
  forecastTower?: { kind: 'squirrel_belfry' | 'bee_hive'; position: GridPos };
  postTrial?: { spend: TrialSpend; crows: boolean; move?: PostMove };
  startKinds: Kind[]; chosenKinds: Kind[]; specialDrawn: SpecialCardId[]; specialPlayed: SpecialCardId[]; berryPatches: number; litPatches: number;
}
export interface HolisticRun {
  seed: number; charterId: CharterId; strategy: Strategy; runModifier: GameSim['runModifier']; result: BalanceRunResult; days: DayMetric[];
  dawnYield: number; litPatchYield: number; specialChoices: SpecialCardId[]; specialStats: { riversideBerries: number; lookoutShots: number; beaconExtraLandmarkLinks: number }; endBerries: number; endPhase: string; endBuildingCount: number; endSquadLevels: number[];
  earlyDawns: { hearthHp: number; landmarksLit: number; berriesEarned: number }[];
  postTrialDawns: number[];
}

export type BotUpgradePolicy = 'health_threshold' | 'wave_aware';

interface HolisticOptions {
  seed: number;
  charterId: CharterId;
  strategy: Strategy;
  seasonTheme?: SeasonTheme;
  openingBerries?: number;
  openingTradeoffChoice?: 'train' | 'build' | 'forecast_tower' | 'forecast_tower_normal_site';
  postTrial?: { spend: TrialSpend; move: boolean; multiLane?: boolean };
  forbidTraining?: boolean;
  buildingSurcharge?: number;
  towerStartDay?: number;
  openingPriority?: OpeningPriority;
  upgradePolicy?: BotUpgradePolicy;
  preferStaffedTowerUpgrades?: boolean;
  preferPatchGuards?: boolean;
  nightPolicy?: NightPolicy;
  specialsEnabled?: boolean;
  berryCardRules?: BerryCardOverrides;
  forceSpecial?: SpecialCardId;
}

const buildingScores: Record<Exclude<Strategy, 'random' | 'synergy' | 'turtle' | 'adaptive'>, Record<CardTileKind, number>> = {
  balanced: { lantern_post: 5, berry_patch: 4.5, squirrel_belfry: 4.4, bee_hive: 4.1, cobble_path: 1.5 },
  expand: { lantern_post: 4.3, berry_patch: 7, squirrel_belfry: 3.7, bee_hive: 3.5, cobble_path: 1.5 },
  defend: { lantern_post: 4.2, berry_patch: 3.2, squirrel_belfry: 7, bee_hive: 6, cobble_path: 1.2 },
  light: { lantern_post: 8, berry_patch: 3.8, squirrel_belfry: 3.4, bee_hive: 3.6, cobble_path: 1.3 },
  train: { lantern_post: 4.5, berry_patch: 4.0, squirrel_belfry: 3.8, bee_hive: 3.8, cobble_path: 1.2 },
};

function hasCrew(sim: GameSim, pos: GridPos): boolean {
  return sim.squads.some(squad => !squad.isKnockedOut && gridDist(squad.pos, pos) <= GUARD_CREW_RADIUS);
}

function usefulDuskPurchases(sim: GameSim, tiles: TileNode[], trainingOffered: boolean): Kind[] {
  if (sim.phase !== 'DAY_PHASE' || sim.berries <= 0) return [];
  const kinds = new Set<Kind>();
  for (const card of sim.hand) {
    if (card.spellCardId) continue;
    for (const tile of tiles) {
      const pos = tile.gridPos;
      if (!sim.getCardPlacement(pos, card).valid) continue;
      let useful = false;
      if (card.tileId === 'lantern_post') {
        const preview = sim.getPreviewLinks(pos, card.tileId, card.specialCardId);
        useful = preview.wouldLightLandmarks.length > 0 || (preview.neighborPositions.length > 0 && (tile.isSnuffed || tiles.some(other =>
          !sameTile(pos, other.gridPos) && !other.isConnectedToHearth && other.terrain !== 'creek' && !other.isCliff &&
          (!other.placed || isTower(other.tileId) || other.tileId === 'berry_patch') &&
          gridDist(pos, other.gridPos) <= TILE_SPECS.lantern_post.baseLightRadius)));
      } else if (isTower(card.tileId)) {
        const forecast = sim.getTowerWaveForecast(card.tileId, pos);
        useful = forecast.lit && forecast.routes.length > 0;
      } else {
        useful = card.tileId === 'cobble_path' || isTileLitByPosition(sim.grid, pos, sim.squads);
      }
      if (useful) { kinds.add(card.specialCardId ?? card.tileId); break; }
    }
  }
  if (trainingOffered && sim.trainingAvailable && sim.squads.some(squad =>
    !squad.isKnockedOut && sim.canEquipSquadUpgrade(squad) && sim.berries >= sim.getTrainingCost(squad.level))) kinds.add('train');
  if (sim.isFrontierMode() && tiles.some(tile => {
    const info = sim.getBuildingUpgradeInfo(tile.gridPos);
    return info && sim.berries >= info.cost && tile.isConnectedToHearth && !tile.isSnuffed;
  })) kinds.add('upgrade_building');
  if (sim.hasAnythingToRepair() && sim.berries >= sim.getRepairCost()) kinds.add('repair');
  else if (sim.isFrontierMode() && tiles.some(tile => {
    const cost = sim.getTileRepairCost(tile.gridPos);
    return cost !== null && sim.berries >= cost;
  })) kinds.add('repair_tile');
  const offering = sim.getFeastOfferingAmount();
  if (sim.feastAvailable && offering > 0 && sim.berries >= offering) kinds.add('feast');
  return [...kinds];
}

function repairState(sim: GameSim) {
  const tiles = sim.grid.flat();
  return {
    postsRelit: tiles.filter(tile => tile.tileId === 'lantern_post' && !tile.isSnuffed).length,
    towersPowered: tiles.filter(tile => isTower(tile.tileId) && tile.isConnectedToHearth).length,
    patchesLit: tiles.filter(tile => tile.tileId === 'berry_patch' && tile.isConnectedToHearth).length,
    landmarksLit: sim.landmarks.filter(landmark => landmark.isLit).length,
    hearthHp: sim.hearthHp,
    lanternHp: tiles.filter(tile => tile.tileId === 'lantern_post').reduce((hp, tile) => hp + tile.hp, 0),
    otherBuildingHp: tiles.filter(tile => tile.tileId !== 'lantern_post' && tile.tileId !== 'hearth').reduce((hp, tile) => hp + tile.hp, 0),
  };
}

function recordRepair(day: DayMetric, sim: GameSim, berriesBefore: number, before: ReturnType<typeof repairState>) {
  const spent = berriesBefore - sim.berries;
  const after = repairState(sim);
  day.repairs++;
  day.spendRepair += spent;
  for (const key of Object.keys(before) as (keyof typeof before)[]) {
    day.repairResults[key] += after[key] - before[key];
  }
  if (after.towersPowered > before.towersPowered || after.patchesLit > before.patchesLit ||
      after.landmarksLit > before.landmarksLit || after.hearthHp > before.hearthHp ||
      after.postsRelit > before.postsRelit || after.lanternHp > before.lanternHp) {
    day.repairResults.berriesForLightOrHearth += spent;
  }
}

const abilitySpecies: Partial<Record<SimEvent['type'], SquadSpecies>> = {
  ABILITY_SHIELDWALL: 'badger', ABILITY_KINDLE_DASH: 'hare', ABILITY_RIVER_AMBUSH: 'otter', ABILITY_ACORN_VOLLEY: 'squirrel',
};

function makeNightActivity() {
  const towerMetric = () => ({ attacks: 0, active: 0, darkSeconds: 0, litSeconds: 0, crewedLitSeconds: 0 });
  const activity: NightActivity = {
    reserved: [],
    casts: { manual: {}, auto: {} },
    hareRelights: { manual: 0, auto: 0 },
    postsSnuffed: 0,
    towers: { squirrel_belfry: towerMetric(), bee_hive: towerMetric() },
  };
  const fired = new Set<TileNode>();
  const record = (sim: GameSim, events: SimEvent[], source: CastSource, elapsed: number, towers: TileNode[]) => {
    for (const event of events) {
      const species = abilitySpecies[event.type];
      if (species) activity.casts[source][species] = (activity.casts[source][species] ?? 0) + 1;
      if (event.type === 'ABILITY_KINDLE_DASH' && event.relit) activity.hareRelights[source]++;
      if (event.type === 'LANTERN_SNUFFED') activity.postsSnuffed++;
      if (event.type !== 'APIARY_STING' && (event.type !== 'PROJECTILE_FIRED' || event.kind !== 'acorn')) continue;
      const tower = sim.grid[event.from.y]?.[event.from.x];
      if (!tower || !isTower(tower.tileId)) continue;
      const metric = activity.towers[tower.tileId];
      metric.attacks++;
      if (!fired.has(tower)) { fired.add(tower); metric.active++; }
    }
    if (elapsed <= 0) return;
    for (const tower of towers) {
      if (!isTower(tower.tileId)) continue;
      const metric = activity.towers[tower.tileId];
      if (!tower.isSnuffed && isTileLitByPosition(sim.grid, tower.gridPos, sim.squads)) {
        metric.litSeconds += elapsed;
        if (hasCrew(sim, tower.gridPos)) metric.crewedLitSeconds += elapsed;
      } else {
        metric.darkSeconds += elapsed;
      }
    }
  };
  return { activity, record };
}

function reserveThreatAbilities(sim: GameSim): SquadSpecies[] {
  const bridgeTiles = getWaveRoutes(sim.wavePlan).filter(route => route.kind !== 'crow').flatMap(route =>
    route.path.filter(pos => sim.grid[pos.y][pos.x].tileId === 'bridge'));
  const reserved: SquadSpecies[] = [];
  for (const squad of sim.squads) {
    const shouldReserve = !squad.isKnockedOut && (squad.species === 'hare' || (squad.species === 'badger' &&
      bridgeTiles.some(pos => gridDist(pos, squad.anchorTile) <= GUARD_CREW_RADIUS)));
    if (sim.reservedAbilities.has(squad.id) !== shouldReserve) sim.toggleReserve(squad.id);
    if (shouldReserve) reserved.push(squad.species);
  }
  return reserved;
}

function castBotNightSpells(sim: GameSim): void {
  if (sim.phase !== 'NIGHT_PHASE' || sim.enemies.length === 0 || !sim.hand.some(c => Boolean(c.spellCardId))) return;
  for (const card of [...sim.hand]) {
    if (!card.spellCardId || sim.berries < card.cost) continue;
    let target: GridPos | null = null;
    if (card.spellCardId === 'kindle') {
      const snuffed = findNearestSnuffedLantern(sim.grid, sim.hearthPos);
      if (snuffed) target = snuffed;
    } else if (card.spellCardId === 'signal_flare') {
      const darkEnemy = sim.enemies.find(e => e.hp > 0 && !sim.isEnemyLit(e) && gridDist(e.pos, sim.hearthPos) <= 4.2);
      if (darkEnemy) target = { x: Math.round(darkEnemy.pos.x), y: Math.round(darkEnemy.pos.y) };
    } else if (card.spellCardId === 'bell_shock') {
      const stoat = sim.enemies.find(e => e.hp > 0 && (e.kind === 'stoat' || e.kind === 'stoat_boss'));
      const cluster = sim.enemies.find(e => e.hp > 0 && sim.enemies.filter(o => o.hp > 0 && gridDist(o.pos, e.pos) <= 2.2).length >= 2);
      const chosen = stoat ?? cluster;
      if (chosen) target = { x: Math.round(chosen.pos.x), y: Math.round(chosen.pos.y) };
    } else if (card.spellCardId === 'creek_surge') {
      const close = sim.enemies.find(e => e.hp > 0 && gridDist(e.pos, sim.hearthPos) <= 2.8);
      if (close) target = { x: Math.round(close.pos.x), y: Math.round(close.pos.y) };
    }
    if (target) {
      sim.selectCard(card.uid);
      sim.castSpellAt(target);
    }
  }
}

function spendReservedAbilities(sim: GameSim) {
  castBotNightSpells(sim);
  for (const squad of sim.squads) {
    if (!sim.reservedAbilities.has(squad.id) || squad.isKnockedOut || squad.abilityCooldownRemaining > 0 || !sim.enemies.length) continue;
    const near = { x: Math.round(squad.pos.x), y: Math.round(squad.pos.y) };
    if (squad.species === 'hare') {
      const post = findNearestSnuffedLantern(sim.grid, near);
      if (post) sim.triggerSquadAbility(squad.id, post);
    } else if (squad.species === 'badger') {
      const ground = sim.enemies.filter(enemy => !enemy.isFlying && enemy.hp > 0 && gridDist(enemy.pos, squad.pos) <= 1.5);
      if (ground.length >= 2 && ground.some(enemy => sim.grid[Math.round(enemy.pos.y)]?.[Math.round(enemy.pos.x)]?.tileId === 'bridge')) {
        sim.triggerSquadAbility(squad.id);
      }
    }
  }
}

function chooseForecastTower(sim: GameSim, buildings: BuildAction[]) {
  let best: { action: BuildAction; position: GridPos; coverage: number } | undefined;
  for (const action of buildings) {
    const { tileId } = action.card;
    if (tileId !== 'squirrel_belfry' && tileId !== 'bee_hive') continue;
    for (const position of action.positions) {
      const { lit, routes } = sim.getTowerWaveForecast(tileId, position);
      if (!lit) continue;
      const coverage = routes.reduce((total, route) => {
        const favored = tileId === 'bee_hive' ? route.kind === 'crow' : route.kind !== 'crow';
        return total + route.count * (favored ? 2 : 1);
      }, 0);
      if (coverage > (best?.coverage ?? 0)) best = { action, position, coverage };
    }
  }
  return best;
}

function scoreSynergyPosition(sim: GameSim, card: TileCard, pos: GridPos): number {
  const tile = sim.grid[pos.y][pos.x];
  const lit = tile.isConnectedToHearth || isTileLitByPosition(sim.grid, pos, sim.squads);
  const hearth = sim.hearthPos;
  const dH = gridDist(pos, hearth);
  const adjCreek = CARDINAL_DIRS.some(d => {
    const t = sim.grid[pos.y + d.y]?.[pos.x + d.x];
    return t && (t.terrain === 'creek' || t.tileId === 'bridge');
  });
  const adjPatch = NEIGHBOR_8_DIRS.some(d => {
    const t = sim.grid[pos.y + d.y]?.[pos.x + d.x];
    return t && t.tileId === 'berry_patch';
  });
  const adjSquad = sim.squads.some(s => !s.isKnockedOut && gridDist(s.anchorTile, pos) <= GUARD_CREW_RADIUS);
  const unlit = sim.landmarks.filter(l => !l.isLit);
  if (card.tileId === 'lantern_post') {
    if (sim.isFrontierMode()) {
      const preview = sim.getPreviewLinks(pos, card.tileId, card.specialCardId);
      const lightReach = TILE_SPECS.lantern_post.baseLightRadius;
      const lightsCreekBank = sim.grid.flat().filter(t =>
        t.tileId === 'empty' && t.terrain !== 'creek' && !t.isCliff && !t.isConnectedToHearth &&
        gridDist(pos, t.gridPos) <= lightReach &&
        CARDINAL_DIRS.some(d => {
          const nt = sim.grid[t.gridPos.y + d.y]?.[t.gridPos.x + d.x];
          return nt && (nt.terrain === 'creek' || nt.tileId === 'bridge');
        })
      ).length;
      const lightsHighGround = sim.grid.flat().filter(t =>
        t.tileId === 'empty' && t.elevation >= HIGH_GROUND_ELEVATION && !t.isCliff && !t.isConnectedToHearth &&
        gridDist(pos, t.gridPos) <= lightReach
      ).length;
      const lightsRichSoil = sim.grid.flat().filter(t =>
        t.isRichSoil && t.tileId === 'empty' && !t.isConnectedToHearth &&
        gridDist(pos, t.gridPos) <= lightReach
      ).length;
      const distUnlit = unlit.length ? Math.min(...unlit.map(l => gridDist(pos, l.gridPos))) : 0;
      return (preview.neighborPositions.length > 0 ? 20 : -20) + preview.wouldLightLandmarks.length * 10 + Math.min(lightsRichSoil, 2) * 5 + Math.min(lightsCreekBank, 3) * 2.5 + Math.min(lightsHighGround, 2) * 2.5 + (unlit.length ? (6 - distUnlit) : 0);
    }
    if (unlit.length > 0) {
      return (lit ? 20 : -5) + (15 - Math.min(...unlit.map(l => gridDist(pos, l.gridPos))) * 3);
    }
    return (lit ? 10 : -5) + (8 - Math.abs(dH - 3.2) * 2) + (adjPatch ? 3 : 0);
  }
  if (card.tileId === 'berry_patch') {
    return (lit ? 14 : -4) + (tile.isRichSoil ? 12 : 0) + (adjCreek ? (card.specialCardId === 'riverside_patch' ? 14 : 8) : 0) + (5 - dH * 0.8);
  }
  if (card.tileId === 'bee_hive') {
    const rc = sim.getTowerWaveForecast(card.tileId, pos).routes.reduce((s, r) => s + r.count * (r.kind === 'crow' ? 2.5 : 1), 0);
    return (lit ? 16 : -6) + (adjPatch ? 10 : 0) + rc * 0.4 + (6 - Math.abs(dH - 2.3) * 1.5);
  }
  if (card.tileId === 'squirrel_belfry') {
    const rc = sim.getTowerWaveForecast(card.tileId, pos).routes.reduce((s, r) => s + r.count * (r.kind === 'crow' ? 0.6 : 1.5), 0);
    return (lit ? 16 : -6) + rc * 0.6 + (tile.elevation >= HIGH_GROUND_ELEVATION ? 4 : 0)
      + (card.specialCardId === 'lookout_belfry' && adjSquad ? 7 : 0) + (6 - Math.abs(dH - 2.2) * 1.2);
  }
  return 0;
}

function scoreTurtlePosition(sim: GameSim, card: TileCard, pos: GridPos): number {
  const tile = sim.grid[pos.y][pos.x];
  const lit = tile.isConnectedToHearth || isTileLitByPosition(sim.grid, pos, sim.squads);
  const dH = gridDist(pos, sim.hearthPos);
  if (card.tileId === 'squirrel_belfry' || card.tileId === 'bee_hive') {
    return (lit ? 20 : -5) - dH * 4;
  }
  if (card.tileId === 'berry_patch') {
    return (lit ? 10 : -2) + dH * 2;
  }
  if (card.tileId === 'lantern_post') {
    return (lit ? 12 : -5) - Math.abs(dH - 2.0) * 2;
  }
  return -dH;
}

function positionTurtleSquads(sim: GameSim): void {
  const routes = getWaveRoutes(sim.wavePlan, sim.hearthPos);
  const avgDir = routes.length
    ? {
      x: routes.reduce((s, r) => s + (r.path[0]?.x ?? sim.hearthPos.x) - sim.hearthPos.x, 0) / routes.length,
      y: routes.reduce((s, r) => s + (r.path[0]?.y ?? sim.hearthPos.y) - sim.hearthPos.y, 0) / routes.length,
    }
    : { x: 1, y: 0 };
  const len = Math.hypot(avgDir.x, avgDir.y) || 1;
  const frontTarget = {
    x: sim.hearthPos.x + (avgDir.x / len) * 1.5,
    y: sim.hearthPos.y + (avgDir.y / len) * 1.5,
  };
  const used = new Set<string>();
  for (const sq of sim.squads) {
    if (sq.isKnockedOut) continue;
    const goal = sq.species === 'squirrel' ? sim.hearthPos : frontTarget;
    let bestTile: GridPos | null = null;
    let bestDist = Infinity;
    for (const t of sim.grid.flat()) {
      const key = `${t.gridPos.x},${t.gridPos.y}`;
      if (used.has(key) || t.tileId === 'cottage') continue;
      if (t.terrain === 'creek' && t.tileId !== 'bridge' && sq.species !== 'otter') continue;
      const d = gridDist(t.gridPos, goal);
      if (d < bestDist) { bestDist = d; bestTile = t.gridPos; }
    }
    if (bestTile) {
      used.add(`${bestTile.x},${bestTile.y}`);
      sim.issueSquadMove(sq.id, bestTile);
    }
  }
}

function repositionSquadsForRoutes(sim: GameSim, preferPatchGuards: boolean): void {
  const routes = getWaveRoutes(sim.wavePlan, sim.hearthPos);
  if (!routes.length) return;
  const used = new Set<string>();
  for (const sq of sim.squads) {
    if (sq.isKnockedOut) continue;
    let bestTile: GridPos | null = null;
    let bestScore = -Infinity;
    for (const t of sim.grid.flat()) {
      const key = `${t.gridPos.x},${t.gridPos.y}`;
      if (used.has(key) || !t.isConnectedToHearth || t.tileId === 'cottage' || t.isCliff) continue;
      if (t.terrain === 'creek' && t.tileId !== 'bridge' && sq.species !== 'otter') continue;
      const dH = gridDist(t.gridPos, sim.hearthPos);
      if (dH > 4.2) continue;
      const highGroundBonus = sq.species === 'squirrel' && t.elevation >= HIGH_GROUND_ELEVATION ? HIGH_GROUND_SQUIRREL_RANGE_BONUS : 0;
      const effectiveRange = sq.range + highGroundBonus;
      const coverage = routes.reduce((s, r) => (r.kind === 'crow' && sq.species !== 'squirrel')
        ? s
        : s + r.count * r.path.slice(0, -1).filter(p => gridDist(p, t.gridPos) <= effectiveRange).length, 0);
      const crewsTower = sim.grid.flat().some(bt =>
        (bt.tileId === 'squirrel_belfry' || bt.tileId === 'bee_hive') && bt.isConnectedToHearth && gridDist(bt.gridPos, t.gridPos) <= GUARD_CREW_RADIUS
      );
      const guardsPatch = preferPatchGuards && sim.grid.flat().some(bt =>
        bt.tileId === 'berry_patch' && bt.isConnectedToHearth && gridDist(bt.gridPos, t.gridPos) <= GUARD_CREW_RADIUS
      );
      const bridgeHold = sq.species !== 'squirrel' && t.tileId === 'bridge' ? 2.5 : 0;
      const score = coverage + (crewsTower ? 3.5 : 0) + (guardsPatch ? 2.0 : 0) + (highGroundBonus > 0 ? 4.0 : 0) + bridgeHold - dH * 0.35;
      if (score > bestScore) { bestScore = score; bestTile = t.gridPos; }
    }
    if (bestTile) {
      used.add(`${bestTile.x},${bestTile.y}`);
      sim.issueSquadMove(sq.id, bestTile);
    }
  }
}

function chooseTrialPost(sim: GameSim): PostMove | undefined {
  const routes = getWaveRoutes(sim.wavePlan);
  function contactScore(squad: SquadState, post: GridPos): number {
    return routes.reduce((total, route) => {
      if (route.kind === 'crow' && squad.species !== 'squirrel') return total;
      // Score attack opportunities before the raiders reach their target.
      const approaches = route.path.slice(0, -1);
      const contactTiles = approaches.filter(pos => gridDist(pos, post) <= squad.range).length;
      return total + route.count * contactTiles;
    }, 0);
  }
  let best: PostMove | undefined;
  let bestGain = 0;
  let bestDistance = Infinity;
  for (const squad of sim.squads) {
    if (squad.isKnockedOut) continue;
    const from = squad.anchorTile;
    const current = contactScore(squad, from);
    for (const tile of sim.grid.flat()) {
      const to = tile.gridPos;
      if (!tile.isConnectedToHearth || gridDist(to, sim.hearthPos) > 3 || tile.tileId === 'cottage') continue;
      if (tile.terrain === 'creek' && tile.tileId !== 'bridge' && squad.species !== 'otter') continue;
      if (sim.squads.some(other => sameTile(other.anchorTile, to))) continue;
      const gain = contactScore(squad, to) - current;
      const distance = gridDist(from, to);
      if (gain <= 0 || gain < bestGain || (gain === bestGain && distance >= bestDistance)) continue;
      best = { squadId: squad.id, from, to };
      bestGain = gain;
      bestDistance = distance;
    }
  }
  return best;
}

export function runHolisticScenario(options: HolisticOptions): HolisticRun {
  const days: DayMetric[] = [];
  const earlyDawns: HolisticRun['earlyDawns'] = [];
  const postTrialDawns: number[] = [];
  let postTrialDay: number | undefined;
  let dawnYield = 0, litPatchYield = 0, endBerries = 0, endPhase = '', endBuildingCount = 0, endSquadLevels: number[] = [];
  let specialStats = { riversideBerries: 0, lookoutShots: 0, beaconExtraLandmarkLinks: 0 };
  let runModifier: GameSim['runModifier'] = null;
  let night = makeNightActivity();
  let nightTowers: TileNode[] = [];
  const specialChoices: SpecialCardId[] = [];
  const positionPolicy: BotPolicy = options.strategy === 'light' ? 'greedy_lantern' : options.strategy === 'expand' ? 'berry_economy' : options.strategy === 'random' ? 'random' : 'tower_defense';
  const dayActions = (sim: GameSim, _policy: BotPolicy, rng: () => number, placed: Record<CardTileKind, number>) => {
    if (options.buildingSurcharge) {
      for (const card of sim.hand) if (card.tileId !== 'cobble_path') card.cost += options.buildingSurcharge;
    }
    const splitUpgrades = sim.usesSquadUpgradeCards();
    const deckUpgrades = sim.usesDeckUpgradeCards();
    const trainingOffered = sim.trainingAvailable && !options.forbidTraining
      && (!deckUpgrades || sim.deckUpgradeCard !== null)
      && sim.squads.some(squad => sim.canEquipSquadUpgrade(squad));
    const priority = sim.day <= OPENING_PRIORITY_DAYS ? options.openingPriority : undefined;
    const day: DayMetric = { day: sim.day, startBerries: sim.berries, endBerries: 0, builds: 0, buildingUpgrades: 0, trainings: 0, repairs: 0, feasts: 0,
      spendBuild: 0, spendBuildingUpgrade: 0, spendTrain: 0, spendRepair: 0, spendFeast: 0,
      deck: sim.isFrontierMode() ? undefined : { drawn: sim.hand.length + Number(sim.deckUpgradeCard !== null), left: 0, used: 0 },
      duskUsefulKinds: [],
      repairNeeded: sim.hasAnythingToRepair(), repairUnaffordable: false,
      repairResults: { postsRelit: 0, towersPowered: 0, patchesLit: 0, landmarksLit: 0, hearthHp: 0, lanternHp: 0, otherBuildingHp: 0, berriesForLightOrHearth: 0 },
      decisionPoints: 0, choicePoints: 0, specialChoicePoints: 0, specialChosenPoints: 0, buildTrainPoints: 0, buildTrainChosenTrain: 0, buildTrainChosenBuild: 0, choiceSum: 0, choicesAtStart: 0,
      waveArchetype: sim.wavePlan.archetype, boardPlacements: 0, hearthBeforeNight: 0, trainingTradeoffPoints: 0, trainingTradeoffChosenTrain: 0, trainingTradeoffChosenBuild: 0, forcedOpeningChoice: false,
      towersAtDusk: { acorn: 0, hive: 0, upgraded: 0, nearHearth: 0, totalHearthDistance: 0, positions: [] },
      startKinds: [], chosenKinds: [], specialDrawn: sim.hand.flatMap(card => card.specialCardId ? [card.specialCardId] : []), specialPlayed: [], berryPatches: 0, litPatches: 0 };
    day.repairUnaffordable = day.repairNeeded && sim.berries < sim.getRepairCost() && (!sim.isFrontierMode() ||
      !sim.grid.flat().some(tile => { const cost = sim.getTileRepairCost(tile.gridPos); return cost !== null && sim.berries >= cost; }));
    const eligibleSquads = () => sim.squads.filter(squad => !squad.isKnockedOut && sim.canEquipSquadUpgrade(squad));
    const minTrainingCost = () => {
      const list = eligibleSquads();
      return list.length ? Math.min(...list.map(squad => sim.getTrainingCost(squad.level))) : sim.getTrainingCost();
    };
    const waveAware = options.upgradePolicy === 'wave_aware';
    const waveObjective = sim.wavePlan.objective;
    let postMove: PostMove | undefined;
    const actions = (): Action[] => {
      const list: Action[] = [];
      for (const card of sim.hand) {
        if (card.spellCardId) continue;
        if (sim.day < (options.towerStartDay ?? 1) && (card.tileId === 'squirrel_belfry' || card.tileId === 'bee_hive')) continue;
        if (card.cost > sim.berries) continue;
        const positions = getValidPositionsForCard(sim, card);
        if (!positions.length) continue;
        const waveBonus = waveAware
          ? (waveObjective === 'harvest' && card.tileId === 'bee_hive' ? 1.5
            : waveObjective === 'lantern' && card.tileId === 'squirrel_belfry' ? 1.0
              : waveObjective === 'hearth' && card.tileId === 'squirrel_belfry' ? 0.8 : 0)
          : 0;
        let score: number;
        if (options.strategy === 'random') {
          score = 1;
        } else if (options.strategy === 'synergy') {
          const litLanterns = sim.grid.flat().filter(t => t.tileId === 'lantern_post' && !t.isSnuffed).length;
          const patchCount = sim.grid.flat().filter(t => t.tileId === 'berry_patch').length;
          const towerCount = sim.grid.flat().filter(t => t.tileId === 'squirrel_belfry' || t.tileId === 'bee_hive').length;
          const needsCrows = sim.wavePlan.groups.some(gr => (gr.enemyCounts.crow ?? 0) > 0);
          const unlitLandmarks = sim.landmarks.some(l => !l.isLit);
          if (sim.isFrontierMode()) {
            const hasLitEmptyTile = sim.grid.flat().some(t => t.tileId === 'empty' && t.terrain !== 'creek' && !t.isCliff && !t.landmarkId && t.isConnectedToHearth);
            if (card.tileId === 'lantern_post') {
              score = (!hasLitEmptyTile && towerCount < 3) || (unlitLandmarks && sim.day <= 4) ? 7.4 : (unlitLandmarks ? 6.2 : (litLanterns < 5 ? 5.0 : 3.0));
            } else if (card.tileId === 'berry_patch') {
              score = hasLitEmptyTile && patchCount < (sim.day <= 3 ? 3 : 5) ? (sim.day <= 3 ? 7.2 : 5.6) : (hasLitEmptyTile ? 4.2 : 2.5);
            } else if (card.tileId === 'squirrel_belfry') {
              score = hasLitEmptyTile ? (towerCount < sim.day ? 7.8 : 6.6) : 3.2;
            } else if (card.tileId === 'bee_hive') {
              score = hasLitEmptyTile ? (needsCrows ? 7.9 : 5.7) : 2.8;
            } else {
              score = 2;
            }
          } else {
            if (card.tileId === 'squirrel_belfry') score = sim.day <= 2 ? 6.5 : 7.5;
            else if (card.tileId === 'bee_hive') score = needsCrows ? 7.2 : 5.5;
            else if (card.tileId === 'berry_patch') score = sim.day <= 4 ? 7.0 : 4.5;
            else if (card.tileId === 'lantern_post') score = unlitLandmarks ? (sim.day <= 3 ? 6.8 : 6.0) : 3.2;
            else score = 4;
          }
          if (card.specialCardId) score += 1.5;
        } else if (options.strategy === 'turtle') {
          if (sim.isFrontierMode()) {
            const needsCrows = sim.wavePlan.groups.some(gr => (gr.enemyCounts.crow ?? 0) > 0);
            const tiles = sim.grid.flat();
            const hiveCount = tiles.filter(t => t.tileId === 'bee_hive').length;
            const acornCount = tiles.filter(t => t.tileId === 'squirrel_belfry').length;
            const patchCount = tiles.filter(t => t.tileId === 'berry_patch').length;
            const litLanterns = tiles.filter(t => t.tileId === 'lantern_post' && !t.isSnuffed).length;
            const hasLitEmptyTile = tiles.some(t => t.tileId === 'empty' && t.terrain !== 'creek' && !t.isCliff && !t.landmarkId && t.isConnectedToHearth);
            if (card.tileId === 'bee_hive') score = hasLitEmptyTile && needsCrows && hiveCount < Math.max(2, Math.floor(sim.day / 2)) ? 8.2 : (hasLitEmptyTile ? 4.8 : 2.5);
            else if (card.tileId === 'squirrel_belfry') score = hasLitEmptyTile ? (acornCount < 4 ? 7.6 : 5.4) : 2.8;
            else if (card.tileId === 'berry_patch') score = hasLitEmptyTile && sim.day <= 4 && patchCount < 2 ? 6.2 : 3.8;
            else if (card.tileId === 'lantern_post') score = (!hasLitEmptyTile && litLanterns < 5) ? 7.0 : 2.8;
            else score = 2;
          } else {
            if (card.tileId === 'squirrel_belfry') score = 8;
            else if (card.tileId === 'bee_hive') score = 6.5;
            else if (card.tileId === 'berry_patch') score = sim.day <= 4 ? 6.0 : 4.2;
            else if (card.tileId === 'lantern_post') score = 2.8;
            else score = 2;
          }
        } else if (options.strategy === 'adaptive') {
          const tiles = sim.grid.flat();
          const litLanterns = tiles.filter(t => t.tileId === 'lantern_post' && !t.isSnuffed).length;
          const patchCount = tiles.filter(t => t.tileId === 'berry_patch').length;
          const acornCount = tiles.filter(t => t.tileId === 'squirrel_belfry').length;
          const hiveCount = tiles.filter(t => t.tileId === 'bee_hive').length;
          const needsCrows = sim.wavePlan.groups.some(gr => (gr.enemyCounts.crow ?? 0) > 0);
          const unlitLandmarks = sim.landmarks.some(l => !l.isLit);
          const hasLitEmptyTile = tiles.some(t => t.tileId === 'empty' && t.terrain !== 'creek' && !t.isCliff && !t.landmarkId && t.isConnectedToHearth);
          const mod = sim.runModifier;
          const hasSpecial = (id: SpecialCardId) => sim.unlockedSpecialCards.includes(id);
          const wantsHives = mod === 'crow_season' || needsCrows || hasSpecial('briar_hive');
          const wantsLanterns = mod === 'long_nights' || hasSpecial('beacon_lantern') || hasSpecial('watchfire_post');
          const wantsPatches = mod === 'wild_harvest' || hasSpecial('riverside_patch') || hasSpecial('bramble_patch');
          if (card.specialCardId === 'briar_hive') score = hasLitEmptyTile ? (wantsHives ? 8.4 : 7.0) : 3.0;
          else if (card.specialCardId === 'riverside_patch') score = hasLitEmptyTile && patchCount < (wantsPatches ? 6 : 4) ? 8.1 : 4.0;
          else if (card.specialCardId === 'bramble_patch') score = hasLitEmptyTile && (needsCrows || wantsPatches) && patchCount < 5 ? 7.9 : 3.8;
          else if (card.specialCardId === 'watchfire_post') score = (!hasLitEmptyTile || litLanterns < 5) ? 7.8 : 5.2;
          else if (card.specialCardId === 'beacon_lantern') score = (!hasLitEmptyTile || unlitLandmarks) ? 8.0 : 4.2;
          else if (card.specialCardId === 'lookout_belfry') score = hasLitEmptyTile && acornCount < 4 ? 7.7 : 4.8;
          else if (card.tileId === 'lantern_post') score = !hasLitEmptyTile ? 7.6 : (unlitLandmarks && wantsLanterns && litLanterns < 6 ? 7.5 : (litLanterns < 4 ? 6.2 : 2.6));
          else if (card.tileId === 'berry_patch') score = hasLitEmptyTile && patchCount < (wantsPatches ? 5 : 3) ? (mod === 'wild_harvest' ? 7.6 : (sim.day <= 3 ? 7.0 : 5.4)) : 2.4;
          else if (card.tileId === 'bee_hive') score = hasLitEmptyTile && wantsHives && hiveCount < Math.max(2, Math.floor(sim.day / 2) + (mod === 'crow_season' ? 1 : 0)) ? 7.9 : (hasLitEmptyTile && hiveCount < 2 ? 6.4 : 2.8);
          else if (card.tileId === 'squirrel_belfry') score = hasLitEmptyTile && acornCount < (mod === 'trail_pack' ? 4 : 3) ? (mod === 'wild_harvest' ? 6.0 : 7.4) : 2.8;
          else score = 2;
        } else if (sim.isFrontierMode()) {
          const tiles = sim.grid.flat();
          const litLanterns = tiles.filter(t => t.tileId === 'lantern_post' && !t.isSnuffed).length;
          const patchCount = tiles.filter(t => t.tileId === 'berry_patch').length;
          const acornCount = tiles.filter(t => t.tileId === 'squirrel_belfry').length;
          const hiveCount = tiles.filter(t => t.tileId === 'bee_hive').length;
          const needsCrows = sim.wavePlan.groups.some(gr => (gr.enemyCounts.crow ?? 0) > 0);
          const unlitLandmarks = sim.landmarks.some(l => !l.isLit);
          const hasLitEmptyTile = tiles.some(t => t.tileId === 'empty' && t.terrain !== 'creek' && !t.isCliff && !t.landmarkId && t.isConnectedToHearth);
          const base = buildingScores[options.strategy][card.tileId] + waveBonus;
          const targets: Record<Exclude<Strategy, 'random' | 'synergy' | 'turtle' | 'adaptive'>, { lantern: number; patch: number; acorn: number; hive: number }> = {
            balanced: { lantern: 4, patch: 3, acorn: 3, hive: needsCrows ? Math.max(2, Math.floor(sim.day / 2)) : 1 },
            expand: { lantern: 4, patch: 6, acorn: 2, hive: needsCrows ? 2 : 1 },
            defend: { lantern: 3, patch: 2, acorn: 5, hive: needsCrows ? Math.max(2, Math.floor(sim.day / 2)) : 1 },
            light: { lantern: 7, patch: 2, acorn: 2, hive: needsCrows ? 2 : 1 },
            train: { lantern: 4, patch: 2, acorn: 2, hive: needsCrows ? 2 : 1 },
          };
          const target = targets[options.strategy];
          if (card.tileId === 'lantern_post') {
            score = !hasLitEmptyTile ? 7.6 : (unlitLandmarks && options.strategy === 'light' ? 7.9 : (litLanterns < target.lantern ? base + 1.2 : 2.6));
          } else if (card.tileId === 'berry_patch') {
            score = hasLitEmptyTile && patchCount < target.patch ? (options.strategy === 'expand' ? 7.8 : base + (sim.day <= 3 ? 1.5 : 0.6)) : 2.4;
          } else if (card.tileId === 'bee_hive') {
            score = hasLitEmptyTile && needsCrows && hiveCount < target.hive ? 7.9 : (hasLitEmptyTile && hiveCount < target.hive ? base + 0.8 : 2.8);
          } else if (card.tileId === 'squirrel_belfry') {
            score = hasLitEmptyTile && acornCount < target.acorn ? (options.strategy === 'defend' ? 7.8 : base + 1.0) : 2.8;
          } else {
            score = 2;
          }
          score += (card.specialCardId ? 1.1 : 0) - card.cost * 0.1;
        } else {
          score = buildingScores[options.strategy][card.tileId] + waveBonus + (card.tileId === 'berry_patch' && sim.day <= 3 ? 0.7 : 0) + (card.specialCardId ? 1.1 : 0) - card.cost * 0.12;
        }
        list.push({ kind: card.tileId, card, positions, score });
      }
      if (trainingOffered && sim.trainingAvailable) {
        const affordable = eligibleSquads().filter(squad => sim.berries >= sim.getTrainingCost(squad.level));
        const squad = affordable.sort((a, b) => {
          if (waveAware && waveObjective === 'harvest') {
            const aSquirrel = a.species === 'squirrel' ? 1 : 0;
            const bSquirrel = b.species === 'squirrel' ? 1 : 0;
            if (aSquirrel !== bSquirrel) return bSquirrel - aSquirrel;
          }
          return options.strategy === 'train' ? b.level - a.level : a.level - b.level;
        })[0];
        if (squad) {
          let upgrade: SquadUpgrade | undefined;
          if (splitUpgrades) {
            if (deckUpgrades) {
              upgrade = sim.deckUpgradeCard ?? undefined;
            } else if (priority === 'armor' || priority === 'attack') {
              upgrade = priority;
            } else if (waveAware && waveObjective === 'hearth' && (squad.species === 'badger' || squad.species === 'otter')) {
              upgrade = squad.hp < squad.maxHp * 0.85 || squad.cardUpgrade !== 'armor' ? 'armor' : 'attack';
            } else if (waveAware && (waveObjective === 'harvest' || waveObjective === 'lantern')) {
              upgrade = 'attack';
            } else {
              upgrade = squad.hp < squad.maxHp * 0.65 ? 'armor' : 'attack';
            }
          }
          const squadCost = sim.getTrainingCost(squad.level);
          const trainScore = options.strategy === 'synergy'
            ? (squad.hp < squad.maxHp * 0.6 ? 8.5 : (sim.day >= 3 ? 6.2 : 4.2))
            : options.strategy === 'adaptive'
              ? (sim.runModifier === 'trail_pack' ? (squad.level < 3 ? 8.2 : 6.0) : (squad.hp < squad.maxHp * 0.6 ? 8.0 : 5.2))
              : options.strategy === 'turtle'
                ? (squad.hp < squad.maxHp * 0.6 ? 7.5 : 5.2)
                : options.strategy === 'train' ? 9 : 4.5 - (squad.level - 1) * 0.4 - (squadCost - sim.getTrainingCost()) * 0.25;
          list.push({ kind: 'train', squadId: squad.id, upgrade, score: trainScore });
        }
      }
      if (sim.isFrontierMode() && options.strategy !== 'random') {
        for (const t of sim.grid.flat()) {
          const info = sim.getBuildingUpgradeInfo(t.gridPos);
          if (!info || sim.berries < info.cost) continue;
          let uScore = 0;
          if (info.tileId === 'berry_patch' && t.isConnectedToHearth && !t.wasDamagedThisNight) {
            const irrigated = [[1,0],[-1,0],[0,1],[0,-1]].some(([dx,dy]) => {
              const nt = sim.grid[t.gridPos.y + dy]?.[t.gridPos.x + dx];
              return nt && (nt.terrain === 'creek' || nt.tileId === 'bridge');
            });
            uScore = irrigated && sim.day <= 6 ? 7.1 : 4.6;
          } else if (info.tileId === 'squirrel_belfry' && t.isConnectedToHearth) {
            uScore = sim.day >= 3 ? 6.9 : 5.0;
          } else if (info.tileId === 'bee_hive' && t.isConnectedToHearth) {
            uScore = sim.wavePlan.groups.some(gr => (gr.enemyCounts.crow ?? 0) > 0) ? 7.0 : 5.2;
          } else if (info.tileId === 'lantern_post' && t.isConnectedToHearth && !t.isSnuffed) {
            uScore = sim.landmarks.some(l => !l.isLit) ? 6.2 : 3.4;
          }
          if (options.strategy === 'expand' && info.tileId === 'berry_patch') uScore += 1.2;
          if (options.strategy === 'defend' && isTower(info.tileId)) uScore += 1.2;
          if (options.strategy === 'light' && info.tileId === 'lantern_post') uScore += 2.0;
          if (options.preferStaffedTowerUpgrades && uScore > 0 && isTower(info.tileId) && hasCrew(sim, t.gridPos)) uScore += 2;
          if (uScore > 0) list.push({ kind: 'upgrade_building', pos: t.gridPos, score: uScore });
        }
      }
      if (sim.hasAnythingToRepair()) {
        if (sim.berries >= sim.getRepairCost()) {
          list.push({ kind: 'repair', score: 10 });
        } else if (sim.isFrontierMode()) {
          let bestPos: GridPos | null = null;
          let bestCost = Infinity;
          let bestPrio = -1;
          for (const t of sim.grid.flat()) {
            const c = sim.getTileRepairCost(t.gridPos);
            if (c === null || sim.berries < c) continue;
            const prio = t.tileId === 'lantern_post' && t.isSnuffed ? 3 : t.tileId === 'berry_patch' ? 2 : 1;
            if (prio > bestPrio || (prio === bestPrio && c < bestCost)) {
              bestPrio = prio;
              bestCost = c;
              bestPos = t.gridPos;
            }
          }
          if (bestPos) list.push({ kind: 'repair_tile', pos: bestPos, score: 9.8 });
        }
      }
      const feast = sim.getFeastOfferingAmount();
      if (sim.feastAvailable && feast > 0 && sim.berries >= feast) list.push({ kind: 'feast', score: options.strategy === 'expand' ? 6 : 0.8 });
      return list;
    };
    for (let guard = 0; guard < 12 && sim.phase === 'DAY_PHASE'; guard++) {
      const candidates = actions();
      const distinct = [...new Set(candidates.map(a => 'card' in a && a.card.specialCardId ? a.card.specialCardId : a.kind))];
      if (guard === 0) { day.startKinds = distinct; day.choicesAtStart = distinct.length; }
      if (!candidates.length) break;
      day.decisionPoints++; day.choiceSum += distinct.length;
      if (distinct.length >= 2) day.choicePoints++;
      const specialChoice = candidates.some(a => 'card' in a && a.card.specialCardId) && candidates.some(a => !('card' in a) || !a.card.specialCardId);
      if (specialChoice) day.specialChoicePoints++;
      if (distinct.includes('train') && candidates.some(a => 'card' in a)) day.buildTrainPoints++;
      const trainAction = candidates.find(a => a.kind === 'train');
      const trainActionCost = trainAction ? sim.getTrainingCost(sim.squads.find(s => s.id === trainAction.squadId)?.level) : minTrainingCost();
      const competingBuildings = distinct.includes('train')
        ? candidates.filter((action): action is BuildAction => 'card' in action && action.card.tileId !== 'cobble_path' && action.card.cost + trainActionCost > sim.berries)
        : [];
      if (competingBuildings.length > 0) day.trainingTradeoffPoints++;
      const atOpeningTradeoff = sim.day === 1 && !day.forcedOpeningChoice && competingBuildings.length > 0;
      let choice: Action = options.strategy === 'random'
        ? candidates[Math.floor(rng() * candidates.length)]
        : candidates.sort((a, b) => b.score - a.score)[0];
      let forceOpening = false;
      let forecastPosition: GridPos | undefined;
      let priorityAction: Action | undefined;
      if (priority && !day.openingPriorityPlayed) {
        if (priority === 'tower') {
          priorityAction = candidates.find(action => action.kind === 'squirrel_belfry' || action.kind === 'bee_hive');
        } else {
          priorityAction = candidates.find(action => action.kind === (priority === 'harvest' ? 'berry_patch' : 'train'));
        }
        if (priorityAction && choice.kind !== 'repair') choice = priorityAction;
      }
      if (atOpeningTradeoff && (options.openingTradeoffChoice === 'train' || options.openingTradeoffChoice === 'build')) {
        forceOpening = true;
        choice = options.openingTradeoffChoice === 'train'
          ? candidates.find(action => action.kind === 'train')!
          : competingBuildings.sort((a, b) => b.score - a.score)[0];
      }
      const trial = options.postTrial;
      const trialDay = trial?.multiLane
        ? sim.day >= 2 && sim.day <= 4 && sim.wavePlan.groups.filter(group => Object.values(group.enemyCounts).some(count => count > 0)).length > 1
        : sim.day === 1;
      const atPostTrial = trial && trialDay && postTrialDay === undefined && competingBuildings.length > 0;
      const atForecastPurchase = atOpeningTradeoff && (
        options.openingTradeoffChoice === 'forecast_tower' || options.openingTradeoffChoice === 'forecast_tower_normal_site'
      );
      if ((atPostTrial || atForecastPurchase) && choice.kind === 'train') {
        const tower = chooseForecastTower(sim, competingBuildings);
        if (tower) {
          if (atPostTrial) {
            postTrialDay = sim.day;
            day.postTrial = { spend: trial.spend, crows: sim.wavePlan.groups.some(group => (group.enemyCounts.crow ?? 0) > 0) };
            // Choose from the same board before any of the three purchases.
            if (trial.move) postMove = chooseTrialPost(sim);
            if (trial.spend === 'bank') break;
          }
          if (!atPostTrial || trial.spend !== 'train') {
            choice = tower.action;
            forecastPosition = tower.position;
            forceOpening = true;
          }
        }
      }
      if (!forceOpening && options.strategy !== 'random' && choice.score < 1) break;
      const before = sim.berries;
      let ok = false;
      if ('card' in choice) {
        let positions = choice.positions;
        if (choice.card.specialCardId === 'riverside_patch') {
          const irrigated = positions.filter(pos => [[1,0],[-1,0],[0,1],[0,-1]].some(([dx,dy]) => {
            const t = sim.grid[pos.y + dy]?.[pos.x + dx]; return t && (t.terrain === 'creek' || t.tileId === 'bridge');
          }));
          if (irrigated.length) positions = irrigated;
        } else if (choice.card.specialCardId === 'lookout_belfry') {
          const near = positions.filter(pos => hasCrew(sim, pos));
          if (near.length) positions = near;
        }
        // Use the same placement jitter in both tower branches so the purchase
        // and site are the only intentional changes at the fork.
        const useSmartPlacement = options.strategy === 'synergy' || (sim.isFrontierMode() && options.strategy !== 'random' && options.strategy !== 'turtle');
        const smartPosition = useSmartPlacement && positions.length
          ? [...positions].sort((a, b) => scoreSynergyPosition(sim, choice.card, b) - scoreSynergyPosition(sim, choice.card, a))[0]
          : options.strategy === 'turtle' && positions.length
            ? [...positions].sort((a, b) => scoreTurtlePosition(sim, choice.card, b) - scoreTurtlePosition(sim, choice.card, a))[0]
            : null;
        const normalPosition = smartPosition ?? chooseTilePosition(sim, positionPolicy, choice.card, positions, rng);
        const pos = options.openingTradeoffChoice === 'forecast_tower' && forecastPosition ? forecastPosition : normalPosition;
        const beforeRelight = pos && sim.grid[pos.y][pos.x].tileId === 'lantern_post' ? repairState(sim) : undefined;
        if (pos) { sim.selectCard(choice.card.uid); ok = sim.placeCardAt(pos); }
        if (ok) {
          if (day.deck && !beforeRelight) day.deck.used++;
          if (choice.card.specialCardId) day.specialPlayed.push(choice.card.specialCardId);
          if (beforeRelight) {
            recordRepair(day, sim, before, beforeRelight);
          } else {
            day.builds++;
            placed[choice.card.tileId]++;
            day.spendBuild += before - sim.berries;
          }
        }
        if (ok && pos && forecastPosition && (choice.card.tileId === 'squirrel_belfry' || choice.card.tileId === 'bee_hive')) {
          day.forecastTower = { kind: choice.card.tileId, position: pos };
        }
      } else if (choice.kind === 'train') {
        ok = sim.upgradeSquad(choice.squadId, choice.upgrade);
        if (ok) {
          day.trainings++;
          if (day.deck && deckUpgrades) day.deck.used++;
          day.spendTrain += before - sim.berries;
          if (choice.upgrade) day.squadUpgradePlayed = choice.upgrade;
        }
      } else if (choice.kind === 'upgrade_building') {
        ok = sim.upgradeBuildingAt(choice.pos);
        if (ok) { day.buildingUpgrades++; day.spendBuildingUpgrade += before - sim.berries; }
      } else if (choice.kind === 'repair_tile' || choice.kind === 'repair') {
        const previous = repairState(sim);
        ok = choice.kind === 'repair_tile' ? sim.repairTileAt(choice.pos) : sim.repairAll();
        if (ok) recordRepair(day, sim, before, previous);
      } else {
        ok = sim.offerFeastBerries();
        if (ok) { day.feasts++; day.spendFeast += before - sim.berries; }
      }
      if (!ok) break;
      if (choice === priorityAction) day.openingPriorityPlayed = priority;
      if (forceOpening) day.forcedOpeningChoice = true;
      if (competingBuildings.length > 0) {
        if (choice.kind === 'train') day.trainingTradeoffChosenTrain++;
        else if ('card' in choice && competingBuildings.includes(choice)) day.trainingTradeoffChosenBuild++;
      }
      if (specialChoice && 'card' in choice && choice.card.specialCardId) day.specialChosenPoints++;
      if (distinct.includes('train') && candidates.some(a => 'card' in a)) {
        if (choice.kind === 'train') day.buildTrainChosenTrain++;
        else if ('card' in choice) day.buildTrainChosenBuild++;
      }
      day.chosenKinds.push('card' in choice && choice.card.specialCardId ? choice.card.specialCardId : choice.kind);
      if (day.postTrial) break;
    }
    if (day.postTrial && postMove && sim.issueSquadMove(postMove.squadId, postMove.to)) day.postTrial.move = postMove;
    else if (options.strategy === 'turtle') positionTurtleSquads(sim);
    else if (options.strategy === 'synergy' || (sim.isFrontierMode() && options.strategy !== 'random')) repositionSquadsForRoutes(sim, options.preferPatchGuards ?? true);
    day.endBerries = sim.berries;
    if (day.deck) day.deck.left = sim.hand.length + Number(sim.deckUpgradeCard !== null);
    const tiles = sim.grid.flat();
    day.duskUsefulKinds = usefulDuskPurchases(sim, tiles, trainingOffered);
    for (const tile of tiles) if (tile.tileId === 'berry_patch' && tile.placed) {
      day.berryPatches++;
      if (tile.isConnectedToHearth || isTileLitByPosition(sim.grid, tile.gridPos, sim.squads)) day.litPatches++;
    }
    day.boardPlacements = tiles.filter(tile => tile.placed && tile.tileId !== 'empty' && tile.tileId !== 'hearth').length;
    night = makeNightActivity();
    nightTowers = tiles.filter(tile => isTower(tile.tileId));
    for (const tower of nightTowers) {
      day.towersAtDusk.positions.push(tower.gridPos);
      if (tower.tileId === 'squirrel_belfry') day.towersAtDusk.acorn++;
      else day.towersAtDusk.hive++;
      if (tower.tier === 2) day.towersAtDusk.upgraded++;
      const distance = gridDist(tower.gridPos, sim.hearthPos);
      day.towersAtDusk.totalHearthDistance += distance;
      if (distance <= HEARTH_LIGHT_RADIUS) day.towersAtDusk.nearHearth++;
    }
    day.hearthBeforeNight = sim.hearthHp;
    days.push(day);
  };
  const result = simulateSingleRun({ seed: options.seed, charterId: options.charterId, seasonTheme: options.seasonTheme ?? 'autumn',
    policy: 'tower_defense', economy: 'berry-cards', openingBerries: options.openingBerries, specialCardsEnabled: options.specialsEnabled, berryCardRules: options.berryCardRules, dayActions,
    onNightStart: options.nightPolicy === 'reserve_for_threat' ? sim => { night.activity.reserved = reserveThreatAbilities(sim); } : undefined,
    nightCommand: options.nightPolicy === 'reserve_for_threat' ? spendReservedAbilities :
      options.nightPolicy === 'auto_only' ? () => {} : castBotNightSpells,
    onNightStep: (sim, events, source, elapsed) => night.record(sim, events, source, elapsed, nightTowers),
    chooseSpecialCard: (choices, sim) => {
      const preferred: Record<Strategy, SpecialCardId[]> = {
        balanced: ['prism_post', 'watchfire_post', 'briar_hive', 'beacon_lantern', 'riverside_patch', 'lookout_belfry', 'bramble_patch'],
        expand: ['riverside_patch', 'bramble_patch', 'beacon_lantern', 'prism_post', 'watchfire_post', 'briar_hive', 'lookout_belfry'],
        defend: ['watchfire_post', 'prism_post', 'briar_hive', 'lookout_belfry', 'bramble_patch', 'beacon_lantern', 'riverside_patch'],
        light: ['prism_post', 'beacon_lantern', 'watchfire_post', 'bramble_patch', 'riverside_patch', 'briar_hive', 'lookout_belfry'],
        train: ['lookout_belfry', 'briar_hive', 'prism_post', 'watchfire_post', 'riverside_patch', 'beacon_lantern', 'bramble_patch'],
        synergy: ['prism_post', 'briar_hive', 'riverside_patch', 'watchfire_post', 'bramble_patch', 'lookout_belfry', 'beacon_lantern'],
        turtle: ['watchfire_post', 'briar_hive', 'bramble_patch', 'lookout_belfry', 'prism_post', 'riverside_patch', 'beacon_lantern'],
        adaptive: ['prism_post', 'briar_hive', 'riverside_patch', 'beacon_lantern', 'watchfire_post', 'bramble_patch', 'lookout_belfry'],
        random: [...SPECIAL_CARD_IDS],
      };
      const modOrder: Partial<Record<NonNullable<GameSim['runModifier']>, SpecialCardId[]>> = {
        crow_season: ['bramble_patch', 'briar_hive', 'prism_post', 'watchfire_post', 'beacon_lantern', 'riverside_patch', 'lookout_belfry'],
        long_nights: ['beacon_lantern', 'prism_post', 'watchfire_post', 'briar_hive', 'riverside_patch', 'lookout_belfry', 'bramble_patch'],
        wild_harvest: ['riverside_patch', 'bramble_patch', 'beacon_lantern', 'prism_post', 'briar_hive', 'watchfire_post', 'lookout_belfry'],
        trail_pack: ['prism_post', 'lookout_belfry', 'briar_hive', 'watchfire_post', 'bramble_patch', 'riverside_patch', 'beacon_lantern'],
      };
      const order = options.forceSpecial
        ? [options.forceSpecial, ...SPECIAL_CARD_IDS]
        : (options.strategy === 'adaptive' && sim.runModifier && modOrder[sim.runModifier])
          ? modOrder[sim.runModifier]!
          : preferred[options.strategy];
      const chosen = options.strategy === 'random' && !options.forceSpecial ? choices[(options.seed + sim.day) % choices.length] : order.find(id => choices.includes(id))!;
      specialChoices.push(chosen); return chosen;
    },
    afterNight: sim => {
      const day = days.at(-1);
      if (!day || day.day !== sim.day) return;
      const tiles = sim.grid.flat();
      day.nightOutcome = {
        hearthHp: sim.hearthHp,
        hearthMaxHp: sim.hearthMaxHp,
        damagedPatches: tiles.filter(tile => tile.tileId === 'berry_patch' && tile.wasDamagedThisNight).length,
        snuffedLanterns: tiles.filter(tile => tile.tileId === 'lantern_post' && tile.isSnuffed && tile.wasDamagedThisNight).length,
        dawnBerries: sim.phase === 'DAWN_PHASE' ? sim.dawnReport?.totalBerriesEarned ?? null : null,
        activity: night.activity,
      };
    },
    dawnActions: sim => {
      const report = sim.dawnReport;
      if (!report) return;
      dawnYield += report.totalBerriesEarned;
      litPatchYield += report.berryPatchBonus;
      if (sim.day <= 2) earlyDawns.push({ hearthHp: sim.hearthHp, landmarksLit: report.landmarksLit, berriesEarned: report.totalBerriesEarned });
      if (postTrialDay !== undefined && sim.day >= postTrialDay && sim.day <= postTrialDay + 1) postTrialDawns.push(sim.hearthHp);
    },
    onFinish: sim => { runModifier = sim.runModifier; endBerries = sim.berries; endPhase = sim.phase; endBuildingCount = sim.grid.flat().filter(tile => tile.placed && tile.tileId !== 'empty' && tile.tileId !== 'hearth').length; endSquadLevels = sim.squads.map(s => s.level); specialStats = { ...sim.specialCardStats }; },
  });
  return { seed: options.seed, charterId: options.charterId, strategy: options.strategy, runModifier, result, days, dawnYield, litPatchYield, specialChoices, specialStats, endBerries, endPhase, endBuildingCount, endSquadLevels, earlyDawns, postTrialDawns };
}

export function actionEntropy(counts: number[]): { entropyBits: number; effectiveKinds: number } {
  const total = counts.reduce((a, b) => a + b, 0);
  if (!total) return { entropyBits: 0, effectiveKinds: 0 };
  const entropyBits = -counts.filter(n => n > 0).reduce((sum, n) => { const p = n / total; return sum + p * Math.log2(p); }, 0);
  return { entropyBits, effectiveKinds: 2 ** entropyBits };
}
