import * as THREE from 'three';
import { PAINT_GLSL, WIND, WIND_GLSL, colourFrom, paintUniforms } from './paint';
import type { PainterlyUniforms } from './painterlyShader';

/**
 * The meadow: the sheet everything else stands on, and the largest thing on screen, so it only does what
 * flat ground needs. Dark ground is never given its colours and lit ground is never hatched.
 */

/** How far a full gust bows painted grass, in texture space: about a fortieth of a tile on the finely painted board. */
const SWAY = 0.0017;

const VERTEX = /* glsl */ `
uniform mat4 uShadowMatrix;
uniform sampler2D uEnvMapDay;
uniform sampler2D uEnvMapNight;
uniform float uHasEnvMap;
uniform float uNightFactor;
uniform float uTime;
${WIND_GLSL}
varying float vWind;
varying vec3 vWorldPos;
varying vec3 vNormalW;
varying vec3 vSky; // the tint of open sky over this spot
varying float vSheen; // moonlight caught at a low angle
varying vec2 vUv;
varying vec4 vShadowCoord;
vec3 skyIn(sampler2D sky, vec3 dir) {
  vec4 c = texture2D(sky, vec2(atan(dir.z, dir.x) / 6.2831853 + 0.5, 1.0 - acos(clamp(dir.y, -1.0, 1.0)) / 3.14159265));
  return c.rgb * (c.a * 8.0);
}
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  vSky = mix(vec3(1.0), 0.80 + 0.62 * mix(skyIn(uEnvMapDay, vNormalW), skyIn(uEnvMapNight, vNormalW), uNightFactor), uHasEnvMap);
  vSheen = pow(max(1.0 - clamp(dot(vNormalW, normalize(cameraPosition - wp.xyz)), 0.0, 1.0), 0.0), 2.75);
  vWind = windAt(wp.xz);
  vUv = uv;
  vShadowCoord = uShadowMatrix * wp;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const FRAGMENT = /* glsl */ `
${PAINT_GLSL}
uniform sampler2D uMap;
uniform vec3 uSeasonGrass;
varying float vWind;
varying vec3 vWorldPos;
varying vec3 vNormalW;
varying vec3 vSky;
varying float vSheen; // moonlight caught at a low angle
varying vec2 vUv;
varying vec4 vShadowCoord;

const vec3 CREAM = vec3(0.984, 0.953, 0.886);
const vec3 TEA = vec3(0.933, 0.875, 0.769);

/** Loose pen hatching, in clumps with bare paper left between them. Grass only, so a path stays readable. */
float hatching(vec2 at, vec4 paper, float grassy) {
  float waver = (paper.b - 0.5) * 0.9 + (paper.a - 0.5) * 0.5;
  float one = at.x * 5.89 + at.y * 7.41 + waver * 1.6, two = at.x * 5.89 - at.y * 7.41 - waver * 1.4;
  float fOne = max(fwidth(one), 0.008), fTwo = max(fwidth(two), 0.008);
  if (grassy < 0.01) return 0.0;
  float aOne = max(fOne * 0.65, 0.015), aTwo = max(fTwo * 0.65, 0.015);
  float first = (1.0 - smoothstep(0.062 - aOne, 0.062 + aOne, abs(fract(one + 0.5) - 0.5))) * (1.0 - smoothstep(0.32, 0.56, fOne));
  float second = (1.0 - smoothstep(0.050 - aTwo, 0.050 + aTwo, abs(fract(two + 0.5) - 0.5))) * (1.0 - smoothstep(0.32, 0.56, fTwo));
  // Most of a sheet falls between two lines, and needs no more thought
  if (first + second < 0.004) return 0.0;
  float lifts = smoothstep(0.22, 0.46, noise(at * 3.1 + vec2(2.2, 9.1)));
  return grassy * lifts * max(first * smoothstep(0.44, 0.64, noise(at * 0.85 + vec2(7.3, -2.1))), second * smoothstep(0.62, 0.82, noise(at * 1.15 + vec2(-5.2, 3.7))));
}

void main() {
  vec2 at = vWorldPos.xz;
  vec4 paper = texture2D(uParchmentGrain, at * 0.24 + vWorldPos.y * 0.16);
  float tooth = paper.r, cloud = paper.b, blotch = paper.a;
  float washCloud = cloud * 0.66 + blotch * 0.34;
  vec4 light = lightAt(at);
  float night = nightAt(at);
  float amber = amberOf(light);

  // Grass and flowers painted on lit ground bow as the wind passes; in the dark the drawing is still
  float bow = vWind * smoothstep(0.15, 0.70, light.r);
  vec2 uv = vUv + vec2(${-WIND[0]}, ${WIND[1]}) * bow * ${SWAY.toFixed(5)};
  vec3 drawing = texture2D(uMap, uv).rgb;
  float value = lum(drawing);
  float grassy = smoothstep(0.00, 0.12, drawing.g - drawing.r) * smoothstep(0.05, 0.18, drawing.g - drawing.b);
  float pale = 1.0 - smoothstep(0.66, 0.98, tooth);
  float grains = pale * (0.42 + 0.58 * cloud);

  // 1. Where the colour reaches. A wash wanders in bays and fingers, and further out it bleeds
  float paint = light.r, reach = 1.0, teal = 1.0, colour = 1.0, lobe = 0.5, broad = 0.5;
  vec2 warp = vec2(cloud - 0.5, blotch - 0.5) * 1.75;
  bool edge = light.r < 0.995;
  if (edge) {
    float low = noise((at + warp) * vec2(0.50, 0.64) + vec2(1.9, -2.3));
    broad = noise((at - warp * 0.48) * vec2(0.32, 0.26) + vec2(-4.1, 2.7));
    lobe = noise((at - warp * 0.72) * 1.55 + vec2(-3.1, 4.2));
    float ragged = (lobe - 0.5) * 0.92 + (blotch - 0.5) * 0.80 + (cloud - 0.5) * 0.52;
    float puddle = (low - 0.5) * 1.38 + (broad - 0.5) * 0.95 + (cloud - 0.5) * 0.58;
    float window = smoothstep(0.0, 0.16, light.r) * (1.0 - smoothstep(0.76, 1.0, light.r));
    paint = clamp(light.r + (ragged * 0.30 + puddle * mix(0.42, 0.34, uNightFactor)) * window, 0.0, 1.0);
    vec2 here = lightUv(at);
    reach = max(light.r, texture2D(uLightMap, here + vec2(cloud - 0.5, blotch - 0.5) * 0.064 + vec2(low - 0.5, 0.5 - lobe) * 0.032).r);
    reach = clamp(reach + (puddle * 0.42 + ragged * 0.24) * smoothstep(0.0, 0.14, reach), 0.0, 1.0);
    teal = texture2D(uLightMap, here + vec2(blotch - 0.5, 0.5 - cloud) * 0.056 + vec2(0.020, -0.012)).r;
    teal = clamp(teal + (ragged * 0.30 - puddle * 0.20) * smoothstep(0.0, 0.14, teal), 0.0, 1.0);
    vec2 day = vec2(${colourFrom('ground')}), lamp = vec2(${colourFrom('groundNight')});
    vec2 from = mix(day, lamp, uNightFactor);
    colour = smoothstep(from.x, from.y * mix(0.82, 1.12, broad), max(paint, reach * 0.7));
  }
  float coolSide = 0.5;
  if (colour > 0.0 || (edge && max(reach, teal) > 0.0)) {
    coolSide = clamp(0.52 + (noise((at + vec2(1.6, -0.9)) * 0.46 + warp * 0.62) - 0.5) * 1.56 + (blotch - 0.5) * 0.62 - at.x * 0.045, 0.0, 1.0);
  }

  // 2. Bare paper with a little pen
  vec3 sketch = vec3(0.0);
  vec3 inkNight = vec3(0.0);
  if (colour < 0.995) {
    float hatch = hatching(at, paper, grassy);
    vec3 page = mix(uParchment, mix(TEA, vec3(0.945, 0.898, 0.804), smoothstep(0.32, 0.78, washCloud)), 0.025);
    page = mix(page, vec3(0.961, 0.922, 0.839), 0.20);
    float body = mix(mix(0.62, 1.0, smoothstep(0.08, 0.82, value)), 0.94, 0.86);
    sketch = page * mix(1.0, mix(0.72, 1.0, body), 0.30);
    // What was drawn on the map in neutral ink shows through: banks, tufts, the road's old line
    float hue = max(drawing.r, max(drawing.g, drawing.b)) - min(drawing.r, min(drawing.g, drawing.b));
    float ink = (1.0 - smoothstep(0.32, 0.66, value)) * (1.0 - smoothstep(0.05, 0.12, hue)) * 0.24
      + (1.0 - smoothstep(0.30, 0.56, value)) * (1.0 - smoothstep(0.12, 0.20, hue)) * 0.60;
    float away = smoothstep(11.5, 23.0, length(at));
    sketch = mix(sketch, mix(vec3(0.212, 0.170, 0.162), vec3(0.46, 0.42, 0.39), away * 0.48), min(ink, 0.78));
    sketch = mix(sketch, mix(vec3(0.334, 0.292, 0.281), vec3(0.373, 0.329, 0.308), away), hatch * 0.50);
    inkNight = mix(uTwilight * (0.86 + 0.42 * body), body * uTwilight * 1.95, 0.42) * mix(0.98, 1.15, smoothstep(0.0, 0.7, normalize(uLightDir).y)) + vec3(0.21, 0.23, 0.32) * vSheen;
    inkNight = mix(inkNight, uTwilight * 0.56, hatch * 0.24);
  }

  // 3. Fresh washes of grass
  vec3 lit = vec3(0.0);
  vec3 lamplit = vec3(0.0);
  if (colour > 0.0) {
    // The pen belongs to the dark. In the light a drawn line softens into the wash round it, but enough is left to keep flowers and grass sharp
    vec3 wet = texture2D(uMap, uv, 3.2).rgb;
    vec3 pigment = mix(drawing, wet, smoothstep(0.03, 0.16, lum(wet) - value) * 0.62);
    pigment = mix(pigment, uSeasonGrass * (0.35 + value), grassy * mix(0.22, 0.44, smoothstep(0.24, 0.76, washCloud)));
    float v = lum(pigment);
    lit = mix(vec3(v), pigment, 1.16);
    lit *= 0.97 + 0.06 * noise(vec2(at.x * 1.6 + cloud * 0.55, at.y * 5.0));
    vec3 bloom = mix(vec3(0.88, 0.78, 0.44), vec3(0.28, 0.62, 0.66), smoothstep(0.38, 0.78, coolSide) * 0.50);
    lit = mix(lit, lit * 0.89 + bloom * 0.20, min(washCloud * 0.11, 0.13));
    lit = mix(lit, CREAM, 0.035);
    lit = mix(lit, mix(vec3(v), lit, 1.20) * 0.88, grains * 0.22);
    // Where the sun strikes square the paper shows a little more
    float sunny = dot(normalize(vNormalW), normalize(uLightDir));
    lit = mix(lit * vec3(0.548, 0.598, 0.699), lit * 1.02, smoothstep(-0.10, 0.22, sunny));
    lit = mix(lit, mix(lit * 1.12, CREAM, 0.08), smoothstep(0.50, 0.78, sunny));
    // A gust shows as a slightly paler sweep over the grass, too faint to be taken for light
    lit *= 1.0 + 0.045 * grassy * smoothstep(0.35, 0.95, bow);
    if (night > 0.0) {
      float flame = flameOf(amber);
      float soft = smoothstep(-0.24, 0.16, sunny) * 0.55 + smoothstep(0.28, 0.72, sunny) * 0.45;
      lamplit = pigment * mix(vec3(0.73, 0.76, 0.84), vec3(1.02, 0.98, 0.96), soft) * mix(vec3(1.0), vec3(1.12, 1.06, 0.94), flame);
      lamplit += vec3(1.0, 0.834, 0.559) * (0.04 * amber + 0.09 * flame);
      lamplit *= 1.0 - 0.011 * grains;
      // Lamplight mutes green to a deep moss
      lamplit += vec3(-0.02, -0.16, 0.02) * max(0.0, lamplit.g - max(lamplit.r, lamplit.b));
      lamplit.g -= 0.03 * smoothstep(0.10, 0.30, lamplit.g - lamplit.b);
    }
  }
  float pool = hearthAt(at);
  vec3 col = mix(mix(sketch, firelit(lit, pool, 0.0), colour), mix(inkNight, firelit(lamplit, pool, 1.0), colour), night);

  // 4. The wet edge: a honey and moss bleed, a cool one on the shaded side, and the lines where each dried
  if (edge && max(reach, teal) > 0.0) {
    float pigmented = 0.52 + 0.76 * min(blotch * 0.68 + cloud * 0.46, 1.0);
    float grainy = 0.74 + 0.44 * grains;
    float deposits = smoothstep(0.40, 0.68, lobe * 0.65 + broad * 0.35);
    vec3 nightTeal = vec3(0.16, 0.34, 0.44);

    float bleed = smoothstep(0.08, 0.24, reach) * (1.0 - smoothstep(0.30, 0.48, paint)) * (0.22 + 0.20 * cloud) * grainy;
    vec3 honey = mix(vec3(0.86, 0.80, 0.54), vec3(0.60, 0.76, 0.50), smoothstep(0.14, 0.40, reach));
    col = mix(col, mix(honey, mix(nightTeal, vec3(0.33, 0.34, 0.37), cloud * 0.5), night) * (1.0 - 0.009 * grains), clamp(bleed * mix(0.82, 0.52, night), 0.0, 0.48));

    float cool = smoothstep(0.38, 0.78, coolSide);
    bleed = smoothstep(0.10, 0.24, teal) * (1.0 - smoothstep(0.32, 0.52, paint)) * cool * (0.34 + 0.28 * blotch) * grainy;
    col = mix(col, mix(vec3(0.26, 0.68, 0.76), nightTeal * 1.18, night), clamp(bleed * mix(0.84, 0.58, night), 0.0, 0.56));

    float lip = (reach - 0.095) / (0.028 + 0.018 * blotch);
    float tide = exp(-lip * lip) * (1.0 - smoothstep(0.28, 0.48, paint)) * deposits * pigmented;
    col = mix(col, mix(vec3(0.36, 0.44, 0.24), vec3(0.310, 0.285, 0.255), night), clamp(tide * mix(0.28, 0.22, night), 0.0, 0.38));

    lip = (teal - 0.145) / (0.025 + 0.016 * cloud);
    tide = exp(-lip * lip) * cool * (1.0 - smoothstep(0.34, 0.54, paint)) * deposits * pigmented;
    col = mix(col, mix(vec3(0.11, 0.42, 0.52), vec3(0.09, 0.28, 0.42), night), clamp(tide * mix(0.32, 0.25, night), 0.0, 0.40));

    lip = (paint - 0.34) / (0.028 + 0.018 * blotch);
    vec3 deep = mix(vec3(0.645, 0.366, 0.228), mix(mix(vec3(value), drawing, 1.42) * 0.66, vec3(0.36, 0.44, 0.24), 0.42), 0.56);
    col = mix(col, mix(deep, mix(col * 0.72, vec3(0.62, 0.46, 0.27), 0.34), night), clamp(exp(-lip * lip) * pigmented * mix(0.28, 0.36, night), 0.0, 0.52));
  }

  // 5. A wet ring runs out through fresh colour
  if (light.b > 0.004) {
    float ring = clamp(light.b * (0.75 + 0.35 * blotch) * (0.80 + 0.20 * sin(uTime * 10.0 + at.x * 8.0 + at.y * 7.0 + blotch * 4.0)), 0.0, 1.0);
    vec3 honey = mix(vec3(0.973, 0.841, 0.662), vec3(1.0, 0.825, 0.542), night);
    col = mix(col, honey, ring * mix(0.46, 0.58, night)) + honey * ring * mix(0.08, 0.18, night);
  }

  // 6. Paper: the sheet fades at its margin, and its grain shows through
  float out_ = length(at);
  float margin = mix(smoothstep(15.0, 26.0, out_), smoothstep(9.5, 19.5, out_), colour);
  vec3 page = mix(uParchment, mix(uParchment, TEA, 0.25 + 0.25 * smoothstep(0.28, 0.78, washCloud)), 0.14);
  col = mix(col, mix(page, uTwilight * mix(0.66, 0.84, smoothstep(0.24, 0.80, washCloud)), night), margin * mix(0.62, 1.0, night));
  float bite = tooth - 0.84, laid = colour * (1.0 - margin);
  col *= mix(vec3(1.0), vec3(0.96, 0.91, 0.82), clamp(-bite * 1.6, 0.0, 0.12) * (1.0 - night) * mix(0.10, 0.40, laid));
  col *= clamp(1.0 + bite * mix(mix(0.08, 0.34, laid), 0.16, night), 0.93, 1.05);
  col *= 1.0 - clamp((0.97 - paper.g) * 0.38, 0.0, 0.08) * mix(mix(0.05, 0.18, laid), 0.10, night);
  col += vec3(0.055, 0.062, 0.095) * bite * night;
  // Low ground holds more pigment than high
  vec3 settled = mix(vec3(0.84, 0.78, 0.74), vec3(1.06, 1.03, 0.96), smoothstep(0.02, 0.62, vWorldPos.y));
  col *= mix(vec3(1.0), settled, mix(0.28, 0.16, night) * (1.0 - margin * 0.65));
  col = mix(col, CREAM, colour * (1.0 - night * 0.55) * 0.03);

  // 7. Shadows of what stands on it, the tint of the sky, and haze far off
  col = clamp(col, 0.0, 1.0);
  col = col * (col * (col * 0.305306011 + 0.682171111) + 0.012522878);
  float sun = margin >= 0.99 ? 1.0 : sunAt(vShadowCoord, 0.00095, 1.95);
  vec3 shade = mix(vec3(0.36, 0.44, 0.52), vec3(0.32, 0.30, 0.42), night);
  col *= mix(mix(vec3(1.0), shade, mix(0.92, 0.44, night) * mix(0.26, 1.0, colour)), vec3(1.0), sun);
  col *= mix(vec3(1.0), vSky, mix(0.18, 0.24, night) * (1.0 - margin * 0.70) * 0.98);
  float haze = smoothstep(13.5, 27.0, out_) * mix(mix(0.08, 0.18, colour), 0.30, night)
    + (1.0 - smoothstep(-0.35, 1.25, vWorldPos.y)) * 0.10 * smoothstep(10.0, 21.0, out_) * mix(0.45, 1.0, night);
  col = mix(col, mix(vec3(0.911, 0.807, 0.604), vec3(0.018, 0.018, 0.043), night), clamp(haze, 0.0, 0.34));
  gl_FragColor = vec4(col, 1.0);
}
`;

/** One sheet of painted ground. */
export function createGroundMaterial(shared: PainterlyUniforms, map: THREE.Texture): THREE.ShaderMaterial {
  const { uSeasonGrass, uEnvMapDay, uEnvMapNight, uHasEnvMap } = shared;
  return new THREE.ShaderMaterial({
    uniforms: { ...paintUniforms(shared), uSeasonGrass, uEnvMapDay, uEnvMapNight, uHasEnvMap, uMap: { value: map } },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
  });
}
