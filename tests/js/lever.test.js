// @ts-check
import { describe, expect, it } from 'vitest';
import { leverDrive, stepLever } from '../../src/common/lever.js';
import { SETTINGS } from './fixtures.js';

const p = SETTINGS.tramLever;

/**
 * Position after holding `asked` (or releasing, 0) for `time` seconds, in steps of `dt`.
 * @param {number} start @param {number} asked @param {number} time @param {number} dt
 */
function run(start, asked, time, dt) {
  let position = start;
  for (let t = 0; t < time - 1e-9; t += dt) position = stepLever(position, asked, null, dt, p);
  return position;
}

describe('stepLever', () => {
  it('moves a held button towards a full notch at a limited rate', () => {
    expect(run(0, 1, p.pushTime / 2, 0.01)).toBeCloseTo(0.5);
    expect(run(0, 1, p.pushTime, 0.01)).toBeCloseTo(1);
    expect(run(0, 1, 3 * p.pushTime, 0.01)).toBe(1);
    expect(run(0, -1, p.pushTime / 2, 0.01)).toBeCloseTo(-0.5);
  });

  it('crosses neutral at the same rate when the opposite direction is pressed', () => {
    expect(run(1, -1, p.pushTime, 0.01)).toBeCloseTo(0);
    expect(run(1, -1, 2 * p.pushTime, 0.01)).toBeCloseTo(-1);
  });

  it('settles where a trigger pressed part way asks', () => {
    expect(run(0, 0.4, 2 * p.pushTime, 0.01)).toBeCloseTo(0.4);
    expect(run(1, 0.4, 2 * p.pushTime, 0.01)).toBeCloseTo(0.4);
  });

  it('springs back in proportion to its distance from neutral, without overshoot', () => {
    const after = run(1, 0, p.returnTime, 0.01);
    expect(after).toBeCloseTo(Math.exp(-1));
    // faster from the full notch than near neutral
    expect(1 - stepLever(1, 0, null, 0.05, p)).toBeGreaterThan(0.5 - stepLever(0.5, 0, null, 0.05, p));
    expect(run(-1, 0, p.returnTime, 0.01)).toBeCloseTo(-Math.exp(-1));
  });

  it('does not depend on the frame rate', () => {
    expect(run(1, 0, 0.3, 0.1)).toBeCloseTo(run(1, 0, 0.3, 0.001), 10);
  });

  it('drops to exact neutral once inside the notch', () => {
    const settle = p.returnTime * Math.log(1 / p.notch);
    expect(run(1, 0, settle - 0.05, 0.01)).toBeGreaterThan(0);
    expect(run(1, 0, settle + 0.02, 0.01)).toBe(0);
    expect(run(-1, 0, settle + 0.02, 0.01)).toBe(0);
    expect(stepLever(0, 0, null, 0.016, p)).toBe(0);
  });

  it('follows a finger at once, ahead of the buttons', () => {
    expect(stepLever(0, 1, -0.7, 0.016, p)).toBe(-0.7);
    expect(stepLever(1, 0, 0.3, 0.016, p)).toBe(0.3);
  });
});

describe('leverDrive', () => {
  it('pulls above neutral and brakes below it', () => {
    expect(leverDrive(0.6)).toEqual({ up: 0.6, down: 0 });
    expect(leverDrive(-1)).toEqual({ up: 0, down: 1 });
    expect(leverDrive(0)).toEqual({ up: 0, down: 0 });
  });
});
