import { describe, expect, it } from 'vitest';
import { PRISM_WIRE_DAMAGE_PER_SEC, SPELL_CARD_SPECS, UNIFIED_DRAFT_DAYS } from './constants';
import { recomputeNetwork } from './network';
import { readPlan } from './planning';
import { GameSim } from './sim';

function startDeckSim(seed = 1, overrides: Record<string, unknown> = {}) {
  const sim = new GameSim(seed, 'berry-cards', { runDeckEnabled: true, runModifiersEnabled: false, ...overrides });
  sim.startGame(seed);
  return sim;
}

function makeEnemy(id: string, kind: 'weasel' | 'stoat', x: number, y: number, hp = 300) {
  return {
    id,
    kind,
    pos: { x, y },
    path: [{ x: Math.round(x), y: Math.round(y) }],
    pathIndex: 1,
    hp,
    maxHp: hp,
    damage: 0,
    moveSpeed: 0,
    attackCooldown: 99,
    attackInterval: 1,
    targetTile: { x: Math.round(x), y: Math.round(y) },
    targetSquadId: null,
    slowTimer: 0,
    slowFactor: 0,
    facingAngle: 0,
    attackAnimTimer: 0,
    hitFlashTimer: 0,
    isFlying: false,
    knockbackTimer: 0,
    knockbackVel: { x: 0, y: 0 },
  };
}

describe('unified run deck, night spells, and prism post', () => {
  it('starts Day 1 with pinned Lantern Post, guaranteed Signal Flare, and 7-card total deck', () => {
    const sim = startDeckSim();
    const pinned = sim.hand.filter(c => c.isPinned);
    expect(pinned).toHaveLength(1);
    expect(pinned[0].tileId).toBe('lantern_post');
    expect(sim.hand.some(c => c.spellCardId === 'signal_flare')).toBe(true);
    expect(sim.hand).toHaveLength(4); // pinned Lantern + 3 drawn (including Signal Flare)
    expect(sim.deck).toHaveLength(4); // remaining 4 cards in draw pile
    expect(sim.discard).toHaveLength(0);
  });

  it('keeps pinned Lantern Post in hand after playing and discards non-pinned buildings', () => {
    const sim = startDeckSim();
    sim.berries = 20;
    const lantern = sim.hand.find(c => c.isPinned)!;
    const lanternSpot = sim.grid.flat().find(t => sim.getCardPlacement(t.gridPos, lantern).valid)!.gridPos;
    sim.selectCard(lantern.uid);
    expect(sim.selectedCardUid).toBe(lantern.uid);
    expect(sim.placeCardAt(lanternSpot)).toBe(true);
    expect(sim.hand.some(c => c.isPinned)).toBe(true);
    expect(sim.discard).toHaveLength(0);

    const bld = sim.hand.find(c => !c.isPinned && !c.spellCardId)!;
    const bldSpot = sim.grid.flat().find(t => sim.getCardPlacement(t.gridPos, bld).valid)!.gridPos;
    sim.selectCard(bld.uid);
    expect(sim.selectedCardUid).toBe(bld.uid);
    expect(sim.placeCardAt(bldSpot)).toBe(true);
    expect(sim.hand.some(c => c.uid === bld.uid)).toBe(false);
    expect(sim.discard.some(c => c.tileId === bld.tileId)).toBe(true);
  });

  it('keeps drawn Spell cards into Night Phase and discards unplayed buildings at Dusk', () => {
    const sim = startDeckSim();
    expect(sim.ringDuskBell()).toBe(true);
    expect(sim.hand.some(c => c.spellCardId === 'signal_flare')).toBe(true);
    expect(sim.hand.every(c => Boolean(c.spellCardId))).toBe(true);
    expect(sim.discard.length).toBe(2); // the 2 unplayed non-pinned Day buildings
  });

  it('Signal Flare reveals cloaked raiders in ink so towers can shoot them, then expires', () => {
    const sim = startDeckSim(1, { enemiesRequireLight: true });
    for (const row of sim.grid) {
      for (const t of row) {
        if (t.tileId === 'lantern_post' || t.tileId === 'cottage') {
          t.tileId = 'empty';
          t.baseLightRadius = 0;
        }
      }
    }
    const tower = sim.grid[5][4];
    tower.tileId = 'squirrel_belfry';
    tower.placed = true;
    tower.isSnuffed = false;
    tower.fireCooldown = 0;
    recomputeNetwork(sim.grid, sim.landmarks, [], 0, 2.5, 1.0, true);
    sim.squads.forEach(s => { s.pos = { x: 5, y: 5 }; s.currentTile = { x: 5, y: 5 }; s.anchorTile = { x: 5, y: 5 }; });

    sim.berries = 10;
    sim.ringDuskBell();
    const weasel = makeEnemy('dark-1', 'weasel', 2, 5, 500);
    (sim as unknown as { enemies: Record<string, unknown>[]; spawnQueue: unknown[] }).enemies = [weasel];
    (sim as unknown as { spawnQueue: unknown[] }).spawnQueue = [];
    for (let i = 0; i < 12; i++) sim.step(0.05);
    expect(weasel.hp).toBe(500);

    const flare = sim.hand.find(c => c.spellCardId === 'signal_flare')!;
    expect(flare).toBeDefined();
    sim.selectCard(flare.uid);
    expect(sim.selectedCardUid).toBe(flare.uid);
    expect(sim.castSpellAt({ x: 2, y: 5 })).toBe(true);
    expect(sim.tempLights).toHaveLength(1);
    expect(sim.berries).toBe(10 - SPELL_CARD_SPECS.signal_flare.cost);
    for (let i = 0; i < 20; i++) sim.step(0.05);
    expect(weasel.hp).toBeLessThan(500);

    // Advance past flare duration -> light disappears cleanly.
    for (let i = 0; i < 130 && sim.phase === 'NIGHT_PHASE'; i++) sim.step(0.05);
    expect(sim.tempLights).toHaveLength(0);
  });

  it('casts Bell Shock, Creek Surge, and Kindle with their documented effects', () => {
    const sim = startDeckSim();
    const snuffed = sim.grid[5][3];
    snuffed.tileId = 'lantern_post';
    snuffed.placed = true;
    snuffed.isSnuffed = true;
    snuffed.maxHp = 45;
    snuffed.hp = 0;
    snuffed.baseLightRadius = 2.5;
    sim.berries = 20;
    sim.ringDuskBell();
    const e1 = makeEnemy('e1', 'stoat', 3, 5, 200);
    (sim as unknown as { enemies: Record<string, unknown>[]; spawnQueue: unknown[] }).enemies = [e1];
    (sim as unknown as { spawnQueue: unknown[] }).spawnQueue = [];

    const make = (id: 'bell_shock' | 'creek_surge' | 'kindle') => ({
      uid: `spell-${id}`,
      tileId: 'lantern_post' as const,
      name: SPELL_CARD_SPECS[id].name,
      shortDesc: SPELL_CARD_SPECS[id].shortDesc,
      cost: SPELL_CARD_SPECS[id].cost,
      spellCardId: id,
    });

    const bell = make('bell_shock');
    sim.hand.push(bell);
    sim.selectCard(bell.uid);
    expect(sim.castSpellAt({ x: 3, y: 5 })).toBe(true);
    expect(e1.hp).toBe(178);
    expect((e1 as unknown as { stunTimer: number }).stunTimer).toBeGreaterThanOrEqual(2.4);

    const surge = make('creek_surge');
    sim.hand.push(surge);
    sim.selectCard(surge.uid);
    expect(sim.castSpellAt({ x: 3, y: 5 })).toBe(true);
    expect(e1.slowFactor).toBeGreaterThanOrEqual(0.5);

    const kindle = make('kindle');
    sim.hand.push(kindle);
    sim.selectCard(kindle.uid);
    expect(sim.castSpellAt({ x: 3, y: 5 })).toBe(true);
    expect(snuffed.isSnuffed).toBe(false);
    expect(snuffed.hp).toBeGreaterThanOrEqual(22);
  });

  it('burns raiders crossing a lit Prism Post tether wire', () => {
    const sim = startDeckSim();
    const post = sim.grid[5][3];
    post.tileId = 'lantern_post';
    post.specialCardId = 'prism_post';
    post.placed = true;
    post.isSnuffed = false;
    post.baseLightRadius = 2.5;
    recomputeNetwork(sim.grid, sim.landmarks, [], 0, 2.5, 1.0, true);
    sim.ringDuskBell();
    const onWire = makeEnemy('wire', 'weasel', 4, 5, 100);
    const farAway = makeEnemy('far', 'weasel', 0, 0, 100);
    (sim as unknown as { enemies: Record<string, unknown>[]; spawnQueue: unknown[] }).enemies = [onWire, farAway];
    (sim as unknown as { spawnQueue: unknown[] }).spawnQueue = [];
    for (let i = 0; i < 20; i++) sim.step(0.05); // 1.0s
    expect(onWire.hp).toBeLessThanOrEqual(100 - PRISM_WIRE_DAMAGE_PER_SEC + 2);
    expect(farAway.hp).toBe(100);
  });

  it('offers unified Dawn Draft on Days 1/3/5/7 with >=1 Spell & >=1 Structure, Skip works, and saves persist', () => {
    expect(UNIFIED_DRAFT_DAYS).toEqual([1, 3, 5, 7]);
    const sim = startDeckSim();
    sim.ringDuskBell();
    for (let i = 0; sim.phase === 'NIGHT_PHASE' && i < 2400; i++) sim.step(0.05);
    expect(sim.phase).toBe('DAWN_PHASE');
    expect(sim.pendingBoonChoices).toHaveLength(0);
    expect(sim.pendingSpecialChoices).toHaveLength(0);
    expect(sim.pendingDraftChoices).toHaveLength(3);
    expect(sim.pendingDraftChoices.some(o => o.kind === 'spell')).toBe(true);
    expect(sim.pendingDraftChoices.some(o => o.kind === 'structure')).toBe(true);
    expect(sim.continueFromDawn()).toBe(false);

    // Save/restore preserves pendingDraftChoices, deck, and discard.
    const saved = readPlan(JSON.stringify(sim.savePlan()));
    expect(saved).not.toBeNull();
    const copy = startDeckSim();
    copy.restorePlan(saved!);
    expect(copy.pendingDraftChoices).toEqual(sim.pendingDraftChoices);
    expect(copy.deck.length).toBe(sim.deck.length);

    expect(copy.skipDraft()).toBe(true);
    expect(copy.pendingDraftChoices).toHaveLength(0);
    expect(copy.continueFromDawn()).toBe(true);
    expect(copy.phase).toBe('DAY_PHASE');

    // The next draft still appears on schedule after skipping the first one.
    copy.day = 3;
    copy.ringDuskBell();
    for (let i = 0; copy.phase === 'NIGHT_PHASE' && i < 2400; i++) copy.step(0.05);
    expect(copy.pendingDraftChoices).toHaveLength(3);
  });

  it.each(['structure', 'spell'] as const)('draws the drafted %s in a regular slot after saving at dawn', (kind) => {
    const sim = startDeckSim();
    sim.ringDuskBell();
    for (let i = 0; sim.phase === 'NIGHT_PHASE' && i < 2400; i++) sim.step(0.05);
    const index = sim.pendingDraftChoices.findIndex(option => option.kind === kind);
    expect(index).toBeGreaterThanOrEqual(0);
    const option = sim.pendingDraftChoices[index];
    const originalTop = sim.deck.at(-1);
    expect(originalTop).toBeDefined();
    expect(sim.pickDraftOption(index)).toBe(true);
    expect(sim.pickDraftOption(index)).toBe(false);

    const restored = startDeckSim();
    restored.restorePlan(readPlan(JSON.stringify(sim.savePlan()))!);
    expect(restored.continueFromDawn()).toBe(true);
    expect(restored.hand).toHaveLength(4);
    const drafted = restored.hand[1];
    expect(kind === 'structure' ? drafted.specialCardId : drafted.spellCardId).toBe(option.id);
    expect(restored.hand[2].uid).toBe(originalTop?.uid);
    expect(restored.ringDuskBell()).toBe(true);
    expect(kind === 'structure' ? restored.discard : restored.hand).toContain(drafted);
  });
});
