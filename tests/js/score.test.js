// @ts-check
import { describe, expect, it } from 'vitest';
import {
  breakdown,
  maxPoints,
  newRecord,
  points,
  ranking,
  recordStop,
  stars,
  stopGap,
} from '../../src/hd2d/score.js';

const P = {
  servedStop: 100,
  onTimeBonus: 50,
  perMinuteOff: 10,
  maxMinutesOff: 10,
  missedStop: 100,
  redLight: 150,
  bump: 25,
  overSpeed: 50,
  twoStars: 0.65,
  threeStars: 0.9,
};
const clean = { redLights: 0, bumps: 0 };

describe('stopGap', () => {
  it('counts no early departure at the first stop, where the driver waits for the departure', () => {
    expect(stopGap(0, -45)).toBe(0);
    expect(stopGap(0, 30)).toBe(30);
    expect(stopGap(1, -45)).toBe(-45);
  });
});

describe('recordStop (#51)', () => {
  it('counts the stops served, on time or off time early or late, and the missed ones', () => {
    const r = newRecord();
    recordStop(r, 'served', 30, 60, 600);
    recordStop(r, 'served', 120, 60, 600);
    recordStop(r, 'served', -90, 60, 600);
    recordStop(r, 'missed', 0, 60, 600);
    recordStop(r, 'passed', 0, 60, 600);
    expect(r).toEqual({ served: 3, onTime: 1, late: 210, missed: 1 });
  });

  it('counts at most the cap of a stop far off its timetable', () => {
    const r = newRecord();
    recordStop(r, 'served', -1500, 60, 600);
    expect(r.late).toBe(600);
  });
});

describe('points (#51)', () => {
  it('adds the stops and takes the faults', () => {
    const r = { served: 3, onTime: 1, late: 210, missed: 1 };
    // 300 + 50 - 35 - 100
    expect(points(r, clean, P)).toBe(215);
    expect(points(r, { redLights: 1, bumps: 2 }, P)).toBe(15);
    // each over-speed costs its points too (#266)
    expect(points(r, { redLights: 0, bumps: 0, overSpeeds: 2 }, P)).toBe(115);
  });

  it('never goes below zero', () => {
    expect(points(newRecord(), { redLights: 3, bumps: 0 }, P)).toBe(0);
  });
});

describe('ranking (#51)', () => {
  it('ranks by points, then by fewer missed stops, then in player order', () => {
    expect(
      ranking([
        { points: 200, missed: 1 },
        { points: 300, missed: 0 },
        { points: 200, missed: 0 },
        { points: 200, missed: 0 },
      ]),
    ).toEqual([1, 2, 3, 0]);
  });
});

describe('stars (#280)', () => {
  it('gives one star for reaching the terminus, two and three from the share of the most points', () => {
    const best = 20 * 150;
    expect(stars(0, best, P)).toBe(1);
    expect(stars(best * 0.64, best, P)).toBe(1);
    expect(stars(best * 0.65, best, P)).toBe(2);
    expect(stars(best * 0.9, best, P)).toBe(3);
    expect(stars(best, best, P)).toBe(3);
    expect(stars(0, 0, P)).toBe(1);
  });

  it('scores a long and a short line alike: the most points follow the stops that counted', () => {
    expect(maxPoints({ served: 18, onTime: 10, late: 0, missed: 2 }, P)).toBe(3000);
    expect(maxPoints(newRecord(), P)).toBe(0);
    // a clean service on time at every stop wins three stars whatever its length
    for (const n of [5, 30]) {
      const r = { served: n, onTime: n, late: 0, missed: 0 };
      expect(stars(points(r, clean, P), maxPoints(r, P), P)).toBe(3);
    }
  });
});

describe('breakdown (#280)', () => {
  it('lists the points earned and taken, and they add up to the points', () => {
    const r = { served: 3, onTime: 1, late: 210, missed: 1 };
    const faults = { redLights: 1, bumps: 2, overSpeeds: 1 };
    const lines = breakdown(r, faults, P);
    expect(lines.map((l) => l.key)).toEqual([
      'served',
      'onTime',
      'minutesOff',
      'missed',
      'redLights',
      'bumps',
      'overSpeeds',
    ]);
    expect(lines.find((l) => l.key === 'minutesOff')).toEqual({ key: 'minutesOff', count: 3.5, points: -35 });
    // 300 + 50 - 35 - 100 - 150 - 50 - 50, floored at zero by points()
    expect(lines.reduce((sum, l) => sum + l.points, 0)).toBe(-35);
    expect(points(r, faults, P)).toBe(0);
  });

  it('leaves out what did not happen', () => {
    const lines = breakdown({ served: 2, onTime: 2, late: 0, missed: 0 }, clean, P);
    expect(lines.map((l) => l.key)).toEqual(['served', 'onTime']);
  });
});
