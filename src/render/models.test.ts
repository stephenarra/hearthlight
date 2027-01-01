import { describe, expect, it } from 'vitest';
import page from '../../docs/models.md?raw';
import { EXTRAS } from './storybookTrees';

// docs/models.md decides what things look like. These checks fail when the 3D code drifts from it.
const sources = {
  ...import.meta.glob(['./**/*.ts', '!./**/*.test.ts'], { query: '?raw', import: 'default', eager: true, base: '/src/render' }),
  ...import.meta.glob('/assets/blender/units/*.py', { query: '?raw', import: 'default', eager: true }),
} as Record<string, string>;
const source = (path: string) => sources[path.replace('src/render/', './')] ?? sources['/' + path];
const colors = (text: string) => [...new Set(text.match(/#[0-9A-F]{6}\b/gi) ?? [])];

const things = new Map(page.split(/^## /m).slice(1).map((part) => [part.slice(0, part.indexOf('\n')), part.split(/^(?:---|# )/m)[0]]));
const defined = [...things].filter(([, text]) => text.includes('- **Shape:**'));
const line = (name: string, label: string) => things.get(name)?.match(new RegExp(`^- \\*\\*${label}:\\*\\* (.*)$`, 'm'))?.[1] ?? '';

describe('docs/models.md', () => {
  it.each(defined)('%s has a full definition, and its colors are the ones in its 3D model', (name) => {
    for (const label of ['Shape', 'Parts', 'Colors', 'Picture', 'Never', '3D']) expect(line(name, label), `${name}: ${label}`).not.toBe('');
    const files = [...line(name, '3D').matchAll(/`([^`]+\.(?:ts|py))`/g)].map((m) => m[1]);
    expect(files.length).toBeGreaterThan(0);
    const code = files.map((f) => { expect(source(f), f).toBeTruthy(); return source(f); }).join('\n').toUpperCase();
    expect(colors(things.get(name)!).filter((c) => !code.includes(c.toUpperCase())), 'colors missing from the 3D code').toEqual([]);
  });

  it('the village materials are the ones in the code', () => {
    const table = page.slice(page.indexOf('# The village'), page.indexOf('## The Fire'));
    const code = source('src/render/storybookTrees.ts').toUpperCase();
    expect(colors(table).length).toBeGreaterThan(10);
    expect(colors(table).filter((c) => !code.includes(c.toUpperCase())), 'colors missing from the 3D code').toEqual([]);
  });

  it.each([['The Fire', 'hearth'], ['Acorn Tower', 'acorn_tower'], ['Beehive', 'beehive'], ['Lantern', 'lantern_post'], ['Bridge', 'bridge']] as const)('%s has the extras it says', (name, kind) => {
    const written = line(name, 'Extras').split('.')[0].split(', ');
    expect([...written].sort()).toEqual([...new Set(EXTRAS[kind])].filter((e) => e !== 'plain').sort());
  });

  it('defines every model the game builds', () => {
    const built = page.match(/`(hearth|acornTower|beehive|lanternPost|lanternLamp|bridge|bramble|pine|emberHeart|glowroot)`/g) ?? [];
    const models = source('src/render/storybookTrees.ts').match(/^const MODELS = \{(.*)\};$/m)![1].split(',').map((m) => m.split(':').pop()!.trim());
    for (const m of models) expect(built).toContain('`' + m + '`');
  });
});
