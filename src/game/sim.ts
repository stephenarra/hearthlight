import {
  ACORN_VOLLEY_RANGE,
  ACORN_VOLLEY_SLOW_DURATION,
  ACORN_VOLLEY_SLOW_FACTOR,
  BELFRY_RANGE,
  BRAMBLE_SLOW_FACTOR,
  DECK_WEIGHTS,
  ENEMY_SPECS,
  EXTRA_TILE_COST,
  GRID_SIZE,
  HEARTH_POS,
  LANDMARK_SPECS,
  LIT_SQUAD_ATTACK_SPEED_BONUS,
  MAX_DAYS,
  MAX_SQUADS,
  OAK_RANGE,
  PLACEMENTS_PER_DAY,
  REPAIR_COST,
  REROLL_COST,
  SLOW_MO_SCALE,
  SQUAD_SPECS,
  STARTING_BERRIES,
  TILE_SPECS,
  UPGRADE_COST,
  WATERMILL_RAID_PENALTY,
  getUpgradeCostForLevel,
  gridDist,
  isInBounds,
  sameTile,
} from './constants';
import { createRng, generateMap } from './mapGen';
import {
  computeLightSources,
  isTileLitByPosition,
  recomputeNetwork,
  type NetworkUpdateResult,
} from './network';
import {
  canPlaceTile,
  findNearestBerryOrEconomy,
  findNearestLitLantern,
  findNearestSnuffedLantern,
  findPath,
  isAdjacentToBramble,
} from './pathfinding';
import type {
  CardTileKind,
  DawnReport,
  EnemyKind,
  EnemyState,
  GamePhase,
  GridPos,
  HudSnapshot,
  LandmarkNode,
  LightSource,
  Projectile,
  SimEvent,
  SquadSpecies,
  SquadState,
  TetherEdge,
  TileCard,
  TileNode,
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
    shortDesc: 'Path / Auto-Bridge on creek',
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
    shortDesc: 'Slows adjacent raiders 35%',
  },
};

const OPENING_HAND: CardTileKind[] = [
  'lantern_post',
  'cobble_path',
  'squirrel_belfry',
  'bramble_hedge',
];

const RECRUITABLE_SPECIES: SquadSpecies[] = ['otter', 'squirrel'];

const SNAPPED_TETHER_RETENTION_SEC = 2.5;
const BELFRY_INTERVAL = 1.35;
const BELFRY_DAMAGE = 18;
const OAK_INTERVAL = 1.05;
const OAK_DAMAGE = 24;
const KINDLE_BUFF_RADIUS = 3.2;
const KINDLE_BUFF_MULT = 1.3;
const KINDLE_BUFF_DURATION = 5.0;
const SHIELDWALL_DURATION = 5.0;
const SHIELDWALL_DMG_MULT = 0.4;
const BADGER_MELEE_DMG_MULT = 0.8;
const THICKET_HP_BONUS = 1.15;
const CREEK_SPLASH_DAMAGE = 12;
const CREEK_SPLASH_SLOW_DURATION = 1.2;
const CREEK_SPLASH_SLOW_FACTOR = 0.5;

export class GameSim {
  public phase: GamePhase = 'TITLE';
  public day = 1;
  public maxDays = MAX_DAYS;
  public seed = 1;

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
  public hoveredTile: GridPos | null = null;

  public berries = STARTING_BERRIES;
  public placementsLeft = PLACEMENTS_PER_DAY;
  public extraTilesBoughtToday = 0;
  public hand: TileCard[] = [];

  public hearthHp = 10;
  public hearthMaxHp = 10;
  public dawnReport: DawnReport | null = null;
  public muted = false;

  private spawnQueue: QueuedSpawn[] = [];
  private events: SimEvent[] = [];
  private nextUid = 1;
  private cardRng: () => number = createRng(1);
  private thicketWasLit = false;
  private lastBlockEventAt = new Map<string, number>();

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
    this.hoveredTile = null;

    this.berries = STARTING_BERRIES;
    this.placementsLeft = PLACEMENTS_PER_DAY;
    this.extraTilesBoughtToday = 0;
    this.hearthMaxHp = TILE_SPECS.hearth.maxHp;
    this.hearthHp = this.hearthMaxHp;
    this.dawnReport = null;
    for (const lm of this.landmarks) {
      lm.raidedThisNight = false;
    }

    this.enemies = [];
    this.projectiles = [];
    this.spawnQueue = [];
    this.events = [];
    this.lastBlockEventAt.clear();
    this.tethers = [];

    const netResult = recomputeNetwork(this.grid, this.landmarks, [], this.simTime);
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
    const badgerSpawn = this.findStarterSquadTile([]);
    this.squads.push(this.createSquad('badger', badgerSpawn));
    const hareSpawn = this.findStarterSquadTile([badgerSpawn]);
    this.squads.push(this.createSquad('hare', hareSpawn));
    this.syncThicketBonus(false);

    this.hand = OPENING_HAND.map((tileId) => this.makeCard(tileId));
    this.wavePlan = buildWavePlan(this.day, this.grid, this.landmarks, this.seed);
  }

  public startGame(seed?: number): void {
    if (seed !== undefined) {
      this.initRun(seed, 'DAY_PHASE');
      return;
    }
    if (this.phase === 'TITLE') {
      this.phase = 'DAY_PHASE';
      this.berries = STARTING_BERRIES;
      this.placementsLeft = PLACEMENTS_PER_DAY;
      this.extraTilesBoughtToday = 0;
      this.hand = OPENING_HAND.map((tileId) => this.makeCard(tileId));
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

  public drainEvents(): SimEvent[] {
    if (this.events.length === 0) return [];
    const out = this.events;
    this.events = [];
    return out;
  }

  public getLightSources(): LightSource[] {
    return computeLightSources(this.grid, this.squads, this.landmarks);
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

  private drawWeightedCard(): TileCard {
    const entries = Object.entries(DECK_WEIGHTS) as Array<[CardTileKind, number]>;
    const totalWeight = entries.reduce((sum, [, w]) => sum + w, 0);
    let roll = this.cardRng() * totalWeight;
    for (const [tileId, weight] of entries) {
      roll -= weight;
      if (roll <= 0) return this.makeCard(tileId);
    }
    return this.makeCard('lantern_post');
  }

  private drawHand(count = 4): TileCard[] {
    const out: TileCard[] = [];
    for (let i = 0; i < count; i++) {
      out.push(this.drawWeightedCard());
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
    const result = recomputeNetwork(this.grid, this.landmarks, this.tethers, this.simTime);
    this.tethers = result.tethers;

    for (const edge of result.newlyConnectedTethers) {
      this.emit({ type: 'TETHER_CONNECTED', from: edge.from, to: edge.to });
    }
    for (const edge of result.newlySnappedTethers) {
      this.emit({ type: 'TETHER_SNAPPED', from: edge.from, to: edge.to });
    }
    for (const lm of result.newlyLitLandmarks) {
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
    if (this.placementsLeft <= 0 && card.cost === 0) return false;
    if (card.cost > 0 && this.berries < card.cost) return false;

    const check = canPlaceTile(this.grid, pos, card.tileId);
    if (!check.valid) return false;

    const tile = this.grid[pos.y][pos.x];
    const isRelight = tile.tileId === 'lantern_post' && tile.isSnuffed && card.tileId === 'lantern_post';

    if (card.cost > 0) {
      this.berries -= card.cost;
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
        text: 'BRIDGE!',
        color: '#E8D5B7',
      });
    } else {
      const spec = TILE_SPECS[card.tileId];
      tile.tileId = card.tileId;
      tile.placed = true;
      tile.terrain = 'village';
      tile.hp = spec.maxHp;
      tile.maxHp = spec.maxHp;
      tile.baseLightRadius = spec.baseLightRadius;
      tile.currentLightRadius = spec.baseLightRadius > 0 ? 0.05 : 0;
      tile.isSnuffed = false;
      tile.placedAtTime = this.simTime;
      this.emit({ type: 'TILE_PLACED', gridPos: { ...pos }, tileId: card.tileId });
    }

    this.runNetworkUpdate();
    this.wavePlan = recomputeWavePreviews(this.wavePlan, this.grid, this.landmarks);
    return true;
  }

  public rerollHand(): boolean {
    if (this.phase !== 'DAY_PHASE') return false;
    if (this.berries < REROLL_COST) return false;
    this.berries -= REROLL_COST;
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
    if (this.berries < REPAIR_COST) return false;
    this.berries -= REPAIR_COST;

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
    if (!RECRUITABLE_SPECIES.includes(species)) return false;
    if (this.squads.length >= MAX_SQUADS) return false;
    if (this.squads.some((s) => s.species === species)) return false;

    const cost = SQUAD_SPECS[species].recruitCost;
    if (this.berries < cost) return false;

    this.berries -= cost;
    const occupied = this.squads.map((s) => s.currentTile);
    const spawn = this.findStarterSquadTile(occupied);
    const squad = this.createSquad(species, spawn);
    this.squads.push(squad);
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

  public ringDuskBell(): boolean {
    if (this.phase !== 'DAY_PHASE') return false;

    this.phase = 'NIGHT_PHASE';
    this.selectedCardUid = null;
    this.selectedSquadId = null;
    this.manualSlowMo = false;
    this.isPaused = false;
    this.nightElapsed = 0;

    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        this.grid[y][x].wasDamagedThisNight = false;
      }
    }
    for (const lm of this.landmarks) {
      lm.raidedThisNight = false;
    }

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

    this.day += 1;
    this.phase = 'DAY_PHASE';
    this.dawnReport = null;
    this.placementsLeft = PLACEMENTS_PER_DAY;
    this.extraTilesBoughtToday = 0;
    this.hand = this.drawHand(4);
    this.selectedCardUid = null;
    this.selectedSquadId = null;
    this.manualSlowMo = false;
    this.isPaused = false;
    this.enemies = [];
    this.projectiles = [];
    this.spawnQueue = [];
    this.wavePlan = buildWavePlan(this.day, this.grid, this.landmarks, this.seed);
    this.updateTimeScale();
    this.emit({ type: 'DAWN_CHIME', day: this.day });
    return true;
  }

  // -------------------------------------------------------------------------
  // Squad Controls & Signature Abilities
  // -------------------------------------------------------------------------

  public selectSquad(id: string | null): void {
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
    if (this.selectedSquadId) {
      return this.triggerSquadAbility(this.selectedSquadId, pos);
    }
    this.selectedCardUid = null;
    this.selectedSquadId = null;
    this.updateTimeScale();
    return false;
  }

  public handleEscape(): void {
    this.selectedCardUid = null;
    this.selectedSquadId = null;
    this.manualSlowMo = false;
    this.updateTimeScale();
  }

  public issueSquadMove(squadId: string, to: GridPos): boolean {
    if (!isInBounds(to.x, to.y)) return false;
    const squad = this.squads.find((s) => s.id === squadId);
    if (!squad || squad.isKnockedOut) return false;

    const dest = this.grid[to.y][to.x];
    if (dest.tileId === 'cottage') return false;

    if (this.phase === 'DAY_PHASE') {
      squad.currentTile = { x: to.x, y: to.y };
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
      squad.shieldwallActive = false;
      this.selectedSquadId = null;
      this.updateTimeScale();
      this.emit({ type: 'SQUAD_MOVE', squadId: squad.id, to: { ...to } });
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
    this.selectedSquadId = null;
    this.updateTimeScale();
  }

  public triggerSquadAbility(squadId: string, target?: GridPos): boolean {
    if (this.phase !== 'NIGHT_PHASE') return false;
    const squad = this.squads.find((s) => s.id === squadId);
    if (!squad || squad.isKnockedOut) return false;
    if (squad.abilityCooldownRemaining > 0) return false;

    if (squad.species === 'badger') {
      squad.abilityCooldownRemaining = squad.abilityCooldown;
      squad.shieldwallActive = true;
      squad.abilityActiveRemaining = SHIELDWALL_DURATION;
      squad.path = [];
      squad.targetTile = null;
      squad.currentTile = { x: Math.round(squad.pos.x), y: Math.round(squad.pos.y) };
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

      squad.abilityCooldownRemaining = squad.abilityCooldown;
      squad.pos = { x: dest.x, y: dest.y };
      squad.currentTile = { x: dest.x, y: dest.y };
      squad.path = [];
      squad.targetTile = null;
      squad.dashTimer = 0.45;
      squad.towerBuffRemaining = KINDLE_BUFF_DURATION;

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
        if (dist > 1.5) {
          const scale = 1.5 / dist;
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
      squad.abilityCooldownRemaining = squad.abilityCooldown;
      squad.pos = { x: dest.x, y: dest.y };
      squad.currentTile = { x: dest.x, y: dest.y };
      squad.path = [];
      squad.targetTile = null;
      squad.dashTimer = 0.35;

      const burstDmg = Math.round(32 * (1 + 0.25 * (squad.level - 1)));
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
          enemy.knockbackVel = { x: nx * 4.0, y: ny * 4.0 };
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

      squad.abilityCooldownRemaining = squad.abilityCooldown;
      const dmg = Math.round(14 * (1 + 0.2 * (squad.level - 1)));
      const count = 6;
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
          slowFactor: ACORN_VOLLEY_SLOW_FACTOR,
          slowDuration: ACORN_VOLLEY_SLOW_DURATION,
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
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const tile = this.grid[y][x];
        const target =
          tile.isConnectedToHearth && !tile.isSnuffed && tile.baseLightRadius > 0
            ? tile.baseLightRadius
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

    // 2. Step squads (movement, buffs, cooldowns, attacks).
    this.stepSquads(dt);

    // 3. Step enemies (movement, blocking, attacks).
    this.stepEnemies(dt);

    // 4. Step towers (Squirrel Belfries & Ancient Hollow Oak).
    this.stepTowers(dt);

    // 5. Step projectiles.
    this.stepProjectiles(dt);

    // 6. Check Loss / Win transitions.
    if (this.hearthHp <= 0) {
      this.hearthHp = 0;
      this.phase = 'GAME_OVER';
      this.selectedSquadId = null;
      this.updateTimeScale();
      this.emit({ type: 'GAME_OVER' });
      return;
    }

    if (this.spawnQueue.length === 0 && this.enemies.length === 0) {
      if (this.day >= this.maxDays) {
        this.phase = 'VICTORY';
        this.selectedSquadId = null;
        this.updateTimeScale();
        this.emit({ type: 'GAME_VICTORY' });
      } else {
        this.enterDawnPhase();
      }
    }
  }

  private spawnEnemy(kind: EnemyKind, spawnTile: GridPos): void {
    const spec = ENEMY_SPECS[kind];
    const hpScale = 1 + (this.day - 1) * 0.08;
    const maxHp = Math.round(spec.hp * hpScale);

    const enemy: EnemyState = {
      id: this.allocId(kind),
      kind,
      pos: { x: spawnTile.x, y: spawnTile.y },
      path: [],
      pathIndex: 0,
      hp: maxHp,
      maxHp,
      damage: spec.damage,
      moveSpeed: spec.moveSpeed,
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
    };

    this.assignEnemyTargetAndPath(enemy);
    this.enemies.push(enemy);
  }

  private assignEnemyTargetAndPath(enemy: EnemyState): void {
    const from: GridPos = {
      x: Math.max(0, Math.min(GRID_SIZE - 1, Math.round(enemy.pos.x))),
      y: Math.max(0, Math.min(GRID_SIZE - 1, Math.round(enemy.pos.y))),
    };

    if (enemy.kind === 'stoat') {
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

      if (squad.isKnockedOut) continue;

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
        const speed = squad.moveSpeed * (inUnbridgedCreek ? squad.creekSpeedMultiplier : 1);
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

      // Auto-attack nearest enemy in range (lit tiles grant +LIT_SQUAD_ATTACK_SPEED_BONUS attack speed).
      squad.attackCooldown = Math.max(0, squad.attackCooldown - dt);
      if (squad.attackCooldown <= 0) {
        const target = this.findNearestEnemy(squad.pos, squad.range);
        if (target) {
          const sx = Math.max(0, Math.min(GRID_SIZE - 1, Math.round(squad.pos.x)));
          const sy = Math.max(0, Math.min(GRID_SIZE - 1, Math.round(squad.pos.y)));
          const onLitTile =
            this.grid[sy][sx].isConnectedToHearth ||
            isTileLitByPosition(this.grid, { x: sx, y: sy }, this.squads);
          squad.attackCooldown = onLitTile
            ? squad.attackInterval / (1 + LIT_SQUAD_ATTACK_SPEED_BONUS)
            : squad.attackInterval;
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
              damage: squad.damage,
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
            this.damageEnemy(target, squad.damage);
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
            }
            this.emit({
              type: 'SQUAD_DAMAGED',
              squadId: blocker.id,
              pos: { x: blocker.pos.x, y: blocker.pos.y },
              damage: finalDmg,
              knockedOut,
            });
          }
          continue;
        }
      }

      // Check arrival at target tile.
      if (enemy.targetTile) {
        const t = enemy.targetTile;
        const distToTarget = Math.hypot(t.x - enemy.pos.x, t.y - enemy.pos.y);

        if (enemy.kind === 'stoat' && !sameTile(t, HEARTH_POS)) {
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
                targetTileNode.hp = 0;
                targetTileNode.isSnuffed = true;
                this.emit({ type: 'LANTERN_SNUFFED', gridPos: { ...t } });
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
          this.enemies.splice(i, 1);
          this.lastBlockEventAt.delete(enemy.id);
          continue;
        }
      }

      // Compute movement with Bramble / Volley slow.
      let effectiveSlow = enemy.slowTimer > 0 ? enemy.slowFactor : 0;
      if (!enemy.isFlying && isAdjacentToBramble(this.grid, enemy.pos.x, enemy.pos.y)) {
        effectiveSlow = Math.max(effectiveSlow, BRAMBLE_SLOW_FACTOR);
      }
      const speed = enemy.moveSpeed * (1 - Math.min(0.85, effectiveSlow));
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
    for (const squad of this.squads) {
      if (squad.isKnockedOut || squad.towerBuffRemaining <= 0) continue;
      if (gridDist(squad.currentTile, pos) <= KINDLE_BUFF_RADIUS) {
        return KINDLE_BUFF_MULT;
      }
    }
    return 1;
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

        const target = this.findNearestEnemy(tile.gridPos, BELFRY_RANGE);
        if (!target) continue;

        const buff = this.getTowerBuffMultiplier(tile.gridPos);
        tile.fireCooldown = BELFRY_INTERVAL / buff;
        this.projectiles.push({
          id: this.allocId('proj'),
          kind: 'acorn',
          from: { x: tile.gridPos.x, y: tile.gridPos.y },
          to: { x: target.pos.x, y: target.pos.y },
          progress: 0,
          duration: Math.max(0.2, Math.min(0.42, Math.hypot(target.pos.x - tile.gridPos.x, target.pos.y - tile.gridPos.y) * 0.14)),
          arcHeight: 0.9,
          damage: BELFRY_DAMAGE,
          targetEnemyId: target.id,
          slowFactor: 0,
          slowDuration: 0,
          aoeRadius: 0,
        });
        this.emit({
          type: 'PROJECTILE_FIRED',
          kind: 'acorn',
          from: { ...tile.gridPos },
          to: { x: Math.round(target.pos.x), y: Math.round(target.pos.y) },
        });
      }
    }

    // Ancient Hollow Oak Landmark (long-range 3.5 Belfry while lit!)
    for (const lm of this.landmarks) {
      if (lm.landmarkId !== 'ancient_hollow_oak') continue;
      lm.fireCooldown = Math.max(0, lm.fireCooldown - dt);
      if (!lm.isLit && !isTileLitByPosition(this.grid, lm.gridPos, this.squads)) continue;
      if (lm.fireCooldown > 0) continue;

      const target = this.findNearestEnemy(lm.gridPos, OAK_RANGE);
      if (!target) continue;

      const buff = this.getTowerBuffMultiplier(lm.gridPos);
      lm.fireCooldown = OAK_INTERVAL / buff;
      this.projectiles.push({
        id: this.allocId('proj'),
        kind: 'acorn',
        from: { x: lm.gridPos.x, y: lm.gridPos.y },
        to: { x: target.pos.x, y: target.pos.y },
        progress: 0,
        duration: Math.max(0.24, Math.min(0.48, Math.hypot(target.pos.x - lm.gridPos.x, target.pos.y - lm.gridPos.y) * 0.12)),
        arcHeight: 1.2,
        damage: OAK_DAMAGE,
        targetEnemyId: target.id,
        slowFactor: 0,
        slowDuration: 0,
        aoeRadius: 0,
      });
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
    const baseBerryBonus = 3 + Math.floor(this.day / 2);
    let berryPatchCount = 0;
    let berryPatchYield = 0;
    let berryPatchBonus = 0;

    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const tile = this.grid[y][x];
        if (tile.tileId !== 'berry_patch') continue;
        berryPatchCount += 1;
        berryPatchYield += 2;
        if (
          !tile.wasDamagedThisNight &&
          (tile.isConnectedToHearth || isTileLitByPosition(this.grid, tile.gridPos, this.squads))
        ) {
          berryPatchBonus += 1;
        }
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
      watermill.raidedThisNight = false;
    }

    const thicketLit = this.isThicketLit();
    const recoveredSquads: string[] = [];

    for (const squad of this.squads) {
      if (squad.isKnockedOut) {
        squad.isKnockedOut = false;
        squad.hp = thicketLit ? squad.maxHp : Math.round(squad.maxHp * 0.6);
        squad.currentTile = { x: HEARTH_POS.x, y: HEARTH_POS.y };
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

    const totalBerriesEarned = baseBerryBonus + berryPatchYield + berryPatchBonus + watermillYield;
    this.berries += totalBerriesEarned;

    const tethersLit = this.tethers.filter((t) => t.isLit).length;
    const tethersSnapped = this.tethers.filter((t) => !t.isLit).length;
    const landmarksLit = this.landmarks.filter((l) => l.isLit).length;

    this.dawnReport = {
      dayCompleted: this.day,
      baseBerryBonus,
      berryPatchCount,
      berryPatchYield,
      berryPatchBonus,
      watermillYield,
      thicketHealed: thicketLit,
      recoveredSquads,
      totalBerriesEarned,
      tethersLit,
      tethersSnapped,
      landmarksLit,
    };

    this.phase = 'DAWN_PHASE';
    this.selectedSquadId = null;
    this.manualSlowMo = false;
    this.isPaused = false;
    this.updateTimeScale();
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
        if (
          !tile.wasDamagedThisNight &&
          (tile.isConnectedToHearth || isTileLitByPosition(this.grid, tile.gridPos, this.squads))
        ) {
          total += 1;
        }
      }
    }
    const watermill = this.landmarks.find((l) => l.landmarkId === 'abandoned_watermill');
    if (watermill?.isLit) total += LANDMARK_SPECS.abandoned_watermill.berryYield;
    return total;
  }

  private computeObjectiveText(): string {
    if (this.phase === 'TITLE') return 'Spread warm string-lights across the hollow.';
    if (this.phase === 'VICTORY') return 'The Hollow is saved! Every hearth burns bright.';
    if (this.phase === 'GAME_OVER') return 'The Central Hearth faded into twilight.';
    if (this.phase === 'DAWN_PHASE') return `Day ${this.day} survived! Harvest berries for the next day.`;

    if (this.phase === 'NIGHT_PHASE') {
      const remaining = this.enemies.length + this.spawnQueue.length;
      if (this.selectedSquadId) {
        const sq = this.squads.find((s) => s.id === this.selectedSquadId);
        return sq
          ? `${sq.name} selected (Slow-Mo): Click to move, Right-click for ${sq.abilityName}.`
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

      if (this.phase === 'DAY_PHASE' && this.selectedCardUid) {
        const card = this.hand.find((c) => c.uid === this.selectedCardUid);
        if (card) {
          const check = canPlaceTile(this.grid, this.hoveredTile, card.tileId);
          canPlaceSelectedCard = check.valid && (this.placementsLeft > 0 || card.cost > 0);
          placeReason = check.reason;
          willAutoBridge = check.willAutoBridge;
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
      };
    }

    const total = this.wavePlan.totalEnemies;
    const enemiesRemaining = this.enemies.length + this.spawnQueue.length;
    const nightProgress =
      total > 0 ? Math.max(0, Math.min(1, 1 - enemiesRemaining / total)) : 0;

    const availableRecruits = RECRUITABLE_SPECIES.filter(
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
      squads: this.squads.map((s) => ({
        ...s,
        currentTile: { ...s.currentTile },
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
      dawnReport: this.dawnReport ? { ...this.dawnReport, recoveredSquads: [...this.dawnReport.recoveredSquads] } : null,
      rerollCost: REROLL_COST,
      extraTileCost: this.getExtraTileCost(),
      repairCost: REPAIR_COST,
      needsRepair: this.hasAnythingToRepair(),
      availableRecruits,
      recruitCosts: {
        badger: SQUAD_SPECS.badger.recruitCost,
        hare: SQUAD_SPECS.hare.recruitCost,
        otter: SQUAD_SPECS.otter.recruitCost,
        squirrel: SQUAD_SPECS.squirrel.recruitCost,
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
