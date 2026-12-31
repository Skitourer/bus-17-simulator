// @ts-check
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ARCADE_PLACES, arcadeChoice, arcadeService } from '../../src/common/arcadeStart.js';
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

  it('keeps the choice of the menu, and falls back on the first place in the morning', () => {
    const kept = parseMenuState({ arcade: { place: 'Saint-Laurent', moment: 'night' } }).arcade;
    expect(arcadeChoice(kept)).toMatchObject({ place: { line: '17' }, moment: { time: '22:00:00' } });
    const fallback = arcadeChoice(parseMenuState({ arcade: { place: 'Paris', moment: 3 } }).arcade);
    expect([fallback.place.stop, fallback.moment.id]).toEqual(['Gares', 'morning']);
  });
});
