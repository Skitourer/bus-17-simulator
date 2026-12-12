// @ts-check
import { describe, expect, it } from 'vitest';
import {
  RailDrive,
  doorOffsets,
  modulePoses,
  nearestAlong,
  railChain,
  railGuide,
  resample,
  tramGeometry,
  tramHit,
  tramStops,
} from '../../src/hd2d/tram.js';
import { NO_INPUT, SETTINGS, straightTrack, trackFromPoints } from './fixtures.js';

const S = SETTINGS;
const flat = { slope: () => 0 };
const idle = NO_INPUT;
const go = { ...idle, up: true };
const brake = { ...idle, down: true };

/**
 * Fictitious tracks.json: edge 0 from (0, 0) to (100, 0), edge 1 from (150, 0) back to (100, 0), so the
 * route runs edge 0 forward then edge 1 backwards; a platform beside the track between x = 40 and 80.
 */
const TRACKS = {
  nodes: [0, 0, 1000, 0, 1500, 0],
  edges: [
    [0, 1, 0, 0, 0, 0, 500, 0, 1000, 0],
    [2, 1, 0, 1, 1500, 0, 1000, 0],
  ],
  platforms: [[400, -20, 800, -20, 800, -40, 400, -40, 400, -20]],
  routes: {
    T: [
      {
        edges: [0, -2],
        stops: /** @type {[number, string][]} */ ([
          [0, 'right'],
          [-1, ''],
        ]),
      },
    ],
  },
};

/** A straight rail track of `length` m heading east, one point every 2 m. @param {number} length */
function railOf(length) {
  return straightTrack(length);
}

describe('tramGeometry', () => {
  it('adds up the modules and the gaps, and drives the front module from its back', () => {
    const g = tramGeometry(S.tramCar, S.bus);
    const car = S.tramCar;
    expect(g.tram.modules).toHaveLength(car.middleModules + 2);
    expect(g.tram.length).toBeCloseTo(
      2 * car.endModuleLength +
        car.middleModules * car.middleModuleLength +
        (car.middleModules + 1) * car.jointGap,
    );
    expect(g.bodyLength).toBe(car.endModuleLength);
    expect(g.rearOverhang).toBe(0);
    expect(g.trailer).toBeNull();
  });
});

describe('railChain', () => {
  it('chains the edges in running order, an edge run backwards reversed, without repeating the joints', () => {
    const chain = railChain(TRACKS, 'T', 0);
    expect(chain?.points).toEqual([
      [0, 0],
      [50, 0],
      [100, 0],
      [150, 0],
    ]);
    expect(chain?.levels).toEqual([0, 0, 0, 1]);
    expect(chain?.limits).toEqual([0, 0, 0, 0]);
  });

  it('carries the speed limit of each track (#139)', () => {
    expect(railChain({ ...TRACKS, maxspeed: [50, 30] }, 'T', 0)?.limits).toEqual([50, 50, 50, 30]);
  });

  it('is null for a line or a route without matched tracks', () => {
    expect(railChain(TRACKS, 'X', 0)).toBeNull();
    expect(railChain({ ...TRACKS, routes: { T: [{ edges: [], stops: [] }] } }, 'T', 0)).toBeNull();
  });
});

describe('resample', () => {
  it('spaces the points evenly across the corners and drops the short end', () => {
    const { points, levels } = resample(
      [
        [0, 0],
        [3, 0],
        [3, 4],
      ],
      [0, 1, 1],
      2,
    );
    expect(points.map(([x, y]) => [+x.toFixed(6), +y.toFixed(6)])).toEqual([
      [0, 0],
      [2, 0],
      [3, 1],
      [3, 3],
    ]);
    expect(levels).toEqual([0, 1, 1, 1]);
  });

  it('puts the samples between a ground track and a bridge on the bridge (#164)', () => {
    const chain = /** @type {NonNullable<ReturnType<typeof railChain>>} */ (railChain(TRACKS, 'T', 0));
    const { points, levels } = resample(chain.points, chain.levels, 10, chain.limits);
    points.forEach(([x], k) => expect(levels[k]).toBe(x > 100 ? 1 : 0));
  });

  it('carries the speed limits like the levels (#139)', () => {
    const square = [
      [0, 0],
      [3, 0],
      [3, 4],
    ];
    expect(resample(square, [0, 1, 1], 2, [50, 30, 30]).limits).toEqual([50, 30, 30, 30]);
  });

  it('keeps both ends of a line shorter than a step', () => {
    expect(
      resample(
        [
          [0, 0],
          [1, 0],
        ],
        [0, 0],
        2,
      ).points,
    ).toEqual([
      [0, 0],
      [1, 0],
    ]);
  });
});

describe('nearestAlong', () => {
  it('searches only between the given distances', () => {
    const rail = railOf(100);
    expect(nearestAlong(rail, 30, 5, 0, 100)).toEqual({ s: 30, d: 5 });
    expect(nearestAlong(rail, 30, 0, 50, 100).s).toBe(50);
  });
});

describe('doorOffsets', () => {
  it('puts a door behind each cab and one in the middle of each middle module', () => {
    const tram = { modules: [9, 8, 9], gap: 0.5, length: 27 };
    expect(doorOffsets(tram, 3)).toEqual([3, 13.5, 24]);
  });
});

describe('tramStops', () => {
  const p = { length: 40, halfWidth: 1.2, frontDoorSetback: 3, stopMargin: 2, waitOffset: 2.5 };

  it('stops the front before the far end of the platform, the door and the people on its side', () => {
    const rail = railOf(150);
    const [stop] = tramStops(rail, [{ x: 60, y: -3 }], [[0, 'right']], TRACKS.platforms, p);
    expect(stop.front).toBeCloseTo(78);
    expect(stop.side).toBe(1);
    expect(stop.door.x).toBeCloseTo(75);
    expect(stop.door.y).toBeCloseTo(-1.2);
    expect(stop.wait.y).toBeCloseTo(-2.5);
    // the crowd frame puts the platform on its right: heading east
    expect(stop.wait.h).toBeCloseTo(0);
    // without the doors, people wait at the first one only
    expect(stop.waits).toEqual([stop.wait]);
  });

  it('gives a waiting place in front of every door', () => {
    const rail = railOf(150);
    const [stop] = tramStops(rail, [{ x: 60, y: -3 }], [[0, 'right']], TRACKS.platforms, {
      ...p,
      doors: [3, 20, 37],
    });
    expect(stop.waits.map((w) => w.x)).toEqual([expect.closeTo(75), expect.closeTo(58), expect.closeTo(41)]);
    expect(stop.waits.every((w) => Math.abs(w.y + 2.5) < 1e-9)).toBe(true);
  });

  it('turns the frame of the people round for a platform on the left', () => {
    const rail = railOf(150);
    const [stop] = tramStops(rail, [{ x: 60, y: 3 }], [[0, 'left']], TRACKS.platforms, p);
    expect(stop.side).toBe(-1);
    expect(stop.door.y).toBeCloseTo(1.2);
    expect(stop.wait.h).toBeCloseTo(Math.PI);
  });

  it('stops at the platform when the timetable stop lies at its far end (#192)', () => {
    const rail = railOf(150);
    // GTFS stop at x = 80, the end of the platform: the tram used to stop 20 m past it
    const [stop] = tramStops(rail, [{ x: 80, y: -3 }], [[0, 'right']], TRACKS.platforms, p);
    expect(stop.front).toBeCloseTo(78);
    const [beyond] = tramStops(rail, [{ x: 82, y: -3 }], [[0, 'right']], TRACKS.platforms, p);
    expect(beyond.front).toBeCloseTo(78);
  });

  it('keeps a stop without platform in the middle of the tram', () => {
    const rail = railOf(150);
    const [stop] = tramStops(rail, [{ x: 50, y: 0 }], [[-1, '']], TRACKS.platforms, p);
    expect(stop.front).toBeCloseTo(70);
    expect(stop.side).toBe(1);
  });
});

describe('modulePoses', () => {
  it('lines the modules up behind the front, gaps included', () => {
    const rail = railOf(200);
    const poses = modulePoses(rail, 100, { modules: [10, 8, 10], gap: 1, length: 30 });
    expect(poses.map((pose) => +pose.x.toFixed(6))).toEqual([90, 81, 70]);
    for (const pose of poses) expect(pose.h).toBeCloseTo(0);
  });

  it('takes each module as the chord between its ends in a curve', () => {
    // quarter circle of radius 50 m around (0, 50), from (0, 0) heading east
    const pts = [];
    for (let k = 0; k <= 40; k++) {
      const a = (k / 40) * (Math.PI / 2);
      pts.push(50 * Math.sin(a), 50 - 50 * Math.cos(a), 0);
    }
    const step = (50 * Math.PI) / 2 / 40;
    const rail = trackFromPoints(pts, step);
    const [pose] = modulePoses(rail, 60, { modules: [10], gap: 0, length: 10 });
    const back = rail.pos(50),
      front = rail.pos(60);
    expect(pose.h).toBeCloseTo(Math.atan2(front.y - back.y, front.x - back.x));
  });
});

describe('RailDrive', () => {
  /** A tram on a straight 500 m track, its front at 100 m. */
  function tram() {
    const d = new RailDrive(S.tramDrive, tramGeometry(S.tramCar, S.bus));
    d.setTrack(railOf(500));
    d.placeAt(100);
    return d;
  }

  it('moves along the track with the traction, its front module at the front', () => {
    const d = tram();
    for (let k = 0; k < 100; k++) d.update(go, 0.05, flat);
    expect(d.v).toBeGreaterThan(5);
    expect(d.front).toBeGreaterThan(110);
    expect(d.x).toBeCloseTo(d.front - S.tramCar.endModuleLength);
    expect(d.y).toBeCloseTo(0);
    expect(d.h).toBeCloseTo(0);
  });

  it('backs up slowly on the brake from a standstill (#165)', () => {
    const d = tram();
    for (let k = 0; k < 200; k++) d.update(brake, 0.05, flat);
    expect(d.v).toBeCloseTo(-S.tramDrive.reverseMaxSpeed / 3.6);
    expect(d.front).toBeLessThan(100);
    expect(d.x).toBeCloseTo(d.front - S.tramCar.endModuleLength);
  });

  it('stops at the start of its track when backing up, its whole length on it (#165)', () => {
    const d = tram();
    for (let k = 0; k < 4000; k++) d.update(brake, 0.05, flat);
    expect(d.front).toBe(d.tram.length);
    expect(d.v).toBe(0);
  });

  it('brakes harder the longer the brake is held, keeping the brake ramp between steps', () => {
    const d = tram();
    for (let k = 0; k < 200; k++) d.update(go, 0.05, flat);
    const before = d.v;
    d.update(brake, 0.05, flat);
    const first = before - d.v;
    for (let k = 0; k < 30; k++) d.update(brake, 0.05, flat);
    const v = d.v;
    d.update(brake, 0.05, flat);
    expect(v - d.v).toBeGreaterThan(first);
  });

  it('stops at the end of its track', () => {
    const d = tram();
    for (let k = 0; k < 2000; k++) d.update(go, 0.05, flat);
    expect(d.front).toBe(500);
    expect(d.v).toBe(0);
  });

  it('snaps to the track wherever it is put, and never touches a building', () => {
    const d = tram();
    d.place(200, 7, 2);
    expect(d.front).toBeCloseTo(200 + S.tramCar.endModuleLength);
    expect(d.h).toBeCloseTo(0);
    d.placeCentre(300, -4, 1);
    expect(d.y).toBeCloseTo(0);
    expect(d.blocked()).toBe(false);
  });

  it('keeps its whole length on the track at its start', () => {
    const d = tram();
    d.placeAt(5);
    expect(d.front).toBeCloseTo(d.tram.length);
    expect(d.modules()).toHaveLength(d.tram.modules.length);
  });
});

describe('railGuide', () => {
  it('moves every route point onto the rails', () => {
    const route = trackFromPoints([0, 3, 0, 2, 3, 0, 4, 3, 0], 2);
    const guide = railGuide(route, railOf(10));
    expect([...guide.x]).toEqual([0, 2, 4]);
    expect([...guide.y]).toEqual([0, 0, 0]);
    expect(guide.onRoad.every((v) => v === 1)).toBe(true);
  });
});

describe('tramHit', () => {
  it('finds a point inside a module, not beside it nor beyond its ends (#140)', () => {
    const poses = [
      { x: 10, y: 0, h: 0 },
      { x: 0, y: 0, h: 0 },
    ];
    expect(tramHit(poses, [8, 8], 1.2, 14, 1)).toBe(true);
    expect(tramHit(poses, [8, 8], 1.2, 4, -1)).toBe(true);
    expect(tramHit(poses, [8, 8], 1.2, 9, 0)).toBe(false);
    expect(tramHit(poses, [8, 8], 1.2, 14, 2)).toBe(false);
  });
});
