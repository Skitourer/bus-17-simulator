// @ts-check
import { describe, expect, it } from 'vitest';
import { coarseHeight, lowestGround, verticesNearTile } from '../../src/hd2d/coarse.js';

/** Fictitious 100 m tiles on a 10 m grid, from (0, 0). */
const INDEX = { x0: 0, y0: 0, size: 100, step: 10 };
const N = 11;

/** A tile of flat ground at `z` m, with `low` m at grid point (row, col). @param {number} z */
function tile(z, low = z, row = 0, col = 0) {
  const g = new Float32Array(N * N).fill(z);
  g[row * N + col] = low;
  return g;
}

/** A coarse grid of 5 x 5 vertices 100 m apart from (-200, -200), all at `z` m. @param {number} z */
function coarse(z) {
  return { x0: -200, y0: -200, nx: 5, ny: 5, step: 100, dm: new Array(25).fill(z * 10) };
}

const SINK = { coarseSink: 40, coarseMargin: 10 };

describe('lowestGround', () => {
  it('takes the lowest height of the loaded tiles inside the rectangle, whole cells included', () => {
    const grids = new Map([
      ['0_0', tile(200, 150, 5, 5)],
      ['1_0', tile(180)],
    ]);
    expect(lowestGround(INDEX, grids, 0, 0, 100, 100)).toBe(150);
    expect(lowestGround(INDEX, grids, 0, 0, 40, 40)).toBe(200);
    // the cell around (50, 50) starts at 41 m: its corner (50, 50) counts
    expect(lowestGround(INDEX, grids, 41, 41, 45, 45)).toBe(150);
    expect(lowestGround(INDEX, grids, 0, 0, 150, 50)).toBe(150);
    expect(lowestGround(INDEX, grids, 60, 0, 150, 50)).toBe(180);
  });

  it('is null where no tile is loaded, or only the one being forgotten', () => {
    const grids = new Map([['0_0', tile(200)]]);
    expect(lowestGround(INDEX, grids, 300, 300, 400, 400)).toBeNull();
    expect(lowestGround(INDEX, grids, 0, 0, 100, 100, '0_0')).toBeNull();
  });
});

describe('coarseHeight', () => {
  it('keeps the natural height far from the tiles', () => {
    const grids = new Map([['0_0', tile(200)]]);
    // vertex (0, 0) of the grid: (-200, -200), more than a step from the tile
    expect(coarseHeight(coarse(250), INDEX, grids, 0, SINK)).toBe(250);
  });

  it('goes the sink below its natural height over a tile, deeper below a low ground (#167)', () => {
    const grids = new Map([['0_0', tile(200)]]);
    const centre = 2 * 5 + 2; // (0, 0)
    expect(coarseHeight(coarse(220), INDEX, grids, centre, SINK)).toBe(180);
    expect(coarseHeight(coarse(400), INDEX, grids, centre, SINK)).toBe(190);
    expect(coarseHeight(coarse(400), INDEX, grids, centre, SINK, '0_0')).toBe(400);
  });
});

describe('verticesNearTile', () => {
  it('lists the vertices within one coarse step of the tile', () => {
    // tile 0_0 covers [0, 100]: vertices at x and y in {-100, 0, 100, 200}
    const ks = verticesNearTile(coarse(0), INDEX, '0_0');
    expect(ks).toHaveLength(16);
    expect(ks[0]).toBe(1 * 5 + 1);
    expect(ks.at(-1)).toBe(4 * 5 + 4);
  });

  it('stops at the edges of the coarse grid', () => {
    expect(verticesNearTile(coarse(0), INDEX, '-3_-3')).toEqual([0, 1, 5, 6]);
  });
});
