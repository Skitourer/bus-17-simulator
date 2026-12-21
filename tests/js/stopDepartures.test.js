// @ts-check
import { describe, expect, it } from 'vitest';
import { departuresOf } from '../../src/common/lines.js';
import { toSec } from '../../src/common/service.js';
import { Track } from '../../src/world/track.js';
import { groupAt, nextDepartures, stopGroups } from '../../src/hd2d/stopDepartures.js';
import gameSettings from '../../src/settings/game.json';
import { parseSettings } from '../../src/settings/settings.js';

const S = parseSettings(gameSettings).departures;
const MONDAY = '20261214',
  SATURDAY = '20261219';
const at = (/** @type {string} */ hm) => toSec(hm);

/**
 * Fictitious straight route from (x0, y) to (x1, y), its stops at the given distances along it.
 * @param {number} x0 @param {number} x1 @param {number} y @param {[string, number, number][]} stops name, s (m),
 * t (s) @param {Record<string, string[]>} services
 * @returns {import('../../src/common/types.js').Route}
 */
function route(x0, x1, y, stops, services) {
  const length = Math.abs(x1 - x0);
  const sign = Math.sign(x1 - x0);
  /** @type {number[]} */
  const pts = [];
  for (let s = 0; s <= length; s += 2) pts.push(x0 + sign * s, y, 200);
  return {
    direction: sign > 0 ? 0 : 1,
    headsign: stops[stops.length - 1][0],
    trips: 1,
    length,
    pts,
    stops: stops.map(([name, s, t]) => ({ name, commune: 'Ville', s, off: 3, x: x0 + sign * s, y, t })),
    services,
  };
}

/** @type {import('../../src/common/types.js').Calendar} */
const CALENDAR = {
  WEEK: { days: '1111100', start: '20260901', end: '20270705' },
  SAT: { days: '0000010', start: '20260901', end: '20270705' },
};

/**
 * Fictitious line: route 0 east from Gare (x = 0) to Col (x = 1000), route 1 back west along y = -4 (the
 * other side of the street).
 * @param {string} id @param {Record<string, string[]>} out @param {Record<string, string[]>} back
 * @returns {import('../../src/common/types.js').LineData}
 */
function line(id, out, back) {
  return {
    id,
    name: 'Gare ⇄ Col',
    color: '#000000',
    text_color: '#FFFFFF',
    step: 2,
    calendar: CALENDAR,
    routes: [
      route(
        0,
        1000,
        0,
        [
          ['Gare', 0, 0],
          ['Pont', 500, 120],
          ['Col', 1000, 300],
        ],
        out,
      ),
      route(
        1000,
        0,
        -4,
        [
          ['Col', 0, 0],
          ['Pont', 500, 150],
          ['Gare', 1000, 320],
        ],
        back,
      ),
    ],
  };
}

/**
 * The simulated directions of lines on a service date, as the fleet builds them.
 * @param {import('../../src/common/types.js').LineData[]} lines @param {string} ymd
 * @returns {import('../../src/hd2d/stopDepartures.js').DepartureDirection[]}
 */
function directions(lines, ymd) {
  return lines.flatMap((data) =>
    data.routes.map((r, i) => ({
      line: data.id,
      track: new Track(r, data.step),
      departures: departuresOf(data, [i], ymd).map((d) => toSec(d.time)),
    })),
  );
}

/**
 * The group of a stop name nearest to (x, y).
 * @param {import('../../src/hd2d/stopDepartures.js').StopGroup[]} groups @param {string} name
 * @param {number} x @param {number} y
 */
function namedGroup(groups, name, x, y) {
  const named = groups.filter((g) => g.name === name);
  named.sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y));
  return named[0];
}

const L17 = line('17', { WEEK: ['08:00', '08:20', '07:40'], SAT: ['09:00'] }, { WEEK: ['08:10'] });
const L18 = line('18', { WEEK: ['08:05'] }, { WEEK: [] });

describe('stopGroups', () => {
  it('puts the two directions of a street in two groups, one per pole side', () => {
    const groups = stopGroups(directions([L17], MONDAY), S);
    const pont = groups.filter((g) => g.name === 'Pont');
    expect(pont).toHaveLength(2);
    expect(pont.map((g) => g.members.length)).toEqual([1, 1]);
  });

  it('puts the lines of the same pole in one group', () => {
    const dirs = directions([L17, L18], MONDAY);
    const pont = namedGroup(stopGroups(dirs, S), 'Pont', 500, 0);
    expect(pont.members.map((m) => dirs[m.dir].line)).toEqual(['17', '18']);
    expect(pont.tram).toBe(false);
  });

  it('keeps two stops of the same name far apart in two groups', () => {
    const far = line('19', { WEEK: ['08:00'] }, { WEEK: [] });
    far.routes[0].pts = far.routes[0].pts.map((v, i) => (i % 3 === 1 ? v + 2000 : v));
    const groups = stopGroups(directions([L17, far], MONDAY), S);
    expect(groups.filter((g) => g.name === 'Pont' && g.h === 0)).toHaveLength(2);
  });

  it('splits the two edges of a tram island platform and keeps trams apart from buses', () => {
    const tramLine = {
      ...line('A', { WEEK: ['08:02'] }, { WEEK: ['08:03'] }),
      mode: /** @type {const} */ ('tram'),
    };
    const dirs = [
      ...directions([L17], MONDAY),
      ...directions([tramLine], MONDAY).map((d) => ({ ...d, tram: true })),
    ];
    const pont = stopGroups(dirs, S).filter((g) => g.name === 'Pont');
    expect(pont).toHaveLength(4);
    expect(pont.filter((g) => g.tram)).toHaveLength(2);
  });
});

describe('nextDepartures', () => {
  it('lists the departures at a stop in time order, from the time of the stop in each service', () => {
    const dirs = directions([L17], MONDAY);
    const pont = namedGroup(stopGroups(dirs, S), 'Pont', 500, 0);
    const list = nextDepartures(dirs, pont, at('07:30'), S.shown, S.horizon);
    expect(list.map((d) => d.time)).toEqual([at('07:42'), at('08:02'), at('08:22')]);
    expect(list[0]).toMatchObject({ line: '17', terminus: 'Col', departure: at('07:40'), minutes: 12 });
  });

  it('mixes the lines of a stop by time and keeps only the next ones', () => {
    const dirs = directions([L17, L18], MONDAY);
    const pont = namedGroup(stopGroups(dirs, S), 'Pont', 500, 0);
    const list = nextDepartures(dirs, pont, at('07:50'), 2, S.horizon);
    expect(list.map((d) => [d.line, d.time])).toEqual([
      ['17', at('08:02')],
      ['18', at('08:07')],
    ]);
  });

  it('orders the services at the same time by line then terminus, the last stop when no headsign', () => {
    const [out17] = directions([L17], MONDAY);
    const [out18] = directions([line('18', { WEEK: ['08:00'] }, {})], MONDAY);
    const bare = { ...out17, track: Object.assign(new Track(L17.routes[0], 2), { headsign: '' }) };
    const short = { ...out17, track: Object.assign(new Track(L17.routes[0], 2), { headsign: 'Bastille' }) };
    const dirs = [out18, out17, bare, short];
    const pont = namedGroup(stopGroups(dirs, S), 'Pont', 500, 0);
    const list = nextDepartures(dirs, pont, at('08:00'), 4, S.horizon);
    expect(list.map((d) => [d.line, d.terminus])).toEqual([
      ['17', 'Bastille'],
      ['17', 'Col'],
      ['17', 'Col'],
      ['18', 'Col'],
    ]);
  });

  it('drops the services gone or beyond the horizon, rounds the minutes down', () => {
    const dirs = directions([L17], MONDAY);
    const pont = namedGroup(stopGroups(dirs, S), 'Pont', 500, 0);
    const list = nextDepartures(dirs, pont, at('08:01') + 30, 5, 21 * 60);
    expect(list.map((d) => [d.time, d.minutes])).toEqual([
      [at('08:02'), 0],
      [at('08:22'), 20],
    ]);
  });

  it('serves a tram platform from its own timetable', () => {
    const tramLine = {
      ...line('A', { WEEK: ['08:02'] }, { WEEK: ['08:03'] }),
      mode: /** @type {const} */ ('tram'),
    };
    const dirs = directions([tramLine], MONDAY).map((d) => ({ ...d, tram: true }));
    const back = namedGroup(stopGroups(dirs, S), 'Pont', 500, -4);
    expect(nextDepartures(dirs, back, at('08:00'), 4, S.horizon)).toEqual([
      { line: 'A', terminus: 'Gare', dir: 1, departure: at('08:03'), time: at('08:05:30'), minutes: 5 },
    ]);
  });

  it('counts the services after midnight on the service clock, past 24:00', () => {
    const night = line('N62', { WEEK: ['23:58', '24:10'] }, { WEEK: [] });
    const dirs = directions([night], MONDAY);
    const pont = namedGroup(stopGroups(dirs, S), 'Pont', 500, 0);
    const list = nextDepartures(dirs, pont, at('23:55'), 4, S.horizon);
    expect(list.map((d) => [d.time, d.minutes])).toEqual([
      [at('24:00'), 5],
      [at('24:12'), 17],
    ]);
    expect(nextDepartures(dirs, pont, at('24:05'), 4, S.horizon).map((d) => d.time)).toEqual([at('24:12')]);
  });

  it('follows the timetable of the service day: the Saturday services on a Saturday only', () => {
    const onSaturday = directions([L17], SATURDAY);
    const pont = namedGroup(stopGroups(onSaturday, S), 'Pont', 500, 0);
    expect(nextDepartures(onSaturday, pont, at('07:00'), 4, S.horizon)).toEqual([]);
    expect(nextDepartures(onSaturday, pont, at('08:30'), 4, S.horizon).map((d) => d.time)).toEqual([
      at('09:02'),
    ]);
  });

  it('gives nothing at a stop without service that day', () => {
    const dirs = directions([L18], MONDAY);
    const back = namedGroup(stopGroups(dirs, S), 'Pont', 500, -4);
    expect(nextDepartures(dirs, back, at('06:00'), 4, S.horizon)).toEqual([]);
  });

  it('gives no departure at the terminus where a direction arrives', () => {
    const dirs = directions([L17], MONDAY);
    const groups = stopGroups(dirs, S);
    const arrival = namedGroup(groups, 'Col', 1000, 0);
    expect(arrival.members).toEqual([{ dir: 0, stop: 2 }]);
    expect(nextDepartures(dirs, arrival, at('07:00'), 4, S.horizon)).toEqual([]);
    const start = namedGroup(groups, 'Col', 1000, -4);
    expect(nextDepartures(dirs, start, at('07:30'), 4, S.horizon)).toMatchObject([
      { line: '17', terminus: 'Gare', time: at('08:10') },
    ]);
  });
});

describe('groupAt', () => {
  it('finds the stop a walker stands at, along the whole stopped vehicle', () => {
    const dirs = directions([L17], MONDAY).map((d) => ({ ...d, length: 12 }));
    const groups = stopGroups(dirs, S);
    expect(groupAt(dirs, groups, 500, 3, 5)?.name).toBe('Pont');
    // 10 m behind the stopping point, still beside the stopped bus; 15 m behind, past its rear
    expect(groupAt(dirs, groups, 490, 3, 3)?.members).toEqual([{ dir: 0, stop: 1 }]);
    expect(groupAt(dirs, groups, 485, 3, 3)).toBeNull();
  });

  it('reaches the bus waiting at the first stop, its rear before the start of the route', () => {
    const dirs = directions([L17], MONDAY).map((d) => ({ ...d, length: 12 }));
    const groups = stopGroups(dirs, S);
    expect(groupAt(dirs, groups, -10, 3, 5)?.members).toEqual([{ dir: 0, stop: 0 }]);
    expect(groupAt(dirs, groups, -16, 3, 3)).toBeNull();
  });

  it('gives nothing away from every stop', () => {
    const dirs = directions([L17], MONDAY);
    expect(groupAt(dirs, stopGroups(dirs, S), 250, 3, 5)).toBeNull();
  });

  it('merges the groups of the same name in reach, the nearest first', () => {
    const dirs = directions([L17, L18], MONDAY);
    const near = groupAt(dirs, stopGroups(dirs, S), 500, 1, 6);
    expect(near?.y).toBe(0);
    expect(near?.members).toEqual([
      { dir: 0, stop: 1 },
      { dir: 2, stop: 1 },
      { dir: 1, stop: 1 },
      { dir: 3, stop: 1 },
    ]);
  });

  it('keeps a stop of another name out of the board', () => {
    const other = line('19', { WEEK: ['08:00'] }, { WEEK: [] });
    other.routes[0].stops[1].name = 'Halle';
    other.routes[0].pts = other.routes[0].pts.map((v, i) => (i % 3 === 1 ? v + 3 : v));
    const dirs = directions([L17, other], MONDAY);
    // Halle, 2 m away, is in reach, but the nearer Pont is the stop the walker stands at
    const near = groupAt(dirs, stopGroups(dirs, S), 500, 1, 4);
    expect(near?.name).toBe('Pont');
    expect(near?.members).toEqual([{ dir: 0, stop: 1 }]);
  });
});
