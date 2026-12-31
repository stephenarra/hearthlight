import * as THREE from 'three';

/**
 * Ink that behaves like ink. Raiders shed it as they walk through the dark, and when one is stopped
 * its body lets go: it slumps, bursts and soaks into the page.
 */
const MOST = 260;
const MELT_SECONDS = 0.75;

const BLOT_VERTEX = /* glsl */ `
attribute vec4 aWhere;  // place, and when it fell
attribute vec4 aHow;    // size, seconds it lasts, seed, 1 = a dark wisp in the air, 2 = pale mist behind a body
uniform float uNow;
varying vec2 vAt;
varying float vAge;
varying float vSeed;
varying float vAir;
varying float vBig;
varying float vMist;
void main() {
  vBig = smoothstep(0.18, 0.55, aHow.x);
  float age = clamp((uNow - aWhere.w) / aHow.y, 0.0, 1.0);
  vAge = age; vSeed = aHow.z; vAir = min(aHow.w, 1.0); vMist = step(1.5, aHow.w); vAt = position.xy;
  float size = aHow.x * (aHow.w > 0.5 ? 0.45 + age * 0.9 : 0.30 + 0.70 * (1.0 - pow(1.0 - age, 5.0)));
  if (uNow < aWhere.w || age >= 1.0) size = 0.0;
  vec3 p = aWhere.xyz;
  float turn = aHow.z * 40.0;
  if (aHow.w > 0.5) {
    p.y += age * mix(0.55, 0.30, vMist);
    p.xz += vec2(sin(turn + age * 4.0), cos(turn + age * 3.0)) * age * 0.16;
    vec4 mv = viewMatrix * vec4(p, 1.0);
    mv.z -= vMist * 0.45;
    mv.xy += position.xy * size;
    gl_Position = projectionMatrix * mv;
  } else {
    float c = cos(turn), s = sin(turn);
    p.xz += mat2(c, -s, s, c) * position.xy * size;
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }
}`;

const BLOT_FRAGMENT = /* glsl */ `
varying vec2 vAt;
varying float vAge;
varying float vSeed;
varying float vAir;
varying float vBig;
varying float vMist;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x), f.y);
}
void main() {
  float r = length(vAt);
  vec2 way = vAt / max(r, 0.001);
  // Ink runs out along the fibres: long thin fingers past a round heart
  float finger = (pow(noise(way * 7.0 + vSeed * 50.0), 2.0) * 0.36 + noise(way * 2.2 + vSeed * 90.0) * 0.24) * mix(0.45, 1.0, max(vBig, vAir));
  finger += (noise(vAt * 9.0 + vSeed * 20.0) - 0.5) * 0.12;
  float edge = 0.42 + finger;
  float body = 1.0 - smoothstep(edge - mix(0.10, 0.34, vAir), edge, r);
  body = mix(body, pow(max(0.0, 1.0 - r), 1.5) * 1.6, vMist);
  float cloud = noise(vAt * 3.0 + vSeed * 30.0 - vec2(0.0, vAge * 1.5));
  float rim = smoothstep(edge - 0.16, edge - 0.03, r) * body;
  float a = body * mix(0.62 + 0.30 * rim, 0.30 * smoothstep(0.25, 0.8, cloud), vAir);
  a *= smoothstep(0.0, 0.05, vAge) * (1.0 - smoothstep(mix(0.45, 0.15, vAir), 1.0, vAge));
  if (a < 0.01) discard;
  vec3 ink = mix(vec3(0.055, 0.058, 0.090), vec3(0.16, 0.18, 0.25), cloud * 0.8 * (1.0 - rim));
  // Cold breath, so a black body has something to stand against
  ink = mix(ink, vec3(0.42, 0.49, 0.61), vMist);
  gl_FragColor = vec4(pow(ink, vec3(2.2)), a);
}`;

const MELT_VERTEX = /* glsl */ `
varying vec3 vN;
varying vec3 vV;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vN = normalize(mat3(modelMatrix) * normal);
  vV = normalize(cameraPosition - wp.xyz);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const MELT_FRAGMENT = /* glsl */ `
uniform float uAge;
varying vec3 vN;
varying vec3 vV;
void main() {
  // Wet all over: black, with one cold shine along the edge
  float edge = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 3.0);
  vec3 col = mix(vec3(0.06, 0.063, 0.10), vec3(0.42, 0.48, 0.58), edge * 0.7);
  gl_FragColor = vec4(pow(col, vec3(2.2)), 1.0 - smoothstep(0.80, 1.0, uAge));
}`;

interface Melt { group: THREE.Group; mat: THREE.ShaderMaterial; age: number; size: THREE.Vector3 }

export class InkWorld {
  readonly root = new THREE.Group();
  private readonly melting: Melt[] = [];
  private readonly nextDrop = new Map<string, number>();
  private readonly where = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4).fill(-99), 4);
  private readonly how = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4).fill(1), 4);
  private readonly blots: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private at = 0;
  private now = 0;

  constructor(private readonly dispose: (o: THREE.Object3D) => void) {
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    geo.setAttribute('aWhere', this.where.setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aHow', this.how.setUsage(THREE.DynamicDrawUsage));
    geo.instanceCount = MOST;
    this.blots = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      uniforms: { uNow: { value: 0 } }, vertexShader: BLOT_VERTEX, fragmentShader: BLOT_FRAGMENT,
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
    }));
    this.blots.frustumCulled = false;
    this.blots.renderOrder = 14;
    this.blots.raycast = () => {};
    this.root.add(this.blots);
  }

  private drop(x: number, y: number, z: number, size: number, seconds: number, air: 0 | 1 | 2, wait = 0): void {
    const i = this.at;
    this.at = (i + 1) % MOST;
    this.where.setXYZW(i, x, y, z, this.now + wait);
    this.how.setXYZW(i, size, seconds, Math.random(), air);
    this.where.needsUpdate = this.how.needsUpdate = true;
  }

  /** A raider in the dark comes apart a little with every step. Light holds it together. */
  shed(id: string, p: THREE.Vector3, inLight: boolean, flying: boolean): void {
    if (inLight || this.now < (this.nextDrop.get(id) ?? 0)) return;
    this.nextDrop.set(id, this.now + 0.13 + Math.random() * 0.09);
    const off = () => (Math.random() - 0.5) * 0.24;
    this.drop(p.x + off(), p.y + (flying ? 1.0 : 0.16) + Math.random() * 0.2, p.z + off(), 0.42 + Math.random() * 0.20, 1.5 + Math.random() * 0.6, 2);
    if (!flying && Math.random() < 0.25) this.drop(p.x + off(), p.y + 0.05, p.z + off(), 0.11 + Math.random() * 0.10, 2.6, 0);
  }

  /** Stepping into the light, it shakes the last of the ink off. */
  shakeOff(p: THREE.Vector3): void {
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + Math.random() * 0.6;
      const far = 0.18 + Math.random() * 0.26;
      this.drop(p.x + Math.cos(a) * far, p.y + 0.05, p.z + Math.sin(a) * far, 0.04 + Math.random() * 0.05, 1.6 + Math.random() * 0.8, 0, 0.12 + Math.random() * 0.3);
    }
  }

  /** A raider that reached the Fire goes up in a puff of dark smoke. */
  puff(p: THREE.Vector3): void {
    for (let i = 0; i < 6; i++) {
      this.drop(p.x + (Math.random() - 0.5) * 0.35, p.y + 0.35 + Math.random() * 0.3, p.z + (Math.random() - 0.5) * 0.35, 0.26 + Math.random() * 0.2, 1.1 + Math.random() * 0.6, 1, Math.random() * 0.15);
    }
  }

  /** Takes over the fallen raider's own model and lets it go. */
  fall(group: THREE.Group): void {
    const mat = new THREE.ShaderMaterial({
      uniforms: { uAge: { value: 0 } }, vertexShader: MELT_VERTEX, fragmentShader: MELT_FRAGMENT, transparent: true,
    });
    const spare: THREE.Object3D[] = [];
    const paints = new Set<THREE.Material>();
    group.traverse((o) => {
      if (o instanceof THREE.Sprite || o.name === 'ink_outline') spare.push(o);
      else if (o instanceof THREE.Mesh) {
        if (o.material instanceof THREE.ShaderMaterial) {
          if (!o.material.userData.sharedMaterial) paints.add(o.material);
          o.material = mat;
        } else spare.push(o); // ground shadow, hit box
      }
    });
    for (const o of spare) o.visible = false;
    for (const m of paints) m.dispose();
    this.root.add(group);
    this.melting.push({ group, mat, age: 0, size: group.scale.clone() });

    const { x, y, z } = group.position;
    const ground = y + 0.18;
    const big = group.scale.x;
    this.drop(x, ground, z, 1.05 * big, 4.2, 0, 0.22);
    this.drop(x, ground + 0.01, z, 0.62 * big, 3.4, 0, 0.10);
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * Math.PI * 2 + Math.random() * 0.5;
      const far = (0.42 + Math.random() * 0.62) * big;
      this.drop(x + Math.cos(a) * far, ground, z + Math.sin(a) * far, 0.05 + Math.random() * 0.13, 2.4 + Math.random() * 1.4, 0, 0.24 + far * 0.18);
    }
    for (let i = 0; i < 9; i++) {
      this.drop(x + (Math.random() - 0.5) * 0.5, y + 0.15 + Math.random() * 0.3, z + (Math.random() - 0.5) * 0.5, 0.24 + Math.random() * 0.22, 1.5 + Math.random(), 1, Math.random() * 0.4);
    }
  }

  forget(id: string): void { this.nextDrop.delete(id); }

  update(dt: number): void {
    this.now += dt;
    this.blots.material.uniforms.uNow.value = this.now;
    for (let i = this.melting.length - 1; i >= 0; i--) {
      const m = this.melting[i];
      m.age += dt / MELT_SECONDS;
      if (m.age >= 1) {
        this.end(m);
        this.melting.splice(i, 1);
        continue;
      }
      // Draws itself up for a moment, then goes all at once
      const slump = Math.pow(Math.max(0, (m.age - 0.16) / 0.84), 1.7);
      const gather = Math.sin(Math.min(1, m.age / 0.32) * Math.PI) * 0.12;
      m.group.scale.set(m.size.x * (1 - gather * 0.5 + slump * 0.75), m.size.y * Math.max(0.03, 1 + gather - slump), m.size.z * (1 - gather * 0.5 + slump * 0.75));
      m.mat.uniforms.uAge.value = m.age;
    }
  }

  private end(m: Melt): void {
    this.root.remove(m.group);
    this.dispose(m.group);
    m.mat.dispose();
  }

  clear(): void {
    for (const m of this.melting) this.end(m);
    this.melting.length = 0;
    this.nextDrop.clear();
    (this.where.array as Float32Array).fill(-99);
    this.where.needsUpdate = true;
  }

  free(): void {
    this.clear();
    this.blots.geometry.dispose();
    this.blots.material.dispose();
  }
}
