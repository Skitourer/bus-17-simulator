// @ts-check
import { describe, expect, it } from 'vitest';
import { demandFactor, hourlyFactors } from '../../src/hd2d/demand.js';
import { drawService } from '../../src/hd2d/stops.js';
import { DAY_TYPES } from '../../src/common/service.js';
import { SETTINGS } from './fixtures.js';

const D = SETTINGS.demand,
  G = SETTINGS.gameplay,
  PX = SETTINGS.passengers;
// a 2000-stop service would fill any real vehicle: the odds are measured without that bound
const ROOMY = { ...PX, busCapacity: 1e9, tramCapacity: 1e9 };
const at = (/** @type {number} */ h, m = 0) => h * 3600 + m * 60;

describe('demand profiles', () => {
  it('has a factor for every hour of every day type', () => {
    for (const type of DAY_TYPES) expect(hourlyFactors(D[type])).toHaveLength(24);
  });

  it('is linear between two hours and joins 23:00 to the next midnight', () => {
    const half = (D.school.h07 + D.school.h08) / 2;
    expect(demandFactor(D, 'school', at(7, 30))).toBeCloseTo(half, 9);
    expect(demandFactor(D, 'school', at(23, 30))).toBeCloseTo((D.school.h23 + D.school.h00) / 2, 9);
    // a timetable time past midnight (25:10) counts as 01:10
    expect(demandFactor(D, 'sunday', at(25, 10))).toBeCloseTo(demandFactor(D, 'sunday', at(1, 10)), 9);
  });

  it('keeps the ordinary level without a day type', () => {
    expect(demandFactor(D, null, at(8))).toBe(1);
  });

  it('peaks at the commuting hours on school days and in the afternoon on saturdays', () => {
    const school = (/** @type {number} */ h) => demandFactor(D, 'school', at(h));
    expect(school(8)).toBeGreaterThan(school(11));
    expect(school(17)).toBeGreaterThan(school(14));
    expect(school(8)).toBeGreaterThan(1);
    expect(school(5)).toBeLessThan(0.5);
    expect(demandFactor(D, 'holidays', at(8))).toBeLessThan(school(8));
    const saturday = (/** @type {number} */ h) => demandFactor(D, 'saturday', at(h));
    expect(saturday(16)).toBeGreaterThan(saturday(9));
    expect(saturday(16)).toBeGreaterThan(school(16));
    for (const h of [8, 12, 16, 18]) expect(demandFactor(D, 'sunday', at(h))).toBeLessThan(saturday(h));
  });
});

describe('service draw with the demand', () => {
  const waiting = (/** @type {import('../../src/hd2d/stops.js').ServicePlan} */ plan) =>
    plan.stops.reduce((sum, r) => sum + r.board, 0);

  it('draws exactly as before at the ordinary level', () => {
    expect(drawService(40, 5, G, PX, false, Array(40).fill(1))).toEqual(drawService(40, 5, G, PX));
    expect(drawService(40, 5, G, PX, true, Array(40).fill(1))).toEqual(drawService(40, 5, G, PX, true));
  });

  it('has more people at a rush hour than early on a sunday', () => {
    const ordinary = waiting(drawService(2000, 3, G, ROOMY));
    const peak = drawService(2000, 3, G, ROOMY, false, Array(2000).fill(2));
    const quiet = drawService(2000, 3, G, ROOMY, false, Array(2000).fill(0.1));
    expect(waiting(peak)).toBeGreaterThan((3 * ordinary) / 2);
    expect(waiting(quiet)).toBeLessThan(ordinary / 5);
    expect(peak.stops.some((r) => r.board > PX.boardMax)).toBe(true);
  });

  it('never carries more people than the vehicle holds', () => {
    const small = { ...PX, busCapacity: 12 };
    const plan = drawService(500, 9, { ...G, alightProbability: 0.05 }, small, false, Array(500).fill(4));
    let aboard = plan.onBoard;
    for (const r of plan.stops) {
      aboard += r.board - r.alight;
      expect(aboard).toBeLessThanOrEqual(small.busCapacity);
      expect(aboard).toBeGreaterThanOrEqual(0);
    }
    expect(aboard).toBe(0);
  });
});
