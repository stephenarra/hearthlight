import {
  BOSS_FALL_SECONDS, CARDINAL_DIRS, COMBAT_STEP_SECONDS, ENEMY_SPECS, GRID_SIZE, HIGH_GROUND_ELEVATION, HILL_TOP, LANTERN_LIGHT_RADIUS, NEIGHBOR_8_DIRS, TILE_SPECS, gridDist, isInBounds, sameTile, tileKey,
} from './constants';
import { createRng, generateMap } from './mapGen';
import {
  computeLightSources, isPointLit, isTileLitByPosition, previewPlacementLinks, recomputeNetwork,
} from './network';
import {
  getEnemyHpScale, getEnemyName, getEnemyFireDamage, RUN_LANTERN_HP_MULT, RUN_CARD_SPECS, RUN_ENEMY_HP_MULT, RUN_ENEMY_SPEED_MULT, RUN_FIRST_ENEMY_ARRIVAL, RUN_HAND_SIZE, RUN_INTRO_WEASEL_INTERVAL, RUN_MAX_DAYS, RUN_PLAYS_PER_DAY, RUN_STARTING_FIRE_HP, RUN_LINK_RANGE, getTowerRange, isWithinTowerRange, modifierFor, rollRunRaider,
} from './rules';
import type {
  BossPreview, Breach, Card, CardKind, DawnReport, HitChoice, IdleReason, LookBack, HoverInfo, NetworkPreview, Snapshot, PathheadState, RunRaiderKind,
} from './runTypes';
import type {
  BossEnemyKind, CardTileKind, EdgeSide, EnemyKind, EnemyState, GamePhase, GridPos, LightSource, MapArchetype, Projectile, SimEvent, SpawnGroupPlan, LightLink, TileCard, TileNode, WavePlan,
} from './types';
import type { DioramaSim } from '../render/DioramaEngine';

import {
  BOSS_SPECS, DEFAULT_BOSSES, CLIMB_REACH, HIGH_REACH, STARTER_DECK, RELICS, RELIC_DISTANCE, RELIC_KINDS, GLOWROOT, buildingReach, isBossKind, upcomingBoss, type BossSlot, type Relic, type Modifier, LIFTS_PER_DAY, MIN_PATH, PATH_PER_DAY, THORN_DAMAGE, TERRAIN_PATCHES, buildPlan, moleTunnel, terrainMix, damageShort, type Ground, planHits, getWave, hitsOn, litForStag, isSnuffed, bruteLine, bruteWalk, SNUFF_REACH, type Light, type PlacedBuilding, type Hit, type HitPlan,
} from './rules';

interface PendingSpawn {
  time: number;
  kind: EnemyKind;
  edge: EdgeSide;
  spawnPos: GridPos;
  path: GridPos[];
}

const HIT_BEAT = 0.2;
const WALK_SPEED: Record<string, number> = { weasel: 2.4, raccoon: 2.0, boar: 1.7, mole: 1.9, pale_stag: 1.4, root_brute: 1.3 };

function edgeForPos(pos: GridPos): EdgeSide {
  const dNorth = pos.y;
  const dSouth = GRID_SIZE - 1 - pos.y;
  const dWest = pos.x;
  const dEast = GRID_SIZE - 1 - pos.x;
  const min = Math.min(dNorth, dSouth, dWest, dEast);
  if (min === dNorth) return 'north';
  if (min === dSouth) return 'south';
  if (min === dWest) return 'west';
  return 'east';
}

function toTileCard(card: Card): TileCard {
  return {
    uid: card.uid,
    tileId: card.tileId,
    name: card.name,
    shortDesc: card.shortDesc,
  };
}

function oppositeDirScore(a: GridPos, b: GridPos, fire: GridPos): number {
  const ax = a.x - fire.x;
  const ay = a.y - fire.y;
  const bx = b.x - fire.x;
  const by = b.y - fire.y;
  const dot = ax * bx + ay * by;
  const mag = Math.hypot(ax, ay) * Math.hypot(bx, by);
  if (mag < 1e-6) return 0;
  return -dot / mag; // +1 for exact opposite directions
}

export interface PlanningSnapshot {
  day: number;
  fireHp: number;
  fireMaxHp: number;
  playsLeft: number;
  pathLeft: number;
  liftsLeft: number;
  selectedCardUid: string | null;
  selectedTilePos: GridPos | null;
  pathCard: Card | null;
  handCards: Card[];
  dayQueue: Card[];
  deck: Card[];
  discard: Card[];
  pathheads: PathheadState[];
  links: LightLink[];
  wavePlan: WavePlan;
  dawnReport: DawnReport | null;
  breaches: Breach[];
  defenseSummary: string;
  bossOutcome: string;
  bossHealthLeft: string;
  resultSummary: string;
  fireDamageTonight: number;
  relicAwake: Relic | null;
  stats: Sim['stats'];
  rngState: number;
  uidCounter: number;
  simTime: number;
  nightFactor: number;
  hitView: HitChoice;
  bestCoverage: { key: string; best: number };
  tiles: Array<Pick<TileNode,
    'tileId' | 'placed' | 'isThorn' | 'isCliff' | 'elevation' | 'relic' |
    'baseLightRadius' | 'currentLightRadius' | 'isConnectedToFire' |
    'linkedNeighbors' | 'hp' | 'maxHp' | 'placedAtTime'
  >>;
}

export class Sim implements DioramaSim {
  // DioramaSim public fields
  phase: GamePhase = 'DAY_PHASE';
  day = 1;
  seed = 1;
  grid: TileNode[][] = [];
  links: LightLink[] = [];
  enemies: EnemyState[] = [];
  projectiles: Projectile[] = [];
  wavePlan: WavePlan;
  simTime = 0;
  nightFactor = 0;
  timeScale = 1;
  private bossFalling = 0;
  selectedCardUid: string | null = null;
  selectedTilePos: GridPos | null = null;
  hoveredTile: GridPos | null = null;
  hand: TileCard[] = [];

  // Run state
  mapArchetype: MapArchetype = 'winding_creek';
  firePos: GridPos = { x: 5, y: 5 };
  fireHp = RUN_STARTING_FIRE_HP;
  fireMaxHp = RUN_STARTING_FIRE_HP;

  dayQueue: Card[] = [];
  pathCard: Card | null = null;
  handCards: Card[] = [];
  playsLeft = RUN_PLAYS_PER_DAY;
  runRaider: RunRaiderKind = 'boar';
  deck: Card[] = [];
  discard: Card[] = [];

  pathheads: PathheadState[] = [];
  dawnReport: DawnReport | null = null;
  breaches: Breach[] = [];
  defenseSummary = '';
  bossOutcome = '';
  bossHealthLeft = '';
  speedPreference: 1 | 2 = 1;
  isPaused = false;
  muted = false;
  hoverInfo: HoverInfo | null = null;
  resultSummary = '';

  stats = {
    bestPathLength: 0,
    bridgesBuilt: 0,
    raidersStopped: 0,
  };

  /** Prototype switch: raiders darken the ground where they fall. */
  pathLeft = PATH_PER_DAY;
  liftsLeft = LIFTS_PER_DAY;
  private placedHits: HitPlan | null = null;
  /** Hits and falls for tonight, including whatever card is being hovered. */
  hitPlan: HitPlan = { hits: [], falls: [], damage: 0, special: { kind: 'boar', hits: [], damage: 0 }, boss: null };
  /** Tests can fix the special raider. Otherwise the map's seed picks it. */
  forceRaider: RunRaiderKind | null = null;
  /** This run's boss schedule, ordered by night. */
  bosses: readonly BossSlot[] = DEFAULT_BOSSES;
  /** The base rule this run changes. The map decides it, unless a test fixes it. */
  modifier: Modifier | null = null;
  /** The relic that light reached first. It works for the rest of the run. */
  relicAwake: Relic | null = null;
  forceModifier: Modifier | 'none' | null = null;
  /** Whose hits the map marks show. null picks this run's special raider on nights it comes. */
  hitView: HitChoice = 'none';
  private nightHits: Hit[] = [];
  private specialHits: Hit[] = [];
  private bossHits: Hit[] = [];
  private flattened: { tile: TileNode; was: Pick<TileNode, 'tileId' | 'placed' | 'hp' | 'maxHp' | 'baseLightRadius'> }[] = [];
  private hitQueues = new Map<string, { hits: Hit[]; wait: number }>();

  // Internal state
  private rng = createRng(1);
  private firstEnemyShown = false;
  private fireDamageTonight = 0;
  private uidCounter = 1;
  private events: SimEvent[] = [];
  private combatAccumulator = 0;
  private nightElapsed = 0;
  private pendingSpawns: PendingSpawn[] = [];
  private enemiesTotal = 0;
  private enemySteppedPaths = new Map<string, Set<string>>();
  private bestCoverage = { key: '', best: 0 };

  constructor(seed = 1) {
    this.wavePlan = {
      day: 1,
      groups: [],
    };
    this.startNewRun(seed);
  }

  private nextUid(prefix: string): string {
    return `${prefix}_${this.uidCounter++}`;
  }

  private makeCard(kind: CardKind): Card {
    const spec = RUN_CARD_SPECS[kind];
    return {
      uid: this.nextUid('card'),
      kind,
      name: spec.name,
      shortDesc: spec.shortDesc,
      tileId: spec.tileId,
    };
  }

  private shuffle<T>(items: T[], rng = this.rng): T[] {
    const out = items.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  isFrontierMode(): boolean {
    return false;
  }

  private findSelectableCard(uid: string | null): Card | null {
    if (!uid) return null;
    if (this.pathCard && this.pathCard.uid === uid) return this.pathCard;
    return this.handCards.find((c) => c.uid === uid) ?? null;
  }

  get activeCard(): Card | null {
    if (this.phase !== 'DAY_PHASE') return null;
    const found = this.findSelectableCard(this.selectedCardUid);
    if (found) return found;
    return this.pathCard ?? this.handCards[0] ?? null;
  }

  startNewRun(seed = 1): void {
    this.seed = seed >>> 0;
    this.rng = createRng(this.seed);
    this.uidCounter = 1;
    this.events = [];
    this.simTime = 0;
    this.nightFactor = 0;
    this.timeScale = 1;
    this.speedPreference = 1;
    this.isPaused = false;
    this.combatAccumulator = 0;

    this.phase = 'DAY_PHASE';
    this.day = 1;
    this.fireHp = RUN_STARTING_FIRE_HP;
    this.fireMaxHp = RUN_STARTING_FIRE_HP;
    this.hitQueues.clear();
    this.flattened = [];
    this.enemies = [];
    this.projectiles = [];
    this.links = [];
    this.dawnReport = null;
    this.dayQueue = [];
    this.pathCard = null;
    this.handCards = [];
    this.playsLeft = RUN_PLAYS_PER_DAY;
    this.modifier = this.forceModifier === 'none' ? null : this.forceModifier ?? modifierFor(this.seed);
    this.runRaider = this.forceRaider ?? rollRunRaider(this.seed);
    this.relicAwake = null;
    this.hoveredTile = null;
    this.hoverInfo = null;
    this.resultSummary = '';
    this.defenseSummary = '';
    this.bossOutcome = '';
    this.bossHealthLeft = '';
    this.breaches = [];
    this.fireDamageTonight = 0;
    this.firstEnemyShown = false;
    this.enemySteppedPaths.clear();
    this.pendingSpawns = [];
    this.enemiesTotal = 0;
    this.nightElapsed = 0;
    this.stats = {
      bestPathLength: 0,
      bridgesBuilt: 0,
      raidersStopped: 0,
    };

    // 1. Generate base map from mapGen for rich terrain (creeks, cliffs, high ground).
    const generated = generateMap(this.seed);
    this.grid = generated.grid;
    this.mapArchetype = generated.mapArchetype;
    this.firePos = { ...generated.firePos };

    // Reset starter structures. Only the Fire stays.
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const tile = this.grid[y][x];
        if (tile.tileId === 'fire') continue;
        if (
          tile.tileId === 'path' ||
          tile.tileId === 'bridge' ||
          tile.tileId === 'lantern' ||
          tile.tileId === 'acorn_tower' ||
          tile.tileId === 'beehive'
        ) {
          tile.tileId = 'meadow';
          tile.hp = 0;
          tile.maxHp = 0;
          tile.baseLightRadius = 0;
          tile.currentLightRadius = 0;
          if (tile.terrain === 'wilderness') {
            tile.placed = false;
          }
        }
      }
    }

    // 2. Build the path out from the Fire.
    this.initPathheads();

    // 3. Scatter the high ground and thorns, then light the network.
    this.layGround();
    this.layRelics();
    this.recomputePathNetwork(true);

    // 4. Build the starting deck.
    const starter = STARTER_DECK.map((id) => this.makeCard(id));
    this.deck = this.shuffle(starter);
    this.discard = [];

    // 5. Start Day 1 queue & wave plan.
    this.beginDay(1);
  }

  groundAt = (p: GridPos): Ground | null => {
    const t = this.grid[p.y]?.[p.x];
    return t?.isCliff ? 'high' : t?.isThorn ? 'thorn' : null;
  };

  /** Patches of high ground and thorns, clear of the Fire and the start of the path. */
  private layGround(): void {
    const rng = createRng((this.seed ^ 0x51a7c0de) >>> 0);
    const start = this.pathheads[0].tiles;
    const free = (p: GridPos) => isInBounds(p.x, p.y) && this.isEmptyBuildable(p) && !this.groundAt(p) && !this.isPathTile(p) &&
      gridDist(p, this.firePos) > 1.6 && gridDist(p, start[0]) > 1.1;
    const lay = (p: GridPos, kind: Ground) => {
      const t = this.grid[p.y][p.x];
      if (kind === 'high') t.isCliff = true; else t.isThorn = true;
    };
    for (const kind of ['high', 'thorn'] as const) {
      const { patches, size } = TERRAIN_PATCHES[terrainMix(this.seed)][kind];
      for (let n = 0; n < patches; n++) {
        const tiles = this.grid.flat().map((t) => t.gridPos);
        const open = tiles.filter(free);
        if (!open.length) break;
        const same = tiles.filter((p) => this.groundAt(p) === kind);
        const apart = (p: GridPos) => Math.min(9, ...same.map((q) => gridDist(p, q)));
        // The best of four random spots, so patches spread out.
        const spots = Array.from({ length: 4 }, () => open[Math.floor(rng() * open.length)]).sort((a, b) => apart(b) - apart(a));
        const patch = [spots[0]];
        lay(patch[0], kind);
        while (patch.length < size) {
          const next = patch.flatMap((p) => CARDINAL_DIRS.map((d) => ({ x: p.x + d.x, y: p.y + d.y }))).filter(free);
          if (!next.length) break;
          patch.push(next[Math.floor(rng() * next.length)]);
          lay(patch[patch.length - 1], kind);
        }
      }
    }
    // Only ground that does something stands up.
    for (const t of this.grid.flat()) {
      if (t.isCliff) t.elevation = HILL_TOP;
      else if (t.elevation >= HIGH_GROUND_ELEVATION) t.elevation = 0.12;
    }
  }

  /** One relic somewhere in the dark, and the other across the Fire from it. */
  private layRelics(): void {
    const rng = createRng((this.seed ^ 0x3e11c0de) >>> 0);
    const f = this.firePos;
    const opposite = (p: GridPos, q: GridPos) => (p.x - f.x) * (q.x - f.x) + (p.y - f.y) * (q.y - f.y) < 0;
    const near = this.grid.flat().map((t) => t.gridPos).filter((p) => {
      const d = gridDist(p, f);
      return d >= RELIC_DISTANCE.min && d <= RELIC_DISTANCE.max && this.isEmptyBuildable(p) && !this.groundAt(p) &&
        this.pathheads[0].tiles.every((q) => gridDist(p, q) > 2);
    });
    const open = near.filter((p) => near.some((q) => opposite(p, q)));
    if (!open.length) return;
    const first = open[Math.floor(rng() * open.length)];
    const across = open.filter((p) => opposite(p, first));
    const spots = [first, across[Math.floor(rng() * across.length)]];
    if (rng() < 0.5) spots.reverse();
    RELIC_KINDS.forEach((kind, i) => { this.grid[spots[i].y][spots[i].x].relic = kind; });
  }

  private wakeRelic(): void {
    if (this.relicAwake) return;
    const tile = this.grid.flat().find((t) => t.relic && t.isConnectedToFire);
    if (!tile?.relic) return;
    this.relicAwake = tile.relic;
    const { name } = RELICS[tile.relic];
    this.events.push({ type: 'RELIC_WOKE', pos: { ...tile.gridPos }, relic: tile.relic });
    this.events.push({ type: 'FLOATING_TEXT', pos: { ...tile.gridPos }, text: `${name} awake!`, color: '#E8A838' });
  }

  private initPathheads(): void {
    const canBePathStart = (pos: GridPos): boolean => {
      if (!isInBounds(pos.x, pos.y)) return false;
      const t = this.grid[pos.y][pos.x];
      if (t.isCliff || t.tileId === 'fire') return false;
      if (t.terrain === 'creek') return false;
      return true;
    };

    // Candidate 2-tile radial stubs from Fire.
    interface Stub {
      tiles: [GridPos, GridPos]; // [head, adjacentToFire]
      dir: GridPos;
      score: number;
    }
    const stubs: Stub[] = [];
    for (const d1 of CARDINAL_DIRS) {
      const p1 = { x: this.firePos.x + d1.x, y: this.firePos.y + d1.y };
      if (!canBePathStart(p1)) continue;
      for (const d2 of CARDINAL_DIRS) {
        const p2 = { x: p1.x + d2.x, y: p1.y + d2.y };
        if (sameTile(p2, this.firePos) || !canBePathStart(p2)) continue;
        // Prefer going outward and having open dry ground ahead.
        const straightBonus = d1.x === d2.x && d1.y === d2.y ? 2 : 0;
        const dryBonus =
          (this.grid[p1.y][p1.x].terrain !== 'creek' ? 2 : 0) +
          (this.grid[p2.y][p2.x].terrain !== 'creek' ? 2 : 0);
        const edgeDist = Math.min(p2.x, GRID_SIZE - 1 - p2.x, p2.y, GRID_SIZE - 1 - p2.y);
        const openNeighbors = CARDINAL_DIRS.filter((d) => {
          const n = { x: p2.x + d.x, y: p2.y + d.y };
          return (
            isInBounds(n.x, n.y) &&
            !sameTile(n, p1) &&
            !sameTile(n, this.firePos) &&
            canBePathStart(n)
          );
        }).length;
        if (openNeighbors === 0) continue;
        // Strongly favor stubs whose head stays off the map edge so every archetype has room to sculpt paths.
        const edgePenalty = edgeDist === 0 ? -24 : edgeDist === 1 ? -4 : 2;
        const roomBonus = openNeighbors >= 2 ? 2.5 : 0;
        stubs.push({
          tiles: [p2, p1],
          dir: d1,
          score: straightBonus + dryBonus + edgeDist * 1.1 + openNeighbors * 0.8 + edgePenalty + roomBonus,
        });
      }
    }

    // Sort deterministically by score desc.
    stubs.sort((a, b) => b.score - a.score);

    const picked1 = stubs[0];
    let picked2: Stub | undefined;
    if (picked1) {
      let bestPairScore = -Infinity;
      for (let i = 1; i < stubs.length; i++) {
        const cand = stubs[i];
        // Disjoint from picked1
        if (
          cand.tiles.some((p) => picked1.tiles.some((q) => sameTile(p, q))) ||
          sameTile(cand.dir, picked1.dir)
        ) {
          continue;
        }
        const opp = oppositeDirScore(picked1.tiles[0], cand.tiles[0], this.firePos);
        const pairScore = opp * 4 + cand.score;
        if (pairScore > bestPairScore) {
          bestPairScore = pairScore;
          picked2 = cand;
        }
      }
    }

    const applyStubTile = (pos: GridPos) => {
      const tile = this.grid[pos.y][pos.x];
      if (tile.terrain === 'creek') {
        tile.tileId = 'bridge';
        tile.maxHp = TILE_SPECS.bridge.maxHp;
        tile.hp = TILE_SPECS.bridge.maxHp;
      } else {
        tile.tileId = 'path';
        tile.maxHp = TILE_SPECS.path.maxHp;
        tile.hp = TILE_SPECS.path.maxHp;
      }
      tile.placed = true;
      tile.baseLightRadius = 0;
    };

    const extendOutward = (tiles: GridPos[], otherTiles: GridPos[], minEdgeDist: number, requireFurther: boolean): void => {
      const head = tiles[0];
      const headDist = Math.hypot(head.x - this.firePos.x, head.y - this.firePos.y);
      const avoid = new Set([tileKey(this.firePos.x, this.firePos.y)]);
      for (const p of tiles) avoid.add(tileKey(p.x, p.y));
      for (const p of otherTiles) avoid.add(tileKey(p.x, p.y));
      let bestExt: GridPos | null = null;
      let bestExtScore = -Infinity;
      for (const d of CARDINAL_DIRS) {
        const cand = { x: head.x + d.x, y: head.y + d.y };
        if (!isInBounds(cand.x, cand.y) || avoid.has(tileKey(cand.x, cand.y))) continue;
        if (!canBePathStart(cand)) continue;
        const edgeDist = Math.min(cand.x, GRID_SIZE - 1 - cand.x, cand.y, GRID_SIZE - 1 - cand.y);
        if (edgeDist < minEdgeDist) continue;
        const distFromFire = Math.hypot(cand.x - this.firePos.x, cand.y - this.firePos.y);
        if (requireFurther && distFromFire <= headDist) continue;
        const openAhead = CARDINAL_DIRS.filter((nd) => {
          const nn = { x: cand.x + nd.x, y: cand.y + nd.y };
          return isInBounds(nn.x, nn.y) && !avoid.has(tileKey(nn.x, nn.y)) && canBePathStart(nn);
        }).length;
        if (openAhead === 0) continue;
        const otherGap = otherTiles.length
          ? Math.hypot(cand.x - otherTiles[0].x, cand.y - otherTiles[0].y)
          : 0;
        const sc = distFromFire * 1.6 + otherGap * 0.6 + openAhead * 0.5 + edgeDist * 0.4;
        if (sc > bestExtScore) {
          bestExtScore = sc;
          bestExt = cand;
        }
      }
      if (bestExt) tiles.unshift(bestExt);
    };

    this.pathheads = [];
    if (picked1) {
      const th1Tiles = picked1.tiles.map((p) => ({ ...p }));
      const otherTiles = picked2 ? picked2.tiles : [];
      // Extend starter Pathhead #1 to 3 tiles, and to 4 when open border room lets it push outward.
      extendOutward(th1Tiles, otherTiles, 0, false);
      extendOutward(th1Tiles, otherTiles, 2, true);
      for (const p of th1Tiles) applyStubTile(p);
      this.pathheads.push({
        id: 'th_1',
        tiles: th1Tiles,
      });
    }
    this.recomputePathheadStats();
  }

  private isPathTile(pos: GridPos): boolean {
    if (!isInBounds(pos.x, pos.y)) return false;
    const id = this.grid[pos.y][pos.x].tileId;
    if (id === 'path' || id === 'bridge') return true;
    return this.pathheads.some((th) => th.tiles.some((p) => sameTile(p, pos)));
  }

  private recomputePathheadStats(): void {
    let bestLen = 0;
    for (const th of this.pathheads) {
      if (th.tiles.length > bestLen) bestLen = th.tiles.length;
    }
    if (bestLen > this.stats.bestPathLength) {
      this.stats.bestPathLength = bestLen;
    }
  }

  private getValidHeadExtensions(head: GridPos, removed?: GridPos, occupied?: GridPos): GridPos[] {
    const out: GridPos[] = [];
    for (const d of CARDINAL_DIRS) {
      const p = { x: head.x + d.x, y: head.y + d.y };
      if (!this.isValidPathPlacementRaw(p, removed) || (occupied && sameTile(p, occupied))) continue;
      out.push(p);
    }
    return out;
  }

  private isAdjacentToBridge(pos: GridPos, removed?: GridPos): boolean {
    return NEIGHBOR_8_DIRS.some((d) => {
      const nx = pos.x + d.x;
      const ny = pos.y + d.y;
      return isInBounds(nx, ny) && this.grid[ny][nx].tileId === 'bridge' &&
        !(removed && sameTile(removed, { x: nx, y: ny }));
    });
  }

  /** Only a straight creek tile takes a Bridge. */
  private isBridgeableCreek(pos: GridPos): boolean {
    const isCreekAt = (x: number, y: number): boolean =>
      isInBounds(x, y) && this.grid[y][x].terrain === 'creek';
    const ew = (isCreekAt(pos.x - 1, pos.y) ? 1 : 0) + (isCreekAt(pos.x + 1, pos.y) ? 1 : 0);
    const ns = (isCreekAt(pos.x, pos.y - 1) ? 1 : 0) + (isCreekAt(pos.x, pos.y + 1) ? 1 : 0);
    const borderEW = pos.x === 0 || pos.x === GRID_SIZE - 1;
    const borderNS = pos.y === 0 || pos.y === GRID_SIZE - 1;
    return ((ew === 2 || (ew === 1 && borderEW)) && ns === 0) || ((ns === 2 || (ns === 1 && borderNS)) && ew === 0);
  }

  private isValidPathPlacementRaw(pos: GridPos, removed?: GridPos): boolean {
    if (!isInBounds(pos.x, pos.y)) return false;
    const t = this.grid[pos.y][pos.x];
    if (t.relic || (t.isCliff && this.modifier !== 'goat')) return false;
    const vacant = removed && sameTile(pos, removed);
    if (!vacant && (
      t.tileId === 'fire' ||
      t.tileId === 'path' ||
      t.tileId === 'bridge' ||
      t.tileId === 'lantern' ||
      t.tileId === 'acorn_tower' ||
      t.tileId === 'beehive'
    )) {
      return false;
    }
    if (t.terrain === 'creek') {
      if (this.isAdjacentToBridge(pos, removed)) return false;
      if (!this.isBridgeableCreek(pos)) return false;
    }
    return !!vacant || !this.isPathTile(pos);
  }

  private getPathPlacement(pos: GridPos): boolean {
    const head = this.pathheads[0].tiles[0];
    return Math.abs(head.x - pos.x) + Math.abs(head.y - pos.y) === 1 && this.isValidPathPlacementRaw(pos);
  }

  private getProposedPathheads(pos: GridPos): PathheadState[] {
    const [path] = this.pathheads;
    return [{ ...path, tiles: [{ ...pos }, ...path.tiles] }];
  }

  private clearPlacedTile(tile: TileNode): void {
    tile.tileId = 'meadow';
    tile.placed = tile.terrain === 'village';
    tile.hp = 0;
    tile.maxHp = 0;
    tile.baseLightRadius = 0;
    tile.currentLightRadius = 0;
  }

  private recomputePathNetwork(snapLight = false): void {
    const res = recomputeNetwork(
      this.grid,
      this.links,
      this.simTime,
      RUN_LINK_RANGE,
    );

    this.links = res.links;
    this.wakeRelic();

    if (snapLight) {
      for (let y = 0; y < GRID_SIZE; y++) {
        for (let x = 0; x < GRID_SIZE; x++) {
          const tile = this.grid[y][x];
          tile.currentLightRadius =
            tile.isConnectedToFire ? tile.baseLightRadius : 0;
        }
      }
    }

    for (const e of res.newlyConnectedLinks) {
      this.events.push({ type: 'LINK_CONNECTED', from: e.from, to: e.to });
    }
    for (const e of res.newlySnappedLinks) {
      this.events.push({ type: 'LINK_SNAPPED', from: e.from, to: e.to });
    }
  }

  private drawFromDeck(): Card {
    if (this.deck.length === 0) {
      if (this.discard.length > 0) {
        this.deck = this.shuffle(this.discard);
        this.discard = [];
      } else {
        // Fallback safety card
        return this.makeCard('lantern');
      }
    }
    return this.deck.shift()!;
  }

  private syncDayQueueView(): void {
    this.dayQueue = [
      ...(this.pathCard ? [this.pathCard] : []),
      ...this.handCards,
    ];
  }

  private beginDay(day: number): void {
    this.day = day;
    this.phase = 'DAY_PHASE';
    this.nightFactor = 0;
    this.playsLeft = RUN_PLAYS_PER_DAY;
    this.breaches = [];
    this.fireDamageTonight = 0;
    this.firstEnemyShown = false;
    this.enemies = [];
    this.projectiles = [];
    this.pendingSpawns = [];
    this.enemySteppedPaths.clear();

    // Separate guaranteed Path card (free to play anytime) + 4-card Hand (choose 2 plays).
    this.hitView = 'none';
    this.pathLeft = PATH_PER_DAY;
    this.liftsLeft = LIFTS_PER_DAY;
    this.pathCard = this.makeCard('path');
    const hand: Card[] = [];

    while (hand.length < RUN_HAND_SIZE) {
      hand.push(this.drawFromDeck());
    }

    // Always deal an Acorn Tower on Day 1, to defend with.
    if (day === 1 && !hand.some((c) => c.kind === 'acorn')) {
      const idx = this.deck.findIndex((c) => c.kind === 'acorn');
      if (idx !== -1) {
        // Give up a duplicate so the only Lantern or Beehive in hand is kept.
        const slot = Math.max(0, hand.findIndex((c, i) => hand.some((o, j) => j > i && o.kind === c.kind)));
        const [tower] = this.deck.splice(idx, 1);
        this.deck.push(hand[slot]);
        hand[slot] = tower;
      }
    }

    this.handCards = hand;
    this.selectedCardUid = this.pathCard?.uid ?? this.handCards[0]?.uid ?? null;
    this.syncDayQueueView();
    this.syncHandAndSelection();
    this.recomputePathheadStats();
    this.wavePlan = this.buildWavePlan(day);
  }

  private syncHandAndSelection(): void {
    this.syncDayQueueView();
    if (this.selectedCardUid && !this.findSelectableCard(this.selectedCardUid)) {
      this.selectedCardUid = this.pathCard?.uid ?? (this.playsLeft > 0 ? (this.handCards[0]?.uid ?? null) : null);
    }
    if (!this.selectedCardUid && this.phase === 'DAY_PHASE') {
      if (this.pathCard) this.selectedCardUid = this.pathCard.uid;
      else if (this.playsLeft > 0 && this.handCards[0]) this.selectedCardUid = this.handCards[0].uid;
    }
    const active = this.activeCard;
    if (active) {
      this.hand = [toTileCard(active)];
      this.selectedCardUid = active.uid;
    } else {
      this.hand = [];
      this.selectedCardUid = null;
    }
    this.updateHoverInfo();
  }

  private nextSelection(): string | null {
    const next = this.playsLeft > 0 ? this.handCards[0] : undefined;
    return next?.uid ?? this.pathCard?.uid ?? null;
  }

  private isWithinRelayLinkRange(pos: GridPos, removed?: GridPos): boolean {
    const grid = removed ? this.copyNetworkWithout(removed) : this.grid;
    return previewPlacementLinks(grid, pos, 'lantern', RUN_LINK_RANGE).neighborPositions.length > 0;
  }

  /** `code` names the reason in exported runs, so don't rename one when its wording changes. */
  canPlaceCard(pos: GridPos, card: Card): { valid: boolean; code?: string; reason?: string; willAutoBridge?: boolean; tooFar?: boolean } {
    if (!isInBounds(pos.x, pos.y)) {
      return { valid: false, code: 'outside', reason: 'Off the map' };
    }
    const isPathSlot = !!this.pathCard && card.uid === this.pathCard.uid;
    if (!isPathSlot && card.kind !== 'path' && this.playsLeft <= 0) {
      return { valid: false, code: 'no_plays', reason: 'No plays left today' };
    }
    const tile = this.grid[pos.y][pos.x];

    if (card.kind === 'path') {
      if (this.getPathPlacement(pos)) {
        return { valid: true, willAutoBridge: tile.terrain === 'creek' };
      }
      if (!this.isValidPathPlacementRaw(pos)) {
        if (tile.isCliff) return { valid: false, code: 'path_high_ground', reason: 'Path can’t climb high ground' };
        if (this.isPathTile(pos)) return { valid: false, code: 'already_path', reason: 'Already path' };
        if (tile.terrain === 'creek') {
          if (this.isAdjacentToBridge(pos)) {
            return { valid: false, code: 'bridge_beside', reason: 'No bridges side by side' };
          }
          if (!this.isBridgeableCreek(pos)) {
            return {
              valid: false,
              code: 'bridge_shape',
              reason: 'Bridge needs a straight creek',
            };
          }
        }
        return { valid: false, code: 'taken', reason: this.takenReason(tile, pos) };
      }
      return { valid: false, code: 'not_path_end', reason: 'Place at the path end' };
    }

    // Structures & lanterns cannot go on creeks, cliffs, fire, paths, or occupied tiles.
    if (tile.terrain === 'creek') return { valid: false, code: 'creek', reason: 'Can’t build in water' };
    if (tile.isCliff && this.modifier === 'goat') return { valid: false, code: 'goat_high_ground', reason: 'Goat Path: only the path goes here' };
    if (tile.relic) return { valid: false, code: 'relic', reason: this.relicHint(tile.relic) };
    if (tile.isThorn) return { valid: false, code: 'thorn', reason: 'Only path crosses thorns' };
    if (tile.tileId !== 'meadow' || this.isPathTile(pos)) {
      return { valid: false, code: 'taken', reason: this.takenReason(tile, pos) };
    }

    if (card.kind === 'lantern') {
      if (!this.isWithinRelayLinkRange(pos)) {
        return { valid: false, code: 'lantern_far', reason: 'Too far from fire or a Lantern', tooFar: true };
      }
      return { valid: true };
    }

    // Towers and Hives MUST be on lit watercolor tiles.
    if (!isTileLitByPosition(this.grid, pos)) {
      return { valid: false, code: 'dark', reason: 'Too dark. Place in the light' };
    }
    return { valid: true };
  }

  getCardPlacement(pos: GridPos, card: TileCard): { valid: boolean; reason?: string; willAutoBridge?: boolean; tooFar?: boolean } {
    const active = this.activeCard;
    if (active && active.uid === card.uid) {
      return this.canPlaceCard(pos, active);
    }
    // Fallback by tileId
    const fallbackKind: CardKind =
      card.tileId === 'path'
        ? 'path'
        : card.tileId === 'lantern'
          ? 'lantern'
          : card.tileId === 'acorn_tower'
            ? 'acorn'
            : 'hive';
    return this.canPlaceCard(pos, { ...card, kind: fallbackKind, tileId: RUN_CARD_SPECS[fallbackKind].tileId });
  }

  isActiveCardUnplaceable(): boolean {
    const active = this.activeCard;
    if (!active) return false;
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        if (this.canPlaceCard({ x, y }, active).valid) return false;
      }
    }
    return true;
  }

  placeActiveCardAt(pos: GridPos): boolean {
    if (this.phase !== 'DAY_PHASE') return false;
    const card = this.activeCard;
    if (!card) return false;

    const check = this.canPlaceCard(pos, card);
    if (!check.valid) return false;

    const tile = this.grid[pos.y][pos.x];
    const isPathSlot = !!this.pathCard && card.uid === this.pathCard.uid;
    const handIdx = this.handCards.findIndex((c) => c.uid === card.uid);

    if (card.kind === 'path') {
      if (!this.getPathPlacement(pos)) return false;
      const isBridge = tile.terrain === 'creek';
      const newTileId = isBridge ? 'bridge' : 'path';
      tile.tileId = newTileId;
      tile.placed = true;
      tile.maxHp = TILE_SPECS[newTileId].maxHp;
      tile.hp = tile.maxHp;
      tile.baseLightRadius = 0;
      tile.placedAtTime = this.simTime;
      if (isBridge) this.stats.bridgesBuilt++;
      this.pathheads = this.getProposedPathheads(pos);
      this.events.push({ type: 'TILE_PLACED', gridPos: { ...pos }, tileId: newTileId, isAutoBridge: isBridge });
    } else {
      tile.tileId = card.tileId;
      tile.placed = true;
      tile.placedAtTime = this.simTime;

      const spec = TILE_SPECS[card.tileId];
      let maxHp = spec.maxHp;
      if (card.tileId === 'lantern') {
        maxHp = Math.round(maxHp * RUN_LANTERN_HP_MULT);
      }
      tile.maxHp = maxHp;
      tile.hp = maxHp;
      tile.baseLightRadius = spec.baseLightRadius;

      this.events.push({ type: 'TILE_PLACED', gridPos: { ...pos }, tileId: card.tileId });
    }

    // Consume from path slot (free play!) or from hand (spends 1 play).
    if (isPathSlot) {
      this.pathLeft--;
      this.pathCard = this.pathLeft > 0 ? this.makeCard('path') : null;
    } else if (handIdx !== -1) {
      this.handCards.splice(handIdx, 1);
      this.playsLeft = Math.max(0, this.playsLeft - 1);
    }
    if (card.kind !== 'path') this.discard.push(card);

    this.selectedCardUid = isPathSlot && this.pathCard ? this.pathCard.uid : this.nextSelection();
    this.recomputePathheadStats();
    this.recomputePathNetwork(false);
    this.wavePlan = this.buildWavePlan(this.day);
    this.syncHandAndSelection();
    return true;
  }

  isPlanningPointLit(pos: GridPos): boolean {
    return isInBounds(pos.x, pos.y) && isTileLitByPosition(this.grid, pos);
  }

  private getRemainingThreats(): number {
    return (
      this.pendingSpawns.length +
      this.enemies.filter((e) => e.hp > 0).length
    );
  }

  /** Drops a card that fits nowhere. No button does this now, but saved games can ask for it. */
  skipActiveCard(): boolean {
    const active = this.activeCard;
    if (this.phase !== 'DAY_PHASE' || !active || !this.isActiveCardUnplaceable()) return false;
    if (this.pathCard && active.uid === this.pathCard.uid) {
      this.pathCard = null;
    } else {
      const idx = this.handCards.findIndex((c) => c.uid === active.uid);
      if (idx !== -1) {
        const popped = this.handCards.splice(idx, 1)[0];
        if (popped.kind !== 'path') this.discard.push(popped);
      }
    }
    this.selectedCardUid = this.handCards[0]?.uid ?? this.pathCard?.uid ?? null;
    this.events.push({ type: 'CARD_REROLL' });
    this.syncHandAndSelection();
    return true;
  }

  private isEmptyBuildable(pos: GridPos): boolean {
    if (!isInBounds(pos.x, pos.y)) return false;
    const tile = this.grid[pos.y][pos.x];
    return tile.terrain !== 'creek' && !tile.isThorn && tile.tileId === 'meadow';
  }

  private copyNetworkWithout(from?: GridPos): TileNode[][] {
    const grid = this.grid.map((row) => row.map((tile) => ({ ...tile })));
    if (from) {
      this.clearPlacedTile(grid[from.y][from.x]);
      recomputeNetwork(grid, [], this.simTime, RUN_LINK_RANGE);
    }
    return grid;
  }

  ringBell(): boolean {
    if (this.phase !== 'DAY_PHASE') return false;

    // Discard unplayed hand cards.
    for (const card of this.handCards) {
      if (card.kind !== 'path') this.discard.push(card);
    }
    this.handCards = [];
    this.pathCard = null;
    this.syncDayQueueView();

    this.phase = 'NIGHT_PHASE';
    this.hoverInfo = null;
    this.nightElapsed = 0;
    this.bossFalling = 0;
    this.fireDamageTonight = 0;
    this.bossOutcome = '';
    this.bossHealthLeft = '';
    this.defenseSummary = '';
    this.firstEnemyShown = false;
    this.breaches = [];
    this.enemies = [];
    this.projectiles = [];
    this.enemySteppedPaths.clear();

    const open = (p: GridPos) => this.isLitForPlanning(p);
    this.nightHits = planHits(this.pathheads[0].tiles, this.getBuildingKinds(), open, undefined, this.groundAt, this.modifier, this.relicAwake);
    this.specialHits = planHits(this.pathheads[0].tiles, this.getBuildingKinds(), open, this.runRaider, this.groundAt, this.modifier, this.relicAwake);
    // The plan may still show a card the player was only hovering with
    this.hoveredTile = null;
    this.hitPlan = this.previewHits();
    this.bossHits = this.hitPlan.boss?.hits.flatMap((h) => h.hits) ?? [];
    this.hitQueues.clear();
    this.pendingSpawns = this.buildSpawnSchedule(this.day);
    this.wavePlan = this.buildWavePlan(this.day, this.pathheads, this.pendingSpawns);
    this.enemiesTotal = this.pendingSpawns.length;
    this.events.push({ type: 'NIGHTFALL' });
    this.syncHandAndSelection();
    return true;
  }

  private getWaveComposition(day: number): {
    weasels: number;
    raccoons: number;
    /** This run's special raiders (Boar or Mole). */
    raiders: number;
    boss?: BossEnemyKind;
    title: string;
    flavor: string;
  } {
    const n = (kind: string) => getWave(day, this.runRaider, this.modifier, this.bosses).find((g) => g.kind === kind)?.count ?? 0;
    const boss = getWave(day, this.runRaider, this.modifier, this.bosses).find((g) => isBossKind(g.kind))?.kind as BossEnemyKind | undefined;
    return {
      weasels: n('weasel'), raccoons: n('raccoon'), raiders: n(this.runRaider),
      boss,
      title: boss ? ENEMY_SPECS[boss].name : `Night ${day}`, flavor: '',
    };
  }

  private buildWavePlan(
    day: number,
    pathheads = this.pathheads,
    spawns = this.buildSpawnSchedule(day, pathheads),
  ): WavePlan {
    const comp = this.getWaveComposition(day);
    let group: SpawnGroupPlan | undefined;
    for (const { kind, edge, spawnPos, path } of spawns) {
      group ??= { edge, spawnTile: spawnPos, enemyCounts: {}, previewPaths: {} };
      group.enemyCounts[kind] = (group.enemyCounts[kind] ?? 0) + 1;
      group.previewPaths[kind] = path;
    }

    return {
      day,
      groups: group ? [group] : [],
      nightTitle: comp.title,
      bossKind: comp.boss,
    };
  }

  getWavePlanPreview(pos: GridPos, card: TileCard): WavePlan | null {
    const active = this.activeCard;
    if (!active || active.uid !== card.uid || active.kind !== 'path') return null;
    if (!this.canPlaceCard(pos, active).valid) return null;
    return this.getPathPlacement(pos) ? this.buildWavePlan(this.day, this.getProposedPathheads(pos)) : null;
  }

  private buildSpawnSchedule(day: number, pathheads = this.pathheads): PendingSpawn[] {
    const comp = this.getWaveComposition(day);
    const spawns: PendingSpawn[] = [];
    const { tiles } = pathheads[0];
    const addGround = (kind: EnemyKind, time: number) => {
      spawns.push({
        time, kind,
        edge: edgeForPos(tiles[0]),
        spawnPos: tiles[0],
        path: [...(kind === 'root_brute' ? bruteLine(tiles, this.firePos) : tiles), this.firePos],
      });
    };

    const intro = day <= 2;
    const first = intro ? RUN_FIRST_ENEMY_ARRIVAL : 0.25;
    const interval = intro ? RUN_INTRO_WEASEL_INTERVAL : day < 5 ? 0.36 : 0.28;
    for (let i = 0; i < comp.weasels; i++) addGround('weasel', first + interval * i);
    for (let i = 0; i < comp.raccoons; i++) addGround('raccoon', 0.85 * (i + 1));
    for (let i = 0; i < comp.raiders; i++) addGround(this.runRaider, 1.2 + 1.1 * i);
    if (comp.boss) addGround(comp.boss, Math.max(...spawns.map((s) => s.time)) + 0.6);

    return spawns.sort((a, b) => a.time - b.time);
  }

  private spawnEnemy(ps: PendingSpawn): void {
    const spec = ENEMY_SPECS[ps.kind];
    const hpScale = getEnemyHpScale(this.day);
    const isBoss = isBossKind(ps.kind);
    const maxHp = getWave(this.day, this.runRaider, this.modifier, this.bosses).find((g) => g.kind === ps.kind)?.hp
      ?? Math.max(12, Math.round(spec.hp * RUN_ENEMY_HP_MULT[ps.kind] * hpScale));

    const id = this.nextUid('enemy');
    const path = ps.path.map((p) => ({ ...p }));

    const enemy: EnemyState = {
      id,
      kind: ps.kind,
      pos: { x: ps.spawnPos.x, y: ps.spawnPos.y },
      path,
      pathIndex: 1,
      hp: maxHp,
      maxHp,
      moveSpeed: spec.moveSpeed * RUN_ENEMY_SPEED_MULT, // readable solo-board pace
      facingAngle: 0,
      hitFlashTimer: 0,
      isBoss,
    };
    if (ps.kind === 'mole') {
      // path ends on the Fire, so the tile N steps out sits at length - 1 - N.
      enemy.surfaceIndex = this.getMoleSurfaceIndex(path.length - 1);
      enemy.burrowed = enemy.pathIndex <= enemy.surfaceIndex;
    }
    this.enemies.push(enemy);
    if (enemy.kind === 'pale_stag') this.snuffLanterns();
    this.queueHits(enemy, 0);
    if (!this.firstEnemyShown && this.day <= 2) {
      this.firstEnemyShown = true;
      this.events.push({ type: 'ENEMY_REVEALED', kind: enemy.kind, pos: { ...ps.spawnPos } });
    }
    if (enemy.isBoss) {
      if (enemy.kind === 'pale_stag') {
        this.events.push({ type: 'BOSS_SPAWNED', kind: enemy.kind, pos: { ...ps.spawnPos } });
      } else {
        this.events.push({ type: 'ENEMY_REVEALED', kind: enemy.kind, pos: { ...ps.spawnPos } });
        this.events.push({
          type: 'FLOATING_TEXT',
          pos: { x: ps.spawnPos.x, y: ps.spawnPos.y },
          text: ENEMY_SPECS[enemy.kind].name,
          color: '#E07D32',
        });
      }
    }
  }

  private towerCovers(tileId: TileNode['tileId'], from: GridPos, to: GridPos): boolean {
    const climb = this.groundAt(to) === 'high' ? CLIMB_REACH : 0;
    const elevation = this.grid[from.y][from.x].elevation;
    return isWithinTowerRange(from, to, getTowerRange(elevation, tileId === 'beehive' ? 'hive' : 'acorn') + climb);
  }

  private isLitForPlanning(p: GridPos): boolean {
    return isPointLit(this.grid, p.x, p.y);
  }

  /** Path tiles a tower at `from` could hit: inside its range and inside light. */
  getTowerCoverage(tileId: TileNode['tileId'], from: GridPos): GridPos[] {
    return this.uniquePathTiles().filter((p) =>
      this.isLitForPlanning(p) !== (this.modifier === 'bees' && tileId === 'beehive') && this.towerCovers(tileId, from, p));
  }

  private uniquePathTiles(): GridPos[] {
    const seen = new Map<string, GridPos>();
    for (const th of this.pathheads) {
      for (const p of th.tiles) seen.set(tileKey(p.x, p.y), p);
    }
    return [...seen.values()];
  }

  /** Flags the tower spots that cover the most of tonight's paths. */
  getTowerWaveForecast(tileId: 'acorn_tower' | 'beehive', pos: GridPos): { routes: { kind: EnemyKind }[] } {
    const card = this.activeCard;
    if (!card || (card.kind !== 'acorn' && card.kind !== 'hive')) return { routes: [] };
    const key = [tileId, this.day, this.links.length, this.pathheads.map((t) => t.tiles.length).join(), card.uid].join('|');
    if (this.bestCoverage.key !== key) {
      let best = 0;
      for (const row of this.grid) for (const t of row) {
        if (t.isConnectedToFire && this.isEmptyBuildable(t.gridPos)) best = Math.max(best, this.getTowerCoverage(tileId, t.gridPos).length);
      }
      this.bestCoverage = { key, best };
    }
    const n = this.getTowerCoverage(tileId, pos).length;
    return { routes: n >= 2 && n >= this.bestCoverage.best * 0.8 ? [{ kind: 'weasel' }] : [] };
  }

  /** Index on a path of `length` tiles where Moles come up (0 = the whole path is exposed). */
  private getMoleSurfaceIndex(length: number): number {
    return moleTunnel(length);
  }

  isEnemyLit = (enemy: EnemyState): boolean => {
    return isPointLit(this.grid, enemy.pos.x, enemy.pos.y);
  };

  /** The night runs in fixed steps, fewer than the screen draws. Which step this is, and how far on to the next. */
  get nightStep(): { count: number; toNext: number } {
    return { count: Math.round(this.nightElapsed / COMBAT_STEP_SECONDS), toNext: Math.min(1, this.combatAccumulator / COMBAT_STEP_SECONDS) };
  }

  /** `hold` keeps the night from starting its clock while the screen is still getting dark. */
  step(realDt: number, hold = false): void {
    const dt = Math.max(0, Math.min(0.1, realDt));
    const effectiveDt = this.isPaused ? 0 : dt * this.speedPreference;
    this.timeScale = this.isPaused ? 0 : this.speedPreference;
    this.simTime += effectiveDt;

    // Smooth visual night factor & light radius tweening.
    const targetNight = this.phase === 'NIGHT_PHASE' ? 1 : 0;
    this.nightFactor += (targetNight - this.nightFactor) * Math.min(1, dt * 3.5);

    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const tile = this.grid[y][x];
        const targetR = tile.isConnectedToFire ? tile.baseLightRadius : 0;
        tile.currentLightRadius += (targetR - tile.currentLightRadius) * Math.min(1, dt * 5.0);
      }
    }

    if (this.phase !== 'NIGHT_PHASE' || this.isPaused || hold) return;

    this.combatAccumulator += effectiveDt;
    while (this.combatAccumulator >= COMBAT_STEP_SECONDS && this.phase === 'NIGHT_PHASE') {
      this.combatAccumulator -= COMBAT_STEP_SECONDS;
      this.stepCombatFixed(COMBAT_STEP_SECONDS);
    }
  }

  private stepCombatFixed(dt: number): void {
    this.nightElapsed += dt;

    // 1. Spawn scheduled enemies.
    // A boss comes alone, once the rest are gone, so what it puts out or flattens only matters to its own fight.
    while (this.pendingSpawns.length > 0 && this.pendingSpawns[0].time <= this.nightElapsed && !(isBossKind(this.pendingSpawns[0].kind) && this.enemies.length)) {
      this.spawnEnemy(this.pendingSpawns.shift()!);
    }

    // 2. Advance projectiles (for show: hits land from the plan).
    this.updateProjectiles(dt);

    // 3. Move raiders and land the planned hits.
    this.updateHits(dt);

    // 4. Check Night end / Victory / Defeat.
    if (this.fireHp <= 0) {
      this.fireHp = 0;
      this.phase = 'GAME_OVER';
      this.rebuild();
      const last = this.breaches[this.breaches.length - 1];
      const cause = last
        ? `${getEnemyName(last.kind)} put out the fire.`
        : `The fire went out.`;
      this.defenseSummary = cause;
      this.resultSummary = cause;
      this.bossHealthLeft = this.describeBossHealthLeft();
      this.events.push({ type: 'GAME_OVER' });
      return;
    }

    // For show: the sun waits until a fallen boss has been seen to fall.
    this.bossFalling = Math.max(0, this.bossFalling - dt);
    if (this.bossFalling === 0 && this.pendingSpawns.length === 0 && this.enemies.every((e) => e.hp <= 0)) {
      this.resolveDawn();
    }
  }

  private fireAcorn(from: GridPos, target: EnemyState): void {
    this.projectiles.push({
      id: this.nextUid('proj'),
      kind: 'acorn',
      from: { x: from.x, y: from.y },
      to: { x: target.pos.x, y: target.pos.y },
      progress: 0,
      duration: 0.28,
      arcHeight: 0.3,
      targetEnemyId: target.id,
    });
    this.events.push({
      type: 'PROJECTILE_FIRED',
      kind: 'acorn',
      from: { x: Math.round(from.x), y: Math.round(from.y) },
      to: { x: Math.round(target.pos.x), y: Math.round(target.pos.y) },
    });
  }

  private updateProjectiles(dt: number): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.progress += dt / p.duration;
      const target = this.enemies.find((e) => e.id === p.targetEnemyId && e.hp > 0);
      if (target) p.to = { x: target.pos.x, y: target.pos.y };
      if (p.progress >= 1) {
        this.projectiles.splice(i, 1);
      }
    }
  }

  /** A `quiet` hit makes no splash or sound unless it stops the raider. */
  private damageEnemy(enemy: EnemyState, amount: number, quiet = false): void {
    if (enemy.hp <= 0 || enemy.burrowed || amount <= 0) return;
    enemy.hp -= amount;
    const killed = enemy.hp <= 0;
    if (!quiet) enemy.hitFlashTimer = 0.12;
    if (!quiet || killed) this.events.push({
      type: 'ENEMY_HIT',
      pos: { x: enemy.pos.x, y: enemy.pos.y },
      damage: Math.round(amount),
      killed,
      boss: enemy.isBoss,
    });
    if (killed) {
      if (enemy.isBoss) {
        this.bossOutcome = `${getEnemyName(enemy.kind)} stopped.`;
        this.bossFalling = BOSS_FALL_SECONDS;
      }
      this.stats.raidersStopped++;
    }
  }

  private queueHits(e: EnemyState, step: number): void {
    const hits = (e.kind === this.runRaider ? this.specialHits : isBossKind(e.kind) ? this.bossHits : this.nightHits).filter((h) => h.step === step);
    if (hits.length) this.hitQueues.set(e.id, { hits, wait: 0 });
  }

  /** Raiders stop for a beat on each tile where something hits them, so every hit can be read. */
  private updateHits(dt: number): void {
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.hitFlashTimer > 0) e.hitFlashTimer -= dt;
      const queue = this.hitQueues.get(e.id);
      if (queue) {
        if (queue.wait <= 0) {
          const { kind } = queue.hits[0];
          if (kind !== 'thorn') this.launchHit(e, queue.hits[0]);
          // Light burns as they walk. Everything else stops them for a beat.
          queue.wait = kind === 'light' ? 0 : HIT_BEAT;
        }
        queue.wait -= dt;
        if (queue.wait <= 0) {
          const hit = queue.hits[0];
          this.damageEnemy(e, hit.damage, hit.kind === 'light');
          this.events.push({
            type: 'FLOATING_TEXT', pos: { x: e.pos.x, y: e.pos.y }, text: `${hit.damage}`,
            color: hit.kind === 'thorn' ? '#C4574F' : hit.kind === 'light' ? '#E8701C' : hit.half ? '#B9A58C' : hit.kind === 'acorn' ? '#F2C08A' : '#F7D65A',
          });
          queue.hits = queue.hits.slice(1);
          if (e.hp <= 0) {
            this.hitQueues.delete(e.id);
            this.enemies.splice(i, 1);
            continue;
          }
          if (!queue.hits.length) this.hitQueues.delete(e.id);
        }
        continue;
      }
      const wp = e.path[e.pathIndex];
      if (!wp) {
        const damage = getEnemyFireDamage(e.kind);
        this.fireHp = Math.max(0, this.fireHp - damage);
        this.fireDamageTonight += damage;
        this.breaches.push({
          kind: e.kind, damage, path: e.path.map((p) => ({ ...p })),
          healthLeft: Math.max(0, e.hp / e.maxHp),
        });
        if (e.isBoss) this.bossOutcome = `${getEnemyName(e.kind)} reached the fire.`;
        this.events.push({ type: 'FIRE_DAMAGED', hp: this.fireHp, maxHp: this.fireMaxHp, pos: { ...this.firePos } });
        this.events.push({ type: 'CAMERA_SHAKE', intensity: 0.3, duration: 0.25 });
        this.enemies.splice(i, 1);
        continue;
      }
      const dx = wp.x - e.pos.x;
      const dy = wp.y - e.pos.y;
      const dist = Math.hypot(dx, dy);
      const stepDist = WALK_SPEED[e.kind] * dt;
      if (dist > 1e-4) e.facingAngle = Math.atan2(dx, dy);
      if (dist <= stepDist) {
        e.pos.x = wp.x;
        e.pos.y = wp.y;
        if (e.burrowed) e.burrowed = e.pathIndex < (e.surfaceIndex ?? 0);
        if (e.kind === 'root_brute') this.flatten(wp);
        this.queueHits(e, e.pathIndex);
        e.pathIndex++;
      } else {
        e.pos.x += (dx / dist) * stepDist;
        e.pos.y += (dy / dist) * stepDist;
      }
    }
  }

  private launchHit(e: EnemyState, hit: Hit): void {
    if (hit.kind === 'acorn') this.fireAcorn(hit.from, e);
    else this.events.push({ type: 'APIARY_STING', from: { ...hit.from }, to: { x: e.pos.x, y: e.pos.y }, kind: hit.kind === 'light' ? 'ember' : 'bee' });
  }

  private nightReport(): Pick<DawnReport, 'fireDamage' | 'damageByEnemyAndPath'> {
    const damageByEnemyAndPath = Array.from(
      this.breaches.reduce((map, breach) => {
        const key = breach.kind;
        const prev = map.get(key);
        if (prev) {
          prev.damage += breach.damage;
          prev.count += 1;
        } else {
          map.set(key, { kind: breach.kind, damage: breach.damage, count: 1 });
        }
        return map;
      }, new Map<string, { kind: EnemyKind; damage: number; count: number }>()).values(),
    );

    return {
      fireDamage: this.fireDamageTonight,
      damageByEnemyAndPath,
    };
  }

  private resolveDawn(): void {
    this.relightLanterns();
    this.rebuild();
    if (this.day >= RUN_MAX_DAYS) {
      this.phase = 'VICTORY';
      this.defenseSummary = this.bossOutcome || `Kept burning with ${this.fireHp}/${this.fireMaxHp} fire health.`;
      this.resultSummary = `Kept burning with ${this.fireHp}/${this.fireMaxHp} fire health.`;
      this.events.push({ type: 'GAME_VICTORY' });
      return;
    }

    const breakdown = this.nightReport();

    this.dawnReport = {
      dayCompleted: this.day,
      ...breakdown,
    };

    if (breakdown.fireDamage > 0) {
      const firstHit = breakdown.damageByEnemyAndPath[0];
      this.defenseSummary = `Lost ${breakdown.fireDamage} fire health${firstHit ? ` (${getEnemyName(firstHit.kind)})` : ''}.`;
    } else {
      this.defenseSummary = 'Fire safe.';
    }

    this.phase = 'DAWN_PHASE';
    this.events.push({ type: 'DAWN_CHIME', day: this.day });
  }

  /** Every boss that reached the Fire or was still walking. Says nothing if one had yet to arrive. */
  private describeBossHealthLeft(): string {
    const kind = this.wavePlan.bossKind;
    if (!kind || this.pendingSpawns.some((p) => p.kind === kind)) return '';
    const left = [
      ...this.breaches.filter((b) => b.kind === kind).map((b) => b.healthLeft),
      ...this.enemies.filter((e) => e.kind === kind && e.hp > 0).map((e) => e.hp / e.maxHp),
    ].sort((a, b) => a - b).map((share) => `${Math.ceil(share * 100)}%`);
    if (!left.length) return '';
    if (left.length === 1) return `${getEnemyName(kind)}: ${left[0]} health left.`;
    return `${getEnemyName(kind)}s: ${left.join(' and ')} health left.`;
  }

  continueFromDawn(): boolean {
    if (this.phase !== 'DAWN_PHASE') return false;
    this.dawnReport = null;
    this.beginDay(this.day + 1);
    return true;
  }

  togglePause(): void {
    this.isPaused = !this.isPaused;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
  }

  setSpeedPreference(speed: 1 | 2): void {
    this.speedPreference = speed;
  }

  startGame(seed?: number): void {
    this.startNewRun(seed ?? this.seed);
  }

  restart(): void {
    this.startNewRun(this.seed);
  }

  returnToTitle(): void {
    this.phase = 'TITLE';
    this.hoverInfo = null;
    this.syncHandAndSelection();
  }

  drainEvents(): SimEvent[] {
    if (this.events.length === 0) return [];
    const out = this.events;
    this.events = [];
    return out;
  }

  getLightSources(): LightSource[] {
    return computeLightSources(this.grid);
  }

  getPreviewLinks(pos: GridPos, tileId: CardTileKind): NetworkPreview {
    const empty: NetworkPreview = { neighborPositions: [] };
    const active = this.activeCard;
    if (tileId !== 'lantern') return empty;
    if (!isInBounds(pos.x, pos.y)) return empty;
    if (active && !this.canPlaceCard(pos, active).valid) return empty;

    // Fast O(lights) check — avoids cloning all 144 tiles and running a full BFS per valid tile.
    const { neighborPositions } = previewPlacementLinks(this.grid, pos, 'lantern', RUN_LINK_RANGE);
    return {
      relayRadius: neighborPositions.length > 0 ? LANTERN_LIGHT_RADIUS : undefined,
      neighborPositions,
    };
  }

  /** Capture lightweight in-memory state before a DAY_PHASE move so Undo avoids replaying all past nights. */
  capturePlanningSnapshot(): PlanningSnapshot {
    const tiles: PlanningSnapshot['tiles'] = [];
    for (let y = 0; y < GRID_SIZE; y++) {
      const row = this.grid[y];
      for (let x = 0; x < GRID_SIZE; x++) {
        const t = row[x];
        tiles.push({
          tileId: t.tileId,
          placed: t.placed,
          isThorn: t.isThorn,
          isCliff: t.isCliff,
          elevation: t.elevation,
          relic: t.relic,
          baseLightRadius: t.baseLightRadius,
          currentLightRadius: t.currentLightRadius,
          isConnectedToFire: t.isConnectedToFire,
          linkedNeighbors: t.linkedNeighbors.map((p) => ({ x: p.x, y: p.y })),
          hp: t.hp,
          maxHp: t.maxHp,
          placedAtTime: t.placedAtTime,
        });
      }
    }
    return {
      day: this.day,
      fireHp: this.fireHp,
      fireMaxHp: this.fireMaxHp,
      playsLeft: this.playsLeft,
      pathLeft: this.pathLeft,
      liftsLeft: this.liftsLeft,
      selectedCardUid: this.selectedCardUid,
      selectedTilePos: this.selectedTilePos ? { ...this.selectedTilePos } : null,
      pathCard: this.pathCard ? { ...this.pathCard } : null,
      handCards: this.handCards.map((c) => ({ ...c })),
      dayQueue: this.dayQueue.map((c) => ({ ...c })),
      deck: this.deck.map((c) => ({ ...c })),
      discard: this.discard.map((c) => ({ ...c })),
      pathheads: this.pathheads.map((th) => ({
        ...th,
        tiles: th.tiles.map((p) => ({ x: p.x, y: p.y })),
      })),
      links: this.links.map((l) => ({
        ...l,
        from: { x: l.from.x, y: l.from.y },
        to: { x: l.to.x, y: l.to.y },
      })),
      wavePlan: {
        ...this.wavePlan,
        groups: this.wavePlan.groups.map((g) => ({ ...g })),
      },
      dawnReport: this.dawnReport ? { ...this.dawnReport } : null,
      breaches: this.breaches.map((b) => ({ ...b })),
      defenseSummary: this.defenseSummary,
      bossOutcome: this.bossOutcome,
      bossHealthLeft: this.bossHealthLeft,
      resultSummary: this.resultSummary,
      fireDamageTonight: this.fireDamageTonight,
      relicAwake: this.relicAwake,
      stats: { ...this.stats },
      rngState: this.rng.getState(),
      uidCounter: this.uidCounter,
      simTime: this.simTime,
      nightFactor: this.nightFactor,
      hitView: this.hitView,
      bestCoverage: { ...this.bestCoverage },
      tiles,
    };
  }

  /** Restore a DAY_PHASE snapshot in place (preserving grid identity and renderer caches). */
  restorePlanningSnapshot(snap: PlanningSnapshot): void {
    let idx = 0;
    for (let y = 0; y < GRID_SIZE; y++) {
      const row = this.grid[y];
      for (let x = 0; x < GRID_SIZE; x++) {
        const dst = row[x];
        const src = snap.tiles[idx++];
        dst.tileId = src.tileId;
        dst.placed = src.placed;
        dst.isThorn = src.isThorn;
        dst.isCliff = src.isCliff;
        dst.elevation = src.elevation;
        dst.relic = src.relic;
        dst.baseLightRadius = src.baseLightRadius;
        dst.currentLightRadius = src.currentLightRadius;
        dst.isConnectedToFire = src.isConnectedToFire;
        dst.linkedNeighbors = src.linkedNeighbors.map((p) => ({ x: p.x, y: p.y }));
        dst.hp = src.hp;
        dst.maxHp = src.maxHp;
        dst.placedAtTime = src.placedAtTime;
      }
    }
    this.phase = 'DAY_PHASE';
    this.day = snap.day;
    this.fireHp = snap.fireHp;
    this.fireMaxHp = snap.fireMaxHp;
    this.playsLeft = snap.playsLeft;
    this.pathLeft = snap.pathLeft;
    this.liftsLeft = snap.liftsLeft;
    this.selectedCardUid = snap.selectedCardUid;
    this.selectedTilePos = snap.selectedTilePos ? { ...snap.selectedTilePos } : null;
    this.pathCard = snap.pathCard ? { ...snap.pathCard } : null;
    this.handCards = snap.handCards.map((c) => ({ ...c }));
    this.dayQueue = snap.dayQueue.map((c) => ({ ...c }));
    this.deck = snap.deck.map((c) => ({ ...c }));
    this.discard = snap.discard.map((c) => ({ ...c }));
    this.pathheads = snap.pathheads.map((th) => ({
      ...th,
      tiles: th.tiles.map((p) => ({ x: p.x, y: p.y })),
    }));
    this.links = snap.links.map((l) => ({
      ...l,
      from: { x: l.from.x, y: l.from.y },
      to: { x: l.to.x, y: l.to.y },
    }));
    this.wavePlan = {
      ...snap.wavePlan,
      groups: snap.wavePlan.groups.map((g) => ({ ...g })),
    };
    this.dawnReport = snap.dawnReport ? { ...snap.dawnReport } : null;
    this.breaches = snap.breaches.map((b) => ({ ...b }));
    this.defenseSummary = snap.defenseSummary;
    this.bossOutcome = snap.bossOutcome;
    this.bossHealthLeft = snap.bossHealthLeft;
    this.resultSummary = snap.resultSummary;
    this.fireDamageTonight = snap.fireDamageTonight;
    this.enemies = [];
    this.projectiles = [];
    this.pendingSpawns = [];
    this.enemySteppedPaths.clear();
    this.combatAccumulator = 0;
    this.nightElapsed = 0;
    this.firstEnemyShown = false;
    this.relicAwake = snap.relicAwake;
    this.stats = { ...snap.stats };
    this.rng.setState(snap.rngState);
    this.uidCounter = snap.uidCounter;
    this.simTime = snap.simTime;
    this.nightFactor = 0;
    this.hitView = snap.hitView;
    this.bestCoverage = { ...snap.bestCoverage };
    this.hoveredTile = null;
    this.events.length = 0;
    this.syncHandAndSelection();
    this.updateHoverInfo();
  }

  selectCard(uid: string | null): void {
    if (this.phase !== 'DAY_PHASE') return;
    if (uid === null) {
      this.syncHandAndSelection();
      return;
    }
    const found = this.findSelectableCard(uid);
    if (!found) return;
    this.selectedCardUid = found.uid;
    this.syncHandAndSelection();
  }

  selectTile(pos: GridPos | null): void {
    this.selectedTilePos = pos;
  }

  handleTileLeftClick(pos: GridPos): boolean {
    if (this.phase !== 'DAY_PHASE' || !isInBounds(pos.x, pos.y)) return false;

    if (this.canLiftPath(pos)) return this.liftPath();
    if (this.activeCard && this.placeActiveCardAt(pos)) return true;
    this.selectTile(pos);
    return false;
  }

  canLiftPath(pos: GridPos): boolean {
    const tiles = this.pathheads[0]?.tiles;
    return this.phase === 'DAY_PHASE' && this.liftsLeft > 0 && !!tiles && tiles.length > MIN_PATH && sameTile(pos, tiles[0]);
  }

  /** Pick up the end of the path. The tile goes back to today's supply, or grows into thorns on Thorn Trail. */
  private liftPath(): boolean {
    const th = this.pathheads[0];
    const [tip, ...rest] = th.tiles;
    this.clearPlacedTile(this.grid[tip.y][tip.x]);
    this.pathheads = [{ ...th, tiles: rest }];
    this.liftsLeft--;
    if (this.modifier === 'thorn') {
      const t = this.grid[tip.y][tip.x];
      if (t.terrain !== 'creek' && !t.isCliff) t.isThorn = true;
    } else {
      this.pathLeft++;
      this.pathCard ??= this.makeCard('path');
    }
    if (this.pathCard) this.selectedCardUid = this.pathCard.uid;
    this.recomputePathheadStats();
    this.recomputePathNetwork(false);
    this.wavePlan = this.buildWavePlan(this.day);
    this.syncHandAndSelection();
    return true;
  }

  /** Every Acorn Tower and Beehive on the map. */
  private getBuildingKinds(): PlacedBuilding[] {
    return this.grid.flat().flatMap((t): PlacedBuilding[] => {
      const kind = t.tileId === 'acorn_tower' ? 'acorn' : t.tileId === 'beehive' ? 'hive' : null;
      return kind ? [{ pos: t.gridPos, kind }] : [];
    });
  }

  private takenReason(tile: TileNode, pos: GridPos): string {
    if (tile.relic) return RELICS[tile.relic].name;
    if (tile.tileId !== 'meadow') return TILE_SPECS[tile.tileId].name;
    if (this.isPathTile(pos)) return TILE_SPECS.path.name;
    return 'Already taken';
  }

  private relicHint(relic: Relic): string {
    const { name, text } = RELICS[relic];
    return this.relicAwake && this.relicAwake !== relic ? `${name}: stays asleep` : `${name}: ${text}`;
  }

  /** Tonight as the board stands, or as it would be with `card` placed at `pos`. */
  previewHits(pos?: GridPos, card?: Card, day = this.day): HitPlan {
    let path = this.pathheads[0].tiles;
    const buildings = this.getBuildingKinds();
    let glow = 0;
    if (pos && card?.kind === 'path') {
      if (this.getPathPlacement(pos)) path = this.getProposedPathheads(pos)[0].tiles;
    } else if (pos && card && card.kind !== 'path') {
      glow = TILE_SPECS[card.tileId].baseLightRadius;
      if (card.kind !== 'lantern') buildings.push({ pos, kind: card.kind });
    }
    const extra = pos && glow > 0 ? { pos, r: glow, lantern: card?.kind === 'lantern' } : undefined;
    const stagLit = this.stagLight(path, extra), brute = bruteWalk(path, this.firePos, this.lightList(extra));
    const lit = (p: GridPos) => (!!pos && glow > 0 && gridDist(p, pos) <= glow) || this.isLitForPlanning(p);
    // Light from this card may wake a relic, and that counts tonight
    const relic = this.relicAwake ?? (pos && glow > 0 ? this.relicInReach(pos, glow) : null);
    return buildPlan(path, buildings, lit, getWave(day, this.runRaider, this.modifier, this.bosses), this.runRaider, this.groundAt, this.modifier, relic, stagLit, brute);
  }

  /** Tonight's light as the Pale Stag finds it, with one more light if a card is being tried out. */
  private stagLight(path: readonly GridPos[], extra?: Light): (p: GridPos) => boolean {
    return litForStag(path, this.lightList(extra));
  }

  private lightList(extra?: Light): Light[] {
    const lights = this.grid.flat().filter((t) => t.isConnectedToFire && t.baseLightRadius > 0)
      .map((t): Light => ({ pos: t.gridPos, r: t.baseLightRadius, lantern: t.tileId === 'lantern' }));
    return extra ? [...lights, extra] : lights;
  }

  /** The boss coming tomorrow or tonight, if any (null while planning earlier waves). */
  private get activeBoss() {
    return this.phase === 'DAY_PHASE' ? upcomingBoss(this.day, this.bosses) : null;
  }

  /** Whether a card is currently being hovered onto a legal spot. */
  private get hoveringValid(): { pos: GridPos; card: Card } | null {
    const pos = this.hoveredTile, card = this.activeCard;
    return pos && card && this.canPlaceCard(pos, card).valid ? { pos, card } : null;
  }

  /** The path as it stands, or with the hovered path card added. */
  private previewPath(): GridPos[] {
    const trying = this.hoveringValid;
    return trying?.card.kind === 'path' ? this.getProposedPathheads(trying.pos)[0].tiles : this.pathheads[0].tiles;
  }

  /** Lanterns that will go out when a light-snuffing boss arrives, including a hovered Lantern. */
  private snuffedLanterns(): GridPos[] {
    const trying = this.hoveringValid;
    const path = this.previewPath();
    const lanterns = this.grid.flat().filter((t) => t.tileId === 'lantern').map((t) => t.gridPos);
    if (trying?.card.kind === 'lantern') lanterns.push(trying.pos);
    return lanterns.filter((p) => isSnuffed(p, path)).map((p) => ({ ...p }));
  }

  /** Path tiles in the dark for tonight's light-snuffing boss that a Lantern here would light. */
  getBossLanternScore(pos: GridPos): number {
    const boss = this.activeBoss;
    if (!boss || boss.alert !== 'tonight' || !BOSS_SPECS[boss.kind].dimsLights || isSnuffed(pos, this.pathheads[0]?.tiles ?? [])) return 0;
    const path = this.pathheads[0].tiles;
    const lit = this.stagLight(path);
    return path.filter((p) => gridDist(p, pos) <= LANTERN_LIGHT_RADIUS && !lit(p)).length;
  }

  /** On a light-snuffing boss's own day, Lantern green highlights favor spots that stay lit. */
  get planningForBossLights(): boolean {
    const boss = this.activeBoss;
    return !!boss && boss.alert === 'tonight' && BOSS_SPECS[boss.kind].dimsLights && this.snuffedLanterns().length > 0;
  }

  /** Lights to dim when inspecting a light-snuffing boss on the map. */
  getDimmedLights(includeUpcoming = false): GridPos[] {
    const boss = this.activeBoss;
    if (!boss || !BOSS_SPECS[boss.kind].dimsLights || !this.pathheads[0]) return [];
    if (!includeUpcoming && boss.alert !== 'tonight') return [];
    return this.snuffedLanterns();
  }

  /** How much more damage tonight's board still needs against a boss on `night`. */
  private bossShort(kind: BossEnemyKind, night: number, pos?: GridPos, card?: Card): number {
    const fall = this.previewHits(pos, card, night).falls.find((f) => f.kind === kind);
    return fall ? damageShort(fall) : 0;
  }

  /** Generic board preview for the upcoming boss: empty until tomorrow, full marks only on its day. */
  getBossPreview(): BossPreview | null {
    const boss = this.activeBoss;
    if (!boss || !this.pathheads[0]) return null;
    if (boss.alert === 'tomorrow') {
      return { kind: boss.kind, night: boss.night, alert: 'tomorrow', affected: [], route: [], entryLabel: null };
    }
    if (boss.kind === 'pale_stag') {
      return {
        kind: boss.kind,
        night: boss.night,
        alert: 'tonight',
        affected: this.snuffedLanterns().map((pos) => ({ pos, text: 'Out tonight' })),
        route: [],
        entryLabel: null,
      };
    }
    const line = bruteLine(this.previewPath(), this.firePos);
    const trying = this.hoveringValid;
    const short = trying ? this.bossShort(boss.kind, boss.night, trying.pos, trying.card) : this.bossShort(boss.kind, boss.night);
    const affected = line
      .filter((p) => ['lantern', 'acorn_tower', 'beehive'].includes(this.grid[p.y][p.x].tileId) || (!!trying && trying.card.kind !== 'path' && sameTile(p, trying.pos)))
      .map((pos) => ({ pos, text: 'Flattened' }));
    return {
      kind: boss.kind,
      night: boss.night,
      alert: 'tonight',
      affected,
      route: line,
      entryLabel: { pos: line[0], text: `${getEnemyName(boss.kind)}: ${short ? `needs ${short} more` : 'stopped'}` },
    };
  }

  /** Short hover warnings for a boss coming tomorrow or tonight (silent on earlier days). */
  private bossPlacementHints(pos: GridPos, card: Card): string[] {
    const boss = this.activeBoss;
    if (!boss) return [];
    const hints: string[] = [];
    const name = getEnemyName(boss.kind);
    const when = boss.alert === 'tonight' ? 'tonight' : 'tomorrow';
    const path = this.pathheads[0].tiles;
    if (boss.kind === 'pale_stag') {
      if (card.kind === 'lantern') {
        if (isSnuffed(pos, path)) hints.push(`Out ${when} (${name}): too close to path`);
        else if (boss.alert === 'tonight') {
          const kept = this.getBossLanternScore(pos);
          if (kept) hints.push(`Stays lit for ${name}: ${kept} path ${kept === 1 ? 'tile' : 'tiles'}`);
        }
      } else if (card.kind === 'path') {
        const lost = this.grid.flat().filter((t) => t.tileId === 'lantern' && !isSnuffed(t.gridPos, path) && gridDist(t.gridPos, pos) <= SNUFF_REACH).length;
        if (lost) hints.push(`${name} puts out ${lost === 1 ? 'a Lantern' : `${lost} Lanterns`} here ${when}`);
      }
    } else if (boss.kind === 'root_brute') {
      const line = bruteLine(card.kind === 'path' ? this.getProposedPathheads(pos)[0].tiles : path, this.firePos);
      if (card.kind !== 'path' && line.some((p) => sameTile(p, pos))) hints.push(`${name} flattens this ${when}`);
      // On the boss's own day, tonight's raider diff already reports the damage change.
      if (boss.alert === 'tomorrow') {
        const was = this.bossShort(boss.kind, boss.night), now = this.bossShort(boss.kind, boss.night, pos, card);
        if (was !== now) hints.push(now ? `${name} tomorrow: needs ${now} more` : `Stops ${name} tomorrow`);
      }
    }
    return hints;
  }

  /** The Root Brute steps on a building or Lantern. It stands again at dawn. */
  private flatten(pos: GridPos): void {
    const tile = this.grid[pos.y][pos.x];
    if (tile.tileId !== 'lantern' && tile.tileId !== 'acorn_tower' && tile.tileId !== 'beehive') return;
    const { tileId, placed, hp, maxHp, baseLightRadius } = tile;
    this.flattened.push({ tile, was: { tileId, placed, hp, maxHp, baseLightRadius } });
    this.clearPlacedTile(tile);
    this.events.push({ type: 'FLATTENED', pos: { ...pos } });
  }

  private rebuild(): void {
    for (const { tile, was } of this.flattened) Object.assign(tile, was);
    this.flattened = [];
  }

  /** Lanterns next to the path go out until dawn. */
  private snuffLanterns(): void {
    const path = this.pathheads[0].tiles;
    for (const t of this.grid.flat()) {
      if (t.tileId !== 'lantern' || !t.baseLightRadius || !isSnuffed(t.gridPos, path)) continue;
      t.baseLightRadius = 0;
      this.events.push({ type: 'LANTERN_OUT', pos: { ...t.gridPos } });
    }
  }

  private relightLanterns(): void {
    for (const t of this.grid.flat()) if (t.tileId === 'lantern') t.baseLightRadius = TILE_SPECS.lantern.baseLightRadius;
  }

  /** The relic that light from `pos` would wake. */
  private relicInReach(pos: GridPos, glow: number): Relic | null {
    return this.relicAwake ? null : this.grid.flat().find((t) => t.relic && gridDist(t.gridPos, pos) <= glow)?.relic ?? null;
  }

  /** What a card does here that the raiders' row can't show, above all when it does nothing. */
  private placementHints(pos: GridPos, card: Card, before: HitPlan, after: HitPlan): string[] {
    const hints = this.bossPlacementHints(pos, card);
    const path = this.pathheads[0].tiles;
    const hitsBy = (plan: HitPlan, at: GridPos) => [...plan.hits, ...plan.special.hits, ...(plan.boss?.hits ?? [])].some((h) => h.hits.some((x) => sameTile(x.from, at)));
    if (card.kind === 'path') {
      const { length } = path;
      if (this.relicAwake === 'root' && length === GLOWROOT.path) hints.push(`Path over ${GLOWROOT.path} tiles: ${RELICS.root.name} turns off`);
      return hints;
    }
    const glow = TILE_SPECS[card.tileId].baseLightRadius;
    const woken = this.relicInReach(pos, glow);
    if (woken) hints.push(`Wakes ${RELICS[woken].name}: ${RELICS[woken].text}`);
    if (card.kind !== 'lantern') {
      if (!hitsBy(after, pos)) hints.push(`Won’t ${card.kind === 'hive' ? 'sting' : 'hit'}: ${{ far: 'path too far', dark: 'path is dark', light: 'path is lit' }[this.whyIdle({ pos, kind: card.kind })]}`);
    } else {
      const fresh = this.grid.flat().filter((t) => gridDist(t.gridPos, pos) <= glow && !this.isLitForPlanning(t.gridPos));
      const onPath = fresh.filter((t) => this.isPathTile(t.gridPos)).length;
      const spots = fresh.filter((t) => this.isEmptyBuildable(t.gridPos) && !t.isThorn && !t.relic && !sameTile(t.gridPos, pos)).length;
      const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
      if (onPath) hints.push(`Lights ${count(onPath, 'path tile', 'path tiles')}`);
      else if (spots) hints.push(`Lights ${count(spots, 'build spot', 'build spots')}`);
      else if (!woken) hints.push('Lights nothing new');
    }
    // On Night Bees any new light can put a Beehive out of work
    const stopped = this.getBuildingKinds().filter((b) => b.kind === 'hive' && hitsBy(before, b.pos) && !hitsBy(after, b.pos)).length;
    if (stopped) hints.push(stopped === 1 ? 'A Beehive stops stinging: its path is lit' : `${stopped} Beehives stop stinging: their path is lit`);
    return hints;
  }

  /** Why a building that hits nobody can't. */
  private whyIdle({ pos, kind }: PlacedBuilding): IdleReason {
    const reach = buildingReach(kind, this.groundAt(pos) === 'high');
    if (!this.pathheads[0].tiles.some((p) => gridDist(p, pos) <= reach + 0.04)) return 'far';
    return this.modifier === 'bees' && kind === 'hive' ? 'light' : 'dark';
  }

  /** Buildings with no one to hit, out of the raiders that came. */
  private idleBuildings(): LookBack['idle'] {
    const { falls, hits, special, boss } = this.hitPlan;
    const came = [...(falls.some((f) => f.kind !== special.kind) ? hits : []), ...(falls.some((f) => f.kind === special.kind) ? special.hits : []), ...(boss?.hits ?? [])];
    return this.getBuildingKinds().filter((b) => !came.some((h) => h.hits.some((x) => sameTile(x.from, b.pos))))
      .map((b) => ({ pos: b.pos, why: this.whyIdle(b) }));
  }

  /** What happened to this kind of raider last night. The night always goes the way its forecast said. */
  lookBack(kind: EnemyKind): LookBack | null {
    const fall = this.hitPlan?.falls.find((f) => f.kind === kind);
    if (!fall || (this.phase !== 'DAWN_PHASE' && this.phase !== 'GAME_OVER')) return null;
    const hits = hitsOn(this.hitPlan, kind).hits
      .filter((h) => fall.step === null || h.hits[0].step <= fall.step);
    return { hits, stopped: fall.at, short: damageShort(fall), idle: this.idleBuildings() };
  }

  /** Asking for the same raider again puts the marks away. */
  setHitView(view: HitChoice): void {
    this.hitView = this.hitView === view ? 'none' : view;
  }

  /** Moles matter on the map once they raid, or when the player asks about them. */
  private get showsMoles(): boolean {
    return this.phase === 'DAY_PHASE' && this.runRaider === 'mole'
      && (this.hitView === 'special' || this.hitPlan.falls.some((f) => f.kind === 'mole'));
  }

  setHoveredTile(pos: GridPos | null): void {
    this.hoveredTile = pos ? { x: pos.x, y: pos.y } : null;
    this.updateHoverInfo();
  }

  private landmarkHints(pos: GridPos): string[] {
    const hints: string[] = [];
    const tile = this.grid[pos.y]?.[pos.x];
    if (tile?.relic && !this.relicAwake) {
      hints.push(`${RELICS[tile.relic].name}: ${RELICS[tile.relic].short}`);
    }
    if (this.getMoleSurfaceTiles().some((p) => sameTile(p, pos))) {
      hints.push('Moles pop up here');
    }
    const { bossKind, groups } = this.wavePlan;
    const bossStartsHere = !!bossKind && BOSS_SPECS[bossKind].startsAtPathHead && groups.some((g) => g.enemyCounts[bossKind]);
    if (this.pathheads.some((th) => th.tiles[0] && sameTile(th.tiles[0], pos)) && (this.day === 1 || bossStartsHere)) {
      hints.push(bossStartsHere ? 'Boss starts here' : 'Raiders start here');
    }
    return hints;
  }

  private updateHoverInfo(): void {
    this.hoverInfo = null;
    if (this.phase !== 'DAY_PHASE' || !this.pathheads[0]) return;
    this.placedHits = this.hitPlan = this.previewHits();
    const pos = this.hoveredTile;
    if (!pos || !isInBounds(pos.x, pos.y)) return;
    const active = this.activeCard;
    const hints: string[] = this.landmarkHints(pos);
    if (this.canLiftPath(pos)) {
      const liftHint = this.modifier === 'thorn' ? 'Turn path end to thorns (tile lost)' : 'Take path tile back';
      const restoresRoot = this.relicAwake === 'root' && this.pathheads[0].tiles.length === GLOWROOT.path + 1;
      this.hoverInfo = { pos: { ...pos }, valid: true, hints: [restoresRoot ? `${liftHint} · Turns ${RELICS.root.name} back on` : liftHint, ...hints] };
      return;
    }
    if (!active) {
      this.hoverInfo = { pos: { ...pos }, valid: false, hints };
      return;
    }
    const check = this.canPlaceCard(pos, active);
    if (check.valid) {
      const before = this.hitPlan;
      const after = this.previewHits(pos, active);
      this.hitPlan = after;
      const same = after.damage === before.damage && after.special.damage === before.special.damage && after.boss?.damage === before.boss?.damage;
      if (same && active.kind === 'path' && this.getBuildingKinds().length) hints.push('No new hits');
      hints.push(...this.placementHints(pos, active, before, after));
      if (!same) {
        // Say what changes tonight, raider by raider
        const news = after.falls.flatMap((f) => {
          const was = before.falls.find((b) => b.kind === f.kind);
          const name = getEnemyName(f.kind);
          if (!was || (damageShort(was) === damageShort(f))) return [];
          return damageShort(f) ? [`${name}: needs ${damageShort(f)} more`] : [`Stops ${name}`];
        });
        const up = after.damage > before.damage || after.special.damage > before.special.damage || (after.boss?.damage ?? 0) > (before.boss?.damage ?? 0);
        const down = after.damage < before.damage || after.special.damage < before.special.damage || (after.boss?.damage ?? 0) < (before.boss?.damage ?? 0);
        const fallback = up && down ? 'Damage shifts' : down ? 'Less damage' : 'More damage';
        hints.push(...(news.length ? news : [fallback]));
      }
      if (active.kind === 'path') {
        if (this.groundAt(pos) === 'thorn') hints.unshift(`Thorns: −${THORN_DAMAGE} (even in the dark)`);
        else if (this.groundAt(pos) === 'high') hints.unshift(`High ground: +${CLIMB_REACH} reach here`);
      } else if (active.kind !== 'lantern' && this.groundAt(pos) === 'high') hints.unshift(`High ground: +${HIGH_REACH} reach`);
      if (active.kind === 'path' && !this.getValidHeadExtensions(pos).some((p) => !sameTile(p, pos))) hints.push('Dead end');
    }
    this.hoverInfo = { pos: { ...pos }, valid: check.valid, reason: check.reason, hints };
  }

  /** Where Moles come up on the path; empty unless the run raider is the Mole. */
  /** `always`: where they would come up, even on a day when none are about to get through. */
  getMoleSurfaceTiles(always = false): GridPos[] {
    if (!always && !this.showsMoles) return [];
    const seen = new Map<string, GridPos>();
    for (const th of this.pathheads) {
      const tile = th.tiles[this.getMoleSurfaceIndex(th.tiles.length)];
      seen.set(tileKey(tile.x, tile.y), { ...tile });
    }
    return [...seen.values()];
  }

  getRunSnapshot(): Snapshot {
    const active = this.activeCard;
    const unplaceable = this.isActiveCardUnplaceable();

    return {
      modifier: this.modifier,
      bosses: this.bosses,
      relicAwake: this.relicAwake,
      relics: this.grid.flat().flatMap((t) => t.relic ? [{ kind: t.relic, pos: { ...t.gridPos } }] : []),
      pathLeft: this.pathLeft,
      liftsLeft: this.liftsLeft,
      hitPlan: this.hitPlan,
      placedHits: this.placedHits ?? this.hitPlan,
      hitView: this.hitView,
      phase: this.phase,
      day: this.day,
      maxDays: RUN_MAX_DAYS,
      seed: this.seed,
      mapArchetype: this.mapArchetype,
      fireHp: this.fireHp,
      fireMaxHp: this.fireMaxHp,
      activeCard: active,
      pathCard: this.pathCard ? { ...this.pathCard } : null,
      handCards: this.handCards.map((c) => ({ ...c })),
      selectedCardUid: this.selectedCardUid,
      playsLeft: this.playsLeft,
      runRaider: this.runRaider,
      activeCardUnplaceable: unplaceable,
      pathheads: this.pathheads.map((th) => ({
        ...th,
        tiles: th.tiles.map((p) => ({ ...p })),
      })),
      dawnReport: this.dawnReport ? { ...this.dawnReport } : null,
      hitNobody: this.phase === 'DAWN_PHASE' || this.phase === 'GAME_OVER' ? this.idleBuildings().length : 0,
      defenseSummary: this.defenseSummary,
      bossOutcome: this.bossOutcome,
      bossHealthLeft: this.bossHealthLeft,
      activeBossHp: (() => {
        const b = this.enemies.find((e) => e.isBoss && e.hp > 0);
        return b ? { kind: b.kind as BossEnemyKind, hp: Math.max(0, Math.round(b.hp)), maxHp: Math.max(1, Math.round(b.maxHp)) } : null;
      })(),
      wavePlan: this.wavePlan,
      enemiesRemaining: this.getRemainingThreats(),
      enemiesTotal: this.enemiesTotal,
      speedPreference: this.speedPreference,
      isPaused: this.isPaused,
      muted: this.muted,
      hoverInfo: this.hoverInfo ? { ...this.hoverInfo, hints: [...this.hoverInfo.hints] } : null,
      stats: { ...this.stats },
      resultSummary: this.resultSummary,
    };
  }
}
