import * as THREE from 'three';
import type { EnemyKind, EnemyState, GridPos } from '../game/types';
import { onRoad } from './animalMotion';
import { buildEnemyVisual, updateEnemyVisual, type CritterVisual } from './meshes/unitMeshes';
import { disposeObject3D } from './meshes/tileMeshes';

const COUNT = 3;
const TILES_PER_SECOND = 1.1;
const SIZE = 1.2;

interface Board {
  uniforms: Parameters<typeof buildEnemyVisual>[0];
  place: (pos: GridPos) => THREE.Vector3;
  isLit: (enemy: EnemyState) => boolean;
  /** One has just gone into the Fire. */
  arrive: (at: THREE.Vector3) => void;
}

/** The first-day lesson, acted out: raiders walk the path from the arch and leap into the Fire, over and over.
 * Only a picture. The rules never hear of them. */
export class SpotlightRaiders {
  readonly group = new THREE.Group();
  private raiders: { vis: CritterVisual; state: EnemyState; at: number }[] = [];

  constructor(private readonly board: Board) {}

  /** `road` runs from the arch to the Fire. null sends them away. */
  update(road: readonly GridPos[] | null, kind: EnemyKind, time: number, dt: number, still: boolean): void {
    if (!road || road.length < 2) {
      this.clear();
      return;
    }
    const length = road.length - 1;
    if (!this.raiders.length) {
      for (let i = 0; i < COUNT; i++) {
        const state: EnemyState = {
          id: `spotlight_${i}`, kind, pos: { ...road[0] }, path: [], pathIndex: 0,
          hp: 1, maxHp: 1, moveSpeed: TILES_PER_SECOND, facingAngle: 0, hitFlashTimer: 0,
        };
        const vis = buildEnemyVisual(this.board.uniforms, state);
        const hpBar = vis.group.userData.hpBar as { sprite?: THREE.Object3D } | undefined;
        if (hpBar?.sprite) hpBar.sprite.visible = false;
        this.group.add(vis.group);
        // Held still, they stand spread along the road
        this.raiders.push({ vis, state, at: ((i + (still ? 0.5 : 0)) / COUNT) * length });
      }
    }
    for (const r of this.raiders) {
      if (!still) r.at += TILES_PER_SECOND * dt;
      const arrived = r.at >= length;
      if (arrived) r.at %= length;
      const next = Math.min(length, Math.floor(r.at) + 1);
      const a = road[next - 1], b = road[next], t = r.at - (next - 1);
      const straight = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
      const at = onRoad(straight, road, next, Math.atan2(b.x - a.x, b.y - a.y));
      r.state.pos = straight;
      r.vis.group.position.copy(this.board.place(at));
      r.vis.group.scale.setScalar(SIZE * (still ? 1 : Math.min(1, 0.3 + r.at * 1.4)));
      updateEnemyVisual(r.vis, r.state, time, dt, this.board.isLit(r.state), at.facing, still);
      const holder = r.vis.group.userData.glbHolder as THREE.Group | undefined;
      if (!holder) continue;
      // The same leap the night's raiders make
      const left = still ? 1 : length - r.at;
      const leap = left < 0.8 ? 1 - left / 0.8 : 0;
      holder.position.y = Math.sin(leap * Math.PI * 0.85) * 0.75;
      holder.rotation.x = leap > 0 ? -Math.cos(leap * Math.PI) * 0.5 * Math.min(1, leap * 5) : 0;
      holder.scale.setScalar(1 - Math.max(0, leap - 0.7) * 1.6);
      if (arrived) this.board.arrive(this.board.place(road[length]));
    }
  }

  clear(): void {
    for (const { vis } of this.raiders) {
      this.group.remove(vis.group);
      disposeObject3D(vis.group);
    }
    this.raiders = [];
  }
}
