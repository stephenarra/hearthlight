import { describe, expect, it } from 'vitest';
import { getPathLinks } from './villageLayout';

const at = (x: number, y: number) => ({ x, y });

describe('the drawn road', () => {
  // A hairpin: (5,4) and (5,5) touch, but raiders go round by (3,4) and (3,5)
  const route = [at(5, 4), at(4, 4), at(3, 4), at(3, 5), at(4, 5), at(5, 5), at(6, 5)];

  it('joins only the steps raiders walk', () => {
    expect(getPathLinks(at(5, 4), route)).toEqual([0, 1, 0, 0]);
    expect(getPathLinks(at(4, 4), route)).toEqual([1, 1, 0, 0]);
    expect(getPathLinks(at(3, 4), route)).toEqual([1, 0, 1, 0]);
    expect(getPathLinks(at(4, 5), route)).toEqual([1, 1, 0, 0]);
  });

  it('reaches the Fire only from the last step, even if an earlier one passes beside it', () => {
    const past = [at(6, 4), at(5, 4), at(5, 5), at(6, 5)];
    expect(getPathLinks(at(6, 4), past)).toEqual([0, 1, 0, 0]);
    expect(getPathLinks(at(5, 5), past)).toEqual([2, 0, 0, 1]);
  });

  it('comes in from the wood when it ends at the edge of the board', () => {
    expect(getPathLinks(at(0, 5), [at(0, 5), at(1, 5), at(2, 5)])).toEqual([1, 1, 0, 0]);
  });
});
