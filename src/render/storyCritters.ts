// Badger, Hare, Otter and Squirrel are neighbors who share the clearing. They are
// scenery: they stroll on lit ground, never take a click, and nothing here reads
// or changes the game's rules or random numbers.
import * as THREE from 'three';
import { CARDINAL_DIRS, FIRE_POS, gridDist, gridToWorld } from '../game/constants';
import type { GridPos, LandmarkKind, LandmarkNode, SquadSpecies, TileNode } from '../game/types';
import { bridgeDeckHeight } from './villageLayout';
import { disposeObject3D } from './meshes/tileMeshes';
import { buildCritterFigure, updateCritterFigure, type CritterFigure } from './meshes/unitMeshes';
import type { PainterlyUniforms } from './shaders/painterlyShader';

const SPECIES: readonly SquadSpecies[] = ['badger', 'hare', 'otter', 'squirrel'];
const STROLL_SPEED = 0.55;
const HURRY_SPEED = 1.6;
/** A walk covers a few tiles at most, so they drift toward favorite spots. */
const WALK_STEPS = 3;
/** How near a raider has to be before a neighbour turns to watch it. */
const WATCH_TILES = 5;

/** A side of a tile for each, for gathering round the Fire or squeezing in beside a building. */
const CORNERS: Record<SquadSpecies, { dx: number; dz: number }> = {
  badger: { dx: -0.46, dz: 0.38 },
  hare: { dx: 0.42, dz: -0.34 },
  otter: { dx: -0.42, dz: -0.32 },
  squirrel: { dx: 0.02, dz: 0.52 },
};

export interface StoryCritterContext {
  phase: string;
  firePos: GridPos;
  grid: TileNode[][];
  landmarks: LandmarkNode[];
  nightFactor: number;
  fireHp: number;
  fireMaxHp: number;
  reducedMotion: boolean;
  /** Spots currently marked for placement. */
  marked: readonly GridPos[];
  getElevation: (gx: number, gy: number) => number;
  /** Raiders on the map, in world units. */
  raiders: readonly { x: number; z: number }[];
}

interface CritterActor {
  species: SquadSpecies;
  figure: CritterFigure;
  position: THREE.Vector3;
  /** Where it is heading, or resting. Null before it first appears. */
  tile: GridPos | null;
  route: { tile: GridPos; point: THREE.Vector3 }[];
  /** True when every free spot was marked, so a marked one is accepted. */
  onMarked: boolean;
  /** True when no spot was free, so it waits at the side of a building. */
  squeezed: boolean;
  wait: number;
  retry: number;
  hurry: boolean;
  facing: number;
  /** Tiles a second right now; it speeds up and slows down rather than jumping to it. */
  pace: number;
  fear: number;
  hopTimer: number;
  walks: number;
  /** A Lantern that just lit up, which the Hare goes to see. */
  interest: GridPos | null;
}

const same = (a: GridPos, b: GridPos) => a.x === b.x && a.y === b.y;
const isTrail = (t: TileNode) => t.tileId === 'path' || t.tileId === 'bridge';

/** Lit ground with nothing built on it. At night, raiders' paths are off limits. */
function isOpen(grid: TileNode[][], pos: GridPos, night: boolean): boolean {
  const t = grid[pos.y]?.[pos.x];
  if (!t || t.isCliff || t.landmarkId || !t.isConnectedToFire) return false;
  if (isTrail(t)) return !night;
  return t.tileId === 'meadow' && t.terrain !== 'creek';
}

function besides(grid: TileNode[][], pos: GridPos, test: (t: TileNode) => boolean): boolean {
  for (let y = pos.y - 1; y <= pos.y + 1; y++) {
    for (let x = pos.x - 1; x <= pos.x + 1; x++) {
      const t = grid[y]?.[x];
      if (t && (x !== pos.x || y !== pos.y) && test(t)) return true;
    }
  }
  return false;
}

/** Stable scatter, so a walk never depends on the game's random numbers. */
function scatter(a: number, b: number): number {
  const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return v - Math.floor(v);
}

export class StoryCritters {
  public readonly group = new THREE.Group();
  private shared: PainterlyUniforms;
  private actors: CritterActor[] = [];
  private cowerTimer = 0;
  private wasNight = false;

  constructor(shared: PainterlyUniforms) {
    this.shared = shared;
    this.group.name = 'story_critters';
  }

  public notifyLanternAction(pos: GridPos, relit: boolean): void {
    const hare = this.actors.find((a) => a.species === 'hare');
    if (!hare) return;
    hare.interest = { ...pos };
    hare.wait = 0;
    hare.route.length = 0;
    hare.hurry = true;
    hare.hopTimer = relit ? 0.45 : 0.32;
  }

  public notifyLanternPutOut(): void {
    this.cowerTimer = Math.max(this.cowerTimer, 0.8);
  }

  public notifyLandmarkLit(): void {
    for (const a of this.actors) a.hopTimer = 0.45;
  }

  public notifyFireDamaged(): void {
    this.cowerTimer = 1.6;
  }

  public notifyDawn(): void {
    for (const a of this.actors) a.hopTimer = 0.5;
  }

  public clear(): void {
    for (const a of this.actors) {
      this.group.remove(a.figure.group);
      disposeObject3D(a.figure.group);
    }
    this.actors = [];
    this.cowerTimer = 0;
  }

  public dispose(): void {
    this.clear();
  }

  private ensureCast(): void {
    if (this.actors.length) return;
    this.actors = SPECIES.map((species) => {
      const figure = buildCritterFigure(this.shared, species, `neighbor_${species}`);
      this.group.add(figure.group);
      return {
        species, figure, position: new THREE.Vector3(), tile: null, route: [], onMarked: false, squeezed: false,
        wait: 0, retry: 0, hurry: false, facing: 0.45, pace: 0, fear: 0, hopTimer: 0, walks: 0, interest: null,
      };
    });
  }

  private preference(a: CritterActor, ctx: StoryCritterContext, pos: GridPos): number {
    const { grid } = ctx;
    const tile = grid[pos.y][pos.x];
    const fromFire = gridDist(pos, ctx.firePos ?? FIRE_POS);
    const near = (...ids: LandmarkKind[]) => ctx.landmarks.some((l) =>
      l.isLit && ids.includes(l.landmarkId) && gridDist(l.gridPos, pos) <= 1.5);

    if (a.species === 'badger') {
      return -fromFire * 0.9 + (near('sunken_bell', 'blackberry_bush', 'old_bee_house') ? 1 : 0);
    }
    let score = -fromFire * 0.15;
    if (a.species === 'hare') {
      if (besides(grid, pos, (t) => t.tileId === 'lantern' && t.isConnectedToFire && !t.isPutOut)) score += 2.5;
      if (tile.isInLightLoop) score += 1;
      if (a.interest && gridDist(a.interest, pos) <= 1.5) score += 8;
    } else if (a.species === 'otter') {
      if (CARDINAL_DIRS.some((d) => grid[pos.y + d.y]?.[pos.x + d.x]?.terrain === 'creek')) score += 2.5;
      if (near('old_watermill')) score += 1.5;
    } else {
      if (besides(grid, pos, (t) => t.tileId === 'acorn_tower')) score += 2.5;
      if (near('hollow_oak')) score += 1.5;
    }
    return score;
  }

  private waypoint(ctx: StoryCritterContext, pos: GridPos, dx: number, dz: number) {
    const w = gridToWorld(pos.x, pos.y);
    const deck = ctx.grid[pos.y]?.[pos.x]?.tileId === 'bridge' ? bridgeDeckHeight(0) : 0;
    return { tile: pos, point: new THREE.Vector3(w.x + dx, ctx.getElevation(pos.x, pos.y) + deck, w.z + dz) };
  }

  /** Pick the next resting spot and the way there, avoiding buildings and the dark. */
  private plan(a: CritterActor, index: number, ctx: StoryCritterContext, night: boolean): void {
    const { grid } = ctx;
    const taken = (p: GridPos) => this.actors.some((o) => o !== a && o.tile && same(o.tile, p));
    const marked = (p: GridPos) => ctx.marked.some((m) => same(m, p));

    // Spots reachable on foot from where it stands now.
    const start = a.tile && (a.route[0]?.tile ?? a.tile);
    const spots: { pos: GridPos; from: number; steps: number }[] = [];
    if (start) {
      spots.push({ pos: start, from: -1, steps: 0 });
      const seen = new Set([`${start.x},${start.y}`]);
      for (let i = 0; i < spots.length; i++) {
        for (const d of CARDINAL_DIRS) {
          const pos = { x: spots[i].pos.x + d.x, y: spots[i].pos.y + d.y };
          const key = `${pos.x},${pos.y}`;
          if (seen.has(key) || !isOpen(grid, pos, night)) continue;
          seen.add(key);
          spots.push({ pos, from: i, steps: spots[i].steps + 1 });
        }
      }
    }
    // They may cross the road but never stop on it: the player needs to see it
    const free = (s: { pos: GridPos }) => isOpen(grid, s.pos, night) && !isTrail(grid[s.pos.y][s.pos.x]) && !taken(s.pos);
    let choices = spots.filter(free);
    // First appearance, or cut off (a new map, or its ground went dark).
    const jump = !choices.length;
    if (jump) {
      choices = grid.flat().map((t) => ({ pos: t.gridPos, from: -1, steps: 0 })).filter(free);
    }
    a.squeezed = !choices.length;
    if (a.squeezed) return this.squeeze(a, ctx, night);

    a.walks++;
    let best: (typeof choices)[number] | null = null;
    let bestScore = -Infinity;
    for (const c of choices) {
      const score = this.preference(a, ctx, c.pos)
        + scatter(index + 1, a.walks * 131 + c.pos.x * 11 + c.pos.y) * 2
        - c.steps * 0.2 - (!jump && c.steps === 0 ? 0.8 : 0) - (marked(c.pos) ? 20 : 0);
      if (score > bestScore) {
        best = c;
        bestScore = score;
      }
    }
    a.wait = 2.5 + scatter(index + 7, a.walks) * 4;
    if (!best) return;

    const way: GridPos[] = [best.pos];
    for (let i = best.from; i > 0; i = spots[i].from) way.unshift(spots[i].pos);
    // Stop partway on a long trip.
    let length = way.length;
    while (length > WALK_STEPS) length--;
    while (length < way.length && (taken(way[length - 1]) || marked(way[length - 1]) || !isOpen(grid, way[length - 1], night))) length++;
    way.length = length;

    const end = way[way.length - 1];
    if (a.interest && gridDist(a.interest, end) <= 1.5) a.interest = null;
    a.tile = end;
    a.onMarked = marked(end);
    a.route = way.map((pos) => same(pos, end)
      ? this.waypoint(ctx, pos, (scatter(index + 3, a.walks) - 0.5) * 0.45, (scatter(index + 5, a.walks) - 0.5) * 0.45)
      : this.waypoint(ctx, pos, 0, 0));
    if (jump) {
      a.position.copy(a.route[a.route.length - 1].point);
      a.route.length = 0;
      a.hopTimer = 0.36;
    }
  }

  /** A crowded village can leave no free spot. Wait at the side of the nearest lit tile off the paths. */
  private squeeze(a: CritterActor, ctx: StoryCritterContext, night: boolean): void {
    const from = a.tile ?? ctx.firePos ?? FIRE_POS;
    const spot = ctx.grid.flat()
      .filter((t) => t.isConnectedToFire && !t.isCliff && t.terrain !== 'creek' && !(night && isTrail(t)))
      .sort((x, y) => gridDist(x.gridPos, from) - gridDist(y.gridPos, from))[0];
    a.wait = 2.5;
    if (!spot) return;
    const corner = CORNERS[a.species];
    const way = this.waypoint(ctx, spot.gridPos, corner.dx, corner.dz);
    a.route.length = 0;
    if (a.tile && gridDist(a.tile, spot.gridPos) <= 2) a.route.push(way);
    else a.position.copy(way.point);
    a.tile = spot.gridPos;
  }

  public update(ctx: StoryCritterContext, time: number, dt: number): void {
    const step = Math.min(0.1, Math.max(0.001, dt));
    this.ensureCast();
    this.cowerTimer = Math.max(0, this.cowerTimer - step);

    const night = ctx.phase === 'NIGHT_PHASE';
    const victory = ctx.phase === 'VICTORY';
    const nightFell = night && !this.wasNight;
    this.wasNight = night;
    const fireLow = ctx.phase === 'DAY_PHASE' && ctx.fireHp <= Math.max(3, Math.floor(ctx.fireMaxHp * 0.35));

    this.actors.forEach((a, index) => {
      const still = ctx.reducedMotion;
      a.retry -= step;
      if (victory) {
        const ring = CORNERS[a.species];
        const fire = ctx.firePos ?? FIRE_POS;
        if (!a.tile || !same(a.tile, fire)) {
          a.tile = fire;
          a.route = [this.waypoint(ctx, fire, ring.dx, ring.dz)];
          a.hurry = true;
        }
      } else {
        // Leave at once if night falls, or the spot gets built on, marked or dark.
        const blocked = !a.tile || (!a.squeezed && (!isOpen(ctx.grid, a.tile, night) ||
          (!a.onMarked && ctx.marked.some((m) => same(m, a.tile!))) ||
          (a.route.length > 1 && !isOpen(ctx.grid, a.route[0].tile, night))));
        if (nightFell || (blocked && a.retry <= 0)) {
          a.hurry = night;
          a.retry = 0.3;
          this.plan(a, index, ctx, night);
        } else if (!still && !a.route.length && this.cowerTimer === 0) {
          a.wait -= step;
          if (a.wait <= 0) this.plan(a, index, ctx, night);
        }
      }

      const next = a.route[0];
      let moving = false;
      let heading = still ? 0.45 : 0.45 + Math.sin(time * 0.5 + a.figure.jitter.procPhase) * 0.35;
      if (next && still) {
        a.position.copy(a.route[a.route.length - 1].point);
        a.route.length = 0;
      } else if (next) {
        const dx = next.point.x - a.position.x;
        const dz = next.point.z - a.position.z;
        const left = Math.hypot(dx, dz);
        const full = a.hurry ? HURRY_SPEED : STROLL_SPEED;
        const settle = a.route.length === 1 ? Math.min(full, 0.14 + left * 2.2) : full;
        a.pace += (settle - a.pace) * Math.min(1, step * 6);
        const reach = a.pace * step;
        if (left <= reach) {
          a.position.x = next.point.x;
          a.position.z = next.point.z;
          a.route.shift();
          if (!a.route.length) a.hurry = false;
        } else {
          a.position.x += (dx / left) * reach;
          a.position.z += (dz / left) * reach;
        }
        a.position.y += (next.point.y - a.position.y) * Math.min(1, step * 8);
        moving = true;
        heading = Math.atan2(dx, dz);
      }
      if (!moving) a.pace = 0;
      // Standing still at night, it keeps an eye on whatever is coming, and shrinks from anything close
      let fear = 0;
      if (!moving && !still && night) {
        let near = WATCH_TILES;
        for (const r of ctx.raiders) {
          const far = Math.hypot(r.x - a.position.x, r.z - a.position.z);
          if (far >= near) continue;
          near = far;
          heading = Math.atan2(r.x - a.position.x, r.z - a.position.z);
        }
        fear = Math.max(0, 1 - near / 2) * 0.6;
      }
      a.fear += (fear - a.fear) * Math.min(1, step * 5);
      // Turn the short way round.
      const turn = Math.atan2(Math.sin(heading - a.facing), Math.cos(heading - a.facing));
      a.facing += turn * (still ? 1 : Math.min(1, step * 8));

      a.hopTimer = Math.max(0, a.hopTimer - step);
      const hop = still ? 0 : Math.max(
        victory ? Math.abs(Math.sin(time * 4.2 + a.figure.jitter.procPhase)) * 0.072 : 0,
        a.hopTimer > 0 ? Math.sin(Math.min(1, a.hopTimer / 0.5) * Math.PI) * 0.1 : 0,
      );
      a.figure.group.visible = a.tile !== null;
      a.figure.group.position.copy(a.position);
      a.figure.group.rotation.y = a.facing;
      updateCritterFigure(a.figure, time, step, {
        moving,
        nightFactor: ctx.nightFactor,
        hop,
        cower: Math.max(a.fear, this.cowerTimer > 0 ? 0.55 : fireLow ? 0.25 : 0),
        plain: still,
      });
    });
  }
}
