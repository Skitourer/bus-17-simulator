// @ts-check
import { describe, expect, it } from 'vitest';
import { evenly, isVilla } from '../../src/hd2d/villa.js';
import { SETTINGS } from './fixtures.js';

const r = SETTINGS.mansions.villa;

describe('isVilla', () => {
  it('tells its sections from those of the other mansions', () => {
    expect(isVilla('houseDoor')).toBe(true);
    expect(isVilla('annex')).toBe(true);
    expect(isVilla('white')).toBe(false);
  });
});

describe('evenly', () => {
  it('spreads the posts from one end of the wall to the other, inside them', () => {
    expect(evenly(10, 3, 0.5)).toEqual([0.5, 3.5, 6.5, 9.5]);
  });
});

describe('the settings of the Musée Hébert', () => {
  // its eaves over the garden, those of its gallery and of its lower annex (tools/landmarks.py)
  const HOUSE = 11.4 - 1.2,
    GALLERY = 6.6 - 1.2,
    ANNEX = 10.8 - 1.2;
  it('stack the two floors, the oval windows and the cornice of the house', () => {
    const lintel = 2 * r.frame;
    expect(r.lowerSill + r.lowerHeight + lintel).toBeLessThan(r.stringTop);
    expect(r.doorSill + r.doorHeight + lintel).toBeLessThan(r.stringTop - r.slabHeight);
    const oval = r.ovalWidth / 3 + r.frame;
    expect(r.stringTop + r.upperHeight + lintel).toBeLessThan(r.ovalHeight - oval);
    expect(r.ovalHeight + oval).toBeLessThan(HOUSE - r.corniceHeight);
  });
  it('set the terrace of the gallery level with the balcony, its canopy over its rail', () => {
    expect(GALLERY).toBeCloseTo(r.stringTop);
    expect(r.canopyHeight).toBeGreaterThan(r.railHeight);
    expect(r.canopyFront + r.canopyDepth).toBeLessThan(r.terraceDepth);
  });
  it('stack the two floors of the annexes', () => {
    expect(r.annexLowerSill + r.annexLowerHeight + 2 * r.frame).toBeLessThan(r.annexUpperSill);
    expect(r.annexUpperSill + r.annexUpperHeight + r.frame).toBeLessThan(ANNEX - r.corniceHeight);
  });
});
