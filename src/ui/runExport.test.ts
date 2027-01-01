import { expect, it } from 'vitest';
import { describeMapBest } from './runExport';

it('compares a lost run with earlier tries on the same map', () => {
  expect(describeMapBest(5, 0, false)).toBeNull();
  expect(describeMapBest(7, 5, false)).toBe('New best! (Was Night 5.)');
  expect(describeMapBest(5, 5, false)).toBe('Tied your best: Night 5.');
  expect(describeMapBest(3, 5, false)).toBe('Best on this map: Night 5.');
  expect(describeMapBest(3, 9, true)).toBe('You’ve won this map.');
  expect(describeMapBest(14, 9, true)).toBeNull();
});
