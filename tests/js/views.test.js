// @ts-check
import { describe, expect, it } from 'vitest';
import {
  eyePosition,
  lookTarget,
  compactCabView,
  mirrorRects,
  showsInsideMirror,
  steeringWheelAngle,
  wheelPose,
} from '../../src/hd2d/views.js';
import { SETTINGS } from './fixtures.js';

describe('views from inside the bus', () => {
  it('puts the driver eye behind the front, on the left', () => {
    const eye = eyePosition(SETTINGS.camera.cabin, SETTINGS.bus);
    const front = SETTINGS.bus.bodyLength - SETTINGS.bus.rearOverhang;
    expect(eye.x).toBeCloseTo(front - SETTINGS.camera.cabin.eyeFromFront);
    expect(eye.y).toBe(SETTINGS.camera.cabin.eyeHeight);
    expect(eye.z).toBeLessThan(0);
  });

  it('looks along the heading and below the horizon', () => {
    const look = lookTarget({ x: 10, y: 20, z: 5 }, Math.PI / 2, 0.5);
    expect(look.x).toBeCloseTo(10);
    expect(look.y).toBeCloseTo(20 + Math.cos(0.5));
    expect(look.z).toBeCloseTo(5 - Math.sin(0.5));
  });

  it('turns the steering wheel by the steering ratio', () => {
    expect(steeringWheelAngle(0.1, 18)).toBeCloseTo(1.8);
    expect(steeringWheelAngle(-0.2, 10)).toBeCloseTo(-2);
  });

  it('places the mirrors symmetrically on the screen edges', () => {
    const m = SETTINGS.camera.mirrors;
    const { left, right } = mirrorRects(1280, 720, m);
    expect(left.w).toBe(right.w);
    expect(left.y).toBe(Math.round(720 * m.top));
    expect(left.w / left.h).toBeCloseTo(m.aspect, 1);
    expect(left.x).toBe(1280 - right.x - right.w);
  });

  // phones in landscape (CSS px), with the bottom of the next-stop panel, its lamps on a second row, and the
  // top of the row of touch buttons, both measured in the browser
  it.each([
    [640, 320, 90, 164],
    [740, 360, 90, 164],
    [800, 340, 82, 164],
    [844, 390, 90, 166],
    [915, 412, 93, 167],
    [932, 430, 95, 171],
  ])(
    'puts the smaller exterior mirrors of a %i x %i phone between the next-stop panel and the buttons',
    (width, height, panelBottom, buttonsTop) => {
      const m = SETTINGS.camera.mirrors;
      const phone = mirrorRects(width, height, m, true);
      expect(phone.left.w).toBeLessThan(mirrorRects(width, height, m).left.w);
      for (const mirror of [phone.left, phone.right]) {
        expect(mirror.y).toBeGreaterThan(panelBottom);
        expect(mirror.y + mirror.h).toBeLessThan(buttonsTop);
      }
    },
  );

  it('puts the interior mirror in the middle at the top of the windscreen (#42)', () => {
    const m = SETTINGS.camera.mirrors;
    const { left, right, inside } = mirrorRects(1280, 720, m);
    expect(inside.x + inside.w / 2).toBeCloseTo(640, 0);
    expect(inside.y).toBe(Math.round(720 * m.insideTop));
    expect(inside.w / inside.h).toBeCloseTo(m.insideAspect, 1);
    // between the exterior mirrors
    expect(inside.x).toBeGreaterThan(left.x + left.w);
    expect(inside.x + inside.w).toBeLessThan(right.x);
  });

  it('puts the steering wheel ahead of and below the driver, nearly flat (#42)', () => {
    const eye = eyePosition(SETTINGS.camera.cabin, SETTINGS.bus);
    const dash = SETTINGS.camera.dashboard;
    const wheel = wheelPose(eye, dash);
    expect(wheel.x).toBeCloseTo(eye.x + dash.wheelAhead);
    expect(wheel.y).toBeCloseTo(eye.y - dash.wheelBelow);
    expect(wheel.z).toBe(eye.z);
    expect(wheel.tilt).toBeLessThan(Math.PI / 4);
    // the wheel stays inside the bus, behind the windscreen
    const front = SETTINGS.bus.bodyLength - SETTINGS.bus.rearOverhang;
    expect(wheel.x + dash.wheelRadius).toBeLessThan(front);
  });
});

describe('showsInsideMirror', () => {
  it('keeps the interior mirror in the cab of a bus, in a solo game only (#42, #51)', () => {
    expect(showsInsideMirror(false, false, false)).toBe(true);
    expect(showsInsideMirror(false, true, false)).toBe(false);
  });

  it('shows no interior mirror on a phone', () => {
    expect(showsInsideMirror(false, false, true)).toBe(false);
  });

  it('shows no interior mirror in the cab of a tram, solo or split screen', () => {
    expect(showsInsideMirror(true, false, false)).toBe(false);
    expect(showsInsideMirror(true, true, false)).toBe(false);
  });
});

describe('compactCabView', () => {
  const cab = SETTINGS.camera.cabin;

  it('brings the eye nearer the windscreen and pitches it down, on a phone only', () => {
    const view = compactCabView(cab, 844 / 390);
    expect(view.eyeFromFront).toBe(cab.compactEyeFromFront);
    expect(view.eyeFromFront).toBeLessThan(cab.eyeFromFront);
    expect(view.pitch).toBeGreaterThan(cab.pitch);
    expect(view.eyeSide).toBe(cab.eyeSide);
    expect(cab.eyeFromFront).toBe(1);
  });

  it('sets the field of view across the screen, never taller than on a computer', () => {
    const wide = compactCabView(cab, 2);
    const across = 2 * Math.atan(Math.tan((wide.fov * Math.PI) / 360) * 2);
    expect((across * 180) / Math.PI).toBeCloseTo(cab.compactHorizontalFov);
    expect(compactCabView(cab, 1).fov).toBe(cab.fov);
  });
});
