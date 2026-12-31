// @ts-check
import { describe, expect, it } from 'vitest';
import {
  BIKE_PICTURE,
  CYCLISTS,
  PEDALS,
  bend,
  cyclistLimbs,
  drawCyclist,
} from '../../src/hd2d/bikeSprite.js';
import { VIEWS } from '../../src/hd2d/walkerMotion.js';
import { LAMPS, paintShape, paletteOf } from '../../src/hd2d/walkerSprite.js';

const PALETTE = paletteOf({ skin: '#f0c0a0', hair: '#503020', top: '#2050a0', legs: '#303540' });
const { width, height, foot } = BIKE_PICTURE;

describe('CYCLISTS', () => {
  it('ride mostly rental bikes, of both models, and every other kind', () => {
    const rental = CYCLISTS.filter(({ model }) => model === 'rental' || model === 'oldRental');
    expect(rental.length / CYCLISTS.length).toBeGreaterThan(0.5);
    expect(new Set(CYCLISTS.map(({ model }) => model)).size).toBe(5);
  });
});

describe('cyclistLimbs', () => {
  it('stands on the ground, on its wheels', () => {
    for (const cyclist of CYCLISTS) {
      const lowest = Math.min(
        ...cyclistLimbs(cyclist, 0.3).map(({ from, to, radius }) => Math.min(from[2], to[2]) - radius),
      );
      expect(Math.abs(lowest)).toBeLessThan(0.6);
    }
  });

  it('pedals forward: the foot at the top goes ahead', () => {
    const highestShoe = (/** @type {number} */ phase) =>
      cyclistLimbs(CYCLISTS[0], phase)
        .filter(({ paint }) => paint === 'shoes')
        .reduce((a, b) => (b.to[2] > a.to[2] ? b : a));
    // the second leg is at the top a quarter of a turn after the start
    expect(highestShoe(0.3).to[0]).toBeGreaterThan(highestShoe(0.2).to[0]);
  });
});

describe('bend', () => {
  it('keeps the lengths of both bones', () => {
    const knee = bend([0, 0, 20], [3, 0, 4], 10, 9, 1);
    expect(Math.hypot(knee[0], knee[2] - 20)).toBeCloseTo(10);
    expect(Math.hypot(knee[0] - 3, knee[2] - 4)).toBeCloseTo(9);
    expect(knee[0]).toBeGreaterThan(3);
  });

  it('is straight towards a place out of reach', () => {
    expect(bend([0, 0, 20], [0, 0, -10], 10, 9, 1)[0]).toBeCloseTo(0);
  });
});

describe('drawCyclist', () => {
  it('keeps every picture inside its frame', () => {
    for (const cyclist of CYCLISTS)
      for (let view = 0; view < VIEWS; view++) {
        const shape = drawCyclist(cyclist, view / VIEWS, view);
        for (let x = 0; x < width; x++) expect(shape[x] || shape[(height - 1) * width + x]).toBe(0);
        for (let y = 0; y < height; y++) expect(shape[y * width] || shape[y * width + width - 1]).toBe(0);
      }
  });

  it('shows the near wheel under the middle of the bike, seen from behind', () => {
    const shape = drawCyclist(CYCLISTS[0], 0, 0);
    expect(shape.slice((height - foot + 1) * width).some(Boolean)).toBe(true);
  });

  it('comes back to the same picture after a turn of the pedals', () => {
    expect(drawCyclist(CYCLISTS[0], 1, 2)).toEqual(drawCyclist(CYCLISTS[0], 0, 2));
    expect(drawCyclist(CYCLISTS[0], 1 / PEDALS.frames, 2)).not.toEqual(drawCyclist(CYCLISTS[0], 0, 2));
  });

  it('marks its lamps, but not those a road bike does not have', () => {
    const lamps = (/** @type {import('../../src/hd2d/bikeSprite.js').Model} */ model) => {
      const pixels = paintShape(drawCyclist({ model }, 0, 2), PALETTE);
      return pixels.filter((value, k) => k % 4 === 3 && value === LAMPS.opacity).length;
    };
    expect(lamps('rental')).toBeGreaterThan(3);
    expect(lamps('road')).toBe(0);
  });
});
