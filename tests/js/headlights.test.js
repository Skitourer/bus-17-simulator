// @ts-check
import { describe, expect, it } from 'vitest';
import { HeadlightSwitch } from '../../src/hd2d/headlights.js';
import { SETTINGS } from './fixtures.js';

const H = SETTINGS.headlights;
const DAY = 0,
  NIGHT = 1;

describe('HeadlightSwitch', () => {
  it('starts automatic: lit in the dark only, the beam and lamps following the darkness', () => {
    const lights = new HeadlightSwitch(H);
    expect(lights.mode).toBe('auto');
    expect(lights.lit(DAY)).toBe(false);
    expect(lights.lit(NIGHT)).toBe(true);
    expect(lights.lit(H.autoNight)).toBe(true);
    expect(lights.beam(0.3)).toBe(0.3);
    expect(lights.lamps()).toBe('auto');
  });

  it('forces them on by day at the first press, with a weak beam and lit lamps', () => {
    const lights = new HeadlightSwitch(H);
    expect(lights.press(DAY)).toBe(true);
    expect(lights.mode).toBe('on');
    expect(lights.lit(DAY)).toBe(true);
    expect(lights.beam(DAY)).toBe(H.dayBeam);
    expect(lights.beam(NIGHT)).toBe(1);
    expect(lights.lamps()).toBe('lit');
  });

  it('forces them off at night at the first press: no beam, unlit lamps', () => {
    const lights = new HeadlightSwitch(H);
    expect(lights.press(NIGHT)).toBe(false);
    expect(lights.mode).toBe('off');
    expect(lights.lit(NIGHT)).toBe(false);
    expect(lights.beam(NIGHT)).toBe(0);
    expect(lights.lamps()).toBe('unlit');
  });

  it('toggles on and off at the next presses, whatever the hour, and never goes back to automatic', () => {
    const lights = new HeadlightSwitch(H);
    lights.press(NIGHT);
    expect(lights.press(DAY)).toBe(true);
    expect(lights.press(NIGHT)).toBe(false);
    expect(lights.press(NIGHT)).toBe(true);
    expect(lights.mode).toBe('on');
  });
});
