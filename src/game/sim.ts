import {
  CARDINAL_DIRS, COMBAT_STEP_SECONDS, ENEMY_SPECS, GRID_SIZE, HIGH_GROUND_ELEVATION, HILL_TOP, LANTERN_LIGHT_RADIUS, NEIGHBOR_8_DIRS, TILE_SPECS, gridDist, isInBounds, sameTile, tileKey, LANDMARK_SPECS,
} from './constants';
import { createRng, generateMap } from './mapGen';
import {
  computeLightSources, isPointLit, isTileLitByPosition, previewPlacementLinks, recomputeNetwork, linkId,
} from './network';
import {
  RUN_MIDBOSS_DAY, RUN_MIDBOSS_HEAL, RUN_TWIN_BOSS_HP_SCALE, getEnemyHpScale, getEnemyName, getEnemyFireDamage, getEnemyBlurb, RUN_LANTERN_HP_MULT, RUN_CARD_SPECS, RUN_ENEMY_HP_MULT, RUN_ENEMY_SPEED_MULT, RUN_FIRST_ENEMY_ARRIVAL, RUN_HAND_SIZE, RUN_INTRO_WEASEL_INTERVAL, RUN_LOOP_PATCH_BONUS, RUN_MAX_DAYS, RUN_PATCH_BASE_YIELD, RUN_PATCH_CREEK_BONUS, RUN_PLAYS_PER_DAY, RUN_POCKET_COST, RUN_STARTING_BERRIES, RUN_STARTING_FIRE_HP, RUN_TARGET_RANGE_EPS, RUN_LINK_RANGE, getCardBerryCost, getExtraPlayCost, getSkipCost, getTowerRange, isWithinTowerRange, rollBossArc, flipFor, rollRunRaider,
} from './rules';
import type {
  BossArcId, BossForecast, Breach, Card, CardKind, DawnReport, HitChoice, HoverInfo, NetworkPreview, Snapshot, PathheadState, RunRaiderKind,
} from './runTypes';
import type {
  BossEnemyKind,
  CardTileKind,
  EdgeSide,
  EnemyKind,
  EnemyState,
  GamePhase,
  GridPos,
  HudSnapshot,
  LandmarkNode,
  LightSource,
  MapArchetype,
  Projectile,
  SimEvent,
  SpawnGroupPlan,
  SquadState,
  LightLink,
  TileCard,
  TileNode,
  WavePlan,
} from './types';
import type { DioramaSim } from '../render/DioramaEngine';

import {
  WEAVE_CLIMB_REACH, WEAVE_DECK, type WeaveFlip, WEAVE_LIFTS_PER_DAY, WEAVE_MIN_PATH, WEAVE_PATH_PER_DAY, WEAVE_BRAMBLE_DAMAGE, WEAVE_PATCHES, buildPlan, moleTunnel, weaveMap, weaveShort, type WeaveGround, planHits, weaveWave, type PlacedBuilding, type WeaveHit, type WeavePlan,
} from './weave';

interface PendingSpawn {
  time: number;
  kind: EnemyKind;
  pathheadIndex: number; // for ground raiders
  edge: EdgeSide;
  spawnPos: GridPos;
  path: GridPos[];
}

const HIT_BEAT = 0.2;
const WEAVE_WALK_SPEED: Record<string, number> = { weasel: 2.4, stoat: 2.0, boar: 1.7, mole: 1.9, briarback_boss: 1.4, brute_boss: 1.3 };
const ENEMY_RADIUS_EPS = RUN_TARGET_RANGE_EPS;

function countCorners(tiles: GridPos[]): number {
  let corners = 0;
  for (let i = 1; i < tiles.length - 1; i++) {
    const prev = tiles[i - 1];
    const curr = tiles[i];
    const next = tiles[i + 1];
    const dx1 = Math.sign(curr.x - prev.x);
    const dy1 = Math.sign(curr.y - prev.y);
    const dx2 = Math.sign(next.x - curr.x);
    const dy2 = Math.sign(next.y - curr.y);
    if (dx1 !== dx2 || dy1 !== dy2) {
      corners++;
    }
  }
  return corners;
}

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
    cost: getCardBerryCost(card),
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

export class Sim implements DioramaSim {
  // DioramaSim public fields
  phase: GamePhase = 'DAY_PHASE';
  day = 1;
  seed = 1;
  grid: TileNode[][] = [];
  landmarks: LandmarkNode[] = [];
  links: LightLink[] = [];
  squads: SquadState[] = [];
  enemies: EnemyState[] = [];
  projectiles: Projectile[] = [];
  wavePlan: WavePlan;
  simTime = 0;
  nightFactor = 0;
  timeScale = 1;
  selectedCardUid: string | null = null;
  selectedSquadId: string | null = null;
  selectedTilePos: GridPos | null = null;
  hoveredTile: GridPos | null = null;
  hand: TileCard[] = [];

  // Run state
  mapArchetype: MapArchetype = 'winding_creek';
  firePos: GridPos = { x: 5, y: 5 };
  fireHp = RUN_STARTING_FIRE_HP;
  fireMaxHp = RUN_STARTING_FIRE_HP;
  berries = RUN_STARTING_BERRIES;

  dayQueue: Card[] = [];
  pathCard: Card | null = null;
  handCards: Card[] = [];
  playsLeft = RUN_PLAYS_PER_DAY;
  playsMax = RUN_PLAYS_PER_DAY;
  extraPlaysToday = 0;
  bossArc: BossArcId = 'classic';
  runRaider: RunRaiderKind = 'boar';
  isEndless = false;
  queueTotal = 0;
  pocketCard: Card | null = null;
  deck: Card[] = [];
  discard: Card[] = [];
  skipsToday = 0;

  pathheads: PathheadState[] = [];
  dawnReport: DawnReport | null = null;
  loopCount = 0;
  selectedPathIndex: number | null = null;
  redrawingPath = false;
  breaches: Breach[] = [];
  raidedPatches: GridPos[] = [];
  lostLanterns: GridPos[] = [];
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
    loopsBuilt: 0,
    bridgesBuilt: 0,
    raidersStopped: 0,
    crowsStopped: 0,
    lanternsPutOut: 0,
  };

  /** Prototype switch: raiders darken the ground where they fall. */
  pathLeft = WEAVE_PATH_PER_DAY;
  liftsLeft = WEAVE_LIFTS_PER_DAY;
  /** Hits and falls for tonight, including whatever card is being hovered. */
  weavePlan: WeavePlan = { hits: [], falls: [], damage: 0, special: { kind: 'boar', hits: [], damage: 0 } };
  /** Tests can fix the special raider. Otherwise the map's seed picks it. */
  forceRaider: RunRaiderKind | null = null;
  /** The base rule this run changes. The map decides it, unless a test fixes it. */
  flip: WeaveFlip | null = null;
  forceFlip: WeaveFlip | 'none' | null = null;
  /** Whose hits the map marks show. null picks this run's special raider on nights it comes. */
  hitView: HitChoice = 'none';
  private nightHits: WeaveHit[] = [];
  private specialHits: WeaveHit[] = [];
  private hitQueues = new Map<string, { hits: WeaveHit[]; wait: number }>();

  // Internal state
  private rng = createRng(1);
  private firstEnemyShown = false;
  private lastCovered = new Map<string, GridPos>();
  private fireDamageTonight = 0;
  private uidCounter = 1;
  private events: SimEvent[] = [];
  private combatAccumulator = 0;
  private nightElapsed = 0;
  private pendingSpawns: PendingSpawn[] = [];
  private enemiesTotal = 0;
  private crowsKilledTonight = 0;
  private lanternsPutOutTonight = 0;
  private usedCausewayTiles = new Set<string>();
  private flarePendingRelights = new Map<string, number>();
  private flareRelightUsed = new Set<string>();
  private enemySteppedPaths = new Map<string, Set<string>>();
  private enemyPathheadMap = new Map<string, string>();
  private lanternAttackTargets = new Map<string, GridPos>();
  private bestCoverage = { key: '', best: 0 };

  constructor(seed = 1) {
    this.wavePlan = {
      day: 1,
      groups: [],
      totalEnemies: 0,
      flavorText: '',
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
      cost: getCardBerryCost({ kind }),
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

  get nextCard(): Card | null {
    if (this.phase !== 'DAY_PHASE') return null;
    const active = this.activeCard;
    return this.dayQueue.find((c) => c.uid !== active?.uid) ?? null;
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
    this.berries = 0;
    this.hitQueues.clear();
    this.squads = [];
    this.enemies = [];
    this.projectiles = [];
    this.links = [];
    this.dawnReport = null;
    this.pocketCard = null;
    this.dayQueue = [];
    this.pathCard = null;
    this.handCards = [];
    this.playsLeft = RUN_PLAYS_PER_DAY;
    this.playsMax = RUN_PLAYS_PER_DAY;
    this.extraPlaysToday = 0;
    this.bossArc = rollBossArc(this.seed);
    this.flip = this.forceFlip === 'none' ? null : this.forceFlip ?? flipFor(this.seed);
    this.runRaider = this.forceRaider ?? rollRunRaider(this.seed);
    this.isEndless = false;
    this.skipsToday = 0;
    this.hoveredTile = null;
    this.hoverInfo = null;
    this.resultSummary = '';
    this.defenseSummary = '';
    this.bossOutcome = '';
    this.bossHealthLeft = '';
    this.breaches = [];
    this.raidedPatches = [];
    this.lostLanterns = [];
    this.lastCovered.clear();
    this.fireDamageTonight = 0;
    this.firstEnemyShown = false;
    this.enemySteppedPaths.clear();
    this.enemyPathheadMap.clear();
    this.lanternAttackTargets.clear();
    this.crowsKilledTonight = 0;
    this.lanternsPutOutTonight = 0;
    this.usedCausewayTiles.clear();
    this.flarePendingRelights.clear();
    this.flareRelightUsed.clear();
    this.pendingSpawns = [];
    this.enemiesTotal = 0;
    this.nightElapsed = 0;
    this.loopCount = 0;
    this.stats = {
      bestPathLength: 0,
      loopsBuilt: 0,
      bridgesBuilt: 0,
      raidersStopped: 0,
      crowsStopped: 0,
      lanternsPutOut: 0,
    };

    // 1. Generate base map from mapGen for rich terrain (creeks, cliffs, high ground, landmarks, rich soil).
    const generated = generateMap(this.seed);
    this.grid = generated.grid;
    this.landmarks = [];
    for (const row of this.grid) for (const t of row) { t.landmarkId = undefined; t.isCauseway = false; }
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
          tile.tileId === 'berry_patch' ||
          tile.tileId === 'acorn_tower' ||
          tile.tileId === 'beehive'
        ) {
          tile.tileId = 'meadow';
          tile.hp = 0;
          tile.maxHp = 0;
          tile.baseLightRadius = 0;
          tile.currentLightRadius = 0;
          tile.isPutOut = false;
          tile.wasDamagedThisNight = false;
          if (tile.terrain === 'wilderness') {
            tile.placed = false;
          }
        }
      }
    }

    // 2. Build 2 opposite-ish Pathheads (each 2 contiguous tiles radiating from Fire).
    this.initPathheads();

    // 3. Ensure Fire is lit and place 1 starter Berry Patch on a valid lit empty dry tile next to Fire.
    // One path only.
    for (const extra of this.pathheads.splice(1)) {
      for (const t of extra.tiles) this.clearPlacedTile(this.grid[t.y][t.x]);
    }
    this.layGround();
    this.recomputePathNetwork(true);

    // 4. Build the starting deck.
    const starter = WEAVE_DECK.map((id) => this.makeCard(id));
    this.deck = this.shuffle(starter);
    this.discard = [];

    // 5. Start Day 1 queue & wave plan.
    this.beginDay(1);
  }

  groundAt = (p: GridPos): WeaveGround | null => {
    const t = this.grid[p.y]?.[p.x];
    return t?.isCliff ? 'high' : t?.isBramble ? 'bramble' : null;
  };

  /** Patches of high ground and brambles, clear of the Fire and the start of the path. */
  private layGround(): void {
    const rng = createRng((this.seed ^ 0x51a7c0de) >>> 0);
    const start = this.pathheads[0].tiles;
    const free = (p: GridPos) => isInBounds(p.x, p.y) && this.isEmptyBuildable(p) && !this.groundAt(p) && !this.isPathTile(p) &&
      gridDist(p, this.firePos) > 1.6 && gridDist(p, start[0]) > 1.1;
    const lay = (p: GridPos, kind: WeaveGround) => {
      const t = this.grid[p.y][p.x];
      if (kind === 'high') t.isCliff = true; else t.isBramble = true;
    };
    for (const kind of ['high', 'bramble'] as const) {
      const { patches, size } = WEAVE_PATCHES[weaveMap(this.seed)][kind];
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

  private initPathheads(): void {
    const canBePathStart = (pos: GridPos): boolean => {
      if (!isInBounds(pos.x, pos.y)) return false;
      const t = this.grid[pos.y][pos.x];
      if (t.isCliff || t.landmarkId || t.tileId === 'fire') return false;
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
        active: true,
        activatesOnDay: 1,
        sealed: false,
        corners: countCorners(th1Tiles),
      });
    }
    if (picked2) {
      const th2Tiles = picked2.tiles.map((p) => ({ ...p }));
      // Push dormant Pathhead #2 outward to 3 tiles when room permits so starter badges do not crowd the Fire.
      extendOutward(th2Tiles, this.pathheads[0]?.tiles ?? [], 2, true);
      for (const p of th2Tiles) applyStubTile(p);
      this.pathheads.push({
        id: 'th_2',
        tiles: th2Tiles,
        active: false,
        activatesOnDay: 4,
        sealed: false,
        corners: countCorners(th2Tiles),
      });
    }

    if (this.mapArchetype === 'third_path' && picked1 && picked2) {
      const usedTiles = this.pathheads.flatMap((th) => th.tiles);
      let picked3: Stub | undefined;
      let bestThirdScore = -Infinity;
      for (let i = 1; i < stubs.length; i++) {
        const cand = stubs[i];
        if (sameTile(cand.dir, picked1.dir) || sameTile(cand.dir, picked2.dir)) continue;
        if (cand.tiles.some((p) => usedTiles.some((q) => sameTile(p, q)))) continue;
        const opp1 = oppositeDirScore(picked1.tiles[0], cand.tiles[0], this.firePos);
        const opp2 = oppositeDirScore(picked2.tiles[0], cand.tiles[0], this.firePos);
        const pairScore = Math.min(opp1, opp2) * 5 + (opp1 + opp2) * 2 + cand.score;
        if (pairScore > bestThirdScore) {
          bestThirdScore = pairScore;
          picked3 = cand;
        }
      }
      if (picked3) {
        const th3Tiles = picked3.tiles.map((p) => ({ ...p }));
        extendOutward(th3Tiles, usedTiles, 2, true);
        for (const p of th3Tiles) applyStubTile(p);
        this.pathheads.push({
          id: 'th_3',
          tiles: th3Tiles,
          active: false,
          activatesOnDay: 7,
          sealed: false,
          corners: countCorners(th3Tiles),
        });
      }
    }

    this.recomputePathheadStats();
  }

  private placeStarterBerryPatch(): void {
    const candidates: GridPos[] = [];
    for (const d of NEIGHBOR_8_DIRS) {
      const x = this.firePos.x + d.x;
      const y = this.firePos.y + d.y;
      if (!isInBounds(x, y)) continue;
      const t = this.grid[y][x];
      if (
        t.terrain !== 'creek' &&
        !t.isCliff &&
        !t.landmarkId &&
        t.tileId === 'meadow' &&
        !this.isPathTile({ x, y }) &&
        isTileLitByPosition(this.grid, { x, y })
      ) {
        candidates.push({ x, y });
      }
    }
    // Prefer creek-adjacent for juicy synergy!
    candidates.sort((a, b) => {
      const aWater = this.isAdjacentToWater(a) ? 1 : 0;
      const bWater = this.isAdjacentToWater(b) ? 1 : 0;
      return bWater - aWater;
    });
    if (candidates.length > 0) {
      const p = candidates[0];
      const t = this.grid[p.y][p.x];
      t.tileId = 'berry_patch';
      t.placed = true;
      t.hp = TILE_SPECS.berry_patch.maxHp;
      t.maxHp = TILE_SPECS.berry_patch.maxHp;
      t.baseLightRadius = 0;
    }
  }

  private isPathTile(pos: GridPos): boolean {
    if (!isInBounds(pos.x, pos.y)) return false;
    const id = this.grid[pos.y][pos.x].tileId;
    if (id === 'path' || id === 'bridge') return true;
    return this.pathheads.some((th) => th.tiles.some((p) => sameTile(p, pos)));
  }

  private isAdjacentToWater(pos: GridPos): boolean {
    return CARDINAL_DIRS.some((d) => {
      const nx = pos.x + d.x;
      const ny = pos.y + d.y;
      if (!isInBounds(nx, ny)) return false;
      const t = this.grid[ny][nx];
      return t.terrain === 'creek' || t.tileId === 'bridge';
    });
  }

  private isAdjacentToPatch8(pos: GridPos): boolean {
    for (const d of NEIGHBOR_8_DIRS) {
      const nx = pos.x + d.x;
      const ny = pos.y + d.y;
      if (!isInBounds(nx, ny)) continue;
      if (this.grid[ny][nx].tileId === 'berry_patch') return true;
    }
    return false;
  }

  private isAdjacentToPathCorner8(pos: GridPos, pathheads = this.pathheads): boolean {
    const cornerKeys = new Set<string>();
    for (const th of pathheads) {
      for (let i = 1; i < th.tiles.length - 1; i++) {
        const prev = th.tiles[i - 1];
        const curr = th.tiles[i];
        const next = th.tiles[i + 1];
        const dx1 = Math.sign(curr.x - prev.x);
        const dy1 = Math.sign(curr.y - prev.y);
        const dx2 = Math.sign(next.x - curr.x);
        const dy2 = Math.sign(next.y - curr.y);
        if (dx1 !== dx2 || dy1 !== dy2) {
          cornerKeys.add(tileKey(curr.x, curr.y));
        }
      }
    }
    for (const d of NEIGHBOR_8_DIRS) {
      if (cornerKeys.has(tileKey(pos.x + d.x, pos.y + d.y))) return true;
    }
    return false;
  }

  private getBridgeCount(): number {
    let count = 0;
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        if (this.grid[y][x].tileId === 'bridge') count++;
      }
    }
    return count;
  }

  private getPutOutLanternCount(): number {
    let count = 0;
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        if (this.grid[y][x].tileId === 'lantern' && this.grid[y][x].isPutOut) count++;
      }
    }
    return count;
  }

  private recomputePathheadStats(): void {
    let bestLen = 0;
    for (const th of this.pathheads) {
      th.corners = countCorners(th.tiles);
      th.sealed = this.getValidHeadExtensions(th.tiles[0]).length === 0;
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
    if ((t.isCliff && this.flip !== 'goat') || t.landmarkId) return false;
    const vacant = removed && sameTile(pos, removed);
    if (!vacant && (
      t.tileId === 'fire' ||
      t.tileId === 'path' ||
      t.tileId === 'bridge' ||
      t.tileId === 'lantern' ||
      t.tileId === 'acorn_tower' ||
      t.tileId === 'beehive' ||
      t.tileId === 'berry_patch'
    )) {
      return false;
    }
    if (t.terrain === 'creek') {
      if (this.isAdjacentToBridge(pos, removed)) return false;
      if (!this.isBridgeableCreek(pos)) return false;
    }
    return !!vacant || !this.isPathTile(pos);
  }

  private allPathheadsSealed(): boolean {
    return this.pathheads.every((th) => th.sealed);
  }

  private findBranchSource(pos: GridPos, selected: number | null): { pathIndex: number; branchFrom: number } | null {
    for (let pathIndex = 0; pathIndex < this.pathheads.length; pathIndex++) {
      if (selected !== null && selected !== pathIndex) continue;
      const th = this.pathheads[pathIndex];
      for (let i = 0; i < th.tiles.length; i++) {
        const t = th.tiles[i];
        if (Math.abs(t.x - pos.x) + Math.abs(t.y - pos.y) === 1) {
          return { pathIndex, branchFrom: i };
        }
      }
    }
    return null;
  }

  private getRedrawPathIndices(): number[] {
    return this.pathheads.flatMap((th, index) => {
      if (th.tiles.length < 2) return [];
      const oldTip = th.tiles[0];
      const shared = this.pathheads.some((other) => other !== th && other.tiles.some((p) => sameTile(p, oldTip)));
      const canRedraw = !shared && this.getValidHeadExtensions(th.tiles[1], oldTip).some((p) => !sameTile(p, oldTip));
      return canRedraw ? [index] : [];
    });
  }

  selectPath(index: number | null, redraw = false): boolean {
    if (this.activeCard?.kind !== 'path') return false;
    if (index !== null && !this.pathheads[index]) return false;
    if (redraw && !this.getRedrawPathIndices().some((available) => index === null || index === available)) return false;
    this.cancelPlanningModes();
    this.selectedPathIndex = index;
    this.redrawingPath = redraw;
    this.updateHoverInfo();
    return true;
  }

  private getPathPlacement(
    pos: GridPos,
    useSelection = true,
  ): { pathIndex: number; removed?: GridPos; branchFrom?: number } | null {
    const redraw = useSelection && this.redrawingPath;
    const selected = useSelection ? this.selectedPathIndex : null;
    const candidates = redraw ? this.getRedrawPathIndices() : this.pathheads.map((_, i) => i);
    for (const pathIndex of candidates) {
      if (selected !== null && selected !== pathIndex) continue;
      const th = this.pathheads[pathIndex];
      const removed = redraw ? th.tiles[0] : undefined;
      if (removed && sameTile(pos, removed)) continue;
      const head = th.tiles[redraw ? 1 : 0];
      if (Math.abs(head.x - pos.x) + Math.abs(head.y - pos.y) !== 1) continue;
      if (this.isValidPathPlacementRaw(pos, removed)) return { pathIndex, removed };
    }
    return null;
  }

  private getProposedPathheads(
    pos: GridPos,
    placement: { pathIndex: number; removed?: GridPos; branchFrom?: number },
  ): PathheadState[] {
    const { pathIndex, removed, branchFrom } = placement;
    const proposed = [...this.pathheads];
    const source = proposed[pathIndex];
    const tiles = [{ ...pos }, ...source.tiles.slice(branchFrom ?? (removed ? 1 : 0))];
    const changed = { ...source, tiles, corners: countCorners(tiles) };
    if (branchFrom !== undefined) proposed.push({ ...changed, id: `branch_${proposed.length}` });
    else proposed[pathIndex] = changed;
    return proposed;
  }

  private clearPlacedTile(tile: TileNode): void {
    tile.tileId = 'meadow';
    tile.placed = tile.terrain === 'village';
    tile.hp = 0;
    tile.maxHp = 0;
    tile.baseLightRadius = 0;
    tile.currentLightRadius = 0;
    tile.fireCooldown = 0;
    tile.isPutOut = false;
    tile.wasDamagedThisNight = false;
  }

  getDormantPathheads(): { pos: GridPos; activatesOnDay: number }[] {
    const out: { pos: GridPos; activatesOnDay: number }[] = [];
    for (const th of this.pathheads) {
      if (!th.active && this.day < th.activatesOnDay && th.tiles.length > 0) {
        out.push({ pos: { ...th.tiles[0] }, activatesOnDay: th.activatesOnDay });
      }
    }
    return out;
  }

  private recomputePathNetwork(snapLight = false): void {
    const res = recomputeNetwork(
      this.grid,
      this.landmarks,
      this.links,
      this.simTime,
      RUN_LINK_RANGE,
      true,
    );

    this.links = res.links;

    // Count independent closed loops in connected relay graph using cycle rank = E - V + 1.
    const litEdges = this.links.filter((e) => e.isLit).length;
    const connectedRelays = res.connectedNodes.length;
    this.loopCount = connectedRelays > 0 ? Math.max(0, litEdges - connectedRelays + 1) : 0;
    if (this.loopCount > this.stats.loopsBuilt) {
      this.stats.loopsBuilt = this.loopCount;
    }

    if (snapLight) {
      for (let y = 0; y < GRID_SIZE; y++) {
        for (let x = 0; x < GRID_SIZE; x++) {
          const tile = this.grid[y][x];
          tile.currentLightRadius =
            tile.isConnectedToFire && !tile.isPutOut ? tile.baseLightRadius : 0;
        }
      }
    }

    for (const e of res.newlyConnectedLinks) {
      this.events.push({ type: 'LINK_CONNECTED', from: e.from, to: e.to });
    }
    for (const e of res.newlySnappedLinks) {
      this.events.push({ type: 'LINK_SNAPPED', from: e.from, to: e.to });
    }
    for (const lm of res.newlyLitLandmarks) {
      this.events.push({
        type: 'LANDMARK_LIT',
        landmarkId: lm.landmarkId,
        gridPos: lm.gridPos,
        name: lm.name,
      });
    }
    for (const lm of res.newlyDarkenedLandmarks) {
      this.events.push({
        type: 'LANDMARK_DARKENED',
        landmarkId: lm.landmarkId,
        gridPos: lm.gridPos,
        name: lm.name,
      });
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
    this.skipsToday = 0;
    this.extraPlaysToday = 0;
    this.playsLeft = RUN_PLAYS_PER_DAY;
    this.playsMax = RUN_PLAYS_PER_DAY;
    this.cancelPlanningModes();
    this.breaches = [];
    this.raidedPatches = [];
    this.lostLanterns = [];
    this.lastCovered.clear();
    this.fireDamageTonight = 0;
    this.firstEnemyShown = false;
    for (const row of this.grid) {
      for (const tile of row) {
        tile.wasDamagedThisNight = false;
      }
    }
    this.enemies = [];
    this.projectiles = [];
    this.pendingSpawns = [];
    this.enemySteppedPaths.clear();
    this.enemyPathheadMap.clear();
    this.lanternAttackTargets.clear();

    // Wake dormant pathheads on their activation day.
    for (let i = 0; i < this.pathheads.length; i++) {
      const th = this.pathheads[i];
      if (!th.active && day >= th.activatesOnDay) {
        th.active = true;
        this.events.push({
          type: 'FLOATING_TEXT',
          pos: { x: th.tiles[0].x, y: th.tiles[0].y },
          text: `Path ${i + 1} opens!`,
          color: '#E8A838',
        });
      }
    }

    // Separate guaranteed Path card (free to play anytime) + 4-card Hand (choose 2 plays).
    this.hitView = 'none';
    this.pathLeft = WEAVE_PATH_PER_DAY;
    this.liftsLeft = WEAVE_LIFTS_PER_DAY;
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
    this.queueTotal = (this.pathCard ? 1 : 0) + this.handCards.length;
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

  buyExtraPlay(): boolean {
    if (this.phase !== 'DAY_PHASE') return false;
    if (this.handCards.length === 0 || this.playsLeft >= this.handCards.length) return false;
    const cost = getExtraPlayCost(this.extraPlaysToday);
    if (this.berries < cost) return false;
    this.berries -= cost;
    this.extraPlaysToday++;
    this.playsLeft++;
    this.playsMax++;
    if (!this.selectedCardUid && this.handCards[0]) {
      this.selectedCardUid = this.handCards[0].uid;
    }
    this.events.push({
      type: 'FLOATING_TEXT',
      pos: { x: this.firePos.x, y: this.firePos.y },
      text: '+1 play',
      color: '#F5C469',
    });
    this.syncHandAndSelection();
    return true;
  }

  private isWithinRelayLinkRange(pos: GridPos, removed?: GridPos): boolean {
    const grid = removed ? this.copyNetworkWithout(removed).grid : this.grid;
    return previewPlacementLinks(grid, [], pos, 'lantern', RUN_LINK_RANGE).neighborPositions.length > 0;
  }

  canPlaceCard(pos: GridPos, card: Card): { valid: boolean; reason?: string; willAutoBridge?: boolean } {
    if (!isInBounds(pos.x, pos.y)) {
      return { valid: false, reason: 'Out of bounds' };
    }
    const isPathSlot = !!this.pathCard && card.uid === this.pathCard.uid;
    if (!isPathSlot && card.kind !== 'path' && this.playsLeft <= 0) {
      return { valid: false, reason: 'No plays left today' };
    }
    const tile = this.grid[pos.y][pos.x];

    const buildCost = getCardBerryCost(card);
    if (buildCost > 0 && this.berries < buildCost) {
      return { valid: false, reason: `Needs ${buildCost} berries` };
    }

    if (card.kind === 'path') {
      const placement = this.getPathPlacement(pos, card.uid === this.activeCard?.uid);
      if (placement) {
        return { valid: true, willAutoBridge: tile.terrain === 'creek' };
      }
      if (!this.isValidPathPlacementRaw(pos)) {
        if (tile.isCliff) return { valid: false, reason: 'The path can’t climb high ground' };
        if (tile.landmarkId) return { valid: false, reason: 'Can’t build on a landmark' };
        if (this.isPathTile(pos)) return { valid: false, reason: 'Already a path' };
        if (tile.terrain === 'creek') {
          if (this.isAdjacentToBridge(pos)) {
            return { valid: false, reason: 'Can’t build next to another Bridge' };
          }
          if (!this.isBridgeableCreek(pos)) {
            return {
              valid: false,
              reason: 'Bridges only fit across a straight creek',
            };
          }
        }
        return { valid: false, reason: 'Spot already taken' };
      }
      return { valid: false, reason: this.redrawingPath ? 'Pick a marked spot to move the end of the path' : 'Place at the end of a path' };
    }

    // Structures & lanterns cannot go on creeks, cliffs, landmarks, causeways, fire, paths, or occupied tiles.
    if (tile.terrain === 'creek') return { valid: false, reason: 'Can’t build in the creek' };
    if (tile.isCliff && this.flip === 'goat') return { valid: false, reason: 'Goat Path: only the path can go up here' };
    if (tile.isBramble) return { valid: false, reason: 'Only the path can cross brambles' };
    if (tile.landmarkId) return { valid: false, reason: 'Can’t build on a landmark' };
    if (tile.isCauseway) return { valid: false, reason: 'Ancient road — build beside it' };
    if (tile.tileId !== 'meadow' || this.isPathTile(pos)) {
      return { valid: false, reason: 'Spot already taken' };
    }

    if (card.kind === 'lantern') {
      if (!this.isWithinRelayLinkRange(pos)) {
        return { valid: false, reason: 'Place closer to the Fire or another Lantern' };
      }
      return { valid: true };
    }

    // Towers, Hives, Patches MUST be on lit watercolor tiles.
    if (!isTileLitByPosition(this.grid, pos)) {
      return { valid: false, reason: 'Too dark. Build on colored ground' };
    }
    return { valid: true };
  }

  getCardPlacement(pos: GridPos, card: TileCard): { valid: boolean; reason?: string; willAutoBridge?: boolean } {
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
            : card.tileId === 'beehive'
              ? 'hive'
              : 'patch';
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
    const key = tileKey(pos.x, pos.y);
    const isPathSlot = !!this.pathCard && card.uid === this.pathCard.uid;
    const handIdx = this.handCards.findIndex((c) => c.uid === card.uid);

    let bonusPathGranted = false;
    if (card.kind === 'path') {
      const placement = this.getPathPlacement(pos);
      if (!placement) return false;
      const movedBridge = !!placement.removed && this.grid[placement.removed.y][placement.removed.x].tileId === 'bridge';
      if (placement.removed) {
        const old = placement.removed;
        this.clearPlacedTile(this.grid[old.y][old.x]);
      }
      const isBridge = tile.terrain === 'creek';
      const newTileId = isBridge ? 'bridge' : 'path';
      tile.tileId = newTileId;
      tile.placed = true;
      tile.maxHp = TILE_SPECS[newTileId].maxHp;
      tile.hp = tile.maxHp;
      tile.baseLightRadius = 0;
      tile.placedAtTime = this.simTime;
      tile.wasDamagedThisNight = false;
      if (isBridge) this.stats.bridgesBuilt++;
      this.pathheads = this.getProposedPathheads(pos, placement);
      this.events.push({ type: 'TILE_PLACED', gridPos: { ...pos }, tileId: newTileId, isAutoBridge: isBridge });
      const causewayStep = !!tile.isCauseway && !this.usedCausewayTiles.has(key);
      if (causewayStep) this.usedCausewayTiles.add(key);
      if (causewayStep) {
        bonusPathGranted = true;
        this.events.push({
          type: 'FLOATING_TEXT',
          pos: { x: pos.x, y: pos.y },
          text: '+1 Path step',
          color: '#E8C56E',
        });
      }
    } else {
      tile.tileId = card.tileId;
      tile.placed = true;
      tile.isPutOut = false;
      tile.wasDamagedThisNight = false;
      tile.placedAtTime = this.simTime;
      tile.fireCooldown = 0;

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

    // Deduct berry cost for permanent Buildings (0 for Path cards).
    const buildCost = getCardBerryCost(card);
    if (buildCost > 0) this.berries -= buildCost;

    // Consume from path slot (free play!) or from hand (spends 1 play).
    if (isPathSlot) {
      this.pathLeft--;
      this.pathCard = this.pathLeft > 0 ? this.makeCard('path') : null;
    } else if (handIdx !== -1) {
      this.handCards.splice(handIdx, 1);
      this.playsLeft = Math.max(0, this.playsLeft - 1);
    }
    if (card.kind !== 'path') this.discard.push(card);

    this.cancelPlanningModes();
    if (bonusPathGranted) {
      if (!this.pathCard) {
        this.pathCard = this.makeCard('path');
        this.selectedCardUid = this.pathCard.uid;
      } else {
        const bonusCard = this.makeCard('path');
        this.handCards.unshift(bonusCard);
        this.playsLeft += 1;
        this.playsMax += 1;
        this.selectedCardUid = bonusCard.uid;
      }
    } else {
      this.selectedCardUid = isPathSlot && this.pathCard ? this.pathCard.uid : this.nextSelection();
    }
    this.recomputePathheadStats();
    this.recomputePathNetwork(false);
    this.wavePlan = this.buildWavePlan(this.day);
    this.syncHandAndSelection();
    return true;
  }

  pocketOrSwapActiveCard(): boolean {
    if (this.phase !== 'DAY_PHASE') return false;
    const active = this.activeCard;

    if (this.pocketCard === null) {
      if (!active) return false;
      if (this.pathCard && active.uid === this.pathCard.uid) return false;
      if (this.berries < RUN_POCKET_COST) return false;
      const idx = this.handCards.findIndex((c) => c.uid === active.uid);
      if (idx === -1) return false;
      this.berries -= RUN_POCKET_COST;
      this.pocketCard = this.handCards.splice(idx, 1)[0];
      this.selectedCardUid = this.handCards[0]?.uid ?? this.pathCard?.uid ?? null;
      this.syncHandAndSelection();
      return true;
    }

    // Free pull back into hand (or swap with selected hand card!).
    const handIdx = active ? this.handCards.findIndex((c) => c.uid === active.uid) : -1;
    if (handIdx !== -1) {
      const prevPocket = this.pocketCard;
      this.pocketCard = this.handCards[handIdx];
      this.handCards[handIdx] = prevPocket;
      this.selectedCardUid = prevPocket.uid;
    } else {
      this.handCards.push(this.pocketCard);
      this.selectedCardUid = this.pocketCard.uid;
      this.pocketCard = null;
    }
    this.syncHandAndSelection();
    return true;
  }

  isPlanningPointLit(pos: GridPos): boolean {
    return isInBounds(pos.x, pos.y) && isTileLitByPosition(this.grid, pos);
  }

  private getRemainingThreats(): number {
    return (
      this.pendingSpawns.length +
      this.enemies.filter((e) => e.hp > 0 && !(e.isFlying && e.isRetreating)).length
    );
  }

  private enemyName(kind: EnemyKind): string {
    return getEnemyName(kind, this.wavePlan?.bossCount);
  }

  /** The next boss night at or after `fromDay`, with the paths it would take on today's board. */
  getBossForecast(fromDay = this.day): BossForecast | null {
    const last = this.isEndless ? fromDay + 4 : RUN_MAX_DAYS;
    for (let day = fromDay; day <= last; day++) {
      const comp = this.getWaveComposition(day);
      if (!comp.boss) continue;
      const count = comp.bossCount ?? 1;
      const paths = this.buildSpawnSchedule(day, this.pathheads)
        .filter((s) => s.kind === comp.boss && s.pathheadIndex >= 0)
        .map((s) => s.pathheadIndex + 1)
        .sort((a, b) => a - b);
      return {
        day,
        kind: comp.boss,
        title: comp.title,
        count,
        paths,
        fireDamage: getEnemyFireDamage(comp.boss, count),
        blurb: getEnemyBlurb(comp.boss, count),
        heal: day === RUN_MIDBOSS_DAY ? RUN_MIDBOSS_HEAL : 0,
      };
    }
    return null;
  }

  skipActiveCard(): boolean {
    if (this.phase !== 'DAY_PHASE') return false;
    const active = this.activeCard;
    if (!active) return false;

    const free = this.isActiveCardUnplaceable();
    const cost = free ? 0 : getSkipCost(this.skipsToday);
    if (this.berries < cost) return false;

    this.berries -= cost;
    if (!free) this.skipsToday++;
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

  private clearPutOutLanterns(): void {
    let cleared = 0;
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const tile = this.grid[y][x];
        if (tile.tileId !== 'lantern' || !tile.isPutOut) continue;
        const key = tileKey(x, y);
        this.clearPlacedTile(tile);
        cleared++;
      }
    }
    if (cleared > 0) this.recomputePathNetwork(false);
  }

  private isEmptyBuildable(pos: GridPos): boolean {
    if (!isInBounds(pos.x, pos.y)) return false;
    const tile = this.grid[pos.y][pos.x];
    return tile.terrain !== 'creek' && !tile.isBramble && !tile.landmarkId && tile.tileId === 'meadow';
  }

  private isTower(tile: TileNode): boolean {
    return tile.tileId === 'acorn_tower' || tile.tileId === 'beehive';
  }

  private copyNetworkWithout(from?: GridPos): { grid: TileNode[][]; landmarks: LandmarkNode[] } {
    const grid = this.grid.map((row) => row.map((tile) => ({ ...tile })));
    const landmarks = this.landmarks.map((landmark) => ({ ...landmark }));
    if (from) {
      this.clearPlacedTile(grid[from.y][from.x]);
      recomputeNetwork(grid, landmarks, [], this.simTime, RUN_LINK_RANGE);
    }
    return { grid, landmarks };
  }

  ringBell(): boolean {
    if (this.phase !== 'DAY_PHASE') return false;

    // Discard unplayed hand cards (saved pocket card stays tucked away for tomorrow).
    for (const card of this.handCards) {
      if (card.kind !== 'path') this.discard.push(card);
    }
    this.handCards = [];
    this.pathCard = null;
    this.syncDayQueueView();

    this.phase = 'NIGHT_PHASE';
    this.cancelPlanningModes();
    this.hoverInfo = null;
    this.nightElapsed = 0;
    this.crowsKilledTonight = 0;
    this.lanternsPutOutTonight = 0;
    this.flarePendingRelights.clear();
    this.flareRelightUsed.clear();
    this.fireDamageTonight = 0;
    this.bossOutcome = '';
    this.bossHealthLeft = '';
    this.defenseSummary = '';
    this.firstEnemyShown = false;
    this.breaches = [];
    this.raidedPatches = [];
    this.lostLanterns = [];
    this.lastCovered.clear();
    this.enemies = [];
    this.projectiles = [];
    this.enemySteppedPaths.clear();
    this.enemyPathheadMap.clear();
    this.lanternAttackTargets.clear();

    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        this.grid[y][x].wasDamagedThisNight = false;
      }
    }
    for (const lm of this.landmarks) {
      lm.fireCooldown = 0;
      if (lm.landmarkId === 'sunken_bell') lm.shrineReady = true;
    }

    const open = (p: GridPos) => this.isLitForPlanning(p);
    this.nightHits = planHits(this.pathheads[0].tiles, this.getWeaveBuildings(), open, undefined, this.groundAt, this.flip);
    this.specialHits = planHits(this.pathheads[0].tiles, this.getWeaveBuildings(), open, this.runRaider, this.groundAt, this.flip);
    this.hitQueues.clear();
    this.pendingSpawns = this.buildSpawnSchedule(this.day);
    this.wavePlan = this.buildWavePlan(this.day, this.pathheads, this.pendingSpawns);
    this.enemiesTotal = this.pendingSpawns.length;
    this.events.push({ type: 'DUSK_BELL' });
    this.syncHandAndSelection();
    return true;
  }

  private getWaveComposition(day: number): {
    weasels: number;
    stoats: number;
    crows: number;
    /** This run's special raiders (Boar or Mole). */
    raiders: number;
    boss?: BossEnemyKind;
    bossCount?: number;
    title: string;
    flavor: string;
  } {
    const n = (kind: string) => weaveWave(day, this.runRaider, this.flip).find((g) => g.kind === kind)?.count ?? 0;
    const boss = weaveWave(day, this.runRaider, this.flip).find((g) => g.kind.endsWith('_boss'))?.kind as BossEnemyKind | undefined;
    return {
      weasels: n('weasel'), stoats: n('stoat'), crows: 0, raiders: n(this.runRaider),
      boss, bossCount: boss ? 1 : undefined,
      title: boss ? ENEMY_SPECS[boss].name : `Night ${day}`, flavor: '',
    };
  }

  private getNextNightComposition() {
    return this.getWaveComposition(this.isEndless ? this.day + 1 : Math.min(RUN_MAX_DAYS, this.day + 1));
  }

  private getNextNightEnemies(): Partial<Record<EnemyKind, number>> {
    const comp = this.getNextNightComposition();
    const counts: Partial<Record<EnemyKind, number>> = {};
    const add = (kind: EnemyKind, count: number) => {
      if (count > 0) counts[kind] = count;
    };
    add('weasel', comp.weasels);
    add('stoat', comp.stoats);
    add('crow', comp.crows);
    add(this.runRaider, comp.raiders);
    if (comp.boss) add(comp.boss, comp.bossCount ?? 1);
    return counts;
  }

  private buildWavePlan(
    day: number,
    pathheads = this.pathheads,
    spawns = this.buildSpawnSchedule(day, pathheads),
  ): WavePlan {
    const comp = this.getWaveComposition(day);
    const terrainGroups = new Map<number, SpawnGroupPlan>();
    const crowGroups = new Map<string, SpawnGroupPlan>();
    for (const spawn of spawns) {
      const { kind, pathheadIndex, edge, spawnPos, path } = spawn;
      const groupKey = tileKey(spawnPos.x, spawnPos.y);
      let group = kind === 'crow' ? crowGroups.get(groupKey) : terrainGroups.get(pathheadIndex);
      if (!group) {
        group = { edge, spawnTile: spawnPos, enemyCounts: {}, previewPaths: {}, previewTargets: {} };
        if (kind === 'crow') {
          crowGroups.set(groupKey, group);
        } else {
          group.pathIndex = pathheadIndex;
          terrainGroups.set(pathheadIndex, group);
        }
      }
      group.enemyCounts[kind] = (group.enemyCounts[kind] ?? 0) + 1;
      if (kind !== 'crow') {
        group.previewPaths[kind] = path;
        group.previewTargets[kind] = this.firePos;
      }
    }

    // Dormant lines remain visible as planning information and carry no current attackers.
    pathheads.forEach((th, pathIndex) => {
      if (th.activatesOnDay <= day || terrainGroups.has(pathIndex)) return;
      const spawnTile = th.tiles[0];
      terrainGroups.set(pathIndex, {
        edge: edgeForPos(spawnTile),
        spawnTile,
        pathIndex,
        dormantUntilDay: th.activatesOnDay,
        enemyCounts: { weasel: 0 },
        previewPaths: { weasel: [...th.tiles, this.firePos] },
        previewTargets: { weasel: this.firePos },
      });
    });

    return {
      day,
      groups: [...terrainGroups.values()].sort((a, b) => (a.pathIndex ?? 0) - (b.pathIndex ?? 0))
        .concat([...crowGroups.values()]),
      totalEnemies: spawns.length,
      flavorText: comp.flavor,
      nightTitle: comp.title,
      bossKind: comp.boss,
      bossCount: comp.bossCount,
      crowTargets: comp.crows > 0
        ? this.grid.flat().filter((tile) => tile.tileId === 'berry_patch').map((tile) => tile.gridPos)
        : [],
    };
  }

  getWavePlanPreview(pos: GridPos, card: TileCard): WavePlan | null {
    const active = this.activeCard;
    if (!active || active.uid !== card.uid || active.kind !== 'path') return null;
    if (!this.canPlaceCard(pos, active).valid) return null;
    const placement = this.getPathPlacement(pos);
    return placement ? this.buildWavePlan(this.day, this.getProposedPathheads(pos, placement)) : null;
  }

  private buildSpawnSchedule(day: number, pathheads = this.pathheads): PendingSpawn[] {
    const comp = this.getWaveComposition(day);
    const activeIndices = pathheads.flatMap((th, i) => th.activatesOnDay <= day ? [i] : []);
    const spawns: PendingSpawn[] = [];
    const addGround = (kind: Exclude<EnemyKind, 'crow'>, pathheadIndex: number, time: number) => {
      const tiles = pathheads[pathheadIndex].tiles;
      spawns.push({
        time, kind, pathheadIndex,
        edge: edgeForPos(tiles[0]),
        spawnPos: tiles[0],
        path: [...tiles, this.firePos],
      });
    };

    if (activeIndices.length > 0) {
      const intro = day <= 2;
      const first = intro ? RUN_FIRST_ENEMY_ARRIVAL : 0.25;
      const interval = intro ? RUN_INTRO_WEASEL_INTERVAL : day < 5 ? 0.36 : 0.28;
      for (let i = 0; i < comp.weasels; i++) {
        addGround('weasel', activeIndices[i % activeIndices.length], first + interval * i);
      }
      for (let i = 0; i < comp.stoats; i++) {
        addGround('stoat', activeIndices[i % activeIndices.length], 0.85 * (i + 1));
      }
      for (let i = 0; i < comp.raiders; i++) {
        // Rotate by day so a lone raider does not always pick the same path.
        addGround(this.runRaider, activeIndices[(day + i) % activeIndices.length], 1.2 + 1.1 * i);
      }
      if (comp.boss && !ENEMY_SPECS[comp.boss].isFlying) {
        const count = comp.bossCount ?? 1;
        const sorted = activeIndices.slice().sort((a, b) => pathheads[a].tiles.length - pathheads[b].tiles.length);
        for (let b = 0; b < count; b++) {
          addGround(comp.boss, sorted[b % sorted.length], 1.5 + b * 1.2);
        }
      }
    }

    const flightRng = createRng((this.seed ^ Math.imul(day, 0x9e3779b9) ^ 0x54796b31) >>> 0);
    const edges: EdgeSide[] = ['north', 'east', 'south', 'west'];
    const randomEdgePos = (): { edge: EdgeSide; spawnPos: GridPos } => {
      const edge = edges[Math.floor(flightRng() * edges.length)];
      const lane = 2 + Math.floor(flightRng() * (GRID_SIZE - 4));
      const spawnPos: GridPos = edge === 'north' ? { x: lane, y: 0 }
        : edge === 'south' ? { x: lane, y: GRID_SIZE - 1 }
        : edge === 'west' ? { x: 0, y: lane }
        : { x: GRID_SIZE - 1, y: lane };
      return { edge, spawnPos };
    };
    for (let i = 0; i < comp.crows; i++) {
      const { edge, spawnPos } = randomEdgePos();
      spawns.push({ time: 1 + 0.65 * i, kind: 'crow', pathheadIndex: -1, edge, spawnPos, path: [] });
    }
    if (comp.boss && ENEMY_SPECS[comp.boss].isFlying) {
      const count = comp.bossCount ?? 1;
      for (let b = 0; b < count; b++) {
        const { edge, spawnPos } = randomEdgePos();
        spawns.push({ time: 1.5 + b * 1.4, kind: comp.boss, pathheadIndex: -1, edge, spawnPos, path: [] });
      }
    }
    return spawns.sort((a, b) => a.time - b.time);
  }

  private findNearestUndamagedPatch(from: GridPos): GridPos | null {
    let best: GridPos | null = null;
    let bestDist = Infinity;
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const t = this.grid[y][x];
        if (t.tileId !== 'berry_patch' || t.wasDamagedThisNight) continue;
        const d = gridDist(from, { x, y });
        if (d < bestDist) {
          bestDist = d;
          best = { x, y };
        }
      }
    }
    return best;
  }

  private spawnEnemy(ps: PendingSpawn): void {
    const spec = ENEMY_SPECS[ps.kind];
    const hpScale = getEnemyHpScale(this.day);
    const isBoss =
      ps.kind === 'stoat_boss' ||
      ps.kind === 'briarback_boss' ||
      ps.kind === 'crow_boss' ||
      ps.kind === 'gale_boss' ||
      ps.kind === 'brute_boss';
    const twinScale = isBoss && (this.wavePlan?.bossCount ?? 1) > 1 ? RUN_TWIN_BOSS_HP_SCALE : 1;
    const maxHp = weaveWave(this.day, this.runRaider, this.flip).find((g) => g.kind === ps.kind)?.hp
      ?? Math.max(12, Math.round(spec.hp * RUN_ENEMY_HP_MULT[ps.kind] * hpScale * twinScale));

    const id = this.nextUid('enemy');
    let path: GridPos[];
    let targetTile: GridPos | null = null;
    if (ps.kind === 'crow') {
      targetTile = this.findNearestUndamagedPatch(ps.spawnPos) ?? { ...this.firePos };
      path = [{ ...ps.spawnPos }, { ...targetTile }];
    } else if (spec.isFlying) {
      targetTile = { ...this.firePos };
      path = [{ ...ps.spawnPos }, { ...this.firePos }];
    } else {
      const th = this.pathheads[ps.pathheadIndex] ?? this.pathheads[0];
      path = ps.path.map((p) => ({ ...p }));
      this.enemyPathheadMap.set(id, th.id);
    }

    const enemy: EnemyState = {
      id,
      kind: ps.kind,
      entryEdge: ps.edge,
      pos: { x: ps.spawnPos.x, y: ps.spawnPos.y },
      path,
      pathIndex: 1,
      hp: maxHp,
      maxHp,
      damage: spec.damage,
      moveSpeed: spec.moveSpeed * RUN_ENEMY_SPEED_MULT, // readable solo-board pace
      attackCooldown: 0,
      attackInterval: spec.attackInterval,
      targetTile,
      targetSquadId: null,
      slowTimer: 0,
      slowFactor: 1,
      facingAngle: 0,
      attackAnimTimer: 0,
      hitFlashTimer: 0,
      isFlying: spec.isFlying,
      knockbackTimer: 0,
      knockbackVel: { x: 0, y: 0 },
      stunTimer: 0,
      isBoss,
      raidExit: ps.kind === 'crow' ? { ...ps.spawnPos } : undefined,
      isRetreating: false,
    };
    if (ps.kind === 'mole') {
      // path ends on the Fire, so the tile N steps out sits at length - 1 - N.
      enemy.surfaceIndex = this.getMoleSurfaceIndex(path.length - 1);
      enemy.burrowed = enemy.pathIndex <= enemy.surfaceIndex;
    }
    this.enemies.push(enemy);
    this.queueHits(enemy, 0);
    if (!this.firstEnemyShown && this.day <= 2) {
      this.firstEnemyShown = true;
      this.events.push({ type: 'ENEMY_REVEALED', kind: enemy.kind, pos: { ...ps.spawnPos } });
    }
    if (enemy.isBoss) {
      if (enemy.kind === 'stoat_boss' || enemy.kind === 'briarback_boss') {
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
    const climb = this.groundAt(to) === 'high' ? WEAVE_CLIMB_REACH : 0;
    const elevation = this.grid[from.y][from.x].elevation;
    return isWithinTowerRange(from, to, getTowerRange(elevation, tileId === 'beehive' ? 'hive' : 'acorn') + climb);
  }

  private isLitForPlanning(p: GridPos): boolean {
    return isPointLit(this.grid, this.landmarks, undefined, p.x, p.y);
  }

  /** Path tiles a tower at `from` could hit: inside its range and inside light. */
  getTowerCoverage(tileId: TileNode['tileId'], from: GridPos, activeOnly = false): GridPos[] {
    return this.uniquePathTiles(activeOnly).filter((p) =>
      this.isLitForPlanning(p) !== (this.flip === 'bees' && tileId === 'beehive') && this.towerCovers(tileId, from, p));
  }

  private uniquePathTiles(activeOnly = false): GridPos[] {
    const seen = new Map<string, GridPos>();
    for (const th of this.pathheads) {
      if (activeOnly && !th.active) continue;
      for (const p of th.tiles) seen.set(tileKey(p.x, p.y), p);
    }
    return [...seen.values()];
  }

  /** How many built towers could hit `p` once it is lit. */
  countTowersCovering(p: GridPos): number {
    let n = 0;
    for (const row of this.grid) for (const t of row) {
      if (this.isTower(t) && t.isConnectedToFire && !t.isPutOut && this.towerCovers(t.tileId, t.gridPos, p)) n++;
    }
    return n;
  }

  /** Dark path tiles that a Lantern at `pos` would bring under tower fire. */
  getLanternCoverageGain(pos: GridPos): GridPos[] {
    return this.uniquePathTiles().filter((p) =>
      gridDist(pos, p) <= LANTERN_LIGHT_RADIUS && !this.isLitForPlanning(p) && this.countTowersCovering(p) > 0);
  }

  /** Flags the tower spots that cover the most of tonight's paths. */
  getTowerWaveForecast(tileId: 'acorn_tower' | 'beehive', pos: GridPos): { routes: { kind: EnemyKind }[] } {
    const card = this.activeCard;
    if (!card || (card.kind !== 'acorn' && card.kind !== 'hive')) return { routes: [] };
    const key = [tileId, this.day, this.links.length, this.pathheads.map((t) => t.tiles.length).join(), card.uid].join('|');
    if (this.bestCoverage.key !== key) {
      let best = 0;
      for (const row of this.grid) for (const t of row) {
        if (t.isConnectedToFire && this.isEmptyBuildable(t.gridPos)) best = Math.max(best, this.getTowerCoverage(tileId, t.gridPos, true).length);
      }
      this.bestCoverage = { key, best };
    }
    const n = this.getTowerCoverage(tileId, pos, true).length;
    return { routes: n >= 2 && n >= this.bestCoverage.best * 0.8 ? [{ kind: 'weasel' }] : [] };
  }

  /** Index on a path of `length` tiles where Moles come up (0 = the whole path is exposed). */
  private getMoleSurfaceIndex(length: number): number {
    return moleTunnel(length);
  }

  isEnemyLit = (enemy: EnemyState): boolean => {
    return isPointLit(this.grid, this.landmarks, undefined, enemy.pos.x, enemy.pos.y);
  };

  /** The night runs in fixed steps, fewer than the screen draws. Which step this is, and how far on to the next. */
  get nightStep(): { count: number; toNext: number } {
    return { count: Math.round(this.nightElapsed / COMBAT_STEP_SECONDS), toNext: Math.min(1, this.combatAccumulator / COMBAT_STEP_SECONDS) };
  }

  step(realDt: number): void {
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
        const targetR = tile.isConnectedToFire && !tile.isPutOut ? tile.baseLightRadius : 0;
        tile.currentLightRadius += (targetR - tile.currentLightRadius) * Math.min(1, dt * 5.0);
      }
    }

    if (this.phase !== 'NIGHT_PHASE' || this.isPaused) return;

    this.combatAccumulator += effectiveDt;
    while (this.combatAccumulator >= COMBAT_STEP_SECONDS && this.phase === 'NIGHT_PHASE') {
      this.combatAccumulator -= COMBAT_STEP_SECONDS;
      this.stepCombatFixed(COMBAT_STEP_SECONDS);
    }
  }

  private stepCombatFixed(dt: number): void {
    this.nightElapsed += dt;

    // 1. Spawn scheduled enemies.
    while (this.pendingSpawns.length > 0 && this.pendingSpawns[0].time <= this.nightElapsed) {
      this.spawnEnemy(this.pendingSpawns.shift()!);
    }

    // 2. Advance projectiles (for show: hits land from the plan).
    this.updateProjectiles(dt);

    // 3. Move raiders and land the planned hits.
    this.updateWeave(dt);

    // 4. Check Night end / Victory / Defeat.
    if (this.fireHp <= 0) {
      this.fireHp = 0;
      this.phase = 'GAME_OVER';
      const last = this.breaches[this.breaches.length - 1];
      const cause = last
        ? `${this.enemyName(last.kind)} broke the Fire on Night ${this.day}.`
        : `The Fire went out on Night ${this.day}.`;
      this.defenseSummary = cause;
      this.resultSummary = cause;
      this.bossHealthLeft = this.describeBossHealthLeft();
      this.events.push({ type: 'GAME_OVER' });
      return;
    }

    if (this.pendingSpawns.length === 0 && this.enemies.every((e) => e.hp <= 0 || (e.isFlying && e.isRetreating))) {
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
      arcHeight: 0.55,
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
        this.events.push({ type: 'PROJECTILE_HIT', pos: { ...p.to } });
        this.projectiles.splice(i, 1);
      }
    }
  }

  private damageEnemy(enemy: EnemyState, amount: number): void {
    if (enemy.hp <= 0 || enemy.burrowed || amount <= 0) return;
    enemy.hp -= amount;
    enemy.hitFlashTimer = 0.12;
    const killed = enemy.hp <= 0;
    this.events.push({
      type: 'ENEMY_HIT',
      pos: { x: enemy.pos.x, y: enemy.pos.y },
      damage: Math.round(amount),
      killed,
    });
    if (killed) {
      if (enemy.isBoss) {
        const thIdx = this.pathheads.findIndex((t) => t.id === this.enemyPathheadMap.get(enemy.id));
        const pathLabel = thIdx >= 0 ? ` on Path ${thIdx + 1}` : '';
        this.bossOutcome = `${this.enemyName(enemy.kind)} stopped${pathLabel}.`;
      }
      if (enemy.isFlying) {
        this.crowsKilledTonight++;
        this.stats.crowsStopped++;
      } else {
        this.stats.raidersStopped++;
      }
    }
  }

  private queueHits(e: EnemyState, step: number): void {
    const hits = (e.kind === this.runRaider ? this.specialHits : this.nightHits).filter((h) => h.step === step);
    if (hits.length) this.hitQueues.set(e.id, { hits, wait: 0 });
  }

  /** Raiders stop for a beat on each tile where something hits them, so every hit can be read. */
  private updateWeave(dt: number): void {
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.hitFlashTimer > 0) e.hitFlashTimer -= dt;
      const queue = this.hitQueues.get(e.id);
      if (queue) {
        if (queue.wait <= 0) {
          if (queue.hits[0].kind !== 'bramble') this.launchHit(e, queue.hits[0]);
          queue.wait = HIT_BEAT;
        }
        queue.wait -= dt;
        if (queue.wait <= 0) {
          const hit = queue.hits[0];
          this.damageEnemy(e, hit.damage);
          this.events.push({
            type: 'FLOATING_TEXT', pos: { x: e.pos.x, y: e.pos.y }, text: `${hit.damage}`,
            color: hit.kind === 'bramble' ? '#C4574F' : hit.half ? '#B9A58C' : hit.kind === 'acorn' ? '#F2C08A' : '#F7D65A',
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
          kind: e.kind, pathNumber: 1, damage, path: e.path.map((p) => ({ ...p })),
          lastCovered: null, healthLeft: Math.max(0, e.hp / e.maxHp),
        });
        if (e.isBoss) this.bossOutcome = `${this.enemyName(e.kind)} reached the Fire.`;
        this.events.push({ type: 'FIRE_DAMAGED', hp: this.fireHp, maxHp: this.fireMaxHp, pos: { ...this.firePos } });
        this.events.push({ type: 'CAMERA_SHAKE', intensity: 0.3, duration: 0.25 });
        this.enemies.splice(i, 1);
        continue;
      }
      const dx = wp.x - e.pos.x;
      const dy = wp.y - e.pos.y;
      const dist = Math.hypot(dx, dy);
      const stepDist = WEAVE_WALK_SPEED[e.kind] * dt;
      if (dist > 1e-4) e.facingAngle = Math.atan2(dx, dy);
      if (dist <= stepDist) {
        e.pos.x = wp.x;
        e.pos.y = wp.y;
        if (e.burrowed) e.burrowed = e.pathIndex < (e.surfaceIndex ?? 0);
        this.queueHits(e, e.pathIndex);
        e.pathIndex++;
      } else {
        e.pos.x += (dx / dist) * stepDist;
        e.pos.y += (dy / dist) * stepDist;
      }
    }
  }

  private launchHit(e: EnemyState, hit: WeaveHit): void {
    if (hit.kind === 'acorn') this.fireAcorn(hit.from, e);
    else this.events.push({ type: 'APIARY_STING', from: { ...hit.from }, to: { x: e.pos.x, y: e.pos.y }, kind: 'bee' });
  }

  computeIncomeBreakdown(): Omit<DawnReport, 'dayCompleted' | 'lanternsPutOut' | 'bridgesBuilt' | 'loopsClosed' | 'landmarksLit'> {
    let patchCount = 0;
    let patchYield = 0;
    let creekBonus = 0;
    let loopBonus = 0;
    let patchesRaided = 0;
    let patchesUnlit = 0;
    let patchesPaid = 0;


    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const t = this.grid[y][x];
        if (t.tileId !== 'berry_patch') continue;
        patchCount++;
        if (t.wasDamagedThisNight) {
          patchesRaided++;
          continue;
        }
        if (!t.isConnectedToFire) {
          patchesUnlit++;
          continue;
        }
        patchesPaid++;
        const pBase = RUN_PATCH_BASE_YIELD;
        const pCreek = this.isAdjacentToWater({ x, y })
          ? RUN_PATCH_CREEK_BONUS
          : 0;
        const pLoop = t.isInLightLoop ? RUN_LOOP_PATCH_BONUS : 0;
        patchYield += pBase;
        creekBonus += pCreek;
        loopBonus += pLoop;
      }
    }

    const watermillBonus = this.landmarks.some(
      (lm) => lm.landmarkId === 'old_watermill' && lm.isLit,
    )
      ? 2
      : 0;

    const damageByEnemyAndPath = Array.from(
      this.breaches.reduce((map, breach) => {
        const key = `${breach.kind}:${breach.pathNumber ?? 'air'}`;
        const prev = map.get(key);
        if (prev) {
          prev.damage += breach.damage;
          prev.count += 1;
        } else {
          map.set(key, { kind: breach.kind, pathNumber: breach.pathNumber, damage: breach.damage, count: 1 });
        }
        return map;
      }, new Map<string, { kind: EnemyKind; pathNumber: number | null; damage: number; count: number }>()).values(),
    );

    const baseIncome = 0;
    const totalEarned =
      baseIncome + patchYield + creekBonus + loopBonus + watermillBonus;

    return {
      baseIncome,
      patchCount,
      patchYield,
      creekBonus,
      loopBonus,
      watermillBonus,
      patchesRaided,
      patchesUnlit,
      patchesPaid,
      fireDamage: this.fireDamageTonight,
      damageByEnemyAndPath,
      lanternsLost: this.lostLanterns.map((p) => ({ ...p })),
      patchesLost: this.raidedPatches.map((p) => ({ ...p })),
      totalEarned,
    };
  }

  private resolveDawn(): void {
    if (!this.isEndless && this.day >= RUN_MAX_DAYS) {
      this.phase = 'VICTORY';
      this.defenseSummary = this.bossOutcome || `Survived all ${RUN_MAX_DAYS} nights with ${this.fireHp}/${this.fireMaxHp} Fire health.`;
      this.resultSummary = `Survived all ${RUN_MAX_DAYS} nights with ${this.fireHp}/${this.fireMaxHp} Fire health.`;
      this.events.push({ type: 'GAME_VICTORY', path: 'firekeeper' });
      return;
    }

    this.clearPutOutLanterns();
    const breakdown = this.computeIncomeBreakdown();
    const totalEarned = breakdown.totalEarned;
    this.berries += totalEarned;

    const blackberryLit = this.landmarks.some(
      (lm) => lm.landmarkId === 'blackberry_bush' && lm.isLit,
    );
    let fireHealed = 0;
    if (blackberryLit && this.day % 2 === 0 && this.fireHp < this.fireMaxHp) {
      this.fireHp = Math.min(this.fireMaxHp, this.fireHp + 1);
      fireHealed = 1;
    }
    let bossHealed = 0;
    if (this.day === -1) {
      bossHealed = Math.min(RUN_MIDBOSS_HEAL, this.fireMaxHp - this.fireHp);
      this.fireHp += bossHealed;
    }

    const landmarksLit = this.landmarks.filter((lm) => lm.isLit).length;
    this.dawnReport = {
      dayCompleted: this.day,
      ...breakdown,
      fireHealed,
      bossHealed,
      totalEarned,
      lanternsPutOut: this.lanternsPutOutTonight,
      bridgesBuilt: this.getBridgeCount(),
      loopsClosed: this.loopCount,
      landmarksLit,
    };

    if (breakdown.fireDamage > 0) {
      const firstHit = breakdown.damageByEnemyAndPath[0];
      this.defenseSummary = `Lost ${breakdown.fireDamage} Fire health${firstHit ? ` (${this.enemyName(firstHit.kind)})` : ''}.`;
    } else if (this.lanternsPutOutTonight > 0) {
      this.defenseSummary = `Fire safe · ${this.lanternsPutOutTonight} Lantern${this.lanternsPutOutTonight === 1 ? '' : 's'} lost.`;
    } else {
      this.defenseSummary = `Fire safe · Earned ${totalEarned} ${totalEarned === 1 ? 'berry' : 'berries'}.`;
    }

    // Clear per-night damage flags AFTER capturing report
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        this.grid[y][x].wasDamagedThisNight = false;
      }
    }

    this.phase = 'DAWN_PHASE';
    this.events.push({ type: 'DAWN_CHIME', day: this.day });
  }

  public startEndless(): boolean {
    if (this.phase !== 'VICTORY') return false;
    this.isEndless = true;
    this.dawnReport = null;
    this.clearPutOutLanterns();
    this.beginDay(RUN_MAX_DAYS + 1);
    return true;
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
    if (left.length === 1 && (this.wavePlan.bossCount ?? 1) > 1) return `The other ${this.enemyName(kind)} had ${left[0]} health left.`;
    if (left.length === 1) return `${this.enemyName(kind)} had ${left[0]} health left.`;
    return `The ${this.enemyName(kind)}s had ${left.join(' and ')} health left.`;
  }

  continueFromDawn(): boolean {
    if (this.phase !== 'DAWN_PHASE') return false;
    this.dawnReport = null;
    this.beginDay(this.day + 1);
    return true;
  }

  toggleSpeed(): void {
    this.speedPreference = this.speedPreference === 1 ? 2 : 1;
  }

  togglePause(): void {
    this.isPaused = !this.isPaused;
  }

  toggleMute(): void {
    this.muted = !this.muted;
  }

  getAudioMuted(): boolean {
    return this.muted;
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
    return computeLightSources(this.grid, this.squads, this.landmarks);
  }

  getLoopBeneficiaries(grid = this.grid): GridPos[] {
    return grid.flat().filter((tile) => tile.isConnectedToFire && tile.isInLightLoop &&
      (this.isTower(tile) || tile.tileId === 'berry_patch')).map((tile) => tile.gridPos);
  }

  getPreviewLinks(pos: GridPos, tileId: CardTileKind, _specialCardId?: unknown): NetworkPreview {
    const empty: NetworkPreview = { neighborPositions: [], wouldLightLandmarks: [] };
    const active = this.activeCard;
    if (tileId !== 'lantern') return empty;
    if (!isInBounds(pos.x, pos.y)) return empty;
    if (active && !this.canPlaceCard(pos, active).valid) return empty;

    const { grid, landmarks } = this.copyNetworkWithout();
    const tile = grid[pos.y][pos.x];
    tile.tileId = 'lantern';
    tile.baseLightRadius = LANTERN_LIGHT_RADIUS;
    tile.isPutOut = false;
    const preview = recomputeNetwork(grid, landmarks, [], this.simTime, RUN_LINK_RANGE, true);
    const neighbors = tile.linkedNeighbors;
    const cycle = new Set<string>();
    // Follow existing links between each pair of neighbors, excluding the lantern being placed.
    const adjacency = (p: GridPos) => grid[p.y][p.x].linkedNeighbors;
    for (let i = 0; i < neighbors.length; i++) {
      const start = neighbors[i];
      const queue = [start];
      const visited = new Map<string, GridPos | null>([[tileKey(start.x, start.y), null]]);
      for (let j = 0; j < queue.length; j++) {
        for (const next of adjacency(queue[j])) {
          const key = tileKey(next.x, next.y);
          if (sameTile(next, pos) || visited.has(key)) continue;
          visited.set(key, queue[j]);
          queue.push(next);
        }
      }
      for (const end of neighbors.slice(i + 1)) {
        if (!visited.has(tileKey(end.x, end.y))) continue;
        cycle.add(linkId(pos, start));
        cycle.add(linkId(pos, end));
        let node = end;
        let prev = visited.get(tileKey(node.x, node.y));
        while (prev) {
          cycle.add(linkId(node, prev));
          node = prev;
          prev = visited.get(tileKey(node.x, node.y));
        }
      }
    }
    const newlyLooped = (p: GridPos) => {
      const old = this.grid[p.y][p.x];
      return !old.isConnectedToFire || !old.isInLightLoop;
    };
    return {
      relayRadius: tile.isConnectedToFire ? tile.baseLightRadius : undefined,
      neighborPositions: neighbors,
      wouldLightLandmarks: landmarks.filter((landmark, i) => landmark.isLit && !this.landmarks[i].isLit)
        .map((landmark) => landmark.name),
      loopEdges: preview.links.filter((edge) => cycle.has(edge.id)),
      loopBeneficiaries: this.getLoopBeneficiaries(grid).filter(newlyLooped),
      loopGround: grid.flat().filter((t) => t.isConnectedToFire && t.isInLightLoop && t.tileId === 'meadow' &&
        !t.landmarkId && !t.isCliff && t.terrain !== 'creek' && newlyLooped(t.gridPos)).map((t) => t.gridPos),
      darkenedPositions: grid.flat().filter((t) => !t.isConnectedToFire &&
        this.grid[t.gridPos.y][t.gridPos.x].isConnectedToFire).map((t) => t.gridPos),
      litPositions: grid.flat().filter((t) => t.isConnectedToFire &&
        !this.grid[t.gridPos.y][t.gridPos.x].isConnectedToFire).map((t) => t.gridPos),
    };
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
    this.cancelPlanningModes();
    this.syncHandAndSelection();
  }

  selectTile(pos: GridPos | null): void {
    this.selectedTilePos = pos;
  }

  selectSquad(_id: string | null): void {
    // No squads in this run.
  }

  handleTileLeftClick(pos: GridPos): boolean {
    if (this.phase !== 'DAY_PHASE' || !isInBounds(pos.x, pos.y)) return false;

    if (this.canLiftPath(pos)) return this.liftPath();
    if (this.redrawingPath) return this.placeActiveCardAt(pos);
    if (this.activeCard && this.placeActiveCardAt(pos)) return true;
    this.selectTile(pos);
    return false;
  }

  handleTileRightClick(_pos: GridPos): boolean {
    const wasAiming = !!(this.redrawingPath || this.selectedPathIndex !== null);
    this.handleEscape();
    return wasAiming;
  }

  canLiftPath(pos: GridPos): boolean {
    const tiles = this.pathheads[0]?.tiles;
    return this.phase === 'DAY_PHASE' && this.liftsLeft > 0 && !!tiles && tiles.length > WEAVE_MIN_PATH && sameTile(pos, tiles[0]);
  }

  /** Pick up the end of the path. The tile goes back to today's supply, or grows into brambles on Thorn Trail. */
  private liftPath(): boolean {
    const th = this.pathheads[0];
    const [tip, ...rest] = th.tiles;
    this.clearPlacedTile(this.grid[tip.y][tip.x]);
    this.pathheads = [{ ...th, tiles: rest }];
    this.liftsLeft--;
    if (this.flip === 'thorn') {
      const t = this.grid[tip.y][tip.x];
      if (t.terrain !== 'creek' && !t.isCliff) t.isBramble = true;
    } else {
      this.pathLeft++;
      this.pathCard ??= this.makeCard('path');
    }
    if (this.pathCard) this.selectedCardUid = this.pathCard.uid;
    this.cancelPlanningModes();
    this.recomputePathheadStats();
    this.recomputePathNetwork(false);
    this.wavePlan = this.buildWavePlan(this.day);
    this.syncHandAndSelection();
    return true;
  }

  private getWeaveBuildings(): PlacedBuilding[] {
    return this.grid.flat().filter((t) => this.isTower(t)).map((t) => ({
      pos: t.gridPos, kind: t.tileId === 'acorn_tower' ? 'acorn' as const : 'hive' as const,
    }));
  }

  /** Tonight as the board stands, or as it would be with `card` placed at `pos`. */
  planWeave(pos?: GridPos, card?: Card): WeavePlan {
    let path = this.pathheads[0].tiles;
    const buildings = this.getWeaveBuildings();
    let glow = 0;
    if (pos && card?.kind === 'path') {
      const placement = this.getPathPlacement(pos);
      if (placement) path = this.getProposedPathheads(pos, placement)[0].tiles;
    } else if (pos && card?.kind === 'lantern') {
      glow = LANTERN_LIGHT_RADIUS;
    } else if (pos && (card?.kind === 'acorn' || card?.kind === 'hive')) {
      buildings.push({ pos, kind: card.kind });
      glow = TILE_SPECS[card.tileId].baseLightRadius;
    }
    const lit = (p: GridPos) => {
      return (!!pos && glow > 0 && gridDist(p, pos) <= glow) || isPointLit(this.grid, this.landmarks, undefined, p.x, p.y);
    };
    return buildPlan(path, buildings, lit, weaveWave(this.day, this.runRaider, this.flip), this.runRaider, this.groundAt, this.flip);
  }

  /** Asking for the same raider again puts the marks away. */
  setHitView(view: HitChoice): void {
    this.hitView = this.hitView === view ? 'none' : view;
  }

  /** Moles matter on the map once they raid, or when the player asks about them. */
  private get showsMoles(): boolean {
    return this.phase === 'DAY_PHASE' && this.runRaider === 'mole'
      && (this.hitView === 'special' || this.weavePlan.falls.some((f) => f.kind === 'mole'));
  }

  /** Path tiles where Moles are still underground, while the marks show their view. */
  getTunnelTiles(): GridPos[] {
    if (!this.showsMoles) return [];
    const tiles = this.pathheads[0].tiles;
    return tiles.slice(0, moleTunnel(tiles.length));
  }

  private cancelPlanningModes(): void {
    this.redrawingPath = false;
    this.selectedPathIndex = null;
  }

  handleEscape(): void {
    this.cancelPlanningModes();
    this.updateHoverInfo();
  }

  setHoveredTile(pos: GridPos | null): void {
    this.hoveredTile = pos ? { x: pos.x, y: pos.y } : null;
    this.updateHoverInfo();
  }

  private landmarkHoverBenefit(name: string): string {
    const lm = this.landmarks.find((l) => l.name === name);
    return lm ? LANDMARK_SPECS[lm.landmarkId].benefit : '';
  }

  /** What each unlit Landmark would give, shown on the map while a Lantern is in hand. */
  getLandmarkRewards(): { pos: GridPos; text: string }[] {
    if (this.phase !== 'DAY_PHASE' || this.activeCard?.kind !== 'lantern' ||
      this.playsLeft <= 0 || this.redrawingPath) return [];
    return this.landmarks.filter((lm) => !lm.isLit)
      .map((lm) => ({ pos: { ...lm.gridPos }, text: LANDMARK_SPECS[lm.landmarkId].reward }));
  }

  private updateHoverInfo(): void {
    this.hoverInfo = null;
    if (this.phase !== 'DAY_PHASE' || !this.pathheads[0]) return;
    this.weavePlan = this.planWeave();
    const pos = this.hoveredTile;
    if (!pos || !isInBounds(pos.x, pos.y)) return;
    const active = this.activeCard;
    const hints: string[] = [];
    if (this.canLiftPath(pos)) {
      this.hoverInfo = { pos: { ...pos }, valid: true, hints: [this.flip === 'thorn' ? 'Click to turn this end of the path into brambles. You don’t get the tile back' : 'Click to pick this end of the path back up'] };
      return;
    }
    if (!active) {
      this.hoverInfo = { pos: { ...pos }, valid: false, hints };
      return;
    }
    const check = this.canPlaceCard(pos, active);
    if (check.valid) {
      const before = this.weavePlan;
      const after = this.planWeave(pos, active);
      this.weavePlan = after;
      const same = after.damage === before.damage && after.special.damage === before.special.damage;
      if (same && active.kind === 'path' && this.getWeaveBuildings().length) hints.push('No new hits here');
      else if (!same) {
        // Say what changes tonight, raider by raider
        const news = after.falls.flatMap((f) => {
          const was = before.falls.find((b) => b.kind === f.kind);
          const name = getEnemyName(f.kind, f.count);
          if (!was || (weaveShort(was) === weaveShort(f))) return [];
          return weaveShort(f) ? [`${name}: ${weaveShort(f)} more damage needed`] : [`Stops the ${name}`];
        });
        hints.push(...(news.length ? news : ['More damage, but nothing changes tonight']));
      }
      if (active.kind === 'path') {
        if (this.groundAt(pos) === 'bramble') hints.unshift(`Brambles: ${WEAVE_BRAMBLE_DAMAGE} damage, even in the dark`);
        else if (this.groundAt(pos) === 'high') hints.unshift(`High ground: raiders can be hit from ${WEAVE_CLIMB_REACH} tile farther`);
      } else if (active.kind !== 'lantern' && this.groundAt(pos) === 'high') hints.unshift('High ground: reaches 1 tile farther');
      if (active.kind === 'path' && !this.getValidHeadExtensions(pos).some((p) => !sameTile(p, pos))) hints.push('Dead end: the path can’t go on from here');
    }
    this.hoverInfo = { pos: { ...pos }, valid: check.valid, reason: check.reason, hints };
  }

  /** Where Moles come up on each open path; empty unless the run raider is the Mole. */
  getMoleSurfaceTiles(): GridPos[] {
    if (!this.showsMoles) return [];
    const seen = new Map<string, GridPos>();
    for (const th of this.pathheads) {
      if (th.activatesOnDay > this.day) continue;
      const tile = th.tiles[this.getMoleSurfaceIndex(th.tiles.length)];
      seen.set(tileKey(tile.x, tile.y), { ...tile });
    }
    return [...seen.values()];
  }

  getRunSnapshot(): Snapshot {
    const active = this.activeCard;
    const totalPathLength = this.pathheads.reduce((acc, th) => acc + th.tiles.length, 0);
    const est = this.computeIncomeBreakdown();
    const unplaceable = this.isActiveCardUnplaceable();

    return {
      flip: this.flip,
      pathLeft: this.pathLeft,
      liftsLeft: this.liftsLeft,
      weavePlan: this.weavePlan,
      hitView: this.hitView,
      phase: this.phase,
      day: this.day,
      maxDays: RUN_MAX_DAYS,
      seed: this.seed,
      mapArchetype: this.mapArchetype,
      fireHp: this.fireHp,
      fireMaxHp: this.fireMaxHp,
      berries: this.berries,
      estimatedIncome: est.totalEarned,
      skipCost: unplaceable ? 0 : getSkipCost(this.skipsToday),
      pocketCost: RUN_POCKET_COST,
      activeCard: active,
      pathCard: this.pathCard ? { ...this.pathCard } : null,
      handCards: this.handCards.map((c) => ({ ...c })),
      selectedCardUid: this.selectedCardUid,
      playsLeft: this.playsLeft,
      playsMax: this.playsMax,
      extraPlayCost: getExtraPlayCost(this.extraPlaysToday),
      bossArc: this.bossArc,
      runRaider: this.runRaider,
      moleSurfaceTiles: this.getMoleSurfaceTiles(),
      isEndless: this.isEndless,
      nextCard: this.nextCard,
      upcomingCards: this.handCards.filter((c) => c.uid !== active?.uid).map((c) => ({ ...c })),
      queueRemaining: (this.pathCard ? 1 : 0) + Math.min(this.playsLeft, this.handCards.length),
      queueTotal: this.queueTotal,
      pocketCard: this.pocketCard,
      deckCount: this.deck.length,
      discardCount: this.discard.length,
      activeCardUnplaceable: unplaceable,
      selectedPathIndex: this.selectedPathIndex,
      redrawingPath: this.redrawingPath,
      redrawPathIndices: this.getRedrawPathIndices(),
      pathheads: this.pathheads.map((th) => ({
        ...th,
        tiles: th.tiles.map((p) => ({ ...p })),
      })),
      totalPathLength,
      bridgeCount: this.getBridgeCount(),
      loopCount: this.loopCount,
      loopBeneficiaries: this.getLoopBeneficiaries().length,
      putOutLanternCount: this.getPutOutLanternCount(),
      dawnReport: this.dawnReport ? { ...this.dawnReport } : null,
      defenseSummary: this.defenseSummary,
      bossForecast: this.getBossForecast(this.phase === 'DAWN_PHASE' ? this.day + 1 : this.day),
      lightCount: this.links.length ? new Set(this.links.filter((l) => l.isLit).flatMap((l) => [tileKey(l.from.x, l.from.y), tileKey(l.to.x, l.to.y)])).size : 1,
      bossOutcome: this.bossOutcome,
      bossHealthLeft: this.bossHealthLeft,
      nextNightTitle: this.getNextNightComposition().title,
      nextNightEnemies: this.getNextNightEnemies(),
      landmarks: this.landmarks.map((lm) => ({ ...lm })),
      wavePlan: this.wavePlan,
      enemiesRemaining: this.getRemainingThreats(),
      enemiesTotal: this.enemiesTotal,
      nightProgress:
        this.phase === 'NIGHT_PHASE'
          ? Math.max(0, Math.min(1, (this.enemiesTotal - this.getRemainingThreats()) / Math.max(1, this.enemiesTotal)))
          : 0,
      speedPreference: this.speedPreference,
      isPaused: this.isPaused,
      muted: this.muted,
      hoverInfo: this.hoverInfo ? { ...this.hoverInfo, hints: [...this.hoverInfo.hints] } : null,
      stats: { ...this.stats },
      resultSummary: this.resultSummary,
    };
  }

  getSnapshot(): HudSnapshot {
    const active = this.activeCard;
    const hInfo = this.hoverInfo;
    const hTile =
      this.hoveredTile && isInBounds(this.hoveredTile.x, this.hoveredTile.y)
        ? this.grid[this.hoveredTile.y][this.hoveredTile.x]
        : null;

    return {
      phase: this.phase,
      frontierMode: false,
      splitUpgrades: false,
      squadUpgradesInDeck: false,
      deckUpgradeCard: null,
      upgradeableSquadIds: [],
      squadUpgradesRepeatable: false,
      day: this.day,
      maxDays: RUN_MAX_DAYS,
      fireHp: this.fireHp,
      fireMaxHp: this.fireMaxHp,
      berries: this.berries,
      startingBerries: RUN_STARTING_BERRIES,
      estimatedBerryIncome: this.computeIncomeBreakdown().totalEarned,
      berryCardMode: true,
      trainingAvailable: false,
      feastAvailable: false,
      placementsLeft: this.dayQueue.length,
      maxPlacementsPerDay: this.queueTotal,
      hand: this.hand,
      selectedCardUid: this.selectedCardUid,
      selectedTilePos: this.selectedTilePos,
      selectedTileUpgrade: null,
      selectedTileRepairCost: null,
      repairCostPerTile: 0,
      brokenTileCount: this.getPutOutLanternCount(),
      selectedSquadId: null,
      armedAbilitySquadId: null,
      charterId: 'fire_guards',
      victoryPath: this.phase === 'VICTORY' ? 'firekeeper' : null,
      illuminationStreak: 0,
      illuminationGoal: 3,
      harvestWinMode: 'off',
      harvestStreak: 0,
      harvestDawnThreshold: 99,
      harvestDawnStreakGoal: 3,
      firePos: { ...this.firePos },
      harvestOffered: 0,
      harvestGoal: 90,
      feastOfferingStep: 15,
      allLandmarksLit: this.landmarks.every((lm) => lm.isLit),
      squads: [],
      enemiesRemaining: this.getRemainingThreats(),
      enemiesTotal: this.enemiesTotal,
      wavePlan: this.wavePlan,
      landmarks: this.landmarks,
      linksLitCount: this.links.filter((t) => t.isLit).length,
      putOutLanternCount: this.getPutOutLanternCount(),
      timeScale: this.timeScale,
      speedPreference: this.speedPreference,
      isPaused: this.isPaused,
      isSlowMo: false,
      hoveredTile: this.hoveredTile,
      hoveredTileInfo: hTile
        ? {
            tileId: hTile.tileId,
            terrain: hTile.terrain,
            isConnected: hTile.isConnectedToFire,
            isPutOut: hTile.isPutOut,
            hp: hTile.hp,
            maxHp: hTile.maxHp,
            isCliff: hTile.isCliff,
            isHighGround: hTile.elevation >= HIGH_GROUND_ELEVATION,
            canPlaceSelectedCard: hInfo?.valid ?? false,
            placeReason: hInfo?.reason,
            willAutoBridge:
              active?.kind === 'path' && hTile.terrain === 'creek' && (hInfo?.valid ?? false),
            isInLightLoop: hTile.isInLightLoop,
          }
        : null,
      dawnReport: null,
      activeBoons: [],
      activePacts: [],
      runModifier: null,
      pendingBoonChoices: [],
      pendingSpecialChoices: [],
      specialCardCosts: {
        beacon_lantern: 0,
        watchfire: 0,
        riverside_patch: 0,
        bramble_patch: 0,
        lookout_tower: 0,
        briar_hive: 0,
        prism_post: 0,
      },
      unlockedSpecialCards: [],
      seasonTheme: 'autumn',
      mapArchetype: this.mapArchetype,
      seed: this.seed,
      endlessMode: this.isEndless,
      discoveredIds: [],
      rerollCost: getSkipCost(this.skipsToday),
      repairCost: 0,
      needsRepair: false,
      upgradeCost: 0,
      squadUpgradeCosts: {},
      squadTrainingPreviews: {},
      objectiveText: active ? `Place ${active.name}` : 'Ring the bell for night.',
      nightProgress:
        this.phase === 'NIGHT_PHASE'
          ? Math.max(0, Math.min(1, (this.enemiesTotal - this.getRemainingThreats()) / Math.max(1, this.enemiesTotal)))
          : 0,
      muted: this.muted,
    };
  }
}
