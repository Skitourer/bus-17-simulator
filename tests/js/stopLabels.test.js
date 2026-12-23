// @ts-check
import { describe, expect, it } from 'vitest';
import { placeLabels } from '../../src/ui/stopLabels.js';

const size = { w: 40, tall: 20 };

describe('placeLabels', () => {
  it('puts each label on the side of its pole: right of the way the vehicles go, north up', () => {
    const one = (/** @type {number} */ h) => placeLabels([{ x: 100, y: 100, h, ...size }], 8)[0];
    expect(one(0)).toEqual({ index: 0, x: 80, y: 108 }); // eastbound: south of the street
    expect(one(Math.PI)).toEqual({ index: 0, x: 80, y: 72 }); // westbound: north
    expect(one(Math.PI / 2)).toEqual({ index: 0, x: 108, y: 90 }); // northbound: east
    expect(one(-Math.PI / 2)).toEqual({ index: 0, x: 52, y: 90 }); // southbound: west
  });

  it('takes another side when its own is taken, and leaves out what does not fit', () => {
    const stops = [
      { x: 100, y: 100, h: 0, ...size },
      { x: 104, y: 94, h: Math.PI, ...size },
      { x: 114, y: 101, h: 0, ...size },
    ];
    const labels = placeLabels(stops, 8);
    expect(labels.map((label) => label.index)).toEqual([0, 1, 2]);
    expect(labels[2]).toEqual({ index: 2, x: 122, y: 91 });
    const crowd = Array.from({ length: 12 }, () => stops[0]);
    expect(placeLabels(crowd, 8).length).toBeLessThan(5);
  });

  it('never covers the mark of another stop', () => {
    const stops = [
      { x: 100, y: 100, h: 0, ...size },
      { x: 100, y: 115, h: Math.PI / 2, ...size },
    ];
    expect(placeLabels(stops, 8)[0]).toEqual({ index: 0, x: 52, y: 90 });
  });
});
