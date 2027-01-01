import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { replayCheckpoint } from '../../src/game/journal';
import { Sim } from '../../src/game/sim';

// If this fails, the game won't open the village `npm run look` takes pictures of.
it('the village in run.json still loads', () => {
  const save = JSON.parse(readFileSync(new URL('./run.json', import.meta.url), 'utf8'));
  expect(replayCheckpoint(new Sim(save.seed), save)).toBe(true);
});
