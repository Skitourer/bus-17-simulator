// @ts-check
import { describe, expect, it } from 'vitest';
import { DrawnHeights, Fleet, projectOnTrack, scheduledPosition } from '../../src/hd2d/fleet.js';
import { SETTINGS, straightTrack } from './fixtures.js';

const params = { ...SETTINGS.fleet, dwellTime: 20, maxDwellShare: 0.4, catchUpSpeed: 14, gap: 4 };
const stops = [
  { s: 0, t: 0 },
  { s: 500, t: 100 },
  { s: 800, t: 130 },
];
const bus = { bodyLength: 12, bodyWidth: 2.55, frontDoorSetback: 0.9 };

describe('scheduledPosition', () => {
  it('is not running before the departure nor after the last dwell', () => {
    expect(scheduledPosition(stops, -1, params)).toBeNull();
    expect(scheduledPosition(stops, 151, params)).toBeNull();
    expect(scheduledPosition([], 10, params)).toBeNull();
  });

  it('dwells at the stops, then drives with a smooth start and stop', () => {
    expect(scheduledPosition(stops, 10, params)).toEqual({ s: 0, dwelling: true });
    // leaves at 20 s, arrives at 100 s: halfway in time is halfway in distance (symmetric easing)
    expect(scheduledPosition(stops, 60, params)?.s).toBeCloseTo(250);
    const early = /** @type {{s: number}} */ (scheduledPosition(stops, 30, params));
    expect(early.s).toBeLessThan(((30 - 20) / 80) * 500); // slower than constant speed after leaving
    expect(scheduledPosition(stops, 150, params)).toEqual({ s: 800, dwelling: true });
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
      braking: 2,
      maxBraking: 7,
      atLine: 2,
      blockGap: (_dir, _key, front) => Math.max(0, 300 - front),
    });
    for (let t = 0; t < 200; t += 0.1) blocked.update(t, 0.1, [far]);
    expect(blocked.buses[0].s).toBeGreaterThan(298);
    expect(blocked.buses[0].s).toBeLessThanOrEqual(300);
    const refused = new Fleet([{ track, departures: [0], lane: () => 0 }], params, bus, [], {
      light,
      braking: 2,
      maxBraking: 7,
      atLine: 2,
      appear: () => false,
    });
    refused.update(10, 0.1, [far]);
    expect(refused.buses).toEqual([]);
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
    const fleet = fleetOf([0], undefined, { light: () => light, braking: 1.5, maxBraking: 4, atLine: 0.5 });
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
    braking: 1.5,
    maxBraking: 4,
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

describe('Fleet.lateDwell: a late service serves its stops (#205)', () => {
  /** The service leaving at 0 s, calling at the three stops above. @param {number} lateDwell */
  function threeStops(lateDwell) {
    const fleet = fleetOf([0]);
    fleet.directions[0].track.stops = stops.map((stop, k) => ({
      ...{ name: 'ABC'[k], commune: 'V', off: 0, x: stop.s, y: 0 },
      ...stop,
    }));
    fleet.lateDwell = lateDwell;
    return fleet;
  }

  /**
   * Run a service held at its first stop until `released`: how long it stands at each stop, until it is gone.
   * @param {number} lateDwell @param {number} released
   */
  function standing(lateDwell, released) {
    const fleet = threeStops(lateDwell);
    const stood = stops.map(() => 0);
    let end = 0;
    for (let t = 0; t < 1000; t += 0.1) {
      if (t > 1 && t < released) fleet.hold('0:0', released);
      fleet.update(t, 0.1, [far]);
      const bus = fleet.buses[0];
      if (!bus) break;
      end = bus.s;
      stops.forEach((stop, k) => {
        if (bus.dwelling && bus.s === stop.s) stood[k] += 0.1;
      });
    }
    return { stood, end };
  }

  it('drives through the stops it is late for without it, as the timetable has left them', () => {
    expect(standing(0, 140).stood[1]).toBe(0);
  });

  it('stands lateDwell at every stop, then goes on to its last one, however late', () => {
    const { stood, end } = standing(8, 140);
    for (const time of stood.slice(1)) expect(time).toBeCloseTo(8, 0);
    expect(end).toBe(stops[stops.length - 1].s);
  });

  it('changes nothing for a service on time', () => {
    const [plain, late] = [0, 8].map((dwell) => {
      const fleet = threeStops(dwell);
      /** @type {number[]} */
      const seen = [];
      for (let t = 0; t < 200; t += 0.1) {
        fleet.update(t, 0.1, [far]);
        for (const service of fleet.buses) seen.push(service.s);
      }
      return seen;
    });
    expect(late.length).toBe(plain.length);
    late.forEach((s, k) => expect(Math.abs(s - plain[k])).toBeLessThan(1e-3));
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
      const z = surface(x, heights.reference(key, routeAltitude(x)));
      expect(z).toBe(0);
      heights.keep(key, z);
      heights.endFrame();
    }
  });

  it('places a bus first drawn on the deck at its route altitude, then forgets the buses not drawn', () => {
    const heights = new DrawnHeights();
    expect(heights.reference('0:3600', 8)).toBe(8);
    heights.keep('0:3600', 8);
    heights.endFrame();
    expect(heights.reference('0:3600', 0)).toBe(8);
    heights.endFrame();
    expect(heights.reference('0:3600', 0)).toBe(0);
  });
});
