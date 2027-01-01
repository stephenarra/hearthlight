import { LIGHTMAP_WORLD_HALF } from './lightmap';

/** A change between day and night, while one painting runs into the other. */
export interface LightTurn {
  /** 0 to 1. */
  progress: number;
  seconds: number;
  /** Ink runs inward from the woods. Otherwise fresh colour spreads outward from the Fire. */
  ink: boolean;
  /** The ink of a lost run, which does not stop at the Fire. */
  drowns: boolean;
  fireX: number;
  fireZ: number;
  /** Set the scene's lighting for each painting and say how dark it is; both are drawn while the light turns. */
  showBefore: () => number;
  showAfter: () => number;
}

/** How long nightfall takes, in seconds. Raiders wait for it, so it is quick. */
export const DUSK_SECONDS = 1.5;
/** Dawn, and the colour coming back after a win, take their time. */
export const DAWN_SECONDS = 2.7;
/** The last ink of a lost run is slower. */
export const DROWN_SECONDS = 3.4;

/**
 * Dusk is ink spilled at the edge of the sheet: it seeps in from the woods with a dark wet lip,
 * and stops where the light begins. Lit ground only eases into its evening colours.
 * Dawn is a fresh wash laid from the Fire outward: it goes on wet and deep, then dries to its true colour.
 * The front is pinned to the ground, so panning or zooming never slides it.
 */
export const TURN_FRAG = /* glsl */ `
uniform sampler2D uFrom;
uniform sampler2D uTo;
uniform sampler2D uDepth;
uniform sampler2D uParchmentGrain;
uniform sampler2D uLightMap;  // r = painted by light
uniform mat4 uViewToWorld;
uniform vec2 uFire;
uniform float uProgress;
uniform float uToNight;
uniform float uDrowns;

varying vec2 vUv;

vec3 pigment(vec3 c, float density) { return clamp(c - (c - c * c) * (density - 1.0), 0.0, 1.0); }

void main() {
  vec3 before = texture2D(uFrom, vUv).rgb;
  vec3 after = texture2D(uTo, vUv).rgb;

  vec4 at = uViewToWorld * vec4(vUv * 2.0 - 1.0, texture2D(uDepth, vUv).r * 2.0 - 1.0, 1.0);
  vec2 ground = at.xz / at.w;
  vec2 out2 = ground - uFire;
  float dist = length(out2);
  vec2 dir = out2 / max(dist, 0.001);

  // Paper takes water unevenly: broad pools, fingers that run ahead, and a fine ragged edge
  float pools = texture2D(uParchmentGrain, ground * 0.037 + 0.19).b - 0.5;
  float ragged = texture2D(uParchmentGrain, ground * 0.17).a - 0.5;
  float fine = texture2D(uParchmentGrain, ground * 0.61).b - 0.5;
  float fingers = texture2D(uParchmentGrain, dir * 0.31 + dist * 0.006).b - 0.5;
  float far = clamp(dist / mix(15.0, 8.5, uDrowns), 0.0, 1.0);
  float arrives = mix(far, 1.0 - far, uToNight) + pools * 0.42 + fingers * 0.34 * smoothstep(0.0, 0.25, far) + ragged * 0.13 + fine * 0.045;

  float past = mix(-0.42, 1.46, uProgress) - arrives;
  float settling = 1.0 - smoothstep(mix(0.80, 0.90, uDrowns), 1.0, uProgress);
  float turned = max(smoothstep(0.0, mix(0.055, 0.045, uToNight), past), smoothstep(0.93, 1.0, uProgress));

  // Only the ink of a lost run gets past the light
  float light = texture2D(uLightMap, clamp(ground / ${(LIGHTMAP_WORLD_HALF * 2).toFixed(1)} + 0.5, 0.0, 1.0)).r;
  float kept = smoothstep(0.12, 0.55, light + ragged * 0.25) * uToNight * (1.0 - uDrowns);
  turned = mix(turned, smoothstep(0.0, 1.0, uProgress), kept);
  vec3 col = mix(before, after, turned);

  if (uToNight > 0.5) {
    // Damp creeps ahead of the ink, and the ink stands darkest just inside its edge
    float damp = smoothstep(-0.16, 0.0, past) * (1.0 - turned);
    col *= mix(vec3(1.0), vec3(0.76, 0.78, 0.84), damp * (0.55 + ragged) * settling * (1.0 - kept));
    float lip = exp(-pow((past - 0.035) / mix(0.030, 0.085, uDrowns), 2.0));
    col *= mix(vec3(1.0), vec3(0.38, 0.40, 0.48), lip * mix(0.80, 1.0, uDrowns) * settling * (1.0 - kept));
  } else {
    // Clean water loosens the night first, then a honey wash floods in: deep while wet, lifting as it dries
    float loosened = smoothstep(-0.20, 0.0, past) * (1.0 - turned) * settling;
    col = mix(col, vec3(0.62, 0.52, 0.44), loosened * 0.38);
    float wet = turned * exp(-max(past, 0.0) * 4.2) * settling;
    col = pigment(col, 1.0 + 0.75 * wet);
    col *= mix(vec3(1.0), vec3(1.0, 0.84, 0.60), wet * 0.75);
    // Pigment gathers where the wash stops
    float rim = exp(-pow((past - 0.055) / 0.020, 2.0));
    col *= mix(vec3(1.0), vec3(0.86, 0.60, 0.42), rim * 0.55 * settling);
  }
  gl_FragColor = vec4(col, 1.0);
}
`;
