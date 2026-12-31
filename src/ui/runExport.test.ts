import { expect, it } from 'vitest';
import { describeMapBest } from './runExport';

it('compares a lost run with earlier tries on the same map', () => {
  expect(describeMapBest(5, 0, false)).toBeNull();
  expect(describeMapBest(7, 5, false)).toBe('Your furthest on this map. Before this: Night 5.');
  expect(describeMapBest(5, 5, false)).toBe('As far as your best on this map.');
  expect(describeMapBest(3, 5, false)).toBe('Your best on this map: Night 5.');
  expect(describeMapBest(3, 9, true)).toBe('You have won on this map before.');
  expect(describeMapBest(14, 9, true)).toBeNull();
});
