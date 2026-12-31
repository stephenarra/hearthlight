// How the animals move. Legs are driven by the distance covered, never by a clock, so feet
// don't slide, nobody marches on the spot, and pausing or doubling the speed just works.
// The models' own idle and attack clips play underneath.
import * as THREE from 'three';

/** Everyone is drawn a little smaller than modelled, so the road and buildings read first. */
export const ANIMAL_SCALE = 0.8;
export const BOSS_SCALE = 0.85;

type Step = 'bound' | 'hop' | 'trudge' | 'knuckle' | 'canter' | 'stalk' | 'fly';
interface Gait {
  step: Step;
  /** Tiles covered by one full cycle: base + perSpeed × tiles a second. Longer strides when hurrying. */
  base: number;
  perSpeed: number;
  /** How far the legs swing, in radians. */
  reach: number;
  /** How high the body rises, in tiles. */
  rise: number;
  /** Side-to-side roll, in radians. */
  sway: number;
}

const GAITS: Record<string, Gait> = {
  // Raiders
  weasel: { step: 'bound', base: 0.34, perSpeed: 0.24, reach: 0.85, rise: 0.11, sway: 0 },
  stoat: { step: 'trudge', base: 0.26, perSpeed: 0.22, reach: 0.72, rise: 0.045, sway: 0.11 },
  boar: { step: 'canter', base: 0.36, perSpeed: 0.26, reach: 0.68, rise: 0.06, sway: 0.03 },
  mole: { step: 'trudge', base: 0.2, perSpeed: 0.17, reach: 0.7, rise: 0.025, sway: 0.15 },
  briarback_boss: { step: 'stalk', base: 0.5, perSpeed: 0.34, reach: 0.42, rise: 0.03, sway: 0.03 },
  brute_boss: { step: 'knuckle', base: 0.45, perSpeed: 0.34, reach: 0.5, rise: 0.05, sway: 0.08 },
  stoat_boss: { step: 'trudge', base: 0.35, perSpeed: 0.3, reach: 0.6, rise: 0.045, sway: 0.09 },
  crow: { step: 'fly', base: 1, perSpeed: 0, reach: 0, rise: 0, sway: 0 },
  crow_boss: { step: 'fly', base: 1, perSpeed: 0, reach: 0, rise: 0, sway: 0 },
  gale_boss: { step: 'fly', base: 1, perSpeed: 0, reach: 0, rise: 0, sway: 0 },
  // Neighbours
  badger: { step: 'trudge', base: 0.2, perSpeed: 0.22, reach: 0.5, rise: 0.025, sway: 0.1 },
  otter: { step: 'trudge', base: 0.18, perSpeed: 0.24, reach: 0.58, rise: 0.025, sway: 0.12 },
  hare: { step: 'hop', base: 0.26, perSpeed: 0.24, reach: 0.75, rise: 0.12, sway: 0 },
  squirrel: { step: 'hop', base: 0.2, perSpeed: 0.24, reach: 0.7, rise: 0.08, sway: 0 },
};

const TAU = Math.PI * 2;
const fract = (v: number) => v - Math.floor(v);
const wave = (v: number) => Math.sin(v * TAU);
const ease = (v: number) => { const t = Math.min(1, Math.max(0, v)); return t * t * (3 - 2 * t); };
const chance = (a: number, b: number) => fract(Math.sin(a * 127.1 + b * 311.7) * 43758.5453);

/** One foot: on the ground it moves straight back under the body, then it lifts and swings forward. */
export function footSwing(cycle: number, onGround: number, reach: number): { angle: number; lift: number } {
  const p = fract(cycle);
  if (p < onGround) return { angle: -reach + (2 * reach * p) / onGround, lift: 0 };
  const q = (p - onGround) / (1 - onGround);
  return { angle: reach - 2 * reach * ease(q), lift: Math.sin(q * Math.PI) };
}

/**
 * Where a walker is on the drawn road, in grid units. The rules walk from tile centre to tile
 * centre; the road is drawn with rounded bends, so near a bend the walker follows the curve.
 */
export function onRoad(
  pos: { x: number; y: number }, path: readonly { x: number; y: number }[], next: number, facing: number,
): { x: number; y: number; facing: number } {
  for (const i of [next, next - 1]) {
    const a = path[i - 1], b = path[i], c = path[i + 1];
    if (!a || !b || !c) continue;
    const from = { x: b.x - a.x, y: b.y - a.y };
    const to = { x: c.x - b.x, y: c.y - b.y };
    if (Math.hypot(from.x, from.y) !== 1 || Math.hypot(to.x, to.y) !== 1 || from.x * to.x + from.y * to.y !== 0) continue;
    const far = Math.hypot(pos.x - b.x, pos.y - b.y);
    if (far >= 0.5) continue;
    const turn = (i === next ? 0.5 - far : 0.5 + far) * Math.PI * 0.5;
    const cos = Math.cos(turn), sin = Math.sin(turn);
    return {
      x: b.x + (to.x - from.x) * 0.5 - to.x * 0.5 * cos + from.x * 0.5 * sin,
      y: b.y + (to.y - from.y) * 0.5 - to.y * 0.5 * cos + from.y * 0.5 * sin,
      facing: Math.atan2(from.x * cos + to.x * sin, from.y * cos + to.y * sin),
    };
  }
  return { ...pos, facing };
}

interface Place { x: number; y: number; facing: number }
/** Where a raider was at the last two steps of the rules. */
export interface Trail { count: number; from: Place; to: Place }

/** The rules move raiders 20 times a second. Drawing the places in between keeps them from stuttering. */
export function between({ from, to }: Trail, t: number): Place {
  const turn = Math.atan2(Math.sin(to.facing - from.facing), Math.cos(to.facing - from.facing));
  return { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t, facing: from.facing + turn * t };
}

/** A weight on a spring: tails, ears and bodies that arrive late and overshoot. */
class Spring {
  at = 0;
  private speed = 0;
  constructor(private readonly stiff: number, private readonly damp: number) {}
  kick(v: number): void { this.speed += v; }
  step(target: number, dt: number): number {
    this.speed += (-(this.at - target) * this.stiff - this.speed * this.damp) * dt;
    this.at += this.speed * dt;
    return this.at;
  }
}

interface Part {
  node: THREE.Object3D;
  restP: THREE.Vector3;
  restQ: THREE.Quaternion;
  clipP: THREE.Vector3;
  clipQ: THREE.Quaternion;
  walk: THREE.Euler;
  walkP: THREE.Vector3;
  extra: THREE.Euler;
}

export interface MotionInput {
  dt: number;
  time: number;
  x: number;
  z: number;
  facing: number;
  /** Just been hit this frame. */
  hit?: boolean;
  stunned?: boolean;
  underground?: boolean;
  /** Raiders only: false while it is a black shape in the dark. */
  inLight?: boolean;
  /** An attack clip is playing. */
  busy?: boolean;
  /** Looks about, twitches ears and tail while standing. */
  curious?: boolean;
  /** Reduced motion: plain steps, with no shaking or bouncing. */
  plain?: boolean;
}

const spin = new THREE.Quaternion();
const spot = new THREE.Vector3();

export class AnimalMotion {
  readonly flies: boolean;
  private readonly gait: Gait;
  private readonly parts: Record<string, Part> = {};
  private readonly seed: number;
  private cycle: number;
  private speed = 0;
  private walking = 0;
  private last: { x: number; z: number; facing: number } | null = null;
  private readonly size = new THREE.Vector3(1, 1, 1);
  private lit: boolean | null = null;
  private wasUnderground = false;
  private dark = 0;
  private shake = 1;
  private shakeRest = 0;
  private readonly lean = new Spring(120, 15);
  private readonly tail = new Spring(70, 7);
  private readonly pitch = new Spring(210, 15);
  private readonly squash = new Spring(260, 15);

  constructor(kind: string, nodes: Record<string, THREE.Object3D>, seed: number) {
    this.gait = GAITS[kind] ?? GAITS.badger;
    this.flies = this.gait.step === 'fly';
    this.seed = fract(seed);
    this.cycle = this.seed;
    const top = Object.keys(nodes).find((n) => n.endsWith('_root'));
    if (top) this.size.copy(nodes[top].scale);
    for (const [name, node] of Object.entries(nodes)) {
      const key = name.endsWith('_root') ? 'root' : name.replace('ANIM_', '');
      this.parts[key] = {
        node, restP: node.position.clone(), restQ: node.quaternion.clone(),
        clipP: node.position.clone(), clipQ: node.quaternion.clone(),
        walk: new THREE.Euler(), walkP: new THREE.Vector3(), extra: new THREE.Euler(),
      };
    }
  }

  /** True for a moment after stepping into the light, while it shakes the ink off. */
  get shaking(): boolean { return this.shake < 0.6; }

  /** Call before the clips play, so they carry on from their own pose rather than ours. */
  restore(): void {
    for (const p of Object.values(this.parts)) {
      p.node.position.copy(p.clipP);
      p.node.quaternion.copy(p.clipQ);
    }
  }

  /** Call after the clips have played. */
  apply(m: MotionInput): void {
    const dt = Math.min(0.05, Math.max(0, m.dt));
    const was = this.last ?? { x: m.x, z: m.z, facing: m.facing };
    this.last = { x: m.x, z: m.z, facing: m.facing };
    const moved = Math.min(0.4, Math.hypot(m.x - was.x, m.z - was.z));
    const turned = Math.atan2(Math.sin(m.facing - was.facing), Math.cos(m.facing - was.facing));
    const before = this.speed;
    if (dt > 0) this.speed = THREE.MathUtils.damp(this.speed, moved / dt, 14, dt);
    this.walking = THREE.MathUtils.damp(this.walking, moved > 1e-5 ? 1 : 0, 15, dt);
    this.cycle += moved / (this.gait.base + this.gait.perSpeed * this.speed);

    const loose = m.plain ? 0 : 1;
    if (dt > 0) {
      const turnRate = THREE.MathUtils.clamp(turned / dt, -6, 6);
      this.lean.step(turnRate * 0.05 * loose, dt);
      this.tail.step(-turnRate * 0.13 * loose, dt);
      // Setting off leans it forward, stopping tips its weight over its front feet
      this.pitch.step(THREE.MathUtils.clamp((before - this.speed) / dt * 0.012, -0.2, 0.2) * loose, dt);
      this.squash.step(0, dt);
      this.dark = THREE.MathUtils.damp(this.dark, m.inLight === false ? 1 : 0, 5, dt);
      this.shake = Math.min(1, this.shake + dt / 0.6);
      this.shakeRest -= dt;
    }
    if (m.hit && loose) {
      this.pitch.kick(-4.2);
      this.squash.kick(-2.6);
      this.tail.kick(this.seed > 0.5 ? 5 : -5);
    }
    if (this.wasUnderground && !m.underground && loose) {
      this.squash.kick(4);
      this.shake = 0;
    }
    this.wasUnderground = !!m.underground;
    if (m.inLight !== undefined) {
      if (this.lit === false && m.inLight && loose && !m.underground && this.shakeRest <= 0) {
        this.shake = 0;
        this.shakeRest = 3;
      }
      this.lit = m.inLight;
    }

    for (const p of Object.values(this.parts)) {
      p.walk.set(0, 0, 0);
      p.walkP.set(0, 0, 0);
      p.extra.set(0, 0, 0);
    }
    this.steps();
    this.secondary(m, loose);
    this.write(this.flies || m.busy || m.underground || m.stunned ? 0 : this.walking);
  }

  private turn(name: string, x: number, y = 0, z = 0): void {
    const p = this.parts[name];
    if (p) { p.walk.x += x; p.walk.y += y; p.walk.z += z; }
  }

  private add(name: string, x: number, y = 0, z = 0): void {
    const p = this.parts[name];
    if (p) { p.extra.x += x; p.extra.y += y; p.extra.z += z; }
  }

  private foot(name: string, cycle: number, onGround: number, reach: number, lift: number): void {
    const p = this.parts[name];
    if (!p) return;
    const f = footSwing(cycle, onGround, reach);
    p.walk.x += f.angle;
    p.walkP.y += f.lift * lift;
  }

  private steps(): void {
    const { step, reach, rise, sway } = this.gait;
    const c = this.cycle;
    const root = this.parts.root;
    switch (step) {
      case 'bound':
      case 'hop': {
        // Both back feet push off together; it stretches out, lands on its front and gathers up again
        const p = fract(c);
        const push = 0.36;
        const air = p > push ? Math.sin(((p - push) / (1 - push)) * Math.PI) : 0;
        const rock = -Math.cos((p - push) * TAU);
        this.foot('leg_L', c, push, reach, 0.03);
        this.foot('leg_R', c - 0.05, push, reach, 0.03);
        if (step === 'bound') {
          this.foot('arm_L', c + 0.45, 0.4, reach * 0.9, 0.02);
          this.foot('arm_R', c + 0.4, 0.4, reach * 0.9, 0.02);
          this.turn('body', rock * 0.24);
          this.turn('head', -rock * 0.2 + 0.05);
          this.turn('tail', wave(c - 0.2) * 0.34);
          this.turn('cloak', -0.15 - air * 0.45);
        } else {
          this.turn('arm_L', -0.25 - air * 0.45);
          this.turn('arm_R', -0.05 - air * 0.12);
          this.turn('body', 0.14 + rock * 0.12);
          this.turn('head', -0.12 - rock * 0.1);
          this.turn('ears', -0.15 - wave(c - 0.15) * 0.3);
          this.turn('tail', wave(c - 0.2) * 0.26);
          this.turn('cloak', -0.15 - air * 0.35);
        }
        if (root) root.walkP.y += air * rise;
        break;
      }
      case 'trudge':
      case 'knuckle': {
        // The weight rolls over whichever foot is down, shoulders turning against the hips
        const twist = Math.cos(c * TAU);
        this.foot('leg_L', c, 0.55, reach, 0.035);
        this.foot('leg_R', c + 0.5, 0.55, reach, 0.035);
        if (step === 'knuckle') {
          this.foot('arm_L', c + 0.3, 0.6, reach * 0.8, 0.06);
          this.foot('arm_R', c + 0.8, 0.6, reach * 0.8, 0.06);
        } else {
          this.turn('arm_L', twist * reach * 0.7);
          // The right hand usually carries something
          this.turn('arm_R', -twist * reach * 0.22);
        }
        if (root) root.walkP.y += Math.abs(wave(c)) * rise;
        this.turn('root', 0, 0, -wave(c) * sway);
        this.turn('body', 0.09, twist * 0.13);
        this.turn('head', -0.07 + Math.abs(wave(c - 0.08)) * 0.07, -twist * 0.12, wave(c - 0.06) * sway * 0.8);
        this.turn('tail', 0.05 * wave(c * 2), wave(c - 0.15) * 0.28);
        this.turn('cloak', -0.16 + Math.abs(wave(c - 0.12)) * 0.12, 0, wave(c - 0.12) * 0.06);
        this.turn('sapling', wave(c * 2) * 0.05, 0, wave(c - 0.15) * 0.14);
        this.turn('lantern', wave(c - 0.1) * 0.2, 0, wave(c - 0.2) * 0.2);
        this.turn('loot', wave(c + 0.1) * 0.2, 0, wave(c - 0.15) * 0.18);
        break;
      }
      case 'canter': {
        const rock = Math.cos((c - 0.1) * TAU);
        this.foot('leg_BL', c, 0.4, reach, 0.04);
        this.foot('leg_BR', c - 0.12, 0.4, reach, 0.04);
        this.foot('leg_FL', c - 0.5, 0.4, reach, 0.04);
        this.foot('leg_FR', c - 0.62, 0.4, reach, 0.04);
        if (root) root.walkP.y += Math.max(0, wave(c - 0.3)) * rise;
        this.turn('body', rock * 0.1, 0, wave(c) * sway);
        // Head down, ready to ram
        this.turn('head', 0.14 - rock * 0.13);
        this.turn('tail', -0.2, wave(c * 2) * 0.35);
        break;
      }
      case 'stalk': {
        // One long leg at a time
        for (const [leg, at] of [['BL', 0], ['FL', 0.25], ['BR', 0.5], ['FR', 0.75]] as const) {
          this.foot(`leg_${leg}`, c - at, 0.62, reach, 0);
          this.turn(`shin_${leg}`, footSwing(c - at, 0.62, 1).lift * 0.85);
        }
        if (root) root.walkP.y += Math.abs(wave(c)) * rise;
        this.turn('body', wave(c * 2) * 0.02, Math.cos(c * TAU) * 0.04, -wave(c) * sway);
        this.turn('neck', 0.1 + wave(c * 2 - 0.1) * 0.07);
        this.turn('head', -0.06 - wave(c * 2 - 0.2) * 0.05, 0, wave(c) * 0.03);
        this.turn('tail', 0, wave(c - 0.1) * 0.16);
        break;
      }
      case 'fly': break;
    }
  }

  private secondary(m: MotionInput, loose: number): void {
    const { time } = m;
    const head = this.lean.at;
    const upright = this.parts.leg_FL ? 0.6 : 1;
    this.add('root', this.pitch.at * upright, 0, -this.lean.at * (this.flies ? 2.2 : 1));
    this.add(this.parts.neck ? 'neck' : 'head', -this.pitch.at * 0.5, head * 1.3);
    this.add('tail', 0, this.tail.at);
    this.add('ears', this.pitch.at * 1.6, 0, this.tail.at * 0.3);
    this.add('scarf', 0, this.tail.at * 0.6);
    this.add('plume', 0, this.tail.at * 0.6);

    // In the dark it creeps, low and level. In the light it straightens up like any animal
    const creep = this.dark * loose * (this.flies ? 0 : 1);
    this.add('body', creep * 0.1);
    this.add(this.parts.neck ? 'neck' : 'head', creep * 0.08);

    // Stepping into the light it shakes the ink off, nose to tail
    if (this.shake < 1) {
      const big = Math.sin(this.shake * Math.PI);
      const at = this.shake * 0.6 * 34;
      this.add('head', 0, Math.sin(at) * 0.3 * big, Math.sin(at + 0.4) * 0.22 * big);
      this.add('body', 0, Math.sin(at - 0.9) * 0.1 * big, Math.sin(at - 0.9) * 0.15 * big);
      this.add('tail', 0, Math.sin(at - 1.8) * 0.45 * big);
      this.add('ears', 0, 0, Math.sin(at + 0.9) * 0.3 * big);
    }

    if (m.stunned && loose) {
      this.add('root', Math.cos(time * 5) * 0.06, 0, Math.sin(time * 5.6) * 0.1);
      this.add('head', 0, Math.sin(time * 5.6 + 1) * 0.25, Math.cos(time * 5) * 0.12);
    }

    if (m.curious && loose) {
      // Looks at one thing for a while, then at another; now and then an ear or the tail flicks
      const still = 1 - this.walking;
      const beat = time / 3.4 + this.seed * 9;
      const turn = Math.floor(beat);
      const look = (n: number) => (chance(n, this.seed) - 0.5) * 1.3;
      const yaw = THREE.MathUtils.lerp(look(turn - 1), look(turn), ease(fract(beat) / 0.16));
      const nod = THREE.MathUtils.lerp(chance(turn - 1, 3), chance(turn, 3), ease(fract(beat) / 0.16)) * 0.16;
      this.add('head', nod * still, yaw * still, yaw * 0.12 * still);
      const twitch = time / 2.1 + this.seed * 5;
      const since = fract(twitch) * 2.1;
      const flick = chance(Math.floor(twitch), 7) > 0.45 ? Math.exp(-since * 7) * Math.sin(since * 26) : 0;
      this.add('ears', flick * 0.25, 0, flick * 0.35);
      this.add('tail', flick * 0.22, Math.sin(time * 1.3 + this.seed * 6) * 0.1 * still + flick * 0.25);
    }

    const mound = this.parts.mound;
    if (mound && m.underground) mound.extra.set(0, wave(this.cycle * 0.5) * 0.12, wave(this.cycle) * 0.12 * loose);
  }

  private write(walk: number): void {
    for (const p of Object.values(this.parts)) {
      p.clipP.copy(p.node.position);
      p.clipQ.copy(p.node.quaternion);
      if (walk > 0.001) {
        p.node.position.lerp(spot.copy(p.restP).add(p.walkP), walk);
        p.node.quaternion.slerp(spin.setFromEuler(p.walk).premultiply(p.restQ), walk);
      }
      p.node.quaternion.multiply(spin.setFromEuler(p.extra));
    }
    // Squash and stretch, keeping its bulk: long in the air, short when it lands or is hit
    const root = this.parts.root;
    if (!root) return;
    const springy = this.gait.step === 'bound' || this.gait.step === 'hop';
    const stretch = springy ? (wave(this.cycle - 0.4) * 0.07) * walk : 0;
    const tall = THREE.MathUtils.clamp(1 + this.squash.at - stretch * 0.6, 0.7, 1.3);
    const wide = 1 / Math.sqrt(tall);
    root.node.scale.set(wide, tall, wide * (1 + stretch)).multiply(this.size);
  }
}
