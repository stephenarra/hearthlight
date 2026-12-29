export const EXPEDITION_OUTINGS = 3;
export const EXPEDITION_STEPS_PER_OUTING = 20;
export const EXPEDITION_SHINE_COST = 3;
export const EXPEDITION_STARTING_BERRIES = 2;
export const EXPEDITION_POST_COST = 3;
export const EXPEDITION_MOVE_POST_COST = 1;
export const EXPEDITION_POST_LINK_RANGE = 3;

export const EXPEDITION_FIXED_LIGHT_RADIUS = 2;
export const EXPEDITION_SAFE_RADIUS = 1;
export const EXPEDITION_PATROL_PURSUIT_RANGE = 3;
export const EXPEDITION_PATROL_CARGO_PURSUIT_RANGE = 4;

export const EXPEDITION_TOOLS = {
  lantern: { lightRadius: 2, ferriesPerOuting: 0 },
  otter: { lightRadius: 1, ferriesPerOuting: 1 },
} as const;

// Templates share the same landmarks. A shifted main bridge changes the
// river approach and where the patrol starts. Either layout can be reflected.
export const EXPEDITION_MAP = [
  '....~....',
  '..tt~tt..',
  '..tt~tt..',
  '.ttt~ttt.',
  '..t.~.t..',
  '..tt~tt..',
  '....~....',
] as const;

export const EXPEDITION_MAP_TEMPLATES = [
  { mainBridge: { x: 4, y: 3 }, patrolStart: 0 },
  { mainBridge: { x: 4, y: 2 }, patrolStart: 1 },
] as const;

export const EXPEDITION_HEARTH = { x: 2, y: 3 };
export const EXPEDITION_JOBS = [
  { id: 'watermill', name: 'Watermill', pos: { x: 3, y: 1 }, crossing: { x: 4, y: 1 }, berries: 3 },
  { id: 'hollow_oak', name: 'Hollow Oak', pos: { x: 3, y: 5 }, crossing: { x: 4, y: 5 }, berries: 3 },
  { id: 'final', name: 'Lookout', pos: { x: 7, y: 3 }, crossing: null, berries: 0 },
] as const;

export const EXPEDITION_PATROL = [
  { x: 5, y: 2 },
  { x: 6, y: 2 },
  { x: 7, y: 2 },
  { x: 7, y: 3 },
  { x: 7, y: 4 },
  { x: 6, y: 4 },
  { x: 5, y: 4 },
  { x: 5, y: 3 },
] as const;
