import * as THREE from 'three';
import { FIRE_POS, GRID_SIZE, CARDINAL_DIRS, gridDist, gridToWorld } from '../game/constants';
import { isTileLitByPosition } from '../game/network';
import type { GridPos, LandmarkNode, LightLink, SquadSpecies, TileNode } from '../game/types';
import type { KeeperId } from '../game/runTypes';
import { bridgeDeckHeight } from './villageLayout';
import { disposeObject3D } from './meshes/tileMeshes';
import { buildCritterFigure, updateCritterFigure, type CritterFigure } from './meshes/unitMeshes';
import type { PainterlyUniforms } from './shaders/painterlyShader';

const ALL_SPECIES: readonly SquadSpecies[] = ['badger', 'hare', 'otter', 'squirrel'];

export interface StoryCritterContext {
  keeperId: KeeperId;
  phase: string;
  firePos: GridPos;
  grid: TileNode[][];
  landmarks: LandmarkNode[];
  links: LightLink[];
  nightFactor: number;
  fireHp: number;
  fireMaxHp: number;
  reducedMotion: boolean;
  getElevation: (gx: number, gy: number) => number;
}

interface CritterActor {
  species: SquadSpecies;
  isKeeper: boolean;
  figure: CritterFigure;
  worldPos: THREE.Vector3;
  facing: number;
  scaleFactor: number;
  initialized: boolean;
  pulseTimer: number;
  hopTimer: number;
  dashTarget: GridPos | null;
  dashHold: number;
  homeKey: string | null;
}

function tileCenterOffset(tile: TileNode, isKeeper: boolean): { dx: number; dz: number } {
  if (tile.tileId === 'fire') {
    return isKeeper ? { dx: 0.42, dz: 0.34 } : { dx: -0.34, dz: 0.36 };
  }
  if (tile.tileId === 'acorn_tower' || tile.tileId === 'beehive' || tile.tileId === 'lantern') {
    return { dx: 0.32, dz: 0.3 };
  }
  if (tile.landmarkId) {
    return { dx: 0.38, dz: 0.34 };
  }
  return { dx: 0.24, dz: 0.22 };
}

function isTileLit(grid: TileNode[][], pos: GridPos): boolean {
  const tile = grid[pos.y]?.[pos.x];
  if (!tile) return false;
  if (tile.tileId === 'fire') return true;
  if (tile.isConnectedToFire && !tile.isPutOut) return true;
  return isTileLitByPosition(grid, pos);
}

function isAdjacentToCreek(grid: TileNode[][], pos: GridPos): boolean {
  return CARDINAL_DIRS.some((d) => grid[pos.y + d.y]?.[pos.x + d.x]?.terrain === 'creek');
}

export class StoryCritters {
  public readonly group = new THREE.Group();
  private shared: PainterlyUniforms;
  private keeper: CritterActor | null = null;
  private neighbors = new Map<SquadSpecies, CritterActor>();
  private lastKeeperId: KeeperId | null = null;
  private cowerTimer = 0;

  constructor(shared: PainterlyUniforms) {
    this.shared = shared;
    this.group.name = 'story_critters';
  }

  public notifyLanternAction(pos: GridPos, relit: boolean): void {
    if (!this.keeper) return;
    if (this.keeper.species === 'hare') {
      this.keeper.dashTarget = { ...pos };
      this.keeper.dashHold = relit ? 1.6 : 1.0;
      this.keeper.pulseTimer = 0.35;
      this.keeper.hopTimer = 0.45;
    } else if (relit) {
      this.keeper.hopTimer = 0.32;
    }
  }

  public notifyLanternPutOut(): void {
    if (!this.keeper) return;
    if (this.keeper.species === 'badger') {
      this.keeper.pulseTimer = 0.4;
      this.keeper.hopTimer = 0.35;
    } else {
      this.cowerTimer = Math.max(this.cowerTimer, 0.8);
    }
  }

  public notifyLandmarkLit(): void {
    if (this.keeper) this.keeper.hopTimer = 0.48;
    for (const n of this.neighbors.values()) {
      if (n.scaleFactor > 0.25) n.hopTimer = 0.42;
    }
  }

  public notifyFireDamaged(): void {
    this.cowerTimer = 1.6;
  }

  public notifyDawn(): void {
    if (this.keeper) this.keeper.hopTimer = 0.55;
    for (const n of this.neighbors.values()) {
      if (n.scaleFactor > 0.25) n.hopTimer = 0.48;
    }
  }

  public clear(): void {
    if (this.keeper) {
      this.group.remove(this.keeper.figure.group);
      disposeObject3D(this.keeper.figure.group);
      this.keeper = null;
    }
    for (const n of this.neighbors.values()) {
      this.group.remove(n.figure.group);
      disposeObject3D(n.figure.group);
    }
    this.neighbors.clear();
    this.lastKeeperId = null;
    this.cowerTimer = 0;
  }

  public dispose(): void {
    this.clear();
  }

  private ensureCast(keeperId: KeeperId): void {
    if (this.lastKeeperId === keeperId && this.keeper) return;
    this.clear();
    this.lastKeeperId = keeperId;

    const keeperFig = buildCritterFigure(this.shared, keeperId, `keeper_${keeperId}`, 1.18, keeperId === 'hare');
    this.group.add(keeperFig.group);
    this.keeper = {
      species: keeperId,
      isKeeper: true,
      figure: keeperFig,
      worldPos: new THREE.Vector3(),
      facing: 0.45,
      scaleFactor: 1,
      initialized: false,
      pulseTimer: 0,
      hopTimer: 0,
      dashTarget: null,
      dashHold: 0,
      homeKey: null,
    };

    for (const sp of ALL_SPECIES) {
      if (sp === keeperId) continue;
      const fig = buildCritterFigure(this.shared, sp, `neighbor_${sp}`, 0.92, sp === 'hare');
      fig.group.visible = false;
      this.group.add(fig.group);
      this.neighbors.set(sp, {
        species: sp,
        isKeeper: false,
        figure: fig,
        worldPos: new THREE.Vector3(),
        facing: 0,
        scaleFactor: 0,
        initialized: false,
        pulseTimer: 0,
        hopTimer: 0,
        dashTarget: null,
        dashHold: 0,
        homeKey: null,
      });
    }
  }

  private pickKeeperTarget(ctx: StoryCritterContext): { pos: GridPos; dx: number; dz: number; elevated?: number } {
    const fire = ctx.firePos ?? FIRE_POS;
    const isNight = ctx.phase === 'NIGHT_PHASE';
    if (ctx.phase === 'TITLE' || ctx.phase === 'VICTORY') {
      return { pos: fire, dx: 0.46, dz: 0.42 };
    }

    if (ctx.keeperId === 'hare' && this.keeper?.dashTarget) {
      const t = ctx.grid[this.keeper.dashTarget.y]?.[this.keeper.dashTarget.x];
      if (t) {
        return { pos: this.keeper.dashTarget, dx: 0.3, dz: 0.3 };
      }
      this.keeper.dashTarget = null;
    }

    const tiles = ctx.grid.flat();
    if (ctx.keeperId === 'badger') {
      const barricade = tiles
        .filter((t) => t.pathSpecialId === 'barricade' && isTileLit(ctx.grid, t.gridPos))
        .sort((a, b) => gridDist(a.gridPos, fire) - gridDist(b.gridPos, fire))[0];
      if (barricade && isNight) {
        return { pos: barricade.gridPos, dx: 0.28, dz: 0.26 };
      }
      return { pos: fire, dx: 0.44, dz: 0.38 };
    }

    if (ctx.keeperId === 'otter') {
      const bridge = tiles
        .filter((t) => t.tileId === 'bridge' && isTileLit(ctx.grid, t.gridPos))
        .sort((a, b) => {
          const aSpec = a.pathSpecialId === 'lantern_bridge' ? 0 : 1;
          const bSpec = b.pathSpecialId === 'lantern_bridge' ? 0 : 1;
          return aSpec - bSpec || gridDist(a.gridPos, fire) - gridDist(b.gridPos, fire);
        })[0];
      if (bridge) {
        return { pos: bridge.gridPos, dx: 0.14, dz: 0.28 };
      }
      const patch = tiles
        .filter((t) => t.tileId === 'berry_patch' && isAdjacentToCreek(ctx.grid, t.gridPos) && isTileLit(ctx.grid, t.gridPos))
        .sort((a, b) => gridDist(a.gridPos, fire) - gridDist(b.gridPos, fire))[0];
      if (patch) return { pos: patch.gridPos, dx: 0.28, dz: 0.24 };
      return { pos: fire, dx: 0.42, dz: 0.38 };
    }

    if (ctx.keeperId === 'squirrel') {
      const tower = tiles
        .filter((t) => t.tileId === 'acorn_tower' && isTileLit(ctx.grid, t.gridPos))
        .sort((a, b) => {
          const aScore = (a.specialCardId === 'lookout_tower' ? 10 : 0) + (a.elevation > 0.1 ? 5 : 0);
          const bScore = (b.specialCardId === 'lookout_tower' ? 10 : 0) + (b.elevation > 0.1 ? 5 : 0);
          return bScore - aScore || gridDist(a.gridPos, fire) - gridDist(b.gridPos, fire);
        })[0];
      if (tower) {
        return { pos: tower.gridPos, dx: 0.28, dz: 0.28 };
      }
      return { pos: fire, dx: 0.44, dz: 0.36 };
    }

    // Hare default: hover near a lit lantern slightly out from the Fire if one exists
    const lantern = tiles
      .filter((t) => t.tileId === 'lantern' && t.isConnectedToFire && !t.isPutOut)
      .sort((a, b) => gridDist(a.gridPos, fire) - gridDist(b.gridPos, fire))[0];
    if (lantern && gridDist(lantern.gridPos, fire) <= 3.5) {
      return { pos: lantern.gridPos, dx: 0.3, dz: 0.28 };
    }
    return { pos: fire, dx: 0.44, dz: 0.38 };
  }

  private pickNeighborTarget(
    species: SquadSpecies,
    ctx: StoryCritterContext,
    usedKeys: Set<string>,
  ): { pos: GridPos; dx: number; dz: number } | null {
    const fire = ctx.firePos ?? FIRE_POS;

    // On Victory, every animal gathers around the Fire to celebrate the full dawn wash!
    if (ctx.phase === 'VICTORY') {
      const ring: Record<SquadSpecies, { dx: number; dz: number }> = {
        badger: { dx: -0.46, dz: 0.38 },
        hare: { dx: 0.42, dz: -0.34 },
        otter: { dx: -0.42, dz: -0.32 },
        squirrel: { dx: 0.02, dz: 0.52 },
      };
      return { pos: fire, ...ring[species] };
    }
    if (ctx.phase === 'TITLE') return null;

    const tiles = ctx.grid.flat();
    const available = (pos: GridPos) => !usedKeys.has(`${pos.x},${pos.y}`);

    if (species === 'squirrel') {
      const oak = ctx.landmarks.find((lm) => lm.landmarkId === 'hollow_oak' && lm.isLit && available(lm.gridPos));
      if (oak) return { pos: oak.gridPos, ...tileCenterOffset(ctx.grid[oak.gridPos.y][oak.gridPos.x], false) };
      const tower = tiles
        .filter((t) => t.tileId === 'acorn_tower' && isTileLit(ctx.grid, t.gridPos) && available(t.gridPos))
        .sort((a, b) => b.elevation - a.elevation || gridDist(a.gridPos, fire) - gridDist(b.gridPos, fire))[0];
      if (tower) return { pos: tower.gridPos, dx: -0.3, dz: 0.28 };
      return null;
    }

    if (species === 'otter') {
      const mill = ctx.landmarks.find((lm) => lm.landmarkId === 'old_watermill' && lm.isLit && available(lm.gridPos));
      if (mill) return { pos: mill.gridPos, ...tileCenterOffset(ctx.grid[mill.gridPos.y][mill.gridPos.x], false) };
      const bridge = tiles
        .filter((t) => t.tileId === 'bridge' && isTileLit(ctx.grid, t.gridPos) && available(t.gridPos))
        .sort((a, b) => gridDist(a.gridPos, fire) - gridDist(b.gridPos, fire))[0];
      if (bridge) return { pos: bridge.gridPos, dx: -0.18, dz: 0.26 };
      const creekPatch = tiles
        .filter((t) => t.tileId === 'berry_patch' && isAdjacentToCreek(ctx.grid, t.gridPos) && isTileLit(ctx.grid, t.gridPos) && available(t.gridPos))
        .sort((a, b) => gridDist(a.gridPos, fire) - gridDist(b.gridPos, fire))[0];
      if (creekPatch) return { pos: creekPatch.gridPos, dx: -0.28, dz: 0.24 };
      return null;
    }

    if (species === 'hare') {
      const loopTile = tiles
        .filter((t) => t.isInLightLoop && t.tileId !== 'fire' && isTileLit(ctx.grid, t.gridPos) && available(t.gridPos))
        .sort((a, b) => gridDist(a.gridPos, fire) - gridDist(b.gridPos, fire))[0];
      if (loopTile) return { pos: loopTile.gridPos, dx: -0.3, dz: 0.26 };
      const lantern = tiles
        .filter((t) => t.tileId === 'lantern' && t.isConnectedToFire && !t.isPutOut && available(t.gridPos))
        .sort((a, b) => gridDist(b.gridPos, fire) - gridDist(a.gridPos, fire))[0];
      if (lantern) return { pos: lantern.gridPos, dx: -0.28, dz: 0.26 };
      return null;
    }

    // Badger neighbor
    const landmark = ctx.landmarks.find(
      (lm) => (lm.landmarkId === 'sunken_bell' || lm.landmarkId === 'blackberry_bush' || lm.landmarkId === 'old_bee_house') &&
        lm.isLit && available(lm.gridPos),
    );
    if (landmark) return { pos: landmark.gridPos, ...tileCenterOffset(ctx.grid[landmark.gridPos.y][landmark.gridPos.x], false) };
    const patch = tiles
      .filter((t) => t.tileId === 'berry_patch' && isTileLit(ctx.grid, t.gridPos) && available(t.gridPos))
      .sort((a, b) => gridDist(a.gridPos, fire) - gridDist(b.gridPos, fire))[0];
    if (patch) return { pos: patch.gridPos, dx: -0.28, dz: 0.28 };
    return null;
  }

  private targetWorldPoint(ctx: StoryCritterContext, pos: GridPos, dx: number, dz: number): THREE.Vector3 {
    const gx = Math.max(0, Math.min(GRID_SIZE - 1, pos.x));
    const gy = Math.max(0, Math.min(GRID_SIZE - 1, pos.y));
    const tile = ctx.grid[gy][gx];
    const w = gridToWorld(gx, gy);
    let y = ctx.getElevation(gx, gy);
    if (tile.tileId === 'bridge') {
      y += bridgeDeckHeight(0);
    }
    return new THREE.Vector3(w.x + dx, y, w.z + dz);
  }

  public update(ctx: StoryCritterContext, time: number, dt: number): void {
    const clampedDt = Math.min(0.1, Math.max(0.001, dt));
    this.ensureCast(ctx.keeperId);
    if (this.cowerTimer > 0) this.cowerTimer = Math.max(0, this.cowerTimer - clampedDt);

    const usedKeys = new Set<string>();
    const fireLow = ctx.fireHp <= Math.max(3, Math.floor(ctx.fireMaxHp * 0.35));

    // Update chosen Keeper
    if (this.keeper) {
      const k = this.keeper;
      if (k.dashTarget) {
        const targetPt = this.targetWorldPoint(ctx, k.dashTarget, 0.3, 0.3);
        if (k.worldPos.distanceTo(targetPt) < 0.08) {
          k.dashHold -= clampedDt;
          if (k.dashHold <= 0) k.dashTarget = null;
        }
      }

      const target = this.pickKeeperTarget(ctx);
      usedKeys.add(`${target.pos.x},${target.pos.y}`);
      const desired = this.targetWorldPoint(ctx, target.pos, target.dx, target.dz);
      if (!k.initialized || ctx.reducedMotion) {
        k.worldPos.copy(desired);
        k.initialized = true;
      }

      const speed = k.dashTarget ? 4.8 : k.species === 'hare' ? 2.4 : 1.7;
      const dx = desired.x - k.worldPos.x;
      const dz = desired.z - k.worldPos.z;
      const dist = Math.hypot(dx, dz);
      const moving = dist > 0.05;
      if (moving) {
        const step = Math.min(dist, speed * clampedDt);
        k.worldPos.x += (dx / dist) * step;
        k.worldPos.z += (dz / dist) * step;
        k.worldPos.y = THREE.MathUtils.lerp(k.worldPos.y, desired.y, Math.min(1, clampedDt * 8));
        k.facing = Math.atan2(dx, dz);
      } else {
        k.worldPos.y = THREE.MathUtils.lerp(k.worldPos.y, desired.y, Math.min(1, clampedDt * 8));
        // Look warmly toward camera/fire on rest
        const restYaw = ctx.phase === 'VICTORY'
          ? 0.25 + Math.sin(time * 1.4) * 0.15
          : 0.45 + Math.sin(time * 0.7) * 0.12;
        k.facing = restYaw;
      }

      if (k.hopTimer > 0) k.hopTimer = Math.max(0, k.hopTimer - clampedDt);
      if (k.pulseTimer > 0) k.pulseTimer = Math.max(0, k.pulseTimer - clampedDt);
      const victoryHop = ctx.phase === 'VICTORY' && !ctx.reducedMotion
        ? Math.abs(Math.sin(time * 4.4)) * 0.075
        : 0;
      const eventHop = k.hopTimer > 0 ? Math.sin((k.hopTimer / 0.5) * Math.PI) * 0.12 : 0;
      const cower = (this.cowerTimer > 0 ? 0.65 : fireLow && ctx.phase === 'DAY_PHASE' ? 0.25 : 0);

      k.figure.group.visible = true;
      k.figure.group.position.copy(k.worldPos);
      k.figure.group.rotation.y = k.facing;
      k.figure.group.scale.setScalar(1);
      updateCritterFigure(k.figure, time, clampedDt, {
        moving,
        nightFactor: ctx.nightFactor,
        hop: Math.max(victoryHop, eventHop),
        cower,
        pulse: k.pulseTimer > 0.22,
      });
    }

    // Update ambient neighbor critters
    for (const [species, n] of this.neighbors.entries()) {
      const target = this.pickNeighborTarget(species, ctx, usedKeys);
      if (target) {
        usedKeys.add(`${target.pos.x},${target.pos.y}`);
        const desired = this.targetWorldPoint(ctx, target.pos, target.dx, target.dz);
        const key = `${target.pos.x},${target.pos.y}`;
        if (!n.initialized || (n.scaleFactor < 0.05 && n.homeKey !== key)) {
          n.worldPos.copy(desired);
          n.initialized = true;
          n.hopTimer = 0.36;
        }
        n.homeKey = key;

        const dx = desired.x - n.worldPos.x;
        const dz = desired.z - n.worldPos.z;
        const dist = Math.hypot(dx, dz);
        const moving = dist > 0.05;
        if (moving && !ctx.reducedMotion) {
          const step = Math.min(dist, 2.0 * clampedDt);
          n.worldPos.x += (dx / dist) * step;
          n.worldPos.z += (dz / dist) * step;
          n.facing = Math.atan2(dx, dz);
        } else {
          n.worldPos.copy(desired);
          n.facing = Math.sin(time * 0.5 + n.figure.jitter.procPhase) * 0.35 + 0.35;
        }
        n.scaleFactor = Math.min(1, n.scaleFactor + clampedDt * 2.8);
        if (n.hopTimer > 0) n.hopTimer = Math.max(0, n.hopTimer - clampedDt);

        const victoryHop = ctx.phase === 'VICTORY' && !ctx.reducedMotion
          ? Math.abs(Math.sin(time * 4.0 + n.figure.jitter.procPhase)) * 0.07
          : 0;
        const eventHop = n.hopTimer > 0 ? Math.sin((n.hopTimer / 0.42) * Math.PI) * 0.09 : 0;

        n.figure.group.visible = true;
        n.figure.group.position.copy(n.worldPos);
        n.figure.group.rotation.y = n.facing;
        n.figure.group.scale.setScalar(n.scaleFactor);
        updateCritterFigure(n.figure, time, clampedDt, {
          moving,
          nightFactor: ctx.nightFactor,
          hop: Math.max(victoryHop, eventHop),
          cower: this.cowerTimer > 0 ? 0.45 : 0,
        });
      } else {
        n.scaleFactor = Math.max(0, n.scaleFactor - clampedDt * 2.4);
        n.figure.group.visible = n.scaleFactor > 0.04;
        if (n.figure.group.visible) {
          n.figure.group.scale.setScalar(n.scaleFactor);
        }
      }
    }
  }
}
