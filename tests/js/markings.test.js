// @ts-check
import { describe, expect, it } from 'vitest';
import { dashPattern, dashSegments } from '../../src/hd2d/markings.js';
import { SETTINGS } from './fixtures.js';

describe('dashSegments', () => {
  it('paints dash metres every dash + gap metres, carried on across the points', () => {
    const pieces = dashSegments(
      [
        [0, 0],
        [5, 0],
        [5, 10],
      ],
      3,
      2,
    );
    expect(pieces).toEqual([
      [0, 0, 3, 0],
      [5, 0, 5, 3],
      [5, 5, 5, 8],
    ]);
  });

  it('paints the whole line without a gap and skips repeated points', () => {
    const line = [
      [0, 0],
      [0, 0],
      [4, 0],
    ];
    expect(dashSegments(line, 1, 0)).toEqual([[0, 0, 4, 0]]);
  });
});

describe('dashPattern', () => {
  const p = SETTINGS.world;
  it('gives each kind of line its dashes', () => {
    expect(dashPattern('lane', 0, p)).toEqual([p.dashLength, p.dashGap]);
    expect(dashPattern('lane', 1, p)).toEqual([p.expresswayDash, p.expresswayGap]);
    expect(dashPattern('edge', 1, p)).toEqual([p.shoulderDash, p.shoulderGap]);
    expect(dashPattern('edge', 2, p)).toEqual([p.linkEdgeDash, p.linkEdgeGap]);
    expect(dashPattern('edge', 0, p)[1]).toBe(0);
  });
});
