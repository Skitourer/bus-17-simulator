// @ts-check
import { describe, expect, it } from 'vitest';
import {
  ROOM,
  bellowsShell,
  boxOf,
  doorsOf,
  endFrames,
  gangwayHalfWidth,
  moduleKinds,
  passengerRoom,
  seatRows,
} from '../../src/hd2d/tramBody.js';
import { SETTINGS } from './fixtures.js';

const car = SETTINGS.tramCar;
const END = car.endModuleLength,
  MIDDLE = car.middleModuleLength;
/** @type {[number, import('../../src/hd2d/tramBody.js').ModuleKind][]} */
const MODULES = [
  [END, 'front'],
  [MIDDLE, 'middle'],
  [END, 'back'],
];

/** @param {{from: number[], to: number[]}} box axis-aligned extent of a box */
const extent = ({ from, to }) => ({
  x: [Math.min(from[0], to[0]), Math.max(from[0], to[0])],
  y: [Math.min(from[1], to[1]), Math.max(from[1], to[1])],
  z: [Math.min(from[2], to[2]), Math.max(from[2], to[2])],
});

describe('moduleKinds', () => {
  it('puts a cab at each end', () => {
    expect(moduleKinds(5)).toEqual(['front', 'middle', 'middle', 'middle', 'back']);
    expect(moduleKinds(2)).toEqual(['front', 'back']);
  });
});

describe('boxOf', () => {
  it('gives the size, the middle and the bottom of two corners in any order', () => {
    expect(boxOf([2, 3, 1], [0, 1, -1])).toEqual([2, 2, 2, 1, 1, 0]);
  });
});

describe('passengerRoom', () => {
  it('puts the standing places in the door areas, clear of every seat (#278)', () => {
    for (const [length, kind] of MODULES) {
      const { boxes, standing } = passengerRoom(length, kind, car);
      expect(standing.length, kind).toBeGreaterThan(0);
      const seats = boxes.filter((b) => b.part === 'seat').map(extent);
      for (const [x, , z] of standing) {
        expect(x).toBeGreaterThan(0);
        expect(x).toBeLessThan(length);
        expect(Math.abs(z)).toBeLessThan(car.bodyWidth / 2 - 0.2);
        const inSeat = seats.some((e) => x >= e.x[0] && x <= e.x[1] && z >= e.z[0] && z <= e.z[1]);
        expect(inSeat, `${kind} ${x} ${z}`).toBe(false);
      }
    }
  });

  it('runs the floor and the ceiling the whole length of every module', () => {
    for (const [length, kind] of MODULES) {
      const { boxes } = passengerRoom(length, kind, car);
      for (const part of /** @type {const} */ (['floor', 'ceiling'])) {
        const spans = boxes.filter((b) => b.part === part).map((b) => extent(b).x);
        expect(Math.min(...spans.map((s) => s[0]))).toBeLessThanOrEqual(0.05);
        expect(Math.max(...spans.map((s) => s[1]))).toBeGreaterThanOrEqual(length - 0.05);
      }
    }
  });

  it('stands nothing across the aisle at eye height in any module (#234)', () => {
    for (const [length, kind] of MODULES) {
      const blocking = passengerRoom(length, kind, car).boxes.filter((b) => {
        const e = extent(b);
        return e.z[0] < 0 && e.z[1] > 0 && e.y[0] < 1.7 && e.y[1] > 1.7;
      });
      expect(blocking, kind).toEqual([]);
    }
  });

  it('lines the bellows in front of every module but the first, across the gap', () => {
    const gangway = gangwayHalfWidth(car);
    for (const [length, kind] of MODULES) {
      const lining = passengerRoom(length, kind, car).boxes.filter((b) => extent(b).x[1] > length);
      if (kind === 'front') expect(lining).toEqual([]);
      else {
        expect(lining.length).toBe(4);
        for (const b of lining) {
          expect(extent(b).x[0]).toBeLessThan(length);
          expect(extent(b).x[1]).toBeGreaterThan(length + car.jointGap);
          expect(Math.abs(extent(b).z[0])).toBeLessThanOrEqual(gangway + 0.04 + 1e-9);
        }
      }
    }
  });

  it('gives a seat to two passengers on each side of every row', () => {
    for (const [length, kind] of MODULES) {
      const { boxes, seats } = passengerRoom(length, kind, car);
      const rows = seatRows(length, kind, car);
      expect(boxes.filter((b) => b.part === 'seat').length).toBe(rows.length * 2);
      expect(seats.length).toBe(rows.length * 4);
    }
  });
});

describe('seatRows', () => {
  it('keeps the doors and the cabs free', () => {
    for (const [length, kind] of MODULES) {
      const rows = seatRows(length, kind, car);
      expect(rows.length).toBeGreaterThan(0);
      for (const x of rows) {
        for (const door of doorsOf(length, kind, car.frontDoorSetback)) {
          const clear = x + 0.45 < door - 0.75 || x > door + 0.75;
          expect(clear, `${kind} row at ${x} in the door at ${door}`).toBe(true);
        }
        if (kind === 'front') expect(x + 0.45).toBeLessThan(length - ROOM.cabLength);
        if (kind === 'back') expect(x).toBeGreaterThan(ROOM.cabLength);
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x + 0.45).toBeLessThanOrEqual(length);
      }
    }
  });

  it('keeps no row in the front doorway any more (#234)', () => {
    // the door behind the cab of the front module is 3.4 m from its front
    const door = END - car.frontDoorSetback;
    for (const x of seatRows(END, 'front', car)) expect(x + 0.45 < door - 0.75 || x > door + 0.75).toBe(true);
  });
});

describe('outside of the open joints', () => {
  it('leaves the outline of the bellows open in each frame, and closes the rest of the end face', () => {
    const frames = endFrames(car, MIDDLE, 'middle');
    // a frame of four bars at each end of a middle module
    expect(frames.length).toBe(8);
    const area = frames.reduce((sum, b) => {
      const e = extent(b);
      return sum + (e.y[1] - e.y[0]) * (e.z[1] - e.z[0]);
    }, 0);
    const face = car.bodyWidth * (car.bodyHeight - 0.3);
    const opening = (car.bodyWidth - 0.2) * (car.bodyHeight - 0.3 - 0.3);
    expect(area).toBeCloseTo(2 * (face - opening), 6);
    expect(endFrames(car, END, 'front').every((b) => extent(b).x[1] <= 0.02)).toBe(true);
    expect(endFrames(car, END, 'back').every((b) => extent(b).x[0] >= END - 0.02)).toBe(true);
  });

  it('keeps the outline of the solid bellows, hollow inside', () => {
    const shell = bellowsShell(car, MIDDLE).map(extent);
    const z = shell.flatMap((e) => e.z),
      y = shell.flatMap((e) => e.y);
    expect(Math.min(...z)).toBeCloseTo(-(car.bodyWidth - 0.2) / 2, 9);
    expect(Math.max(...z)).toBeCloseTo((car.bodyWidth - 0.2) / 2, 9);
    expect(Math.min(...y)).toBeCloseTo(0.45, 9);
    expect(Math.max(...y)).toBeCloseTo(car.bodyHeight - 0.15, 9);
    // nothing of the shell in the passage at eye height
    const gangway = gangwayHalfWidth(car);
    for (const e of shell)
      if (e.y[0] < 1.7 && e.y[1] > 1.7) expect(Math.abs(e.z[0] + e.z[1]) / 2).toBeGreaterThan(gangway);
  });
});
