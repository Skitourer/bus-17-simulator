// @ts-check
import { describe, expect, it } from 'vitest';
import { naveFront } from '../../src/hd2d/aisledChurch.js';
import { SETTINGS } from './fixtures.js';

const a = SETTINGS.churches.aisled;

describe('naveFront', () => {
  it('stands its pediment out over the walls, the same on both sides', () => {
    const front = naveFront(9, -0.5, 16, a);
    const xs = front.map(([x]) => x);
    expect(Math.min(...xs)).toBe(-a.pedimentOverhang);
    expect(Math.max(...xs)).toBe(9 + a.pedimentOverhang);
    expect(front).toContainEqual([4.5, 16]);
    const mirrored = front.map(([x, z]) => [9 - x, z]);
    for (const corner of front)
      expect(mirrored.some(([x, z]) => Math.abs(x - corner[0]) < 1e-9 && z === corner[1])).toBe(true);
  });
});

describe('the settings of the aisled church', () => {
  it('stack the door, the lower order, the attic, the clock and the pediment', () => {
    expect(a.stepsHeight + a.doorHeight).toBeLessThan(a.canopyTop);
    expect(a.canopyTop).toBeLessThan(a.orderTop);
    expect(a.nicheSill + a.nicheHeight).toBeLessThan(a.orderTop);
    expect(a.orderTop + a.corniceHeight).toBeLessThan(a.corniceTop - a.corniceHeight);
    expect(a.corniceTop).toBeLessThan(a.atticTop);
    const clock = a.clockRadius + a.clockRing;
    expect(a.atticTop).toBeLessThan(a.clockHeight - clock);
    expect(a.clockHeight + clock).toBeLessThan(a.pedimentBase - a.corniceHeight - a.friezeHeight);
    expect(a.pedimentBase).toBeLessThan(a.pedimentTop);
  });
  it('keep the windows of the aisles under their roofs and those of the nave over them', () => {
    // the eaves of the aisles and of the nave of the Église Saint-Ferjus (tools/landmarks.py)
    expect(a.lowerSill + a.lowerHeight).toBeLessThan(6);
    expect(a.lowerWall).toBeLessThan(a.upperSill);
    expect(a.upperSill + a.upperHeight).toBeLessThan(13);
  });
});
