import {
  ACORN_VOLLEY_RANGE,
  ALL_BOON_IDS,
  APIARY_DAMAGE_BONUS,
  APIARY_SPEED_BONUS,
  BEE_HIVE_CROW_MULT,
  BEE_HIVE_DAMAGE,
  BEE_HIVE_INTERVAL,
  BEE_HIVE_RANGE,
  BELFRY_DAMAGE_VALUE,
  BELFRY_RANGE,
  BRAMBLE_THORN_DPS,
  BRAZIER_HEAL_PER_SEC,
  BRAZIER_HEAL_RADIUS,
  CARDINAL_DIRS,
  CHARTER_SPECS,
  COBBLE_PATH_SQUAD_SPEED_MULT,
  CREEK_SPLASH_DMG,
  CREEK_SPLASH_SLOW_DUR,
  CREEK_SPLASH_SLOW_FAC,
  DECK_WEIGHTS,
  ENEMY_SPECS,
  EXTRA_TILE_COST,
  FEAST_OFFERING_STEP,
  FOG_LIGHT_MULTIPLIER,
  GRID_SIZE,
  HARVEST_OFFERING_GOAL,
  HEARTH_POS,
  ILLUMINATION_HOLD_NIGHTS,
  LANDMARK_SPECS,
  LIT_SQUAD_ATTACK_SPEED_BONUS,
  MAX_DAYS,
  MAX_SQUADS,
  OAK_RANGE,
  OTTER_AUTO_KNOCKBACK_CD,
  PATROL_LEASH_RADIUS,
  PLACEMENTS_PER_DAY,
  RECRUITABLE_SPECIES_POOL,
  REPAIR_COST,
  REROLL_COST,
  SHRINE_COOLDOWN,
  SHRINE_DAMAGE,
  SHRINE_STUN_DURATION,
  SHRINE_STUN_RADIUS,
  SLOW_MO_SCALE,
  SQUAD_SPECS,
  STAINED_GLASS_TETHER_RANGE,
  TETHER_RANGE,
  TILE_SPECS,
  UPGRADE_COST,
  WATERMILL_RAID_PENALTY,
  getRecruitCostForRoster,
  getUpgradeCostForLevel,
  gridDist,
  isInBounds,
  sameTile,
  tileKey,
} from './constants';
import { createRng, generateMap } from './mapGen';
import {
  computeLightSources,
  isTileLitByPosition,
  previewPlacementLinks,
  recomputeNetwork,
  type NetworkUpdateResult,
} from './network';
import {
  canPlaceTile,
  findNearestBerryOrEconomy,
  findNearestLitLantern,
  findNearestSnuffedLantern,
  findPath,
  getBrambleSlowAt,
  getTileSynergies,
} from './pathfinding';
import type {
  BoonId,
  CardTileKind,
  CharterId,
  DawnReport,
  EnemyKind,
  EnemyState,
  GamePhase,
  GridPos,
  HudSnapshot,
  LandmarkNode,
  LightSource,
  MapArchetype,
  PactId,
  Projectile,
  SeasonTheme,
  SimEvent,
  SquadSpecies,
  SquadState,
  TetherEdge,
  TileCard,
  TileNode,
  VictoryPath,
  WavePlan,
} from './types';
import {
  buildWavePlan,
  expandWaveSpawnQueue,
  recomputeWavePreviews,
  type QueuedSpawn,
} from './waves';

const CARD_META: Record<CardTileKind, { name: string; shortDesc: string }> = {
  cobble_path: {
    name: TILE_SPECS.cobble_path.name,
    shortDesc: '1st path/day free · Auto-bridge · +30% speed',
  },
  lantern_post: {
    name: TILE_SPECS.lantern_post.name,
    shortDesc: 'Extends light & relights ruined post',
  },
  squirrel_belfry: {
    name: TILE_SPECS.squirrel_belfry.name,
    shortDesc: 'Fires acorns in 2.5 range (needs light)',
  },
  berry_patch: {
    name: TILE_SPECS.berry_patch.name,
    shortDesc: '+2 berries (+1 untouched & lit)',
  },
  bramble_hedge: {
    name: TILE_SPECS.bramble_hedge.name,
    shortDesc: 'Slows 35% (50% by bridge) & 4 DPS',
  },
  hearth_brazier: {
    name: TILE_SPECS.hearth_brazier.name,
    shortDesc: 'Light (1.6) & mends squads +5 HP/s',
  },
  bee_hive: {
    name: TILE_SPECS.bee_hive.name,
    shortDesc: 'Stings raiders (×1.5 vs. Crows, needs light)',
  },
};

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
const THICKET_HP_BONUS = 1.15;
const CREEK_SPLASH_DAMAGE = CREEK_SPLASH_DMG;
const CREEK_SPLASH_SLOW_DURATION = CREEK_SPLASH_SLOW_DUR;
const CREEK_SPLASH_SLOW_FACTOR = CREEK_SPLASH_SLOW_FAC;

export class GameSim {
  public phase: GamePhase = 'TITLE';
  public day = 1;
  public maxDays = MAX_DAYS;
  public seed = 1;
  public mapArchetype: MapArchetype = 'winding_creek';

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
  public nightFactor = 0;
  public timeScale = 1;
  public speedPreference: 1 | 2 = 1;
  public isPaused = false;
  public manualSlowMo = false;

  public selectedCardUid: string | null = null;
  public selectedSquadId: string | null = null;
  public armedAbilitySquadId: string | null = null;
  public hoveredTile: GridPos | null = null;

  public charterId: CharterId = 'hearthwardens';
  public berries = CHARTER_SPECS.hearthwardens.startingBerries;
  public placementsLeft = PLACEMENTS_PER_DAY;
  public extraTilesBoughtToday = 0;
  public freePathUsedToday = false;
  public hand: TileCard[] = [];

  public hearthHp = 10;
  public hearthMaxHp = 10;
  public dawnReport: DawnReport | null = null;
  public muted = false;

  public activeBoons: BoonId[] = [];
  public activePacts: PactId[] = [];
  public pendingBoonChoices: BoonId[] = [];
  public seasonTheme: SeasonTheme = 'autumn';
  public endlessMode = false;
  public victoryPath: VictoryPath | null = null;
  public illuminationStreak = 0;
  public harvestOffered = 0;
  public discoveredIds: Set<string> = new Set();

  private spawnQueue: QueuedSpawn[] = [];
  private events: SimEvent[] = [];
  private nextUid = 1;
  private cardRng: () => number = createRng(1);
  private thicketWasLit = false;
  private lastBlockEventAt = new Map<string, number>();
  private hearthPulseTimer = 0;
  private apiaryCooldowns = new Map<string, number>();
  private brambleTickAccum = 0;
  private otterKnockbackCooldowns = new Map<string, number>();
  private shrineCooldowns = new Map<string, number>();
  private patrolTickAccum = 0;

  constructor(seed?: number) {
    this.initRun(seed, 'TITLE');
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
    this.grid = generated.grid;
    this.landmarks = generated.landmarks;
    this.cardRng = createRng((this.seed ^ 0x9e3779b9) >>> 0);

    this.phase = targetPhase;
    this.day = 1;
    this.simTime = 0;
    this.nightElapsed = 0;
    this.nightFactor = 0;
    this.timeScale = 1;
    this.speedPreference = 1;
    this.isPaused = false;
    this.manualSlowMo = false;
    this.selectedCardUid = null;
    this.selectedSquadId = null;
    this.armedAbilitySquadId = null;
    this.hoveredTile = null;

    const charter = CHARTER_SPECS[this.charterId];
    this.berries = charter.startingBerries;
    this.placementsLeft = PLACEMENTS_PER_DAY;
    this.extraTilesBoughtToday = 0;
    this.freePathUsedToday = false;
    this.hearthMaxHp = TILE_SPECS.hearth.maxHp;
    this.hearthHp = this.hearthMaxHp;
    this.dawnReport = null;
    this.activeBoons = [];
    this.pendingBoonChoices = [];
    this.endlessMode = false;
    this.victoryPath = null;
    this.illuminationStreak = 0;
    this.harvestOffered = 0;
    this.discoveredIds = new Set();
    if (charter.startingBoon) {
      this.activeBoons.push(charter.startingBoon);
      this.discoveredIds.add(charter.startingBoon);
    }
    this.hearthPulseTimer = 4.5;
    this.apiaryCooldowns.clear();
    this.brambleTickAccum = 0;
    this.otterKnockbackCooldowns.clear();
    this.shrineCooldowns.clear();
    this.patrolTickAccum = 0;
    for (const lm of this.landmarks) {
      lm.raidedThisNight = false;
      lm.shrineReady = lm.landmarkId === 'sunken_bell_shrine' ? true : undefined;
      this.discoveredIds.add(lm.landmarkId);
    }

    this.enemies = [];
    this.projectiles = [];
    this.spawnQueue = [];
    this.events = [];
    this.lastBlockEventAt.clear();
    this.tethers = [];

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
    const firstSpawn = this.findStarterSquadTile([]);
    this.squads.push(this.createSquad(firstSpecies, firstSpawn));
    this.discoveredIds.add(firstSpecies);
    const secondSpawn = this.findStarterSquadTile([firstSpawn]);
    this.squads.push(this.createSquad(secondSpecies, secondSpawn));
    this.discoveredIds.add(secondSpecies);
    this.syncThicketBonus(false);

    this.hand = this.drawOpeningHand();
    this.wavePlan = this.applySeasonToWavePlan(
      buildWavePlan(this.day, this.grid, this.landmarks, this.seed),
    );
  }

  public setCharter(charterId: CharterId): void {
    this.charterId = charterId;
    if (this.phase === 'TITLE') {
      this.initRun(this.seed, 'TITLE');
    }
  }

  public startGame(seed?: number): void {
    if (seed !== undefined) {
      this.initRun(seed, 'DAY_PHASE');
      this.emit({ type: 'DAWN_CHIME', day: 1 });
      return;
    }
    if (this.phase === 'TITLE') {
      const charter = CHARTER_SPECS[this.charterId];
      this.phase = 'DAY_PHASE';
      this.berries = charter.startingBerries;
      this.placementsLeft = PLACEMENTS_PER_DAY;
      this.extraTilesBoughtToday = 0;
      this.freePathUsedToday = false;
      if (this.hand.length === 0) {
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
    const nextSeed = seed !== undefined ? seed : (this.seed + 7919) >>> 0;
    this.initRun(nextSeed, 'DAY_PHASE');
    this.emit({ type: 'DAWN_CHIME', day: 1 });
  }

  public returnToTitle(): void {
    const nextSeed = (this.seed + 7919) >>> 0;
    this.initRun(nextSeed, 'TITLE');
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
    );
  }

  public getTetherRange(): number {
    return this.activeBoons.includes('stained_glass') ? STAINED_GLASS_TETHER_RANGE : TETHER_RANGE;
  }

  public getHarvestGoal(): number {
    const charterDelta = CHARTER_SPECS[this.charterId].harvestGoalDelta ?? 0;
    const boonDelta = this.hasBoon('gilded_feast') ? -15 : 0;
    return Math.max(45, HARVEST_OFFERING_GOAL + charterDelta + boonDelta);
  }

  public getRerollCost(): number {
    return REROLL_COST + (this.hasBoon('briar_blood') ? 1 : 0);
  }

  public getRepairCost(): number {
    const base = this.hasBoon('long_ember') ? 1 : REPAIR_COST;
    return base + (this.hasPact('costly_mending') ? 2 : 0);
  }

  public getRecruitCost(species: SquadSpecies): number {
    return getRecruitCostForRoster(SQUAD_SPECS[species].recruitCost, this.squads.length);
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
    return this.hasBoon('long_ember')
      ? Math.round(TILE_SPECS.lantern_post.maxHp * 1.25)
      : TILE_SPECS.lantern_post.maxHp;
  }

  private getLightRadiusMultiplier(): number {
    const fogMult = this.phase === 'NIGHT_PHASE' && this.wavePlan.weather === 'fog'
      ? FOG_LIGHT_MULTIPLIER
      : 1.0;
    return fogMult * (this.hasPact('deep_fog') ? 0.8 : 1.0);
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

  private isBelfryHighWatch(pos: GridPos): boolean {
    if (gridDist(pos, HEARTH_POS) <= 1.5 + 1e-6) return true;
    return this.landmarks.some(
      (lm) => lm.landmarkId === 'ancient_hollow_oak' && gridDist(pos, lm.gridPos) <= 1.5 + 1e-6,
    );
  }

  private applySeasonToWavePlan(plan: WavePlan): WavePlan {
    if (this.seasonTheme !== 'spring') return plan;
    let totalEnemies = 0;
    const groups = plan.groups.map((group) => {
      const weaselCount = group.enemyCounts.weasel;
      const enemyCounts =
        weaselCount && weaselCount > 0
          ? {
              ...group.enemyCounts,
              weasel: Math.max(1, Math.round(weaselCount * 1.15)),
            }
          : { ...group.enemyCounts };
      for (const count of Object.values(enemyCounts)) {
        if (typeof count === 'number' && count > 0) {
          totalEnemies += count;
        }
      }
      return {
        ...group,
        enemyCounts,
      };
    });
    return {
      ...plan,
      groups,
      totalEnemies,
    };
  }

  public setSeasonTheme(theme: SeasonTheme): void {
    const changed = this.seasonTheme !== theme;
    this.seasonTheme = theme;
    if (changed && (this.phase === 'TITLE' || this.phase === 'DAY_PHASE') && this.grid.length > 0) {
      this.wavePlan = this.applySeasonToWavePlan(
        buildWavePlan(this.day, this.grid, this.landmarks, this.seed),
      );
    }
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
      pos: { x: HEARTH_POS.x, y: HEARTH_POS.y },
      text: 'BOON GRANTED!',
      color: '#F2C14E',
    });

    if (boonId === 'stained_glass') {
      this.runNetworkUpdate();
    } else if (boonId === 'long_ember') {
      const upgradedMax = Math.round(TILE_SPECS.lantern_post.maxHp * 1.25);
      for (let y = 0; y < GRID_SIZE; y++) {
        for (let x = 0; x < GRID_SIZE; x++) {
          const tile = this.grid[y][x];
          if (tile.placed && tile.tileId === 'lantern_post') {
            const delta = Math.max(0, upgradedMax - tile.maxHp);
            tile.maxHp = upgradedMax;
            if (!tile.isSnuffed && delta > 0) {
              tile.hp = Math.min(upgradedMax, tile.hp + delta);
            }
          }
        }
      }
    }
    return true;
  }

  public continueEndless(): boolean {
    if (this.phase !== 'VICTORY') return false;
    this.endlessMode = true;
    this.victoryPath = null;
    this.day += 1;
    this.phase = 'DAY_PHASE';
    this.dawnReport = null;
    this.placementsLeft = PLACEMENTS_PER_DAY;
    this.extraTilesBoughtToday = 0;
    this.freePathUsedToday = false;
    this.hand = this.drawHand(4);
    this.selectedCardUid = null;
    this.selectedSquadId = null;
    this.armedAbilitySquadId = null;
    this.hoveredTile = null;
    this.manualSlowMo = false;
    this.isPaused = false;
    this.enemies = [];
    this.projectiles = [];
    this.spawnQueue = [];
    this.wavePlan = this.applySeasonToWavePlan(
      buildWavePlan(this.day, this.grid, this.landmarks, this.seed),
    );
    this.updateTimeScale();
    this.emit({ type: 'DAWN_CHIME', day: this.day });
    return true;
  }

  public getPreviewLinks(
    pos: GridPos,
    tileId: CardTileKind,
  ): { neighborPositions: GridPos[]; wouldLightLandmarks: string[] } {
    return previewPlacementLinks(this.grid, this.landmarks, pos, tileId, this.getTetherRange());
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
    if (this.isPaused) {
      this.timeScale = 0;
    } else if (this.manualSlowMo || this.selectedSquadId !== null) {
      this.timeScale = SLOW_MO_SCALE;
    } else {
      this.timeScale = this.speedPreference;
    }
  }

  private findStarterSquadTile(occupied: GridPos[]): GridPos {
    const candidates: GridPos[] = [
      { x: 4, y: 5 },
      { x: 5, y: 4 },
      { x: 6, y: 5 },
      { x: 5, y: 6 },
      { x: 4, y: 4 },
      { x: 6, y: 4 },
      { x: 4, y: 6 },
      { x: 6, y: 6 },
    ];
    for (const c of candidates) {
      if (!isInBounds(c.x, c.y)) continue;
      if (occupied.some((o) => sameTile(o, c))) continue;
      const tile = this.grid[c.y][c.x];
      if (tile.terrain === 'creek' && tile.tileId !== 'bridge') continue;
      if (tile.tileId === 'cottage' || tile.tileId === 'hearth') continue;
      return { x: c.x, y: c.y };
    }
    return { x: HEARTH_POS.x - 1, y: HEARTH_POS.y };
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

  private makeCard(tileId: CardTileKind): TileCard {
    const meta = CARD_META[tileId];
    return {
      uid: this.allocId('card'),
      tileId,
      name: meta.name,
      shortDesc: meta.shortDesc,
      cost: 0,
    };
  }

  private drawWeightedCard(allowed?: ReadonlyArray<CardTileKind>): TileCard {
    const bias = CHARTER_SPECS[this.charterId].deckBias;
    const entries = (Object.entries(DECK_WEIGHTS) as Array<[CardTileKind, number]>)
      .filter(([tileId]) => !allowed || allowed.includes(tileId))
      .map(([tileId, w]): [CardTileKind, number] => [tileId, w + (bias?.[tileId] ?? 0)]);
    const totalWeight = entries.reduce((sum, [, w]) => sum + w, 0);
    let roll = this.cardRng() * totalWeight;
    for (const [tileId, weight] of entries) {
      roll -= weight;
      if (roll <= 0) return this.makeCard(tileId);
    }
    return this.makeCard(entries[0]?.[0] ?? 'lantern_post');
  }

  private drawOpeningHand(): TileCard[] {
    const out: TileCard[] = [
      this.makeCard('lantern_post'),
      this.drawWeightedCard(['cobble_path', 'bramble_hedge']),
      this.drawWeightedCard(),
      this.drawWeightedCard(),
    ];
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(this.cardRng() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  private drawHand(count = 4): TileCard[] {
    const out: TileCard[] = [];
    const seen = new Set<string>();
    for (let i = 0; i < count; i++) {
      let card = this.drawWeightedCard();
      for (let tries = 0; tries < 4 && seen.has(card.tileId); tries++) {
        card = this.drawWeightedCard();
      }
      seen.add(card.tileId);
      out.push(card);
    }
    return out;
  }

  private isThicketLit(): boolean {
    const lm = this.landmarks.find((l) => l.landmarkId === 'wild_blackberry_thicket');
    return Boolean(lm?.isLit);
  }

  private syncThicketBonus(emitNotice = true): void {
    const nowLit = this.isThicketLit();
    const changed = nowLit !== this.thicketWasLit;
    this.thicketWasLit = nowLit;

    for (const squad of this.squads) {
      const oldMax = squad.maxHp;
      const newMax = Math.round(squad.baseMaxHp * (nowLit ? THICKET_HP_BONUS : 1));
      squad.maxHp = newMax;
      if (nowLit && newMax > oldMax && !squad.isKnockedOut) {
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
          text: nowLit ? '+15% SQUAD HP!' : 'THICKET DARKENED',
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
    );
    this.tethers = result.tethers;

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
    return result;
  }

  // -------------------------------------------------------------------------
  // Day Phase Economy & Building Actions
  // -------------------------------------------------------------------------

  public selectCard(uid: string | null): void {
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
    this.selectedSquadId = null;
  }

  public placeCardAt(pos: GridPos): boolean {
    if (this.phase !== 'DAY_PHASE') return false;
    if (!this.selectedCardUid) return false;
    const cardIdx = this.hand.findIndex((c) => c.uid === this.selectedCardUid);
    if (cardIdx < 0) return false;

    const card = this.hand[cardIdx];
    const isFreePath = card.tileId === 'cobble_path' && card.cost === 0 && !this.freePathUsedToday;
    if (this.placementsLeft <= 0 && card.cost === 0 && !isFreePath) return false;
    if (card.cost > 0 && this.berries < card.cost) return false;

    const check = canPlaceTile(this.grid, pos, card.tileId);
    if (!check.valid) return false;

    const tile = this.grid[pos.y][pos.x];
    const isRelight = tile.tileId === 'lantern_post' && tile.isSnuffed && card.tileId === 'lantern_post';

    if (card.cost > 0) {
      this.berries -= card.cost;
    } else if (isFreePath) {
      this.freePathUsedToday = true;
    } else {
      this.placementsLeft -= 1;
    }

    this.hand.splice(cardIdx, 1);
    this.selectedCardUid = null;

    if (isRelight) {
      tile.isSnuffed = false;
      tile.hp = tile.maxHp;
      tile.currentLightRadius = Math.max(tile.currentLightRadius, 0.05);
      this.emit({ type: 'LANTERN_RELIT', gridPos: { ...pos } });
      this.emit({
        type: 'FLOATING_TEXT',
        pos: { x: pos.x, y: pos.y },
        text: 'RELIT!',
        color: '#FFD97D',
      });
    } else if (check.willAutoBridge) {
      const spec = TILE_SPECS.bridge;
      tile.tileId = 'bridge';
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
        text: isFreePath ? 'FREE BRIDGE!' : 'BRIDGE!',
        color: '#E8D5B7',
      });
    } else {
      const spec = TILE_SPECS[card.tileId];
      const maxHp = card.tileId === 'lantern_post' ? this.getLanternMaxHp() : spec.maxHp;
      tile.tileId = card.tileId;
      tile.placed = true;
      tile.terrain = 'village';
      tile.hp = maxHp;
      tile.maxHp = maxHp;
      tile.baseLightRadius = spec.baseLightRadius;
      tile.currentLightRadius = spec.baseLightRadius > 0 ? 0.05 : 0;
      tile.isSnuffed = false;
      tile.placedAtTime = this.simTime;
      this.emit({ type: 'TILE_PLACED', gridPos: { ...pos }, tileId: card.tileId });
      if (isFreePath) {
        this.emit({
          type: 'FLOATING_TEXT',
          pos: { x: pos.x, y: pos.y },
          text: 'FREE PATH!',
          color: '#E8D5B7',
        });
      }
    }

    this.runNetworkUpdate();
    this.wavePlan = recomputeWavePreviews(this.wavePlan, this.grid, this.landmarks);
    return true;
  }

  public rerollHand(): boolean {
    if (this.phase !== 'DAY_PHASE') return false;
    const cost = this.getRerollCost();
    if (this.berries < cost) return false;
    this.berries -= cost;
    this.hand = this.drawHand(4);
    this.selectedCardUid = null;
    this.emit({ type: 'CARD_REROLL' });
    return true;
  }

  public getExtraTileCost(): number {
    return EXTRA_TILE_COST + this.extraTilesBoughtToday * 2;
  }

  public buyExtraTile(): boolean {
    if (this.phase !== 'DAY_PHASE') return false;
    const cost = this.getExtraTileCost();
    if (this.berries < cost) return false;
    this.berries -= cost;
    this.extraTilesBoughtToday += 1;
    this.hand.push(this.drawWeightedCard());
    this.placementsLeft += 1;
    this.emit({
      type: 'FLOATING_TEXT',
      pos: { x: HEARTH_POS.x, y: HEARTH_POS.y },
      text: '+1 TILE & PLACE',
      color: '#F2C14E',
    });
    return true;
  }

  public hasAnythingToRepair(): boolean {
    if (this.hearthHp < this.hearthMaxHp) return true;
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const tile = this.grid[y][x];
        if (!tile.placed || tile.tileId === 'empty' || tile.tileId === 'hearth') continue;
        if (tile.tileId === 'lantern_post' && tile.isSnuffed) return true;
        if (tile.maxHp > 0 && tile.hp < tile.maxHp) return true;
        if (tile.tileId === 'berry_patch' && tile.wasDamagedThisNight) return true;
      }
    }
    return false;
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
        if (!tile.placed || tile.tileId === 'empty' || tile.tileId === 'hearth') continue;
        if (tile.tileId === 'lantern_post' && tile.isSnuffed) {
          tile.isSnuffed = false;
          tile.hp = tile.maxHp;
          tile.currentLightRadius = Math.max(tile.currentLightRadius, 0.05);
          relitCount += 1;
          this.emit({ type: 'LANTERN_RELIT', gridPos: { ...tile.gridPos } });
        } else if (tile.maxHp > 0 && tile.hp < tile.maxHp) {
          tile.hp = tile.maxHp;
        }
        tile.wasDamagedThisNight = false;
      }
    }

    const prevHp = this.hearthHp;
    this.hearthHp = Math.min(this.hearthMaxHp, this.hearthHp + 2);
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
      pos: { x: HEARTH_POS.x, y: HEARTH_POS.y },
      text,
      color: '#9AE38B',
    });
    return true;
  }

  public recruitSquad(species: SquadSpecies): boolean {
    if (this.phase !== 'DAY_PHASE') return false;
    if (!RECRUITABLE_SPECIES_POOL.includes(species)) return false;
    if (this.squads.length >= MAX_SQUADS) return false;
    if (this.squads.some((s) => s.species === species)) return false;

    const cost = this.getRecruitCost(species);
    if (this.berries < cost) return false;

    this.berries -= cost;
    const occupied = this.squads.map((s) => s.currentTile);
    const spawn = this.findStarterSquadTile(occupied);
    const squad = this.createSquad(species, spawn);
    this.squads.push(squad);
    this.discoveredIds.add(species);
    this.syncThicketBonus(false);
    if (this.isThicketLit()) {
      squad.hp = squad.maxHp;
    }

    this.emit({ type: 'SQUAD_RECRUITED', species });
    this.emit({
      type: 'FLOATING_TEXT',
      pos: { x: spawn.x, y: spawn.y },
      text: `${squad.name.toUpperCase()} JOIN!`,
      color: '#FFD97D',
    });
    return true;
  }

  public upgradeSquad(squadId: string): boolean {
    if (this.phase !== 'DAY_PHASE') return false;
    const squad = this.squads.find((s) => s.id === squadId);
    if (!squad) return false;
    const cost = getUpgradeCostForLevel(squad.level);
    if (this.berries < cost) return false;

    this.berries -= cost;
    squad.level += 1;
    squad.baseMaxHp = Math.round(squad.baseMaxHp * 1.22);
    squad.damage = Math.round(squad.damage * 1.25);
    this.syncThicketBonus(false);
    squad.hp = squad.maxHp;
    squad.isKnockedOut = false;

    this.emit({ type: 'SQUAD_UPGRADED', species: squad.species, level: squad.level });
    this.emit({
      type: 'FLOATING_TEXT',
      pos: { x: squad.pos.x, y: squad.pos.y },
      text: `LV.${squad.level}!`,
      color: '#F2C14E',
    });
    return true;
  }

  public offerFeastBerries(): boolean {
    if (this.phase !== 'DAY_PHASE') return false;
    const goal = this.getHarvestGoal();
    if (this.harvestOffered >= goal) return false;
    const remaining = goal - this.harvestOffered;
    const amount = Math.min(FEAST_OFFERING_STEP, remaining);
    if (this.berries < amount) return false;

    this.berries -= amount;
    this.harvestOffered += amount;
    this.emit({
      type: 'FEAST_OFFERED',
      amount,
      total: this.harvestOffered,
      goal,
    });
    this.emit({
      type: 'FLOATING_TEXT',
      pos: { x: HEARTH_POS.x, y: HEARTH_POS.y },
      text: `FEAST +${amount} (${this.harvestOffered}/${goal})`,
      color: '#FFD97D',
    });

    if (!this.endlessMode && this.harvestOffered >= goal) {
      this.phase = 'VICTORY';
      this.victoryPath = 'harvest';
      this.selectedCardUid = null;
      this.selectedSquadId = null;
      this.armedAbilitySquadId = null;
      this.updateTimeScale();
      this.emit({ type: 'GAME_VICTORY', path: 'harvest' });
    }
    return true;
  }

  public ringDuskBell(): boolean {
    if (this.phase !== 'DAY_PHASE') return false;

    this.phase = 'NIGHT_PHASE';
    this.selectedCardUid = null;
    this.selectedSquadId = null;
    this.armedAbilitySquadId = null;
    this.hoveredTile = null;
    this.manualSlowMo = false;
    this.isPaused = false;
    this.nightElapsed = 0;
    this.brambleTickAccum = 0;
    this.patrolTickAccum = 0;
    this.otterKnockbackCooldowns.clear();
    this.shrineCooldowns.clear();

    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        this.grid[y][x].wasDamagedThisNight = false;
        this.grid[y][x].wickSavedThisNight = false;
      }
    }
    for (const lm of this.landmarks) {
      lm.raidedThisNight = false;
      if (lm.landmarkId === 'sunken_bell_shrine') {
        lm.shrineReady = true;
      }
    }

    this.hearthPulseTimer = 4.5;
    this.apiaryCooldowns.clear();
    this.runNetworkUpdate();
    this.wavePlan = recomputeWavePreviews(this.wavePlan, this.grid, this.landmarks);
    this.spawnQueue = expandWaveSpawnQueue(this.wavePlan);
    this.enemies = [];
    this.projectiles = [];
    this.updateTimeScale();
    this.emit({ type: 'DUSK_BELL' });
    return true;
  }

  public continueFromDawn(): boolean {
    if (this.phase !== 'DAWN_PHASE') return false;
    if (this.pendingBoonChoices.length > 0) return false;

    this.day += 1;
    this.phase = 'DAY_PHASE';
    this.dawnReport = null;
    this.placementsLeft = PLACEMENTS_PER_DAY;
    this.extraTilesBoughtToday = 0;
    this.freePathUsedToday = false;
    this.hand = this.drawHand(4);
    this.selectedCardUid = null;
    this.selectedSquadId = null;
    this.hoveredTile = null;
    this.manualSlowMo = false;
    this.isPaused = false;
    this.enemies = [];
    this.projectiles = [];
    this.spawnQueue = [];
    this.wavePlan = this.applySeasonToWavePlan(
      buildWavePlan(this.day, this.grid, this.landmarks, this.seed),
    );
    this.updateTimeScale();
    this.emit({ type: 'DAWN_CHIME', day: this.day });
    return true;
  }

  // -------------------------------------------------------------------------
  // Squad Controls & Signature Abilities
  // -------------------------------------------------------------------------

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
        this.selectSquad(clickedSquad.id);
        return true;
      }
      if (this.selectedSquadId) {
        return this.issueSquadMove(this.selectedSquadId, pos);
      }
      return false;
    }

    if (this.phase === 'NIGHT_PHASE') {
      if (this.armedAbilitySquadId) {
        this.triggerSquadAbility(this.armedAbilitySquadId, pos);
        return true;
      }
      const clickedSquad = this.squads.find(
        (s) =>
          !s.isKnockedOut &&
          (sameTile(s.currentTile, pos) || Math.hypot(s.pos.x - pos.x, s.pos.y - pos.y) < 0.6),
      );
      if (clickedSquad && clickedSquad.id !== this.selectedSquadId) {
        this.selectSquad(clickedSquad.id);
        return true;
      }
      if (this.selectedSquadId) {
        return this.issueSquadMove(this.selectedSquadId, pos);
      }
      if (clickedSquad) {
        this.selectSquad(clickedSquad.id);
        return true;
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
    return false;
  }

  public handleEscape(): void {
    if (this.armedAbilitySquadId) {
      this.armedAbilitySquadId = null;
      return;
    }
    this.selectedCardUid = null;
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
    return best ?? { x: HEARTH_POS.x, y: HEARTH_POS.y };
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
    this.updateTimeScale();
  }

  public triggerSquadAbility(squadId: string, target?: GridPos): boolean {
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
        text: 'SHIELDWALL!',
        color: '#FFD97D',
      });
      this.finishAbilityCast();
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
        lanternTile.isSnuffed = false;
        lanternTile.hp = lanternTile.maxHp;
        lanternTile.currentLightRadius = Math.max(lanternTile.currentLightRadius, 0.05);
        relit = true;
        this.emit({ type: 'LANTERN_RELIT', gridPos: { ...lanternPos } });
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
      this.finishAbilityCast();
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
        text: 'AMBUSH!',
        color: '#88DCE8',
      });
      this.finishAbilityCast();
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
        text: 'ACORN VOLLEY!',
        color: '#F2C14E',
      });
      this.finishAbilityCast();
      return true;
    }

    return false;
  }

  // -------------------------------------------------------------------------
  // Main Simulation Step
  // -------------------------------------------------------------------------

  public step(realDt: number): void {
    const dtReal = Math.max(0, Math.min(0.05, realDt));
    if (dtReal === 0) return;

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

    if (this.phase === 'NIGHT_PHASE') {
      this.updateTimeScale();
      const dt = dtReal * this.timeScale;
      if (dt > 0) {
        this.stepNight(dt);
      }
    }
  }

  private stepNight(dt: number): void {
    this.nightElapsed += dt;

    // 1. Spawn scheduled enemies.
    while (this.spawnQueue.length > 0 && this.spawnQueue[0].delay <= this.nightElapsed) {
      const next = this.spawnQueue.shift()!;
      this.spawnEnemy(next.kind, next.spawnTile);
    }

    // 2. Step squads (patrol leash, movement, buffs, cooldowns, attacks).
    this.patrolTickAccum += dt;
    if (this.patrolTickAccum >= 0.35) {
      this.patrolTickAccum -= 0.35;
      this.stepSquadPatrol();
    }
    this.stepSquads(dt);

    // 2b. Bramble Thorn DPS tick (every 0.5s).
    this.brambleTickAccum += dt;
    if (this.brambleTickAccum >= 0.5) {
      const tickDt = this.brambleTickAccum;
      this.brambleTickAccum = 0;
      const briarBlood = this.hasBoon('briar_blood');
      const thornDps = briarBlood ? BRAMBLE_THORN_DPS * 2 : BRAMBLE_THORN_DPS;
      const thornDmg = Math.max(1, Math.round(thornDps * tickDt));
      for (let i = this.enemies.length - 1; i >= 0; i--) {
        const enemy = this.enemies[i];
        if (!enemy || enemy.isFlying || enemy.hp <= 0) continue;
        if (getBrambleSlowAt(this.grid, enemy.pos.x, enemy.pos.y) > 0) {
          if (briarBlood) {
            enemy.slowTimer = Math.max(enemy.slowTimer, 0.8);
            enemy.slowFactor = Math.max(enemy.slowFactor, 0.5);
          }
          this.damageEnemy(enemy, thornDmg);
        }
      }
    }

    // 3. Step enemies (movement, blocking, attacks).
    this.stepEnemies(dt);

    // 4. Step towers (Squirrel Belfries, Ancient Hollow Oak, Sunken Bell Shrine).
    this.stepTowers(dt);

    // 4b. Step boon effects (Hearth Embers & Briar Apiaries).
    this.stepBoonEffects(dt);

    // 5. Step projectiles.
    this.stepProjectiles(dt);

    // 6. Check Loss / Win transitions.
    if (this.hearthHp <= 0) {
      this.hearthHp = 0;
      this.phase = 'GAME_OVER';
      this.selectedSquadId = null;
      this.armedAbilitySquadId = null;
      this.updateTimeScale();
      this.emit({ type: 'GAME_OVER' });
      return;
    }

    if (this.spawnQueue.length === 0 && this.enemies.length === 0) {
      this.emit({ type: 'HITSTOP', duration: 0.08 });
      if (!this.endlessMode && this.day >= this.maxDays) {
        this.phase = 'VICTORY';
        this.victoryPath = 'hearthkeeper';
        this.selectedSquadId = null;
        this.armedAbilitySquadId = null;
        this.updateTimeScale();
        this.emit({ type: 'GAME_VICTORY', path: 'hearthkeeper' });
      } else {
        this.enterDawnPhase();
      }
    }
  }

  private stepSquadPatrol(): void {
    for (const squad of this.squads) {
      if (squad.isKnockedOut || squad.shieldwallActive) continue;
      if (!squad.isIntercepting && squad.path.length > 0) continue;

      const combatRadius = Math.max(0.95, squad.range);
      const isRanged = squad.species === 'squirrel';
      const inCombat = this.enemies.some(
        (e) =>
          e.hp > 0 &&
          (isRanged || !e.isFlying) &&
          Math.hypot(e.pos.x - squad.pos.x, e.pos.y - squad.pos.y) <= combatRadius,
      );
      if (inCombat) continue;

      let bestThreat: EnemyState | null = null;
      let bestScore = Infinity;
      for (const e of this.enemies) {
        if (e.hp <= 0) continue;
        if (!isRanged && e.isFlying) continue;
        if (gridDist(e.pos, squad.anchorTile) > PATROL_LEASH_RADIUS) continue;

        let score = gridDist(e.pos, HEARTH_POS);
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
        const engageDist = isRanged ? squad.range - 0.3 : 0.78;
        if (gridDist(bestThreat.pos, squad.pos) > engageDist) {
          const dest: GridPos = {
            x: Math.max(0, Math.min(GRID_SIZE - 1, Math.round(bestThreat.pos.x))),
            y: Math.max(0, Math.min(GRID_SIZE - 1, Math.round(bestThreat.pos.y))),
          };
          this.moveSquadInternal(squad.id, dest, false);
        }
      } else if (
        gridDist(squad.pos, squad.anchorTile) > 0.55 &&
        (squad.path.length === 0 || squad.isIntercepting)
      ) {
        this.moveSquadInternal(squad.id, squad.anchorTile, false);
      }
    }
  }

  private stepBoonEffects(dt: number): void {
    // Hearth Embers: pulse every 4.5s scorching close raiders & mending neighbors.
    if (this.hasBoon('hearth_embers')) {
      this.hearthPulseTimer -= dt;
      if (this.hearthPulseTimer <= 0) {
        this.hearthPulseTimer = 4.5;
        const pulseRadius = 2.4;
        this.emit({ type: 'HEARTH_PULSE', radius: pulseRadius });
        for (let i = this.enemies.length - 1; i >= 0; i--) {
          const e = this.enemies[i];
          if (gridDist(e.pos, HEARTH_POS) <= pulseRadius) {
            this.damageEnemy(e, 8);
          }
        }
        for (let y = 0; y < GRID_SIZE; y++) {
          for (let x = 0; x < GRID_SIZE; x++) {
            const t = this.grid[y][x];
            if (t.tileId === 'hearth' || t.maxHp <= 0 || t.isSnuffed) continue;
            if (gridDist(t.gridPos, HEARTH_POS) <= 1.55 && t.hp < t.maxHp) {
              t.hp = Math.min(t.maxHp, t.hp + 5);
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
          let bestDist = 2.0 + 1e-6;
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
            });
            this.damageEnemy(nearestCrow, 14);
          } else {
            this.apiaryCooldowns.set(key, 0);
          }
        }
      }
    }
  }

  private spawnEnemy(kind: EnemyKind, spawnTile: GridPos): void {
    const spec = ENEMY_SPECS[kind];
    this.discoveredIds.add(kind);
    const earlyDays = Math.min(this.day - 1, 5);
    const lateDays = Math.max(0, this.day - 6);
    const hpScale = 1 + earlyDays * 0.08 + lateDays * 0.14;
    let maxHp = Math.round(spec.hp * hpScale);
    if (this.seasonTheme === 'frost' && kind === 'stoat') {
      maxHp = Math.round(maxHp * 1.1);
    }
    if (this.hasPact('night_swarm')) {
      maxHp = Math.round(maxHp * 1.2);
    }

    let speedMult = 1.0;
    if (kind === 'weasel' && this.day === 1) speedMult = 0.82;
    else if (kind === 'weasel' && this.day === 2) speedMult = 0.9;
    if (kind === 'crow' && this.wavePlan.weather === 'murmuration') speedMult = 1.2;

    const isBoss = kind === 'stoat_boss' || kind === 'briarback_boss';

    const enemy: EnemyState = {
      id: this.allocId(kind),
      kind,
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

    if (enemy.kind === 'stoat' || enemy.kind === 'stoat_boss') {
      const lantern = findNearestLitLantern(this.grid, from);
      const goal = lantern ?? HEARTH_POS;
      enemy.targetTile = { x: goal.x, y: goal.y };
      enemy.path = findPath(this.grid, from, goal, { mode: 'enemy_ground' });
      enemy.pathIndex = enemy.path.length > 1 && sameTile(enemy.path[0], from) ? 1 : 0;
    } else if (enemy.kind === 'crow') {
      const econ = findNearestBerryOrEconomy(this.grid, this.landmarks, from);
      const goal = econ ?? HEARTH_POS;
      enemy.targetTile = { x: goal.x, y: goal.y };
      enemy.path = findPath(this.grid, from, goal, { mode: 'enemy_flying' });
      enemy.pathIndex = enemy.path.length > 1 && sameTile(enemy.path[0], from) ? 1 : 0;
    } else {
      enemy.targetTile = { x: HEARTH_POS.x, y: HEARTH_POS.y };
      enemy.path = findPath(this.grid, from, HEARTH_POS, { mode: 'enemy_ground' });
      enemy.pathIndex = enemy.path.length > 1 && sameTile(enemy.path[0], from) ? 1 : 0;
    }
  }

  private findNearestEnemy(pos: { x: number; y: number }, maxRange: number): EnemyState | null {
    let best: EnemyState | null = null;
    let bestDist = maxRange + 1e-6;
    for (const enemy of this.enemies) {
      if (enemy.hp <= 0) continue;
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
      if (enemy.kind === 'crow' && this.hasBoon('crows_tithe')) {
        this.berries += 2;
        this.emit({
          type: 'FLOATING_TEXT',
          pos: { x: enemy.pos.x, y: enemy.pos.y },
          text: '+2 BERRIES',
          color: '#FFD97D',
        });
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

      // Hearth Brazier aura: heals nearby squads while lit and intact.
      if (squad.hp < squad.maxHp) {
        for (let y = 0; y < GRID_SIZE; y++) {
          let healed = false;
          for (let x = 0; x < GRID_SIZE; x++) {
            const bt = this.grid[y][x];
            if (bt.tileId !== 'hearth_brazier' || bt.isSnuffed || !bt.isConnectedToHearth) continue;
            if (Math.hypot(squad.pos.x - x, squad.pos.y - y) <= BRAZIER_HEAL_RADIUS + 1e-6) {
              squad.hp = Math.min(squad.maxHp, squad.hp + BRAZIER_HEAL_PER_SEC * dt);
              healed = true;
              break;
            }
          }
          if (healed) break;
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
        const speed = squad.moveSpeed * terrainSpeedMult;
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
        const target = this.findNearestEnemy(squad.pos, squad.range);
        if (target) {
          const sx = Math.max(0, Math.min(GRID_SIZE - 1, Math.round(squad.pos.x)));
          const sy = Math.max(0, Math.min(GRID_SIZE - 1, Math.round(squad.pos.y)));
          const onLitTile =
            this.grid[sy][sx].isConnectedToHearth ||
            isTileLitByPosition(this.grid, { x: sx, y: sy }, this.squads);
          const apiaryLit = this.isApiaryLit();
          const speedMult =
            (onLitTile ? 1 + LIT_SQUAD_ATTACK_SPEED_BONUS : 1) *
            (apiaryLit ? 1 + APIARY_SPEED_BONUS : 1);
          const dmg = Math.round(squad.damage * (apiaryLit ? 1 + APIARY_DAMAGE_BONUS : 1));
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
          this.spawnEnemy('weasel', { x: bx, y: by });
          this.spawnEnemy('weasel', { x: Math.max(0, Math.min(GRID_SIZE - 1, bx + 1)), y: by });
          this.emit({
            type: 'FLOATING_TEXT',
            pos: { x: enemy.pos.x, y: enemy.pos.y },
            text: 'SUMMON!',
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
            const goal = enemy.targetTile ?? HEARTH_POS;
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
          const goal = enemy.targetTile ?? HEARTH_POS;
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
          if (squad.species === 'otter') {
        const prevCd = this.otterKnockbackCooldowns.get(squad.id) ?? 0;
        if (prevCd > 0) {
          this.otterKnockbackCooldowns.set(squad.id, Math.max(0, prevCd - dt));
        }
      }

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
            if (this.simTime - lastAt > 1.2) {
              this.lastBlockEventAt.set(enemy.id, this.simTime);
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
          }
          continue;
        }
      }

      // Check arrival at target tile.
      if (enemy.targetTile) {
        const t = enemy.targetTile;
        const distToTarget = Math.hypot(t.x - enemy.pos.x, t.y - enemy.pos.y);

        if ((enemy.kind === 'stoat' || enemy.kind === 'stoat_boss') && !sameTile(t, HEARTH_POS)) {
          const targetTileNode = this.grid[t.y][t.x];
          if (targetTileNode.tileId !== 'lantern_post' || targetTileNode.isSnuffed || !targetTileNode.isConnectedToHearth) {
            this.assignEnemyTargetAndPath(enemy);
            continue;
          }
          if (distToTarget <= 0.55) {
            if (enemy.attackCooldown <= 0) {
              enemy.attackCooldown = enemy.attackInterval;
              enemy.attackAnimTimer = 0.28;
              targetTileNode.hp -= enemy.damage;
              targetTileNode.wasDamagedThisNight = true;
              if (targetTileNode.hp <= 0) {
                if (this.hasBoon('braided_wick') && !targetTileNode.wickSavedThisNight) {
                  targetTileNode.hp = 1;
                  targetTileNode.wickSavedThisNight = true;
                  this.emit({
                    type: 'FLOATING_TEXT',
                    pos: { x: t.x, y: t.y },
                    text: 'WICK SAVED!',
                    color: '#FFD97D',
                  });
                  this.emit({ type: 'CAMERA_SHAKE', intensity: 0.22, duration: 0.2 });
                } else {
                  targetTileNode.hp = 0;
                  targetTileNode.isSnuffed = true;
                  this.emit({ type: 'LANTERN_SNUFFED', gridPos: { ...t } });
                  this.emit({ type: 'CAMERA_SHAKE', intensity: 0.3, duration: 0.25 });
                  this.emit({ type: 'HITSTOP', duration: 0.035 });
                  this.emit({
                    type: 'FLOATING_TEXT',
                    pos: { x: t.x, y: t.y },
                    text: 'SNUFFED!',
                    color: '#FF7A66',
                  });
                  this.runNetworkUpdate();
                  this.assignEnemyTargetAndPath(enemy);
                }
              }
            }
            continue;
          }
        } else if (enemy.kind === 'crow' && !sameTile(t, HEARTH_POS)) {
          if (distToTarget <= 0.45) {
            const targetTileNode = this.grid[t.y][t.x];
            if (targetTileNode.tileId === 'berry_patch' && !targetTileNode.wasDamagedThisNight) {
              targetTileNode.wasDamagedThisNight = true;
              targetTileNode.hp = Math.max(10, targetTileNode.hp - 12);
              this.emit({ type: 'BERRY_TRAMPLED', gridPos: { ...t } });
              this.emit({
                type: 'FLOATING_TEXT',
                pos: { x: t.x, y: t.y },
                text: 'TRAMPLED!',
                color: '#FF9868',
              });
            } else if (targetTileNode.landmarkId === 'abandoned_watermill') {
              const mill = this.landmarks.find((l) => l.landmarkId === 'abandoned_watermill');
              if (mill && mill.isLit) {
                mill.raidedThisNight = true;
                this.emit({
                  type: 'FLOATING_TEXT',
                  pos: { x: t.x, y: t.y },
                  text: 'MILL RAIDED!',
                  color: '#FF9868',
                });
              }
            }
            enemy.targetTile = { x: HEARTH_POS.x, y: HEARTH_POS.y };
            enemy.path = findPath(
              this.grid,
              { x: Math.round(enemy.pos.x), y: Math.round(enemy.pos.y) },
              HEARTH_POS,
              { mode: 'enemy_flying' },
            );
            enemy.pathIndex = enemy.path.length > 1 ? 1 : 0;
            continue;
          }
        } else if (sameTile(t, HEARTH_POS) && distToTarget <= 0.55) {
          const hDmg = ENEMY_SPECS[enemy.kind].hearthDamage;
          this.hearthHp = Math.max(0, this.hearthHp - hDmg);
          this.emit({
            type: 'HEARTH_DAMAGED',
            hp: this.hearthHp,
            maxHp: this.hearthMaxHp,
            pos: { x: HEARTH_POS.x, y: HEARTH_POS.y },
          });
          this.emit({ type: 'CAMERA_SHAKE', intensity: 0.35, duration: 0.28 });
          this.emit({ type: 'HITSTOP', duration: 0.035 });
          this.enemies.splice(i, 1);
          this.lastBlockEventAt.delete(enemy.id);
          continue;
        }
      }

      // Compute movement with Bramble (35% or 50% choke) / Volley slow & Frost chill.
      let effectiveSlow = enemy.slowTimer > 0 ? enemy.slowFactor : 0;
      let frostChillMult = 1;
      if (!enemy.isFlying) {
        let brambleSlow = getBrambleSlowAt(this.grid, enemy.pos.x, enemy.pos.y);
        if (brambleSlow > 0) {
          if (this.hasBoon('briar_blood')) brambleSlow = Math.max(brambleSlow, 0.5);
          effectiveSlow = Math.max(effectiveSlow, brambleSlow);
        }
        if (this.seasonTheme === 'frost') {
          const tx = Math.max(0, Math.min(GRID_SIZE - 1, Math.round(enemy.pos.x)));
          const ty = Math.max(0, Math.min(GRID_SIZE - 1, Math.round(enemy.pos.y)));
          const underTile = this.grid[ty][tx];
          if (underTile.terrain === 'creek' || underTile.tileId === 'bridge') {
            frostChillMult = 0.8;
          }
        }
      }
      const speed = enemy.moveSpeed * (1 - Math.min(0.85, effectiveSlow)) * frostChillMult;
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
          : enemy.targetTile ?? HEARTH_POS;

      const dx = waypoint.x - enemy.pos.x;
      const dy = waypoint.y - enemy.pos.y;
      const dist = Math.hypot(dx, dy);

      if (dist <= stepDist) {
        enemy.pos.x = waypoint.x;
        enemy.pos.y = waypoint.y;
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
      if (squad.isKnockedOut || squad.towerBuffRemaining <= 0) continue;
      if (gridDist(squad.currentTile, pos) <= KINDLE_BUFF_RADIUS) {
        mult = Math.max(mult, KINDLE_BUFF_MULT);
        break;
      }
    }
    // Lit Hearth Brazier warms nearby towers for +25% fire rate.
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const bt = this.grid[y][x];
        if (bt.tileId !== 'hearth_brazier' || bt.isSnuffed || !bt.isConnectedToHearth) continue;
        if (gridDist({ x, y }, pos) <= 1.6 + 1e-6) {
          return Math.max(mult, 1.25);
        }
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

        const range = BELFRY_RANGE + (this.isBelfryHighWatch(tile.gridPos) ? 0.5 : 0);
        const target = this.findNearestEnemy(tile.gridPos, range);
        if (!target) continue;

        const buff = this.getTowerBuffMultiplier(tile.gridPos);
        tile.fireCooldown = BELFRY_INTERVAL / buff;
        const duration = Math.max(0.2, Math.min(0.42, Math.hypot(target.pos.x - tile.gridPos.x, target.pos.y - tile.gridPos.y) * 0.14));
        this.projectiles.push({
          id: this.allocId('proj'),
          kind: 'acorn',
          from: { x: tile.gridPos.x, y: tile.gridPos.y },
          to: { x: target.pos.x, y: target.pos.y },
          progress: 0,
          duration,
          arcHeight: 0.9,
          damage: BELFRY_DAMAGE,
          targetEnemyId: target.id,
          slowFactor: 0,
          slowDuration: 0,
          aoeRadius: 0,
        });
        if (this.hasBoon('twin_bellringers') && buff > 1) {
          this.projectiles.push({
            id: this.allocId('proj'),
            kind: 'acorn',
            from: { x: tile.gridPos.x, y: tile.gridPos.y },
            to: { x: target.pos.x, y: target.pos.y },
            progress: -0.18,
            duration,
            arcHeight: 1.05,
            damage: BELFRY_DAMAGE,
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
        let target: EnemyState | null = null;
        let bestCrowDist = BEE_HIVE_RANGE + 1e-6;
        for (const e of this.enemies) {
          if (!e.isFlying || e.hp <= 0) continue;
          const d = Math.hypot(e.pos.x - x, e.pos.y - y);
          if (d < bestCrowDist) {
            bestCrowDist = d;
            target = e;
          }
        }
        if (!target) {
          target = this.findNearestEnemy(tile.gridPos, BEE_HIVE_RANGE);
        }
        if (!target) continue;

        const buff = this.getTowerBuffMultiplier(tile.gridPos);
        tile.fireCooldown = BEE_HIVE_INTERVAL / buff;
        const apiaryBonus = this.hasBoon('briar_apiaries') ? 1.25 : 1.0;
        const shots = this.hasAdjacentBerryPatch(tile.gridPos) ? 2 : 1;
        for (let s = 0; s < shots; s++) {
          const shotTarget =
            s === 0 ? target : (this.findNearestEnemy(tile.gridPos, BEE_HIVE_RANGE) ?? target);
          if (!shotTarget || shotTarget.hp <= 0) break;
          const dmg = Math.round(
            BEE_HIVE_DAMAGE * apiaryBonus * (shotTarget.isFlying ? BEE_HIVE_CROW_MULT : 1),
          );
          this.emit({
            type: 'APIARY_STING',
            from: { x, y },
            to: { x: shotTarget.pos.x, y: shotTarget.pos.y },
          });
          this.damageEnemy(shotTarget, dmg);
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
            text: 'GONNNG!',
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

      const target = this.findNearestEnemy(lm.gridPos, OAK_RANGE);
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

  private enterDawnPhase(): void {
    const baseBerryBonus = Math.max(
      1,
      3 + Math.floor(this.day / 2) - (this.hasPact('lean_harvest') ? 1 : 0),
    );
    let berryPatchCount = 0;
    let berryPatchYield = 0;
    let berryPatchBonus = 0;
    let irrigatedBerryBonus = 0;

    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const tile = this.grid[y][x];
        if (tile.tileId !== 'berry_patch') continue;
        berryPatchCount += 1;
        berryPatchYield += 2;
        let patchTotal = 2;
        const isLit =
          tile.isConnectedToHearth || isTileLitByPosition(this.grid, tile.gridPos, this.squads);
        if (!tile.wasDamagedThisNight && isLit) {
          berryPatchBonus += 1;
          patchTotal += 1;
        }
        if (this.seasonTheme === 'spring' && tile.placed && isLit) {
          berryPatchBonus += 1;
          patchTotal += 1;
        }
        if (this.isBerryIrrigated(tile.gridPos)) {
          irrigatedBerryBonus += 1;
          patchTotal += 1;
        }
        this.emit({ type: 'BERRY_ORB', from: { x, y }, count: patchTotal });
      }
    }

    const watermill = this.landmarks.find((l) => l.landmarkId === 'abandoned_watermill');
    const rawWatermillYield =
      watermill && watermill.isLit ? LANDMARK_SPECS.abandoned_watermill.berryYield : 0;
    const watermillYield =
      watermill && watermill.raidedThisNight
        ? Math.max(0, rawWatermillYield - WATERMILL_RAID_PENALTY)
        : rawWatermillYield;
    if (watermill) {
      if (watermillYield > 0) {
        this.emit({
          type: 'BERRY_ORB',
          from: { x: watermill.gridPos.x, y: watermill.gridPos.y },
          count: watermillYield,
        });
      }
      watermill.raidedThisNight = false;
    }

    const thicketLit = this.isThicketLit();
    const recoveredSquads: string[] = [];

    for (const squad of this.squads) {
      if (squad.isKnockedOut) {
        squad.isKnockedOut = false;
        squad.hp = thicketLit ? squad.maxHp : Math.round(squad.maxHp * 0.6);
        squad.currentTile = { x: HEARTH_POS.x, y: HEARTH_POS.y };
        squad.anchorTile = { x: HEARTH_POS.x, y: HEARTH_POS.y };
        squad.isIntercepting = false;
        squad.pos = { x: HEARTH_POS.x, y: HEARTH_POS.y };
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

    const landmarksLit = this.landmarks.filter((l) => l.isLit).length;
    const gildedFeastBonus =
      this.hasBoon('gilded_feast') && this.harvestOffered > 0 ? 2 : 0;
    const starlitSpireBonus = this.hasBoon('starlit_spire') ? landmarksLit * 2 : 0;
    const totalBaseBerryBonus = baseBerryBonus + gildedFeastBonus + starlitSpireBonus;

    const totalBerriesEarned =
      totalBaseBerryBonus + berryPatchYield + berryPatchBonus + irrigatedBerryBonus + watermillYield;
    this.berries += totalBerriesEarned;

    // Offer 3 unowned Dawn Boons after Day 1, Day 4, and Day 7.
    let boonChoicesOffered: BoonId[] | undefined;
    if (this.day === 1 || this.day === 4 || this.day === 7) {
      const pool = ALL_BOON_IDS.filter((id) => !this.activeBoons.includes(id));
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(this.cardRng() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
      }
      const choices = pool.slice(0, Math.min(3, pool.length));
      if (choices.length > 0) {
        this.pendingBoonChoices = choices;
        boonChoicesOffered = choices;
      }
    }

    const tethersLit = this.tethers.filter((t) => t.isLit).length;
    const tethersSnapped = this.tethers.filter((t) => !t.isLit).length;

    const allLandmarksLit =
      this.landmarks.length > 0 && this.landmarks.every((l) => l.isLit);
    if (allLandmarksLit) {
      this.illuminationStreak += 1;
    } else {
      this.illuminationStreak = 0;
    }
    if (!this.endlessMode && this.illuminationStreak >= ILLUMINATION_HOLD_NIGHTS) {
      this.phase = 'VICTORY';
      this.victoryPath = 'illumination';
      this.selectedSquadId = null;
      this.armedAbilitySquadId = null;
      this.updateTimeScale();
      this.emit({ type: 'GAME_VICTORY', path: 'illumination' });
      return;
    }

    this.dawnReport = {
      dayCompleted: this.day,
      baseBerryBonus: totalBaseBerryBonus,
      berryPatchCount,
      berryPatchYield,
      berryPatchBonus,
      watermillYield,
      irrigatedBerryBonus,
      thicketHealed: thicketLit,
      recoveredSquads,
      totalBerriesEarned,
      tethersLit,
      tethersSnapped,
      landmarksLit,
      boonChoicesOffered,
    };

    this.phase = 'DAWN_PHASE';
    this.selectedSquadId = null;
    this.armedAbilitySquadId = null;
    this.hoveredTile = null;
    this.manualSlowMo = false;
    this.isPaused = false;
    this.updateTimeScale();
    // Recompute network with full light radius so Fog lifts cleanly at Dawn.
    this.runNetworkUpdate();
    this.emit({ type: 'DAWN_CHIME', day: this.day });
  }

  // -------------------------------------------------------------------------
  // HUD Snapshot
  // -------------------------------------------------------------------------

  private computeEstimatedBerryIncome(): number {
    let total = 3 + Math.floor(this.day / 2);
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const tile = this.grid[y][x];
        if (tile.tileId !== 'berry_patch') continue;
        total += 2;
        const isLit =
          tile.isConnectedToHearth || isTileLitByPosition(this.grid, tile.gridPos, this.squads);
        if (!tile.wasDamagedThisNight && isLit) {
          total += 1;
        }
        if (this.seasonTheme === 'spring' && tile.placed && isLit) {
          total += 1;
        }
        if (this.isBerryIrrigated(tile.gridPos)) {
          total += 1;
        }
      }
    }
    const watermill = this.landmarks.find((l) => l.landmarkId === 'abandoned_watermill');
    if (watermill?.isLit) total += LANDMARK_SPECS.abandoned_watermill.berryYield;
    if (this.hasBoon('gilded_feast') && this.harvestOffered > 0) total += 2;
    if (this.hasBoon('starlit_spire')) {
      total += this.landmarks.filter((l) => l.isLit).length * 2;
    }
    return total;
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
    if (snuffed > 0) return `Relight ${snuffed} snuffed Lantern Post${snuffed === 1 ? '' : 's'} before dusk.`;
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

      if (this.phase === 'DAY_PHASE' && this.selectedCardUid) {
        const card = this.hand.find((c) => c.uid === this.selectedCardUid);
        if (card) {
          const check = canPlaceTile(this.grid, this.hoveredTile, card.tileId);
          canPlaceSelectedCard = check.valid && (this.placementsLeft > 0 || card.cost > 0);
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
              const preview = this.getPreviewLinks(this.hoveredTile, card.tileId);
              if (preview.wouldLightLandmarks.length > 0) {
                wouldLightLandmarks = preview.wouldLightLandmarks;
              }
            }
          }
        }
      }

      hoveredTileInfo = {
        tileId: t.tileId,
        terrain: t.terrain,
        isConnected: t.isConnectedToHearth,
        isSnuffed: t.isSnuffed,
        hp: t.hp,
        maxHp: t.maxHp,
        landmarkName: lm?.name,
        landmarkLit: lm?.isLit,
        canPlaceSelectedCard,
        placeReason,
        willAutoBridge,
        synergies,
        wouldLightLandmarks,
      };
    }

    const total = this.wavePlan.totalEnemies;
    const enemiesRemaining = this.enemies.length + this.spawnQueue.length;
    const nightProgress =
      total > 0 ? Math.max(0, Math.min(1, 1 - enemiesRemaining / total)) : 0;

    const availableRecruits = RECRUITABLE_SPECIES_POOL.filter(
      (sp) => !this.squads.some((s) => s.species === sp),
    );

    return {
      phase: this.phase,
      day: this.day,
      maxDays: this.maxDays,
      hearthHp: this.hearthHp,
      hearthMaxHp: this.hearthMaxHp,
      berries: this.berries,
      estimatedBerryIncome: this.computeEstimatedBerryIncome(),
      placementsLeft: this.placementsLeft,
      maxPlacementsPerDay: PLACEMENTS_PER_DAY,
      hand: this.hand.map((c) => ({ ...c })),
      selectedCardUid: this.selectedCardUid,
      selectedSquadId: this.selectedSquadId,
      armedAbilitySquadId: this.armedAbilitySquadId,
      charterId: this.charterId,
      victoryPath: this.victoryPath,
      illuminationStreak: this.illuminationStreak,
      illuminationGoal: ILLUMINATION_HOLD_NIGHTS,
      harvestOffered: this.harvestOffered,
      harvestGoal: this.getHarvestGoal(),
      feastOfferingStep: FEAST_OFFERING_STEP,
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
      pendingBoonChoices: [...this.pendingBoonChoices],
      seasonTheme: this.seasonTheme,
      mapArchetype: this.mapArchetype,
      seed: this.seed,
      endlessMode: this.endlessMode,
      discoveredIds: Array.from(this.discoveredIds),
      rerollCost: this.getRerollCost(),
      extraTileCost: this.getExtraTileCost(),
      repairCost: this.getRepairCost(),
      needsRepair: this.hasAnythingToRepair(),
      availableRecruits,
      recruitCosts: {
        badger: this.getRecruitCost('badger'),
        hare: this.getRecruitCost('hare'),
        otter: this.getRecruitCost('otter'),
        squirrel: this.getRecruitCost('squirrel'),
      },
      upgradeCost: (() => {
        const sel = this.selectedSquadId
          ? this.squads.find((s) => s.id === this.selectedSquadId)
          : undefined;
        return sel ? getUpgradeCostForLevel(sel.level) : UPGRADE_COST;
      })(),
      squadUpgradeCosts: Object.fromEntries(
        this.squads.map((s) => [s.id, getUpgradeCostForLevel(s.level)]),
      ),
      objectiveText: this.computeObjectiveText(),
      nightProgress,
      muted: this.muted,
    };
  }
}
