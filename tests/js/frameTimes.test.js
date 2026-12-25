// @ts-check
import { describe, expect, it } from 'vitest';
import { FRAME_TIME_BUDGET, compareFrameTimes, frameTime, median } from '../e2e/frameTimes.js';

describe('median', () => {
  it('takes the middle value, or the mean of the two middle ones', () => {
    expect(median([30, 10, 20])).toBe(20);
    expect(median([40, 10, 20, 30])).toBe(25);
  });
});

describe('frameTime', () => {
  it('ignores a slow frame and a round slowed by another program', () => {
    expect(
      frameTime([
        [100, 100, 900],
        [180, 190, 200],
      ]),
    ).toBe(100);
  });
});

describe('compareFrameTimes', () => {
  it('accepts a version up to the budget and refuses a slower one', () => {
    expect(compareFrameTimes([[100]], [[100 * FRAME_TIME_BUDGET]]).within).toBe(true);
    expect(compareFrameTimes([[100]], [[100 * FRAME_TIME_BUDGET + 1]])).toMatchObject({
      before: 100,
      within: false,
    });
    expect(compareFrameTimes([[100]], [[60]]).within).toBe(true);
  });
});
