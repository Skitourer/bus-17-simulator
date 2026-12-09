// @ts-check
import { describe, expect, it } from 'vitest';
import { LoadProgress, loadingBusView } from '../../src/hd2d/loading.js';
import { SETTINGS } from './fixtures.js';

const WEIGHTS = { data: 10, tiles: 50, lines: 15, world: 25 };

/** @returns {{progress: LoadProgress, shown: number[]}} */
function progress() {
  /** @type {number[]} */
  const shown = [];
  return { progress: new LoadProgress(WEIGHTS, (p) => shown.push(p)), shown };
}

describe('LoadProgress', () => {
  it('adds the done stages and the part of the current one', () => {
    const { progress: p, shown } = progress();
    p.step('data', 1, 2);
    p.step('tiles', 25, 100);
    p.step('world', 0, 1);
    p.step('world', 1, 1);
    expect(shown).toEqual([5, 22, 75, 100]);
  });

  it('never goes back nor repeats a percentage', () => {
    const { progress: p, shown } = progress();
    p.step('tiles', 10, 10);
    p.step('data', 1, 1);
    p.step('tiles', 10, 10);
    p.step('lines', 0, 0);
    expect(shown).toEqual([60, 75]);
    expect(p.percent).toBe(75);
  });

  it('counts promises as they settle, failed ones too', async () => {
    const { progress: p, shown } = progress();
    const tracked = p.track('data', [Promise.resolve(1), Promise.reject(new Error('x'))]);
    expect(await tracked[0]).toBe(1);
    await expect(tracked[1]).rejects.toThrow('x');
    expect(shown).toEqual([5, 10]);
  });

  it('refuses weights adding up to nothing', () => {
    expect(() => new LoadProgress({ data: 0, tiles: 0, lines: 0, world: 0 }, () => {})).toThrow();
  });
});

describe.each([
  { name: 'standard bus', bus: { front: 9, back: -3, width: 2.5, height: 3 } },
  { name: 'articulated bus', bus: { front: 9, back: -9, width: 2.5, height: 3 } },
])('loadingBusView of a $name', ({ bus }) => {
  const view = loadingBusView(bus, SETTINGS.loadingBus);
  const [x, y, z] = view.position;
  const [tx, ty, tz] = view.target;

  it('looks at the middle of the bus', () => {
    expect(view.target).toEqual([(bus.front + bus.back) / 2, 1.5, 0]);
  });

  it('stands in front of the bus, on its door side, above it', () => {
    expect(x).toBeGreaterThan(bus.front);
    expect(z).toBeGreaterThan(bus.width / 2);
    expect(y).toBeGreaterThan(ty);
  });

  it('is far enough for the whole bus to fit in the 16:9 picture', () => {
    const forward = norm([tx - x, ty - y, tz - z]);
    const right = norm(cross(forward, [0, 1, 0]));
    const up = cross(right, forward);
    const half = ((SETTINGS.loadingBus.fieldOfView / 2) * Math.PI) / 180;
    for (const cx of [bus.back, bus.front])
      for (const cy of [0, bus.height])
        for (const cz of [-bus.width / 2, bus.width / 2]) {
          const d = [cx - x, cy - y, cz - z];
          const depth = dot(d, forward);
          expect(Math.abs(dot(d, up) / depth)).toBeLessThan(Math.tan(half));
          expect(Math.abs(dot(d, right) / depth)).toBeLessThan((Math.tan(half) * 16) / 9);
        }
  });
});

/** @param {number[]} a @param {number[]} b */
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** @param {number[]} a @param {number[]} b */
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** @param {number[]} a */
const norm = (a) => a.map((v) => v / Math.hypot(...a));
