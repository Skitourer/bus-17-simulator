// @ts-check
import { describe, expect, it } from 'vitest';
import { dashPattern, dashSegments, shortPieces } from '../../src/hd2d/markings.js';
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

  it('carries the pattern on from the line before, which ended inside a dash (#225)', () => {
    const before = dashSegments(
      [
        [0, 0],
        [7, 0],
      ],
      3,
      2,
    );
    expect(before).toEqual([
      [0, 0, 3, 0],
      [5, 0, 7, 0],
    ]);
    // the next line starts 7 m along: the last dash ends 1 m into it
    const after = dashSegments(
      [
        [7, 0],
        [17, 0],
      ],
      3,
      2,
      7,
    );
    expect(after).toEqual([
      [7, 0, 8, 0],
      [10, 0, 13, 0],
      [15, 0, 17, 0],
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
    expect(dashPattern('lane', 1, p)).toEqual([p.ruralDash, p.ruralGap]);
    expect(dashPattern('edge', 1, p)).toEqual([p.shoulderDash, p.shoulderGap]);
    expect(dashPattern('edge', 2, p)).toEqual([p.linkEdgeDash, p.linkEdgeGap]);
    expect(dashPattern('edge', 0, p)[1]).toBe(0);
  });
});

describe('shortPieces', () => {
  it('cuts a long piece into equal parts end to end, no longer than the step (#221)', () => {
    expect(shortPieces([0, 0, 6, 0], 2.5)).toEqual([
      [0, 0, 2, 0],
      [2, 0, 4, 0],
      [4, 0, 6, 0],
    ]);
  });

  it('keeps a short dash whole', () => {
    expect(shortPieces([1, 2, 1, 3.5], 2.5)).toEqual([[1, 2, 1, 3.5]]);
  });
});
