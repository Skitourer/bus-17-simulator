// @ts-check
import { describe, expect, it } from 'vitest';
import {
  PIECE,
  bankSide,
  nearLines,
  nearestTrackHeight,
  railwayGeometry,
  samplesOf,
} from '../../src/hd2d/railwayGeometry.js';
import { parseSettings } from '../../src/settings/settings.js';
import game from '../../src/settings/game.json';

const { railway: R, trams } = parseSettings(game);
const LIFTS = { road: 0.05, sidewalk: 0.15 };

/** Flat ground at height 0. @param {Partial<import('../../src/hd2d/railwayGeometry.js').RailwayGround>} [more] */
const flat = (more = {}) => ({
  h: () => 0,
  onRoad: () => false,
  keepClear: () => false,
  waterLevel: () => null,
  pierBlocked: () => false,
  ...more,
});

/** A track 60 m along x at height `z` m. @param {number} kind @param {number} z */
const track = (kind, z) => [kind, 0, 0, z * 100, 600, 0, z * 100];

/** @param {number[][]} records @param {ReturnType<typeof flat>} [ground] */
const drawn = (records, ground = flat()) =>
  railwayGeometry(ground, records, [100, 200], R, trams.gauge, LIFTS);

/** Heights of a list of positions. @param {number[]} positions */
const heights = (positions) => positions.filter((_, k) => k % 3 === 1);

describe('nearestTrackHeight (#219)', () => {
  const tracks = [
    [
      [0, 0, 10],
      [100, 0, 20],
    ],
    [
      [0, 6, 30],
      [100, 6, 30],
    ],
  ];

  it('reads the height along the nearest track within reach', () => {
    expect(nearestTrackHeight(tracks, 50, 2, 5)).toBeCloseTo(15);
    expect(nearestTrackHeight(tracks, 50, 4, 5)).toBeCloseTo(30);
    expect(nearestTrackHeight(tracks, 50, -5.5, 5)).toBeNull();
    expect(nearestTrackHeight([], 0, 0, 5)).toBeNull();
  });
});

describe('train tracks', () => {
  it('reads a piece in the world, with its left side', () => {
    const pts = samplesOf([PIECE.ballast, 0, 0, 20000, 100, 0, 20100], [100, 200], 2.5);
    expect(pts).toHaveLength(5);
    expect(pts[2]).toMatchObject({ x: 105, y: 200, z: 200.5, ny: 1, s: 5 });
  });

  it('lays rails above the ballast, with a whole number of sleepers', () => {
    const { bed, faces, flush } = drawn([track(PIECE.ballast, 0.3)]);
    expect(Math.max(...heights(faces.positions))).toBeCloseTo(0.3 + R.railHeight);
    const sleepers = Math.max(...bed.uvs.filter((_, k) => k % 2 === 1));
    expect(sleepers).toBeCloseTo(Math.round(60 / R.sleeperSpacing));
    expect(flush.parts).toEqual([]);
  });

  it('spreads a bank down to the ground, or holds it with a wall beside a road', () => {
    const [p] = samplesOf(track(PIECE.ballast, 5), [0, 0], 2.5);
    const bank = bankSide(flat(), p, 1, R);
    expect(bank.wall).toBe(false);
    expect(-bank.line[2][2]).toBeGreaterThan(R.bedWidth / 2 + 3);
    expect(bank.line[2][1]).toBeCloseTo(-R.groundOverlap);
    const beside = bankSide(flat({ keepClear: (_, y) => y > 4 }), p, 1, R);
    expect(beside.wall).toBe(true);
    expect(-beside.line[2][2]).toBeCloseTo(R.bedWidth / 2);
    // the other side is free
    expect(bankSide(flat({ keepClear: (_, y) => y > 4 }), p, -1, R).wall).toBe(false);
  });

  it('keeps the side of a track in a cutting under its bed', () => {
    const [p] = samplesOf(track(PIECE.ballast, 0), [0, 0], 2.5);
    const { line } = bankSide(flat({ h: () => 1 }), p, 1, R);
    expect(line[2][1]).toBeLessThan(0);
  });

  it('puts a bridge on piers, none on a road', () => {
    const bridge = [track(PIECE.bridge, 8)];
    expect(Math.min(...heights(drawn(bridge).faces.positions))).toBeLessThan(0);
    const over = drawn(bridge, flat({ pierBlocked: () => true }));
    expect(Math.min(...heights(over.faces.positions))).toBeCloseTo(8 - R.deckDepth);
    expect(Math.min(...heights(drawn([track(PIECE.bridge, 2)]).faces.positions))).toBeGreaterThan(0);
  });

  it('stands the piers of a bridge on the bed of a river', () => {
    const river = drawn([track(PIECE.bridge, 8)], flat({ waterLevel: () => -3 }));
    expect(Math.min(...heights(river.faces.positions))).toBeCloseTo(-4 - R.groundOverlap);
  });

  it('draws a level crossing flush with the road and its sidewalks', () => {
    const { bed, faces, flush } = drawn([track(PIECE.crossing, 0)], flat({ onRoad: (x) => x < 130 }));
    expect(bed.positions).toEqual([]);
    expect(faces.parts).toEqual([]);
    expect(new Set(flush.parts)).toEqual(new Set(['crossing', 'rail']));
    expect(Math.min(...heights(flush.positions))).toBeCloseTo(LIFTS.road);
    expect(Math.max(...heights(flush.positions))).toBeCloseTo(LIFTS.sidewalk + 0.01);
  });

  it('knows the tram tracks beside a pier or a bank', () => {
    const tram = [
      [0, 0],
      [10, 0],
      [10, 10],
    ];
    expect(nearLines([tram], 5, 2, 3)).toBe(true);
    expect(nearLines([tram], 12, 9, 3)).toBe(true);
    expect(nearLines([tram], 5, 5, 3)).toBe(false);
    expect(nearLines([], 5, 2, 3)).toBe(false);
  });

  it('leaves out a piece without length', () => {
    expect(drawn([[PIECE.ballast, 0, 0, 0]]).faces.parts).toEqual([]);
  });
});
