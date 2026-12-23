// @ts-check
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildComposites,
  compositeFootprint,
  insideComposite,
  paneLine,
  vaultSection,
} from '../../src/hd2d/composite.js';
import { landmarkWalls } from '../../src/hd2d/landmarkWalls.js';
import { skips } from '../../src/hd2d/landmarks.js';
import { SETTINGS } from './fixtures.js';

/** @param {number} x0 @param {number} y0 @param {number} x1 @param {number} y1 */
const rect = (x0, y0, x1, y1) => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];
/** a fictitious hall under a roof that stands out over the ground */
const composite = {
  name: 'Composite',
  level: [0, -1],
  prisms: [
    { ring: rect(0, 0, 20, 10), foot: null, top: 8, skin: 'panel' },
    { ring: rect(1, 1, 19, 9), foot: 8, top: 10, skin: 'glass' },
    { ring: rect(-3, -3, 23, 13), foot: 10, top: 11, skin: 'metal' },
  ],
  panes: [{ line: [[5, 0], [8, 0]], foot: 1, top: 4 }], // prettier-ignore
  vaults: [{ ring: rect(2, 2, 18, 8), foot: 11, eave: 13, ridge: 14 }],
};
const data = { cable_car: { stations: [], pylons: [] }, towers: [], walls: [], composites: [composite] };

describe('vaultSection', () => {
  it('rises from one eave to the ridge halfway, the same on both sides', () => {
    const section = vaultSection(13, 14, 4);
    expect(section[0]).toEqual([0, 13]);
    expect(section[2]).toEqual([0.5, 14]);
    expect(section[4]).toEqual([1, 13]);
    expect(section[1][1]).toBeCloseTo(section[3][1]);
  });
});

describe('paneLine', () => {
  it('moves a window out of its wall', () => {
    // seen from the south, the left end is to the west
    const [a, b] = paneLine([[5, 0], [8, 0]], 0.5); // prettier-ignore
    expect(a[0]).toBeCloseTo(5);
    expect(a[1]).toBeCloseTo(-0.5);
    expect(b[1]).toBeCloseTo(-0.5);
  });
});

describe('what stands on the ground', () => {
  it('blocks at the volumes on the ground, not under the roof standing out', () => {
    expect(compositeFootprint(composite)).toEqual([composite.prisms[0].ring]);
    const walls = landmarkWalls(data, { edges: [] }, { wallThickness: 1, pylonFoot: 1 });
    expect(walls.map((w) => w.ring)).toEqual([composite.prisms[0].ring]);
  });

  it('leaves out the buildings of the data in it', () => {
    expect(insideComposite([composite], 10, 5)).toBe(true);
    expect(insideComposite([composite], -2, 5)).toBe(false);
    expect(skips(data, 10, 5)).toBe(true);
    expect(skips(data, -2, 5)).toBe(false);
  });
});

/** a fictitious block with a sloping top and leaning walls, its drawn strips */
const strips = {
  ...composite,
  cover: rect(30, 0, 40, 10),
  prisms: [
    { ring: rect(0, 0, 20, 10), foot: null, top: 8, skin: 'concrete', tops: [8, 6, 6, 8] },
    { ring: rect(0, 0, 20, 10), foot: 8, top: 9, skin: 'slate', cap: rect(1, 1, 19, 9) },
  ],
  panes: ['fins', 'doors', 'stairs'].map((skin) => ({ line: [[5, 0], [8, 0]], foot: 1, top: 4, skin })), // prettier-ignore
};

describe('a covered ring', () => {
  it('leaves out the buildings of the data in it, and does not block', () => {
    expect(insideComposite([strips], 35, 5)).toBe(true);
    expect(insideComposite([strips], 45, 5)).toBe(false);
    expect(compositeFootprint(strips)).toHaveLength(1);
  });
});

describe('buildComposites', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('draws leaning walls, sloping tops and strips, one mesh for each', () => {
    const context = new Proxy({}, { get: () => () => {}, set: () => true });
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => context }) });
    const ground = /** @type {any} */ ({ h: () => 100 });
    const [group] = buildComposites(ground, [strips], SETTINGS.composites).children;
    expect(group.children).toHaveLength(9);
    /** the corners of the mesh of a colour, as x, y (up), z @param {string} colour @returns {number[][]} */
    const corners = (colour) => {
      const mesh = /** @type {any} */ (
        group.children.find(
          (m) =>
            !(/** @type {any} */ (m).material.map) &&
            `#${/** @type {any} */ (m).material.color.getHexString()}` === colour,
        )
      );
      const { array } = mesh.geometry.attributes.position;
      return Array.from({ length: array.length / 3 }, (_, k) => [...array.slice(k * 3, k * 3 + 3)]);
    };
    const slope = corners(SETTINGS.composites.concreteColor);
    expect(slope).toContainEqual([0, 108, -0]);
    expect(slope).toContainEqual([20, 106, -0]);
    const skirt = corners(SETTINGS.composites.slateColor);
    expect(skirt).toContainEqual([1, 109, -1]);
    expect(skirt).not.toContainEqual([0, 109, -0]);
  });

  it('draws a building with one mesh per skin and gives every point its drawing', () => {
    const context = new Proxy({}, { get: () => () => {}, set: () => true });
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => context }) });
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const ground = /** @type {any} */ ({ h: () => 100 });
    const [group] = buildComposites(ground, [composite], SETTINGS.composites).children;
    expect(group.children).toHaveLength(4);
    for (const child of group.children) {
      const { position, uv } = /** @type {any} */ (child).geometry.attributes;
      if (uv) expect(uv.count).toBe(position.count);
      for (const value of position.array) expect(Number.isFinite(value)).toBe(true);
    }
    expect(error).not.toHaveBeenCalled();
  });

  it('draws stone, tinted glass, fluted concrete, panels on the roof and the letters of a name', () => {
    /** @type {string[]} */ const read = [];
    const context = new Proxy(
      {},
      {
        get: (_, key) => (key === 'fillText' ? (/** @type {string} */ text) => read.push(text) : () => {}),
        set: () => true,
      },
    );
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => context }) });
    const ground = /** @type {any} */ ({ h: () => 100 });
    /** a fictitious station */
    const station = {
      ...composite,
      prisms: [
        { ring: rect(0, 0, 20, 10), foot: null, top: 8, skin: 'stone' },
        { ring: rect(0, -4, 20, 0), foot: 3, top: 4, skin: 'white' },
        { ring: rect(2, 2, 18, 8), foot: 8, top: 9, skin: 'solar' },
      ],
      panes: [
        ...['tinted', 'flutes'].map((skin) => ({ line: [[5, 0], [8, 0]], foot: 4, top: 8, skin })), // prettier-ignore
        { line: [[5, -4], [8, -4]], foot: 4, top: 5, skin: 'letters', text: 'NORTH' }, // prettier-ignore
        { line: [[8, 10], [5, 10]], foot: 4, top: 5, skin: 'dark_letters', text: 'SOUTH' }, // prettier-ignore
      ],
    };
    const [group] = buildComposites(ground, [station], SETTINGS.composites).children;
    expect(group.children).toHaveLength(4 + 5 + 2);
    expect(read).toEqual(['NORTH', 'SOUTH']);
    const cutOut = group.children.filter((m) => /** @type {any} */ (m).material.alphaTest > 0);
    expect(cutOut).toHaveLength(2);
  });
});
