// @ts-check
import { describe, expect, it } from 'vitest';
import { DoubleTap, runsFromSlide } from '../../src/common/run.js';
import { stickFromSlide } from '../../src/common/touch.js';
import { SETTINGS as S } from './fixtures.js';

describe('running in the arcade mode (ADR 0027)', () => {
  it('runs while forward is held after two quick presses', () => {
    const tap = new DoubleTap(0.3);
    tap.press(1);
    expect(tap.running).toBe(false);
    tap.release();
    tap.press(1.2);
    expect(tap.running).toBe(true);
    tap.release();
    expect(tap.running).toBe(false);
    tap.press(3);
    expect(tap.running).toBe(false);
  });

  it('runs when the thumb goes beyond the slide of a full walk', () => {
    const full = S.touch.stickTravel;
    expect(stickFromSlide(0, -full, S.touch).forward).toBeCloseTo(1);
    expect(runsFromSlide(0, -full, S.touch)).toBe(false);
    expect(runsFromSlide(0, -full * S.touch.stickRun, S.touch)).toBe(true);
  });

  it('is faster than the pedestrian mode', () => {
    expect(S.arcade.run.speed).toBeGreaterThan(S.walk.runSpeed);
  });
});
