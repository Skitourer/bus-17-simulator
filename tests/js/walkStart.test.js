// @ts-check
import { describe, expect, it } from 'vitest';
import {
  directionStops,
  keptStop,
  passingTimes,
  startClock,
  startStopKey,
} from '../../src/common/walkStart.js';
import { timeParam } from '../../src/hd2d/takeOver.js';

/** @param {string} name @param {number} t */
const stop = (name, t) => ({ name, commune: 'Meylan', s: t * 5, off: 3, x: 0, y: 0, t });

/** A direction with a full route and a short one starting mid-way, with its own times (fictitious). */
const line = /** @type {import('../../src/common/types.js').LineData} */ (
  /** @type {unknown} */ ({
    routes: [
      { direction: 0, stops: [stop('Short', 0), stop('Middle', 50), stop('End', 200)] },
      {
        direction: 0,
        stops: [stop('First', 0), stop('Second', 60), stop('Middle', 120), stop('End', 300)],
      },
      { direction: 0, stops: [stop('Spur', 0), stop('First', 40), stop('Second', 100)] },
    ],
  })
);

describe('directionStops (#205)', () => {
  it('lists the stops of the longest route in order, with the others inserted next to their neighbours', () => {
    expect(directionStops(line, [0, 1, 2])).toEqual(['Spur', 'First', 'Second', 'Short', 'Middle']);
  });

  it('leaves out a stop only ever served as the terminus, keeps one some route leaves from', () => {
    expect(directionStops(line, [1])).toEqual(['First', 'Second', 'Middle']);
    expect(directionStops(line, [1, 2])).toEqual(['Spur', 'First', 'Second', 'Middle']);
  });

  it('lists a stop a loop route calls at twice once', () => {
    const loop = /** @type {import('../../src/common/types.js').LineData} */ (
      /** @type {unknown} */ ({
        routes: [{ stops: [stop('A', 0), stop('B', 60), stop('A', 120), stop('C', 180)] }],
      })
    );
    expect(directionStops(loop, [0])).toEqual(['A', 'B']);
  });
});

describe('passingTimes (#205)', () => {
  const departures = [
    { time: '07:00', route: 1 },
    { time: '07:01', route: 0 },
    { time: '07:30', route: 2 },
    { time: '23:59', route: 1 },
  ];

  it('adds the time of the stop on the route of each service', () => {
    expect(passingTimes(line, departures, 'Middle')).toEqual([
      { time: '07:01', at: 7 * 3600 + 110, dep: '07:01', route: 0 },
      { time: '07:02', at: 7 * 3600 + 120, dep: '07:00', route: 1 },
      { time: '24:01', at: 24 * 3600 + 60, dep: '23:59', route: 1 },
    ]);
  });

  it('skips a service whose route misses the stop or ends there', () => {
    expect(passingTimes(line, departures, 'Short').map((p) => p.dep)).toEqual(['07:01']);
    expect(passingTimes(line, departures, 'Second').map((p) => p.dep)).toEqual(['07:00', '23:59']);
    expect(passingTimes(line, departures, 'End')).toEqual([]);
  });
});

describe('keptStop (#205)', () => {
  it('keeps the stop chosen before when the direction has it, else takes its first stop', () => {
    expect(keptStop(['First', 'Middle'], 'Middle')).toBe('Middle');
    expect(keptStop(['First', 'Middle'], 'Elsewhere')).toBe('First');
    expect(keptStop(['First', 'Middle'], undefined)).toBe('First');
    expect(keptStop([], 'Middle')).toBe('');
    expect(startStopKey('A', 1)).toBe('A:1');
  });
});

describe('startClock (#205)', () => {
  it('starts the game the lead before the service is due, read back by the game', () => {
    expect(startClock(7 * 3600 + 120, 60)).toBe('07:01:00');
    expect(timeParam(startClock(7 * 3600 + 125, 60))).toBe(7 * 3600 + 65);
  });

  it('counts past midnight as the service clock, never before it', () => {
    expect(startClock(24 * 3600 + 90, 60)).toBe('24:00:30');
    expect(timeParam(startClock(24 * 3600 + 90, 60))).toBe(86430);
    expect(startClock(30, 60)).toBe('00:00:00');
  });
});
