import { LIGHT_GLSL } from './shaders/paint';

/** A change between day and night, while one painting runs into the other. */
export interface LightTurn {
  /** 0 to 1 while the light changes. Dusk then runs on to DUSK_DRY while the paint dries. */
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

/** Where progress ends at dusk: the map is dark at 1, and the ink goes on bleeding and drying while raiders set out. */
export const DUSK_DRY = 2.1;
/** Dawn, and the colour coming back after a win, take their time. */
export const DAWN_SECONDS = 2.7;
/** The last ink of a lost run is slower. */
export const DROWN_SECONDS = 3.4;

/**
 * Dusk is two wet washes. Evening straw and rust flood in from the woods, and ink runs into them before
 * they can dry. It stops where the light begins; lit ground only eases into its evening colours.
 * Once the map is dark the wash is still wet: water blooms open in it, rust lingers, and it all dries away.
 * Dawn is a fresh wash laid from the Fire outward: it goes on wet and deep, then dries to its true colour.
 * The front is pinned to the ground, so panning or zooming never slides it.
 */
export const TURN_FRAG = /* glsl */ `
uniform sampler2D uFrom;
uniform sampler2D uTo;
uniform sampler2D uDepth;
uniform sampler2D uParchmentGrain;
${LIGHT_GLSL}
uniform mat4 uViewToWorld;
uniform mat4 uOldView;    // ground to clip space a frame ago, for whichever painting was made then
uniform float uOldFrom;
uniform float uOldTo;
uniform vec2 uFire;
uniform float uProgress;
uniform float uToNight;
uniform float uDrowns;

varying vec2 vUv;

vec3 pigment(vec3 c, float density) { return clamp(c - (c - c * c) * (density - 1.0), 0.0, 1.0); }

void main() {
  vec4 at = uViewToWorld * vec4(vUv * 2.0 - 1.0, texture2D(uDepth, vUv).r * 2.0 - 1.0, 1.0);
  vec4 then = uOldView * at;
  vec2 was = then.xy / then.w * 0.5 + 0.5;
  vec3 before = texture2D(uFrom, mix(vUv, was, uOldFrom)).rgb;
  vec3 after = texture2D(uTo, mix(vUv, was, uOldTo)).rgb;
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

  // The evening wash needs room to run ahead of the ink
  float dusk = uToNight * (1.0 - uDrowns);
  float clock = clamp(uProgress / ${DUSK_DRY.toFixed(1)}, 0.0, 1.0);
  float past = mix(mix(-0.42, -0.62, dusk), 1.46, uProgress) - arrives;
  float settling = 1.0 - smoothstep(mix(0.80, 0.90, uDrowns), 1.0, uProgress);
  float turned = max(smoothstep(0.0, mix(0.055, 0.045, uToNight), past), smoothstep(0.93, 1.0, uProgress));

  // Only the ink of a lost run gets past the light
  float light = lightAt(ground).r;
  float kept = smoothstep(0.12, 0.55, light + ragged * 0.25) * uToNight * (1.0 - uDrowns);
  turned = mix(turned, smoothstep(0.0, 1.0, uProgress), kept);
  vec3 col = mix(before, after, turned);

  if (dusk > 0.5) {
    float open = 1.0 - kept;
    float wet = 1.0 - smoothstep(0.30, 1.0, clock);
    // Straw first, then rust where the ink is about to arrive
    float evening = smoothstep(-0.50, -0.20, past + ragged * 0.10) * (1.0 - turned);
    vec3 glow = mix(vec3(0.98, 0.85, 0.60), vec3(0.91, 0.66, 0.50), smoothstep(-0.30, -0.03, past + pools * 0.20));
    col *= mix(vec3(1.0), glow, evening * (0.85 + fine * 0.35) * open);
    float bT = (past + 0.44 + ragged * 0.10) / 0.020;
    float brim = exp(-bT * bT);
    col *= mix(vec3(1.0), vec3(0.86, 0.66, 0.42), brim * 0.45 * open);
    // Lit ground catches the last of the sun
    col *= mix(vec3(1.0), vec3(1.0, 0.90, 0.72), kept * sin(3.1416 * smoothstep(0.0, 0.75, clock)) * 0.55);

    // Ink stands darkest just inside its edge, and runs where the paper was wetter
    float lT = (past - 0.035) / 0.034;
    float lip = exp(-lT * lT);
    col *= mix(vec3(1.0), vec3(0.38, 0.40, 0.48), lip * 0.80 * open * (1.0 - smoothstep(0.95, 1.15, uProgress)));
    float ink = turned * open * wet;
    if (ink > 0.005) {
      col = pigment(col, 1.0 + ink * (pools * 2.6 + ragged * 1.3 + fine * 0.5));
      // Evening colour caught in the wet ink
      float caught = smoothstep(0.02, 0.22, pools * 0.9 + fingers * 0.8 + ragged * 0.35) * ink;
      col = mix(col, col * vec3(1.55, 1.02, 0.74) + vec3(0.07, 0.025, 0.0), caught * 0.75);
      // Water blooms: each opens from a drop, pushing the ink into a ragged dark rim
      vec2 cell = ground / 4.6;
      vec2 baseId = floor(cell);
      for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
        vec2 id = baseId + vec2(float(i), float(j));
        vec2 luck = fract(sin(vec2(dot(id, vec2(127.1, 311.7)), dot(id, vec2(269.5, 183.3)))) * 43758.5453);
        if (luck.y < 0.30) continue;
        float size = (0.28 + 0.42 * luck.x) * smoothstep(0.10 + 0.14 * luck.y, 0.95, clock);
        if (size <= 0.02) continue;
        float ring = length(cell - id - 0.2 - 0.6 * luck) + ragged * 0.34 + fine * 0.10 - size;
        if (ring > 0.10) continue;
        float inside = smoothstep(0.015, -0.16, ring);
        float eT = ring / 0.022;
        float edge = exp(-eT * eT) * smoothstep(0.02, 0.12, size);
        col = mix(col, col * 1.28 + vec3(0.045, 0.045, 0.050), inside * ink * 0.75);
        col *= 1.0 - edge * ink * 0.34;
      }
    }
  } else if (uToNight > 0.5) {
    // Damp creeps ahead of the ink, and the ink stands darkest just inside its edge
    float damp = smoothstep(-0.16, 0.0, past) * (1.0 - turned);
    col *= mix(vec3(1.0), vec3(0.76, 0.78, 0.84), damp * (0.55 + ragged) * settling * (1.0 - kept));
    float lT = (past - 0.035) / mix(0.030, 0.085, uDrowns);
    float lip = exp(-lT * lT);
    col *= mix(vec3(1.0), vec3(0.38, 0.40, 0.48), lip * mix(0.80, 1.0, uDrowns) * settling * (1.0 - kept));
  } else {
    // Clean water loosens the night first, then a honey wash floods in: deep while wet, lifting as it dries
    float loosened = smoothstep(-0.20, 0.0, past) * (1.0 - turned) * settling;
    col = mix(col, vec3(0.62, 0.52, 0.44), loosened * 0.38);
    float wet = turned * exp(-max(past, 0.0) * 4.2) * settling;
    col = pigment(col, 1.0 + 0.75 * wet);
    col *= mix(vec3(1.0), vec3(1.0, 0.84, 0.60), wet * 0.75);
    // Pigment gathers where the wash stops
    float rT = (past - 0.055) / 0.020;
    float rim = exp(-rT * rT);
    col *= mix(vec3(1.0), vec3(0.86, 0.60, 0.42), rim * 0.55 * settling);
  }
  gl_FragColor = vec4(col, 1.0);
}
`;
