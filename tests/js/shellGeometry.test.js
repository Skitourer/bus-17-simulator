// @ts-check
import { describe, expect, it } from 'vitest';
import { landmarkWalls } from '../../src/hd2d/landmarkWalls.js';
import { skips } from '../../src/hd2d/landmarks.js';
import {
  insideShell,
  shellFacades,
  shellFootprint,
  shellPiers,
  shellSurfaces,
  vaultHeight,
} from '../../src/hd2d/shellGeometry.js';

/** a fictitious roof 100 m square, supports in the middle of the sides, two low vaults facing each other */
const corners = [
  [-50, 50],
  [50, 50],
  [50, -50],
  [-50, -50],
];
const supports = [
  [-50, 0],
  [0, 50],
  [50, 0],
  [0, -50],
];
const shell = {
  name: 'Shell',
  centre: [0, 0],
  foot: 5,
  ridge: 27,
  thickness: 1,
  walls: [10, 5],
  skirt: 3,
  pier: [4, 6],
  arms: corners.map((tip, k) => ({
    tip: 1,
    rim: [supports[k], tip, supports[(k + 1) % 4]],
    ridge: k % 2 ? 27 : 22,
    inner: k % 2 ? 0 : 20,
  })),
};

describe('vaultHeight', () => {
  it('falls as the square of the distance to the ridge', () => {
    expect(vaultHeight(27, 5, 0)).toBe(27);
    expect(vaultHeight(27, 5, 0.5)).toBe(21.5);
    expect(vaultHeight(27, 5, 1)).toBe(5);
  });
});

describe('shellSurfaces', () => {
  const { strips, gaps, rims } = shellSurfaces(shell, 4);

  it('gives each side of an arm a strip, and the low arms the middle over them', () => {
    // 2 high arms x 2 sides, 2 low arms x 2 sides x (arm + middle)
    expect(strips).toHaveLength(12);
    expect(gaps).toHaveLength(4);
    expect(rims).toHaveLength(12);
  });

  it('runs from a level ridge down to the supports', () => {
    const [low] = strips;
    expect(low[0][0]).toEqual([-50, 50, 22]);
    // the low vault stops 20 m from the centre, on its ridge
    expect(Math.hypot(low[0][1][0], low[0][1][1])).toBeCloseTo(20);
    for (const point of low[4]) {
      expect(point[0]).toBeCloseTo(-50);
      expect(point[1]).toBeCloseTo(0);
      expect(point[2]).toBe(5);
    }
  });

  it('keeps the sections level along the ridge: both ends of a row at the same distance from it', () => {
    for (const strip of strips)
      for (const [outer, inner] of strip) {
        expect(outer[2]).toBe(inner[2]);
        // the ridges run along the diagonals
        const off = Math.min(
          Math.abs(Math.abs(outer[0] + outer[1]) - Math.abs(inner[0] + inner[1])),
          Math.abs(Math.abs(outer[0] - outer[1]) - Math.abs(inner[0] - inner[1])),
        );
        expect(off).toBeCloseTo(0);
      }
  });

  it('opens the step between a low vault and the middle, closed at the support', () => {
    for (const gap of gaps) {
      expect(gap[0][1][2] - gap[0][0][2]).toBe(4);
      expect(gap[4][1][2]).toBe(gap[4][0][2]);
    }
  });

  it('follows a rim with a corner beside the support', () => {
    const bent = {
      ...shell,
      arms: [{ ...shell.arms[0], rim: [[-50, 0], [-46, 6], [-50, 50], [0, 50]], tip: 2 }], // prettier-ignore
    };
    const outer = shellSurfaces(bent, 100).rims[0];
    expect(Math.min(...outer.map(([x, y]) => Math.hypot(x + 46, y - 6)))).toBeLessThan(0.5);
  });
});

describe('shellFacades', () => {
  const facades = shellFacades(shell, 4);

  it('stands back from the rim, leaning out up to the underside of the roof', () => {
    expect(facades).toHaveLength(8);
    const [foot, top] = facades[0][0];
    expect(foot[0]).toBeCloseTo(-40);
    expect(foot[1]).toBeCloseTo(40);
    expect(top[0]).toBeCloseTo(-45);
    expect(top[2]).toBe(21);
    for (const [low] of facades[0]) expect(low[0]).toBeCloseTo(-40);
  });

  it('meets the facade of the next arm behind the support', () => {
    // the second side of arm 0 and the first side of arm 1, at the support (0, 50)
    const [a] = facades[1][4],
      [b] = facades[2][4];
    expect(a[0]).toBeCloseTo(0);
    expect(a[1]).toBeCloseTo(40);
    expect(b[0]).toBeCloseTo(a[0]);
    expect(b[1]).toBeCloseTo(a[1]);
  });
});

describe('the ground under a shell roof', () => {
  it('puts a block under each support', () => {
    const [ring] = shellPiers(shell);
    const xs = ring.map(([x]) => x),
      ys = ring.map(([, y]) => y);
    expect([Math.min(...xs), Math.max(...xs)]).toEqual([-53, -47]);
    expect([Math.min(...ys), Math.max(...ys)]).toEqual([-2, 2]);
    expect(shellFootprint(shell)).toHaveLength(5);
  });

  it('blocks at the facades and the piers, and leaves the way open under the tips', () => {
    const data = { cable_car: { stations: [], pylons: [] }, towers: [], walls: [], shells: [shell] };
    const walls = landmarkWalls(data, { edges: [] }, { wallThickness: 1, pylonFoot: 1 });
    const xs = walls[0].ring.map(([x]) => x);
    expect(Math.min(...xs)).toBeCloseTo(-40);
    expect(Math.max(...xs)).toBeCloseTo(40);
    expect(walls).toHaveLength(5);
  });

  it('leaves out the building of the data under the roof', () => {
    expect(insideShell([shell], 10, 10)).toBe(true);
    expect(insideShell([shell], 48, 48)).toBe(true);
    expect(insideShell([shell], 60, 0)).toBe(false);
    const data = { cable_car: { stations: [], pylons: [] }, towers: [], walls: [], shells: [shell] };
    expect(skips(data, 10, 10)).toBe(true);
    expect(skips(data, 60, 0)).toBe(false);
  });
});
