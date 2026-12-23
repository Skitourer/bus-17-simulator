// @ts-check
import { describe, expect, it } from 'vitest';
import { RoadNetwork, Traffic } from '../../src/hd2d/traffic.js';
import {
  clearsTracks,
  crossingZones,
  holdBeforeTracks,
  mergeZones,
  routeCrossingZones,
} from '../../src/hd2d/trackCrossings.js';
import { SETTINGS } from './fixtures.js';

const P = SETTINGS.traffic;
const TRAM_WIDTH = SETTINGS.tramCar.bodyWidth;
const FLAGS = ['oneway', 'oneway_reverse', 'roundabout', 'bridge', 'tunnel'];
const CLASSES = ['busway', 'minor', 'primary', 'secondary', 'service'];
/** half a tram, half a car and the margin: a car path this close to a track axis is on the tracks */
const REACH = TRAM_WIDTH / 2 + P.carWidth / 2 + P.trackMargin;

/**
 * Fictitious crossroads: a road from the west (node 0) to the junction node 1 at (200, 0) m, on to the east
 * (node 3) and to the north (node 2). Coordinates in decimetres.
 * @param {number} [westMask] flags of the west road
 * @returns {import('../../src/common/types.js').RoadsData}
 */
function crossroads(westMask = 0) {
  return {
    attribution: '',
    classes: CLASSES,
    flags: FLAGS,
    nodes: [0, 0, 2000, 0, 2000, 2000, 4000, 0],
    edges: [
      [0, 1, 1, 60, 0, westMask, 0, 0, 1000, 0, 2000, 0],
      [1, 2, 1, 60, 0, 0, 2000, 0, 2000, 2000],
      [1, 3, 1, 60, 0, 0, 2000, 0, 4000, 0],
    ],
  };
}

/**
 * A tram track on the ground (level 0) through the given [x, y] points (m), as an edge of tracks.json.
 * @param {number[][]} pts @param {number} [level]
 */
function track(pts, level = 0) {
  return [0, 1, 0, level, ...pts.flatMap(([x, y]) => [x * 10, y * 10])];
}

/** Seeded random numbers. @param {number} seed */
function seeded(seed) {
  let s = seed >>> 0 || 1;
  return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
}

/** Index of the lane from node `a` to node `b`. @param {RoadNetwork} n @param {number} a @param {number} b */
const laneOf = (n, a, b) => n.lanes.findIndex((lane) => lane.from === a && lane.to === b);

/**
 * Traffic without spawning on the crossroads, with the given tram tracks.
 * @param {number[][]} tracks @param {number} [westMask]
 */
function crossing(tracks, westMask = 0) {
  const n = new RoadNetwork(crossroads(westMask), P.speeds);
  const traffic = new Traffic(n, { ...P, vehicles: 0 }, seeded(3));
  traffic.crossTracks(tracks, TRAM_WIDTH);
  return { n, traffic };
}

/**
 * A car placed by hand on a lane.
 * @param {Traffic} traffic @param {number} lane @param {number} s
 * @param {Partial<import('../../src/hd2d/traffic.js').Vehicle>} [more]
 */
function car(traffic, lane, s, more = {}) {
  /** @type {import('../../src/hd2d/traffic.js').Vehicle} */
  const v = {
    id: traffic.nextId++,
    bike: false,
    lane,
    s,
    v: 0,
    next: -1,
    desired: 10,
    length: P.carLength,
    width: P.carWidth,
    variant: 0,
    x: 0,
    y: 0,
    h: 0,
    reserved: -1,
    previous: -1,
    ...more,
  };
  traffic.place(v);
  traffic.vehicles.push(v);
  return v;
}

/** Run the traffic for `seconds`, the bus far away. @param {Traffic} traffic @param {number} seconds */
function run(traffic, seconds, every = () => {}) {
  for (let k = 0; k < seconds * 20; k++) {
    every();
    traffic.update(0.05, [{ x: 200, y: 0 }], []);
  }
}

/** Front of a vehicle along its lane. @param {import('../../src/hd2d/traffic.js').Vehicle} v */
const front = (v) => v.s + v.length / 2;
/** Rear of a vehicle along its lane. @param {import('../../src/hd2d/traffic.js').Vehicle} v */
const rear = (v) => v.s - v.length / 2;

/**
 * Two junctions 10 m apart, node 1 at (100, 0) m and node 2 at (110, 0) m, a road from the west (node 0)
 * leading to them, and tram tracks across it: by default one on the short road between them.
 * @param {number[]} [at] x of the tracks (m)
 */
function twoJunctions(at = [104]) {
  /** @type {import('../../src/common/types.js').RoadsData} */
  const roads = {
    attribution: '',
    classes: CLASSES,
    flags: FLAGS,
    nodes: [0, 0, 1000, 0, 1100, 0, 1000, 500, 1100, 500, 2000, 0],
    edges: [
      [0, 1, 1, 60, 0, 0, 0, 0, 1000, 0],
      [1, 2, 1, 60, 0, 0, 1000, 0, 1100, 0],
      [1, 3, 1, 60, 0, 0, 1000, 0, 1000, 500],
      [2, 4, 1, 60, 0, 0, 1100, 0, 1100, 500],
      [2, 5, 1, 60, 0, 0, 1100, 0, 2000, 0],
    ],
  };
  const n = new RoadNetwork(roads, P.speeds);
  const traffic = new Traffic(n, { ...P, vehicles: 0 }, seeded(3));
  traffic.crossTracks(
    at.map((x) =>
      track([
        [x, -50],
        [x, 50],
      ]),
    ),
    TRAM_WIDTH,
  );
  return { n, traffic };
}

describe('crossingZones', () => {
  it('finds where a lane crosses a track, as wide as a tram and a car on either side of its axis', () => {
    const { n, traffic } = crossing([
      track([
        [100, -50],
        [100, 50],
      ]),
    ]);
    const zones = traffic.trackZones[laneOf(n, 0, 1)];
    expect(zones.length).toBe(2);
    expect(zones[0]).toBeCloseTo(100 - REACH, 0);
    expect(zones[1]).toBeCloseTo(100 + REACH, 0);
    // the other lanes do not meet the track
    expect(traffic.trackZones[laneOf(n, 1, 3)]).toEqual([]);
  });

  it('makes one stretch of a double track, a car cannot wait between its two tracks', () => {
    const { n, traffic } = crossing([
      track([
        [98, -50],
        [98, 50],
      ]),
      track([
        [102, -50],
        [102, 50],
      ]),
    ]);
    const zones = traffic.trackZones[laneOf(n, 0, 1)];
    expect(zones.length).toBe(2);
    expect(zones[0]).toBeCloseTo(98 - REACH, 0);
    expect(zones[1]).toBeCloseTo(102 + REACH, 0);
  });

  it('leaves out a track along the road, a track on a bridge and a road on a bridge', () => {
    const along = crossing([
      track([
        [20, 1],
        [180, 1],
      ]),
    ]);
    expect(along.traffic.trackZones.every((zones) => zones.length === 0)).toBe(true);
    const bridgeTrack = crossing([
      track(
        [
          [100, -50],
          [100, 50],
        ],
        1,
      ),
    ]);
    expect(bridgeTrack.traffic.trackZones.every((zones) => zones.length === 0)).toBe(true);
    const roadBridge = crossing(
      [
        track([
          [100, -50],
          [100, 50],
        ]),
      ],
      1 << FLAGS.indexOf('bridge'),
    );
    expect(roadBridge.traffic.trackZones[laneOf(roadBridge.n, 0, 1)]).toEqual([]);
  });

  it('reads the lanes at the offset where the cars drive', () => {
    const n = new RoadNetwork(crossroads(), P.speeds);
    // a short track just right of the west road: only the lane driven on its right meets it
    const tracks = [Float64Array.from([100, -1.5 - REACH / 2, 100, -1.5 - REACH * 2])];
    const zones = crossingZones(n.lanes, tracks, () => 1.5, {
      reach: REACH,
      sample: 1,
      crossAngle: 30,
      merge: 6,
    });
    expect(zones[laneOf(n, 0, 1)].length).toBe(2);
    expect(zones[laneOf(n, 1, 0)]).toEqual([]);
  });
});

describe('mergeZones', () => {
  it('joins the stretches that overlap or are closer than the gap', () => {
    expect(mergeZones([0, 2, 1, 3, 5, 6, 20, 25], 4)).toEqual([0, 6, 20, 25]);
    expect(mergeZones([], 4)).toEqual([]);
  });
});

describe('holdBeforeTracks', () => {
  const p = { minGap: 2, trackClearMargin: 0.5, maxBraking: 8 };

  it('holds a car before the tracks when it would stop on them', () => {
    // the tracks 10 to 18 m ahead, a stopped car 20 m ahead: no room for a 4.3 m car beyond them
    expect(holdBeforeTracks([10, 18], 20, 0, 4.3, 0, p)).toBe(10);
    // standing at their start, it keeps waiting there
    expect(holdBeforeTracks([0, 8], 10, 0, 4.3, 0, p)).toBe(0);
  });

  it('lets it go with the room to clear them, a free road, a leader driving away, or a stop before them', () => {
    // a leader at 8 m/s goes on for at least 4 m even braking its hardest
    expect(holdBeforeTracks([10, 18], 22, 8, 4.3, 0, p)).toBe(Infinity);
    expect(holdBeforeTracks([10, 18], 22, 2, 4.3, 0, p)).toBe(10);
    expect(holdBeforeTracks([10, 18], 30, 0, 4.3, 0, p)).toBe(Infinity);
    expect(holdBeforeTracks([10, 18], Infinity, 0, 4.3, 0, p)).toBe(Infinity);
    expect(holdBeforeTracks([10, 18], 8, 0, 4.3, 0, p)).toBe(Infinity);
  });

  it('never holds a car already on the tracks or too fast to stop before them', () => {
    expect(holdBeforeTracks([-1, 6], 8, 0, 4.3, 0, p)).toBe(Infinity);
    expect(holdBeforeTracks([4, 12], 14, 0, 4.3, 12, p)).toBe(Infinity);
  });

  it('looks at the next tracks when it clears the first ones', () => {
    expect(holdBeforeTracks([5, 9, 30, 38], 40, 0, 4.3, 0, p)).toBe(30);
  });
});

describe('Traffic at the tram crossings', () => {
  const across = [
    track([
      [100, -50],
      [100, 50],
    ]),
  ];

  it('never stops a car of a queue on the tracks: it waits before them', () => {
    const { n, traffic } = crossing(across);
    const lane = laneOf(n, 0, 1);
    // a stopped car just beyond the tracks, no room for another one between them
    car(traffic, lane, 100 + REACH + P.carLength, { desired: 0 });
    const follower = car(traffic, lane, 40, { v: 10 });
    run(traffic, 20);
    expect(follower.v).toBeLessThan(0.1);
    expect(front(follower)).toBeLessThan(100 - REACH);
  });

  it('crosses the tracks when there is room to wait beyond them', () => {
    const { n, traffic } = crossing(across);
    const lane = laneOf(n, 0, 1);
    car(traffic, lane, 130, { desired: 0 });
    const follower = car(traffic, lane, 40, { v: 10 });
    run(traffic, 20);
    expect(follower.v).toBeLessThan(0.1);
    expect(rear(follower)).toBeGreaterThan(100 + REACH);
  });

  it('follows the cars on a road along the tracks as usual', () => {
    const { n, traffic } = crossing([
      track([
        [20, 1],
        [180, 1],
      ]),
    ]);
    const lane = laneOf(n, 0, 1);
    const leader = car(traffic, lane, 100 + REACH + P.carLength, { desired: 0 });
    const follower = car(traffic, lane, 40, { v: 10 });
    run(traffic, 20);
    expect(rear(leader) - front(follower)).toBeLessThan(P.minGap + 1);
  });

  it('gets its turn at a junction just beyond the tracks before it drives on to them', () => {
    // the tracks 5 m before the junction: no room to wait between them and the junction
    const { n, traffic } = crossing([
      track([
        [195, -50],
        [195, 50],
      ]),
    ]);
    const west = laneOf(n, 0, 1);
    const turning = car(traffic, west, 150, { v: 10, next: laneOf(n, 1, 2) });
    // another vehicle crosses the junction meanwhile
    const holdJunction = () => traffic.reservations.set(1, { owner: 999, since: traffic.time });
    run(traffic, 15, holdJunction);
    expect(turning.lane).toBe(west);
    expect(turning.v).toBeLessThan(0.1);
    expect(front(turning)).toBeLessThan(195 - REACH);
    expect(turning.reserved).toBe(-1);
    // the junction free, it crosses the tracks and the junction
    run(traffic, 10);
    expect(turning.lane).toBe(laneOf(n, 1, 2));
  });

  it('does not keep the junction beyond the tracks while it waits before them', () => {
    const { n, traffic } = crossing([
      track([
        [195, -50],
        [195, 50],
      ]),
    ]);
    const north = laneOf(n, 1, 2);
    // the north road is full just after the junction
    car(traffic, north, P.carLength / 2 + 0.5, { desired: 0 });
    const waiting = car(traffic, laneOf(n, 0, 1), 150, { v: 10, next: north });
    run(traffic, 15);
    expect(front(waiting)).toBeLessThan(195 - REACH);
    expect(traffic.reservations.has(1)).toBe(false);
  });

  it('holds a bike before the tracks too', () => {
    const { n, traffic } = crossing(across);
    const lane = laneOf(n, 0, 1);
    car(traffic, lane, 100 + REACH + 2, { desired: 0, bike: true, length: P.bikeLength, width: P.bikeWidth });
    const bike = car(traffic, lane, 40, {
      v: 4,
      desired: 4,
      bike: true,
      length: P.bikeLength,
      width: P.bikeWidth,
    });
    run(traffic, 30);
    expect(front(bike)).toBeLessThan(100 - REACH);
  });

  it('waits before the tracks of a short road into a junction while another vehicle crosses that junction', () => {
    const { n, traffic } = twoJunctions();
    const west = laneOf(n, 0, 1),
      short = laneOf(n, 1, 2);
    const v = car(traffic, west, 60, { v: 10, next: short });
    const holdJunction = () => traffic.reservations.set(2, { owner: 999, since: traffic.time });
    run(traffic, 15, holdJunction);
    expect(v.v).toBeLessThan(0.1);
    const along = v.lane === west ? front(v) : 100 + front(v);
    expect(along).toBeLessThan(104 - REACH);
    // the other vehicle gone, the junction is free again
    traffic.reservations.delete(2);
    run(traffic, 10);
    expect([west, short]).not.toContain(v.lane);
  });

  it('sees a red light at the end of a short road full of tracks before driving on to them', () => {
    const { n, traffic } = twoJunctions();
    const west = laneOf(n, 0, 1),
      short = laneOf(n, 1, 2);
    let light = /** @type {import('../../src/hd2d/signals.js').Light} */ ('red');
    // a light with its stop line a metre before node 2
    traffic.signals = /** @type {import('../../src/hd2d/signals.js').SignalMap} */ (
      /** @type {unknown} */ ({
        approaches: new Map([[short, { group: 0, phase: 0, stopLine: 1 }]]),
        light: () => light,
      })
    );
    const v = car(traffic, west, 60, { v: 10, next: short });
    run(traffic, 15);
    expect(v.v).toBeLessThan(0.1);
    const along = v.lane === west ? front(v) : 100 + front(v);
    expect(along).toBeLessThan(104 - REACH);
    light = 'green';
    run(traffic, 10);
    expect([west, short]).not.toContain(v.lane);
  });

  it('drives on to clear the tracks when the light turns red with the car on them', () => {
    const { n, traffic } = crossing([
      track([
        [193, -50],
        [193, 50],
      ]),
    ]);
    const west = laneOf(n, 0, 1);
    let light = /** @type {import('../../src/hd2d/signals.js').Light} */ ('green');
    // a light with its stop line a metre before the junction, the tracks 7 m before it
    traffic.signals = /** @type {import('../../src/hd2d/signals.js').SignalMap} */ (
      /** @type {unknown} */ ({
        approaches: new Map([[west, { group: 0, phase: 0, stopLine: 1 }]]),
        light: () => light,
      })
    );
    const v = car(traffic, west, 150, { v: 10, next: laneOf(n, 1, 3) });
    run(traffic, 10, () => {
      if (v.lane === west && front(v) > 192) light = 'red';
    });
    expect(light).toBe('red');
    expect(v.lane).toBe(laneOf(n, 1, 3));
  });

  it('still stops at a red light before the tracks it has not reached', () => {
    const { n, traffic } = crossing([
      track([
        [193, -50],
        [193, 50],
      ]),
    ]);
    const west = laneOf(n, 0, 1);
    traffic.signals = /** @type {import('../../src/hd2d/signals.js').SignalMap} */ (
      /** @type {unknown} */ ({
        approaches: new Map([[west, { group: 0, phase: 0, stopLine: 1 }]]),
        light: () => 'red',
      })
    );
    const v = car(traffic, west, 150, { v: 10, next: laneOf(n, 1, 3) });
    run(traffic, 10);
    expect(v.lane).toBe(west);
    expect(front(v)).toBeLessThan(193 - REACH);
  });

  it('asks for its turn early enough to stop before the tracks at full speed', () => {
    const { n, traffic } = crossing([
      track([
        [195, -50],
        [195, 50],
      ]),
    ]);
    const west = laneOf(n, 0, 1);
    const fast = car(traffic, west, 60, { v: 16, desired: 16, next: laneOf(n, 1, 3) });
    run(traffic, 15, () => traffic.reservations.set(1, { owner: 999, since: traffic.time }));
    expect(fast.lane).toBe(west);
    expect(fast.v).toBeLessThan(0.1);
    expect(front(fast)).toBeLessThan(195 - REACH);
  });

  it('crosses in one go two tracks too close to wait between them, on either side of a junction', () => {
    const { n, traffic } = twoJunctions([95, 104]);
    const west = laneOf(n, 0, 1),
      short = laneOf(n, 1, 2);
    let light = /** @type {import('../../src/hd2d/signals.js').Light} */ ('green');
    traffic.signals = /** @type {import('../../src/hd2d/signals.js').SignalMap} */ (
      /** @type {unknown} */ ({
        approaches: new Map([[short, { group: 0, phase: 0, stopLine: 1 }]]),
        light: () => light,
      })
    );
    // slow enough to stop between the two tracks, its rear still on the first one
    const v = car(traffic, west, 60, { v: 3, desired: 3, next: short });
    run(traffic, 25, () => {
      if (v.lane === west && front(v) > 95 + REACH) light = 'red';
    });
    expect(light).toBe('red');
    expect([west, short]).not.toContain(v.lane);
  });

  it('sees a queue beyond the next short road before driving on to its tracks', () => {
    const { n, traffic } = twoJunctions();
    const west = laneOf(n, 0, 1),
      short = laneOf(n, 1, 2);
    // a stopped car just after the second junction on each way out of it
    for (const to of [4, 5]) car(traffic, laneOf(n, 2, to), P.carLength / 2 + 0.5, { desired: 0 });
    const v = car(traffic, west, 60, { v: 10, next: short });
    run(traffic, 15);
    expect(v.v).toBeLessThan(0.1);
    const along = v.lane === west ? front(v) : 100 + front(v);
    expect(along).toBeLessThan(104 - REACH);
  });

  it('never makes a car appear on the tracks or too close to stop before them', () => {
    const { n } = crossing([]);
    const traffic = new Traffic(n, P, seeded(5));
    traffic.crossTracks(
      [10, 100, 190].map((x) =>
        track([
          [x, -50],
          [x, 50],
        ]),
      ),
      TRAM_WIDTH,
    );
    let seen = 0;
    for (let k = 0; k < 300; k++) {
      traffic.vehicles = [];
      traffic.spawn([{ x: 100, y: 0 }], 0);
      for (const v of traffic.vehicles) {
        seen++;
        const zones = traffic.trackZones[v.lane];
        for (let q = 0; q < zones.length; q += 2)
          expect(rear(v) >= zones[q + 1] || front(v) + (v.v * v.v) / (2 * P.braking) <= zones[q]).toBe(true);
      }
    }
    expect(seen).toBeGreaterThan(300);
  });
});

describe('clearsTracks', () => {
  const p = { minGap: 2, trackClearMargin: 0.5, maxBraking: 8 };

  it('drives through a red light to clear the tracks it is on or can no longer stop before', () => {
    // the front 2 m on the tracks, the line 4 m past them: no room for a 4.3 m car
    expect(clearsTracks([-2, 6], 10, 4.3, 3, p)).toBe(true);
    // its rear still on them
    expect(clearsTracks([-6, -1], 2, 4.3, 0, p)).toBe(true);
    // 3 m before them at 10 m/s: 6.25 m to stop
    expect(clearsTracks([3, 9], 12, 4.3, 10, p)).toBe(true);
  });

  it('stops at the light when it can stop before the tracks, has room beyond them, or has left them', () => {
    expect(clearsTracks([3, 9], 12, 4.3, 2, p)).toBe(false);
    expect(clearsTracks([0, 6], 9, 4.3, 0, p)).toBe(false);
    expect(clearsTracks([-2, 6], 11, 4.3, 3, p)).toBe(false);
    expect(clearsTracks([-9, -5], 2, 4.3, 3, p)).toBe(false);
    expect(clearsTracks([], 2, 4.3, 3, p)).toBe(false);
    // the line before the tracks
    expect(clearsTracks([3, 9], 2, 4.3, 10, p)).toBe(false);
  });
});

describe('routeCrossingZones', () => {
  const settings = { reach: 3, sample: 1, crossAngle: 30, merge: 16 };
  const across = Float64Array.from([100, -50, 100, 50]);

  /**
   * A route of `n` points `step` m apart in s, drawn along x with the given spacing.
   * @param {number} n @param {number} step @param {number} spacing
   */
  const route = (n, step, spacing) => ({
    n,
    step,
    x: Float64Array.from({ length: n }, (_, i) => i * spacing),
    y: new Float64Array(n),
  });

  it('finds the crossings along the driven line and gives them in distances along the route', () => {
    const [start, end] = routeCrossingZones(route(101, 2, 2), [across], () => true, settings);
    // within a sample of 3 m on either side of the track
    expect(Math.abs(start - 97)).toBeLessThanOrEqual(1);
    expect(Math.abs(end - 103)).toBeLessThanOrEqual(1);
    // drawn points 1.5 m apart, still 2 m apart along the route: the track at x = 100 is at s = 133 m
    const [shifted] = routeCrossingZones(route(101, 2, 1.5), [across], () => true, settings);
    expect(Math.abs(shifted - (97 / 1.5) * 2)).toBeLessThanOrEqual(1.5);
  });

  it('leaves out the points on a bridge deck', () => {
    const deck = (/** @type {number} */ i) => i < 45 || i > 55;
    expect(routeCrossingZones(route(101, 2, 2), [across], deck, settings)).toEqual([]);
  });
});
