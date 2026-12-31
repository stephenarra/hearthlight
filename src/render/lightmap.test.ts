import { describe, expect, it } from 'vitest';
import { LANTERN_LIGHT_RADIUS } from '../game/constants';
import { RUN_DEFAULT_SEEDS } from '../game/rules';
import { Sim } from '../game/sim';
import { LightMapField } from './lightmap';

describe('watercolor placement preview', () => {
  it('adds a pale wash without dimming live color, lighting the candle or leaving a trace', () => {
    const field = new LightMapField();
    const light = { x: 0, y: 0.5, z: 0, radius: LANTERN_LIGHT_RADIUS, intensity: 1 };
    const preview = { ...light, x: light.radius };
    field.update([light], 0, 0);
    const original = field.data.slice();
    field.update([light], 0, 0, preview);
    const added = field.data.filter((byte, i) => byte !== original[i]);
    expect(added.length).toBeGreaterThan(0);
    expect(Math.max(...added)).toBeLessThan(255);
    expect(field.data.every((byte, i) => i % 4 === 0 ? byte >= original[i] : byte === original[i])).toBe(true);
    field.update([light], 0, 0);
    expect(field.data).toEqual(original);
    field.texture.dispose();
  });

  it('shows the Lantern Bridge wash only after a Lantern brings the path within reach', () => {
    // A map whose opening Bridge is out of reach.
    const sim = new Sim(RUN_DEFAULT_SEEDS[6].seed);
    sim.pickRunRule(sim.runRuleChoices[0]);
    const bridge = (sim as any).makeCard('path', 'lantern_bridge');
    sim.pathCard = bridge;
    sim.selectCard(bridge.uid);
    const tiles = sim.grid.flat();
    expect(tiles.some(t => sim.getPreviewLinks(t.gridPos, 'path').relayRadius)).toBe(false);

    const lantern = sim.handCards.find(c => c.kind === 'lantern')!;
    sim.selectCard(lantern.uid);
    const lights = sim.getLightSources();
    const pos = tiles.find(t => sim.canPlaceCard(t.gridPos, lantern).valid)!.gridPos;
    const { relayRadius } = sim.getPreviewLinks(pos, lantern.tileId);
    expect(relayRadius).toBe(LANTERN_LIGHT_RADIUS);
    expect(sim.getLightSources()).toEqual(lights);
    expect(sim.handleTileLeftClick(pos)).toBe(true);
    expect(sim.grid[pos.y][pos.x].baseLightRadius).toBe(relayRadius);

    sim.selectCard(bridge.uid);
    const tip = tiles.find(t => sim.canPlaceCard(t.gridPos, bridge).valid)!.gridPos;
    expect(sim.getPreviewLinks(tip, 'path').relayRadius).toBe(LANTERN_LIGHT_RADIUS);
    expect(sim.handleTileLeftClick(tip)).toBe(true);
    expect(sim.grid[tip.y][tip.x].baseLightRadius).toBe(LANTERN_LIGHT_RADIUS);
  });
});
