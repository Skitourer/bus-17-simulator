// @ts-check
import { describe, expect, it } from 'vitest';
import { RouteFinder, headingAlong } from '../../src/hd2d/routeFinder.js';
import { RoadNetwork } from '../../src/hd2d/traffic.js';
import { SETTINGS as S } from './fixtures.js';

const SIZES = { laneWidth: 3, bodyWidth: 1.8, kerbMargin: 0.3 };
const P = {
  ...S.arcade.route,
  reach: 40,
  offRoadCost: 0.3,
  uTurnCost: 20,
  step: 2,
  ahead: 100,
  smoothing: 0,
};
const EAST = 0,
  NORTH = Math.PI / 2,
  WEST = Math.PI;

/**
 * A block of streets 200 m by 100 m, in dm: the south side (0 to 1) one way to the east, the others two-way; a street
 * apart (4 to 5) that leads nowhere.
 *
 *     3 ------ 2
 *     |        |
 *     0 -----> 1 ------ 6
 */
const roads = {
  flags: ['oneway', 'oneway_reverse', 'roundabout', 'tunnel', 'bridge'],
  classes: ['primary', 'secondary', 'minor', 'busway', 'service'],
  signals: [],
  edges: [
    [0, 1, 2, 60, 0, 1, 0, 0, 2000, 0],
    [1, 2, 2, 60, 0, 0, 2000, 0, 2000, 1000],
    [2, 3, 2, 60, 0, 0, 2000, 1000, 0, 1000],
    [3, 0, 2, 60, 0, 0, 0, 1000, 0, 0],
    [4, 5, 2, 60, 0, 0, 0, 9000, 2000, 9000],
    [1, 6, 2, 60, 0, 0, 2000, 0, 4000, 0],
  ],
};
const network = new RoadNetwork(
  /** @type {import('../../src/common/types.js').RoadsData} */ (/** @type {unknown} */ (roads)),
  S.traffic.speeds,
);

/** The way to a place, for a vehicle that comes heading `h`. @param {number} x @param {number} y @param {number} h */
const wayTo = (x, y, h, change = {}) => new RouteFinder(network, { x, y, h }, { ...P, ...change }, SIZES);

describe('RouteFinder', () => {
  it('goes along the street up to the place', () => {
    const finder = wayTo(150, 0, EAST);
    const from = finder.join(50, 0, EAST);
    expect(from?.distance).toBeCloseTo(100);
    const way = finder.wayAhead(/** @type {NonNullable<typeof from>} */ (from));
    expect(way.x[0]).toBeCloseTo(50);
    expect(way.x.at(-1)).toBeCloseTo(150);
    expect(way.left.at(-1)).toBe(0);
    // a one-way street of 6 m has two lanes: the right-hand one is 1.5 m right of its middle
    for (const y of way.y) expect(y).toBeCloseTo(-1.5);
  });

  it('goes round the block rather than against a one-way street', () => {
    const finder = wayTo(50, 0, EAST);
    const from = finder.join(150, 0, EAST);
    // on to the corner, north, west, south, then east up to the place
    expect(from?.distance).toBeCloseTo(50 + 100 + 200 + 100 + 50);
  });

  it('keeps the points where they are while the player drives', () => {
    const finder = wayTo(200, 90, NORTH);
    const at = (/** @type {number} */ x) =>
      finder.wayAhead(/** @type {{lane: number, along: number}} */ (finder.join(x, 0, EAST)));
    const before = at(120),
      after = at(125.3);
    const k = before.left.indexOf(after.left[0]);
    expect(k).toBeGreaterThan(0);
    expect(after.x[0]).toBeCloseTo(before.x[k]);
    // round the corner, on the right-hand side of the street that goes north
    expect(before.x.at(-1)).toBeCloseTo(201.5);
  });

  it('turns round where that is the shortest', () => {
    // the place is behind a car that heads west, on a two-way street
    const near = wayTo(150, 100, EAST);
    const back = near.join(140, 100, WEST);
    expect(network.lanes[back?.lane ?? -1]).toMatchObject({ from: 3, to: 2 });
    // on foot, any way will do
    expect(near.join(140, 100, null)?.distance).toBeCloseTo(10);
    // going on to the end of the street to turn round there costs the turn too
    const west = network.lanes.findIndex((lane) => lane.from === 2 && lane.to === 3);
    const speed = network.lanes[west].speed;
    expect(near.leftFrom({ lane: west, along: 60 })?.time).toBeCloseTo((140 + 150) / speed + P.uTurnCost);
  });

  it('starts on the nearest street, the walk to it included', () => {
    const from = wayTo(150, 0, EAST).join(50, -12, null);
    expect(from?.distance).toBeCloseTo(112);
  });

  it('draws no further than asked, and rounds the corners', () => {
    const finder = wayTo(200, 90, NORTH, { ahead: 30, smoothing: 3 });
    const way = finder.wayAhead(/** @type {{lane: number, along: number}} */ (finder.join(190, 0, EAST)));
    expect(way.left[0] - /** @type {number} */ (way.left.at(-1))).toBeLessThanOrEqual(30);
    const steps = way.x.slice(1).map((x, k) => Math.hypot(x - way.x[k], way.y[k + 1] - way.y[k]));
    expect(Math.max(...steps)).toBeLessThan(3.5);
  });

  it('tells which way to face, past the first points beside the player', () => {
    const way = { x: [0, 0, -30], y: [2, 10, 10], left: [48, 40, 10] };
    expect(headingAlong(way, 0, 0, 5)).toBeCloseTo(Math.PI / 2);
    expect(headingAlong(way, 0, 10, 15)).toBeCloseTo(Math.PI);
    // the end of the way when it is nearer than that
    expect(headingAlong(way, 0, 10, 100)).toBeCloseTo(Math.PI);
    expect(headingAlong({ x: [], y: [], left: [] }, 0, 0, 5)).toBeNull();
  });

  it('finds no way from a street apart, nor off the roads', () => {
    const finder = wayTo(150, 0, EAST);
    expect(finder.join(50, 900, EAST)).toBeNull();
    expect(finder.join(50, 400, null)).toBeNull();
    const nowhere = wayTo(1000, 5000, EAST);
    expect(nowhere.end).toBeNull();
    expect(nowhere.join(50, 0, EAST)).toBeNull();
    expect(nowhere.wayAhead({ lane: 0, along: 0 })).toEqual({ x: [], y: [], left: [] });
  });
});
