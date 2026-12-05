// @ts-check
import { describe, expect, it } from 'vitest';
import { densify, offsetLine, worldPoints } from '../../src/hd2d/tramway.js';

describe('tramway geometry', () => {
  it('shifts a track axis to its left or right', () => {
    const axis = [
      [0, 0],
      [10, 0],
      [20, 0],
    ];
    expect(offsetLine(axis, 0.7)).toEqual([
      [0, 0.7],
      [10, 0.7],
      [20, 0.7],
    ]);
    expect(offsetLine(axis, -1).map(([, y]) => y)).toEqual([-1, -1, -1]);
  });

  it('reads tile decimetres relative to the tile origin', () => {
    expect(worldPoints([15, -20, 0, 5], 100, 200)).toEqual([
      [101.5, 198],
      [100, 200.5],
    ]);
  });
});

describe('densify (#148)', () => {
  it('adds points so that no segment is longer than the step', () => {
    expect(
      densify(
        [
          [0, 0],
          [5, 0],
          [6, 0],
        ],
        2.5,
      ),
    ).toEqual([
      [0, 0],
      [2.5, 0],
      [5, 0],
      [6, 0],
    ]);
    expect(densify([[1, 2]], 2.5)).toEqual([[1, 2]]);
  });
});
