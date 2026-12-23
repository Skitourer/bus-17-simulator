// @ts-check
import { describe, expect, it } from 'vitest';
import {
  hudScale,
  leverFromY,
  steerFromSlide,
  stickFromSlide,
  touchDrive,
  touchLayout,
  walkLayout,
} from '../../src/common/touch.js';
import { mirrorRects } from '../../src/hd2d/views.js';
import { SETTINGS } from './fixtures.js';

const p = SETTINGS.touch;
const leverSettings = SETTINGS.tramLever;

/** @param {import('../../src/common/touch.js').Rect} a @param {import('../../src/common/touch.js').Rect} b */
const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

describe('touchLayout', () => {
  // a phone in landscape, its header 42 px high and its speed panel scaled down
  const hud = { top: 42, speed: { w: 124, h: 70 } };
  const rects = touchLayout(844, 390, p, hud);

  it('puts the accelerator at the bottom right with the brake on its left, clear of each other', () => {
    const { brake, accelerate } = rects;
    expect(accelerate.x + accelerate.w).toBeCloseTo(844 - p.margin);
    expect(accelerate.y + accelerate.h).toBeCloseTo(390 - p.margin);
    expect(brake.y).toBe(accelerate.y);
    expect(brake.x + brake.w + p.gap).toBeCloseTo(accelerate.x);
  });

  it('puts the tram lever at the bottom left, the size of a pedal', () => {
    expect(rects.lever).toEqual({ ...rects.accelerate, x: p.margin });
  });

  it('gives every control at least the 44 px of a touch target', () => {
    for (const name of /** @type {const} */ ([
      'brake',
      'accelerate',
      'doors',
      'horn',
      'wipers',
      'headlights',
      'replace',
      'camera',
      'pause',
      'map',
    ]))
      expect(Math.min(rects[name].w, rects[name].h)).toBeGreaterThanOrEqual(44);
  });

  it('keeps the buttons clear of the mirrors of a phone', () => {
    const mirrors = mirrorRects(844, 390, SETTINGS.camera.mirrors, true);
    for (const side of /** @type {const} */ (['left', 'right', 'inside']))
      for (const name of /** @type {const} */ ([
        'camReset',
        'pause',
        'map',
        'fullscreen',
        'camera',
        'wipers',
        'headlights',
        'replace',
      ]))
        expect(overlap(rects[name], mirrors[side]), `${name} and the ${side} mirror`).toBe(false);
  });

  it('overlaps neither the minimap, nor the speed panel, nor the header, nor each other', () => {
    const names = /** @type {const} */ ([
      'steer',
      'brake',
      'accelerate',
      'doors',
      'horn',
      'wipers',
      'headlights',
      'replace',
      'camera',
      'pause',
      'map',
      'fullscreen',
      'camReset',
      'minimap',
      'speed',
    ]);
    for (const a of names) {
      expect(rects[a].y).toBeGreaterThanOrEqual(hud.top);
      for (const b of names) if (a < b) expect(overlap(rects[a], rects[b]), `${a} and ${b}`).toBe(false);
    }
  });

  it('keeps every control on the screen, on a short phone too', () => {
    const short = touchLayout(640, 320, p, { top: 38, speed: { w: 114, h: 64 } });
    for (const r of Object.values(short)) {
      expect(r.x).toBeGreaterThanOrEqual(0);
      expect(r.y).toBeGreaterThanOrEqual(0);
      expect(r.x + r.w).toBeLessThanOrEqual(640);
      expect(r.y + r.h).toBeLessThanOrEqual(320);
    }
    expect(short.minimap.h).toBeGreaterThanOrEqual(2 * p.buttonSize);
  });

  it('keeps the button of a stuck bus clear of everything, on a short phone too', () => {
    const { replace, ...others } = touchLayout(640, 320, p, { top: 38, speed: { w: 114, h: 64 } });
    // the lever is the tram's, where a bus has its wheel
    for (const [name, r] of Object.entries(others))
      if (name !== 'lever') expect(overlap(replace, r), name).toBe(false);
  });

  it('keeps the steering area left of the speed panel, at the bottom left', () => {
    expect(rects.steer.x).toBe(0);
    expect(rects.steer.y + rects.steer.h).toBe(390);
    expect(rects.steer.x + rects.steer.w).toBeLessThan(rects.speed.x);
    expect(rects.speed.x + rects.speed.w).toBeLessThan(rects.brake.x);
  });
});

describe('hudScale', () => {
  it('keeps the HUD at full size on a tall screen and scales it down on a short one, not below its minimum', () => {
    expect(hudScale(900, p)).toBe(1);
    expect(hudScale(p.hudReferenceHeight / 2 + 60, p)).toBeCloseTo(
      (p.hudReferenceHeight / 2 + 60) / p.hudReferenceHeight,
    );
    expect(hudScale(100, p)).toBe(p.hudMinScale);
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

describe('leverFromY', () => {
  const lever = { x: 0, y: 100, w: 100, h: 200 };

  it('pulls at the top, brakes at the bottom, and has a neutral notch in the middle', () => {
    expect(leverFromY(100, lever, leverSettings)).toBe(1);
    expect(leverFromY(300, lever, leverSettings)).toBe(-1);
    expect(leverFromY(0, lever, leverSettings)).toBe(1);
    expect(leverFromY(200, lever, leverSettings)).toBe(0);
    expect(leverFromY(200 - 100 * leverSettings.notch * 0.9, lever, leverSettings)).toBe(0);
    expect(leverFromY(150, lever, leverSettings)).toBeCloseTo(0.5);
  });
});

describe('touchDrive', () => {
  it('asks nothing without fingers', () => {
    expect(touchDrive([], p)).toEqual({ up: 0, down: 0, left: 0, right: 0 });
  });

  it('reads several fingers at once: both pedals and the wheel', () => {
    const drive = touchDrive(
      [
        { zone: 'steer', dx: -p.steerTravel, dy: 0 },
        { zone: 'accelerate', dx: 40, dy: 0 },
        { zone: 'brake', dx: 0, dy: 0 },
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
        { zone: 'steer', dx: -p.steerTravel, dy: 0 },
        { zone: 'steer', dx: p.steerTravel, dy: 0 },
      ],
      p,
    );
    expect(drive.right).toBeCloseTo(1);
    expect(drive.left).toBe(0);
  });

  it('leaves the tram lever to its own position (it springs back)', () => {
    expect(touchDrive([{ zone: 'lever', dx: 0, dy: 0 }], p)).toEqual({ up: 0, down: 0, left: 0, right: 0 });
  });
});

describe('walkLayout', () => {
  // phones in landscape (CSS px) with the height of their header; the walker has no speed panel
  const phones = /** @type {const} */ ([
    [844, 390, 42],
    [640, 320, 38],
    [667, 375, 40],
    [740, 360, 40],
    [915, 412, 44],
    [932, 430, 44],
  ]);
  const names = /** @type {const} */ ([
    'stick',
    'look',
    'action',
    'camera',
    'stopRequest',
    'pause',
    'map',
    'fullscreen',
    'camReset',
    'minimap',
  ]);

  for (const [width, height, top] of phones)
    describe(`on a ${width} x ${height} phone`, () => {
      const rects = walkLayout(width, height, p, { top });

      it('keeps every control on the screen, under the header, clear of each other', () => {
        for (const a of names) {
          const r = rects[a];
          expect(r.x, a).toBeGreaterThanOrEqual(0);
          expect(r.y, a).toBeGreaterThanOrEqual(top);
          expect(r.x + r.w, a).toBeLessThanOrEqual(width);
          expect(r.y + r.h, a).toBeLessThanOrEqual(height);
          for (const b of names) if (a < b) expect(overlap(rects[a], rects[b]), `${a} and ${b}`).toBe(false);
        }
      });

      it('gives every control at least the 44 px of a touch target, the action button more', () => {
        for (const name of names)
          expect(Math.min(rects[name].w, rects[name].h), name).toBeGreaterThanOrEqual(44);
        expect(Math.min(rects.action.w, rects.action.h)).toBeGreaterThan(p.buttonSize);
        expect(rects.minimap.h).toBeGreaterThanOrEqual(2 * p.buttonSize);
      });

      it('puts the stick at the bottom left, the action button at the bottom right, the look zone between', () => {
        expect(rects.stick.x).toBe(0);
        expect(rects.stick.y + rects.stick.h).toBe(height);
        expect(rects.stick.x + rects.stick.w).toBeLessThanOrEqual(width / 2);
        expect(rects.action.x + rects.action.w).toBeCloseTo(width - p.margin);
        expect(rects.action.y + rects.action.h).toBeCloseTo(height - p.margin);
        expect(rects.look.x).toBeCloseTo(rects.stick.x + rects.stick.w + p.gap);
        expect(rects.look.x + rects.look.w).toBeLessThan(rects.action.x);
        // the thumb comes down in it and may slide off it: two buttons each way are room enough
        expect(Math.min(rects.look.w, rects.look.h)).toBeGreaterThanOrEqual(2 * p.buttonSize);
      });

      it('keeps the top buttons and the minimap where they are when driving', () => {
        const drive = touchLayout(width, height, p, { top, speed: { w: 124, h: 70 } });
        for (const name of /** @type {const} */ (['pause', 'map', 'fullscreen', 'camReset']))
          expect(rects[name], name).toEqual(drive[name]);
        expect(rects.camera.x).toBe(drive.camera.x);
        expect({ ...rects.minimap, h: 0 }).toEqual({ ...drive.minimap, h: 0 });
      });
    });
});

describe('stickFromSlide', () => {
  it('asks nothing at rest and in the dead zone, on the axes and on a diagonal', () => {
    expect(stickFromSlide(0, 0, p)).toEqual({ forward: 0, strafe: 0 });
    const inside = p.stickTravel * p.stickDeadZone * 0.9;
    expect(stickFromSlide(inside, 0, p)).toEqual({ forward: 0, strafe: 0 });
    expect(stickFromSlide(0, -inside, p)).toEqual({ forward: 0, strafe: 0 });
    const diagonal = stickFromSlide(inside / Math.SQRT2, inside / Math.SQRT2, p);
    expect(Math.hypot(diagonal.forward, diagonal.strafe)).toBe(0);
  });

  it('walks forward for a slide up, back for a slide down, sideways for a slide across', () => {
    expect(stickFromSlide(0, -p.stickTravel, p).forward).toBeCloseTo(1);
    expect(stickFromSlide(0, p.stickTravel, p).forward).toBeCloseTo(-1);
    expect(stickFromSlide(p.stickTravel, 0, p).strafe).toBeCloseTo(1);
    expect(stickFromSlide(-p.stickTravel, 0, p).strafe).toBeCloseTo(-1);
    expect(stickFromSlide(p.stickTravel, 0, p).forward).toBeCloseTo(0);
  });

  it('keeps the stick in the unit disc, a far diagonal as fast as a straight slide', () => {
    const far = stickFromSlide(3 * p.stickTravel, -3 * p.stickTravel, p);
    expect(Math.hypot(far.forward, far.strafe)).toBeCloseTo(1);
    expect(far.forward).toBeCloseTo(Math.SQRT1_2);
    expect(far.strafe).toBeCloseTo(Math.SQRT1_2);
  });

  it('grows with the slide, finer near the centre, the same on every side', () => {
    const half = stickFromSlide(0, -p.stickTravel / 2, p).forward;
    expect(half).toBeGreaterThan(0);
    expect(half).toBeLessThan(0.5);
    const slanted = stickFromSlide(30, -40, p);
    const mirrored = stickFromSlide(-30, 40, p);
    expect(mirrored.forward).toBeCloseTo(-slanted.forward);
    expect(mirrored.strafe).toBeCloseTo(-slanted.strafe);
    expect(slanted.strafe / slanted.forward).toBeCloseTo(30 / 40);
  });
});
