// @ts-check
import { describe, expect, it } from 'vitest';
import { Fleet } from '../../src/hd2d/fleet.js';
import {
  alightPoint,
  boardable,
  nextStopOf,
  onBoardPose,
  Ride,
  rideLeg,
  stopAt,
} from '../../src/hd2d/ride.js';
import { motionOf } from '../../src/hd2d/fleetMotion.js';
import { SETTINGS, straightTrack } from './fixtures.js';

/** @typedef {import('../../src/hd2d/ride.js').RideFleet} RideFleet */
/** @typedef {import('../../src/hd2d/ride.js').RideEvent} RideEvent */

const fleetParams = { ...SETTINGS.fleet, dwellTime: 20, maxDwellShare: 0.4, catchUpSpeed: 14, gap: 4 };
const params = {
  ...SETTINGS.ride,
  doorReach: 2.5,
  holdTime: 20,
  boardTime: 2,
  alightTime: 1.5,
  alightOffset: 1,
  alightTries: 3,
  stopTolerance: 1,
};
const motion = motionOf(SETTINGS.tramDrive, SETTINGS.tramDrive.brakingStart);
const bus = { bodyLength: 12, bodyWidth: 2.55, frontDoorSetback: 0.9, motion };
const tram = { bodyLength: 32, bodyWidth: 2.4, frontDoorSetback: 0, motion };
const far = { x: 0, y: 5000, h: 0, length: 12 };
const always = () => true;

/** A straight route heading east with three stops: A at 0 m, B at 1000 m, C (the terminus) at 1800 m. */
function routeTrack() {
  const track = straightTrack(2000);
  track.stops = [
    { name: 'A', commune: 'V', s: 0, off: 0, x: 0, y: 0, t: 0 },
    { name: 'B', commune: 'V', s: 1000, off: 0, x: 1000, y: 0, t: 200 },
    { name: 'C', commune: 'V', s: 1800, off: 0, x: 1800, y: 0, t: 400 },
  ];
  return track;
}

/** One bus leaving A at 0 s, as a fleet the pedestrian can ride. */
function busFleet() {
  const track = routeTrack();
  const fleet = new Fleet([{ track, departures: [0], lane: () => 0 }], fleetParams, bus, []);
  /** @type {RideFleet} */
  const ride = {
    kind: 'bus',
    directions: [{ track, lane: () => 0 }],
    doors: [0],
    halfWidth: bus.bodyWidth / 2,
    fleet,
  };
  return { fleet, ride };
}

/** One tram leaving A at 0 s: three doors along its modules, the platform of B on its left. */
function tramFleet() {
  const track = routeTrack();
  // the front of the tram stops a little past the stop, its first door at the stop
  track.stops = track.stops.map((stop) => ({ ...stop, s: stop.s + 2 }));
  const fleet = new Fleet([{ track, departures: [0], lane: () => 0 }], fleetParams, tram, []);
  /** @type {RideFleet} */
  const ride = {
    kind: 'tram',
    directions: [{ track, lane: () => 0, sides: [1, -1, 1] }],
    doors: [2, 15, 28],
    halfWidth: tram.bodyWidth / 2,
    fleet,
  };
  return { fleet, ride };
}

const still = { action: false, request: false };

/**
 * Run the fleet and the ride from `from` to `to`, the pedestrian at `pos`; the events seen, with their time.
 * @param {Fleet} fleet @param {Ride} ride @param {RideFleet[]} fleets @param {number} from @param {number} to
 * @param {{x: number, y: number}} pos @param {(t: number) => boolean} [stopWhen]
 */
function run(fleet, ride, fleets, from, to, pos, stopWhen = () => false) {
  /** @type {{t: number, event: RideEvent}[]} */
  const events = [];
  let t = from;
  for (; t < to; t += 0.1) {
    fleet.update(t, 0.1, [far]);
    for (const event of ride.update(t, { pos, ...still }, fleets, always)) events.push({ t, event });
    if (stopWhen(t)) break;
  }
  return { events, t };
}

describe('stops of a direction', () => {
  const direction = { track: routeTrack(), lane: () => 0 };

  it('finds the stop a vehicle stands at, and the next one ahead', () => {
    expect(stopAt(direction, 999.5, 1)).toBe(1);
    expect(stopAt(direction, 500, 1)).toBe(-1);
    expect(nextStopOf(direction, 1000, 1)).toBe(2);
    expect(nextStopOf(direction, 500, 1)).toBe(1);
    expect(nextStopOf(direction, 1800, 1)).toBe(-1);
  });
});

describe('boardable', () => {
  it('only a vehicle standing at a stop, with a door within reach', () => {
    const { fleet, ride } = busFleet();
    fleet.update(5, 0.1, [far]);
    // the front door is on the right of the bus heading east: y = -halfWidth
    expect(boardable([ride], { x: 0, y: -3 }, 2.5, 1)).toMatchObject({ fleet: 0, key: '0:0', stop: 0 });
    expect(boardable([ride], { x: 0, y: -6 }, 2.5, 1)).toBeNull();
    expect(boardable([ride], { x: 0, y: 3 }, 2.5, 1)).toBeNull(); // on the wrong side of the bus
    // between two stops, even next to its door
    for (let t = 5; t < 100; t += 0.1) fleet.update(t, 0.1, [far]);
    const moving = fleet.buses[0];
    expect(moving.dwelling).toBe(false);
    expect(boardable([ride], { x: moving.s, y: -2 }, 2.5, 1)).toBeNull();
  });

  it('not at its terminus, where its service ends', () => {
    const { fleet, ride } = busFleet();
    fleet.update(410, 0.1, [far]);
    expect(fleet.buses[0]).toMatchObject({ s: 1800, dwelling: true });
    expect(boardable([ride], { x: 1800, y: -2 }, 2.5, 1)).toBeNull();
  });

  it('a tram by any of its doors, on the side of the platform', () => {
    const { fleet, ride } = tramFleet();
    fleet.update(210, 0.1, [far]);
    // at B the platform is on the left (y > 0); the middle door is 15 m behind the front
    expect(boardable([ride], { x: 1002 - 15, y: 2 }, 2.5, 1)).toMatchObject({ stop: 1 });
    expect(boardable([ride], { x: 1002 - 15, y: -2 }, 2.5, 1)).toBeNull();
  });
});

describe('Ride', () => {
  it('a bus at the stop waits for the pedestrian at its door at most holdTime, then catches up', () => {
    const { fleet, ride: rideFleet } = busFleet();
    const ride = new Ride(params);
    const door = { x: 0, y: -3 };
    run(fleet, ride, [rideFleet], 10, 29.9, door);
    expect(ride.phase).toBe('waiting');
    // the timetable left at 20 s; the pedestrian reached the door at 10 s
    expect(fleet.buses[0]).toMatchObject({ s: 0, dwelling: true });
    let s = 0;
    for (let t = 30; t < 35; t += 0.1) {
      fleet.update(t, 0.1, [far]);
      ride.update(t, { pos: door, ...still }, [rideFleet], always);
      expect(fleet.buses[0].s - s).toBeLessThanOrEqual(fleetParams.catchUpSpeed * 0.1 + 1e-9);
      s = fleet.buses[0].s;
    }
    expect(s).toBeGreaterThan(0);
    expect(ride.phase).toBe('walking');
  });

  it('walking away releases the bus, and coming back does not start the wait again', () => {
    const { fleet, ride: rideFleet } = busFleet();
    const ride = new Ride(params);
    run(fleet, ride, [rideFleet], 10, 15, { x: 0, y: -3 });
    run(fleet, ride, [rideFleet], 15, 18, { x: 0, y: -20 });
    expect(fleet.holds.size).toBe(0);
    const back = run(fleet, ride, [rideFleet], 18, 40, { x: 0, y: -3 }, () => fleet.buses[0].s > 0);
    // held until 30 s (10 s + holdTime), not 38 s
    expect(back.t).toBeLessThan(30.5);
  });

  it('boards, requests the stop once, and gets off at the next stop on the side of the doors', () => {
    const { fleet, ride: rideFleet } = busFleet();
    const fleets = [rideFleet];
    const ride = new Ride(params);
    fleet.update(5, 0.1, [far]);
    expect(ride.update(5, { pos: { x: 0, y: -3 }, action: true, request: false }, fleets, always)).toEqual([
      'board',
    ]);
    expect(ride.phase).toBe('boarding');
    const boarded = run(fleet, ride, fleets, 5.1, 10, { x: 0, y: -3 });
    expect(boarded.events.map((e) => e.event)).toEqual(['aboard']);
    expect(onBoardPose(fleets, { fleet: 0, key: '0:0' })).toMatchObject({ h: 0 });
    run(fleet, ride, fleets, 10, 100, { x: 0, y: 0 });
    fleet.update(100, 0.1, [far]);
    const press = { pos: { x: 0, y: 0 }, action: false, request: true };
    expect(ride.update(100, press, fleets, always)).toEqual(['bell']);
    expect(ride).toMatchObject({ phase: 'stopRequested', requested: 1 });
    // pressing again does nothing until the stop is served
    expect(ride.update(100.1, press, fleets, always)).toEqual([]);
    const rest = run(fleet, ride, fleets, 100.2, 300, { x: 0, y: 0 }, () => ride.phase === 'alighting');
    expect(rest.events.map((e) => e.event)).toEqual(['alight']);
    expect(fleet.buses[0].dwelling).toBe(true);
    expect(fleet.buses[0].s).toBeCloseTo(1000);
    expect(ride.at?.x).toBeCloseTo(1000);
    expect(ride.at?.y).toBeCloseTo(-bus.bodyWidth / 2 - params.alightOffset);
    const after = run(fleet, ride, fleets, rest.t + 0.1, rest.t + 3, { x: 0, y: 0 });
    expect(after.events.map((e) => e.event)).toEqual(['walk']);
    expect(ride.phase).toBe('walking');
  });

  it('without a request, rides past the stops and is put off at the terminus', () => {
    const { fleet, ride: rideFleet } = busFleet();
    const fleets = [rideFleet];
    const ride = new Ride(params);
    fleet.update(5, 0.1, [far]);
    ride.update(5, { pos: { x: 0, y: -3 }, action: true, request: false }, fleets, always);
    const trip = run(fleet, ride, fleets, 5.1, 500, { x: 0, y: 0 }, () => ride.phase === 'alighting');
    expect(trip.events.map((e) => e.event)).toEqual(['aboard', 'terminus']);
    expect(ride.at?.x).toBeCloseTo(1800);
  });

  it('is put off where the vehicle was last seen once its service has gone', () => {
    const { fleet, ride: rideFleet } = busFleet();
    const fleets = [rideFleet];
    const ride = new Ride(params);
    fleet.update(5, 0.1, [far]);
    ride.update(5, { pos: { x: 0, y: -3 }, action: true, request: false }, fleets, always);
    run(fleet, ride, fleets, 5.1, 100, { x: 0, y: 0 });
    const last = fleet.buses[0];
    fleet.running.clear();
    expect(ride.update(100, { pos: { x: 0, y: 0 }, ...still }, fleets, always)).toEqual(['terminus']);
    expect(ride.at?.x).toBeCloseTo(last.s);
  });

  it('a tram: the action gets off at any platform, on the side of the platform', () => {
    const { fleet, ride: rideFleet } = tramFleet();
    const fleets = [rideFleet];
    const ride = new Ride(params);
    fleet.update(5, 0.1, [far]);
    // the last door, 28 m behind the front, on the right at A
    ride.update(5, { pos: { x: 2 - 28, y: -2 }, action: true, request: false }, fleets, always);
    expect(ride.phase).toBe('boarding');
    const there = run(
      fleet,
      ride,
      fleets,
      5.1,
      300,
      { x: 0, y: 0 },
      (t) => t > 100 && fleet.buses[0].dwelling,
    );
    expect(fleet.buses[0].s).toBeCloseTo(1002);
    expect(ride.phase).toBe('onBoard');
    const t = there.t + 0.1;
    fleet.update(t, 0.1, [far]);
    expect(ride.update(t, { pos: { x: 0, y: 0 }, action: true, request: false }, fleets, always)).toEqual([
      'alight',
    ]);
    // the platform of B is on the left of the tram heading east
    expect(ride.at?.y).toBeCloseTo(tram.bodyWidth / 2 + params.alightOffset);
  });
});

describe('Ride on a tram: no stop request, every stop served', () => {
  /** On board since A, somewhere between A and B. */
  function onBoardTram() {
    const { fleet, ride: rideFleet } = tramFleet();
    const fleets = [rideFleet];
    const ride = new Ride(params);
    fleet.update(5, 0.1, [far]);
    ride.update(5, { pos: { x: 2 - 28, y: -2 }, action: true, request: false }, fleets, always);
    run(fleet, ride, fleets, 5.1, 100, { x: 0, y: 0 });
    expect(ride.phase).toBe('onBoard');
    return { fleet, fleets, ride };
  }

  it('neither the request nor the action rings between two stops', () => {
    const { fleet, fleets, ride } = onBoardTram();
    fleet.update(100, 0.1, [far]);
    for (const press of [
      { action: false, request: true },
      { action: true, request: false },
    ])
      expect(ride.update(100, { pos: { x: 0, y: 0 }, ...press }, fleets, always)).toEqual([]);
    expect(ride).toMatchObject({ phase: 'onBoard', requested: -1 });
  });

  it('the request key does not get off at a platform either, only the action does', () => {
    const { fleet, fleets, ride } = onBoardTram();
    const there = run(fleet, ride, fleets, 100, 300, { x: 0, y: 0 }, () => fleet.buses[0].dwelling);
    const pos = { x: 0, y: 0 };
    expect(ride.update(there.t, { pos, action: false, request: true }, fleets, always)).toEqual([]);
    expect(ride.update(there.t, { pos, action: true, request: false }, fleets, always)).toEqual(['alight']);
  });
});

describe('alightPoint', () => {
  const { fleet, ride } = busFleet();
  fleet.update(5, 0.1, [far]);
  const vehicle = fleet.buses[0];

  it('never on the track: one step out after the other until a free place', () => {
    // the carriageway with its track is 3 m on each side of the route
    const point = alightPoint(ride, vehicle, 1, (_x, y) => Math.abs(y) > 3, params, vehicle);
    expect(point.y).toBeCloseTo(-bus.bodyWidth / 2 - 2 * params.alightOffset);
  });

  it('then the other side, and the first place tried when none is free', () => {
    expect(alightPoint(ride, vehicle, 1, (_x, y) => y > 0, params, vehicle).y).toBeCloseTo(2.275);
    expect(alightPoint(ride, vehicle, 1, () => false, params, vehicle).y).toBeCloseTo(-2.275);
  });
});

describe('getting off on foot', () => {
  it('walks out through an open door of a bus without a stop request, by the nearest exit', () => {
    const { fleet, ride: rideFleet } = busFleet();
    const fleets = [{ ...rideFleet, exits: [0, 5, 9] }];
    const ride = new Ride(params);
    fleet.update(5, 0.1, [far]);
    ride.update(5, { pos: { x: 0, y: -3 }, action: true, request: false }, fleets, always);
    run(fleet, ride, fleets, 5.1, 100, { x: 0, y: 0 });
    fleet.update(100, 0.1, [far]);
    // between two stops, no door is open
    const out = { action: false, request: false, out: true };
    expect(ride.update(100, { pos: { x: 0, y: 0 }, ...out }, fleets, always)).toEqual([]);
    const there = run(
      fleet,
      ride,
      fleets,
      100.1,
      400,
      { x: 0, y: 0 },
      () => fleet.buses[0].dwelling && fleet.buses[0].s > 500,
    );
    expect(ride.phase).toBe('onBoard');
    const pos = { x: 1000 - 8.5, y: -1.2 };
    expect(ride.update(there.t + 0.1, { pos, ...out }, fleets, always)).toEqual(['alight']);
    expect(ride.at?.x).toBeCloseTo(991);
    ride.reset();
    expect([ride.phase, ride.service, ride.at]).toEqual(['walking', null, null]);
  });
});

describe('rideLeg', () => {
  const direction = { track: routeTrack(), lane: () => 0 };

  it('gives the next stop, the stop behind and the metres left', () => {
    expect(rideLeg(direction, 400, 1)).toEqual({ next: 1, from: 0, to: 1000, remaining: 600 });
  });

  it('gives the stop after the one the vehicle stands at', () => {
    expect(rideLeg(direction, 1000.5, 1)).toEqual({ next: 2, from: 1000, to: 1800, remaining: 799.5 });
  });

  it('has no stop behind before the first stop, and nothing past the last one', () => {
    expect(rideLeg(direction, -20, 1)).toEqual({ next: 0, from: null, to: 0, remaining: 20 });
    expect(rideLeg(direction, 1800, 1)).toBeNull();
  });
});
