import * as THREE from 'three';
import type { TileNode } from '../game/types';
import type { PainterlyUniforms } from './shaders/painterlyShader';
import { TREE_VARIANTS, createTree } from './storybookTrees';

/** Brambles fill an open tile. Where the path crosses, they lean in from the corners and leave the middle clear. */
export function addBrambles(group: THREE.Group, shared: PainterlyUniforms, tile: TileNode): void {
  const crossed = tile.tileId === 'path';
  const spots = crossed
    ? [[-0.37, -0.37], [0.37, -0.37], [-0.37, 0.37], [0.37, 0.37]]
    : [[-0.2, -0.22], [0.24, -0.1], [-0.08, 0.24]];
  const y = Math.max(0.08, tile.elevation || 0.12) - 0.01;
  spots.forEach(([x, z], i) => {
    const luck = (tile.variant * 97 + i * 0.37) % 1;
    const clump = createTree(shared, 'bramble', Math.floor(luck * TREE_VARIANTS), (crossed ? 0.38 : 0.60) + luck * 0.10);
    clump.position.set(x, y, z);
    clump.rotation.y = luck * Math.PI * 2;
    group.add(clump);
  });
}
