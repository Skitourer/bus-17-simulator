// @ts-check
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildMansions,
  cartouche,
  conventRows,
  insideMansion,
  museumRows,
  rusticatedRows,
  storeyRows,
} from '../../src/hd2d/mansion.js';
import { SETTINGS } from './fixtures.js';

describe('buildMansions', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('draws a mansion without any optional part and logs no error', () => {
    // a canvas whose drawing calls do nothing
    const context = new Proxy({}, { get: () => () => {}, set: () => true });
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => context }) });
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const ground = /** @type {any} */ ({ h: () => 0 });
    const plain = {
      name: 'Hôtel fictif',
      facade: /** @type {const} */ ('render'),
      outline: [
        [0, 0],
        [10, 0],
        [10, 10],
      ],
      walls: [],
      tops: [],
      roofs: [],
      closing: [],
      dormers: [],
      front: null,
      towers: [],
    };
    expect(buildMansions(ground, [plain], SETTINGS.mansions).children).toHaveLength(1);
    expect(error).not.toHaveBeenCalled();
  });
});

describe('cartouche', () => {
  it('rises from both feet over its scrolls to its crown, the same on both sides', () => {
    const outline = cartouche(4, 3);
    expect(outline[0]).toEqual([-2, 0]);
    expect(outline[outline.length - 1]).toEqual([2, 0]);
    expect(Math.max(...outline.map(([, z]) => z))).toBe(3);
    const half = (outline.length - 1) / 2;
    expect(outline[half]).toEqual([0, 3]);
    for (let k = 0; k < half; k++) {
      const [u, z] = outline[k];
      expect(outline[outline.length - 1 - k]).toEqual([-u, z]);
    }
    // no wider than its feet
    expect(Math.max(...outline.map(([u]) => Math.abs(u)))).toBe(2);
  });
});

describe('insideMansion', () => {
  /** @type {import('../../src/hd2d/mansion.js').MansionData[]} */
  const mansions = [
    {
      name: 'Hôtel fictif',
      facade: 'render',
      outline: [
        [0, 0],
        [10, 0],
        [10, 10],
        [0, 10],
      ],
      walls: [],
      tops: [],
      roofs: [],
      closing: [],
      dormers: [],
      front: null,
      towers: [{ centre: [13, 13], radius: 2, base: 5, wall: 15, top: 20 }],
    },
  ];
  it('holds its outline and its towers', () => {
    expect(insideMansion(mansions, 5, 5)).toBe(true);
    expect(insideMansion(mansions, 13.5, 13)).toBe(true);
    expect(insideMansion(mansions, 11, 5)).toBe(false);
  });
});

describe('storeyRows', () => {
  const p = {
    lowerSill: 1.4,
    lowerHeight: 2.9,
    middleSill: 5.7,
    middleHeight: 3.6,
    upperSill: 11.4,
    upperHeight: 3,
    twoStoreySill: 7.3,
    twoStoreyHeight: 3.9,
  };
  it('draws the ground floor alone, with one higher storey over it, or with two storeys', () => {
    expect(storeyRows(p, 1)).toEqual([[1.4, 2.9]]);
    expect(storeyRows(p, 3)).toEqual([
      [1.4, 2.9],
      [5.7, 3.6],
      [11.4, 3],
    ]);
    expect(storeyRows(p, 2)).toEqual([
      [1.4, 2.9],
      [7.3, 3.9],
    ]);
  });
  it('refuses other walls', () => {
    expect(() => storeyRows(p, 4)).toThrow('4 storeys');
  });
});

describe('rusticatedRows', () => {
  const r = {
    lowerSill: 2.3,
    lowerHeight: 1.3,
    firstSill: 5.3,
    firstHeight: 2.2,
    secondSill: 8.4,
    secondHeight: 3,
    thirdSill: 12.3,
    thirdHeight: 1.3,
  };
  it('draws the ground floor and up to three storeys over it, from the ground up', () => {
    expect(rusticatedRows(r, 4)).toEqual([
      [2.3, 1.3],
      [5.3, 2.2],
      [8.4, 3],
      [12.3, 1.3],
    ]);
    expect(rusticatedRows(r, 3)).toEqual(rusticatedRows(r, 4).slice(0, 3));
  });
  it('refuses other walls', () => {
    expect(() => rusticatedRows(r, 5)).toThrow('5 storeys');
    expect(() => rusticatedRows(r, 0)).toThrow('0 storeys');
  });
  it('fits the four storeys of the settings under their cornice', () => {
    const values = SETTINGS.mansions.rusticated;
    const rows = rusticatedRows(values, 4);
    for (let k = 0; k + 1 < rows.length; k++) expect(rows[k][0] + rows[k][1]).toBeLessThan(rows[k + 1][0]);
    // the Ancien Évêché: 14.6 m eaves, the east block 12 m over three storeys (tools/landmarks.py)
    expect(rows[3][0] + rows[3][1]).toBeLessThanOrEqual(14.6 - values.corniceHeight);
    expect(rows[2][0] + rows[2][1]).toBeLessThanOrEqual(12.0 - values.corniceHeight);
    expect(rows[0][0] + rows[0][1]).toBeLessThan(values.bandedHeight);
  });
});

describe('museumRows', () => {
  const m = { lowerSill: 3.9, lowerHeight: 3.8, upperSill: 13.2, upperHeight: 1.7 };
  it('draws the tall ground-floor windows, and the upper ones over them', () => {
    expect(museumRows(m, 2)).toEqual([
      [3.9, 3.8],
      [13.2, 1.7],
    ]);
    expect(museumRows(m, 1)).toEqual([[3.9, 3.8]]);
  });
  it('refuses other walls', () => {
    expect(() => museumRows(m, 3)).toThrow('3 storeys');
    expect(() => museumRows(m, 0)).toThrow('0 storeys');
  });
  it('fits the windows of the settings over the plinth and under the cornices', () => {
    const values = SETTINGS.mansions.museum;
    const [lower, upper] = museumRows(values, 2);
    expect(lower[0]).toBeGreaterThanOrEqual(values.plinthHeight);
    expect(lower[0] + lower[1] + values.bandHeight).toBeLessThan(upper[0]);
    // the Musée-bibliothèque: the central body at 16.6 m over two storeys, the galleries at 11.5 m over one
    // (tools/landmarks.py)
    expect(upper[0] + upper[1]).toBeLessThanOrEqual(16.6 - values.corniceHeight);
    expect(lower[0] + lower[1]).toBeLessThanOrEqual(11.5 - values.corniceHeight);
  });
});

describe('conventRows', () => {
  const c = { sill: 1.2, storeyHeight: 4, windowHeight: 1.8 };
  it('stacks one window a storey, each a storey over the last', () => {
    expect(conventRows(c, 3)).toEqual([
      [1.2, 1.8],
      [5.2, 1.8],
      [9.2, 1.8],
    ]);
    expect(conventRows(c, 1)).toEqual([[1.2, 1.8]]);
  });
  it('refuses other walls', () => {
    expect(() => conventRows(c, 6)).toThrow('6 storeys');
    expect(() => conventRows(c, 0)).toThrow('0 storeys');
  });
  it('fits the windows of the settings over the plinth and under the eaves of each wing', () => {
    const values = SETTINGS.mansions.convent;
    expect(conventRows(values, 1)[0][0]).toBeGreaterThanOrEqual(values.plinthHeight);
    // the Monastère de Sainte-Marie-d'en-Haut: the lowest of its walls over their terrace, 10 m for two
    // storeys, 12 m for three, 17.1 m for four and 19.5 m for five (tools/landmarks.py)
    for (const [storeys, height] of [
      [2, 10],
      [3, 12],
      [4, 17.1],
      [5, 19.5],
    ]) {
      const [sill, tall] = conventRows(values, storeys)[storeys - 1];
      expect(sill + tall).toBeLessThanOrEqual(height - values.corniceHeight);
    }
  });
});
