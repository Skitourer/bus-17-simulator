// @ts-check
import { describe, expect, it } from 'vitest';
import { Tail } from '../../src/hd2d/tail.js';
import { SETTINGS as S } from './fixtures.js';

const P = {
  ...S.arcade.tail,
  nearest: 20,
  farthest: 60,
  patience: 10,
  grace: 5,
  secondStar: 50,
  thirdStar: 80,
};

describe('Tail', () => {
  it('tells how the distance is', () => {
    const tail = new Tail(P);
    const at = (/** @type {number} */ d) => (tail.update(0, d), [tail.range, tail.ease]);
    expect([at(10), at(20), at(40), at(50), at(70)]).toEqual([
      ['near', 0],
      ['right', 0],
      ['right', 1],
      ['right', 0.5],
      ['far', 0],
    ]);
  });

  it('leaves time to drive off, then loses the van after too long outside', () => {
    const tail = new Tail(P);
    expect([tail.update(4, 70), tail.update(2, 70), tail.astray]).toEqual([false, false, 0]);
    expect([tail.update(6, 70), tail.countdown]).toEqual([false, 4]);
    // back in time, the count starts again
    expect([tail.update(1, 50), tail.countdown]).toEqual([false, null]);
    expect([tail.update(9, 5), tail.update(1, 70)]).toEqual([false, true]);
  });

  it('gives stars for the time at the right distance, less one for each fault', () => {
    const tail = new Tail(P);
    tail.update(1, 40);
    tail.update(8.5, 40);
    tail.update(1.5, 70);
    expect([tail.share, tail.stars(0), tail.stars(1), tail.stars(5)]).toEqual([85, 3, 2, 1]);
    tail.update(5, 70);
    expect(tail.stars(0)).toBe(2);
  });
});
