// @ts-check
import { describe, expect, it } from 'vitest';
import { Ground } from '../../src/hd2d/ground.js';
import { sunkTriangle } from '../../src/hd2d/sunkGround.js';
import { SETTINGS, tiltedTerrain } from './fixtures.js';

const CUT = { terraceGroundCut: 1, terraceGroundMargin: 0, roadLift: 0.05 };

/** Ground of one 20 m tile (10 m grid) climbing north, 0 m at y = 0 and 2 m at y = 20, with a terrace 4 m
 * wide along y = 5 at `height` dm. @param {number} height */
function hillside(height) {
  const index = { x0: 0, y0: 0, size: 20, step: 10, nx: 1, ny: 1, tiles: ['0_0'] };
  const tile = {
    ground: [0, 0, 0, 10, 10, 10, 20, 20, 20],
    road: [],
    sidewalks: [],
    kerbs: [],
    centre_lines: [],
    crossings: [],
    bridges: [],
    buildings: [],
    trees: [],
    water: [],
    water_level: [],
    wet: [],
    dry: [],
    banks: [],
    terraces: [[40, 0, 50, height, 200, 50, height]],
  };
  return new Ground(tiltedTerrain(0), index, new Map([['0_0', tile]]), SETTINGS.world.deckCatch, 1, 1);
}

/** Area of a mesh seen from above, negative when its triangles are clockwise.
 * @param {{points: number[][], triangles: number[]}} mesh */
function area({ points, triangles }) {
  let sum = 0;
  for (let k = 0; k < triangles.length; k += 3) {
    const [a, b, c] = triangles.slice(k, k + 3).map((v) => points[v]);
    const twice = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
    expect(twice).toBeGreaterThan(0);
    sum += twice / 2;
  }
  return sum;
}

describe('ground sunk under the terraces (#150)', () => {
  it('passes under a level road that the hillside would come out through', () => {
    const ground = hillside(5);
    for (const southEast of [true, false]) {
      const mesh = sunkTriangle(ground, 0, 0, southEast, CUT);
      if (!mesh) throw new Error('not sunk');
      expect(area(mesh)).toBeCloseTo(50); // the whole half cell, counter-clockwise
      for (const [x, y, z] of mesh.points) {
        const grid = ground.gridHeight(x, y);
        expect(z).toBeCloseTo(y >= 3 && y <= 7 ? Math.min(0.5, grid) : grid);
      }
    }
  });

  it('meets the next triangle at the same points of their common side', () => {
    const ground = hillside(5);
    const diagonal = [true, false].map((southEast) =>
      sunkTriangle(ground, 0, 0, southEast, CUT)
        ?.points.filter(([x, y]) => x === y)
        .map(String),
    );
    expect(diagonal[0]).toHaveLength(11);
    expect(diagonal[0]).toEqual(diagonal[1]);
  });

  it('leaves the ground below a terrace or away from it as it is', () => {
    expect(sunkTriangle(hillside(30), 0, 0, true, CUT)).toBeNull();
    expect(sunkTriangle(hillside(5), 0, 10, true, CUT)).toBeNull();
  });

  it('sinks the ground beside the terrace too, by the margin', () => {
    const ground = hillside(5);
    expect(ground.drawnHeight(10, 7.5, 0)).toBeCloseTo(0.75);
    expect(ground.drawnHeight(10, 7.5, 1)).toBeCloseTo(0.5);
  });
});
