// @ts-check
import { describe, expect, it } from 'vitest';
import { Repair } from '../../src/hd2d/repair.js';
import { SETTINGS as S } from './fixtures.js';

const P = { ...S.arcade.repair, cables: 2, sweepTime: 2, faster: 0.5, green: 0.2, amber: 0.1 };
const middle = () => 0.5;

describe('Repair', () => {
  it('moves the cursor back and forth over the bar', () => {
    const repair = new Repair(P, middle);
    const seen = [1, 1, 1, 1, 1].map((dt) => (repair.update(dt), repair.cursor));
    expect(seen).toEqual([0.5, 1, 0.5, 0, 0.5]);
  });

  it('keeps the green zone and its margins inside the bar', () => {
    expect(new Repair(P, () => 0).green.from).toBeCloseTo(0.1);
    expect(new Repair(P, () => 1).green.to).toBeCloseTo(0.9);
  });

  it('plugs a cable in the green only, each one faster than the last', () => {
    const repair = new Repair(P, middle);
    expect(repair.act()).toBe('miss');
    repair.update(1);
    expect(repair.act()).toBe('done');
    expect([repair.plugged, repair.cursor, repair.done]).toEqual([1, 0, false]);
    repair.update(0.5);
    expect(repair.cursor).toBeCloseTo(0.5);
    expect(repair.act()).toBe('done');
    expect(repair.done).toBe(true);
    // nothing left to plug in
    repair.update(0.5);
    expect([repair.act(), repair.plugged, repair.cursor]).toEqual(['miss', 2, 0]);
  });
});
