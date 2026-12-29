import { ALL_CHARTER_IDS, ALL_RUN_MODIFIER_IDS, FRONTIER_PALETTE_ORDER, GRID_SIZE } from './constants';
import { canPlaceTile } from './pathfinding';
import type { GameSim } from './sim';
import type { CardTileKind, GridPos, RunModifierId } from './types';

// Only stable planning and dawn data cross the save boundary. Never serialize the renderer,
// live combat timers, transient selections, callbacks or the entire simulation object.
export const planFields = [
  'seed', 'mapArchetype', 'hearthPos', 'phase', 'day', 'charterId', 'activePacts', 'activeBoons',
  'runModifier',
  'hearthHp', 'hearthMaxHp', 'berries', 'hand', 'deck', 'discard', 'pendingDraftChoices',
  'trainingAvailable', 'placementsLeft', 'grid', 'landmarks', 'tethers',
  'squads', 'wavePlan', 'illuminationStreak', 'harvestStreak', 'endlessMode', 'simTime', 'pendingBoonChoices',
  'pendingSpecialChoices', 'unlockedSpecialCards',
  'dawnReport', 'speedPreference', 'specialCardStats', 'lastMoveDay', 'campaignVictoryPath',
  'nightSummary', 'nightHearthDamage', 'lastBreach',
] as const satisfies readonly (keyof GameSim)[];

export interface PlanningSave {
  version: 1;
  state: Pick<GameSim, typeof planFields[number]>;
  rng: ReturnType<GameSim['getRngState']>;
  nextUid: number;
  nextWave?: GameSim['wavePlan'];
  discoveries: string[];
  reserved: string[];
  opening?: number;
  built: Record<CardTileKind, number>;
}

export function readPlan(raw: string | null): PlanningSave | null {
  if (!raw) return null;
  try {
    const plan: PlanningSave = JSON.parse(raw);
    const s = plan.state;
    if (plan.version !== 1 || !['DAY_PHASE', 'DAWN_PHASE'].includes(s.phase) ||
        !ALL_CHARTER_IDS.includes(s.charterId) || !Number.isInteger(s.seed) ||
        !Number.isInteger(s.day) || s.day < 1 || s.wavePlan.day !== s.day ||
        !Number.isFinite(s.berries) || !Number.isInteger(plan.nextUid) ||
        (s.placementsLeft !== undefined && (!Number.isInteger(s.placementsLeft) || s.placementsLeft < 0)) ||
        !Array.isArray(s.grid) || s.grid.length !== GRID_SIZE ||
        !s.grid.every((row, y) => row.length === GRID_SIZE && row.every((t,x) => t.gridPos.x === x && t.gridPos.y === y)) ||
        ![s.hand, s.squads, s.tethers, s.landmarks, s.activeBoons, s.activePacts, s.pendingBoonChoices,
          plan.discoveries, plan.reserved, s.wavePlan.groups].every(Array.isArray) ||
        (!(s.hand.some(c => c.isPinned) || Array.isArray(s.deck)) &&
          !FRONTIER_PALETTE_ORDER.every(id => s.hand.some(c => c.tileId === id))) ||
        (s.runModifier !== undefined && s.runModifier !== null && !ALL_RUN_MODIFIER_IDS.includes(s.runModifier as RunModifierId)) ||
        ![plan.rng.card, plan.rng.special, plan.rng.upgrade].every(Number.isInteger) || !plan.built) return null;
    return plan;
  } catch {
    return null;
  }
}

// A moved building leaves its cleared village square behind. Carry structure properties only,
// leaving height, vegetation variant and ground connections local to the destination.
export function transferBuilding(sim: GameSim, from: GridPos, to: GridPos): boolean {
  const source = sim.grid[from.y]?.[from.x];
  const target = sim.grid[to.y]?.[to.x];
  if (!source || !target || source.isSnuffed ||
      !FRONTIER_PALETTE_ORDER.includes(source.tileId as CardTileKind) ||
      (target.tileId !== 'empty' && target.tileId !== 'cobble_path') ||
      !canPlaceTile(sim.grid, to, source.tileId as CardTileKind, true).valid) return false;
  Object.assign(target, {
    tileId: source.tileId, placed: true, terrain: 'village', placedAtTime: sim.simTime,
    tier: source.tier, specialCardId: source.specialCardId, hp: source.hp, maxHp: source.maxHp,
    fireCooldown: source.fireCooldown, baseLightRadius: source.baseLightRadius, currentLightRadius: 0,
    wasDamagedThisNight: source.wasDamagedThisNight, isSnuffed: false,
  });
  Object.assign(source, {
    tileId: 'empty', tier: undefined, specialCardId: undefined, hp: 0, maxHp: 0,
    fireCooldown: 0, baseLightRadius: 0, currentLightRadius: 0, wasDamagedThisNight: false,
  });
  return true;
}

// An edit changes the budget, a post, a reservation, or the dawn choice. Hovering, animated
// light and opening a menu must not invalidate Undo or write to storage every frame.
export class PlanningHistory {
  private key = '';
  private dayKey = '';
  private current?: PlanningSave;
  private previous: PlanningSave[] = [];

  get canUndo() { return this.previous.length > 0; }

  reset() {
    this.current = undefined;
    this.previous = [];
    this.key = this.dayKey = '';
  }

  observe(sim: GameSim): PlanningSave | null {
    if (!sim.isFrontierMode() || (sim.phase !== 'DAY_PHASE' && sim.phase !== 'DAWN_PHASE')) {
      if (this.current) this.reset();
      return null;
    }
    const dayKey = [sim.seed, sim.day, sim.phase, sim.hand[0]?.uid].join('/');
    const key = [dayKey, sim.berries, sim.placementsLeft, sim.lastMoveDay, sim.activeBoons.join(','), sim.trainingAvailable,
      sim.unlockedSpecialCards.join(','), sim.pendingDraftChoices.length,
      ...sim.squads.map(s => [s.anchorTile.x, s.anchorTile.y, s.level, sim.reservedAbilities.has(s.id)].join(','))].join('/');
    if (key === this.key) return null;
    if (dayKey !== this.dayKey) this.reset();
    if (this.current && sim.phase === 'DAY_PHASE') {
      this.previous.push(this.current);
      if (this.previous.length > 32) this.previous.shift();
    }
    this.dayKey = dayKey;
    this.key = key;
    this.current = sim.savePlan();
    return this.current;
  }

  undo(sim: GameSim): boolean {
    if (sim.phase !== 'DAY_PHASE' || !this.canUndo) return false;
    const prior = this.previous.pop()!;
    sim.restorePlan(prior);
    this.current = undefined;
    this.key = '';
    return true;
  }
}
