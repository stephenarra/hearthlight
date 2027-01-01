import { describe, expect, it } from 'vitest';

// The painting has one set of rules, in paint.ts. These fail when a shader starts keeping its own copy.
const sources = import.meta.glob(['../**/*.ts', '!../**/*.test.ts'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const others = Object.entries(sources).filter(([path]) => !path.endsWith('/paint.ts'));
const holding = (mark: string) => others.filter(([, text]) => text.includes(mark)).map(([path]) => path);

describe('the shared rules of the painting', () => {
  it('reads every shader', () => expect(others.length).toBeGreaterThan(30));
  it.each([
    ['the light map', 'uniform sampler2D uLightMap'],
    ['how dark it is', 'uniform float uNightSweep'],
    ['the brush noise', '123.34'],
  ])('only paint.ts looks up %s', (_, mark) => expect(holding(mark)).toEqual([]));
  it('only the sun in paint.ts reads the shadow map', () => expect(holding('texture2D(uShadowMap').filter((p) => !p.endsWith('/painterlyShader.ts'))).toEqual([]));
});
