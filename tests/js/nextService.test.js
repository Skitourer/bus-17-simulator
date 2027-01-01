// @ts-check
import { describe, expect, it } from 'vitest';
import { nextService, returnRoutes, terminusChoice } from '../../src/common/nextService.js';

/**
 * Fictitious route: its stops along the x axis.
 * @param {number} direction @param {[string, number][]} stops name and x (m)
 * @param {Record<string, string[]>} services
 * @returns {import('../../src/common/types.js').Route}
 */
function route(direction, stops, services) {
  return {
    direction,
    headsign: stops[stops.length - 1][0],
    trips: 1,
    length: 1000,
    pts: [0, 0, 0, 1000, 0, 0],
    stops: stops.map(([name, x], i) => ({ name, commune: 'Ville', s: i * 100, off: 0, x, y: 0, t: i * 60 })),
    services,
  };
}

const MONDAY = '20261214',
  SATURDAY = '20261219';
const GAP = 300;
const at = (/** @type {string} */ hm) => {
  const [h, m] = hm.split(':').map(Number);
  return h * 3600 + m * 60;
};

/** @type {import('../../src/common/types.js').LineData} */
const LINE = {
  id: '99',
  name: 'Gare ⇄ Col',
  color: '#000000',
  text_color: '#FFFFFF',
  step: 2,
  routes: [
    // 0: Gare → Col
    route(
      0,
      [
        ['Gare', 0],
        ['Pont', 500],
        ['Col', 1000],
      ],
      { WEEK: ['08:00'] },
    ),
    // 1: back from Col, its first platform named otherwise, 120 m away
    route(
      1,
      [
        ['Col – Quai 2', 1120],
        ['Pont', 500],
        ['Gare', 0],
      ],
      { WEEK: ['08:40', '09:40', '24:10'], SAT: ['10:00'] },
    ),
    // 2: a short trip of the same direction from Pont: far from Col
    route(
      1,
      [
        ['Pont', 500],
        ['Gare', 0],
      ],
      { WEEK: ['08:35'] },
    ),
    // 3: the same direction as route 0 from Col (a loop variant): not a way back
    route(
      0,
      [
        ['Col', 1000],
        ['Sommet', 2000],
      ],
      { WEEK: ['08:36'] },
    ),
  ],
  calendar: {
    WEEK: { days: '1111100', start: '20261101', end: '20261231' },
    SAT: { days: '0000010', start: '20261101', end: '20261231' },
  },
};

describe('returnRoutes', () => {
  it('keeps the routes of another direction that start near the terminus, whatever their names', () => {
    expect(returnRoutes(LINE, 0, GAP)).toEqual([1]);
  });

  it('finds none when the opposite start is farther than the gap', () => {
    expect(returnRoutes(LINE, 0, 100)).toEqual([]);
  });
});

describe('nextService', () => {
  it('offers the first departure from the terminus at the arrival time or later, skipping those gone', () => {
    expect(nextService(LINE, 0, MONDAY, at('09:00'), GAP)).toEqual({
      route: 1,
      time: '09:40',
      terminus: 'Gare',
    });
  });

  it('still offers a departure at the very arrival time', () => {
    expect(nextService(LINE, 0, MONDAY, at('08:40'), GAP)?.time).toBe('08:40');
  });

  it('reads the timetable of the service date', () => {
    expect(nextService(LINE, 0, SATURDAY, at('09:00'), GAP)?.time).toBe('10:00');
  });

  it('offers a departure after midnight of the same service date', () => {
    expect(nextService(LINE, 0, MONDAY, at('23:50'), GAP)?.time).toBe('24:10');
  });

  it('gives null after the last service of the day', () => {
    expect(nextService(LINE, 0, MONDAY, at('24:11'), GAP)).toBeNull();
    expect(nextService(LINE, 0, SATURDAY, at('10:01'), GAP)).toBeNull();
  });

  it('gives null when no route of the other direction starts at the terminus', () => {
    expect(nextService(LINE, 3, MONDAY, at('07:00'), GAP)).toBeNull();
  });
});

describe('terminusChoice', () => {
  it('takes the offered service with the main button and goes back to the menu with the back button', () => {
    expect(terminusChoice('doors', true)).toBe('accept');
    expect(terminusChoice('menu', true)).toBe('menu');
  });

  it('goes back to the menu with either button when no service is offered', () => {
    expect(terminusChoice('doors', false)).toBe('menu');
    expect(terminusChoice('menu', false)).toBe('menu');
  });

  it('ignores the other actions', () => {
    expect(terminusChoice('camera', true)).toBeNull();
    // after a mission won, another one is offered: the same again has its own button
    expect(terminusChoice('camera', true, true)).toBe('again');
    expect(terminusChoice('doors', true, true)).toBe('accept');
  });
});
