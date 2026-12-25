// @ts-check
import { describe, expect, it } from 'vitest';
import { gatePassage } from '../../src/hd2d/gate.js';
import { inOpening, landmarkWalls } from '../../src/hd2d/landmarkWalls.js';
import { FootprintIndex, footprintOf } from '../../src/hd2d/world.js';

/** @typedef {import('../../src/hd2d/landmarks.js').LandmarksData} LandmarksData */

/** A rectangle. @param {number} x0 @param {number} y0 @param {number} x1 @param {number} y1 */
const rect = (x0, y0, x1, y1) => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];

const NO_ROADS = { edges: [] };
/** shape of the walls and of the pylons (m) */
const SHAPE = { wallThickness: 2, pylonFoot: 1.8 };
/** half width of a pedestrian (m) */
const WALKER = 0.3;

/** Landmarks with only the given ones. @param {Partial<LandmarksData>} some @returns {LandmarksData} */
const landmarks = (some) => ({ cable_car: { stations: [], pylons: [] }, towers: [], walls: [], ...some });

/**
 * The collision index the game builds from landmarks.
 * @param {Partial<LandmarksData>} some @param {{edges: number[][]}} [roads]
 */
function indexOf(some, roads = NO_ROADS) {
  const walls = landmarkWalls(landmarks(some), roads, SHAPE);
  return new FootprintIndex(
    walls.map(({ ring, openings }) => ({ ...footprintOf(ring), openings })),
    [],
  );
}

/** @type {import('../../src/hd2d/gate.js').GateData} a gate whose passage runs along y, 4 m wide */
const GATE = {
  name: 'Gate',
  ring: rect(0, 0, 12, 10),
  facade: 0,
  height: 12,
  top: 18,
  arch: [4, 5],
  roof: 'hipped',
  cover: 'tile',
  band: 0.5,
  pediment: 0,
  great_arch: null,
  features: ['side_doors'],
};

/** @param {number[][]} ring @param {string} [style] @returns {import('../../src/hd2d/monuments.js').Monument} */
const monument = (ring, style = 'stone') => ({
  style,
  ring,
  height: 8,
  roof: 'flat',
  rise: 0,
  cover: 'flat',
  spire: 0,
});

describe('landmarkWalls (#324)', () => {
  it('stops a bus and a pedestrian at a monument like at a building', () => {
    const index = indexOf({ monuments: [monument(rect(0, 0, 20, 20))] });
    expect(index.hit(10, 10)).toBe(true);
    expect(index.hitWithin(-0.2, 10, WALKER)).toBe(true);
    // the bus keeps the 1 m tolerance it has with every building
    expect(index.hit(0.5, 10)).toBe(false);
    expect(index.hit(-2, 10)).toBe(false);
    expect(index.hitWithin(-2, 10, WALKER)).toBe(false);
  });

  it('leaves the passage of a gate open between two solid piers', () => {
    const index = indexOf({ gates: [GATE] });
    for (const y of [-1, 0, 5, 10, 11]) {
      expect(index.hit(6, y)).toBe(false);
      expect(index.hitWithin(6, y, WALKER)).toBe(false);
      expect(index.hitWithin(7.6, y, WALKER)).toBe(false);
    }
    // the edge of the passage stops the shoulders of the pedestrian
    expect(index.hitWithin(7.8, 5, WALKER)).toBe(true);
    for (const x of [2, 10]) {
      expect(index.hit(x, 5)).toBe(true);
      expect(index.hitWithin(x, 5, WALKER)).toBe(true);
    }
  });

  it('runs the passage through the arched faces, whichever side they are on', () => {
    const [ax, ay, bx, by, half] = gatePassage({ ...GATE, facade: 1 });
    expect(half).toBe(2);
    expect([ay, by]).toEqual([5, 5]);
    expect([ax, bx]).toEqual([14, -2]);
  });

  it('lets people under a shelter, between its posts', () => {
    const index = indexOf({ monuments: [monument(rect(0, 0, 8, 6), 'shelter')] });
    expect(index.hitWithin(4, 3, WALKER)).toBe(false);
    expect(index.hitWithin(4, 0, WALKER)).toBe(false);
    expect(index.hitWithin(0.25, 0.25, WALKER)).toBe(true);
    expect(index.hitWithin(7.75, 5.75, WALKER)).toBe(true);
  });

  it('keeps the carriageway open where a road passes through a landmark, not over or under it', () => {
    // a road 6 m wide along y = 10, in decimetres
    const road = (/** @type {number} */ layer) => ({
      edges: [[0, 1, 0, 60, layer, 0, -300, 100, 500, 100]],
    });
    const some = { monuments: [monument(rect(0, 0, 20, 20))] };
    const open = indexOf(some, road(0));
    expect(open.hit(10, 11)).toBe(false);
    expect(open.hitWithin(10, 12.5, WALKER)).toBe(false);
    expect(open.hit(10, 15)).toBe(true);
    for (const layer of [-1, 1]) expect(indexOf(some, road(layer)).hit(10, 11)).toBe(true);
  });

  it('makes a fortification wall as thick as it is drawn, and skips a repeated point', () => {
    const walls = [
      [
        [0, 0],
        [30, 0],
        [30, 0],
        [30, 30],
      ],
    ];
    expect(landmarkWalls(landmarks({ walls }), NO_ROADS, SHAPE)).toHaveLength(2);
    const index = indexOf({ walls });
    expect(index.hitWithin(15, 1.2, WALKER)).toBe(true);
    expect(index.hitWithin(15, 1.4, WALKER)).toBe(false);
    expect(index.hitWithin(30, 15, WALKER)).toBe(true);
    expect(index.hitWithin(15, 15, WALKER)).toBe(false);
  });

  it('blocks at a tower, at a cable car pylon and all over a stadium', () => {
    const index = indexOf({
      towers: [{ name: 'Tower', x: 0, y: 0, radius: 7 }],
      cable_car: {
        stations: [
          [100, 0],
          [100, 200],
        ],
        pylons: [[100, 80]],
      },
      stadiums: [
        {
          name: 'Stadium',
          height: 20,
          sections: [
            [210, 10, 240, 10],
            [200, 20, 200, 50],
            [190, 10, 160, 10],
            [200, 0, 200, -30],
          ],
          annexes: [{ ring: rect(250, 0, 256, 6), height: 3 }],
        },
      ],
    });
    expect(index.hit(0, 0)).toBe(true);
    expect(index.hitWithin(7.5, 0, WALKER)).toBe(false);
    // the sides of the square mast follow the cables: 1.27 m from its centre
    expect(index.hitWithin(101.5, 80, WALKER)).toBe(true);
    expect(index.hitWithin(101.7, 80, WALKER)).toBe(false);
    expect(index.hit(200, 10)).toBe(true);
    expect(index.hit(225, 10)).toBe(true);
    expect(index.hit(253, 3)).toBe(true);
  });

  it('blocks at the halls, the churches and the mansions with all that stands against them', () => {
    const index = indexOf({
      halls: [
        {
          name: 'Hall',
          ring: rect(0, 0, 10, 30),
          plinth: 4,
          eave: 8,
          ridge: 11,
          lantern: [3, 1],
          annexes: [{ ring: rect(10, 10, 14, 20), height: 3 }],
        },
      ],
      churches: [
        {
          name: 'Church',
          outline: rect(100, 0, 120, 40),
          eave: 12,
          ridge: 20,
          nave: rect(100, 0, 120, 40),
          tower: { ring: rect(120, 0, 126, 6), shaft: 20, belfry: 25, spire: 35 },
          portal: { ring: rect(105, -2, 115, 0), plinths: [rect(105, -2, 107, 0)], columns: [[106, -1]] },
          steps: rect(108, -5, 112, -2),
        },
      ],
      mansions: [
        {
          name: 'Mansion',
          facade: 'render',
          outline: rect(200, 0, 230, 20),
          walls: [],
          tops: [],
          roofs: [],
          closing: [],
          dormers: [],
          front: { ring: rect(210, -1, 220, 0), eave: 10, clock: { at: [215, 0], out: [0, -1] } },
          towers: [{ centre: [200, 0], radius: 3, base: 5, wall: 10, top: 15 }],
          apses: [{ centre: [220, 21], sides: 8, turn: Math.PI / 8, radius: 3, wall: 10, top: 15 }],
          porches: [{ ring: rect(212, 40, 218, 42), pillars: [rect(212, 40, 213, 41)], floor: 0 }],
        },
      ],
    });
    for (const [x, y] of [
      [5, 15],
      [12, 15],
      [110, 20],
      [123, 3],
      [106, -1],
      [110, -4],
      [215, 10],
      [215, -0.5],
      [198, -1],
      [220, 23],
      [212.5, 40.5],
    ])
      expect(index.hitWithin(x, y, WALKER), `${x}, ${y}`).toBe(true);
    // between the plinths of the portal and beside the tower, the ground stays free
    expect(index.hitWithin(114, -1.5, WALKER)).toBe(false);
    expect(index.hitWithin(198, 5, WALKER)).toBe(false);
    expect(index.hitWithin(225, 23, WALKER)).toBe(false);
    // under the balcony of a porch, only its pillars block
    expect(index.hitWithin(215, 41, WALKER)).toBe(false);
  });

  it('has nothing to block without landmarks', () => {
    expect(landmarkWalls(landmarks({}), NO_ROADS, SHAPE)).toEqual([]);
  });
});

describe('inOpening', () => {
  it('holds a disc whole between the sides of the opening', () => {
    /** @type {import('../../src/hd2d/landmarkWalls.js').Opening[]} */
    const openings = [[0, 0, 10, 0, 2]];
    expect(inOpening(openings, 5, 1.6, 0.3)).toBe(true);
    expect(inOpening(openings, 5, 1.8, 0.3)).toBe(false);
    expect(inOpening(openings, 5, 1.8, 0)).toBe(true);
    expect(inOpening(openings, 13, 0, 0)).toBe(false);
  });
});
