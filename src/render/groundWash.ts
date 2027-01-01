import { PAINT_GLSL, colourFrom } from './shaders/paint';

/**
 * How everything that is part of the land is painted: river, road, ledges. Flat washes laid one over another
 * with clear edges, one thin broken pen line, and bare paper with a little ink where no light falls.
 * Share these so the land always looks like it came from one hand.
 */
export const LAND_GLSL = /* glsl */ `
${PAINT_GLSL}
struct Light { float paint; float amber; float night; float pool; vec4 paper; };
Light landLight(vec3 at) {
  Light l;
  l.paper = texture2D(uParchmentGrain, at.xz * 0.24 + at.y * 0.16);
  vec4 lm = lightAt(at.xz);
  l.paint = smoothstep(${colourFrom('land')}, lm.r + (l.paper.a - 0.5) * 0.24 * step(0.02, lm.r));
  l.amber = amberOf(lm);
  l.night = nightAt(at.xz);
  l.pool = hearthAt(at.xz);
  return l;
}
float landSun(vec4 coord, float bias) { return sunAt(coord, bias, 1.8); }
/** Lay a cast shadow over land that is already light. In the dark there is hardly any sun to lose. */
vec3 landShade(vec3 col, Light l, float sun) {
  vec3 shade = mix(vec3(0.50, 0.54, 0.66), vec3(0.32, 0.30, 0.42), l.night);
  return col * mix(mix(vec3(1.0), shade, mix(0.52, 0.34, l.night) * mix(0.26, 1.0, l.paint)), vec3(1.0), sun);
}
/** Sketch where it is dark, pigment where it is lit, by day and by lamplight. Returns linear colour. */
vec3 landColour(vec3 sketch, vec3 pigment, Light l, float sun) {
  pigment *= 1.0 + (l.paper.r - 0.84) * 0.5;
  float flame = flameOf(l.amber);
  vec3 dark = uTwilight * (0.84 + 1.06 * lum(sketch));
  vec3 warm = pigment * mix(vec3(0.88, 0.88, 0.92), vec3(1.0, 0.94, 0.82), flame) + vec3(1.0, 0.83, 0.56) * 0.02 * flame;
  return landShade(toLight(mix(mix(sketch, firelit(pigment, l.pool, 0.0), l.paint), mix(dark, firelit(warm, l.pool, 1.0), l.paint), l.night)), l, sun);
}
`;

export { paintUniforms as landUniforms } from './shaders/paint';
