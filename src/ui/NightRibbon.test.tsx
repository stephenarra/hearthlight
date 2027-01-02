import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { Sim } from '../game/sim';
import {
  BRAMBLE_DAMAGE,
  CLIMB_REACH,
  EMBER_BURN,
  GLOWROOT,
  MAPS,
  MODIFIERS,
  RELICS,
  SPECIAL_RAIDER_FROM,
  getEnemyName,
  type BossSlot,
} from '../game/rules';
import { RUN_MOLE_SURFACE_TILES } from '../game/constants';
import { NightRibbon } from './NightRibbon';
import { GroundStamp, BossStamp, ModifierStamp, RelicStamp, SpecialRaiderStamp } from './RuleStamp';
import { RunStamp, RunStampView } from './RunStamp';

function baseSnapshot(seed = MAPS[0].seed) {
  const sim = new Sim(seed);
  return sim.getRunSnapshot();
}

describe('RuleStamp', () => {
  it('renders valid inline SVGs for all bosses, modifiers, relics, and special raiders reading numbers from rules.ts', () => {
    const stag = renderToStaticMarkup(<BossStamp kind="pale_stag" />);
    const brute = renderToStaticMarkup(<BossStamp kind="root_brute" />);
    expect(stag).toContain('<svg');
    expect(stag).toContain('aria-hidden="true"');
    expect(brute).toContain('<svg');
    expect(brute).toContain('flattens');

    const bees = renderToStaticMarkup(<ModifierStamp kind="bees" />);
    const thorn = renderToStaticMarkup(<ModifierStamp kind="thorn" />);
    const goat = renderToStaticMarkup(<ModifierStamp kind="goat" />);
    expect(bees).toContain('dark');
    expect(bees).toContain('lit');
    expect(thorn).toContain(`−${BRAMBLE_DAMAGE}`);
    expect(goat).toContain(`+${CLIMB_REACH}`);

    const ember = renderToStaticMarkup(<RelicStamp kind="ember" />);
    const root = renderToStaticMarkup(<RelicStamp kind="root" />);
    expect(ember).toContain(`−${EMBER_BURN}`);
    expect(root).toContain(`≤${GLOWROOT.path}`);
    expect(root).toContain(`×${GLOWROOT.mult}`);

    const mole = renderToStaticMarkup(<SpecialRaiderStamp kind="mole" />);
    const boar = renderToStaticMarkup(<SpecialRaiderStamp kind="boar" />);
    expect(mole).toContain(`${RUN_MOLE_SURFACE_TILES}`);
    expect(boar).toContain('×1 hit');

    const brambleGround = renderToStaticMarkup(<GroundStamp mix="bramble" />);
    const cliffGround = renderToStaticMarkup(<GroundStamp mix="cliff" />);
    expect(brambleGround).toContain(`−${BRAMBLE_DAMAGE}`);
    expect(cliffGround).toContain('rs-badge-moss');
  });
});

describe('NightRibbon', () => {
  it('renders nodes 1..maxDays, highlights the current day, and pins the special raider and bosses', () => {
    const snap = { ...baseSnapshot(), day: 4, maxDays: 9 };
    const html = renderToStaticMarkup(<NightRibbon snap={snap} />);
    const nodes = html.match(/class="ribbon-node /g) ?? [];
    expect(nodes.length).toBe(9);
    expect(html).toContain('aria-current="step"');
    expect(html).toContain('ribbon-pin is-special is-active');
    expect(html).toContain('ribbon-pin is-boss is-soon'); // Pale Stag on Night 5 is tomorrow
    expect(html).toContain('→5');
    expect(html).toContain(`Nights 1 to 9`);
  });

  it('dynamically renders custom boss schedules including 3 bosses and swapped slots', () => {
    const customBosses: BossSlot[] = [
      { kind: 'root_brute', night: 2 },
      { kind: 'pale_stag', night: 5 },
      { kind: 'root_brute', night: 8 },
    ];
    const snap = { ...baseSnapshot(), day: 5, maxDays: 9, bosses: customBosses };
    const html = renderToStaticMarkup(<NightRibbon snap={snap} />);
    const bossPins = html.match(/class="ribbon-pin is-boss /g) ?? [];
    expect(bossPins.length).toBe(3);
    expect(html).toContain('ribbon-pin is-boss is-done'); // Night 2 < Day 5
    expect(html).toContain('ribbon-pin is-boss is-now'); // Night 5 === Day 5
    expect(html).toContain(getEnemyName('root_brute'));
    expect(html).toContain(getEnemyName('pale_stag'));
  });

  it('hides the timeline track during guided Day 1 and handles zero bosses cleanly', () => {
    const snap = { ...baseSnapshot(), day: 1, bosses: [] };
    const guidedHtml = renderToStaticMarkup(<NightRibbon snap={snap} guided />);
    expect(guidedHtml).toContain('Day 1');
    expect(guidedHtml).not.toContain('night-ribbon-track');

    const emptyBossHtml = renderToStaticMarkup(<NightRibbon snap={snap} />);
    expect(emptyBossHtml).toContain('night-ribbon-track');
    expect(emptyBossHtml).not.toContain('ribbon-pin is-boss');
    expect(emptyBossHtml).toContain(`Night ${SPECIAL_RAIDER_FROM}`);
  });
});

describe('RunStamp', () => {
  it('shows map name, both relics, special raider, and omits modifier card when none is active', () => {
    const snap = { ...baseSnapshot(MAPS[0].seed), modifier: null };
    const html = renderToStaticMarkup(<RunStamp snap={snap} onBegin={() => {}} />);
    expect(html).toContain(MAPS[0].label);
    expect(html).toContain(RELICS.ember.name);
    expect(html).toContain(RELICS.root.name);
    expect(html).toContain('Light one to wake it');
    expect(html).not.toContain(MODIFIERS.bees.name);
    expect(html).not.toContain(MODIFIERS.thorn.name);
    expect(html).toContain('Begin');
  });

  it('shows active modifier card when present and wires the onBegin callback', () => {
    const onBegin = vi.fn();
    const snap = { ...baseSnapshot(MAPS[1].seed), modifier: 'bees' as const };
    const html = renderToStaticMarkup(<RunStamp snap={snap} onBegin={onBegin} />);
    expect(html).toContain(MAPS[1].label);
    expect(html).toContain(MODIFIERS.bees.name);
    expect(html).toContain(MODIFIERS.bees.short);

    const tree = RunStampView({ snap, onBegin, titleId: 't' });
    tree.props.onCancel({ preventDefault: vi.fn() });
    const fakeDialog = {};
    tree.props.onClick({ target: fakeDialog, currentTarget: fakeDialog });
    tree.props.onKeyDown({ key: 'Escape', repeat: false, target: fakeDialog, preventDefault: vi.fn() });
    const actionsDiv = tree.props.children[tree.props.children.length - 1];
    actionsDiv.props.children.props.onClick();
    expect(onBegin).toHaveBeenCalledTimes(4);
  });
});
