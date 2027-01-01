// @ts-check
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  ARCADE_PLACES,
  arcadeChoice,
  arcadeConditions,
  menuOnMission,
  missionQuery,
  arcadeDate,
  arcadeService,
  arcadeServiceDay,
  arcadeStartPlace,
  FREE_ROAM,
} from '../../src/common/arcadeStart.js';
import { missionOf } from '../../src/common/missions.js';
import { parseMenuState } from '../../src/common/seats.js';
import { dayTypeDates } from '../../src/common/service.js';

/** @param {string} id @returns {import('../../src/common/types.js').LineData} */
const lineData = (id) =>
  JSON.parse(readFileSync(new URL(`../../data/grenoble/lines/${id}.json`, import.meta.url), 'utf8'));

describe('the start of the arcade mode', () => {
  it('finds a service at every place, at any moment and on any day type', () => {
    for (const { stop, line: id } of ARCADE_PLACES) {
      const line = lineData(id);
      for (const { date } of dayTypeDates(line.calendar, new Date(2026, 11, 1)))
        for (const time of ['08:00:00', '22:00:00']) {
          const service = arcadeService(line, stop, date, time);
          expect(service, `${stop} ${date} ${time}`).not.toBeNull();
          const calls = line.routes[service?.route ?? -1].stops.map((one) => one.name);
          expect(calls).toContain(stop);
        }
    }
  });

  it('has no service on a day without any', () => {
    expect(arcadeService(lineData('17'), 'Saint-Laurent', '19990101', '08:00:00')).toBeNull();
  });

  it('takes the date of the player, a season or a typed date, as they are', () => {
    const keys = { winter: { day: 15 }, summer: { day: 196 } };
    const now = new Date(2026, 11, 31, 23, 30);
    expect(arcadeDate('', '20260704', now, keys)).toBe('20261231');
    expect(arcadeDate('summer', '', now, keys)).toBe('20260715');
    expect(arcadeDate('custom', '20260705', now, keys)).toBe('20260705');
    expect(arcadeDate('custom', '', now, keys)).toBe('20261231');
  });

  it('follows the timetable of the date, or of the same kind of day once the timetables are over', () => {
    const calendar = {
      'LVH-Semaine': { days: '1111100', start: '20261124', end: '20261218' },
      'LVI-Semaine': { days: '1111100', start: '20261221', end: '20261224' },
      'SAH-Samedi': { days: '0000010', start: '20261128', end: '20261226' },
      'DFH-Dimanche': { days: '0000001', start: '20261129', end: '20261227' },
    };
    expect(arcadeServiceDay(calendar, '20261202')).toBe('20261202');
    // a Thursday, a Saturday and a Sunday after the end
    expect(arcadeServiceDay(calendar, '20261231')).toBe('20261224');
    expect(arcadeServiceDay(calendar, '20270102')).toBe('20261226');
    expect(arcadeServiceDay(calendar, '20270103')).toBe('20261227');
    // no Sunday service: another day rather than none
    expect(arcadeServiceDay({ 'LVH-Semaine': calendar['LVH-Semaine'] }, '20270103')).toBe('20261218');
    expect(arcadeServiceDay({}, '20270103')).toBe('');
  });

  it('starts at every place on a day after the end of the timetables', () => {
    for (const { stop, line: id } of ARCADE_PLACES) {
      const line = lineData(id);
      const day = arcadeServiceDay(line.calendar, '20291231');
      expect(arcadeService(line, stop, day, '08:00:00'), stop).not.toBeNull();
    }
  });

  it('keeps the choice of the menu, and falls back on the first place in the morning', () => {
    const kept = parseMenuState({ arcade: { place: 'Saint-Laurent', moment: 'night' } }).arcade;
    expect(arcadeChoice(kept)).toMatchObject({ place: { line: '17' }, moment: { time: '22:00:00' } });
    const fallback = arcadeChoice(parseMenuState({ arcade: { place: 'Paris', moment: 3 } }).arcade);
    expect([fallback.place.stop, fallback.moment.id]).toEqual(['Gares', 'morning']);
  });

  it('starts a mission at its own place, and a free roam at the one chosen', () => {
    const mission = arcadeChoice({ place: 'Victor Hugo' });
    expect(mission.mission?.id).toBe('nap');
    expect(arcadeStartPlace(mission)).toEqual({ stop: 'Gares', line: 'C1' });
    const chosen = { season: 'summer', weather: 'dry' };
    expect(arcadeConditions(mission, chosen)).toEqual({ time: '08:00:00', ...chosen });
    // the last one is always played at night under the snow
    expect(arcadeConditions(arcadeChoice({ mission: 'marmotte' }), chosen)).toEqual({
      time: '22:00:00',
      season: 'winter',
      weather: 'snow',
    });
    const roam = arcadeChoice({ mission: FREE_ROAM, place: 'Victor Hugo' });
    expect(roam.mission).toBeNull();
    expect(arcadeStartPlace(roam).stop).toBe('Victor Hugo');
  });
});

describe('a mission played after another one', () => {
  const last = { date: '20261202', time: '18:30:00', weather: 'rain' };
  const keys = { winter: { day: 20 } };
  /** @param {string} id */
  const queryOf = (id) => {
    const mission = missionOf(id);
    if (!mission) throw new Error(id);
    const line = lineData(mission.start.line);
    return Object.fromEntries(new URLSearchParams(missionQuery(mission, line, last, keys) ?? ''));
  };

  it('keeps the date, the moment and the weather', () => {
    expect(queryOf('hiccup')).toMatchObject({
      ...last,
      mission: 'hiccup',
      mode: 'arcade',
      stop: 'Victor Hugo',
      line: 'C1',
    });
  });

  it('takes those the mission asks for', () => {
    const query = queryOf('marmotte');
    expect(query).toMatchObject({ date: '20260120', time: '22:00:00', weather: 'snow' });
    // a service of the evening places its start
    expect(Number(query.dep.slice(0, 2))).toBeGreaterThan(19);
  });

  it('is the one the menu comes back on', () => {
    const kept = JSON.stringify({ mode: 'arcade', arcade: { mission: 'nap', place: 'Gares' } });
    expect(JSON.parse(menuOnMission(kept, 'hiccup'))).toEqual({
      mode: 'arcade',
      arcade: { mission: 'hiccup', place: 'Gares' },
    });
    for (const nothing of [null, 'oops', '3'])
      expect(JSON.parse(menuOnMission(nothing, 'hiccup'))).toEqual({
        mode: 'arcade',
        arcade: { mission: 'hiccup' },
      });
  });
});
