// @ts-check
import { describe, expect, it } from 'vitest';
import { DrawnHeights, Fleet, projectOnTrack, scheduledPosition } from '../../src/hd2d/fleet.js';
import { motionOf } from '../../src/hd2d/fleetMotion.js';
import { SETTINGS, straightTrack } from './fixtures.js';

const params = { ...SETTINGS.fleet, dwellTime: 20, maxDwellShare: 0.4, catchUpSpeed: 14, gap: 4 };
const stops = [
  { s: 0, t: 0 },
  { s: 500, t: 100 },
  { s: 800, t: 130 },
];
const motion = motionOf(SETTINGS.drive, SETTINGS.traffic.braking);
const bus = { bodyLength: 12, bodyWidth: 2.55, frontDoorSetback: 0.9, motion };

describe('scheduledPosition', () => {
  it('is not running before the departure nor after the last dwell', () => {
    expect(scheduledPosition(stops, -1, params)).toBeNull();
    expect(scheduledPosition(stops, 151, params)).toBeNull();
    expect(scheduledPosition([], 10, params)).toBeNull();
  });

  it('dwells at the stops, then drives with a smooth start and stop', () => {
    expect(scheduledPosition(stops, 10, params)).toEqual({ s: 0, v: 0, dwelling: true, stop: 0 });
    // leaves at 20 s, arrives at 100 s: halfway in time is halfway in distance (symmetric easing)
    expect(scheduledPosition(stops, 60, params)?.s).toBeCloseTo(250);
    const early = /** @type {{s: number}} */ (scheduledPosition(stops, 30, params));
    expect(early.s).toBeLessThan(((30 - 20) / 80) * 500); // slower than constant speed after leaving
    expect(scheduledPosition(stops, 150, params)).toEqual({ s: 800, v: 0, dwelling: true, stop: 2 });
  });

  it('shortens the dwell when the next stop is close in time', () => {
    // 30 s to the next stop: at most 40 % of it (12 s) at the stop
    expect(scheduledPosition(stops, 113, params)?.dwelling).toBe(false);
    expect(scheduledPosition(stops, 111, params)?.dwelling).toBe(true);
  });
});

describe('projectOnTrack', () => {
  const track = straightTrack(400);

  it('finds the nearest point, in a window or on the whole route', () => {
    expect(projectOnTrack(track, 101, 3, 0, 0)).toMatchObject({ s: 101, d: 3 });
    expect(projectOnTrack(track, 300, 0, 100, 50).s).toBe(150); // outside the window: its edge
  });
});

/**
 * Fleet on a straight route heading east: one direction only.
 * @param {number[]} departures @param {{dir: number, dep: number}[]} [own]
 * @param {import('../../src/hd2d/fleet.js').FleetSignals | null} [signals] lights of a stop line 600 m along
 */
function fleetOf(departures, own = [{ dir: 0, dep: -1 }], signals = null) {
  const track = straightTrack(2000);
  track.stops = [
    { name: 'A', commune: 'V', s: 0, off: 0, x: 0, y: 0, t: 0 },
    { name: 'B', commune: 'V', s: 1800, off: 0, x: 1800, y: 0, t: 300 },
  ];
  const lines = [{ s: 600, group: 0, phase: /** @type {0 | 1} */ (0) }];
  return new Fleet([{ track, departures, lane: () => 0, lines }], params, bus, own, signals);
}

const far = { x: 0, y: 5000, h: 0, length: 12 };

describe('Fleet', () => {
  it('runs the services of the day, except the player own one', () => {
    const fleet = fleetOf([0, 100, 1000], [{ dir: 0, dep: 100 }]);
    fleet.update(150, 0.1, [far]);
    expect(fleet.buses.map((b) => b.dep)).toEqual([0]);
    expect(fleet.buses[0].x).toBeGreaterThan(0);
    expect(fleet.buses[0].h).toBeCloseTo(0);
  });

  it('waits behind the player bus in its lane, then catches up with its timetable', () => {
    const fleet = fleetOf([0]);
    fleet.update(30, 0.1, [far]);
    const start = fleet.buses[0].s;
    // the player stands 60 m ahead, in the lane, heading the same way
    const player = { x: start + 60, y: 0, h: 0, length: 12 };
    for (let t = 30; t < 90; t += 0.1) fleet.update(t, 0.1, [player]);
    const waiting = fleet.buses[0];
    // within one route step (2 m): the player is found at the nearest route point
    expect(Math.abs(waiting.s + bus.frontDoorSetback - (player.x - 6 - params.gap))).toBeLessThanOrEqual(2);
    // the player leaves: the bus catches up at catchUpSpeed at most
    fleet.update(90.1, 0.1, [far]);
    expect(fleet.buses[0].s - waiting.s).toBeLessThanOrEqual(params.catchUpSpeed * 0.1 + 1e-9);
    expect(fleet.buses[0].s).toBeGreaterThan(waiting.s);
  });

  it('never drives above the speed limit of its road, even late on its timetable (#266)', () => {
    const track = straightTrack(2000);
    track.stops = [
      { name: 'A', commune: 'V', s: 0, off: 0, x: 0, y: 0, t: 0 },
      { name: 'B', commune: 'V', s: 1800, off: 0, x: 1800, y: 0, t: 300 },
    ];
    // 3 m/s (10.8 km/h) everywhere: slower than the timetable, which runs about 6 m/s
    const limits = new Float64Array(track.n).fill(3);
    const fleet = new Fleet([{ track, departures: [0], lane: () => 0, limits }], params, bus, []);
    fleet.update(10, 0.1, [far]);
    let s = fleet.buses[0].s;
    for (let t = 10.1; t < 60; t += 0.1) {
      fleet.update(t, 0.1, [far]);
      expect(fleet.buses[0].s - s).toBeLessThanOrEqual(3 * 0.1 + 1e-9);
      s = fleet.buses[0].s;
    }
    // it still moves on, at the limit, once its dwell at the first stop is over
    expect(s).toBeGreaterThan(50);
  });

  it('still finds a player that comes into the lane from far away, step by step', () => {
    const fleet = fleetOf([0]);
    fleet.update(30, 0.1, [far]);
    const start = fleet.buses[0].s;
    // the player drives down a cross street from 300 m north of the route into the lane, 60 m ahead
    let t = 30;
    // (fast: the bus ahead of it must not have gone by in the meantime)
    for (let y = 300; y >= 0; y -= 1, t += 0.001)
      fleet.update(t, 0.001, [{ x: start + 60, y, h: y > 0 ? -Math.PI / 2 : 0, length: 12 }]);
    const player = { x: start + 60, y: 0, h: 0, length: 12 };
    for (const end = t + 60; t < end; t += 0.1) fleet.update(t, 0.1, [player]);
    expect(
      Math.abs(fleet.buses[0].s + bus.frontDoorSetback - (player.x - 6 - params.gap)),
    ).toBeLessThanOrEqual(2);
  });

  it('is not blocked by a player heading the other way, and keeps behind the bus ahead', () => {
    const fleet = fleetOf([0, 30]);
    fleet.update(25, 0.1, [far]);
    const lead = fleet.buses.find((b) => b.dep === 0);
    const player = { x: (lead?.s ?? 0) + 30, y: 0, h: Math.PI, length: 12 };
    for (let t = 25; t < 60; t += 0.1) fleet.update(t, 0.1, [player]);
    expect(fleet.buses.find((b) => b.dep === 0)?.s).toBeGreaterThan(player.x);
    const [first, second] = fleet.buses;
    expect(first.s - second.s).toBeGreaterThanOrEqual(bus.bodyLength + params.gap - 1e-6);
  });

  it('runs none of the players own services, and waits behind the nearest player ahead (#51)', () => {
    const fleet = fleetOf(
      [0, 100, 1000],
      [
        { dir: 0, dep: 100 },
        { dir: 0, dep: 0 },
      ],
    );
    fleet.update(150, 0.1, [far, far]);
    expect(fleet.buses).toEqual([]);
    const other = fleetOf([0]);
    other.update(30, 0.1, [far]);
    const start = other.buses[0].s;
    const near = { x: start + 40, y: 0, h: 0, length: 12 },
      ahead = { x: start + 200, y: 0, h: 0, length: 12 };
    for (let t = 30; t < 90; t += 0.1) other.update(t, 0.1, [ahead, near]);
    expect(Math.abs(other.buses[0].s + bus.frontDoorSetback - (near.x - 6 - params.gap))).toBeLessThanOrEqual(
      2,
    );
  });

  it('waits for a player tram on its track whichever way it heads, not for one on the other track (#236)', () => {
    // the trams: same track within the track tolerance, either way
    const trams = { ...params, laneTolerance: SETTINGS.tramDrive.trackTolerance, headingTolerance: Infinity };
    const track = straightTrack(2000);
    track.stops = [
      { name: 'A', commune: 'V', s: 0, off: 0, x: 0, y: 0, t: 0 },
      { name: 'B', commune: 'V', s: 1800, off: 0, x: 1800, y: 0, t: 300 },
    ];
    const tramsOf = () => new Fleet([{ track, departures: [0], lane: () => 0 }], trams, bus, []);
    const fleet = tramsOf();
    fleet.update(30, 0.1, [far]);
    const start = fleet.buses[0].s;
    const coming = { x: start + 80, y: 0, h: Math.PI, length: 40 };
    for (let t = 30; t < 90; t += 0.1) fleet.update(t, 0.1, [coming]);
    expect(fleet.buses[0].s).toBeLessThanOrEqual(coming.x - 20 - params.gap + 2);
    const other = tramsOf();
    other.update(30, 0.1, [far]);
    const beside = { x: start + 80, y: 3, h: Math.PI, length: 40 };
    for (let t = 30; t < 90; t += 0.1) other.update(t, 0.1, [beside]);
    expect(other.buses[0].s).toBeGreaterThan(beside.x);
  });

  it('stops at a closed block signal and does not appear on a taken block (#237)', () => {
    const track = straightTrack(2000);
    track.stops = [
      { name: 'A', commune: 'V', s: 0, off: 0, x: 0, y: 0, t: 0 },
      { name: 'B', commune: 'V', s: 1800, off: 0, x: 1800, y: 0, t: 300 },
    ];
    const light = /** @type {() => 'green'} */ () => 'green';
    const blocked = new Fleet([{ track, departures: [0], lane: () => 0 }], params, bus, [], {
      light,
      atLine: 2,
      blockGap: (_dir, _key, front) => Math.max(0, 300 - front),
    });
    for (let t = 0; t < 200; t += 0.1) blocked.update(t, 0.1, [far]);
    expect(blocked.buses[0].s).toBeGreaterThan(298);
    expect(blocked.buses[0].s).toBeLessThanOrEqual(300);
    const refused = new Fleet([{ track, departures: [0], lane: () => 0 }], params, bus, [], {
      light,
      atLine: 2,
      appear: () => false,
    });
    refused.update(10, 0.1, [far]);
    expect(refused.buses).toEqual([]);
  });

  it('waits for a car left standing in its lane, whichever way it heads (ADR 0027)', () => {
    for (const h of [0, Math.PI / 2, Math.PI]) {
      const fleet = fleetOf([0]);
      fleet.update(30, 0.1, [far]);
      const standing = { width: 1.8, z: 100, levelGap: 3 };
      const car = { x: fleet.buses[0].s + 60, y: 1, h, length: 4.3, standing };
      for (let t = 30; t < 90; t += 0.1) fleet.update(t, 0.1, [car]);
      const half = h === Math.PI / 2 ? 0.9 : 2.15;
      expect(Math.abs(fleet.buses[0].s + bus.frontDoorSetback - (car.x - half - params.gap))).toBeLessThan(2);
      expect(fleet.heldBy.has(car)).toBe(true);
      for (let t = 90; t < 95; t += 0.1) fleet.update(t, 0.1, []);
      expect(fleet.heldBy.size).toBe(0);
      expect(fleet.buses[0].x).toBeGreaterThan(car.x);
    }
  });

  it('passes a car left beside its lane or on another level', () => {
    const standing = { width: 1.8, z: 100, levelGap: 3 };
    for (const other of [
      { y: 3, standing },
      { y: 0, standing: { ...standing, z: 110 } },
    ]) {
      const fleet = fleetOf([0]);
      fleet.update(30, 0.1, [far]);
      const car = { x: fleet.buses[0].s + 60, h: 0, length: 4.3, ...other };
      for (let t = 30; t < 90; t += 0.1) fleet.update(t, 0.1, [car]);
      expect(fleet.buses[0].x).toBeGreaterThan(car.x);
      expect(fleet.heldBy.size).toBe(0);
    }
  });

  it('never appears on top of a player, whichever it is (#51)', () => {
    const fleet = fleetOf([0]);
    fleet.update(5, 0.1, [far, { x: -5, y: 0, h: 0, length: 12 }]);
    expect(fleet.buses).toHaveLength(0);
  });

  it('never appears on top of the player, and stops the player bus', () => {
    const fleet = fleetOf([0]);
    fleet.update(5, 0.1, [{ x: -5, y: 0, h: 0, length: 12 }]);
    expect(fleet.buses).toHaveLength(0);
    fleet.update(5.1, 0.1, [far]);
    const b = fleet.buses[0];
    expect(fleet.hit(b.x, b.y)).toBe(true);
    expect(fleet.hit(b.x + 5.9, b.y + 1.2)).toBe(true);
    expect(fleet.hit(b.x + 6.1, b.y)).toBe(false);
    expect(fleet.hit(b.x, b.y + 1.3)).toBe(false);
  });

  it('waits at the stop line of a red light, then goes on when it turns green', () => {
    /** @type {import('../../src/hd2d/signals.js').Light} */
    let light = 'red';
    const fleet = fleetOf([0], undefined, { light: () => light, atLine: 0.5 });
    for (let t = 30; t < 200; t += 0.1) fleet.update(t, 0.1, [far]);
    const waiting = fleet.buses[0];
    expect(waiting.s + bus.frontDoorSetback).toBeCloseTo(600, 0);
    expect(waiting.v).toBeCloseTo(0);
    // standing at the line: brake lights on (#87)
    expect(waiting.braking).toBe(true);
    light = 'green';
    fleet.update(200.1, 0.1, [far]);
    expect(fleet.buses[0].s).toBeGreaterThan(waiting.s);
    // driving off: brake lights off
    for (let t = 200.2; t < 203; t += 0.1) fleet.update(t, 0.1, [far]);
    expect(fleet.buses[0].braking).toBe(false);
  });
});

/**
 * A tram track across the straight route at `x` m, as an edge of tracks.json (decimetres, on the ground).
 * @param {number} x
 */
const trackAcross = (x) => [0, 1, 0, 0, x * 10, -500, x * 10, 500];

/**
 * Fleet on the straight route with a tram track across it at `x` m, its crossing stretch, and the light.
 * @param {number} x @param {number[]} departures @param {readonly {name: string, s: number, t: number}[]} [served]
 */
function crossingFleet(x, departures = [0], served = []) {
  const state = { light: /** @type {import('../../src/hd2d/signals.js').Light} */ ('red') };
  const fleet = fleetOf(departures, undefined, {
    light: () => state.light,
    atLine: 0.5,
  });
  const track = fleet.directions[0].track;
  if (served.length)
    track.stops = [
      track.stops[0],
      ...served.map((stop) => ({ commune: 'V', off: 0, x: stop.s, y: 0, ...stop })),
      track.stops[track.stops.length - 1],
    ];
  fleet.crossTracks([trackAcross(x)], SETTINGS.tramCar.bodyWidth, SETTINGS.traffic);
  const [start, end] = /** @type {number[]} */ (fleet.directions[0].trackZones);
  return { fleet, state, start, end };
}

/** Front of a bus of the fleet along its route. @param {import('../../src/hd2d/fleet.js').FleetBus} b */
const frontOf = (b) => b.s + bus.frontDoorSetback;

describe('Fleet at the tram crossings', () => {
  it('finds where its route crosses the tracks, as wide as a tram and a bus on either side of the axis', () => {
    const { fleet, start, end } = crossingFleet(595);
    const reach = SETTINGS.tramCar.bodyWidth / 2 + bus.bodyWidth / 2 + SETTINGS.traffic.trackMargin;
    expect(fleet.directions[0].trackZones).toHaveLength(2);
    expect(start).toBeCloseTo(595 - reach, 0);
    expect(end).toBeCloseTo(595 + reach, 0);
  });

  it('waits for a red light before the tracks when the light stands just beyond them', () => {
    const { fleet, start } = crossingFleet(595);
    for (let t = 30; t < 200; t += 0.1) fleet.update(t, 0.1, [far]);
    const waiting = fleet.buses[0];
    expect(waiting.v).toBeCloseTo(0);
    expect(frontOf(waiting)).toBeLessThanOrEqual(start + 1e-6);
    expect(frontOf(waiting)).toBeGreaterThan(start - 3);
  });

  it('drives on to clear the tracks when the light turns red with the bus already on them', () => {
    const { fleet, state, end } = crossingFleet(595);
    state.light = 'green';
    fleet.update(30, 0.1, [far]);
    let t = 30.1;
    for (; frontOf(fleet.buses[0]) < 594; t += 0.1) fleet.update(t, 0.1, [far]);
    state.light = 'red';
    for (const stop = t + 30; t < stop; t += 0.1) fleet.update(t, 0.1, [far]);
    expect(frontOf(fleet.buses[0]) - bus.bodyLength).toBeGreaterThan(end);
  });

  it('queues before the tracks behind a player standing just beyond them', () => {
    const { fleet, state, start, end } = crossingFleet(595);
    state.light = 'green';
    const player = { x: end + 3 + 6, y: 0, h: 0, length: 12 };
    for (let t = 30; t < 200; t += 0.1) fleet.update(t, 0.1, [player]);
    expect(frontOf(fleet.buses[0])).toBeLessThanOrEqual(start + 1e-6);
  });

  it('crosses the tracks behind a player with room to wait beyond them', () => {
    const { fleet, state, end } = crossingFleet(595);
    state.light = 'green';
    const player = { x: end + bus.bodyLength + params.gap + 2 + 6, y: 0, h: 0, length: 12 };
    for (let t = 30; t < 200; t += 0.1) fleet.update(t, 0.1, [player]);
    expect(frontOf(fleet.buses[0]) - bus.bodyLength).toBeGreaterThan(end);
  });

  it('still serves a stop just beyond the tracks, its body on them', () => {
    // the pole 2 m past the tracks: the bus cannot stand clear of them there
    const stop = crossingFleet(595).end + 2;
    const { fleet, state } = crossingFleet(595, [0], [{ name: 'Voies', s: stop, t: 150 }]);
    state.light = 'green';
    let served = false;
    for (let t = 30; t < 250; t += 0.1) {
      fleet.update(t, 0.1, [far]);
      served ||= fleet.buses[0]?.dwelling && Math.abs(fleet.buses[0].s - stop) < 1;
    }
    expect(served).toBe(true);
    expect(fleet.buses[0].s).toBeGreaterThan(stop);
  });
});

describe('Fleet speeds up and slows down as when driven', () => {
  const trams = motionOf(SETTINGS.tramDrive, SETTINGS.tramDrive.brakingStart);
  const tram = { bodyLength: 43, bodyWidth: 2.4, frontDoorSetback: 0, motion: trams };

  /**
   * Service leaving at 0 s on a straight route with these stops: its speed changes (m/s²) from `from` to `to`.
   * @param {{s: number, t: number}[]} served @param {number} from @param {number} to
   * @param {{shape?: typeof bus, dt?: number, light?: (t: number) => 'green' | 'red', limits?: (s: number) => number,
   * before?: (fleet: Fleet, t: number) => void}} [options]
   */
  function drive(served, from, to, options = {}) {
    const { shape = tram, dt = 0.05, light = () => 'green', limits, before } = options;
    const track = straightTrack(3000);
    track.stops = served.map((stop) => ({ name: '', commune: 'V', off: 0, x: stop.s, y: 0, ...stop }));
    let t = from;
    const fleet = new Fleet(
      [
        {
          track,
          departures: [0],
          lane: () => 0,
          lines: [{ s: 600, group: 0, phase: 0 }],
          ...(limits && { limits: Float64Array.from({ length: track.n }, (_, i) => limits(i * track.step)) }),
        },
      ],
      params,
      shape,
      [],
      { light: () => light(t), atLine: 0.5 },
    );
    fleet.update(t, dt, [far]);
    let v = fleet.buses[0].v;
    const log = [];
    for (t += dt; t < to && fleet.buses.length; t += dt) {
      before?.(fleet, t);
      fleet.update(t, dt, [far]);
      const b = fleet.buses[0];
      if (!b) break;
      log.push({ t, s: b.s, v: b.v, a: (b.v - v) / dt, dwelling: b.dwelling, stop: b.stop });
      v = b.v;
    }
    const speeding = Math.max(...log.map((l) => l.a)),
      braking = -Math.min(...log.map((l) => l.a));
    return { log, speeding, braking };
  }

  it('a tram held for a rider ramps up, catches up with its timetable and stops in comfort', () => {
    const served = [
      { s: 0, t: 0 },
      { s: 500, t: 80 },
      { s: 1000, t: 180 },
      { s: 1500, t: 280 },
      { s: 2000, t: 380 },
    ];
    const { log, speeding, braking } = drive(served, 5, 390, { before: (fleet) => fleet.hold('0:0', 45) });
    expect(speeding).toBeLessThanOrEqual(trams.acceleration + 1e-6);
    expect(braking).toBeLessThanOrEqual(trams.braking + 1e-6);
    // on time again at the last stop
    expect(/** @type {{t: number}} */ (log.find((l) => l.s >= 1999)).t).toBeLessThan(383);
  });

  it('late, it still serves every stop, for a short dwell, up to its terminus', () => {
    const served = [
      { s: 0, t: 0 },
      { s: 500, t: 50 },
      { s: 1000, t: 100 },
      { s: 1500, t: 150 },
    ];
    const { log } = drive(served, 5, 400, { before: (fleet) => fleet.hold('0:0', 80) });
    for (const [k, stop] of served.entries()) {
      const there = log.filter((l) => l.dwelling && l.stop === k && Math.abs(l.s - stop.s) < 1);
      expect(there.length * 0.05).toBeGreaterThanOrEqual(params.lateDwellTime - 0.1);
    }
  });

  it('appears at a speed that still stops at a red light just ahead', () => {
    const served = [
      { s: 0, t: 0 },
      { s: 1200, t: 100 },
    ];
    // the timetable has it at about 575 m after 58.6 s, 25 m before the line at 600 m
    const { log, braking } = drive(served, 58.6, 90, { light: () => 'red' });
    expect(log[0].v).toBeGreaterThan(1);
    expect(braking).toBeLessThanOrEqual(trams.braking + 1e-6);
    expect(log[log.length - 1].s).toBeLessThanOrEqual(600 + 1e-6);
  });

  it('is taken out of service when something keeps it far beyond its timetable', () => {
    const { log } = drive([stops[0], stops[2]], 20, 3000, { dt: 0.5, light: () => 'red' });
    expect(log[log.length - 1].t).toBeCloseTo(130 + params.maxLateness, -1);
  });

  it('brakes evenly for a red light and for a lower speed limit ahead', () => {
    const served = [
      { s: 0, t: 0 },
      { s: 2500, t: 200 },
    ];
    const red = drive(served, 5, 100, { light: () => 'red' });
    expect(red.braking).toBeLessThanOrEqual(trams.braking + 1e-6);
    expect(red.log[red.log.length - 1].s).toBeCloseTo(600, 1);
    const slow = drive(served, 5, 190, { limits: (s) => (s > 1200 ? 5 : 14) });
    expect(slow.braking).toBeLessThanOrEqual(trams.braking + 1e-6);
    for (const l of slow.log) if (l.s > 1202) expect(l.v).toBeLessThanOrEqual(5.2);
  });

  it('goes through a light that turns red as it reaches the line at speed, instead of stopping dead', () => {
    const served = [
      { s: 0, t: 0 },
      { s: 2500, t: 200 },
    ];
    const free = drive(served, 5, 190, { shape: bus });
    const reached = /** @type {{t: number}} */ (free.log.find((l) => l.s + bus.frontDoorSetback > 599.6)).t;
    const { log, braking } = drive(served, 5, 190, {
      shape: bus,
      light: (t) => (t >= reached ? 'red' : 'green'),
    });
    expect(braking).toBeLessThanOrEqual(motion.braking + 1e-6);
    expect(log[log.length - 1].s).toBeGreaterThan(700);
  });
});

describe('Fleet.hold (#205)', () => {
  it('keeps a service at its stop until the given time, then it catches up with its timetable', () => {
    const fleet = fleetOf([0]);
    fleet.update(10, 0.1, [far]);
    fleet.hold('0:0', 35);
    // the timetable leaves the first stop at 20 s
    for (let t = 10.1; t < 35; t += 0.1) fleet.update(t, 0.1, [far]);
    expect(fleet.buses[0]).toMatchObject({ s: 0, dwelling: true, v: 0 });
    let s = 0;
    for (let t = 35; t < 40; t += 0.1) {
      fleet.update(t, 0.1, [far]);
      expect(fleet.buses[0].s - s).toBeLessThanOrEqual(params.catchUpSpeed * 0.1 + 1e-9);
      s = fleet.buses[0].s;
    }
    expect(s).toBeGreaterThan(0);
    expect(fleet.holds.size).toBe(0);
  });

  it('does not stop a service between two stops, and a time already past releases it', () => {
    const moving = fleetOf([0]);
    moving.update(50, 0.1, [far]);
    const s = moving.buses[0].s;
    moving.hold('0:0', 100);
    moving.update(50.1, 0.1, [far]);
    expect(moving.buses[0].s).toBeGreaterThan(s);
    const released = fleetOf([0]);
    released.update(10, 0.1, [far]);
    released.hold('0:0', 40);
    released.update(10.1, 0.1, [far]);
    released.hold('0:0', 10.1);
    for (let t = 10.2; t < 25; t += 0.1) released.update(t, 0.1, [far]);
    expect(released.buses[0].s).toBeGreaterThan(0);
  });
});

describe('DrawnHeights', () => {
  // a bridge 8 m above the ground between x = 40 and x = 60; the route altitude is on its deck there
  const deckCatch = 1.5;
  /** @param {number} x @param {number} zRef */
  const surface = (x, zRef) => (x >= 40 && x <= 60 && Math.abs(8 - zRef) < deckCatch ? 8 : 0);
  /** @param {number} x */
  const routeAltitude = (x) => (x >= 40 && x <= 60 ? 8 : 0);

  it('keeps a bus on the road under a bridge although its route altitude is on the deck (#147)', () => {
    const heights = new DrawnHeights();
    const bus = { dir: 0, dep: 3600 };
    const key = DrawnHeights.key(/** @type {any} */ (bus));
    for (let x = 0; x <= 100; x += 2) {
      const z = surface(
        x,
        heights.reference(key, () => routeAltitude(x)),
      );
      expect(z).toBe(0);
      heights.keep(key, z);
      heights.endFrame();
    }
  });

  it('places a bus first drawn at the height of its route, then forgets the buses not drawn', () => {
    const heights = new DrawnHeights();
    expect(heights.reference('0:3600', () => 8)).toBe(8);
    heights.keep('0:3600', 8);
    heights.endFrame();
    expect(heights.reference('0:3600', () => 0)).toBe(8);
    heights.endFrame();
    expect(heights.reference('0:3600', () => 0)).toBe(0);
  });
});

describe('a service out of order', () => {
  it('stands at its stop for good, the others wait behind it and none appears on it', () => {
    const fleet = fleetOf([0]);
    const stranded = fleet.strand(0, 1);
    for (let t = 30; t < 400; t += 0.5) fleet.update(t, 0.5, []);
    expect(fleet.buses[0]).toBe(stranded);
    expect([stranded.s, stranded.dwelling]).toEqual([1800, false]);
    const behind = fleet.buses[1];
    expect(1800 - behind.s).toBeCloseTo(bus.bodyLength + params.gap, 0);
    const late = fleetOf([0]);
    late.strand(0, 1);
    late.update(305, 0.1, []);
    expect(late.buses).toHaveLength(1);
    late.clearStranded();
    expect(late.stranded).toHaveLength(0);
  });

  it('sets off once mended, and is gone a little further', () => {
    const fleet = fleetOf([]);
    const mended = fleet.strand(0, 0);
    const from = mended.s;
    fleet.setOff(mended, 150);
    for (let t = 0; t < 10; t += 0.5) fleet.update(t, 0.5, []);
    expect(mended.v).toBeGreaterThan(3);
    expect(mended.s).toBeGreaterThan(from + 10);
    expect(fleet.buses).toContain(mended);
    for (let t = 10; t < 60; t += 0.5) fleet.update(t, 0.5, []);
    expect(fleet.stranded).toHaveLength(0);
    expect(fleet.buses).not.toContain(mended);
  });
});
