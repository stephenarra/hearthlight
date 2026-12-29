import { planFields, transferBuilding, type PlanningSave } from './planning';
import { RELOCATION_COST } from './constants';
import {
  ACORN_VOLLEY_RANGE,
  ALL_BOON_IDS,
  ALL_RUN_MODIFIER_IDS,
  APIARY_DAMAGE_BONUS,
  APIARY_SPEED_BONUS,
  BEE_HIVE_CROW_MULT,
  BEE_HIVE_DAMAGE,
  BEE_HIVE_INTERVAL,
  BEE_HIVE_RANGE,
  BELFRY_DAMAGE_VALUE,
  BELFRY_RANGE,
  BUILDING_UPGRADE_SPECS,
  CARDINAL_DIRS,
  CHARTER_EXCLUSIVE_BOON_IDS,
  CHARTER_SPECS,
  COBBLE_PATH_SQUAD_SPEED_MULT,
  COMBAT_STEP_SECONDS,
  CREEK_SPLASH_DMG,
  CREEK_SPLASH_SLOW_DUR,
  CREEK_SPLASH_SLOW_FAC,
  DECK_WEIGHTS,
  ENEMY_SPECS,
  FEAST_OFFERING_STEP,
  FOG_LIGHT_MULTIPLIER,
  FRONTIER_PALETTE_ORDER,
  GRID_SIZE,
  GUARD_CREW_RADIUS,
  HARVEST_OFFERING_GOAL,
  HEARTH_POS,
  HIGH_GROUND_ELEVATION,
  HIGH_GROUND_SQUIRREL_DAMAGE_MULT,
  HIGH_GROUND_SQUIRREL_RANGE_BONUS,
  ILLUMINATION_HOLD_NIGHTS,
  LANDMARK_SPECS,
  LIT_SQUAD_ATTACK_SPEED_BONUS,
  MAX_DAYS,
  OAK_RANGE,
  OTTER_AUTO_KNOCKBACK_CD,
  PATROL_LEASH_RADIUS,
  PLACEMENTS_PER_DAY,
  PRISM_WIRE_DAMAGE_PER_SEC,
  REPAIR_COST,
  REROLL_COST,
  RICH_SOIL_BERRY_BONUS,
  SHRINE_COOLDOWN,
  SHRINE_DAMAGE,
  SHRINE_STUN_DURATION,
  SHRINE_STUN_RADIUS,
  SHORT_CAMPAIGN_DRAFT_NIGHTS,
  SHORT_CAMPAIGN_NIGHTS,
  SLOW_MO_SCALE,
  SPELL_CARD_IDS,
  SPELL_CARD_SPECS,
  SQUAD_CARD_UPGRADES,
  SQUAD_CREW_SPEED_MULT,
  SQUAD_SPECS,
  STAINED_GLASS_TETHER_RANGE,
  STARTER_DECK_SPECS,
  TETHER_RANGE,
  TILE_SPECS,
  UNIFIED_DRAFT_DAYS,
  SPECIAL_CARD_IDS,
  SPECIAL_CARD_PILLAR,
  SPECIAL_CARD_SPECS,
  getUpgradeCostForLevel,
  gridDist,
  isInBounds,
  sameTile,
  tileKey,
} from './constants';
import { DEFAULT_BERRY_CARD_RULES, resolveBerryCardRules, type BerryCardOverrides, type BerryCardRules } from './berryCardRules';
import { findDecisionScenario, type DecisionOutcome, type DecisionScenarioId } from './decisionScenarios';
import { createRng, generateMap } from './mapGen';
import {
  computeLightSources,
  distPointToSegment,
  isPointLit,
  isTileLitByPosition,
  previewPlacementLinks,
  recomputeNetwork,
  type NetworkUpdateResult,
} from './network';
import {
  canPlaceTile,
  findNearestSnuffedLantern,
  findPath,
  getTileSynergies,
} from './pathfinding';
import type {
  BoonId,
  BuildingUpgradeInfo,
  CardTileKind,
  CharterId,
  DawnReport,
  DraftOption,
  EdgeSide,
  EnemyKind,
  EnemyState,
  GamePhase,
  GridPos,
  HudSnapshot,
  LandmarkKind,
  LandmarkNode,
  LightSource,
  MapArchetype,
  NightBreach,
  PactId,
  Projectile,
  RunModifierId,
  SeasonTheme,
  SpecialCardId,
  SpecialCardPillar,
  SpellCardId,
  SimEvent,
  SquadSpecies,
  SquadState,
  SquadUpgrade,
  TemporaryLight,
  TetherEdge,
  TileCard,
  TileNode,
  VictoryPath,
  WavePlan,
} from './types';
import {
  buildWavePlan,
  expandWaveSpawnQueue,
  findWaveTarget,
  getRoutesInRange,
  recomputeWavePreviews,
  type QueuedSpawn,
} from './waves';

const SNAPPED_TETHER_RETENTION_SEC = 2.5;
const BELFRY_INTERVAL = 1.35;
const BELFRY_DAMAGE = BELFRY_DAMAGE_VALUE;
const OAK_INTERVAL = 1.05;
const OAK_DAMAGE = 24;
const KINDLE_BUFF_RADIUS = 3.2;
const KINDLE_BUFF_MULT = 1.35;
const KINDLE_BUFF_DURATION = 5.0;
const SHIELDWALL_DURATION = 5.0;
const SHIELDWALL_DMG_MULT = 0.4;
const BADGER_MELEE_DMG_MULT = 0.8;
const THICKET_HP_BONUS = 1.08;
const CREEK_SPLASH_DAMAGE = CREEK_SPLASH_DMG;
const CREEK_SPLASH_SLOW_DURATION = CREEK_SPLASH_SLOW_DUR;
const CREEK_SPLASH_SLOW_FACTOR = CREEK_SPLASH_SLOW_FAC;

import type { SquadUpgradeScaling } from './berryCardRules';

function getSquadTrainingStats(squad: SquadState, scaling: SquadUpgradeScaling = 'multiplicative') {
  if (scaling === 'additive') {
    const spec = SQUAD_SPECS[squad.species];
    return {
      baseMaxHp: squad.baseMaxHp + Math.round(spec.hp * 0.22),
      damage: squad.damage + Math.round(spec.damage * 0.25),
    };
  }
  return {
    baseMaxHp: Math.round(squad.baseMaxHp * 1.22),
    damage: Math.round(squad.damage * 1.25),
  };
}

export class GameSim {
  public phase: GamePhase = 'TITLE';
  public day = 1;
  public maxDays = MAX_DAYS;
  public seed = 1;
  public mapArchetype: MapArchetype = 'winding_creek';
  public hearthPos: GridPos = { ...HEARTH_POS };
  public grid: TileNode[][] = [];
  public landmarks: LandmarkNode[] = [];
  public tethers: TetherEdge[] = [];
  public squads: SquadState[] = [];
  public enemies: EnemyState[] = [];
  public projectiles: Projectile[] = [];
  public wavePlan: WavePlan = {
    day: 1,
    groups: [],
    totalEnemies: 0,
    flavorText: '',
    weather: 'clear',
  };

  public simTime = 0;
  public nightElapsed = 0;
  public nightTick = 0;
  public nightFactor = 0;
  public timeScale = 1;
  public speedPreference: 1 | 2 = 1;
  public isPaused = false;
  public manualSlowMo = false;

  public selectedCardUid: string | null = null;
  public selectedTilePos: GridPos | null = null;
  public selectedSquadId: string | null = null;
  public armedAbilitySquadId: string | null = null;
  public hoveredTile: GridPos | null = null;
  public reservedAbilities = new Set<string>();

  public charterId: CharterId = 'hearthwardens';
  public berries = CHARTER_SPECS.hearthwardens.startingBerries;
  public placementsLeft = PLACEMENTS_PER_DAY;
  public trainingAvailable = true;
  public feastAvailable = true;
  public hand: TileCard[] = [];
  public deck: TileCard[] = [];
  public discard: TileCard[] = [];
  public tempLights: TemporaryLight[] = [];
  public pendingDraftChoices: DraftOption[] = [];

  public hearthHp = 10;
  public hearthMaxHp = 10;
  public dawnReport: DawnReport | null = null;
  public nightSummary?: string;
  public lastBreach?: NightBreach;
  public nightHearthDamage = 0;
  public muted = false;

  public activeBoons: BoonId[] = [];
  public activePacts: PactId[] = [];
  public runModifier: RunModifierId | null = null;
  public pendingBoonChoices: BoonId[] = [];
  public pendingSpecialChoices: SpecialCardId[] = [];
  public unlockedSpecialCards: SpecialCardId[] = [];
  public specialCardStats = { riversideBerries: 0, lookoutShots: 0, beaconExtraLandmarkLinks: 0 };
  private daysWithoutLantern = 0;
  private guaranteedSpecialCard: SpecialCardId | null = null;
  private specialRng = createRng(1);
  private upgradeRng = createRng(1);
  public deckUpgradeCard: SquadUpgrade | null = null;
  public seasonTheme: SeasonTheme = 'autumn';
  public endlessMode = false;
  public victoryPath: VictoryPath | null = null;
  public campaignVictoryPath: VictoryPath | null = null;
  public illuminationStreak = 0;
  public harvestStreak = 0;
  public harvestOffered = 0;
  public discoveredIds: Set<string> = new Set();

  private spawnQueue: QueuedSpawn[] = [];
  private builtCountsByKind: Record<CardTileKind, number> = {
    cobble_path: 0,
    lantern_post: 0,
    berry_patch: 0,
    squirrel_belfry: 0,
    bee_hive: 0,
  };
  private events: SimEvent[] = [];
  private nextUid = 1;
  private cardRng = createRng(1);
  private thicketWasLit = false;
  private lastBlockEventAt = new Map<string, number>();
  private hearthPulseTimer = 0;
  private apiaryCooldowns = new Map<string, number>();
  private otterKnockbackCooldowns = new Map<string, number>();
  private shrineCooldowns = new Map<string, number>();
  private lanternSnuffedAt = new Map<string, number>();
  private patrolTickAccum = 0;
  private combatStepAccum = 0;
  private prismTickAccum = 0;
  private patchRaidPreventedThisNight = false;
  private tetherBreaksThisNight = 0;
  private breachEdges = new Set<EdgeSide>();
  private lanternRelitByHares?: GridPos;
  private nextWave?: WavePlan;

  private openingBerries?: number;
  private readonly berryCardRules: BerryCardRules;
  public decisionScenarioId: DecisionScenarioId | null = null;
  private decisionDuskBerries = 0;
  private campaignSetup?: { charterId: CharterId; pacts: PactId[] };

  public get startingBerries(): number {
    const profileBudget = this.economy === 'berry-cards' ? this.berryCardRules.startingBerries : null;
    return this.openingBerries ?? profileBudget ?? CHARTER_SPECS[this.charterId].startingBerries;
  }

  constructor(seed?: number, public readonly economy: 'classic' | 'berry-cards' = 'classic', rules?: BerryCardOverrides) {
    this.berryCardRules = resolveBerryCardRules(rules);
    this.initRun(seed, 'TITLE');
  }

  public lastMoveDay = 0;

  public moveBuilding(from: GridPos, to: GridPos): boolean {
    if (this.phase !== 'DAY_PHASE' || !this.isFrontierMode() || this.lastMoveDay === this.day ||
        this.berries < RELOCATION_COST || !transferBuilding(this, from, to)) return false;
    this.berries -= RELOCATION_COST;
    this.lastMoveDay = this.day;
    this.handleEscape();
    this.runNetworkUpdate();
    this.wavePlan = recomputeWavePreviews(this.wavePlan, this.grid, this.landmarks);
    this.emit({ type: 'TILE_PLACED', gridPos: { ...to }, tileId: this.grid[to.y][to.x].tileId });
    return true;
  }

  public savePlan(): PlanningSave {
    if (!this.isFrontierMode() || (this.phase !== 'DAY_PHASE' && this.phase !== 'DAWN_PHASE')) {
      throw new Error('Only a planning day or dawn can be saved.');
    }
    const state = Object.fromEntries(planFields.map(key => [key, this[key]])) as PlanningSave['state'];
    return structuredClone({
      version: 1, state, nextUid: this.nextUid, nextWave: this.nextWave,
      reserved: [...this.reservedAbilities], discoveries: [...this.discoveredIds],
      rng: this.getRngState(), opening: this.openingBerries, built: this.builtCountsByKind,
    });
  }

  public restorePlan(plan: PlanningSave): void {
    const copy = structuredClone(plan);
    this.charterId = copy.state.charterId;
    this.openingBerries = copy.opening;
    this.initRun(copy.state.seed, 'DAY_PHASE');
    // Assign only whitelisted data, even for a localStorage payload.
    for (const key of planFields) Reflect.set(this, key, copy.state[key]);
    this.placementsLeft ??= PLACEMENTS_PER_DAY;
    if (copy.state.runModifier === undefined) this.runModifier = null;
    if (!Array.isArray(this.deck)) this.deck = [];
    if (!Array.isArray(this.discard)) this.discard = [];
    if (!Array.isArray(this.pendingDraftChoices)) this.pendingDraftChoices = [];
    this.tempLights = [];
    this.prismTickAccum = 0;
    this.reservedAbilities = new Set(copy.reserved);
    this.discoveredIds = new Set(copy.discoveries);
    this.nextWave = copy.nextWave;
    this.nextUid = copy.nextUid;
    this.setRngState(copy.rng);
    this.builtCountsByKind = copy.built;
    this.thicketWasLit = this.isThicketLit();
  }

  private allocId(prefix: string): string {
    const id = `${prefix}_${this.nextUid}`;
    this.nextUid += 1;
    return id;
  }

  private emit(event: SimEvent): void {
    this.events.push(event);
  }

  private initRun(seed: number | undefined, targetPhase: GamePhase): void {
    const generated = generateMap(seed);
    this.seed = generated.seed;
    this.mapArchetype = generated.mapArchetype;
    this.hearthPos = { ...generated.hearthPos };
    this.grid = generated.grid;
    this.landmarks = generated.landmarks;
    this.cardRng = createRng((this.seed ^ 0x9e3779b9) >>> 0);

    this.phase = targetPhase;
    this.maxDays = this.isShortCampaign() ? SHORT_CAMPAIGN_NIGHTS : MAX_DAYS;
    this.lastMoveDay = 0;
    this.day = 1;
    this.simTime = 0;
    this.nightElapsed = 0;
    this.nightTick = 0;
    this.nightFactor = 0;
    this.timeScale = 1;
    this.speedPreference = this.isShortCampaign() ? 2 : 1;
    this.isPaused = false;
    this.manualSlowMo = false;
    this.selectedCardUid = null;
    this.selectedTilePos = null;
    this.selectedSquadId = null;
    this.armedAbilitySquadId = null;
    this.hoveredTile = null;
    this.reservedAbilities.clear();

    const charter = CHARTER_SPECS[this.charterId];
    this.berries = this.startingBerries;
    this.placementsLeft = PLACEMENTS_PER_DAY;
    this.trainingAvailable = true;
    this.feastAvailable = true;
    this.hearthMaxHp = TILE_SPECS.hearth.maxHp;
    this.hearthHp = this.hearthMaxHp;
    this.dawnReport = null;
    this.nightSummary = undefined;
    this.lastBreach = undefined;
    this.nightHearthDamage = 0;
    this.nextWave = undefined;
    this.activeBoons = [];
    this.runModifier = this.rollRunModifier();
    this.pendingBoonChoices = [];
    this.pendingSpecialChoices = [];
    this.pendingDraftChoices = [];
    this.unlockedSpecialCards = [];
    this.deck = [];
    this.discard = [];
    this.tempLights = [];
    this.prismTickAccum = 0;
    this.specialCardStats = { riversideBerries: 0, lookoutShots: 0, beaconExtraLandmarkLinks: 0 };
    this.builtCountsByKind = {
      cobble_path: 0,
      lantern_post: 0,
      berry_patch: 0,
      squirrel_belfry: 0,
      bee_hive: 0,
    };
    this.daysWithoutLantern = 0;
    this.guaranteedSpecialCard = null;
    this.specialRng = createRng((this.seed ^ 0x51ec1a1) >>> 0);
    this.upgradeRng = createRng((this.seed ^ 0x41a7e9c3) >>> 0);
    this.deckUpgradeCard = null;
    this.endlessMode = false;
    this.victoryPath = null;
    this.campaignVictoryPath = null;
    this.illuminationStreak = 0;
    this.harvestStreak = 0;
    this.harvestOffered = 0;
    this.discoveredIds = new Set();
    if (charter.startingBoon) {
      this.activeBoons.push(charter.startingBoon);
      this.discoveredIds.add(charter.startingBoon);
    }
    this.syncLanternMaxHp();
    this.hearthPulseTimer = 4.5;
    this.apiaryCooldowns.clear();
    this.otterKnockbackCooldowns.clear();
    this.shrineCooldowns.clear();
    this.lanternSnuffedAt.clear();
    this.patrolTickAccum = 0;
    this.combatStepAccum = 0;
    this.patchRaidPreventedThisNight = false;
    this.tetherBreaksThisNight = 0;
    this.breachEdges.clear();
    this.lanternRelitByHares = undefined;
    for (const lm of this.landmarks) {
      lm.shrineReady = lm.landmarkId === 'sunken_bell_shrine' ? true : undefined;
      this.discoveredIds.add(lm.landmarkId);
    }

    this.enemies = [];
    this.projectiles = [];
    this.spawnQueue = [];
    this.events = [];
    this.lastBlockEventAt.clear();
    this.tethers = [];
    if (this.economy === 'berry-cards' && this.berryCardRules.hearthLightRadius !== null) {
      const hearthTile = this.grid[this.hearthPos.y]?.[this.hearthPos.x];
      if (hearthTile && hearthTile.tileId === 'hearth') {
        hearthTile.baseLightRadius = this.berryCardRules.hearthLightRadius;
      }
    }

    const netResult = recomputeNetwork(
      this.grid,
      this.landmarks,
      [],
      this.simTime,
      this.getTetherRange(),
      1.0,
    );
    this.tethers = netResult.tethers;
    this.thicketWasLit = this.isThicketLit();

    // Initialize tile light radii so the opening diorama glows immediately.
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const t = this.grid[y][x];
        t.currentLightRadius = t.isConnectedToHearth && !t.isSnuffed ? t.baseLightRadius : 0;
      }
    }

    this.squads = [];
    const [firstSpecies, secondSpecies] = charter.starterSquads;
    const starterRoster: SquadSpecies[] = [firstSpecies, secondSpecies];
    const occupied: GridPos[] = [];
    for (const species of starterRoster) {
      const spawn = this.findStarterSquadTile(occupied);
      occupied.push(spawn);
      this.squads.push(this.createSquad(species, spawn));
      this.discoveredIds.add(species);
    }
    this.syncThicketBonus(false);

    if (this.usesRunDeck()) {
      this.deck = this.buildStarterDeck();
    }
    this.hand = this.drawOpeningHand();
    this.wavePlan = buildWavePlan(
      this.day,
      this.grid,
      this.landmarks,
      this.seed,
      this.economy === 'berry-cards' && this.berryCardRules.waveObjectivesEnabled,
      this.runModifier,
      this.economy === 'berry-cards' && this.berryCardRules.landmarkHeatEnabled,
      this.usesContestedStrongholds(),
      this.isShortCampaign(),
    );
  }

  public setCharter(charterId: CharterId): void {
    this.charterId = charterId;
    if (this.phase === 'TITLE') {
      this.initRun(this.seed, 'TITLE');
    }
  }

  public startGame(seed?: number, openingBerries?: number): void {
    this.leaveDecisionScenario();
    this.openingBerries = openingBerries;
    if (seed !== undefined) {
      this.initRun(seed, 'DAY_PHASE');
      this.emit({ type: 'DAWN_CHIME', day: 1 });
      return;
    }
    if (this.phase === 'TITLE') {
      this.phase = 'DAY_PHASE';
      this.berries = this.startingBerries;
      this.placementsLeft = PLACEMENTS_PER_DAY;
      this.trainingAvailable = true;
      this.feastAvailable = true;
      if (this.hand.length === 0) {
        if (this.usesRunDeck()) {
      this.deck = this.buildStarterDeck();
    }
    this.hand = this.drawOpeningHand();
      }
      this.selectedCardUid = null;
      this.selectedSquadId = null;
      this.wavePlan = recomputeWavePreviews(this.wavePlan, this.grid, this.landmarks);
      this.emit({ type: 'DAWN_CHIME', day: 1 });
    } else {
      this.initRun(undefined, 'DAY_PHASE');
      this.emit({ type: 'DAWN_CHIME', day: 1 });
    }
  }

  public restart(seed?: number): void {
    this.leaveDecisionScenario();
    const nextSeed = seed !== undefined ? seed : (this.seed + 7919) >>> 0;
    this.initRun(nextSeed, 'DAY_PHASE');
    this.emit({ type: 'DAWN_CHIME', day: 1 });
  }

  public replay(openingBerries = this.openingBerries): void {
    if (this.decisionScenarioId) {
      this.startDecisionScenario(this.decisionScenarioId);
      return;
    }
    this.openingBerries = openingBerries;
    this.restart(this.seed);
  }

  public returnToTitle(): void {
    this.leaveDecisionScenario();
    const nextSeed = (this.seed + 7919) >>> 0;
    this.openingBerries = undefined;
    this.initRun(nextSeed, 'TITLE');
  }

  public startDecisionScenario(id: DecisionScenarioId): void {
    const scenario = findDecisionScenario(id);
    if (this.economy !== 'berry-cards' || !scenario) throw new Error(`Unknown berry-card scenario: ${id}`);
    this.campaignSetup ??= { charterId: this.charterId, pacts: [...this.activePacts] };
    this.decisionScenarioId = scenario.id;
    this.charterId = scenario.charter;
    this.activePacts = [];
    this.openingBerries = scenario.berries;
    this.initRun(scenario.seed, 'DAY_PHASE');
    this.day = scenario.day;
    this.hand = scenario.towers.map(kind => this.makeCard(kind));
    this.wavePlan = buildWavePlan(scenario.day, this.grid, this.landmarks, this.seed, scenario.waveObjectives);
    this.decisionDuskBerries = 0;
    this.emit({ type: 'DAWN_CHIME', day: this.day });
  }

  private leaveDecisionScenario(): void {
    if (!this.campaignSetup) return;
    this.charterId = this.campaignSetup.charterId;
    this.activePacts = this.campaignSetup.pacts;
    this.campaignSetup = undefined;
    this.decisionScenarioId = null;
    this.openingBerries = undefined;
  }

  public getDecisionOutcome(): DecisionOutcome | null {
    if (!this.decisionScenarioId || (this.phase !== 'DAWN_PHASE' && this.phase !== 'GAME_OVER' && this.phase !== 'VICTORY')) return null;
    return {
      survived: this.phase !== 'GAME_OVER',
      day: this.day,
      hearthHp: this.hearthHp,
      hearthMaxHp: this.hearthMaxHp,
      patchesDamaged: this.grid.flat().filter(tile => tile.tileId === 'berry_patch' && tile.wasDamagedThisNight).length,
      lanternsSnuffed: this.countSnuffedLanterns(),
      berriesAtDusk: this.decisionDuskBerries,
      berriesEarned: this.dawnReport?.totalBerriesEarned ?? null,
      placedTiles: this.grid.flat().filter(tile => tile.placed).length,
      animals: this.squads.map(({ species, name, hp, maxHp }) => ({ species, name, hp: Math.ceil(hp), maxHp })),
    };
  }

  public canContinueDecisionScenario(): boolean {
    const scenario = findDecisionScenario(this.decisionScenarioId);
    return this.phase === 'DAWN_PHASE' && !!scenario?.upgradeTrial && this.day === scenario.day;
  }

  public drainEvents(): SimEvent[] {
    if (this.events.length === 0) return [];
    const out = this.events;
    this.events = [];
    return out;
  }

  public getLightSources(): LightSource[] {
    return computeLightSources(
      this.grid,
      this.squads,
      this.landmarks,
      this.getLightRadiusMultiplier(),
      this.tempLights,
    );
  }

  public getTetherRange(): number {
    return this.activeBoons.includes('stained_glass') ? STAINED_GLASS_TETHER_RANGE : TETHER_RANGE;
  }

  public getHarvestGoal(): number {
    const charterDelta = CHARTER_SPECS[this.charterId].harvestGoalDelta ?? 0;
    const boonDelta = this.hasBoon('gilded_feast') ? -15 : 0;
    const baseGoal = this.economy === 'berry-cards' ? this.berryCardRules.harvestGoal : HARVEST_OFFERING_GOAL;
    return Math.max(45, baseGoal + charterDelta + boonDelta);
  }

  public getRerollCost(): number {
    return REROLL_COST;
  }

  public getRngState(): { card: number; special: number; upgrade: number } {
    return {
      card: this.cardRng.getState(),
      special: this.specialRng.getState(),
      upgrade: this.upgradeRng.getState(),
    };
  }

  public setRngState(state: ReturnType<GameSim['getRngState']>): void {
    this.cardRng.setState(state.card);
    this.specialRng.setState(state.special);
    this.upgradeRng.setState(state.upgrade);
  }

  public isFrontierMode(): boolean {
    return this.economy === 'berry-cards' && !this.decisionScenarioId && this.berryCardRules.frontierMode;
  }

  public isShortCampaign(): boolean {
    return this.economy === 'berry-cards' && !this.decisionScenarioId && this.berryCardRules.shortCampaign;
  }

  private usesRunDeck(): boolean {
    return this.economy === 'berry-cards' && !this.decisionScenarioId && this.berryCardRules.runDeckEnabled;
  }

  private usesContestedStrongholds(): boolean {
    return this.economy === 'berry-cards' && !this.decisionScenarioId && this.berryCardRules.contestedStrongholdsEnabled;
  }

  private hasDarkLandmark(id: LandmarkKind): boolean {
    return this.usesContestedStrongholds() && this.landmarks.some((l) => l.landmarkId === id && !l.isLit);
  }

  private usesBuildingUpgrades(): boolean {
    return this.economy !== 'berry-cards' || !!this.decisionScenarioId || this.berryCardRules.buildingUpgradesEnabled;
  }

  private usesTraining(): boolean {
    return this.economy !== 'berry-cards' || !!this.decisionScenarioId || this.berryCardRules.trainingEnabled;
  }

  public getRepairCostPerTile(): number {
    const base = this.berryCardRules.repairCostPerTile;
    return this.hasBoon('long_ember') ? Math.max(1, base - 1) : base;
  }

  private isTileBroken(tile: TileNode): boolean {
    if (!tile.placed || tile.tileId === 'empty' || tile.tileId === 'hearth' || tile.tileId === 'berry_patch') return false;
    if (tile.tileId === 'lantern_post' && tile.isSnuffed) return true;
    return tile.maxHp > 0 && tile.hp < tile.maxHp;
  }

  public countBrokenTiles(): number {
    let count = 0;
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        if (this.isTileBroken(this.grid[y][x])) count += 1;
      }
    }
    return count;
  }

  public getTileRepairCost(pos: GridPos): number | null {
    if (!isInBounds(pos.x, pos.y)) return null;
    const tile = this.grid[pos.y][pos.x];
    if (!this.isTileBroken(tile)) return null;
    return this.isFrontierMode() ? this.getRepairCostPerTile() : this.getRepairCost();
  }

  public getRepairCost(): number {
    if (this.isFrontierMode()) {
      const broken = this.countBrokenTiles();
      if (broken <= 0) return this.getRepairCostPerTile();
      return broken * this.getRepairCostPerTile();
    }
    const baseCost = this.economy === 'berry-cards' ? this.berryCardRules.repairCost : REPAIR_COST;
    return this.hasBoon('long_ember') ? Math.max(1, baseCost - 1) : baseCost;
  }

  public getTrainingCost(level = 1): number {
    if (this.economy !== 'berry-cards') return getUpgradeCostForLevel(level);
    const raw = this.berryCardRules.trainingCost + Math.max(0, level - 1) * this.berryCardRules.squadUpgradeCostStep;
    return this.runModifier === 'trail_pack' ? Math.max(2, raw - 1) : raw;
  }

  public usesDeckUpgradeCards(): boolean {
    if (this.economy !== 'berry-cards' || this.decisionScenarioId) return false;
    return this.berryCardRules.squadUpgradesInDeck && this.usesSquadUpgradeCards();
  }

  public usesSquadUpgradeCards(): boolean {
    if (this.economy !== 'berry-cards') return false;
    const scenario = findDecisionScenario(this.decisionScenarioId);
    return scenario ? !!scenario.upgradeTrial : this.berryCardRules.squadUpgradeCards;
  }

  private squadUpgradesRepeatable(): boolean {
    const defaultRepeatable = !this.usesSquadUpgradeCards();
    return this.economy === 'berry-cards' && !this.decisionScenarioId
      ? this.berryCardRules.squadUpgradeRepeatable ?? defaultRepeatable
      : defaultRepeatable;
  }

  private getArmorDamageReductionPercent(): number {
    if (this.economy !== 'berry-cards') return 0;
    const scenario = findDecisionScenario(this.decisionScenarioId);
    return scenario?.upgradeTrial?.armorDamageReductionPercent ?? this.berryCardRules.armorDamageReductionPercent;
  }

  private getArmorThornsDamage(): number {
    if (this.economy !== 'berry-cards') return 0;
    const scenario = findDecisionScenario(this.decisionScenarioId);
    return scenario?.upgradeTrial?.armorThornsDamage ?? this.berryCardRules.armorThornsDamage;
  }

  public canEquipSquadUpgrade(squad: SquadState): boolean {
    if (!this.usesTraining()) return false;
    return this.squadUpgradesRepeatable() || squad.level === 1;
  }

  public getHarvestDawnThreshold(): number {
    const base = this.berryCardRules.harvestDawnThreshold;
    const boonDelta = this.hasBoon('gilded_feast') ? -4 : 0;
    return Math.max(1, base + boonDelta);
  }

  public isDawnHarvestWinMode(): boolean {
    return this.economy === 'berry-cards' && this.berryCardRules.harvestWinMode === 'dawn_streak';
  }

  public getFeastOfferingAmount(): number {
    if (this.economy === 'berry-cards' && this.berryCardRules.harvestWinMode !== 'feast') return 0;
    return Math.min(this.feastOfferingStep, Math.max(0, this.getHarvestGoal() - this.harvestOffered));
  }

  private get feastOfferingStep(): number {
    return this.economy === 'berry-cards' ? this.berryCardRules.feastOfferingStep : FEAST_OFFERING_STEP;
  }

  private get patchBaseYield(): number {
    return this.economy === 'berry-cards' ? this.berryCardRules.patchBaseYield : 2;
  }

  private get litPatchBonus(): number {
    return this.economy === 'berry-cards' ? this.berryCardRules.litPatchBonus : DEFAULT_BERRY_CARD_RULES.litPatchBonus;
  }

  public togglePact(pactId: PactId): void {
    if (this.phase !== 'TITLE') return;
    if (this.activePacts.includes(pactId)) {
      this.activePacts = this.activePacts.filter((id) => id !== pactId);
    } else {
      this.activePacts = [...this.activePacts, pactId];
    }
  }

  public setPacts(pacts: PactId[]): void {
    this.activePacts = Array.from(new Set(pacts));
  }

  private hasPact(pactId: PactId): boolean {
    return this.activePacts.includes(pactId);
  }

  private getEffectiveAbilityCooldown(baseCd: number): number {
    return this.hasBoon('wayfarers_bell') ? baseCd * 0.75 : baseCd;
  }

  private getLanternMaxHp(): number {
    let mult = 1.0;
    if (this.hasBoon('long_ember')) mult *= 1.4;
    if (this.hasBoon('stained_glass')) mult *= 0.75;
    return Math.round(TILE_SPECS.lantern_post.maxHp * mult);
  }

  private syncLanternMaxHp(): void {
    const newMax = this.getLanternMaxHp();
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const tile = this.grid[y]?.[x];
        if (tile && tile.placed && tile.tileId === 'lantern_post') {
          const delta = newMax - tile.maxHp;
          tile.maxHp = newMax;
          if (!tile.isSnuffed && delta > 0) {
            tile.hp = Math.min(newMax, tile.hp + delta);
          } else {
            tile.hp = Math.min(newMax, tile.hp);
          }
        }
      }
    }
  }

  private rollRunModifier(): RunModifierId | null {
    if (this.economy !== 'berry-cards' || this.decisionScenarioId || !this.berryCardRules.runModifiersEnabled) {
      return null;
    }
    if (this.berryCardRules.forcedRunModifier) {
      return this.berryCardRules.forcedRunModifier;
    }
    const hash = Math.imul(this.seed ^ 0x2d4f1a9b, 0x45d9f3b) >>> 0;
    return ALL_RUN_MODIFIER_IDS[hash % ALL_RUN_MODIFIER_IDS.length];
  }

  private getLightRadiusMultiplier(): number {
    const fogMult = this.phase === 'NIGHT_PHASE' && this.wavePlan.weather === 'fog'
      ? FOG_LIGHT_MULTIPLIER
      : 1.0;
    const pactMult = this.hasPact('deep_fog') ? 0.8 : 1.0;
    const modMult = this.runModifier === 'long_nights' ? 0.85 : 1.0;
    return fogMult * pactMult * modMult;
  }

  private hasBoon(boonId: BoonId): boolean {
    return this.activeBoons.includes(boonId);
  }

  private isApiaryLit(): boolean {
    const lm = this.landmarks.find((l) => l.landmarkId === 'old_apiary');
    return Boolean(lm?.isLit);
  }

  private isBerryIrrigated(pos: GridPos): boolean {
    return CARDINAL_DIRS.some((d) => {
      const nx = pos.x + d.x;
      const ny = pos.y + d.y;
      if (!isInBounds(nx, ny)) return false;
      const t = this.grid[ny][nx];
      return t.terrain === 'creek' || t.tileId === 'bridge';
    });
  }

  private isHighGroundTile(pos: GridPos): boolean {
    return (this.grid[pos.y]?.[pos.x]?.elevation ?? 0) >= HIGH_GROUND_ELEVATION;
  }

  private getSquadEffectiveRange(squad: SquadState, atPos: GridPos = squad.currentTile): number {
    if (squad.species === 'squirrel' && this.isHighGroundTile(atPos)) {
      return squad.range + HIGH_GROUND_SQUIRREL_RANGE_BONUS;
    }
    return squad.range;
  }

  private isGuardingBerryPatch(squad: SquadState): boolean {
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        if (this.grid[y][x].tileId === 'berry_patch' && gridDist(squad.anchorTile, { x, y }) <= GUARD_CREW_RADIUS) {
          return true;
        }
      }
    }
    return false;
  }

  private isBelfryHighWatch(pos: GridPos): boolean {
    if (this.isHighGroundTile(pos)) return true;
    return this.landmarks.some(
      (lm) => lm.landmarkId === 'ancient_hollow_oak' && gridDist(pos, lm.gridPos) <= 1.5 + 1e-6,
    );
  }

  public getTowerWaveForecast(tileId: 'squirrel_belfry' | 'bee_hive', pos: GridPos) {
    const tier = this.grid[pos.y]?.[pos.x]?.tileId === tileId ? (this.grid[pos.y][pos.x].tier ?? 1) : 1;
    const tierRangeBonus = tier === 2 ? 0.5 : 0;
    const range = tileId === 'bee_hive'
      ? BEE_HIVE_RANGE + tierRangeBonus
      : BELFRY_RANGE + (this.isBelfryHighWatch(pos) ? 0.5 : 0) + tierRangeBonus;
    const routes = getRoutesInRange(this.wavePlan, pos, range);
    const includeFlying = tileId !== 'squirrel_belfry' || this.economy !== 'berry-cards' || this.berryCardRules.acornTargetsFlying;
    return {
      lit: isTileLitByPosition(this.grid, pos, this.squads),
      routes: includeFlying ? routes : routes.filter(route => route.kind !== 'crow'),
    };
  }

  public pickSpecialCard(id: SpecialCardId): boolean {
    if (this.phase !== 'DAWN_PHASE' || !this.pendingSpecialChoices.includes(id) || this.unlockedSpecialCards.includes(id)) return false;
    this.unlockedSpecialCards.push(id);
    this.guaranteedSpecialCard = id;
    this.pendingSpecialChoices = [];
    return true;
  }

  public setSeasonTheme(theme: SeasonTheme): void {
    this.seasonTheme = theme;
  }

  public pickBoon(boonId: BoonId): boolean {
    if (!this.pendingBoonChoices.includes(boonId)) return false;
    if (this.activeBoons.includes(boonId)) return false;

    this.activeBoons.push(boonId);
    this.pendingBoonChoices = [];
    this.discoveredIds.add(boonId);
    this.emit({ type: 'BOON_CHOSEN', boonId });
    this.emit({
      type: 'FLOATING_TEXT',
      pos: { x: this.hearthPos.x, y: this.hearthPos.y },
      text: 'CHARM PICKED!',
      color: '#F2C14E',
    });

    if (boonId === 'stained_glass') {
      this.syncLanternMaxHp();
      this.runNetworkUpdate();
      if (this.nextWave) this.nextWave = this.buildMorningWave(this.day + 1);
    } else if (boonId === 'long_ember') {
      this.syncLanternMaxHp();
    } else if (boonId === 'river_current') {
      this.syncThicketBonus(false);
    }
    return true;
  }

  public continueEndless(): boolean {
    if (this.phase !== 'VICTORY') return false;
    this.endlessMode = true;
    this.campaignVictoryPath ??= this.victoryPath;
    this.victoryPath = null;
    this.beginPlanningDay();
    return true;
  }

  public getPreviewLinks(
    pos: GridPos,
    tileId: CardTileKind,
    specialCardId?: SpecialCardId,
  ): { neighborPositions: GridPos[]; wouldLightLandmarks: string[] } {
    return previewPlacementLinks(this.grid, this.landmarks, pos, tileId, this.getTetherRange(), TILE_SPECS.lantern_post.baseLightRadius + (specialCardId === 'beacon_lantern' ? 0.7 : 0));
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
  }

  public setHoveredTile(pos: GridPos | null): void {
    if (pos && isInBounds(pos.x, pos.y)) {
      this.hoveredTile = { x: pos.x, y: pos.y };
    } else {
      this.hoveredTile = null;
    }
  }

  public setSpeedPreference(speed: 1 | 2): void {
    this.speedPreference = speed;
    this.manualSlowMo = false;
    this.isPaused = false;
    if (this.phase === 'NIGHT_PHASE') {
      this.selectedSquadId = null;
      this.armedAbilitySquadId = null;
    }
    this.updateTimeScale();
  }

  public togglePause(): void {
    if (this.phase !== 'NIGHT_PHASE') return;
    this.isPaused = !this.isPaused;
    this.updateTimeScale();
  }

  public toggleSlowMo(): void {
    if (this.phase !== 'NIGHT_PHASE') return;
    this.manualSlowMo = !this.manualSlowMo;
    if (this.manualSlowMo) this.isPaused = false;
    this.updateTimeScale();
  }

  private updateTimeScale(): void {
    if (this.phase !== 'NIGHT_PHASE') {
      this.timeScale = 1;
      return;
    }
    const aimingSpell =
      this.usesRunDeck() &&
      this.selectedCardUid !== null &&
      this.hand.some((c) => c.uid === this.selectedCardUid && c.spellCardId);
    if (this.isPaused) {
      this.timeScale = 0;
    } else if (this.manualSlowMo || this.selectedSquadId !== null || aimingSpell) {
      this.timeScale = SLOW_MO_SCALE;
    } else {
      this.timeScale = this.speedPreference;
    }
  }

  private findStarterSquadTile(occupied: GridPos[]): GridPos {
    const candidates: GridPos[] = [
      { x: this.hearthPos.x - 1, y: this.hearthPos.y },
      { x: this.hearthPos.x, y: this.hearthPos.y - 1 },
      { x: this.hearthPos.x + 1, y: this.hearthPos.y },
      { x: this.hearthPos.x, y: this.hearthPos.y + 1 },
      { x: this.hearthPos.x - 1, y: this.hearthPos.y - 1 },
      { x: this.hearthPos.x + 1, y: this.hearthPos.y - 1 },
      { x: this.hearthPos.x - 1, y: this.hearthPos.y + 1 },
      { x: this.hearthPos.x + 1, y: this.hearthPos.y + 1 },
    ];
    for (const c of candidates) {
      if (!isInBounds(c.x, c.y)) continue;
      if (occupied.some((o) => sameTile(o, c))) continue;
      const tile = this.grid[c.y][c.x];
      if (tile.terrain === 'creek' && tile.tileId !== 'bridge') continue;
      if (tile.tileId === 'cottage' || tile.tileId === 'hearth') continue;
      return { x: c.x, y: c.y };
    }
    return { x: this.hearthPos.x - 1, y: this.hearthPos.y };
  }

  private createSquad(species: SquadSpecies, spawn: GridPos): SquadState {
    const spec = SQUAD_SPECS[species];
    return {
      id: this.allocId(species),
      species,
      name: spec.name,
      currentTile: { x: spawn.x, y: spawn.y },
      anchorTile: { x: spawn.x, y: spawn.y },
      isIntercepting: false,
      targetTile: null,
      pos: { x: spawn.x, y: spawn.y },
      path: [],
      hp: spec.hp,
      maxHp: spec.hp,
      baseMaxHp: spec.hp,
      damage: spec.damage,
      attackCooldown: 0,
      attackInterval: spec.attackInterval,
      moveSpeed: spec.moveSpeed,
      creekSpeedMultiplier: spec.creekSpeedMultiplier,
      range: spec.range,
      level: 1,
      isKnockedOut: false,
      abilityName: spec.abilityName,
      abilityDesc: spec.abilityDesc,
      abilityCooldown: spec.abilityCooldown,
      abilityCooldownRemaining: 0,
      abilityActiveRemaining: 0,
      shieldwallActive: false,
      towerBuffRemaining: 0,
      personalLightRadius: spec.personalLightRadius,
      facingAngle: 0,
      attackAnimTimer: 0,
      hitFlashTimer: 0,
      dashTimer: 0,
      critterCount: spec.critterCount,
    };
  }

  private getBuildingCardCost(tileId: CardTileKind): number {
    if (this.economy !== 'berry-cards') return 0;
    const base = this.berryCardRules.buildingCosts[tileId];
    const step = this.berryCardRules.buildingCostStep;
    let cost = base + (step > 0 ? this.builtCountsByKind[tileId] * step : 0);
    if (this.runModifier === 'long_nights' && tileId === 'lantern_post') {
      cost = Math.max(2, cost - 1);
    } else if (this.runModifier === 'wild_harvest' && (tileId === 'squirrel_belfry' || tileId === 'bee_hive')) {
      cost += 1;
    }
    return cost;
  }

  private getSpecialCardCost(id: SpecialCardId): number {
    const base = this.berryCardRules.specialCardCosts[id];
    if (this.runModifier === 'long_nights' && SPECIAL_CARD_PILLAR[id] === 'light') {
      return Math.max(2, base - 1);
    }
    return base;
  }

  private getEffectiveSpecialCardCosts(): Record<SpecialCardId, number> {
    const out = {} as Record<SpecialCardId, number>;
    for (const id of SPECIAL_CARD_IDS) {
      out[id] = this.getSpecialCardCost(id);
    }
    return out;
  }

  private makeCard(tileId: CardTileKind): TileCard {
    const spec = TILE_SPECS[tileId];
    return {
      uid: this.allocId('card'),
      tileId,
      name: spec.name,
      shortDesc: tileId === 'berry_patch' && !this.isFrontierMode()
        ? `+${this.patchBaseYield} at dawn, +${this.litPatchBonus} in Light when safe, and +1 by a Creek.`
        : spec.shortDesc,
      cost: this.getBuildingCardCost(tileId),
    };
  }

  private makeSpecialCard(id: SpecialCardId): TileCard {
    const spec = SPECIAL_CARD_SPECS[id];
    return { uid: this.allocId('card'), tileId: spec.tileId, name: spec.name, shortDesc: spec.shortDesc, cost: this.getSpecialCardCost(id), specialCardId: id };
  }

  private makeSpellCard(spellId: SpellCardId): TileCard {
    const spec = SPELL_CARD_SPECS[spellId];
    return {
      uid: this.allocId('card'),
      tileId: 'lantern_post',
      name: spec.name,
      shortDesc: spec.shortDesc,
      cost: spec.cost,
      spellCardId: spellId,
    };
  }

  private makePinnedLanternCard(): TileCard {
    return {
      ...this.makeCard('lantern_post'),
      isPinned: true,
    };
  }

  private shuffleCards<T>(arr: T[]): T[] {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(this.cardRng() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  private refreshCardCost(card: TileCard): TileCard {
    if (card.spellCardId) {
      card.cost = SPELL_CARD_SPECS[card.spellCardId].cost;
    } else if (card.specialCardId) {
      card.cost = this.getSpecialCardCost(card.specialCardId);
    } else {
      card.cost = this.getBuildingCardCost(card.tileId);
    }
    return card;
  }

  private buildStarterDeck(): TileCard[] {
    const starter: TileCard[] = STARTER_DECK_SPECS.map((entry) =>
      entry.kind === 'spell' ? this.makeSpellCard(entry.spellId) : this.makeCard(entry.tileId),
    );
    return this.shuffleCards(starter);
  }

  private drawFromRunDeck(): TileCard | null {
    if (this.deck.length === 0) {
      if (this.discard.length === 0) return null;
      this.deck = this.shuffleCards(this.discard.splice(0, this.discard.length));
    }
    const card = this.deck.pop() ?? null;
    return card ? this.refreshCardCost(card) : null;
  }

  private drawRunDeckHand(count = 3, isOpeningDay = false): TileCard[] {
    const pinned = this.makePinnedLanternCard();
    const drawn: TileCard[] = [];

    if (isOpeningDay) {
      // Guarantee starter Signal Flare is in the Day 1 opening hand so players experience a real Night Spell on Night 1.
      const flareIdx = this.deck.findIndex((c) => c.spellCardId === 'signal_flare');
      let flareCard: TileCard | null = null;
      if (flareIdx >= 0) {
        flareCard = this.refreshCardCost(this.deck.splice(flareIdx, 1)[0]);
      }
      const remainingToDraw = flareCard ? Math.max(0, count - 1) : count;
      for (let i = 0; i < remainingToDraw; i++) {
        const card = this.drawFromRunDeck();
        if (card) drawn.push(card);
      }
      if (flareCard) drawn.push(flareCard);
      return [pinned, ...drawn];
    }

    for (let i = 0; i < count; i++) {
      const card = this.drawFromRunDeck();
      if (card) drawn.push(card);
    }
    return [pinned, ...drawn];
  }

  private drawWeightedCard(allowed?: ReadonlyArray<CardTileKind>): TileCard {
    const excludeCobble = this.economy === 'berry-cards' && !this.berryCardRules.cobblePathInDeck;
    const entries = (Object.entries(DECK_WEIGHTS) as Array<[CardTileKind, number]>)
      .filter(([tileId]) => (!allowed || allowed.includes(tileId)) && (!excludeCobble || tileId !== 'cobble_path'));
    const totalWeight = entries.reduce((sum, [, w]) => sum + w, 0);
    let roll = this.cardRng() * totalWeight;
    for (const [tileId, weight] of entries) {
      roll -= weight;
      if (roll <= 0) return this.makeCard(tileId);
    }
    return this.makeCard(entries[0]?.[0] ?? 'lantern_post');
  }

  private getIlluminationGoal(): number {
    return this.economy === 'berry-cards' ? this.berryCardRules.illuminationGoal : ILLUMINATION_HOLD_NIGHTS;
  }

  private buildFrontierPalette(): TileCard[] {
    const base = FRONTIER_PALETTE_ORDER.map((tileId) => this.makeCard(tileId));
    const specials = this.berryCardRules.specialCardsEnabled
      ? this.unlockedSpecialCards.map((id) => this.makeSpecialCard(id))
      : [];
    return [...base, ...specials];
  }

  private drawOpeningHand(): TileCard[] {
    if (this.usesRunDeck()) {
      this.deckUpgradeCard = null;
      return this.drawRunDeckHand(3, true);
    }
    if (this.isFrontierMode()) {
      this.deckUpgradeCard = null;
      return this.buildFrontierPalette();
    }
    const first = this.makeCard('lantern_post');
    const seen = new Set<CardTileKind>([first.tileId]);
    const second = this.drawWeightedCard(
      (['cobble_path', 'squirrel_belfry'] as CardTileKind[]).filter(k => !seen.has(k)),
    );
    seen.add(second.tileId);
    const out: TileCard[] = [first, second];
    const allKinds = (Object.keys(DECK_WEIGHTS) as CardTileKind[])
      .filter(k => this.economy !== 'berry-cards' || this.berryCardRules.cobblePathInDeck || k !== 'cobble_path');
    while (out.length < 4) {
      const remaining = allKinds.filter(k => !seen.has(k));
      const card = this.drawWeightedCard(remaining.length ? remaining : undefined);
      seen.add(card.tileId);
      out.push(card);
    }
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(this.cardRng() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    if (this.usesDeckUpgradeCards()) {
      if (this.upgradeRng() * 100 < this.berryCardRules.squadUpgradeDrawChancePercent) {
        this.deckUpgradeCard = this.upgradeRng() < 0.5 ? 'armor' : 'attack';
        const idx = out.findIndex(card => card.tileId !== 'lantern_post');
        if (idx >= 0) out.splice(idx, 1);
      } else {
        this.deckUpgradeCard = null;
      }
    } else {
      this.deckUpgradeCard = null;
    }
    return out;
  }

  private drawHand(count = 4): TileCard[] {
    if (this.usesRunDeck()) {
      this.deckUpgradeCard = null;
      return this.drawRunDeckHand(3, false);
    }
    if (this.isFrontierMode()) {
      this.deckUpgradeCard = null;
      return this.buildFrontierPalette();
    }
    let buildingCount = count;
    if (this.usesDeckUpgradeCards() && count > 1) {
      if (this.upgradeRng() * 100 < this.berryCardRules.squadUpgradeDrawChancePercent) {
        this.deckUpgradeCard = this.upgradeRng() < 0.5 ? 'armor' : 'attack';
        buildingCount = count - 1;
      } else {
        this.deckUpgradeCard = null;
      }
    } else {
      this.deckUpgradeCard = null;
    }
    const out: TileCard[] = [];
    const seen = new Set<string>();
    for (let i = 0; i < buildingCount; i++) {
      let card = this.drawWeightedCard();
      for (let tries = 0; tries < 4 && seen.has(card.tileId); tries++) {
        card = this.drawWeightedCard();
      }
      seen.add(card.tileId);
      out.push(card);
    }
    if (this.economy === 'berry-cards' && out.length > 0) {
      if (this.berryCardRules.specialCardsEnabled && this.guaranteedSpecialCard) {
        out[out.length - 1] = this.makeSpecialCard(this.guaranteedSpecialCard);
        this.guaranteedSpecialCard = null;
      } else if (this.berryCardRules.specialCardsEnabled && this.unlockedSpecialCards.length > 0 && this.specialRng() < 0.45) {
        const id = this.unlockedSpecialCards[Math.floor(this.specialRng() * this.unlockedSpecialCards.length)];
        out[out.length - 1] = this.makeSpecialCard(id);
      }
      // Never go more than two consecutive daily hands without a lantern option.
      if (out.some(card => card.tileId === 'lantern_post')) this.daysWithoutLantern = 0;
      else if (++this.daysWithoutLantern >= 3) {
        const index = out.length > 1 && out[out.length - 1].specialCardId ? out.length - 2 : out.length - 1;
        out[index] = this.makeCard('lantern_post');
        this.daysWithoutLantern = 0;
      }
    }
    return out;
  }

  private isThicketLit(): boolean {
    const lm = this.landmarks.find((l) => l.landmarkId === 'wild_blackberry_thicket');
    return Boolean(lm?.isLit);
  }

  private getSquadMaxHp(squad: SquadState, baseMaxHp: number, thicketLit: boolean): number {
    const riverHpMult = squad.species === 'otter' && this.hasBoon('river_current') ? 1.15 : 1;
    return Math.round(baseMaxHp * (thicketLit ? THICKET_HP_BONUS : 1) * riverHpMult);
  }

  private syncThicketBonus(emitNotice = true): void {
    const nowLit = this.isThicketLit();
    const changed = nowLit !== this.thicketWasLit;
    this.thicketWasLit = nowLit;

    for (const squad of this.squads) {
      const oldMax = squad.maxHp;
      const newMax = this.getSquadMaxHp(squad, squad.baseMaxHp, nowLit);
      squad.maxHp = newMax;
      if (newMax > oldMax && !squad.isKnockedOut) {
        squad.hp = Math.min(newMax, squad.hp + (newMax - oldMax));
      } else if (squad.hp > newMax) {
        squad.hp = newMax;
      }
    }

    if (changed && emitNotice) {
      const lm = this.landmarks.find((l) => l.landmarkId === 'wild_blackberry_thicket');
      if (lm) {
        this.emit({
          type: 'FLOATING_TEXT',
          pos: { x: lm.gridPos.x, y: lm.gridPos.y },
          text: nowLit ? '+8% SQUAD HP!' : 'BUSH UNLIT',
          color: nowLit ? '#9AE38B' : '#B8A692',
        });
      }
    }
  }

  private runNetworkUpdate(): NetworkUpdateResult {
    const result = recomputeNetwork(
      this.grid,
      this.landmarks,
      this.tethers,
      this.simTime,
      this.getTetherRange(),
      this.getLightRadiusMultiplier(),
      this.economy === 'berry-cards' && this.berryCardRules.lanternLoopsEnabled,
    );
    this.tethers = result.tethers;
    if (this.phase === 'NIGHT_PHASE') this.tetherBreaksThisNight += result.newlySnappedTethers.length;

    for (const edge of result.newlyConnectedTethers) {
      this.emit({ type: 'TETHER_CONNECTED', from: edge.from, to: edge.to });
    }
    for (const edge of result.newlySnappedTethers) {
      this.emit({ type: 'TETHER_SNAPPED', from: edge.from, to: edge.to });
    }
    if (result.newlySnappedTethers.length > 0) {
      this.emit({ type: 'CAMERA_SHAKE', intensity: 0.25, duration: 0.22 });
    }
    for (const lm of result.newlyLitLandmarks) {
      this.discoveredIds.add(lm.landmarkId);
      this.emit({
        type: 'LANDMARK_LIT',
        landmarkId: lm.landmarkId,
        gridPos: { ...lm.gridPos },
        name: lm.name,
      });
      this.emit({
        type: 'FLOATING_TEXT',
        pos: { x: lm.gridPos.x, y: lm.gridPos.y },
        text: `${lm.name.toUpperCase()} LIT!`,
        color: '#FFD97D',
      });
    }
    for (const lm of result.newlyDarkenedLandmarks) {
      this.emit({
        type: 'LANDMARK_DARKENED',
        landmarkId: lm.landmarkId,
        gridPos: { ...lm.gridPos },
        name: lm.name,
      });
    }

    this.syncThicketBonus(true);
    if (
      this.phase === 'DAY_PHASE' &&
      this.economy === 'berry-cards' &&
      (this.berryCardRules.landmarkHeatEnabled || this.usesContestedStrongholds()) &&
      (result.newlyLitLandmarks.length > 0 || result.newlyDarkenedLandmarks.length > 0)
    ) {
      this.wavePlan = this.buildMorningWave(this.day);
    }
    return result;
  }

  // -------------------------------------------------------------------------
  // Day Phase Economy & Building Actions
  // -------------------------------------------------------------------------

  public selectCard(uid: string | null): void {
    if (this.phase === 'NIGHT_PHASE') {
      if (!this.usesRunDeck() || uid === null) {
        this.selectedCardUid = null;
        this.updateTimeScale();
        return;
      }
      const found = this.hand.find((c) => c.uid === uid && Boolean(c.spellCardId));
      if (!found) return;
      this.selectedCardUid = uid;
      this.selectedTilePos = null;
      this.selectedSquadId = null;
      this.armedAbilitySquadId = null;
      this.updateTimeScale();
      return;
    }
    if (this.phase !== 'DAY_PHASE') {
      this.selectedCardUid = null;
      return;
    }
    if (uid === null) {
      this.selectedCardUid = null;
      return;
    }
    const found = this.hand.find((c) => c.uid === uid);
    if (!found) return;
    this.selectedCardUid = uid;
    this.selectedTilePos = null;
    this.selectedSquadId = null;
  }

  public selectTile(pos: GridPos | null): void {
    if (this.phase !== 'DAY_PHASE' || !pos || !isInBounds(pos.x, pos.y)) {
      this.selectedTilePos = null;
      return;
    }
    const tile = this.grid[pos.y][pos.x];
    if (tile.tileId === 'empty' || tile.tileId === 'hearth' || tile.tileId === 'cottage' || tile.tileId === 'bridge' || tile.tileId === 'cobble_path') {
      this.selectedTilePos = null;
      return;
    }
    this.selectedCardUid = null;
    this.selectedSquadId = null;
    this.selectedTilePos = { x: pos.x, y: pos.y };
  }

  public getBuildingUpgradeInfo(pos: GridPos): BuildingUpgradeInfo | null {
    if (!this.usesBuildingUpgrades() || !this.isFrontierMode() || !isInBounds(pos.x, pos.y)) return null;
    const tile = this.grid[pos.y][pos.x];
    if (tile.isSnuffed || (tile.tier ?? 1) >= 2) return null;
    if (
      tile.tileId !== 'lantern_post' &&
      tile.tileId !== 'squirrel_belfry' &&
      tile.tileId !== 'bee_hive' &&
      tile.tileId !== 'berry_patch'
    ) return null;
    const spec = BUILDING_UPGRADE_SPECS[tile.tileId];
    return { pos: { x: pos.x, y: pos.y }, tileId: tile.tileId, name: spec.name, cost: spec.cost, desc: spec.desc };
  }

  public upgradeBuildingAt(pos: GridPos): boolean {
    if (!this.usesBuildingUpgrades() || this.phase !== 'DAY_PHASE') return false;
    const info = this.getBuildingUpgradeInfo(pos);
    if (!info || this.berries < info.cost) return false;
    const tile = this.grid[pos.y][pos.x];
    this.berries -= info.cost;
    tile.tier = 2;
    if (info.tileId === 'lantern_post') {
      tile.baseLightRadius = TILE_SPECS.lantern_post.baseLightRadius + 0.7;
      tile.maxHp = Math.round(tile.maxHp * 1.4);
      tile.hp = tile.maxHp;
    } else {
      tile.maxHp = Math.round(tile.maxHp * 1.25);
      tile.hp = tile.maxHp;
    }
    this.emit({
      type: 'FLOATING_TEXT',
      pos: { x: pos.x, y: pos.y },
      text: `${info.name.toUpperCase()}!`,
      color: '#F5C469',
    });
    this.runNetworkUpdate();
    this.wavePlan = recomputeWavePreviews(this.wavePlan, this.grid, this.landmarks);
    return true;
  }

  public repairTileAt(pos: GridPos): boolean {
    if (this.phase !== 'DAY_PHASE') return false;
    const cost = this.getTileRepairCost(pos);
    if (cost === null || this.berries < cost) return false;
    const tile = this.grid[pos.y][pos.x];
    this.berries -= cost;
    if (tile.tileId === 'lantern_post' && tile.isSnuffed) {
      this.restoreLantern(tile);
      this.emit({ type: 'FLOATING_TEXT', pos: { x: pos.x, y: pos.y }, text: 'RELIT!', color: '#FFD97D' });
    } else {
      if (tile.maxHp > 0) tile.hp = tile.maxHp;
      this.emit({ type: 'FLOATING_TEXT', pos: { x: pos.x, y: pos.y }, text: 'REPAIRED!', color: '#9AE38B' });
    }
    tile.wasDamagedThisNight = false;
    this.runNetworkUpdate();
    this.wavePlan = recomputeWavePreviews(this.wavePlan, this.grid, this.landmarks);
    return true;
  }

  private restoreLantern(tile: TileNode): void {
    const pos = tile.gridPos;
    tile.isSnuffed = false;
    tile.hp = tile.maxHp;
    tile.currentLightRadius = Math.max(tile.currentLightRadius, 0.05);
    this.lanternSnuffedAt.delete(tileKey(pos.x, pos.y));
    this.emit({ type: 'LANTERN_RELIT', gridPos: { ...pos } });
  }

  private isRelightTarget(pos: GridPos, card: TileCard): boolean {
    if (card.tileId !== 'lantern_post' || !isInBounds(pos.x, pos.y)) return false;
    const tile = this.grid[pos.y][pos.x];
    return tile.tileId === 'lantern_post' && tile.isSnuffed;
  }

  public getCardPlacement(pos: GridPos, card: TileCard): ReturnType<typeof canPlaceTile> {
    if (card.spellCardId) {
      return { valid: false, reason: 'Cast during Night' };
    }
    if (this.isRelightTarget(pos, card)) {
      const cost = this.getTileRepairCost(pos);
      if (cost === null || this.berries < cost) return { valid: false, reason: 'Not enough berries to relight' };
      return canPlaceTile(this.grid, pos, card.tileId, this.isFrontierMode());
    }
    if (this.placementsLeft <= 0 && (this.isShortCampaign() || (this.economy === 'classic' && card.cost === 0))) {
      return { valid: false, reason: this.isShortCampaign() ? 'No builds left today' : 'No card plays left today' };
    }
    if (card.cost > 0 && this.berries < card.cost) {
      return { valid: false, reason: 'Not enough berries' };
    }
    return canPlaceTile(this.grid, pos, card.tileId, this.isFrontierMode());
  }

  public placeCardAt(pos: GridPos): boolean {
    if (this.phase !== 'DAY_PHASE') return false;
    if (!this.selectedCardUid) return false;
    const cardIdx = this.hand.findIndex((c) => c.uid === this.selectedCardUid);
    if (cardIdx < 0) return false;

    const card = this.hand[cardIdx];
    if (card.spellCardId) return false;
    const check = this.getCardPlacement(pos, card);
    if (!check.valid) return false;

    if (this.isRelightTarget(pos, card)) {
      if (!this.repairTileAt(pos)) return false;
      this.hoveredTile = null;
      if (this.berries < card.cost) this.selectedCardUid = null;
      return true;
    }

    const tile = this.grid[pos.y][pos.x];
    if (card.specialCardId === 'beacon_lantern') {
      const regular = new Set(this.getPreviewLinks(pos, card.tileId).wouldLightLandmarks);
      this.specialCardStats.beaconExtraLandmarkLinks += this.getPreviewLinks(pos, card.tileId, card.specialCardId).wouldLightLandmarks.filter(name => !regular.has(name)).length;
    }

    if (card.cost > 0) {
      this.berries -= card.cost;
    }
    if (card.cost === 0 || this.isShortCampaign()) {
      this.placementsLeft -= 1;
    }

    if (!check.willAutoBridge && !card.specialCardId) {
      this.builtCountsByKind[card.tileId] += 1;
    }

    if (this.usesRunDeck()) {
      if (card.isPinned) {
        this.refreshCardCost(card);
        if (this.berries < card.cost) {
          this.selectedCardUid = null;
        }
      } else {
        this.hand.splice(cardIdx, 1);
        this.discard.push(card);
        this.selectedCardUid = null;
      }
    } else if (!this.isFrontierMode()) {
      this.hand.splice(cardIdx, 1);
      this.selectedCardUid = null;
    } else {
      card.cost = card.specialCardId
        ? this.getSpecialCardCost(card.specialCardId)
        : this.getBuildingCardCost(card.tileId);
      if (this.berries < card.cost || (this.isShortCampaign() && this.placementsLeft === 0)) {
        this.selectedCardUid = null;
      }
    }

    if (check.willAutoBridge) {
      const spec = TILE_SPECS.bridge;
      tile.tileId = 'bridge';
      tile.specialCardId = undefined;
      tile.placed = true;
      tile.terrain = 'creek';
      tile.hp = spec.maxHp;
      tile.maxHp = spec.maxHp;
      tile.baseLightRadius = 0;
      tile.isSnuffed = false;
      tile.placedAtTime = this.simTime;
      this.emit({ type: 'TILE_PLACED', gridPos: { ...pos }, tileId: 'bridge', isAutoBridge: true });
      this.emit({
        type: 'FLOATING_TEXT',
        pos: { x: pos.x, y: pos.y },
        text: 'BRIDGE!',
        color: '#E8D5B7',
      });
    } else {
      const spec = TILE_SPECS[card.tileId];
      const maxHp = card.tileId === 'lantern_post' ? this.getLanternMaxHp() : spec.maxHp;
      tile.tileId = card.tileId;
      tile.specialCardId = card.specialCardId;
      tile.tier = 1;
      tile.placed = true;
      tile.terrain = 'village';
      tile.hp = maxHp;
      tile.maxHp = maxHp;
      tile.baseLightRadius = spec.baseLightRadius + (card.specialCardId === 'beacon_lantern' ? 0.7 : 0);
      tile.currentLightRadius = spec.baseLightRadius > 0 ? 0.05 : 0;
      tile.isSnuffed = false;
      tile.placedAtTime = this.simTime;
      this.emit({ type: 'TILE_PLACED', gridPos: { ...pos }, tileId: card.tileId });
    }

    this.runNetworkUpdate();
    this.wavePlan = recomputeWavePreviews(this.wavePlan, this.grid, this.landmarks);
    this.hoveredTile = null;
    return true;
  }

  public rerollHand(): boolean {
    if (this.phase !== 'DAY_PHASE' || this.economy === 'berry-cards') return false;
    const cost = this.getRerollCost();
    if (this.berries < cost) return false;
    this.berries -= cost;
    this.hand = this.drawHand(4);
    this.selectedCardUid = null;
    this.emit({ type: 'CARD_REROLL' });
    return true;
  }

  private repairHealsHearth(): boolean {
    return this.economy === 'berry-cards' && !this.decisionScenarioId
      ? this.berryCardRules.repairHealsHearth
      : true;
  }

  public hasAnythingToRepair(): boolean {
    return (this.repairHealsHearth() && this.hearthHp < this.hearthMaxHp) || this.countBrokenTiles() > 0;
  }

  public repairAll(): boolean {
    if (this.phase !== 'DAY_PHASE') return false;
    if (!this.hasAnythingToRepair()) return false;
    const cost = this.getRepairCost();
    if (this.berries < cost) return false;
    this.berries -= cost;

    let relitCount = 0;
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const tile = this.grid[y][x];
        if (!this.isTileBroken(tile)) continue;
        if (tile.tileId === 'lantern_post' && tile.isSnuffed) {
          this.restoreLantern(tile);
          relitCount += 1;
        } else if (tile.maxHp > 0 && tile.hp < tile.maxHp) {
          tile.hp = tile.maxHp;
        }
        tile.wasDamagedThisNight = false;
      }
    }

    const prevHp = this.hearthHp;
    if (this.repairHealsHearth()) {
      this.hearthHp = Math.min(this.hearthMaxHp, this.hearthHp + 1);
    }
    const healedHearth = this.hearthHp - prevHp;

    this.runNetworkUpdate();
    this.wavePlan = recomputeWavePreviews(this.wavePlan, this.grid, this.landmarks);

    const text =
      relitCount > 0
        ? `REPAIRED (${relitCount} RELIT)`
        : healedHearth > 0
          ? `REPAIRED +${healedHearth} HP`
          : 'ALL REPAIRED';
    this.emit({
      type: 'FLOATING_TEXT',
      pos: { x: this.hearthPos.x, y: this.hearthPos.y },
      text,
      color: '#9AE38B',
    });
    return true;
  }

  public upgradeSquad(squadId: string, upgrade?: SquadUpgrade): boolean {
    if (!this.usesTraining()) return false;
    if (this.phase !== 'DAY_PHASE' || (this.economy === 'berry-cards' && !this.trainingAvailable)) return false;
    const squad = this.squads.find((s) => s.id === squadId);
    if (!squad) return false;
    const splitUpgrades = this.usesSquadUpgradeCards();
    if (splitUpgrades !== (upgrade !== undefined) || !this.canEquipSquadUpgrade(squad)) return false;
    if (this.usesDeckUpgradeCards() && upgrade !== this.deckUpgradeCard) return false;
    const cost = this.getTrainingCost(squad.level);
    if (this.berries < cost) return false;

    this.berries -= cost;
    if (this.economy === 'berry-cards') {
      this.trainingAvailable = false;
      if (this.usesDeckUpgradeCards()) this.deckUpgradeCard = null;
    }
    squad.level += 1;
    const scaling = this.economy === 'berry-cards' && !this.decisionScenarioId
      ? this.berryCardRules.squadUpgradeScaling
      : 'multiplicative';
    if (upgrade) {
      squad.cardUpgrade = upgrade;
      if (upgrade === 'armor') {
        squad.hasArmorUpgrade = true;
        const armorPct = this.economy === 'berry-cards' ? this.berryCardRules.armorBonusPercent : SQUAD_CARD_UPGRADES.armor.bonus;
        const bonusFraction = armorPct / 100;
        if (scaling === 'additive') {
          squad.baseMaxHp += Math.round(SQUAD_SPECS[squad.species].hp * bonusFraction);
        } else {
          squad.baseMaxHp = Math.round(squad.baseMaxHp * (1 + bonusFraction));
        }
        this.syncThicketBonus(false);
      } else {
        const bonusFraction = SQUAD_CARD_UPGRADES.attack.bonus / 100;
        if (scaling === 'additive') {
          squad.damage += Math.round(SQUAD_SPECS[squad.species].damage * bonusFraction);
        } else {
          squad.damage = Math.round(squad.damage * (1 + bonusFraction));
        }
      }
    } else {
      const training = getSquadTrainingStats(squad, scaling);
      squad.baseMaxHp = training.baseMaxHp;
      squad.damage = training.damage;
      this.syncThicketBonus(false);
    }
    const fullHeal = this.economy === 'berry-cards' && !this.decisionScenarioId
      ? this.berryCardRules.squadUpgradeFullHeal ?? !splitUpgrades
      : !splitUpgrades;
    if (fullHeal) {
      squad.hp = squad.maxHp;
      squad.isKnockedOut = false;
    }

    this.emit({ type: 'SQUAD_UPGRADED', species: squad.species, level: squad.level });
    this.emit({
      type: 'FLOATING_TEXT',
      pos: { x: squad.pos.x, y: squad.pos.y },
      text: upgrade ? SQUAD_CARD_UPGRADES[upgrade].name.toUpperCase() : `LV.${squad.level}!`,
      color: '#F2C14E',
    });
    return true;
  }

  public offerFeastBerries(): boolean {
    if (this.isDawnHarvestWinMode()) return false;
    if (this.phase !== 'DAY_PHASE' || (this.economy === 'berry-cards' && !this.feastAvailable)) return false;
    const goal = this.getHarvestGoal();
    if (this.harvestOffered >= goal) return false;
    const amount = this.getFeastOfferingAmount();
    if (amount <= 0 || this.berries < amount) return false;

    this.berries -= amount;
    this.harvestOffered += amount;
    if (this.economy === 'berry-cards') this.feastAvailable = false;
    this.emit({
      type: 'FEAST_OFFERED',
      amount,
      total: this.harvestOffered,
      goal,
    });
    this.emit({
      type: 'FLOATING_TEXT',
      pos: { x: this.hearthPos.x, y: this.hearthPos.y },
      text: `FEAST +${amount} (${this.harvestOffered}/${goal})`,
      color: '#FFD97D',
    });

    if (!this.endlessMode && this.harvestOffered >= goal) {
      this.selectedCardUid = null;
      this.finishCampaign('harvest');
    }
    return true;
  }

  public ringDuskBell(): boolean {
    if (this.phase !== 'DAY_PHASE') return false;
    if (this.decisionScenarioId) this.decisionDuskBerries = this.berries;

    this.phase = 'NIGHT_PHASE';
    if (this.usesRunDeck()) {
      const keptSpells: TileCard[] = [];
      for (const c of this.hand) {
        if (c.spellCardId) keptSpells.push(c);
        else if (!c.isPinned) this.discard.push(c);
      }
      this.hand = keptSpells;
    }
    this.tempLights = [];
    this.prismTickAccum = 0;
    this.selectedCardUid = null;
    this.selectedTilePos = null;
    this.selectedSquadId = null;
    this.armedAbilitySquadId = null;
    this.hoveredTile = null;
    this.manualSlowMo = false;
    this.isPaused = false;
    this.nightElapsed = 0;
    this.nightTick = 0;
    this.combatStepAccum = 0;
    this.patrolTickAccum = 0;
    this.otterKnockbackCooldowns.clear();
    this.shrineCooldowns.clear();
    this.lanternSnuffedAt.clear();
    this.patchRaidPreventedThisNight = false;
    this.tetherBreaksThisNight = 0;
    this.breachEdges.clear();
    this.lanternRelitByHares = undefined;
    this.lastBreach = undefined;
    this.nightHearthDamage = 0;

    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        this.grid[y][x].wasDamagedThisNight = false;
        this.grid[y][x].wickSavedThisNight = false;
      }
    }
    for (const lm of this.landmarks) {
      if (lm.landmarkId === 'sunken_bell_shrine') {
        lm.shrineReady = true;
      }
    }

    this.hearthPulseTimer = 4.5;
    this.apiaryCooldowns.clear();
    this.runNetworkUpdate();
    this.wavePlan = recomputeWavePreviews(this.wavePlan, this.grid, this.landmarks);
    const compression = this.economy === 'berry-cards' && !this.decisionScenarioId && this.day >= 3
      ? this.berryCardRules.midgameSpawnCompressionPercent
      : 0;
    this.spawnQueue = expandWaveSpawnQueue(this.wavePlan, compression);
    this.enemies = [];
    this.projectiles = [];
    this.updateTimeScale();
    this.emit({ type: 'DUSK_BELL' });
    return true;
  }

  public pickDraftOption(index: number): boolean {
    if (this.phase !== 'DAWN_PHASE' || !this.usesRunDeck()) return false;
    const opt = this.pendingDraftChoices[index];
    if (!opt) return false;
    const card = opt.kind === 'structure' ? this.makeSpecialCard(opt.id) : this.makeSpellCard(opt.id);
    // The deck draws from the end. The draft takes a regular draw slot.
    const pile = this.berryCardRules.draftCardNextHand ? this.deck : this.discard;
    pile.push(card);
    if (opt.kind === 'structure' && !this.unlockedSpecialCards.includes(opt.id)) {
      this.unlockedSpecialCards.push(opt.id);
    }
    this.pendingDraftChoices = [];
    return true;
  }

  public skipDraft(): boolean {
    if (this.phase !== 'DAWN_PHASE' || this.pendingDraftChoices.length === 0) return false;
    this.pendingDraftChoices = [];
    return true;
  }

  public continueFromDawn(): boolean {
    if (this.phase !== 'DAWN_PHASE') return false;
    const scenario = findDecisionScenario(this.decisionScenarioId);
    if (scenario && !this.canContinueDecisionScenario()) return false;
    if (this.pendingBoonChoices.length > 0 || this.pendingSpecialChoices.length > 0 || this.pendingDraftChoices.length > 0) return false;

    this.beginPlanningDay();
    return true;
  }

  private beginPlanningDay(): void {
    const scenario = findDecisionScenario(this.decisionScenarioId);
    this.day += 1;
    this.phase = 'DAY_PHASE';
    this.dawnReport = null;
    this.tempLights = [];
    this.prismTickAccum = 0;
    this.placementsLeft = PLACEMENTS_PER_DAY;
    this.trainingAvailable = true;
    this.feastAvailable = true;
    if (this.usesRunDeck()) {
      for (const c of this.hand) {
        if (c.spellCardId) this.discard.push(c);
      }
      this.hand = this.drawRunDeckHand(3, false);
    } else {
      this.hand = scenario ? scenario.towers.map(kind => this.makeCard(kind)) : this.drawHand(4);
    }
    this.selectedCardUid = null;
    this.selectedTilePos = null;
    this.selectedSquadId = null;
    this.armedAbilitySquadId = null;
    this.hoveredTile = null;
    this.manualSlowMo = false;
    this.isPaused = false;
    this.enemies = [];
    this.projectiles = [];
    this.spawnQueue = [];
    for (const row of this.grid) {
      for (const tile of row) {
        if (tile.tileId === 'berry_patch') tile.wasDamagedThisNight = false;
      }
    }
    this.wavePlan = this.nextWave ?? this.buildMorningWave(this.day);
    this.nextWave = undefined;
    this.updateTimeScale();
    this.emit({ type: 'DAWN_CHIME', day: this.day });
  }

  private buildMorningWave(day: number): WavePlan {
    const scenario = findDecisionScenario(this.decisionScenarioId);
    // Preview first targets with every patch eligible for next night's raids.
    const grid = this.grid.map(row => row.map(tile => tile.tileId === 'berry_patch' && tile.wasDamagedThisNight
      ? { ...tile, wasDamagedThisNight: false }
      : tile));
    return buildWavePlan(
      day,
      grid,
      this.landmarks,
      this.seed,
      scenario ? scenario.waveObjectives : this.economy === 'berry-cards' && this.berryCardRules.waveObjectivesEnabled,
      this.runModifier,
      this.economy === 'berry-cards' && this.berryCardRules.landmarkHeatEnabled,
      this.usesContestedStrongholds(),
      this.isShortCampaign(),
    );
  }

  // -------------------------------------------------------------------------
  // Squad Controls & Signature Abilities
  // -------------------------------------------------------------------------

  public toggleReserve(id: string): boolean {
    if (this.phase !== 'DAY_PHASE' && this.phase !== 'NIGHT_PHASE') return false;
    if (!this.squads.some(squad => squad.id === id)) return false;
    if (!this.reservedAbilities.delete(id)) this.reservedAbilities.add(id);
    return true;
  }

  public selectSquad(id: string | null): void {
    this.armedAbilitySquadId = null;
    if (id === null) {
      this.selectedSquadId = null;
      this.updateTimeScale();
      this.emit({ type: 'SQUAD_SELECTED', squadId: null });
      return;
    }

    const squad = this.squads.find((s) => s.id === id);
    if (!squad || squad.isKnockedOut) return;

    this.selectedCardUid = null;
    this.selectedSquadId = id;
    this.updateTimeScale();
    this.emit({ type: 'SQUAD_SELECTED', squadId: id });
  }

  public armAbility(squadId: string | null): boolean {
    if (squadId === null) {
      this.armedAbilitySquadId = null;
      return true;
    }
    if (this.phase !== 'NIGHT_PHASE') return false;
    const squad = this.squads.find((s) => s.id === squadId);
    if (!squad || squad.isKnockedOut || squad.abilityCooldownRemaining > 0) return false;

    const wasSelected = this.selectedSquadId === squad.id;
    this.selectedCardUid = null;
    this.selectedSquadId = squad.id;
    this.updateTimeScale();
    if (!wasSelected) {
      this.emit({ type: 'SQUAD_SELECTED', squadId: squad.id });
    }

    if (squad.species === 'badger') {
      return this.triggerSquadAbility(squad.id);
    }

    if (this.armedAbilitySquadId === squad.id) {
      this.armedAbilitySquadId = null;
    } else {
      this.armedAbilitySquadId = squad.id;
    }
    return true;
  }

  public handleTileLeftClick(pos: GridPos): boolean {
    if (!isInBounds(pos.x, pos.y)) return false;

    if (this.phase === 'DAY_PHASE') {
      if (this.selectedCardUid) {
        return this.placeCardAt(pos);
      }
      const clickedSquad = this.squads.find(
        (s) => !s.isKnockedOut && sameTile(s.currentTile, pos),
      );
      if (clickedSquad) {
        this.selectSquad(clickedSquad.id === this.selectedSquadId ? null : clickedSquad.id);
        return true;
      }
      if (this.selectedSquadId) {
        return this.issueSquadMove(this.selectedSquadId, pos);
      }
      if (this.isFrontierMode()) {
        const sameSelected = this.selectedTilePos && sameTile(this.selectedTilePos, pos);
        this.selectTile(sameSelected ? null : pos);
        return this.selectedTilePos !== null || Boolean(sameSelected);
      }
      return false;
    }

    if (this.phase === 'NIGHT_PHASE') {
      if (this.usesRunDeck() && this.selectedCardUid) {
        const card = this.hand.find((c) => c.uid === this.selectedCardUid);
        if (card?.spellCardId) {
          return this.castSpellAt(pos);
        }
      }
      if (this.armedAbilitySquadId) {
        this.triggerSquadAbility(this.armedAbilitySquadId, pos);
        return true;
      }
      const clickedSquad = this.squads.find(
        (s) =>
          !s.isKnockedOut &&
          (sameTile(s.currentTile, pos) || Math.hypot(s.pos.x - pos.x, s.pos.y - pos.y) < 0.6),
      );
      if (clickedSquad) {
        this.selectSquad(clickedSquad.id === this.selectedSquadId ? null : clickedSquad.id);
        return true;
      }
      if (this.selectedSquadId) {
        return this.issueSquadMove(this.selectedSquadId, pos);
      }
    }

    return false;
  }

  public handleTileRightClick(pos: GridPos): boolean {
    if (!isInBounds(pos.x, pos.y)) return false;
    if (this.armedAbilitySquadId) {
      this.armedAbilitySquadId = null;
      return true;
    }
    if (this.selectedSquadId) {
      this.selectedSquadId = null;
      this.updateTimeScale();
      return true;
    }
    this.selectedCardUid = null;
    this.selectedTilePos = null;
    this.updateTimeScale();
    return false;
  }

  public castSpellAt(pos: GridPos): boolean {
    if (this.phase !== 'NIGHT_PHASE' || !this.usesRunDeck() || !isInBounds(pos.x, pos.y)) return false;
    if (!this.selectedCardUid) return false;
    const cardIdx = this.hand.findIndex((c) => c.uid === this.selectedCardUid);
    if (cardIdx < 0) return false;
    const card = this.hand[cardIdx];
    const spellId = card.spellCardId;
    if (!spellId) return false;
    if (this.berries < card.cost) return false;

    const spec = SPELL_CARD_SPECS[spellId];
    this.berries -= card.cost;
    this.hand.splice(cardIdx, 1);
    this.discard.push(card);
    this.selectedCardUid = null;
    this.updateTimeScale();

    this.emit({ type: 'SPELL_CAST', spellId, gridPos: { ...pos }, radius: spec.radius });

    if (spellId === 'signal_flare') {
      const duration = spec.duration ?? 6;
      this.tempLights.push({
        id: this.allocId('flare'),
        pos: { x: pos.x, y: pos.y },
        radius: spec.radius,
        remaining: duration,
        duration,
      });
      this.emit({
        type: 'FLOATING_TEXT',
        pos: { x: pos.x, y: pos.y },
        text: 'FLARE!',
        color: '#F0B64B',
      });
    } else if (spellId === 'bell_shock') {
      for (let i = this.enemies.length - 1; i >= 0; i--) {
        const e = this.enemies[i];
        if (e.hp <= 0) continue;
        if (Math.hypot(e.pos.x - pos.x, e.pos.y - pos.y) <= spec.radius) {
          e.stunTimer = Math.max(e.stunTimer ?? 0, 2.5);
          this.damageEnemy(e, 22);
        }
      }
      this.emit({ type: 'BELL_TOLL', gridPos: { ...pos }, radius: spec.radius });
      this.emit({ type: 'CAMERA_SHAKE', intensity: 0.25, duration: 0.22 });
      this.emit({
        type: 'FLOATING_TEXT',
        pos: { x: pos.x, y: pos.y },
        text: 'SHOCK!',
        color: '#C98A42',
      });
    } else if (spellId === 'creek_surge') {
      for (let i = this.enemies.length - 1; i >= 0; i--) {
        const e = this.enemies[i];
        if (e.hp <= 0) continue;
        const dx = e.pos.x - pos.x;
        const dy = e.pos.y - pos.y;
        const dist = Math.hypot(dx, dy);
        if (dist <= spec.radius) {
          const nx = dist > 0.01 ? dx / dist : 0;
          const ny = dist > 0.01 ? dy / dist : 1;
          e.knockbackTimer = 0.35;
          e.knockbackVel = { x: nx * 5.2, y: ny * 5.2 };
          e.slowFactor = Math.max(e.slowFactor, 0.5);
          e.slowTimer = Math.max(e.slowTimer, 3.0);
        }
      }
      this.emit({
        type: 'FLOATING_TEXT',
        pos: { x: pos.x, y: pos.y },
        text: 'SURGE!',
        color: '#4F9DA6',
      });
    } else if (spellId === 'kindle') {
      for (let y = 0; y < GRID_SIZE; y++) {
        for (let x = 0; x < GRID_SIZE; x++) {
          const tile = this.grid[y][x];
          if (tile.tileId !== 'lantern_post' || !tile.isSnuffed) continue;
          if (Math.hypot(x - pos.x, y - pos.y) <= spec.radius) {
            tile.isSnuffed = false;
            tile.hp = Math.max(tile.hp, Math.round(tile.maxHp * 0.5));
            tile.currentLightRadius = Math.max(tile.currentLightRadius, 0.05);
            this.lanternSnuffedAt.delete(tileKey(x, y));
            this.emit({ type: 'LANTERN_RELIT', gridPos: { x, y } });
          }
        }
      }
      this.runNetworkUpdate();
      this.emit({
        type: 'FLOATING_TEXT',
        pos: { x: pos.x, y: pos.y },
        text: 'KINDLED!',
        color: '#E07D32',
      });
    }

    return true;
  }

  public handleEscape(): void {
    if (this.armedAbilitySquadId) {
      this.armedAbilitySquadId = null;
      return;
    }
    this.selectedCardUid = null;
    this.selectedTilePos = null;
    this.selectedSquadId = null;
    this.hoveredTile = null;
    this.manualSlowMo = false;
    this.updateTimeScale();
  }

  public issueSquadMove(squadId: string, to: GridPos): boolean {
    return this.moveSquadInternal(squadId, to, true);
  }

  private moveSquadInternal(squadId: string, to: GridPos, isManual: boolean): boolean {
    if (!isInBounds(to.x, to.y)) return false;
    const squad = this.squads.find((s) => s.id === squadId);
    if (!squad || squad.isKnockedOut) return false;

    const dest = this.grid[to.y][to.x];
    if (dest.tileId === 'cottage') return false;

    if (this.phase === 'DAY_PHASE') {
      squad.currentTile = { x: to.x, y: to.y };
      squad.anchorTile = { x: to.x, y: to.y };
      squad.isIntercepting = false;
      squad.pos = { x: to.x, y: to.y };
      squad.path = [];
      squad.targetTile = null;
      this.emit({ type: 'SQUAD_MOVE', squadId: squad.id, to: { ...to } });
      return true;
    }

    if (this.phase === 'NIGHT_PHASE') {
      const mode = squad.species === 'otter' ? 'otter' : 'squad';
      const startTile: GridPos = { x: Math.round(squad.pos.x), y: Math.round(squad.pos.y) };
      const path = findPath(this.grid, startTile, to, { mode, allowUnplaced: true });
      if (path.length === 0) return false;

      // Drop the starting tile if already close to it.
      if (path.length > 1 && sameTile(path[0], startTile)) {
        squad.path = path.slice(1);
      } else {
        squad.path = path;
      }
      squad.targetTile = { x: to.x, y: to.y };
      if (isManual) {
        squad.anchorTile = { x: to.x, y: to.y };
        squad.isIntercepting = false;
        squad.shieldwallActive = false;
        if (this.armedAbilitySquadId === squad.id) {
          this.armedAbilitySquadId = null;
        }
        if (this.selectedSquadId === squad.id) {
          this.selectedSquadId = null;
        }
        this.updateTimeScale();
        this.emit({ type: 'SQUAD_MOVE', squadId: squad.id, to: { ...to } });
      } else {
        squad.isIntercepting = true;
      }
      return true;
    }

    return false;
  }

  private isValidLandingTile(pos: GridPos, allowCreek: boolean): boolean {
    if (!isInBounds(pos.x, pos.y)) return false;
    const tile = this.grid[pos.y][pos.x];
    if (tile.tileId === 'cottage') return false;
    if (!allowCreek && tile.terrain === 'creek' && tile.tileId !== 'bridge') return false;
    return true;
  }

  private findNearestValidLanding(pos: GridPos, allowCreek: boolean): GridPos {
    const clamped: GridPos = {
      x: Math.max(0, Math.min(GRID_SIZE - 1, Math.round(pos.x))),
      y: Math.max(0, Math.min(GRID_SIZE - 1, Math.round(pos.y))),
    };
    if (this.isValidLandingTile(clamped, allowCreek)) return clamped;

    let best: GridPos | null = null;
    let bestDist = Infinity;
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const candidate = { x, y };
        if (!this.isValidLandingTile(candidate, allowCreek)) continue;
        const d = gridDist(clamped, candidate);
        if (d < bestDist - 1e-9) {
          bestDist = d;
          best = candidate;
        }
      }
    }
    return best ?? { x: this.hearthPos.x, y: this.hearthPos.y };
  }

  private hasTowerNear(pos: GridPos, radius: number): boolean {
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        if (this.grid[y][x].tileId === 'squirrel_belfry' && gridDist(pos, { x, y }) <= radius) {
          return true;
        }
      }
    }
    for (const lm of this.landmarks) {
      if (lm.landmarkId === 'ancient_hollow_oak' && gridDist(pos, lm.gridPos) <= radius) {
        return true;
      }
    }
    return false;
  }

  private finishAbilityCast(): void {
    this.armedAbilitySquadId = null;
    this.selectedSquadId = null;
    this.updateTimeScale();
  }

  public triggerSquadAbility(squadId: string, target?: GridPos): boolean {
    return this.triggerSquadAbilityInternal(squadId, target, true);
  }

  private triggerSquadAbilityInternal(squadId: string, target: GridPos | undefined, isManual: boolean): boolean {
    if (this.phase !== 'NIGHT_PHASE') return false;
    const squad = this.squads.find((s) => s.id === squadId);
    if (!squad || squad.isKnockedOut) return false;
    if (squad.abilityCooldownRemaining > 0) return false;

    if (squad.species === 'badger') {
      squad.abilityCooldownRemaining = this.getEffectiveAbilityCooldown(squad.abilityCooldown);
      squad.shieldwallActive = true;
      squad.abilityActiveRemaining = SHIELDWALL_DURATION;
      squad.path = [];
      squad.targetTile = null;
      squad.currentTile = { x: Math.round(squad.pos.x), y: Math.round(squad.pos.y) };
      for (let i = this.enemies.length - 1; i >= 0; i--) {
        const enemy = this.enemies[i];
        if (!enemy.isFlying && Math.hypot(enemy.pos.x - squad.pos.x, enemy.pos.y - squad.pos.y) <= 1.5) {
          this.damageEnemy(enemy, 8);
        }
      }
      this.emit({
        type: 'ABILITY_SHIELDWALL',
        gridPos: { ...squad.currentTile },
        squadId: squad.id,
      });
      this.emit({
        type: 'FLOATING_TEXT',
        pos: { x: squad.pos.x, y: squad.pos.y },
        text: 'SHIELD UP!',
        color: '#FFD97D',
      });
      if (isManual) this.finishAbilityCast();
      return true;
    }

    if (squad.species === 'hare') {
      const from = { x: Math.round(squad.pos.x), y: Math.round(squad.pos.y) };
      let snuffedTarget: GridPos | null = null;
      if (
        target &&
        isInBounds(target.x, target.y) &&
        this.grid[target.y][target.x].tileId === 'lantern_post' &&
        this.grid[target.y][target.x].isSnuffed
      ) {
        snuffedTarget = { x: target.x, y: target.y };
      } else {
        snuffedTarget = findNearestSnuffedLantern(this.grid, from);
      }

      const rawDest =
        snuffedTarget ??
        (target && isInBounds(target.x, target.y) ? { x: target.x, y: target.y } : from);
      const dest = this.findNearestValidLanding(rawDest, false);

      // Don't waste the 15s cooldown if nothing happens (same tile, no lantern to relight, no tower to buff).
      const willRelight = snuffedTarget !== null;
      if (!willRelight && sameTile(dest, from) && !this.hasTowerNear(dest, KINDLE_BUFF_RADIUS)) {
        return false;
      }

      squad.abilityCooldownRemaining = this.getEffectiveAbilityCooldown(squad.abilityCooldown);
      squad.pos = { x: dest.x, y: dest.y };
      squad.currentTile = { x: dest.x, y: dest.y };
      squad.path = [];
      squad.targetTile = null;
      squad.dashTimer = 0.45;
      squad.towerBuffRemaining = KINDLE_BUFF_DURATION;

      for (let i = this.enemies.length - 1; i >= 0; i--) {
        const enemy = this.enemies[i];
        if (Math.hypot(enemy.pos.x - dest.x, enemy.pos.y - dest.y) <= 1.8) {
          enemy.stunTimer = Math.max(enemy.stunTimer ?? 0, 1.4);
          this.damageEnemy(enemy, 18);
        }
      }

      let relit = false;
      const lanternPos = snuffedTarget ?? dest;
      const lanternTile = this.grid[lanternPos.y][lanternPos.x];
      if (lanternTile.tileId === 'lantern_post' && lanternTile.isSnuffed) {
        this.restoreLantern(lanternTile);
        this.lanternRelitByHares = { ...lanternPos };
        relit = true;
        this.emit({
          type: 'FLOATING_TEXT',
          pos: { x: lanternPos.x, y: lanternPos.y },
          text: 'RELIT!',
          color: '#FFD97D',
        });
        this.runNetworkUpdate();
        this.wavePlan = recomputeWavePreviews(this.wavePlan, this.grid, this.landmarks);
      }

      this.emit({ type: 'ABILITY_KINDLE_DASH', from, to: { ...dest }, relit });
      if (isManual) this.finishAbilityCast();
      return true;
    }

    if (squad.species === 'otter') {
      const from = { x: Math.round(squad.pos.x), y: Math.round(squad.pos.y) };
      let rawDest: GridPos;
      if (target && isInBounds(target.x, target.y)) {
        const dx = target.x - squad.pos.x;
        const dy = target.y - squad.pos.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 2.0) {
          const scale = 2.0 / dist;
          rawDest = {
            x: Math.max(0, Math.min(GRID_SIZE - 1, Math.round(squad.pos.x + dx * scale))),
            y: Math.max(0, Math.min(GRID_SIZE - 1, Math.round(squad.pos.y + dy * scale))),
          };
        } else {
          rawDest = { x: target.x, y: target.y };
        }
      } else {
        const nearest = this.findNearestEnemy(squad.pos, 2.5);
        if (nearest) {
          rawDest = {
            x: Math.max(0, Math.min(GRID_SIZE - 1, Math.round(nearest.pos.x))),
            y: Math.max(0, Math.min(GRID_SIZE - 1, Math.round(nearest.pos.y))),
          };
        } else {
          rawDest = from;
        }
      }

      const dest = this.findNearestValidLanding(rawDest, true);
      squad.abilityCooldownRemaining = this.getEffectiveAbilityCooldown(squad.abilityCooldown);
      squad.pos = { x: dest.x, y: dest.y };
      squad.currentTile = { x: dest.x, y: dest.y };
      squad.path = [];
      squad.targetTile = null;
      squad.dashTimer = 0.35;

      const burstDmg = Math.round(44 * (1 + 0.25 * (squad.level - 1)));
      let hitCount = 0;
      for (let i = this.enemies.length - 1; i >= 0; i--) {
        const enemy = this.enemies[i];
        const dx = enemy.pos.x - dest.x;
        const dy = enemy.pos.y - dest.y;
        const dist = Math.hypot(dx, dy);
        if (dist <= 1.25) {
          hitCount += 1;
          const nx = dist > 0.01 ? dx / dist : 0;
          const ny = dist > 0.01 ? dy / dist : 1;
          enemy.knockbackTimer = 0.25;
          enemy.knockbackVel = { x: nx * 5.0, y: ny * 5.0 };
          this.damageEnemy(enemy, burstDmg);
        }
      }

      this.emit({ type: 'ABILITY_RIVER_AMBUSH', from, to: { ...dest }, hitCount });
      this.emit({
        type: 'FLOATING_TEXT',
        pos: { x: dest.x, y: dest.y },
        text: 'JUMP!',
        color: '#88DCE8',
      });
      if (isManual) this.finishAbilityCast();
      return true;
    }

    if (squad.species === 'squirrel') {
      let dest: GridPos;
      if (target && isInBounds(target.x, target.y)) {
        const dx = target.x - squad.pos.x;
        const dy = target.y - squad.pos.y;
        const dist = Math.hypot(dx, dy);
        if (dist > ACORN_VOLLEY_RANGE) {
          const scale = ACORN_VOLLEY_RANGE / dist;
          dest = {
            x: Math.max(0, Math.min(GRID_SIZE - 1, Math.round(squad.pos.x + dx * scale))),
            y: Math.max(0, Math.min(GRID_SIZE - 1, Math.round(squad.pos.y + dy * scale))),
          };
        } else {
          dest = { x: target.x, y: target.y };
        }
      } else {
        const nearest = this.findNearestEnemy(squad.pos, ACORN_VOLLEY_RANGE);
        dest = nearest
          ? { x: Math.round(nearest.pos.x), y: Math.round(nearest.pos.y) }
          : { x: squad.currentTile.x, y: squad.currentTile.y };
      }

      squad.abilityCooldownRemaining = this.getEffectiveAbilityCooldown(squad.abilityCooldown);
      const dmg = Math.round(16 * (1 + 0.2 * (squad.level - 1)));
      const count = 8;
      for (let i = 0; i < count; i++) {
        const offsetAngle = (i / count) * Math.PI * 2;
        const jitterR = i === 0 ? 0 : 0.28;
        this.projectiles.push({
          id: this.allocId('proj'),
          kind: 'volley_acorn',
          from: { x: squad.pos.x, y: squad.pos.y },
          to: {
            x: dest.x + Math.cos(offsetAngle) * jitterR,
            y: dest.y + Math.sin(offsetAngle) * jitterR,
          },
          progress: -i * 0.12,
          duration: 0.42,
          arcHeight: 1.55,
          damage: dmg,
          targetEnemyId: null,
          slowFactor: 0.55,
          slowDuration: 3.2,
          aoeRadius: 1.0,
        });
      }

      this.emit({ type: 'ABILITY_ACORN_VOLLEY', to: { ...dest }, count });
      this.emit({
        type: 'FLOATING_TEXT',
        pos: { x: dest.x, y: dest.y },
        text: 'ACORN RAIN!',
        color: '#F2C14E',
      });
      if (isManual) this.finishAbilityCast();
      return true;
    }

    return false;
  }

  // -------------------------------------------------------------------------
  // Main Simulation Step
  // -------------------------------------------------------------------------

  public step(realDt: number): void {
    if (!Number.isFinite(realDt) || realDt <= 0) return;
    this.stepVisuals(realDt);
    if (this.phase !== 'NIGHT_PHASE') return;

    this.updateTimeScale();
    let remaining = realDt;
    while (this.phase === 'NIGHT_PHASE' && this.timeScale > 0) {
      const untilTick = (COMBAT_STEP_SECONDS - this.combatStepAccum) / this.timeScale;
      if (remaining + 1e-9 < untilTick) {
        this.combatStepAccum += remaining * this.timeScale;
        break;
      }
      remaining = Math.max(0, remaining - untilTick);
      this.combatStepAccum = 0;
      this.stepNight(COMBAT_STEP_SECONDS);
      // A knockout can end selection slow motion during this tick.
      this.updateTimeScale();
    }
  }

  private stepVisuals(dtReal: number): void {
    this.simTime += dtReal;

    // Smoothly tween nightFactor using realDt.
    const nightTarget =
      this.phase === 'NIGHT_PHASE' ? 1.0 : this.phase === 'GAME_OVER' ? 0.88 : 0.0;
    const nightRate = this.phase === 'NIGHT_PHASE' ? 1.6 : 1.4;
    this.nightFactor += (nightTarget - this.nightFactor) * (1 - Math.exp(-nightRate * dtReal));

    // Smoothly tween every tile's currentLightRadius using realDt.
    const lightMult = this.getLightRadiusMultiplier();
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const tile = this.grid[y][x];
        const target =
          tile.isConnectedToHearth && !tile.isSnuffed && tile.baseLightRadius > 0
            ? tile.baseLightRadius * lightMult
            : 0;
        const diff = target - tile.currentLightRadius;
        if (Math.abs(diff) < 0.002) {
          tile.currentLightRadius = target;
        } else {
          const rate = diff > 0 ? 4.8 : 3.2;
          tile.currentLightRadius += diff * (1 - Math.exp(-rate * dtReal));
        }
      }
    }

    // Prune expired snapped tether edges.
    if (this.tethers.length > 0) {
      this.tethers = this.tethers.filter(
        (t) =>
          t.isLit ||
          (t.snappedAt !== null && this.simTime - t.snappedAt < SNAPPED_TETHER_RETENTION_SEC),
      );
    }
  }

  private stepNight(dt: number): void {
    this.nightTick += 1;
    this.nightElapsed += dt;

    // 0. Tick down temporary light flares.
    for (let i = this.tempLights.length - 1; i >= 0; i--) {
      this.tempLights[i].remaining -= dt;
      if (this.tempLights[i].remaining <= 0) {
        this.tempLights.splice(i, 1);
      }
    }

    // 1. Spawn scheduled enemies.
    while (this.spawnQueue.length > 0 && this.spawnQueue[0].delay <= this.nightElapsed) {
      const next = this.spawnQueue.shift()!;
      this.spawnEnemy(next.kind, next.spawnTile, next.edge);
    }

    // 2. Step squads (patrol leash, smart auto-cast, movement, buffs, cooldowns, attacks).
    this.patrolTickAccum += dt;
    if (this.patrolTickAccum >= 0.35) {
      this.patrolTickAccum -= 0.35;
      this.stepSquadPatrol();
      this.stepSquadAutoCast();
    }
    this.stepSquads(dt);

    // 3. Step enemies (movement, blocking, attacks).
    this.stepEnemies(dt);

    // 4. Step towers (Squirrel Belfries, Ancient Hollow Oak, Sunken Bell Shrine).
    this.stepTowers(dt);

    // 4b. Step boon effects (Hearth Embers & Briar Apiaries).
    this.stepBoonEffects(dt);

    // 4c. Step Prism Post burning tether wires.
    this.stepPrismWires(dt);

    // 5. Step projectiles.
    this.stepProjectiles(dt);

    // 6. Check Loss / Win transitions.
    if (this.hearthHp <= 0) {
      this.hearthHp = 0;
      this.nightSummary = this.summarizeNight();
      this.phase = 'GAME_OVER';
      this.selectedSquadId = null;
      this.armedAbilitySquadId = null;
      this.updateTimeScale();
      this.emit({ type: 'GAME_OVER' });
      return;
    }

    if (this.spawnQueue.length === 0 && this.enemies.length === 0) {
      this.emit({ type: 'HITSTOP', duration: 0.08 });
      this.enterDawnPhase();
    }
  }

  private stepSquadPatrol(): void {
    for (const squad of this.squads) {
      if (squad.isKnockedOut || squad.shieldwallActive) continue;
      if (!squad.isIntercepting && squad.path.length > 0) continue;

      const isRanged = squad.species === 'squirrel';
      // Ranged Squirrels hold their assigned post instead of wandering out toward threats.
      if (isRanged) {
        if (
          gridDist(squad.pos, squad.anchorTile) > 0.55 &&
          (squad.path.length === 0 || squad.isIntercepting)
        ) {
          this.moveSquadInternal(squad.id, squad.anchorTile, false);
        }
        continue;
      }

      const combatRadius = Math.max(0.95, this.getSquadEffectiveRange(squad));
      const inCombat = this.enemies.some(
        (e) =>
          e.hp > 0 &&
          !e.isFlying &&
          Math.hypot(e.pos.x - squad.pos.x, e.pos.y - squad.pos.y) <= combatRadius,
      );
      if (inCombat) continue;

      const mode = squad.species === 'otter' ? 'otter' : 'squad';
      const guardingPatch = this.isGuardingBerryPatch(squad);
      const effectiveLeash = guardingPatch ? GUARD_CREW_RADIUS + 0.6 : PATROL_LEASH_RADIUS;
      const maxPathSteps = Math.ceil(effectiveLeash) + 1;

      let bestThreat: EnemyState | null = null;
      let bestScore = Infinity;
      for (const e of this.enemies) {
        if (e.hp <= 0 || e.isFlying) continue;
        if (gridDist(e.pos, squad.anchorTile) > effectiveLeash) continue;

        let score = gridDist(e.pos, this.hearthPos);
        if (guardingPatch && e.targetTile && this.grid[e.targetTile.y]?.[e.targetTile.x]?.tileId === 'berry_patch') {
          score -= 2.5;
        }
        if (e.kind === 'stoat' || e.kind === 'stoat_boss') {
          const ex = Math.max(0, Math.min(GRID_SIZE - 1, Math.round(e.pos.x)));
          const ey = Math.max(0, Math.min(GRID_SIZE - 1, Math.round(e.pos.y)));
          let nearLitLantern = false;
          for (let dy = -1; dy <= 1 && !nearLitLantern; dy++) {
            for (let dx = -1; dx <= 1 && !nearLitLantern; dx++) {
              const nx = ex + dx;
              const ny = ey + dy;
              if (!isInBounds(nx, ny)) continue;
              const t = this.grid[ny][nx];
              if (t.tileId === 'lantern_post' && t.isConnectedToHearth && !t.isSnuffed) {
                nearLitLantern = true;
              }
            }
          }
          if (nearLitLantern) {
            score -= 1.2;
          }
        }

        if (score < bestScore) {
          bestScore = score;
          bestThreat = e;
        }
      }

      if (bestThreat) {
        const engageDist = 0.78;
        if (gridDist(bestThreat.pos, squad.pos) > engageDist) {
          const dest: GridPos = {
            x: Math.max(0, Math.min(GRID_SIZE - 1, Math.round(bestThreat.pos.x))),
            y: Math.max(0, Math.min(GRID_SIZE - 1, Math.round(bestThreat.pos.y))),
          };
          const startTile: GridPos = { x: Math.round(squad.pos.x), y: Math.round(squad.pos.y) };
          const path = findPath(this.grid, startTile, dest, { mode, allowUnplaced: true });
          if (path.length > 0 && path.length <= maxPathSteps) {
            this.moveSquadInternal(squad.id, dest, false);
          }
        }
      } else if (
        gridDist(squad.pos, squad.anchorTile) > 0.55 &&
        (squad.path.length === 0 || squad.isIntercepting)
      ) {
        this.moveSquadInternal(squad.id, squad.anchorTile, false);
      }
    }
  }

  private stepSquadAutoCast(): void {
    if (this.enemies.length === 0) return;

    for (const squad of this.squads) {
      if (squad.isKnockedOut || squad.abilityCooldownRemaining > 0) continue;
      // Don't hijack the squad the player is actively commanding or aiming.
      if (this.reservedAbilities.has(squad.id) || this.selectedSquadId === squad.id || this.armedAbilitySquadId === squad.id) continue;

      if (squad.species === 'badger') {
        const nearbyGround = this.enemies.filter(
          (e) =>
            e.hp > 0 &&
            !e.isFlying &&
            Math.hypot(e.pos.x - squad.pos.x, e.pos.y - squad.pos.y) <= 1.3,
        );
        const lowHpEngage = nearbyGround.length >= 1 && squad.hp <= squad.maxHp * 0.75;
        if (nearbyGround.length >= 2 || lowHpEngage) {
          this.triggerSquadAbilityInternal(squad.id, undefined, false);
        }
        continue;
      }

      if (squad.species === 'hare') {
        const from = { x: Math.round(squad.pos.x), y: Math.round(squad.pos.y) };
        const snuffed = findNearestSnuffedLantern(this.grid, from);
        if (snuffed) {
          const snuffedAt = this.lanternSnuffedAt.get(tileKey(snuffed.x, snuffed.y)) ?? this.nightElapsed;
          // Give the player a brief window to react manually before auto-relighting.
          if (this.nightElapsed - snuffedAt >= 2.0) {
            this.triggerSquadAbilityInternal(squad.id, snuffed, false);
            continue;
          }
        }
        const closeThreat = this.enemies.find(
          (e) =>
            e.hp > 0 &&
            Math.hypot(e.pos.x - squad.pos.x, e.pos.y - squad.pos.y) <= 1.8,
        );
        if (closeThreat && squad.hp <= squad.maxHp * 0.85) {
          this.triggerSquadAbilityInternal(
            squad.id,
            {
              x: Math.max(0, Math.min(GRID_SIZE - 1, Math.round(closeThreat.pos.x))),
              y: Math.max(0, Math.min(GRID_SIZE - 1, Math.round(closeThreat.pos.y))),
            },
            false,
          );
        }
        continue;
      }

      if (squad.species === 'otter') {
        let bestEnemy: EnemyState | null = null;
        let bestCluster = 0;
        for (const e of this.enemies) {
          if (e.hp <= 0 || e.isFlying) continue;
          if (Math.hypot(e.pos.x - squad.pos.x, e.pos.y - squad.pos.y) > 2.2) continue;
          let cluster = 0;
          for (const other of this.enemies) {
            if (other.hp <= 0 || other.isFlying) continue;
            if (Math.hypot(other.pos.x - e.pos.x, other.pos.y - e.pos.y) <= 1.25) {
              cluster += 1;
            }
          }
          if (cluster > bestCluster) {
            bestCluster = cluster;
            bestEnemy = e;
          }
        }
        if (bestEnemy && bestCluster >= 2) {
          this.triggerSquadAbilityInternal(
            squad.id,
            {
              x: Math.max(0, Math.min(GRID_SIZE - 1, Math.round(bestEnemy.pos.x))),
              y: Math.max(0, Math.min(GRID_SIZE - 1, Math.round(bestEnemy.pos.y))),
            },
            false,
          );
        }
        continue;
      }

      if (squad.species === 'squirrel') {
        let bestEnemy: EnemyState | null = null;
        let bestCluster = 0;
        for (const e of this.enemies) {
          if (e.hp <= 0) continue;
          if (Math.hypot(e.pos.x - squad.pos.x, e.pos.y - squad.pos.y) > ACORN_VOLLEY_RANGE) continue;
          let cluster = 0;
          for (const other of this.enemies) {
            if (other.hp <= 0) continue;
            if (Math.hypot(other.pos.x - e.pos.x, other.pos.y - e.pos.y) <= 1.3) {
              cluster += 1;
            }
          }
          if (cluster > bestCluster) {
            bestCluster = cluster;
            bestEnemy = e;
          }
        }
        if (bestEnemy && bestCluster >= 2) {
          this.triggerSquadAbilityInternal(
            squad.id,
            {
              x: Math.max(0, Math.min(GRID_SIZE - 1, Math.round(bestEnemy.pos.x))),
              y: Math.max(0, Math.min(GRID_SIZE - 1, Math.round(bestEnemy.pos.y))),
            },
            false,
          );
        }
      }
    }
  }

  private stepPrismWires(dt: number): void {
    this.prismTickAccum += dt;
    if (this.prismTickAccum < 0.25) return;
    this.prismTickAccum -= 0.25;

    const prismEdges = this.tethers.filter((edge) => {
      if (!edge.isLit) return false;
      const a = this.grid[edge.from.y]?.[edge.from.x];
      const b = this.grid[edge.to.y]?.[edge.to.x];
      return a?.specialCardId === 'prism_post' || b?.specialCardId === 'prism_post';
    });
    if (prismEdges.length === 0) return;

    const tickDmg = Math.round(PRISM_WIRE_DAMAGE_PER_SEC * 0.25);
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (!e || e.hp <= 0) continue;
      for (let j = 0; j < prismEdges.length; j++) {
        const edge = prismEdges[j];
        if (distPointToSegment(e.pos.x, e.pos.y, edge.from.x, edge.from.y, edge.to.x, edge.to.y) <= 0.38) {
          this.damageEnemy(e, tickDmg);
          break;
        }
      }
    }
  }

  private stepBoonEffects(dt: number): void {
    // Hearth Embers: pulse every 4.0s scorching close raiders & mending neighbors.
    if (this.hasBoon('hearth_embers')) {
      this.hearthPulseTimer -= dt;
      if (this.hearthPulseTimer <= 0) {
        this.hearthPulseTimer = 4.0;
        const pulseRadius = 2.4;
        this.emit({ type: 'HEARTH_PULSE', radius: pulseRadius });
        for (let i = this.enemies.length - 1; i >= 0; i--) {
          const e = this.enemies[i];
          if (gridDist(e.pos, this.hearthPos) <= pulseRadius) {
            this.damageEnemy(e, 16);
          }
        }
        for (let y = 0; y < GRID_SIZE; y++) {
          for (let x = 0; x < GRID_SIZE; x++) {
            const t = this.grid[y][x];
            if (t.tileId === 'hearth' || t.maxHp <= 0 || t.isSnuffed) continue;
            if (gridDist(t.gridPos, this.hearthPos) <= 1.55 && t.hp < t.maxHp) {
              t.hp = Math.min(t.maxHp, t.hp + 8);
            }
          }
        }
      }
    }

    // Briar Apiaries: lit Berry Patches sting nearest Crow within 2.0 tiles every 1.4s.
    if (this.hasBoon('briar_apiaries')) {
      for (let y = 0; y < GRID_SIZE; y++) {
        for (let x = 0; x < GRID_SIZE; x++) {
          const t = this.grid[y][x];
          if (t.tileId !== 'berry_patch') continue;
          if (!t.isConnectedToHearth && !isTileLitByPosition(this.grid, t.gridPos, this.squads)) {
            continue;
          }
          const key = tileKey(x, y);
          const nextCd = (this.apiaryCooldowns.get(key) ?? 0) - dt;
          if (nextCd > 0) {
            this.apiaryCooldowns.set(key, nextCd);
            continue;
          }
          let nearestCrow: EnemyState | null = null;
          let bestDist = 2.5 + 1e-6;
          for (const e of this.enemies) {
            if (e.kind !== 'crow' || e.hp <= 0) continue;
            const d = Math.hypot(e.pos.x - x, e.pos.y - y);
            if (d <= bestDist) {
              bestDist = d;
              nearestCrow = e;
            }
          }
          if (nearestCrow) {
            this.apiaryCooldowns.set(key, 1.4);
            this.emit({
              type: 'APIARY_STING',
              from: { x, y },
              to: { x: nearestCrow.pos.x, y: nearestCrow.pos.y },
              kind: 'bee',
            });
            this.damageEnemy(nearestCrow, 20);
          } else {
            this.apiaryCooldowns.set(key, 0);
          }
        }
      }
    }
  }

  private spawnEnemy(kind: EnemyKind, spawnTile: GridPos, entryEdge?: EdgeSide, previousRoute: GridPos[] = []): void {
    const spec = ENEMY_SPECS[kind];
    this.discoveredIds.add(kind);
    const earlyDays = Math.min(this.day - 1, 5);
    const lateDays = Math.max(0, this.day - 6);
    const hpScale = 1 + earlyDays * 0.08 + lateDays * 0.14;
    let maxHp = Math.round(spec.hp * hpScale);
    if (this.hasPact('night_swarm')) {
      maxHp = Math.round(maxHp * 1.2);
    }
    if (this.runModifier === 'trail_pack' && !spec.isFlying) {
      maxHp = Math.round(maxHp * 1.08);
    }
    if (this.runModifier === 'crow_season' && spec.isFlying) {
      maxHp = Math.round(maxHp * 1.25);
    }
    if (this.hasDarkLandmark('ancient_hollow_oak')) {
      maxHp = Math.round(maxHp * 1.15);
    }

    let speedMult = 1.0;
    if (kind === 'weasel' && this.day === 1) speedMult = 0.82;
    else if (kind === 'weasel' && this.day === 2) speedMult = 0.9;
    if (kind === 'crow' && this.wavePlan.weather === 'murmuration') speedMult = 1.2;

    const isBoss = kind === 'stoat_boss' || kind === 'briarback_boss';

    const enemy: EnemyState = {
      id: this.allocId(kind),
      kind,
      entryEdge,
      routeTaken: [...previousRoute, { ...spawnTile }],
      pos: { x: spawnTile.x, y: spawnTile.y },
      path: [],
      pathIndex: 0,
      hp: maxHp,
      maxHp,
      damage: spec.damage,
      moveSpeed: spec.moveSpeed * speedMult,
      attackCooldown: 0,
      attackInterval: spec.attackInterval,
      targetTile: null,
      targetSquadId: null,
      slowTimer: 0,
      slowFactor: 0,
      facingAngle: 0,
      attackAnimTimer: 0,
      hitFlashTimer: 0,
      isFlying: spec.isFlying,
      knockbackTimer: 0,
      knockbackVel: { x: 0, y: 0 },
      isBoss: isBoss || undefined,
      summonTimer: kind === 'briarback_boss' ? 8.0 : undefined,
      raidExit: kind === 'crow' && this.wavePlan.objective === 'harvest' ? { ...spawnTile } : undefined,
    };

    this.assignEnemyTargetAndPath(enemy);
    this.enemies.push(enemy);

    if (kind === 'stoat_boss' || kind === 'briarback_boss') {
      this.emit({ type: 'BOSS_SPAWNED', kind, pos: { ...spawnTile } });
      this.emit({ type: 'CAMERA_SHAKE', intensity: 0.4, duration: 0.4 });
    }
  }

  private assignEnemyTargetAndPath(enemy: EnemyState): void {
    const from: GridPos = {
      x: Math.max(0, Math.min(GRID_SIZE - 1, Math.round(enemy.pos.x))),
      y: Math.max(0, Math.min(GRID_SIZE - 1, Math.round(enemy.pos.y))),
    };

    const goal = findWaveTarget(enemy.kind, from, this.grid, this.landmarks, this.wavePlan.objective);
    this.setEnemyTarget(enemy, from, goal);
  }

  private setEnemyTarget(enemy: EnemyState, from: GridPos, goal: GridPos): void {
    enemy.targetTile = { ...goal };
    enemy.path = findPath(this.grid, from, goal, { mode: enemy.isFlying ? 'enemy_flying' : 'enemy_ground' });
    enemy.pathIndex = enemy.path.length > 1 && sameTile(enemy.path[0], from) ? 1 : 0;
  }

  public isEnemyLit(enemy: EnemyState): boolean {
    return this.isEnemyLitForTowers(enemy);
  }

  private isEnemyLitForTowers(enemy: EnemyState): boolean {
    if (this.economy !== 'berry-cards' || !this.berryCardRules.enemiesRequireLight) return true;
    return isPointLit(
      this.grid,
      this.landmarks,
      this.squads,
      enemy.pos.x,
      enemy.pos.y,
      this.getLightRadiusMultiplier(),
      this.tempLights,
    );
  }

  private findNearestEnemy(pos: { x: number; y: number }, maxRange: number, includeFlying = true, requireLit = false): EnemyState | null {
    let best: EnemyState | null = null;
    let bestDist = maxRange + 1e-6;
    for (const enemy of this.enemies) {
      if (enemy.hp <= 0) continue;
      if (!includeFlying && enemy.isFlying) continue;
      if (requireLit && !this.isEnemyLitForTowers(enemy)) continue;
      const d = Math.hypot(enemy.pos.x - pos.x, enemy.pos.y - pos.y);
      if (d <= bestDist) {
        bestDist = d;
        best = enemy;
      }
    }
    return best;
  }

  private damageEnemy(enemy: EnemyState, amount: number): void {
    if (enemy.hp <= 0) return;
    enemy.hp -= amount;
    enemy.hitFlashTimer = 0.14;
    const killed = enemy.hp <= 0;
    this.emit({
      type: 'ENEMY_HIT',
      pos: { x: enemy.pos.x, y: enemy.pos.y },
      damage: amount,
      killed,
    });
    if (killed) {
      if (enemy.kind === 'crow') {
        const crowBonus = (this.hasBoon('crows_tithe') ? 2 : 0) + (this.runModifier === 'crow_season' ? 1 : 0);
        if (crowBonus > 0) {
          this.berries += crowBonus;
          this.emit({
            type: 'FLOATING_TEXT',
            pos: { x: enemy.pos.x, y: enemy.pos.y },
            text: `+${crowBonus} ${crowBonus === 1 ? 'BERRY' : 'BERRIES'}`,
            color: '#FFD97D',
          });
        }
      }
      const idx = this.enemies.indexOf(enemy);
      if (idx >= 0) this.enemies.splice(idx, 1);
      this.lastBlockEventAt.delete(enemy.id);
    }
  }

  private stepSquads(dt: number): void {
    for (const squad of this.squads) {
      squad.attackAnimTimer = Math.max(0, squad.attackAnimTimer - dt);
      squad.hitFlashTimer = Math.max(0, squad.hitFlashTimer - dt);
      squad.dashTimer = Math.max(0, squad.dashTimer - dt);
      squad.abilityCooldownRemaining = Math.max(0, squad.abilityCooldownRemaining - dt);
      squad.towerBuffRemaining = Math.max(0, squad.towerBuffRemaining - dt);

      if (squad.abilityActiveRemaining > 0) {
        squad.abilityActiveRemaining = Math.max(0, squad.abilityActiveRemaining - dt);
        if (squad.abilityActiveRemaining === 0) {
          squad.shieldwallActive = false;
        }
      }

      if (squad.species === 'otter') {
        const prevCd = this.otterKnockbackCooldowns.get(squad.id) ?? 0;
        if (prevCd > 0) {
          this.otterKnockbackCooldowns.set(squad.id, Math.max(0, prevCd - dt));
        }
      }

      if (squad.isKnockedOut) continue;

      // River Current boon: Otters regen 9 HP/s while swimming in Creek tiles.
      if (squad.species === 'otter' && this.hasBoon('river_current') && squad.hp < squad.maxHp) {
        const sx = Math.max(0, Math.min(GRID_SIZE - 1, Math.round(squad.pos.x)));
        const sy = Math.max(0, Math.min(GRID_SIZE - 1, Math.round(squad.pos.y)));
        if (this.grid[sy][sx].terrain === 'creek') {
          squad.hp = Math.min(squad.maxHp, squad.hp + 9 * dt);
        }
      }

      // Move along path.
      if (squad.path.length > 0 && !squad.shieldwallActive) {
        const next = squad.path[0];
        const dx = next.x - squad.pos.x;
        const dy = next.y - squad.pos.y;
        const dist = Math.hypot(dx, dy);

        const gx = Math.max(0, Math.min(GRID_SIZE - 1, Math.round(squad.pos.x)));
        const gy = Math.max(0, Math.min(GRID_SIZE - 1, Math.round(squad.pos.y)));
        const tile = this.grid[gy][gx];
        const inUnbridgedCreek = tile.terrain === 'creek' && tile.tileId !== 'bridge';
        const terrainSpeedMult = inUnbridgedCreek
          ? squad.creekSpeedMultiplier
          : tile.tileId === 'cobble_path'
            ? COBBLE_PATH_SQUAD_SPEED_MULT
            : 1;
        const boonSpeedMult =
          squad.species === 'otter' && this.hasBoon('river_current') ? 1.2 : 1.0;
        const speed = squad.moveSpeed * terrainSpeedMult * boonSpeedMult;
        const stepDist = speed * dt;

        if (dist <= stepDist) {
          squad.pos.x = next.x;
          squad.pos.y = next.y;
          squad.currentTile = { x: next.x, y: next.y };
          squad.path.shift();
          if (squad.path.length === 0) squad.targetTile = null;
        } else {
          squad.pos.x += (dx / dist) * stepDist;
          squad.pos.y += (dy / dist) * stepDist;
          squad.currentTile = { x: Math.round(squad.pos.x), y: Math.round(squad.pos.y) };
          squad.facingAngle = Math.atan2(dx, dy);
        }
      }

      // Auto-attack nearest enemy in range (lit tiles grant +LIT_SQUAD_ATTACK_SPEED_BONUS,
      // lit Old Apiary grants +APIARY_DAMAGE_BONUS & +APIARY_SPEED_BONUS).
      squad.attackCooldown = Math.max(0, squad.attackCooldown - dt);
      if (squad.attackCooldown <= 0) {
        const sx = Math.max(0, Math.min(GRID_SIZE - 1, Math.round(squad.pos.x)));
        const sy = Math.max(0, Math.min(GRID_SIZE - 1, Math.round(squad.pos.y)));
        const effectiveRange = this.getSquadEffectiveRange(squad, { x: sx, y: sy });
        const target = this.findNearestEnemy(squad.pos, effectiveRange);
        if (target) {
          const onLitTile =
            this.grid[sy][sx].isConnectedToHearth ||
            isTileLitByPosition(this.grid, { x: sx, y: sy }, this.squads);
          const apiaryLit = this.isApiaryLit();
          const speedMult =
            (onLitTile ? 1 + LIT_SQUAD_ATTACK_SPEED_BONUS : 1) *
            (apiaryLit ? 1 + APIARY_SPEED_BONUS : 1);
          const riverDmgMult =
            squad.species === 'otter' && this.hasBoon('river_current') ? 1.25 : 1;
          const highGroundDmgMult =
            squad.species === 'squirrel' && this.isHighGroundTile({ x: sx, y: sy })
              ? HIGH_GROUND_SQUIRREL_DAMAGE_MULT
              : 1;
          const dmg = Math.round(
            squad.damage * (apiaryLit ? 1 + APIARY_DAMAGE_BONUS : 1) * riverDmgMult * highGroundDmgMult,
          );
          squad.attackCooldown = squad.attackInterval / speedMult;
          squad.attackAnimTimer = 0.25;
          squad.facingAngle = Math.atan2(target.pos.x - squad.pos.x, target.pos.y - squad.pos.y);

          if (squad.species === 'squirrel') {
            this.projectiles.push({
              id: this.allocId('proj'),
              kind: 'acorn',
              from: { x: squad.pos.x, y: squad.pos.y },
              to: { x: target.pos.x, y: target.pos.y },
              progress: 0,
              duration: Math.max(0.18, Math.min(0.45, Math.hypot(target.pos.x - squad.pos.x, target.pos.y - squad.pos.y) * 0.16)),
              arcHeight: 0.75,
              damage: dmg,
              targetEnemyId: target.id,
              slowFactor: 0,
              slowDuration: 0,
              aoeRadius: 0,
            });
            this.emit({
              type: 'PROJECTILE_FIRED',
              kind: 'acorn',
              from: { ...squad.currentTile },
              to: { x: Math.round(target.pos.x), y: Math.round(target.pos.y) },
            });
          } else {
            if (
              squad.species === 'otter' &&
              !target.isFlying &&
              (this.otterKnockbackCooldowns.get(squad.id) ?? 0) <= 0
            ) {
              const ex = Math.max(0, Math.min(GRID_SIZE - 1, Math.round(target.pos.x)));
              const ey = Math.max(0, Math.min(GRID_SIZE - 1, Math.round(target.pos.y)));
              for (const d of CARDINAL_DIRS) {
                const nx = ex + d.x;
                const ny = ey + d.y;
                if (!isInBounds(nx, ny)) continue;
                const nt = this.grid[ny][nx];
                if (nt.terrain === 'creek' && nt.tileId !== 'bridge') {
                  target.knockbackTimer = 0.25;
                  target.knockbackVel = { x: d.x * 4.4, y: d.y * 4.4 };
                  this.otterKnockbackCooldowns.set(squad.id, OTTER_AUTO_KNOCKBACK_CD);
                  break;
                }
              }
            }
            this.damageEnemy(target, dmg);
          }
        }
      }
    }
  }

  private stepEnemies(dt: number): void {
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const enemy = this.enemies[i];
      if (!enemy || enemy.hp <= 0) continue;

      enemy.hitFlashTimer = Math.max(0, enemy.hitFlashTimer - dt);
      enemy.attackAnimTimer = Math.max(0, enemy.attackAnimTimer - dt);
      enemy.attackCooldown = Math.max(0, enemy.attackCooldown - dt);
      if (enemy.slowTimer > 0) {
        enemy.slowTimer = Math.max(0, enemy.slowTimer - dt);
        if (enemy.slowTimer === 0) enemy.slowFactor = 0;
      }

      // Stunned enemies (e.g., Sunken Bell Shrine toll) cannot move or attack.
      if (enemy.stunTimer && enemy.stunTimer > 0) {
        enemy.stunTimer = Math.max(0, enemy.stunTimer - dt);
        continue;
      }

      // Briarback Boss summons 2 Weasels every 8s while marching.
      if (enemy.kind === 'briarback_boss' && enemy.summonTimer !== undefined) {
        enemy.summonTimer -= dt;
        if (enemy.summonTimer <= 0) {
          enemy.summonTimer = 8.0;
          const bx = Math.max(0, Math.min(GRID_SIZE - 1, Math.round(enemy.pos.x)));
          const by = Math.max(0, Math.min(GRID_SIZE - 1, Math.round(enemy.pos.y)));
          this.spawnEnemy('weasel', { x: bx, y: by }, enemy.entryEdge, enemy.routeTaken);
          this.spawnEnemy('weasel', { x: Math.min(GRID_SIZE - 1, bx + 1), y: by }, enemy.entryEdge, enemy.routeTaken);
          this.emit({
            type: 'FLOATING_TEXT',
            pos: { x: enemy.pos.x, y: enemy.pos.y },
            text: 'MORE RAIDERS!',
            color: '#C78BFF',
          });
        }
      }

      // Knockback overrides normal movement briefly.
      if (enemy.knockbackTimer > 0) {
        enemy.knockbackTimer = Math.max(0, enemy.knockbackTimer - dt);
        const nextX = Math.max(0.1, Math.min(GRID_SIZE - 1.1, enemy.pos.x + enemy.knockbackVel.x * dt));
        const nextY = Math.max(0.1, Math.min(GRID_SIZE - 1.1, enemy.pos.y + enemy.knockbackVel.y * dt));
        const ngx = Math.max(0, Math.min(GRID_SIZE - 1, Math.round(nextX)));
        const ngy = Math.max(0, Math.min(GRID_SIZE - 1, Math.round(nextY)));
        const nextTile = this.grid[ngy][ngx];

        if (!enemy.isFlying && nextTile.tileId === 'cottage') {
          // Stop knockback at cottage walls.
          enemy.knockbackTimer = 0;
        } else if (!enemy.isFlying && nextTile.terrain === 'creek' && nextTile.tileId !== 'bridge') {
          // Creek splash knockback: bonus damage, brief slow, push safely back to nearest walkable bank.
          const bank = this.findNearestValidLanding({ x: Math.round(enemy.pos.x), y: Math.round(enemy.pos.y) }, false);
          enemy.pos.x = Math.max(0.1, Math.min(GRID_SIZE - 1.1, bank.x));
          enemy.pos.y = Math.max(0.1, Math.min(GRID_SIZE - 1.1, bank.y));
          enemy.knockbackTimer = 0;
          enemy.slowFactor = Math.max(enemy.slowFactor, CREEK_SPLASH_SLOW_FACTOR);
          enemy.slowTimer = Math.max(enemy.slowTimer, CREEK_SPLASH_SLOW_DURATION);
          this.emit({
            type: 'FLOATING_TEXT',
            pos: { x: nextX, y: nextY },
            text: 'SPLASH!',
            color: '#7FD4E6',
          });
          this.damageEnemy(enemy, CREEK_SPLASH_DAMAGE);
          if (enemy.hp > 0) {
            const goal = enemy.targetTile ?? this.hearthPos;
            enemy.path = findPath(this.grid, bank, goal, { mode: 'enemy_ground' });
            enemy.pathIndex = 0;
          }
          continue;
        } else {
          enemy.pos.x = nextX;
          enemy.pos.y = nextY;
        }

        if (enemy.knockbackTimer === 0 && enemy.hp > 0) {
          const from: GridPos = {
            x: Math.max(0, Math.min(GRID_SIZE - 1, Math.round(enemy.pos.x))),
            y: Math.max(0, Math.min(GRID_SIZE - 1, Math.round(enemy.pos.y))),
          };
          const goal = enemy.targetTile ?? this.hearthPos;
          enemy.path = findPath(this.grid, from, goal, {
            mode: enemy.isFlying ? 'enemy_flying' : 'enemy_ground',
          });
          enemy.pathIndex = 0;
        }
        continue;
      }

      // Ground enemies check for blocking squads.
      if (!enemy.isFlying) {
        let blocker: SquadState | null = null;
        let bestDist = Infinity;
        for (const squad of this.squads) {
          if (squad.isKnockedOut) continue;
          const d = Math.hypot(squad.pos.x - enemy.pos.x, squad.pos.y - enemy.pos.y);
          const interceptRadius = squad.shieldwallActive ? 0.78 : 0.72;
          if (d <= interceptRadius && (squad.shieldwallActive || d < bestDist)) {
            if (!blocker || (squad.shieldwallActive && !blocker.shieldwallActive) || d < bestDist) {
              blocker = squad;
              bestDist = d;
            }
          }
        }

        if (blocker) {
          if (blocker.shieldwallActive) {
            const lastAt = this.lastBlockEventAt.get(enemy.id) ?? -999;
            if (this.nightElapsed - lastAt > 1.2) {
              this.lastBlockEventAt.set(enemy.id, this.nightElapsed);
              this.emit({ type: 'ENEMY_BLOCKED', pos: { x: enemy.pos.x, y: enemy.pos.y } });
            }
          }
          if (enemy.attackCooldown <= 0) {
            enemy.attackCooldown = enemy.attackInterval;
            enemy.attackAnimTimer = 0.25;
            enemy.facingAngle = Math.atan2(blocker.pos.x - enemy.pos.x, blocker.pos.y - enemy.pos.y);

            let dmg = enemy.damage;
            if (blocker.species === 'badger') dmg *= BADGER_MELEE_DMG_MULT;
            if (blocker.shieldwallActive) dmg *= SHIELDWALL_DMG_MULT;
            const armorDr = this.getArmorDamageReductionPercent();
            if (blocker.hasArmorUpgrade && armorDr > 0) {
              dmg *= 1 - armorDr / 100;
            }
            const finalDmg = Math.max(1, Math.round(dmg));
            blocker.hp -= finalDmg;
            blocker.hitFlashTimer = 0.16;

            let knockedOut = false;
            if (blocker.hp <= 0) {
              blocker.hp = 0;
              blocker.isKnockedOut = true;
              blocker.shieldwallActive = false;
              blocker.abilityActiveRemaining = 0;
              knockedOut = true;
              if (this.selectedSquadId === blocker.id) {
                this.selectedSquadId = null;
                this.updateTimeScale();
              }
              if (this.armedAbilitySquadId === blocker.id) {
                this.armedAbilitySquadId = null;
              }
            }
            this.emit({
              type: 'SQUAD_DAMAGED',
              squadId: blocker.id,
              pos: { x: blocker.pos.x, y: blocker.pos.y },
              damage: finalDmg,
              knockedOut,
            });
            if (blocker.shieldwallActive && !enemy.isFlying && enemy.hp > 0) {
              this.damageEnemy(enemy, 6);
            }
            const armorThorns = this.getArmorThornsDamage();
            if (blocker.hasArmorUpgrade && armorThorns > 0 && !enemy.isFlying && enemy.hp > 0) {
              this.damageEnemy(enemy, armorThorns);
            }
          }
          continue;
        }
      }

      // Check arrival at target tile.
      if (enemy.targetTile) {
        const t = enemy.targetTile;
        const distToTarget = Math.hypot(t.x - enemy.pos.x, t.y - enemy.pos.y);

        if (enemy.isRetreating) {
          if (distToTarget <= 0.45) {
            this.enemies.splice(i, 1);
            this.lastBlockEventAt.delete(enemy.id);
            continue;
          }
        } else if (!enemy.isFlying && !sameTile(t, this.hearthPos)) {
          const targetTileNode = this.grid[t.y][t.x];
          if (targetTileNode.tileId !== 'lantern_post' || targetTileNode.isSnuffed || !targetTileNode.isConnectedToHearth) {
            this.assignEnemyTargetAndPath(enemy);
            continue;
          }
          if (distToTarget <= 0.55) {
            if (enemy.attackCooldown <= 0) {
              enemy.attackCooldown = enemy.attackInterval;
              enemy.attackAnimTimer = 0.28;
              const lanternDmg = this.hasBoon('braided_wick')
                ? Math.max(1, Math.round(enemy.damage * 0.75))
                : enemy.damage;
              targetTileNode.hp -= lanternDmg;
              targetTileNode.wasDamagedThisNight = true;
              if (targetTileNode.hp <= 0) {
                if (this.hasBoon('braided_wick') && !targetTileNode.wickSavedThisNight) {
                  targetTileNode.hp = 1;
                  targetTileNode.wickSavedThisNight = true;
                  this.emit({
                    type: 'FLOATING_TEXT',
                    pos: { x: t.x, y: t.y },
                    text: 'LANTERN SAVED!',
                    color: '#FFD97D',
                  });
                  this.emit({ type: 'CAMERA_SHAKE', intensity: 0.22, duration: 0.2 });
                } else {
                  targetTileNode.hp = 0;
                  targetTileNode.isSnuffed = true;
                  this.lanternSnuffedAt.set(tileKey(t.x, t.y), this.nightElapsed);
                  this.emit({ type: 'LANTERN_SNUFFED', gridPos: { ...t } });
                  this.emit({ type: 'CAMERA_SHAKE', intensity: 0.3, duration: 0.25 });
                  this.emit({ type: 'HITSTOP', duration: 0.035 });
                  this.emit({
                    type: 'FLOATING_TEXT',
                    pos: { x: t.x, y: t.y },
                    text: this.economy === 'berry-cards' && this.berryCardRules.snuffedLanternBurst ? 'FLARE!' : 'OUT!',
                    color: '#FF7A66',
                  });
                  if (this.economy === 'berry-cards' && this.berryCardRules.snuffedLanternBurst) {
                    const blastTargets = this.enemies.filter(
                      e => e.hp > 0 && Math.hypot(e.pos.x - t.x, e.pos.y - t.y) <= 2.2,
                    );
                    for (const bt of blastTargets) {
                      bt.slowFactor = Math.max(bt.slowFactor, 0.4);
                      bt.slowTimer = Math.max(bt.slowTimer, 2.5);
                      this.damageEnemy(bt, 20);
                    }
                  }
                  this.runNetworkUpdate();
                  this.assignEnemyTargetAndPath(enemy);
                }
              }
            }
            continue;
          }
        } else if (enemy.kind === 'crow' && !sameTile(t, this.hearthPos)) {
          const targetTileNode = this.grid[t.y][t.x];
          if (enemy.raidExit && (targetTileNode.tileId !== 'berry_patch' || targetTileNode.wasDamagedThisNight || targetTileNode.hp <= 0)) {
            this.assignEnemyTargetAndPath(enemy);
            continue;
          }
          if (distToTarget <= 0.45) {
            if (targetTileNode.tileId === 'berry_patch' && !targetTileNode.wasDamagedThisNight) {
              if (this.hasBoon('gilded_feast') && !this.patchRaidPreventedThisNight) {
                this.patchRaidPreventedThisNight = true;
                this.emit({ type: 'FLOATING_TEXT', pos: { ...t }, text: 'PATCH PROTECTED!', color: '#9AE38B' });
              } else {
                targetTileNode.wasDamagedThisNight = true;
                targetTileNode.hp = Math.max(10, targetTileNode.hp - 12);
                this.emit({ type: 'BERRY_TRAMPLED', gridPos: { ...t } });
                this.emit({
                  type: 'FLOATING_TEXT',
                  pos: { x: t.x, y: t.y },
                  text: enemy.raidExit ? 'HARVEST STOLEN!' : 'DAMAGED!',
                  color: '#FF9868',
                });
              }
            }
            enemy.isRetreating = Boolean(enemy.raidExit);
            this.setEnemyTarget(
              enemy,
              { x: Math.round(enemy.pos.x), y: Math.round(enemy.pos.y) },
              enemy.raidExit ?? this.hearthPos,
            );
            continue;
          }
        } else if (sameTile(t, this.hearthPos) && distToTarget <= 0.55) {
          const damage = Math.min(this.hearthHp, ENEMY_SPECS[enemy.kind].hearthDamage);
          this.hearthHp -= damage;
          this.nightHearthDamage += damage;
          let breach: NightBreach | undefined;
          if (damage > 0 && enemy.entryEdge) {
            this.breachEdges.add(enemy.entryEdge);
            breach = {
              kind: enemy.kind,
              edge: enemy.entryEdge,
              damage,
              path: [...(enemy.routeTaken ?? []), { ...this.hearthPos }],
            };
            this.lastBreach = breach;
          }
          this.emit({
            type: 'HEARTH_DAMAGED',
            hp: this.hearthHp,
            maxHp: this.hearthMaxHp,
            pos: { x: this.hearthPos.x, y: this.hearthPos.y },
            breach,
          });
          this.emit({ type: 'CAMERA_SHAKE', intensity: 0.35, duration: 0.28 });
          this.emit({ type: 'HITSTOP', duration: 0.035 });
          this.enemies.splice(i, 1);
          this.lastBlockEventAt.delete(enemy.id);
          continue;
        }
      }

      // Dark Blackberry Bush regenerates nearby raiders.
      if (this.hasDarkLandmark('wild_blackberry_thicket') && enemy.hp < enemy.maxHp) {
        const nearDarkThicket = this.landmarks.some(
          (l) => l.landmarkId === 'wild_blackberry_thicket' && !l.isLit && gridDist(enemy.pos, l.gridPos) <= 2.2,
        );
        if (nearDarkThicket) {
          enemy.hp = Math.min(enemy.maxHp, enemy.hp + 4 * dt);
        }
      }

      // Compute movement with Volley slow and optional Ring-of-Light slow.
      const effectiveSlow = enemy.slowTimer > 0 ? enemy.slowFactor : 0;
      const ex = Math.max(0, Math.min(GRID_SIZE - 1, Math.round(enemy.pos.x)));
      const ey = Math.max(0, Math.min(GRID_SIZE - 1, Math.round(enemy.pos.y)));
      const ringSlowMult =
        this.economy === 'berry-cards' &&
        this.berryCardRules.lanternLoopsEnabled &&
        !enemy.isFlying &&
        this.grid[ey]?.[ex]?.isInLightLoop
          ? 0.8
          : 1;
      const darkWatermillMult = this.hasDarkLandmark('abandoned_watermill') ? 1.2 : 1;
      const speed = enemy.moveSpeed * (1 - Math.min(0.85, effectiveSlow)) * ringSlowMult * darkWatermillMult;
      const stepDist = speed * dt;

      if (!enemy.isFlying && enemy.path.length === 0 && enemy.targetTile) {
        const from: GridPos = {
          x: Math.max(0, Math.min(GRID_SIZE - 1, Math.round(enemy.pos.x))),
          y: Math.max(0, Math.min(GRID_SIZE - 1, Math.round(enemy.pos.y))),
        };
        enemy.path = findPath(this.grid, from, enemy.targetTile, { mode: 'enemy_ground' });
        enemy.pathIndex = enemy.path.length > 1 && sameTile(enemy.path[0], from) ? 1 : 0;
      }

      const waypoint =
        enemy.pathIndex < enemy.path.length
          ? enemy.path[enemy.pathIndex]
          : enemy.targetTile ?? this.hearthPos;

      const dx = waypoint.x - enemy.pos.x;
      const dy = waypoint.y - enemy.pos.y;
      const dist = Math.hypot(dx, dy);

      if (dist <= stepDist) {
        enemy.pos.x = waypoint.x;
        enemy.pos.y = waypoint.y;
        const trail = enemy.routeTaken;
        if (trail && !sameTile(trail[trail.length - 1], waypoint)) trail.push({ ...waypoint });
        if (enemy.pathIndex < enemy.path.length) {
          enemy.pathIndex += 1;
        }
      } else {
        enemy.pos.x += (dx / dist) * stepDist;
        enemy.pos.y += (dy / dist) * stepDist;
        enemy.facingAngle = Math.atan2(dx, dy);
      }
    }
  }

  private getTowerBuffMultiplier(pos: GridPos): number {
    let mult = 1;
    for (const squad of this.squads) {
      if (squad.isKnockedOut) continue;
      if (squad.towerBuffRemaining > 0 && gridDist(squad.currentTile, pos) <= KINDLE_BUFF_RADIUS) {
        mult = Math.max(mult, KINDLE_BUFF_MULT);
      } else if (gridDist(squad.pos, pos) <= GUARD_CREW_RADIUS) {
        mult = Math.max(mult, SQUAD_CREW_SPEED_MULT);
      }
    }
    return mult;
  }

  private hasAdjacentBerryPatch(pos: GridPos): boolean {
    for (let y = Math.max(0, pos.y - 1); y <= Math.min(GRID_SIZE - 1, pos.y + 1); y++) {
      for (let x = Math.max(0, pos.x - 1); x <= Math.min(GRID_SIZE - 1, pos.x + 1); x++) {
        if (x === pos.x && y === pos.y) continue;
        if (this.grid[y][x].tileId === 'berry_patch') return true;
      }
    }
    return false;
  }

  private stepTowers(dt: number): void {
    // Squirrel Belfries (require Light!)
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const tile = this.grid[y][x];
        if (tile.tileId !== 'squirrel_belfry') continue;
        tile.fireCooldown = Math.max(0, tile.fireCooldown - dt);
        if (tile.isSnuffed || !isTileLitByPosition(this.grid, tile.gridPos, this.squads)) continue;
        if (tile.fireCooldown > 0) continue;

        const tierRangeBonus = tile.tier === 2 ? 0.5 : 0;
        const range = BELFRY_RANGE + (this.isBelfryHighWatch(tile.gridPos) ? 0.5 : 0) + tierRangeBonus;
        const includeFlying = this.economy !== 'berry-cards' || this.berryCardRules.acornTargetsFlying;
        const requireLit = this.economy === 'berry-cards' && this.berryCardRules.enemiesRequireLight;
        const target = this.findNearestEnemy(tile.gridPos, range, includeFlying, requireLit);
        if (!target) continue;

        const buff = this.getTowerBuffMultiplier(tile.gridPos) * (
          this.economy === 'berry-cards' && this.berryCardRules.lanternLoopsEnabled && tile.isInLightLoop ? 1.3 : 1
        );
        const tierDamageMult = tile.tier === 2 ? 1.35 : 1;
        const growthMult = this.economy === 'berry-cards' && this.berryCardRules.patchBuffsTowers
          ? 1 + Math.min(4, tile.growthStacks ?? 0) * 0.05
          : 1;
        const isLookout = tile.specialCardId === 'lookout_belfry';
        const requiresCrew = this.economy === 'berry-cards' && this.berryCardRules.lookoutRequiresCrew !== null
          ? this.berryCardRules.lookoutRequiresCrew
          : !this.isFrontierMode();
        const hasCrew = this.squads.some(s => !s.isKnockedOut && Math.hypot(s.pos.x - x, s.pos.y - y) <= GUARD_CREW_RADIUS);
        const lookoutMultiplier = !isLookout
          ? 1
          : requiresCrew
            ? (hasCrew ? 1.5 : 1)
            : 1.35;
        const shotDamage = Math.round(BELFRY_DAMAGE * tierDamageMult * lookoutMultiplier * growthMult);
        tile.fireCooldown = BELFRY_INTERVAL / buff;
        const duration = Math.max(0.2, Math.min(0.42, Math.hypot(target.pos.x - tile.gridPos.x, target.pos.y - tile.gridPos.y) * 0.14));
        if (lookoutMultiplier > 1) this.specialCardStats.lookoutShots++;
        this.projectiles.push({
          id: this.allocId('proj'),
          kind: 'acorn',
          from: { x: tile.gridPos.x, y: tile.gridPos.y },
          to: { x: target.pos.x, y: target.pos.y },
          progress: 0,
          duration,
          arcHeight: 0.9,
          damage: shotDamage,
          targetEnemyId: target.id,
          slowFactor: 0,
          slowDuration: 0,
          aoeRadius: 0,
        });
        if (this.hasBoon('twin_bellringers') && buff > 1) {
          if (lookoutMultiplier > 1) this.specialCardStats.lookoutShots++;
          this.projectiles.push({
            id: this.allocId('proj'),
            kind: 'acorn',
            from: { x: tile.gridPos.x, y: tile.gridPos.y },
            to: { x: target.pos.x, y: target.pos.y },
            progress: -0.18,
            duration,
            arcHeight: 1.05,
            damage: shotDamage,
            targetEnemyId: target.id,
            slowFactor: 0,
            slowDuration: 0,
            aoeRadius: 0,
          });
        }
        this.emit({
          type: 'PROJECTILE_FIRED',
          kind: 'acorn',
          from: { ...tile.gridPos },
          to: { x: Math.round(target.pos.x), y: Math.round(target.pos.y) },
        });
      }
    }

    // Beehives (anti-air & light skirmish tower; requires Light!)
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const tile = this.grid[y][x];
        if (tile.tileId !== 'bee_hive') continue;
        tile.fireCooldown = Math.max(0, tile.fireCooldown - dt);
        if (tile.isSnuffed || !isTileLitByPosition(this.grid, tile.gridPos, this.squads)) continue;
        if (tile.fireCooldown > 0) continue;

        // Prioritize flying Crows in range, otherwise sting the nearest raider.
        const hiveRange = BEE_HIVE_RANGE + (tile.tier === 2 ? 0.5 : 0);
        const hiveBase = tile.specialCardId === 'briar_hive' ? 6 : BEE_HIVE_DAMAGE;
        const growthMult = this.economy === 'berry-cards' && this.berryCardRules.patchBuffsTowers
          ? 1 + Math.min(4, tile.growthStacks ?? 0) * 0.05
          : 1;
        const hiveDmgBase = hiveBase * (tile.tier === 2 ? 1.5 : 1) * growthMult;
        const requireLit = this.economy === 'berry-cards' && this.berryCardRules.enemiesRequireLight;
        let target: EnemyState | null = null;
        let bestCrowDist = hiveRange + 1e-6;
        for (const e of this.enemies) {
          if (!e.isFlying || e.hp <= 0) continue;
          if (requireLit && !this.isEnemyLitForTowers(e)) continue;
          const d = Math.hypot(e.pos.x - x, e.pos.y - y);
          if (d < bestCrowDist) {
            bestCrowDist = d;
            target = e;
          }
        }
        if (!target) {
          target = this.findNearestEnemy(tile.gridPos, hiveRange, true, requireLit);
        }
        if (!target) continue;

        const buff = this.getTowerBuffMultiplier(tile.gridPos) * (
          this.economy === 'berry-cards' && this.berryCardRules.lanternLoopsEnabled && tile.isInLightLoop ? 1.3 : 1
        );
        tile.fireCooldown = BEE_HIVE_INTERVAL / buff;
        const shots = this.hasAdjacentBerryPatch(tile.gridPos) ? 2 : 1;
        for (let s = 0; s < shots; s++) {
          const shotTarget =
            s === 0 ? target : (this.findNearestEnemy(tile.gridPos, hiveRange, true, requireLit) ?? target);
          if (!shotTarget || shotTarget.hp <= 0) break;
          const dmg = Math.round(
            hiveDmgBase * (shotTarget.isFlying ? BEE_HIVE_CROW_MULT : 1),
          );
          this.emit({
            type: 'APIARY_STING',
            from: { x, y },
            to: { x: shotTarget.pos.x, y: shotTarget.pos.y },
            kind: tile.specialCardId === 'briar_hive' ? 'briar' : 'bee',
          });
          if (tile.specialCardId === 'briar_hive') {
            shotTarget.slowFactor = Math.max(shotTarget.slowFactor, 0.3);
            shotTarget.slowTimer = Math.max(shotTarget.slowTimer, 2.0);
          }
          this.damageEnemy(shotTarget, dmg);
        }
      }
    }

    // Specialized Lanterns (Watchfire Post) and Berry Patches (Bramble Patch)
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const tile = this.grid[y][x];
        if (tile.specialCardId !== 'watchfire_post' && tile.specialCardId !== 'bramble_patch') continue;
        tile.fireCooldown = Math.max(0, tile.fireCooldown - dt);
        if (tile.isSnuffed || !isTileLitByPosition(this.grid, tile.gridPos, this.squads)) continue;
        if (tile.fireCooldown > 0) continue;
        if (tile.specialCardId === 'watchfire_post') {
          const requireLit = this.economy === 'berry-cards' && this.berryCardRules.enemiesRequireLight;
          const target = this.findNearestEnemy(tile.gridPos, 1.8, false, requireLit);
          if (!target) continue;
          tile.fireCooldown = 1.6 / (this.economy === 'berry-cards' && this.berryCardRules.lanternLoopsEnabled && tile.isInLightLoop ? 1.3 : 1);
          this.emit({ type: 'APIARY_STING', from: { x, y }, to: { x: target.pos.x, y: target.pos.y }, kind: 'ember' });
          this.damageEnemy(target, 18);
        } else {
          const requireLit = this.economy === 'berry-cards' && this.berryCardRules.enemiesRequireLight;
          let crow: EnemyState | null = null;
          let bestDist = 2.2 + 1e-6;
          for (const e of this.enemies) {
            if (!e.isFlying || e.hp <= 0) continue;
            if (requireLit && !this.isEnemyLitForTowers(e)) continue;
            const d = Math.hypot(e.pos.x - x, e.pos.y - y);
            if (d < bestDist) { bestDist = d; crow = e; }
          }
          if (!crow) continue;
          tile.fireCooldown = 1.5 / (this.economy === 'berry-cards' && this.berryCardRules.lanternLoopsEnabled && tile.isInLightLoop ? 1.3 : 1);
          this.emit({ type: 'APIARY_STING', from: { x, y }, to: { x: crow.pos.x, y: crow.pos.y }, kind: 'thorn' });
          this.damageEnemy(crow, 18);
        }
      }
    }

    // Ancient Hollow Oak Landmark (long-range 3.5 Belfry while lit!)
    // & Sunken Bell Shrine (tolls once per night while lit, stunning nearby raiders!)
    for (const lm of this.landmarks) {
      if (lm.landmarkId === 'sunken_bell_shrine') {
        const shrineKey = tileKey(lm.gridPos.x, lm.gridPos.y);
        if (!lm.shrineReady) {
          const nextCd = (this.shrineCooldowns.get(shrineKey) ?? SHRINE_COOLDOWN) - dt;
          if (nextCd <= 0) {
            lm.shrineReady = true;
            this.shrineCooldowns.set(shrineKey, SHRINE_COOLDOWN);
          } else {
            this.shrineCooldowns.set(shrineKey, nextCd);
          }
          continue;
        }
        if (!lm.isLit && !isTileLitByPosition(this.grid, lm.gridPos, this.squads)) continue;
        const nearby = this.enemies.filter(
          (e) => e.hp > 0 && gridDist(e.pos, lm.gridPos) <= SHRINE_STUN_RADIUS,
        );
        const shouldToll =
          nearby.length >= 2 || nearby.some((e) => gridDist(e.pos, lm.gridPos) <= 1.6);
        if (shouldToll) {
          lm.shrineReady = false;
          this.shrineCooldowns.set(shrineKey, SHRINE_COOLDOWN);
          this.emit({ type: 'BELL_TOLL', gridPos: { ...lm.gridPos }, radius: SHRINE_STUN_RADIUS });
          this.emit({ type: 'CAMERA_SHAKE', intensity: 0.35, duration: 0.35 });
          this.emit({ type: 'HITSTOP', duration: 0.05 });
          this.emit({
            type: 'FLOATING_TEXT',
            pos: { x: lm.gridPos.x, y: lm.gridPos.y },
            text: 'GONG!',
            color: '#FFE08A',
          });
          for (const e of nearby) {
            e.stunTimer = Math.max(e.stunTimer ?? 0, SHRINE_STUN_DURATION);
            this.damageEnemy(e, SHRINE_DAMAGE);
          }
        }
        continue;
      }

      if (lm.landmarkId !== 'ancient_hollow_oak') continue;
      lm.fireCooldown = Math.max(0, lm.fireCooldown - dt);
      if (!lm.isLit && !isTileLitByPosition(this.grid, lm.gridPos, this.squads)) continue;
      if (lm.fireCooldown > 0) continue;

      const requireLit = this.economy === 'berry-cards' && this.berryCardRules.enemiesRequireLight;
      const target = this.findNearestEnemy(lm.gridPos, OAK_RANGE, true, requireLit);
      if (!target) continue;

      const buff = this.getTowerBuffMultiplier(lm.gridPos);
      lm.fireCooldown = OAK_INTERVAL / buff;
      const duration = Math.max(0.24, Math.min(0.48, Math.hypot(target.pos.x - lm.gridPos.x, target.pos.y - lm.gridPos.y) * 0.12));
      this.projectiles.push({
        id: this.allocId('proj'),
        kind: 'acorn',
        from: { x: lm.gridPos.x, y: lm.gridPos.y },
        to: { x: target.pos.x, y: target.pos.y },
        progress: 0,
        duration,
        arcHeight: 1.2,
        damage: OAK_DAMAGE,
        targetEnemyId: target.id,
        slowFactor: 0,
        slowDuration: 0,
        aoeRadius: 0,
      });
      if (this.hasBoon('twin_bellringers') && buff > 1) {
        this.projectiles.push({
          id: this.allocId('proj'),
          kind: 'acorn',
          from: { x: lm.gridPos.x, y: lm.gridPos.y },
          to: { x: target.pos.x, y: target.pos.y },
          progress: -0.18,
          duration,
          arcHeight: 1.35,
          damage: OAK_DAMAGE,
          targetEnemyId: target.id,
          slowFactor: 0,
          slowDuration: 0,
          aoeRadius: 0,
        });
      }
      this.emit({
        type: 'PROJECTILE_FIRED',
        kind: 'acorn',
        from: { ...lm.gridPos },
        to: { x: Math.round(target.pos.x), y: Math.round(target.pos.y) },
      });
    }
  }

  private stepProjectiles(dt: number): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const proj = this.projectiles[i];
      proj.progress += dt / proj.duration;

      if (proj.progress < 1) {
        // Lightly track living target for single-target acorns.
        if (proj.targetEnemyId && proj.aoeRadius <= 0) {
          const target = this.enemies.find((e) => e.id === proj.targetEnemyId);
          if (target) {
            proj.to.x = target.pos.x;
            proj.to.y = target.pos.y;
          }
        }
        continue;
      }

      const isVolley = proj.kind === 'volley_acorn';
      this.emit({
        type: 'PROJECTILE_HIT',
        pos: { x: proj.to.x, y: proj.to.y },
        isVolley,
      });

      if (proj.aoeRadius > 0) {
        for (let j = this.enemies.length - 1; j >= 0; j--) {
          const enemy = this.enemies[j];
          const d = Math.hypot(enemy.pos.x - proj.to.x, enemy.pos.y - proj.to.y);
          if (d <= proj.aoeRadius) {
            if (proj.slowDuration > 0) {
              enemy.slowFactor = Math.max(enemy.slowFactor, proj.slowFactor);
              enemy.slowTimer = Math.max(enemy.slowTimer, proj.slowDuration);
            }
            this.damageEnemy(enemy, proj.damage);
          }
        }
      } else {
        let hit = proj.targetEnemyId
          ? this.enemies.find((e) => e.id === proj.targetEnemyId) ?? null
          : null;
        if (!hit) {
          hit = this.findNearestEnemy(proj.to, 0.75);
        }
        if (hit) {
          this.damageEnemy(hit, proj.damage);
        }
      }

      this.projectiles.splice(i, 1);
    }
  }

  private getBaseBerryBonus(day: number): number {
    if (this.economy === 'berry-cards' && !this.decisionScenarioId && this.berryCardRules.baseBerryBonus !== null) {
      return this.berryCardRules.baseBerryBonus;
    }
    return Math.max(1, 3 + Math.floor(day / 2));
  }

  private getWatermillYield(): number {
    return this.economy === 'berry-cards' && !this.decisionScenarioId
      ? this.berryCardRules.watermillYield
      : this.decisionScenarioId ? 8 : LANDMARK_SPECS.abandoned_watermill.berryYield;
  }

  private getDawnIncome(day: number, wave: WavePlan, useNightDamage: boolean) {
    const patchPayments: { from: GridPos; count: number }[] = [];
    let berryPatchCount = 0;
    let berryPatchesRaided = 0;
    let berryPatchesUnlit = 0;
    let berryPatchYield = 0;
    let berryPatchBonus = 0;
    let specialBerryBonus = 0;
    let irrigatedBerryBonus = 0;
    const frontier = this.isFrontierMode();
    const requireLitSafe = this.economy === 'berry-cards' && this.berryCardRules.requireLitSafePatchForYield !== null
      ? this.berryCardRules.requireLitSafePatchForYield
      : frontier;

    for (const row of this.grid) {
      for (const tile of row) {
        if (tile.tileId !== 'berry_patch') continue;
        berryPatchCount += 1;
        const damaged = useNightDamage && tile.wasDamagedThisNight;
        const lit = isTileLitByPosition(this.grid, tile.gridPos, this.squads);
        if (damaged) berryPatchesRaided += 1;
        else if (!lit) berryPatchesUnlit += 1;
        if (requireLitSafe ? damaged || !lit : wave.objective === 'harvest' && damaged) continue;

        const irrigated = this.isBerryIrrigated(tile.gridPos);
        const litBonus = lit && !damaged ? this.litPatchBonus : 0;
        const special = frontier
          ? (tile.specialCardId === 'riverside_patch' || tile.tier === 2) ? (irrigated ? 2 : 1) : 0
          : tile.specialCardId === 'riverside_patch' && irrigated && lit && !damaged ? 2 : 0;
        const irrigation = irrigated ? (1 + (this.runModifier === 'wild_harvest' ? 1 : 0)) : 0;
        const loopBonus = this.economy === 'berry-cards' && this.berryCardRules.lanternLoopsEnabled && tile.isInLightLoop ? 1 : 0;
        const richSoilBonus = this.economy === 'berry-cards' && this.berryCardRules.richOuterGroundEnabled && tile.isRichSoil
          ? RICH_SOIL_BERRY_BONUS
          : 0;
        berryPatchYield += this.patchBaseYield + special + loopBonus + richSoilBonus;
        berryPatchBonus += litBonus;
        specialBerryBonus += special;
        irrigatedBerryBonus += irrigation;
        patchPayments.push({
          from: { ...tile.gridPos },
          count: this.patchBaseYield + litBonus + special + irrigation + loopBonus + richSoilBonus,
        });
      }
    }

    const watermill = this.landmarks.find(landmark => landmark.landmarkId === 'abandoned_watermill');
    const watermillYield = watermill?.isLit ? this.getWatermillYield() : 0;
    const landmarksLit = this.landmarks.filter(landmark => landmark.isLit).length;
    const baseBerryBonus = this.getBaseBerryBonus(day);
    const gildedFeastBonus =
      this.hasBoon('gilded_feast') && (this.harvestOffered > 0 || (this.economy === 'berry-cards' && this.berryCardRules.gildedFeastAlwaysActive))
        ? (this.economy === 'berry-cards' ? this.berryCardRules.gildedFeastBonusAmount : 2)
        : 0;
    const starlitSpireBonus = this.hasBoon('starlit_spire') ? landmarksLit * 2 : 0;
    const cleanDefenseBonus = this.economy === 'berry-cards' && (!useNightDamage || this.nightHearthDamage === 0)
      ? this.berryCardRules.cleanDefenseBonus
      : 0;
    const totalBerriesEarned = baseBerryBonus + gildedFeastBonus + starlitSpireBonus + cleanDefenseBonus
      + berryPatchYield + berryPatchBonus + irrigatedBerryBonus + watermillYield;

    return {
      patchPayments,
      watermill,
      baseBerryBonus,
      gildedFeastBonus,
      starlitSpireBonus,
      cleanDefenseBonus,
      berryPatchCount,
      berryPatchesRaided,
      berryPatchesUnlit,
      berryPatchYield,
      berryPatchBonus,
      specialBerryBonus,
      watermillYield,
      irrigatedBerryBonus,
      totalBerriesEarned,
      landmarksLit,
    };
  }

  private offerDawnBoons(nextWave: WavePlan): BoonId[] | undefined {
    if (this.decisionScenarioId || (this.day !== 1 && this.day !== 4 && this.day !== 7)) return undefined;
    const pool = ALL_BOON_IDS.filter(id => !this.hasBoon(id) && !CHARTER_EXCLUSIVE_BOON_IDS.includes(id));
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(this.cardRng() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }

    const tiles = this.grid.flat();
    const crowsComing = nextWave.groups.some(group => (group.enemyCounts.crow ?? 0) > 0);
    const litPatch = tiles.some(tile => tile.tileId === 'berry_patch' && isTileLitByPosition(this.grid, tile.gridPos, this.squads));
    const connectedPost = tiles.some(tile => tile.tileId === 'lantern_post' && tile.isConnectedToHearth && !tile.isSnuffed);
    const litAcornTower = tiles.some(tile => tile.tileId === 'squirrel_belfry' && isTileLitByPosition(this.grid, tile.gridPos, this.squads));
    const litOak = this.landmarks.some(landmark => landmark.landmarkId === 'ancient_hollow_oak' && landmark.isLit);
    const immediate: Partial<Record<BoonId, boolean>> = {
      hearth_embers: true,
      wayfarers_bell: this.squads.length > 0,
      braided_wick: connectedPost,
      starlit_spire: this.landmarks.some(landmark => landmark.isLit),
      twin_bellringers: litAcornTower || litOak,
      briar_apiaries: crowsComing && litPatch,
      crows_tithe: crowsComing,
    };
    const relevant = pool.filter(id => crowsComing || (id !== 'briar_apiaries' && id !== 'crows_tithe'));
    const choices = (relevant.length >= 3 ? relevant : pool).slice(0, 3);
    if (choices.length === 0) return undefined;
    if (!choices.some(id => immediate[id])) {
      const usable = pool.find(id => immediate[id]);
      if (usable) choices[choices.length - 1] = usable;
    }
    return choices;
  }

  private summarizeNight(): string {
    if (this.nightHearthDamage > 0) {
      const directions = [...this.breachEdges].join(' and ');
      const origin = directions ? ` from the ${directions}` : '';
      return `Raiders${origin} dealt ${this.nightHearthDamage} damage to the Hearth.`;
    }
    if (this.lanternRelitByHares) {
      const { x, y } = this.lanternRelitByHares;
      const post = this.grid[y][x];
      if (!post.isSnuffed && post.isConnectedToHearth) {
        return 'The Hares relit a Lantern Post that held until dawn.';
      }
    }
    if (this.tetherBreaksThisNight > 0) {
      const count = this.tetherBreaksThisNight;
      return `The Hearth went unharmed through ${count} lantern line break${count === 1 ? '' : 's'}.`;
    }
    if (this.patchRaidPreventedThisNight) {
      return 'The Berry Pickers stopped the first patch raid, and the Hearth took no damage.';
    }
    return 'The Hearth took no damage overnight.';
  }

  private finishCampaign(path: VictoryPath): void {
    this.phase = 'VICTORY';
    this.victoryPath = path;
    this.campaignVictoryPath = path;
    this.selectedSquadId = null;
    this.armedAbilitySquadId = null;
    this.updateTimeScale();
    this.emit({ type: 'GAME_VICTORY', path });
  }

  private enterDawnPhase(): void {
    const { patchPayments, watermill, ...income } = this.getDawnIncome(this.day, this.wavePlan, true);
    for (const payment of patchPayments) {
      this.emit({ type: 'BERRY_ORB', ...payment });
    }
    if (this.economy === 'berry-cards' && this.berryCardRules.patchBuffsTowers) {
      for (const payment of patchPayments) {
        const { x: px, y: py } = payment.from;
        for (let ny = Math.max(0, py - 1); ny <= Math.min(GRID_SIZE - 1, py + 1); ny++) {
          for (let nx = Math.max(0, px - 1); nx <= Math.min(GRID_SIZE - 1, px + 1); nx++) {
            if (nx === px && ny === py) continue;
            const neighbor = this.grid[ny][nx];
            if (neighbor.tileId === 'squirrel_belfry' || neighbor.tileId === 'bee_hive') {
              neighbor.growthStacks = Math.min(4, (neighbor.growthStacks ?? 0) + 1);
            }
          }
        }
      }
    }
    if (watermill && income.watermillYield > 0) {
      this.emit({ type: 'BERRY_ORB', from: { ...watermill.gridPos }, count: income.watermillYield });
    }
    this.berries += income.totalBerriesEarned;
    this.specialCardStats.riversideBerries += income.specialBerryBonus;
    this.nightSummary = this.summarizeNight();

    const thicketLit = this.isThicketLit();
    const recoveredSquads: string[] = [];
    for (const squad of this.squads) {
      if (squad.isKnockedOut) {
        squad.isKnockedOut = false;
        squad.hp = thicketLit ? squad.maxHp : Math.round(squad.maxHp * 0.6);
        squad.currentTile = { ...this.hearthPos };
        squad.anchorTile = { ...this.hearthPos };
        squad.isIntercepting = false;
        squad.pos = { ...this.hearthPos };
        squad.path = [];
        squad.targetTile = null;
        recoveredSquads.push(squad.name);
      } else if (thicketLit) {
        squad.hp = squad.maxHp;
      }
      squad.shieldwallActive = false;
      squad.abilityActiveRemaining = 0;
      squad.abilityCooldownRemaining = 0;
      squad.towerBuffRemaining = 0;
    }
    for (const row of this.grid) {
      for (const tile of row) {
        if (tile.tileId === 'berry_patch') tile.hp = tile.maxHp;
      }
    }

    const allLandmarksLit = this.landmarks.length > 0 && income.landmarksLit === this.landmarks.length;
    this.illuminationStreak = allLandmarksLit ? this.illuminationStreak + 1 : 0;
    const dawnHarvest = this.isDawnHarvestWinMode();
    if (dawnHarvest) {
      this.harvestStreak = income.totalBerriesEarned >= this.getHarvestDawnThreshold() ? this.harvestStreak + 1 : 0;
    }
    let victoryPath: VictoryPath | undefined;
    if (!this.endlessMode) {
      if (this.day >= this.maxDays) victoryPath = 'hearthkeeper';
      else if (this.getIlluminationGoal() > 0 && this.illuminationStreak >= this.getIlluminationGoal()) victoryPath = 'illumination';
      else if (dawnHarvest && this.harvestStreak >= this.berryCardRules.harvestDawnStreakGoal) victoryPath = 'harvest';
    }

    this.dawnReport = {
      dayCompleted: this.day,
      ...income,
      thicketHealed: thicketLit,
      recoveredSquads,
      tethersLit: this.tethers.filter(tether => tether.isLit).length,
      tethersSnapped: this.tetherBreaksThisNight,
    };
    this.phase = 'DAWN_PHASE';
    this.tempLights = [];
    this.prismTickAccum = 0;
    this.selectedSquadId = null;
    this.armedAbilitySquadId = null;
    this.hoveredTile = null;
    this.manualSlowMo = false;
    this.isPaused = false;
    // End-of-night earnings and objectives use the network before the fog lifts.
    this.runNetworkUpdate();
    this.nextWave = this.buildMorningWave(this.day + 1);
    if (victoryPath) {
      this.finishCampaign(victoryPath);
      return;
    }

    if (this.usesRunDeck()) {
      this.pendingBoonChoices = [];
      this.pendingSpecialChoices = [];
      this.pendingDraftChoices = [];
      if (UNIFIED_DRAFT_DAYS.includes(this.day)) {
        const shuffle = <T,>(arr: T[]) => {
          for (let i = arr.length - 1; i > 0; i--) {
            const j = Math.floor(this.specialRng() * (i + 1));
            [arr[i], arr[j]] = [arr[j], arr[i]];
          }
          return arr;
        };
        const unownedStructures = SPECIAL_CARD_IDS.filter((id) => !this.unlockedSpecialCards.includes(id));
        const structPool = shuffle<SpecialCardId>(
          unownedStructures.length > 0 ? [...unownedStructures] : [...SPECIAL_CARD_IDS],
        );
        const spellPool = shuffle<SpellCardId>([...SPELL_CARD_IDS]);

        const picked: DraftOption[] = [];
        if (spellPool.length > 0) {
          picked.push({ kind: 'spell', id: spellPool.shift()! });
        }
        if (structPool.length > 0) {
          picked.push({ kind: 'structure', id: structPool.shift()! });
        }
        const rest = shuffle<DraftOption>([
          ...structPool.map((id): DraftOption => ({ kind: 'structure', id })),
          ...spellPool.map((id): DraftOption => ({ kind: 'spell', id })),
        ]);
        for (const opt of rest) {
          if (picked.length >= 3) break;
          picked.push(opt);
        }
        this.pendingDraftChoices = shuffle(picked);
      }
    } else {
      const boonChoices = this.isShortCampaign() ? undefined : this.offerDawnBoons(this.nextWave);
      this.pendingBoonChoices = boonChoices ?? [];
      this.dawnReport.boonChoicesOffered = boonChoices;
      const draftNight = this.isShortCampaign() ? SHORT_CAMPAIGN_DRAFT_NIGHTS.includes(this.day) : this.day === 2 || this.day === 5;
      if (!this.decisionScenarioId && this.economy === 'berry-cards' && this.berryCardRules.specialCardsEnabled && draftNight) {
        const unowned = SPECIAL_CARD_IDS.filter(id => !this.unlockedSpecialCards.includes(id));
        const pillars: SpecialCardPillar[] = ['light', 'defense', 'harvest'];
        const picked: SpecialCardId[] = [];
        const shuffle = <T,>(arr: T[]) => {
          for (let i = arr.length - 1; i > 0; i--) {
            const j = Math.floor(this.specialRng() * (i + 1));
            [arr[i], arr[j]] = [arr[j], arr[i]];
          }
          return arr;
        };
        for (const pillar of pillars) {
          const candidates = shuffle(unowned.filter(id => SPECIAL_CARD_PILLAR[id] === pillar && !picked.includes(id)));
          if (candidates.length > 0) picked.push(candidates[0]);
        }
        if (picked.length < 3) {
          const remaining = shuffle(unowned.filter(id => !picked.includes(id)));
          for (const id of remaining) {
            if (picked.length >= 3) break;
            picked.push(id);
          }
        }
        this.pendingSpecialChoices = picked.slice(0, 3);
      }
    }
    this.updateTimeScale();
    this.emit({ type: 'DAWN_CHIME', day: this.day });
  }

  // -------------------------------------------------------------------------
  // HUD Snapshot
  // -------------------------------------------------------------------------

  private computeEstimatedBerryIncome(): number {
    const wave = this.nextWave ?? this.wavePlan;
    const day = this.nextWave?.day ?? this.day;
    return this.getDawnIncome(day, wave, this.phase === 'NIGHT_PHASE').totalBerriesEarned;
  }

  private computeObjectiveText(): string {
    if (this.phase === 'TITLE') return 'Spread warm string-lights across the hollow.';
    if (this.phase === 'VICTORY') return 'The Hollow is saved! Every hearth burns bright.';
    if (this.phase === 'GAME_OVER') return 'The Central Hearth faded into twilight.';
    if (this.phase === 'DAWN_PHASE') return `Day ${this.day} survived! Harvest berries for the next day.`;

    if (this.phase === 'NIGHT_PHASE') {
      const remaining = this.enemies.length + this.spawnQueue.length;
      if (this.armedAbilitySquadId) {
        const sq = this.squads.find((s) => s.id === this.armedAbilitySquadId);
        return sq
          ? `Choose a target tile for ${sq.abilityName} (Esc / R-Click to cancel).`
          : 'Defend the Central Hearth until Dawn.';
      }
      if (this.selectedSquadId) {
        const sq = this.squads.find((s) => s.id === this.selectedSquadId);
        return sq
          ? `${sq.name} selected (Slow-Mo): Click to move, Right-click to deselect.`
          : 'Defend the Central Hearth until Dawn.';
      }
      return `Hold until Dawn — ${remaining} raider${remaining === 1 ? '' : 's'} remain.`;
    }

    const snuffed = this.countSnuffedLanterns();
    if (snuffed > 0) return `Relight ${snuffed} dark Lantern Post${snuffed === 1 ? '' : 's'} before dusk.`;
    if (this.economy === 'berry-cards') return 'Spend berries on cards, then ring the Dusk Bell when ready.';
    if (this.placementsLeft > 0) {
      return `Place ${this.placementsLeft} tile${this.placementsLeft === 1 ? '' : 's'}, then ring the Dusk Bell.`;
    }
    return 'All tiles placed—ring the Dusk Bell when ready!';
  }

  private countSnuffedLanterns(): number {
    let count = 0;
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const t = this.grid[y][x];
        if (t.tileId === 'lantern_post' && t.isSnuffed) count += 1;
      }
    }
    return count;
  }

  public getSnapshot(): HudSnapshot {
    let hoveredTileInfo: HudSnapshot['hoveredTileInfo'] = null;
    if (this.hoveredTile && isInBounds(this.hoveredTile.x, this.hoveredTile.y)) {
      const t = this.grid[this.hoveredTile.y][this.hoveredTile.x];
      const lm = t.landmarkId
        ? this.landmarks.find((l) => l.landmarkId === t.landmarkId)
        : undefined;
      let canPlaceSelectedCard = false;
      let placeReason: string | undefined;
      let willAutoBridge: boolean | undefined;
      let synergies: ReturnType<typeof getTileSynergies> | undefined;
      let wouldLightLandmarks: string[] | undefined;
      let wouldCloseLoop: boolean | undefined;
      let towerForecast: NonNullable<HudSnapshot['hoveredTileInfo']>['towerForecast'];

      if (this.phase === 'DAY_PHASE' && this.selectedCardUid) {
        const card = this.hand.find((c) => c.uid === this.selectedCardUid);
        if (card) {
          const check = this.getCardPlacement(this.hoveredTile, card);
          canPlaceSelectedCard = check.valid;
          placeReason = check.reason;
          willAutoBridge = check.willAutoBridge;
          if (check.valid) {
            const tetherRange = this.getTetherRange();
            synergies = getTileSynergies(
              this.grid,
              this.landmarks,
              this.hoveredTile,
              card.tileId,
              tetherRange,
            );
            if (card.tileId === 'lantern_post') {
              const preview = this.getPreviewLinks(this.hoveredTile, card.tileId, card.specialCardId);
              if (preview.wouldLightLandmarks.length > 0) {
                wouldLightLandmarks = preview.wouldLightLandmarks;
              }
              if (this.economy === 'berry-cards' && this.berryCardRules.lanternLoopsEnabled && preview.neighborPositions.length >= 2) {
                wouldCloseLoop = true;
              }
            }
            if (card.tileId === 'squirrel_belfry' || card.tileId === 'bee_hive') {
              const { lit, routes } = this.getTowerWaveForecast(card.tileId, this.hoveredTile);
              towerForecast = {
                lit,
                edges: [...new Set(routes.map(route => route.edge))],
                crowEdges: [...new Set(routes.filter(route => route.kind === 'crow').map(route => route.edge))],
              };
            }
          }
        }
      }

      hoveredTileInfo = {
        tileId: t.tileId,
        specialCardId: t.specialCardId,
        terrain: t.terrain,
        isConnected: t.isConnectedToHearth,
        isSnuffed: t.isSnuffed,
        hp: t.hp,
        maxHp: t.maxHp,
        isCliff: t.isCliff,
        isHighGround: this.isHighGroundTile(t.gridPos),
        tier: t.tier,
        landmarkName: lm?.name,
        landmarkLit: lm?.isLit,
        canPlaceSelectedCard,
        placeReason,
        willAutoBridge,
        synergies,
        wouldLightLandmarks,
        isInLightLoop: this.economy === 'berry-cards' && this.berryCardRules.lanternLoopsEnabled ? Boolean(t.isInLightLoop) : undefined,
        wouldCloseLoop,
        isRichSoil: Boolean(t.isRichSoil),
        towerForecast,
      };
    }

    const total = this.wavePlan.totalEnemies;
    const enemiesRemaining = this.enemies.length + this.spawnQueue.length;
    const nightProgress =
      total > 0 ? Math.max(0, Math.min(1, 1 - enemiesRemaining / total)) : 0;

    return {
      phase: this.phase,
      frontierMode: this.isFrontierMode(),
      decisionScenarioId: this.decisionScenarioId,
      decisionOutcome: this.getDecisionOutcome(),
      decisionCanContinue: this.canContinueDecisionScenario(),
      splitUpgrades: this.usesSquadUpgradeCards(),
      squadUpgradesInDeck: this.usesDeckUpgradeCards(),
      deckUpgradeCard: this.deckUpgradeCard,
      upgradeableSquadIds: this.usesTraining() ? this.squads.filter(squad => this.canEquipSquadUpgrade(squad)).map(squad => squad.id) : [],
      squadUpgradesRepeatable: this.squadUpgradesRepeatable(),
      armorDamageReductionPercent: this.getArmorDamageReductionPercent(),
      armorThornsDamage: this.getArmorThornsDamage(),
      day: this.day,
      maxDays: this.maxDays,
      shortCampaign: this.isShortCampaign(),
      hearthHp: this.hearthHp,
      hearthMaxHp: this.hearthMaxHp,
      berries: this.berries,
      startingBerries: this.startingBerries,
      estimatedBerryIncome: this.computeEstimatedBerryIncome(),
      berryCardMode: this.economy === 'berry-cards',
      trainingAvailable: this.usesTraining() && this.trainingAvailable,
      trainingEnabled: this.usesTraining(),
      buildingUpgradesEnabled: this.usesBuildingUpgrades(),
      contestedStrongholdsEnabled: this.usesContestedStrongholds(),
      darkStrongholdCount: this.landmarks.filter(l => !l.isLit).length,
      feastAvailable: this.feastAvailable,
      placementsLeft: this.placementsLeft,
      maxPlacementsPerDay: PLACEMENTS_PER_DAY,
      hand: this.hand.map((c) => ({ ...c })),
      deckCount: this.usesRunDeck() ? this.deck.length : undefined,
      discardCount: this.usesRunDeck() ? this.discard.length : undefined,
      pendingDraftChoices: this.usesRunDeck() ? this.pendingDraftChoices.map((d) => ({ ...d })) : undefined,
      draftCardNextHand: this.usesRunDeck() && this.berryCardRules.draftCardNextHand,
      tempLights: this.usesRunDeck() ? this.tempLights.map((l) => ({ ...l, pos: { ...l.pos } })) : undefined,
      activeSpellCardUid:
        this.usesRunDeck() && this.phase === 'NIGHT_PHASE' && this.selectedCardUid
          ? this.hand.some((c) => c.uid === this.selectedCardUid && Boolean(c.spellCardId))
            ? this.selectedCardUid
            : null
          : null,
      selectedCardUid: this.selectedCardUid,
      selectedTilePos: this.selectedTilePos ? { ...this.selectedTilePos } : null,
      selectedTileUpgrade: this.selectedTilePos ? this.getBuildingUpgradeInfo(this.selectedTilePos) : null,
      selectedTileRepairCost: this.selectedTilePos ? this.getTileRepairCost(this.selectedTilePos) : null,
      repairCostPerTile: this.getRepairCostPerTile(),
      brokenTileCount: this.countBrokenTiles(),
      selectedSquadId: this.selectedSquadId,
      armedAbilitySquadId: this.armedAbilitySquadId,
      reservedAbilityIds: [...this.reservedAbilities],
      charterId: this.charterId,
      victoryPath: this.victoryPath,
      campaignVictoryPath: this.campaignVictoryPath,
      illuminationStreak: this.illuminationStreak,
      illuminationGoal: this.getIlluminationGoal(),
      harvestWinMode: this.economy === 'berry-cards' ? this.berryCardRules.harvestWinMode : 'feast',
      harvestStreak: this.harvestStreak,
      harvestDawnThreshold: this.getHarvestDawnThreshold(),
      harvestDawnStreakGoal: this.berryCardRules.harvestDawnStreakGoal,
      hearthPos: { ...this.hearthPos },
      harvestOffered: this.harvestOffered,
      harvestGoal: this.getHarvestGoal(),
      feastOfferingStep: this.feastOfferingStep,
      allLandmarksLit: this.landmarks.length > 0 && this.landmarks.every((l) => l.isLit),
      squads: this.squads.map((s) => ({
        ...s,
        currentTile: { ...s.currentTile },
        anchorTile: { ...s.anchorTile },
        isIntercepting: s.isIntercepting,
        targetTile: s.targetTile ? { ...s.targetTile } : null,
        pos: { ...s.pos },
        path: s.path.map((p) => ({ ...p })),
      })),
      enemiesRemaining,
      enemiesTotal: total,
      wavePlan: this.wavePlan,
      nextWave: this.nextWave,
      nightSummary: this.nightSummary,
      lastBreach: this.lastBreach && { ...this.lastBreach, path: this.lastBreach.path.map(pos => ({ ...pos })) },
      nightHearthDamage: this.nightHearthDamage,
      landmarks: this.landmarks.map((l) => ({ ...l, gridPos: { ...l.gridPos } })),
      tethersLitCount: this.tethers.filter((t) => t.isLit).length,
      snuffedLanternCount: this.countSnuffedLanterns(),
      timeScale: this.timeScale,
      speedPreference: this.speedPreference,
      isPaused: this.isPaused,
      isSlowMo: this.phase === 'NIGHT_PHASE' && (this.manualSlowMo || this.selectedSquadId !== null),
      hoveredTile: this.hoveredTile ? { ...this.hoveredTile } : null,
      hoveredTileInfo,
      dawnReport: this.dawnReport
        ? {
            ...this.dawnReport,
            recoveredSquads: [...this.dawnReport.recoveredSquads],
            boonChoicesOffered: this.dawnReport.boonChoicesOffered
              ? [...this.dawnReport.boonChoicesOffered]
              : undefined,
          }
        : null,
      activeBoons: [...this.activeBoons],
      activePacts: [...this.activePacts],
      runModifier: this.runModifier,
      pendingBoonChoices: [...this.pendingBoonChoices],
      pendingSpecialChoices: [...this.pendingSpecialChoices],
      specialCardCosts: this.getEffectiveSpecialCardCosts(),
      unlockedSpecialCards: [...this.unlockedSpecialCards],
      seasonTheme: this.seasonTheme,
      mapArchetype: this.mapArchetype,
      seed: this.seed,
      endlessMode: this.endlessMode,
      discoveredIds: Array.from(this.discoveredIds),
      rerollCost: this.getRerollCost(),
      repairCost: this.getRepairCost(),
      needsRepair: this.hasAnythingToRepair(),
      upgradeCost: (() => {
        const sel = this.selectedSquadId
          ? this.squads.find((s) => s.id === this.selectedSquadId)
          : undefined;
        return this.getTrainingCost(sel?.level);
      })(),
      squadUpgradeCosts: Object.fromEntries(
        this.squads.map((s) => [s.id, this.getTrainingCost(s.level)]),
      ),
      squadTrainingPreviews: this.phase === 'DAY_PHASE' && this.trainingAvailable && !this.usesSquadUpgradeCards()
        ? Object.fromEntries(this.squads.map(squad => {
          const training = getSquadTrainingStats(squad, this.economy === 'berry-cards' && !this.decisionScenarioId ? this.berryCardRules.squadUpgradeScaling : 'multiplicative');
          return [squad.id, { maxHp: this.getSquadMaxHp(squad, training.baseMaxHp, this.isThicketLit()), damage: training.damage }];
        }))
        : {},
      objectiveText: this.computeObjectiveText(),
      nightProgress,
      muted: this.muted,
    };
  }
}
