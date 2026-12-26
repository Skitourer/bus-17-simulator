// @ts-check
import { describe, expect, it } from 'vitest';
import { COLUMNS, FIRST, FRAMES, VIEWS, WalkerMotion } from '../../src/hd2d/walkerMotion.js';
import { SETTINGS } from './fixtures.js';

const P = SETTINGS.walk;
const EAST = { vx: P.speed, vy: 0 };

/** @param {number} [h] */
function standing(h = 0) {
  const motion = new WalkerMotion(P);
  motion.reset(h);
  return motion;
}

describe('gait', () => {
  it.each(
    /** @type {const} */ ([
      ['idle', 0],
      ['walk', P.speed],
      ['run', P.runSpeed],
    ]),
  )('%s at %d m/s', (gait, vx) => {
    const motion = standing();
    motion.update({ vx, vy: 0 }, 0.02);
    expect(motion.gait).toBe(gait);
  });

  it('covers one cycle of the walk in its length on the ground', () => {
    const motion = standing();
    const dt = P.sprite.walkCycle / P.speed / 10;
    for (let k = 0; k < 5; k++) motion.update(EAST, dt);
    expect(motion.phase).toBeCloseTo(0.5);
  });

  it('keeps its step from the walk to the run, and starts again after a stop', () => {
    const motion = standing();
    motion.update(EAST, 0.3);
    const { phase } = motion;
    motion.update({ vx: P.runSpeed, vy: 0 }, 0.001);
    expect(motion.phase).toBeCloseTo(phase, 2);
    motion.update({ vx: 0, vy: 0 }, 0);
    expect(motion.phase).toBe(0);
  });
});

describe('facing', () => {
  it('turns to the way it walks, no faster than its turn rate, by the shorter side', () => {
    const motion = standing(3);
    motion.update({ vx: Math.cos(-3), vy: Math.sin(-3) }, 0.01);
    expect(motion.facing).toBeCloseTo(3 + P.sprite.turnRate * 0.01);
    for (let k = 0; k < 50; k++) motion.update({ vx: Math.cos(-3), vy: Math.sin(-3) }, 0.01);
    expect(motion.facing).toBeCloseTo(-3);
  });

  it('is kept at rest', () => {
    const motion = standing(1);
    motion.update({ vx: 0, vy: 0 }, 1);
    expect(motion.facing).toBe(1);
  });
});

describe('picture', () => {
  it.each([
    ['from behind', 0, 0],
    ['its left side to the camera when it goes right', Math.PI / 2, 6],
    ['its right side when it goes left', -Math.PI / 2, 2],
    ['its face when it comes', Math.PI, 4],
  ])('shows it %s', (_, bearing, view) => {
    expect(standing().picture(bearing)).toBe(view * COLUMNS);
  });

  it('stays in the pictures of the gait and of the sheet', () => {
    const motion = standing();
    for (let k = 0; k < 200; k++) {
      motion.update({ vx: P.runSpeed, vy: 0 }, 0.017);
      const picture = motion.picture(k);
      expect(picture).toBeLessThan(COLUMNS * VIEWS);
      expect(picture % COLUMNS).toBeGreaterThanOrEqual(FIRST.run);
      expect(picture % COLUMNS).toBeLessThan(FIRST.run + FRAMES.run);
    }
  });
});
