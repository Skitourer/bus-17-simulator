// @ts-check
import { describe, expect, it } from 'vitest';
import { Pedestrians, Walkways, crossingCentres } from '../../src/hd2d/pedestrians.js';
import { SETTINGS } from './fixtures.js';

const P = SETTINGS.pedestrians;
const SPEEDS = SETTINGS.traffic.speeds;

/**
 * Fictitious streets: west road from node 0 (0, 0) to node 1 (200, 0), 6 m wide, then east (node 3) and north
 * (node 2) roads; a busway without sidewalks. Coordinates in decimetres.
 * @returns {import('../../src/common/types.js').RoadsData}
 */
function streets() {
  return {
    attribution: '',
    classes: ['busway', 'minor', 'primary'],
    flags: ['oneway', 'oneway_reverse', 'roundabout', 'bridge', 'tunnel'],
    nodes: [0, 0, 2000, 0, 2000, 2000, 4000, 0],
    edges: [
      [0, 1, 1, 60, 0, 0, 0, 0, 2000, 0],
      [1, 2, 1, 60, 0, 0, 2000, 0, 2000, 2000],
      [1, 3, 2, 60, 0, 0, 2000, 0, 4000, 0],
      [0, 3, 0, 40, 0, 0, 0, 0, 4000, 0],
    ],
  };
}

/** @param {number} seed */
function seeded(seed) {
  let s = seed >>> 0 || 1;
  return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
}

const free = { vehicleComing: () => false, vehicleWaiting: () => false, blocked: () => false };

/**
 * One person placed by hand.
 * @param {Pedestrians} crowd @param {Partial<import('../../src/hd2d/pedestrians.js').Pedestrian>} more
 */
function walker(crowd, more) {
  /** @type {import('../../src/hd2d/pedestrians.js').Pedestrian} */
  const q = {
    id: crowd.nextId++,
    edge: 0,
    s: 10,
    dir: 1,
    side: 1,
    speed: 1.5,
    look: 0,
    state: 'walk',
    t: 0,
    waited: 0,
    lastCrossing: NaN,
    h: 0,
    walked: 0,
    moving: false,
    x: 0,
    y: 0,
    ...more,
  };
  crowd.place(q);
  crowd.people.push(q);
  return q;
}

/**
 * @param {Pedestrians} crowd @param {number} seconds
 * @param {import('../../src/hd2d/pedestrians.js').Surroundings} [around]
 */
function run(crowd, seconds, around = free) {
  for (let k = 0; k < seconds * 10; k++) crowd.update(0.1, [{ x: 200, y: 0 }], around);
}

describe('Walkways', () => {
  it('has the streets with sidewalks, not the bus ways', () => {
    const w = new Walkways(streets(), SPEEDS);
    expect(w.edges).toHaveLength(3);
    expect(w.atNode.get(1)).toEqual([0, 1, 2]);
    expect(w.near(100, 0, 10)).toContain(0);
  });

  it('has sidewalks in built-up areas only when the data tells them (#94)', () => {
    const data = streets();
    data.flags = [...data.flags, 'built_up'];
    // the west and north streets are in a village, the east road in the countryside
    data.edges[0][5] = 32;
    data.edges[1][5] = 32;
    const w = new Walkways(data, SPEEDS);
    expect(w.edges.map((edge) => edge.b)).toEqual([1, 2]);
  });

  it('leaves out the expressways (ADR 0019)', () => {
    const data = streets();
    data.flags = [...data.flags, 'expressway'];
    data.edges[2][5] = 32;
    const w = new Walkways(data, SPEEDS);
    expect(w.edges.map((edge) => edge.b)).toEqual([1, 2]);
  });

  it('puts each crossing on the nearest street', () => {
    const w = new Walkways(streets(), SPEEDS);
    w.addCrossings([120, 1, 200, 80, 900, 900], P.crossingReach);
    expect(w.edges[0].crossings).toEqual([120]);
    expect(w.edges[1].crossings[0]).toBeCloseTo(80);
  });
});

describe('Walkways.keepOffTracks', () => {
  // a tram track along the south sidewalk of the west street (3 m + 1.6 m south of its axis), crossing the
  // north street near the junction
  const along = [0, 0, 0, 0, 0, -46, 2000, -46];
  const across = [1, 2, 0, 0, 1900, 100, 2100, 100];
  const params = { trackClearance: 2, trackRun: 10, trackSample: 2.5 };

  it('marks the sidewalks that run along a track, not those crossing one (#191)', () => {
    const ways = new Walkways(streets(), SPEEDS);
    ways.keepOffTracks([along, across], P.sidewalkOffset, params);
    // west street, from (0, 0) eastwards: the right sidewalk is the south one
    expect(ways.free(0, 1)).toBe(false);
    expect(ways.free(0, -1)).toBe(true);
    expect(ways.free(1, 1)).toBe(true);
    expect(ways.free(1, -1)).toBe(true);
  });

  it('keeps people off those sidewalks: spawning, turning and crossing', () => {
    const ways = new Walkways(streets(), SPEEDS);
    ways.addCrossings([1000, 0], 10);
    ways.keepOffTracks([along], P.sidewalkOffset, params);
    const crowd = new Pedestrians(ways, { ...P, crossChance: 1 }, 4, seeded(3));
    crowd.update(0.1, [{ x: 100, y: 0 }], free);
    expect(crowd.people.length).toBeGreaterThan(0);
    expect(crowd.people.filter((q) => q.edge === 0 && q.side === 1)).toEqual([]);
    // on the north sidewalk, passing the crossing: no crossing towards the track
    const q = walker(crowd, { edge: 0, s: 999, side: -1, dir: 1 });
    crowd.step(q, 1, free);
    expect(q.state).toBe('walk');
    // coming down the north street to the junction, the east street fully on tracks: into the west street,
    // on its north sidewalk although the south one is nearer
    ways.edges[2].onTrack = [true, true];
    const r = walker(crowd, { edge: 1, s: -0.1, side: -1, dir: -1 });
    crowd.turn(r);
    expect(r.edge).toBe(0);
    expect(r.side).toBe(-1);
  });
});

describe('crossingCentres', () => {
  it('groups the stripes of a crossing and moves them to the world frame', () => {
    /** @param {number} x @param {number} y */
    const square = (x, y) => [x, y, x + 5, y, x + 5, y + 30, x, y + 30];
    const tiles = new Map([['1_0', { crossings: [square(0, 0), square(10, 0), square(500, 500)] }]]);
    const centres = crossingCentres(tiles, { x0: -100, y0: 50, size: 500 }, P.crossingGather);
    expect(centres).toHaveLength(4);
    expect(centres[0]).toBeCloseTo(400 + 0.75);
    expect(centres[1]).toBeCloseTo(50 + 1.5);
  });
});

describe('Pedestrians', () => {
  it('walks along the right sidewalk, away from the carriageway', () => {
    const w = new Walkways(streets(), SPEEDS);
    const crowd = new Pedestrians(w, { ...P, count: 0 }, 4, seeded(1));
    const q = walker(crowd, {});
    run(crowd, 10);
    expect(q.s).toBeCloseTo(10 + 15);
    expect(q.y).toBeCloseTo(-(3 + P.sidewalkOffset));
  });

  it('turns into another street at a junction', () => {
    const w = new Walkways(streets(), SPEEDS);
    const crowd = new Pedestrians(w, { ...P, count: 0 }, 4, seeded(2));
    const q = walker(crowd, { s: 195 });
    run(crowd, 5);
    expect(q.edge).not.toBe(0);
  });

  it('turns back only at a dead end', () => {
    const w = new Walkways(streets(), SPEEDS);
    const crowd = new Pedestrians(w, { ...P, count: 0 }, 4, seeded(6));
    const q = walker(crowd, { edge: 2, s: 198 });
    run(crowd, 3);
    expect(q.edge).toBe(2);
    expect(q.dir).toBe(-1);
  });

  it('waits for the vehicles at a crossing, then crosses to the other sidewalk', () => {
    const w = new Walkways(streets(), SPEEDS);
    w.addCrossings([100, 0], P.crossingReach);
    const crowd = new Pedestrians(w, { ...P, count: 0, crossChance: 1 }, 4, seeded(3));
    const q = walker(crowd, { s: 95 });
    let coming = true;
    const around = { vehicleComing: () => coming, vehicleWaiting: () => false, blocked: () => false };
    run(crowd, 5, around);
    expect(q.state).toBe('wait');
    expect(q.s).toBe(100);
    expect(crowd.obstacles()).toEqual([]);
    coming = false;
    run(crowd, 2, around);
    expect(q.state).toBe('cross');
    expect(crowd.obstacles()).toHaveLength(1);
    run(crowd, 10, around);
    expect(q.state).toBe('walk');
    expect(q.side).toBe(-1);
    expect(q.y).toBeGreaterThan(0);
  });

  it('gets impatient: after a while only waits for the vehicles very close', () => {
    const w = new Walkways(streets(), SPEEDS);
    w.addCrossings([100, 0], P.crossingReach);
    const crowd = new Pedestrians(w, { ...P, count: 0, crossChance: 1 }, 4, seeded(8));
    const q = walker(crowd, { s: 99 });
    /** @type {boolean[]} */
    const asked = [];
    const around = {
      vehicleComing: (
        /** @type {number} */ _x,
        /** @type {number} */ _y,
        /** @type {boolean} */ impatient,
      ) => {
        asked.push(impatient);
        return !impatient;
      },
      vehicleWaiting: () => false,
      blocked: () => false,
    };
    run(crowd, P.patience + 2, around);
    expect(asked[0]).toBe(false);
    expect(q.state).not.toBe('wait');
  });

  it('lets the waiting vehicles go between groups of people crossing', () => {
    const w = new Walkways(streets(), SPEEDS);
    w.addCrossings([100, 0], P.crossingReach);
    const crowd = new Pedestrians(w, { ...P, count: 0, crossChance: 1 }, 4, seeded(7));
    const around = { vehicleComing: () => false, vehicleWaiting: () => true, blocked: () => false };
    const first = walker(crowd, { s: 99 });
    const friend = walker(crowd, { s: 99.5 });
    run(crowd, 1, around);
    // people arriving together cross together
    expect(first.state).toBe('cross');
    expect(friend.state).toBe('cross');
    run(crowd, P.crossingGroup, around);
    const late = walker(crowd, { s: 99, dir: 1 });
    run(crowd, 1, around);
    expect(late.state).toBe('wait');
    run(crowd, P.crossingRest, around);
    expect(late.state).not.toBe('wait');
  });

  it('stops before an obstacle on the sidewalk', () => {
    const w = new Walkways(streets(), SPEEDS);
    const crowd = new Pedestrians(w, { ...P, count: 0 }, 4, seeded(4));
    const q = walker(crowd, {});
    run(crowd, 3, { vehicleComing: () => false, vehicleWaiting: () => false, blocked: () => true });
    expect(q.s).toBe(10);
  });

  it('fills the sidewalks around the bus and empties them when it leaves', () => {
    const w = new Walkways(streets(), SPEEDS);
    const crowd = new Pedestrians(w, { ...P, count: 8, density: 100 }, 4, seeded(5));
    for (let k = 0; k < 5; k++) crowd.update(0.1, [{ x: 200, y: 0 }], free);
    expect(crowd.people.length).toBe(8);
    for (const q of crowd.people) expect(Math.hypot(q.x - 200, q.y)).toBeLessThanOrEqual(P.despawnRadius);
    crowd.update(0.1, [{ x: 9000, y: 9000 }], free);
    expect(crowd.people).toEqual([]);
  });

  it('keeps the people near any of the players, and counts each street once (#51)', () => {
    const w = new Walkways(streets(), SPEEDS);
    const crowd = new Pedestrians(w, { ...P, count: 8, density: 100 }, 4, seeded(5));
    const here = { x: 200, y: 0 },
      away = { x: 9000, y: 9000 };
    for (let k = 0; k < 5; k++) crowd.update(0.1, [away, here], free);
    expect(crowd.people.length).toBe(8);
    const ids = crowd.people.map((q) => q.id);
    crowd.update(0.1, [here, away], free);
    expect(crowd.people.map((q) => q.id)).toEqual(ids);
    const counter = new Pedestrians(w, { ...P, count: 100, density: 10 }, 4, seeded(5));
    expect(counter.wanted([here, here, away])).toBe(counter.wanted([here]));
  });

  it('wants density people per km of street with sidewalks near the bus, at most count (#94)', () => {
    const w = new Walkways(streets(), SPEEDS);
    // the three streets with sidewalks: 0.6 km
    expect(
      new Pedestrians(w, { ...P, count: 100, density: 10 }, 4, seeded(5)).wanted([{ x: 200, y: 0 }]),
    ).toBe(6);
    expect(new Pedestrians(w, { ...P, count: 4, density: 10 }, 4, seeded(5)).wanted([{ x: 200, y: 0 }])).toBe(
      4,
    );
    expect(
      new Pedestrians(w, { ...P, count: 100, density: 10 }, 4, seeded(5)).wanted([{ x: 9000, y: 0 }]),
    ).toBe(0);
  });
});

describe('Walkways.sidewalkSpots (#205)', () => {
  it('gives points of both sidewalks within reach, beyond the carriageway', () => {
    const ways = new Walkways(streets(), SPEEDS);
    const spots = ways.sidewalkSpots(100, 10, 20, 5, 1);
    expect(spots.length).toBeGreaterThan(0);
    for (const spot of spots) {
      expect(Math.hypot(spot.x - 100, spot.y - 10)).toBeLessThanOrEqual(20);
      // the west road is 6 m wide: its sidewalks run 4 m from its centre line
      expect(Math.abs(spot.y)).toBeCloseTo(4);
    }
    expect(spots.some((spot) => spot.y > 0)).toBe(true);
    expect(spots.some((spot) => spot.y < 0)).toBe(true);
  });

  it('gives none far from every street', () => {
    expect(new Walkways(streets(), SPEEDS).sidewalkSpots(100, 500, 20, 5, 1)).toEqual([]);
  });
});

describe('sidewalks behind parked cars (#80)', () => {
  /** @param {import('../../src/common/types.js').RoadsData} roads @param {number[]} walk */
  const withCars = (roads, walk) => {
    const w = new Walkways(roads, SPEEDS);
    w.behindParkedCars(walk);
    return w;
  };

  it('moves the people beside the cars only, not all along the street', () => {
    // cars from 50 to 60 m on the right of the west road, 6 m wide; road 3 has no sidewalk
    const w = withCars(streets(), [0, 1, 500, 600, 40, 3, 1, 0, 100, 40]);
    expect(w.lateral(0, 1, 1.6, 55)).toBeCloseTo(3 + 4);
    expect(w.lateral(0, 1, 1.6, 49)).toBeCloseTo(3 + 3);
    for (const s of [0, 47, 63, 200]) expect(w.lateral(0, 1, 1.6, s)).toBeCloseTo(3 + 1.6);
    expect(w.lateral(0, -1, 1.6, 55)).toBeCloseTo(3 + 1.6);
    const reached = w.sidewalkSpots(55, 0, 20, 5, 1.6).map((spot) => Math.abs(spot.y));
    expect(Math.max(...reached)).toBeCloseTo(7);
  });

  it.each([
    ['in the same direction', [1, 2, 1, 60, 0, 0, 1000, 0, 2000, 0], 1],
    ['the other way round', [2, 1, 1, 60, 0, 0, 2000, 0, 1000, 0], -1],
  ])('nobody jumps sideways where the street goes on %s', (_, second, side) => {
    const roads = streets();
    roads.nodes = [0, 0, 1000, 0, 2000, 0];
    roads.edges = [[0, 1, 1, 60, 0, 0, 0, 0, 1000, 0], second];
    // the cars end 1 m before the node
    const crowd = new Pedestrians(withCars(roads, [0, 1, 900, 990, 40]), P, 4, seeded(3));
    const q = walker(crowd, { s: 80, side: 1 });
    let farthest = 0;
    for (let k = 0; k < 400; k++) {
      const { x, y } = q;
      crowd.step(q, 0.05, free);
      expect(Math.hypot(q.x - x, q.y - y)).toBeLessThan(1.5 * 0.05 * 1.5);
      farthest = Math.max(farthest, -q.y);
    }
    expect(farthest).toBeCloseTo(7);
    expect(q.edge).toBe(1);
    expect(q.side).toBe(side);
    expect(q.y).toBeCloseTo(-4.6);
  });

  it('faces the way it goes, its legs in pace with the ground, and stands at the kerb', () => {
    const crowd = new Pedestrians(new Walkways(streets(), SPEEDS), P, 4, seeded(3));
    const q = walker(crowd, { s: 20, dir: -1, side: 1 });
    crowd.follow(q, 0.1, free);
    expect(q.moving).toBe(true);
    expect(Math.abs(q.h)).toBeCloseTo(Math.PI);
    expect(q.walked).toBeCloseTo(q.speed * 0.1);
    q.state = 'wait';
    crowd.follow(q, 0.1, { ...free, vehicleComing: () => true });
    expect(q.moving).toBe(false);
  });
});
