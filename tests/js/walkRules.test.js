// @ts-check
import { describe, expect, it } from 'vitest';
import { overlaps, pushOut } from '../../src/hd2d/walkRules.js';

/** a bus 12 m long and 2.5 m wide, heading east, its middle at the origin */
const BUS = { x: 0, y: 0, h: 0, halfLength: 6, halfWidth: 1.25 };
const FREE = () => true;

describe('pushOut (#205)', () => {
  it('leaves a walker clear of every vehicle where it is', () => {
    expect(pushOut(0, 3, 0.3, [BUS], 0.2, FREE)).toEqual({ x: 0, y: 3, pushed: false });
  });

  it('pushes a walker inside a bus out of its nearest side', () => {
    const out = pushOut(2, 1, 0.3, [BUS], 0.2, FREE);
    expect(out.pushed).toBe(true);
    expect(out.x).toBeCloseTo(2);
    expect(out.y).toBeCloseTo(1.25 + 0.3 + 0.2);
  });

  it('pushes it out of the other side when a wall stands on the near one', () => {
    const out = pushOut(2, 1, 0.3, [BUS], 0.2, (_x, y) => y < 0);
    expect(out.y).toBeCloseTo(-(1.25 + 0.3 + 0.2));
  });

  it('pushes it out of the end of the vehicle when both sides are taken', () => {
    const out = pushOut(5.5, 0.5, 0.3, [BUS], 0.2, (x) => x > 6);
    expect(out.x).toBeCloseTo(6 + 0.3 + 0.2);
    expect(out.y).toBeCloseTo(0.5);
  });

  it('follows the heading of the vehicle', () => {
    const north = { ...BUS, h: Math.PI / 2 };
    const out = pushOut(-1, 2, 0.3, [north], 0.2, FREE);
    expect(out.x).toBeCloseTo(-(1.25 + 0.3 + 0.2));
    expect(out.y).toBeCloseTo(2);
  });

  it('never pushes a walker into the vehicle standing next to it', () => {
    const beside = { ...BUS, y: 3 };
    const out = pushOut(0, 1, 0.3, [BUS, beside], 0.2, FREE);
    expect(out.y).toBeCloseTo(-(1.25 + 0.3 + 0.2));
  });

  it('stays put, touched, when there is no free place around the vehicle', () => {
    expect(pushOut(2, 1, 0.3, [BUS], 0.2, () => false)).toEqual({ x: 2, y: 1, pushed: true });
  });
});

describe('overlaps (#205)', () => {
  it('tells a walker touching the side of a vehicle from one just clear of it', () => {
    expect(overlaps(BUS, 0, 1.5, 0.3)).toBe(true);
    expect(overlaps(BUS, 0, 1.6, 0.3)).toBe(false);
    expect(overlaps(BUS, 6.2, 0, 0.3)).toBe(true);
  });
});
