// @ts-check
import { describe, expect, it } from 'vitest';
import { steerFromSlide, touchDrive, touchLayout } from '../../src/common/touch.js';
import { SETTINGS } from './fixtures.js';

const p = SETTINGS.touch;

describe('touchLayout', () => {
  // a phone in landscape
  const rects = touchLayout(844, 390, p);

  it('puts the accelerator at the bottom right with the brake on its left, clear of each other', () => {
    const { brake, accelerate } = rects;
    expect(accelerate.x + accelerate.w).toBeCloseTo(844 - p.margin);
    expect(accelerate.y + accelerate.h).toBeCloseTo(390 - p.margin);
    expect(brake.y).toBe(accelerate.y);
    expect(brake.x + brake.w + p.gap).toBeCloseTo(accelerate.x);
  });

  it('gives the pedals at least the 48 px of a touch target, and keeps the steering area left of them', () => {
    for (const r of [rects.brake, rects.accelerate]) expect(Math.min(r.w, r.h)).toBeGreaterThanOrEqual(48);
    expect(rects.steer.x).toBe(0);
    expect(rects.steer.y + rects.steer.h).toBe(390);
    expect(rects.steer.x + rects.steer.w).toBeLessThan(rects.brake.x);
  });
});

describe('steerFromSlide', () => {
  it('keeps the wheel straight in the dead zone and turns it fully at the end of the travel', () => {
    expect(steerFromSlide(0, p)).toBe(0);
    expect(steerFromSlide(p.steerTravel * p.steerDeadZone * 0.9, p)).toBe(0);
    expect(steerFromSlide(p.steerTravel, p)).toBeCloseTo(1);
    expect(steerFromSlide(-3 * p.steerTravel, p)).toBeCloseTo(-1);
  });

  it('grows with the slide, finer near the centre', () => {
    const half = steerFromSlide(p.steerTravel / 2, p);
    expect(half).toBeGreaterThan(0);
    expect(half).toBeLessThan(0.5);
    expect(steerFromSlide(-p.steerTravel / 2, p)).toBeCloseTo(-half);
  });
});

describe('touchDrive', () => {
  it('asks nothing without fingers', () => {
    expect(touchDrive([], p)).toEqual({ up: 0, down: 0, left: 0, right: 0 });
  });

  it('reads several fingers at once: both pedals and the wheel', () => {
    const drive = touchDrive(
      [
        { zone: 'steer', dx: -p.steerTravel },
        { zone: 'accelerate', dx: 40 },
        { zone: 'brake', dx: 0 },
      ],
      p,
    );
    expect(drive.up).toBe(1);
    expect(drive.down).toBe(1);
    expect(drive.left).toBeCloseTo(1);
    expect(drive.right).toBe(0);
  });

  it('steers with the last finger that came down on the steering area', () => {
    const drive = touchDrive(
      [
        { zone: 'steer', dx: -p.steerTravel },
        { zone: 'steer', dx: p.steerTravel },
      ],
      p,
    );
    expect(drive.right).toBeCloseTo(1);
    expect(drive.left).toBe(0);
  });
});
