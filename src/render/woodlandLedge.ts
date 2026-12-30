import * as THREE from 'three';

export function getLedgeRim(variant: number, radius: number, height: number, roughness: number) {
  return Array.from({ length: 18 }, (_, i) => {
    const angle = (i / 18) * Math.PI * 2 + variant;
    const reach = radius * (
      1
      + Math.sin(i * 2.1 + variant * 8) * roughness * 0.65
      + Math.cos(i * 4.3 - variant * 5) * roughness * 0.35
    );
    return new THREE.Vector3(
      Math.cos(angle) * reach * 1.08,
      height + Math.sin(i * 1.9 + variant * 9) * roughness * 0.18,
      Math.sin(angle) * reach * 0.94,
    );
  });
}

export function makeWoodlandLedge(rims: THREE.Vector3[][]): THREE.BufferGeometry {
  const ringCount = rims.length;
  const segCount = rims[0].length;
  const cap = rims[ringCount - 1];
  const centerY = cap.reduce((sum, p) => sum + p.y, 0) / segCount;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  // Duplicate seam column (segCount + 1) for continuous wrap-around UVs while sharing smooth vertex positions.
  const stride = segCount + 1;
  for (let j = 0; j < ringCount; j++) {
    const v = j / Math.max(1, ringCount - 1);
    for (let i = 0; i <= segCount; i++) {
      const p = rims[j][i % segCount];
      positions.push(p.x, p.y, p.z);
      uvs.push(i / segCount, v);
    }
  }

  for (let j = 1; j < ringCount; j++) {
    const row0 = (j - 1) * stride;
    const row1 = j * stride;
    for (let i = 0; i < segCount; i++) {
      const a = row0 + i;
      const b = row1 + i;
      const c = row1 + i + 1;
      const d = row0 + i + 1;
      indices.push(a, b, c, a, c, d);
    }
  }

  // Smooth indexed cap fan using top ring vertices + center vertex.
  const centerIdx = positions.length / 3;
  positions.push(0, centerY, 0);
  uvs.push(0.5, 0.5);
  const topRow = (ringCount - 1) * stride;
  for (let i = 0; i < segCount; i++) {
    indices.push(centerIdx, topRow + i + 1, topRow + i);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  // Average normals across the UV wrap seam so there is no shading crease at i = 0.
  const norm = geometry.getAttribute('normal') as THREE.BufferAttribute;
  const aN = new THREE.Vector3();
  const bN = new THREE.Vector3();
  for (let j = 0; j < ringCount; j++) {
    const i0 = j * stride;
    const i1 = j * stride + segCount;
    aN.fromBufferAttribute(norm, i0);
    bN.fromBufferAttribute(norm, i1);
    aN.add(bN).normalize();
    norm.setXYZ(i0, aN.x, aN.y, aN.z);
    norm.setXYZ(i1, aN.x, aN.y, aN.z);
  }
  norm.needsUpdate = true;
  return geometry;
}
