// @ts-check
import { describe, expect, it } from 'vitest';
import {
  alongStops,
  busRearAxle,
  nearestVehicle,
  takeOverQuery,
  timeParam,
  timeText,
} from '../../src/hd2d/takeOver.js';

describe('nearestVehicle (#218)', () => {
  const vehicles = [
    { x: 0, y: 0, id: 'a' },
    { x: 10, y: 0, id: 'b' },
    { x: 100, y: 100, id: 'c' },
  ];

  it('picks the vehicle nearest to the click within the reach', () => {
    expect(nearestVehicle(vehicles, 7, 1, 8)?.id).toBe('b');
    expect(nearestVehicle(vehicles, 2, 0, 8)?.id).toBe('a');
  });

  it('picks none away from every vehicle', () => {
    expect(nearestVehicle(vehicles, 50, 50, 8)).toBeNull();
    expect(nearestVehicle([], 0, 0, 8)).toBeNull();
  });
});

describe('the clock of a vehicle taken over (#218)', () => {
  it('writes the times of the timetable, past midnight too', () => {
    expect(timeText(8 * 3600 + 12 * 60)).toBe('08:12');
    expect(timeText(8 * 3600 + 12 * 60 + 7.4, true)).toBe('08:12:07');
    expect(timeText(25 * 3600 + 5 * 60)).toBe('25:05');
  });

  it('reads the clock parameter, and nothing from a malformed one', () => {
    expect(timeParam('08:12:07')).toBe(8 * 3600 + 12 * 60 + 7);
    expect(timeParam('25:05')).toBe(25 * 3600 + 5 * 60);
    for (const bad of [null, '', '8h12', '08:61', '08:12:99', '08:12:07x']) expect(timeParam(bad)).toBeNull();
  });
});

describe('alongStops (#218)', () => {
  it('keeps the share of the way between the stops', () => {
    expect(alongStops(150, [100, 200, 400], [0, 300, 500])).toBeCloseTo(150);
    expect(alongStops(300, [100, 200, 400], [0, 300, 500])).toBeCloseTo(400);
    // before the first stop and past the last one, along the first and the last stretch
    expect(alongStops(50, [100, 200, 400], [0, 300, 500])).toBeCloseTo(-150);
    expect(alongStops(450, [100, 200, 400], [0, 300, 500])).toBeCloseTo(550);
    expect(alongStops(42, [100], [0])).toBe(42);
  });
});

describe('takeOverQuery (#218)', () => {
  const shared = { day: '20261218', date: '20260704' };

  it('resumes the game in the bus taken over, its place and the time of the game', () => {
    const q = new URLSearchParams(
      takeOverQuery(
        { line: '18', route: 1, dep: 8 * 3600 + 12 * 60, s: 1234.56, tram: false },
        shared,
        'std',
        30000.4,
      ),
    );
    expect(q.get('line')).toBe('18');
    expect(q.get('route')).toBe('1');
    expect(q.get('dep')).toBe('08:12');
    expect(q.get('bus')).toBe('std');
    expect(q.get('day')).toBe('20261218');
    expect(q.get('date')).toBe('20260704');
    expect(q.get('s')).toBe('1234.6');
    expect(q.get('time')).toBe('08:20:00');
  });

  it('drives a tram taken over with its tram, and keeps the seconds of its departure', () => {
    const q = new URLSearchParams(
      takeOverQuery(
        { line: 'C', route: 3, dep: 8 * 3600 + 30, s: 10, tram: true },
        shared,
        'articulated',
        29000,
      ),
    );
    expect(q.get('bus')).toBe('tram');
    expect(q.get('dep')).toBe('08:00:30');
  });
});

describe('busRearAxle (#218)', () => {
  // a standard bus and the front body of an articulated one: the same front door setback
  const standard = { bodyLength: 12, rearOverhang: 3, frontDoorSetback: 1.5 };
  const articulated = { bodyLength: 6.5, rearOverhang: 1, frontDoorSetback: 1.5 };

  it('puts the rear axle of the bus driven so that its door stands where the door of the bus taken was', () => {
    // a fleet bus 500 m along its route: the door at 500, the front at 501.5, the rear axle 9 m behind
    expect(busRearAxle(500, standard)).toBeCloseTo(492.5);
    // a network bus dwelling at a stop 1234 m along its route, taken over with an articulated bus
    expect(busRearAxle(1234, articulated)).toBeCloseTo(1230);
  });

  it('keeps the door at the same place along the route', () => {
    for (const shape of [standard, articulated]) {
      const axle = busRearAxle(800, shape);
      expect(axle + shape.bodyLength - shape.rearOverhang - shape.frontDoorSetback).toBeCloseTo(800);
    }
  });
});
