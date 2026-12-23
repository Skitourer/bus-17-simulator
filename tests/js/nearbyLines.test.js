// @ts-check
import { describe, expect, it, vi } from 'vitest';
import { Fleet } from '../../src/hd2d/fleet.js';
import { motionOf } from '../../src/hd2d/fleetMotion.js';
import { lineDistance, linesNear, NearbyLines } from '../../src/hd2d/nearbyLines.js';
import { SETTINGS, straightTrack } from './fixtures.js';

/** A line of two parallel routes heading east, `y` m north. @param {string} id @param {number} y */
const lineAt = (id, y) => ({
  id,
  routes: [y, y + 20].map((at) => ({ xy: Array.from({ length: 50 }, (_, k) => [k * 20, at]).flat() })),
});
const LINES = [lineAt('far', 3000), lineAt('near', 100), lineAt('middle', 1200)];
const params = { loadRadius: 1000, dropRadius: 1500, checkInterval: 1, buildBudget: 4 };

/** Lines around a pedestrian, with a clock moved by hand; each step of a build takes 3 ms. */
function around() {
  const clock = { now: 0 };
  /** @type {string[]} */
  const started = [];
  const fetch = vi.fn((/** @type {string} */ id) =>
    id === 'broken' ? Promise.reject(new Error('404')) : Promise.resolve(id),
  );
  const lines = new NearbyLines([...LINES, lineAt('broken', 8000)], params, {
    clock: () => clock.now,
    fetch,
    *build() {
      for (let k = 0; k < 4; k++) {
        clock.now += 3;
        yield;
      }
      return [{ departures: [10, 20] }];
    },
    start: (id) => void started.push(id),
  });
  /** One second later. @param {number} y @param {string | null} [ridden] */
  const at = async (y, ridden = null) => {
    clock.now += 1000;
    const changed = lines.update({ x: 0, y }, ridden);
    await Promise.resolve();
    await Promise.resolve();
    return changed;
  };
  return { lines, clock, started, fetch, at };
}

describe('lines near a place', () => {
  it('measures the distance to the nearest route point', () => {
    expect(lineDistance(LINES[1], 200, 0)).toBe(100);
    expect(lineDistance(LINES[1], 200, 160)).toBe(40);
  });

  it('lists the lines in reach, nearest first', () => {
    expect(linesNear(LINES, 0, 900, 1000).map((line) => line.id)).toEqual(['middle', 'near']);
    expect(linesNear(LINES, 0, -5000, 1000)).toEqual([]);
  });
});

describe('NearbyLines', () => {
  it('fetches a line that comes near once, and builds it a few steps per frame', async () => {
    const { lines, started, fetch, at } = around();
    await at(0);
    expect(fetch.mock.calls.map(([id]) => id)).toEqual(['near']);
    // two steps of 3 ms are over the 4 ms of a frame: 4 steps take two frames, the end a third one
    expect(await at(0)).toBe(false);
    expect(started).toEqual([]);
    expect(lines.update({ x: 0, y: 0 }, null)).toBe(false);
    expect(lines.update({ x: 0, y: 0 }, null)).toBe(true);
    expect(started).toEqual(['near']);
    expect([...lines.awake]).toEqual(['near']);
    await at(0);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('puts a far line to sleep and wakes it with its timetable, without building it again', async () => {
    const { lines, fetch, at } = around();
    const direction = { departures: [10, 20] };
    lines.add('near', [direction]);
    // between the two distances, it stays as it is
    expect(await at(1300 + 20)).toBe(false);
    expect(direction.departures).toEqual([10, 20]);
    expect(await at(-1500)).toBe(true);
    expect(direction.departures).toEqual([]);
    expect(await at(-1300)).toBe(false);
    expect(direction.departures).toEqual([]);
    expect(await at(-800)).toBe(true);
    expect(direction.departures).toEqual([10, 20]);
    expect(fetch.mock.calls.flat()).not.toContain('near');
  });

  it('never puts the line ridden to sleep', async () => {
    const { lines, at } = around();
    const direction = { departures: [10] };
    lines.add('near', [direction]);
    expect(await at(-9000, 'near')).toBe(false);
    expect(direction.departures).toEqual([10]);
    expect(await at(-9000)).toBe(true);
    expect(lines.awake.size).toBe(0);
  });

  it('asks again for a line it could not read only after going away', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { fetch, at } = around();
    await at(8000);
    await at(8000);
    await at(8000);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledOnce();
    await at(-9000);
    await at(8000);
    expect(fetch).toHaveBeenCalledTimes(2);
    warn.mockRestore();
  });
});

describe('a line that joins and leaves the fleet', () => {
  it('runs from its timetable, disappears asleep, and never shares the key of another line', () => {
    const bus = {
      bodyLength: 12,
      bodyWidth: 2.55,
      frontDoorSetback: 0.9,
      motion: motionOf(SETTINGS.drive, SETTINGS.traffic.braking),
    };
    const direction = () => {
      const track = straightTrack(2000);
      track.stops = [
        { name: 'A', commune: 'V', s: 0, off: 0, x: 0, y: 0, t: 0 },
        { name: 'B', commune: 'V', s: 1000, off: 0, x: 1000, y: 0, t: 200 },
      ];
      return { track, departures: [0], lane: () => 0 };
    };
    const fleet = new Fleet([direction()], SETTINGS.fleet, bus, []);
    fleet.crossTracks([[0, 0, 0, 0, 5000, -500, 5000, 500]], 2.4, SETTINGS.traffic);
    fleet.update(50, 0.1, []);
    const joined = { ...direction(), limits: new Float64Array(2000).fill(10) };
    fleet.prepare(joined);
    fleet.add(joined);
    expect(fleet.directions[1].trackZones).toHaveLength(2);
    expect(fleet.directions[1].envelope?.[0]).toBeGreaterThan(0);
    fleet.update(50.1, 0.1, []);
    expect([...fleet.running.keys()]).toEqual(['0:0', '1:0']);
    joined.departures = [];
    fleet.update(50.2, 0.1, []);
    expect([...fleet.running.keys()]).toEqual(['0:0']);
  });
});
