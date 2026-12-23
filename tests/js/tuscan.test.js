// @ts-check
import { describe, expect, it } from 'vitest';
import { columnPlaces, inwardNormal } from '../../src/hd2d/tuscan.js';
import { SETTINGS } from './fixtures.js';

describe('inwardNormal', () => {
  const outline = [
    [0, 0],
    [4, 0],
    [4, 2],
    [0, 2],
  ];
  it('points into the building whichever way round its outline runs', () => {
    const [x, y] = inwardNormal(outline, [0, 0], [4, 0]);
    expect([x, y].map(Math.abs)).toEqual([0, 1]);
    expect(y).toBe(1);
    expect(inwardNormal([...outline].reverse(), [4, 0], [0, 0])[1]).toBe(1);
  });
});

describe('columnPlaces', () => {
  it('sets the first and the last column against the ends of the gallery', () => {
    expect(columnPlaces(10, 4, 0.5)).toEqual([0.5, 3.5, 6.5, 9.5]);
  });
  it('refuses a single column', () => {
    expect(() => columnPlaces(10, 1, 0.5)).toThrow('1 columns');
  });
});

describe('the settings of the Tuscan facades', () => {
  const t = SETTINGS.mansions.tuscan;
  it('stack the ground floor, the main floor and the low windows under the entablature', () => {
    expect(t.lowerSill + t.lowerHeight).toBeLessThan(t.stringTop - t.stringHeight);
    expect(t.archHeight).toBeLessThanOrEqual(t.stringTop - t.stringHeight);
    expect(t.columnHeight).toBeLessThan(t.stringTop);
    expect(t.stringTop).toBeLessThan(t.mainSill);
    expect(t.mainSill + t.mainHeight).toBeLessThan(t.atticSill);
    // the Muséum d'histoire naturelle: 13.6 m eaves (tools/landmarks.py)
    expect(t.atticSill + t.atticHeight).toBeLessThanOrEqual(13.6 - t.corniceHeight);
  });
});
