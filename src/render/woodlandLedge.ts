import * as THREE from 'three';

export function getLedgeRim(variant: number, radius: number, height: number, roughness: number) {
  return Array.from({ length: 9 }, (_, i) => {
    const angle = (i / 9) * Math.PI * 2 + variant;
    const reach = radius * (1 + Math.sin(i * 4.1 + variant * 8) * roughness);
    return new THREE.Vector3(
      Math.cos(angle) * reach * 1.10,
      height + Math.sin(i * 3.6 + variant * 9) * roughness * 0.22,
      Math.sin(angle) * reach * 0.93,
    );
  });
}

export function makeWoodlandLedge(rims: THREE.Vector3[][]): THREE.BufferGeometry {
  const vertices: number[] = [];
  const triangle = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => {
    vertices.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  };
  const cap = rims[rims.length - 1];
  const center = new THREE.Vector3(0, cap.reduce((height, p) => height + p.y, 0) / cap.length, 0);
  for (let i = 0; i < cap.length; i++) {
    const next = (i + 1) % cap.length;
    for (let j = 1; j < rims.length; j++) {
      triangle(rims[j - 1][i], rims[j][i], rims[j][next]);
      triangle(rims[j - 1][i], rims[j][next], rims[j - 1][next]);
    }
    triangle(center, cap[next], cap[i]);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.computeVertexNormals();
  return geometry;
}
