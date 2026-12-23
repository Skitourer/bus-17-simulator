// @ts-check
import { describe, expect, it } from 'vitest';
import {
  accelerationAt,
  brakingEnvelope,
  brakingSpeed,
  envelopeAt,
  motionOf,
  neededBraking,
  speedBefore,
  stepSpeed,
} from '../../src/hd2d/fleetMotion.js';

const motion = motionOf({ acceleration: 1.4, maxSpeed: 72, braking: 3 }, 1.5);
const dt = 0.1;

describe('motion of the fleet vehicles', () => {
  it('takes the motor and the brakes of the driven vehicle', () => {
    expect(motion).toEqual({ acceleration: 1.4, maxSpeed: 20, braking: 1.5, maxBraking: 3 });
    expect(accelerationAt(0, motion)).toBeCloseTo(1.4);
    expect(accelerationAt(10, motion)).toBeCloseTo(1.05);
    expect(accelerationAt(25, motion)).toBe(0);
  });

  it('changes its speed by no more than the motor and a comfortable braking give', () => {
    expect(stepSpeed(0, 14, motion, dt)).toBeCloseTo(0.14);
    expect(stepSpeed(10, 0, motion, dt)).toBeCloseTo(9.85);
    expect(stepSpeed(10, 10.01, motion, dt)).toBeCloseTo(10.01);
  });

  it('brakes evenly down to the end of the gap', () => {
    let v = 12,
      gap = 60;
    const needed = neededBraking(gap, 0, v, dt);
    for (let k = 0; k < 70; k++) {
      const slower = Math.min(v, speedBefore(gap, 0, v, motion, dt));
      expect((v - slower) / dt).toBeLessThanOrEqual(1.5 + 1e-6);
      v = slower;
      gap -= v * dt;
    }
    expect(needed).toBeLessThan(1.5);
    expect(gap).toBeGreaterThanOrEqual(-1e-9);
    for (let k = 0; k < 70; k++) gap -= brakingSpeed(gap, 0, 1.5, dt) * dt;
    expect(gap).toBeCloseTo(0, 3);
  });

  it('brakes harder only when it must, up to its hardest braking', () => {
    // 10 m/s to 0 in 25 m: 2 m/s²
    const needed = neededBraking(25, 0, 10, dt);
    expect(needed).toBeCloseTo(2, 1);
    expect(speedBefore(25, 0, 10, motion, dt)).toBeCloseTo(10 - needed * dt);
    expect(speedBefore(2, 0, 10, motion, dt)).toBeCloseTo(9.7);
    expect(neededBraking(5, 8, 6, dt)).toBe(0);
  });

  it('slows down ahead of a lower limit', () => {
    const envelope = brakingEnvelope(Float64Array.from([14, 14, 14, 5, 5, 14]), 10, 1.5);
    expect([...envelope].map((v) => Math.round(v * 100) / 100)).toEqual([10.72, 9.22, 7.42, 5, 5, 14]);
    expect(envelopeAt(envelope, 10, 25)).toBeCloseTo((envelope[2] + 5) / 2);
    expect(envelopeAt(envelope, 10, 900)).toBe(14);
  });
});
