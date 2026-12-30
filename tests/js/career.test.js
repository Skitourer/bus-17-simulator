// @ts-check
import { describe, expect, it } from 'vitest';
import {
  CAREER_KEY,
  DRIVER_COLOURS,
  addDriver,
  addService,
  changeDriver,
  cleanName,
  driverOf,
  rankKey,
  readCareer,
  removeDriver,
  saveCareer,
  standing,
} from '../../src/common/career.js';
import { lookOf } from '../../src/common/look.js';
import { gameQuery, parseMenuState } from '../../src/common/seats.js';

const P = {
  maxDrivers: 6,
  nameLength: 20,
  trainee: 2000,
  qualified: 6000,
  experienced: 15000,
  expert: 30000,
};
const NONE = { drivers: [], current: '' };
const nameOf = (/** @type {number} */ n) => `Driver ${n}`;
const look = lookOf('someone else');
const two = addDriver(addDriver(NONE, 'a', nameOf), 'b', nameOf);

/** A storage in memory. @param {Record<string, string>} [items] */
function memory(items = {}) {
  return {
    getItem: (/** @type {string} */ key) => items[key] ?? null,
    setItem: (/** @type {string} */ key, /** @type {string} */ value) => void (items[key] = value),
  };
}

describe('drivers of the career', () => {
  it('gives each new driver its own name and colour, and chooses it', () => {
    expect(two.drivers.map((d) => d.name)).toEqual(['Driver 1', 'Driver 2']);
    expect(new Set(two.drivers.map((d) => d.colour)).size).toBe(2);
    expect(two.current).toBe('b');
  });

  it('takes the number a deleted driver left', () => {
    const again = addDriver(removeDriver(two, 'a'), 'c', nameOf);
    expect(again.drivers.map((d) => d.name)).toEqual(['Driver 2', 'Driver 1']);
  });

  it('gives a colour again once all are taken', () => {
    let career = /** @type {import('../../src/common/career.js').Career} */ (NONE);
    for (let k = 0; k <= DRIVER_COLOURS.length; k++) career = addDriver(career, `d${k}`, nameOf);
    expect(DRIVER_COLOURS).toContain(career.drivers[DRIVER_COLOURS.length].colour);
  });

  it('chooses the first driver left when the current one is deleted', () => {
    expect(removeDriver(two, 'b').current).toBe('a');
    expect(removeDriver(two, 'a').current).toBe('b');
    expect(removeDriver(removeDriver(two, 'a'), 'b')).toEqual(NONE);
  });

  it('renames a driver, and keeps its name when the new one is empty', () => {
    const renamed = changeDriver(two, 'a', { name: '  Ada   L. ', colour: DRIVER_COLOURS[4], look });
    expect(driverOf(renamed, 'a')).toMatchObject({ name: 'Ada L.', colour: DRIVER_COLOURS[4], look });
    expect(driverOf(changeDriver(two, 'a', { name: '  ', colour: DRIVER_COLOURS[4], look }), 'a')?.name).toBe(
      'Driver 1',
    );
    expect(cleanName('  ')).toBe('');
  });

  it('adds the points of a service to its driver only', () => {
    const career = addService(addService(two, 'a', 2500), 'a', 100);
    expect(driverOf(career, 'a')).toMatchObject({ points: 2600, services: 2 });
    expect(driverOf(career, 'b')).toMatchObject({ points: 0, services: 0 });
    expect(career.current).toBe('a');
    expect(driverOf(two, 'a')?.points).toBe(0);
  });
});

describe('the career in the browser', () => {
  it('is read back as it was kept', () => {
    const storage = memory();
    expect(saveCareer(storage, two)).toBe(true);
    expect(readCareer(storage)).toEqual(two);
  });

  it('has no driver when missing, blocked or broken', () => {
    expect(readCareer(null)).toEqual(NONE);
    expect(readCareer(memory())).toEqual(NONE);
    for (const text of ['{', '3', '[]', '{"drivers":3}'])
      expect(readCareer(memory({ [CAREER_KEY]: text }))).toEqual(NONE);
  });

  it('drops a broken driver and keeps the others', () => {
    const [a, b] = two.drivers;
    const broken = [null, { ...a, points: -1 }, { ...a, name: ' ' }, { ...a, colour: 'red' }];
    const storage = memory({ [CAREER_KEY]: JSON.stringify({ drivers: [...broken, b], current: 'a' }) });
    expect(readCareer(storage)).toEqual({ drivers: [b], current: 'b' });
  });

  it('completes a driver kept without its look, the same way each time', () => {
    const [{ look: _, ...bare }] = two.drivers;
    const storage = memory({ [CAREER_KEY]: JSON.stringify({ drivers: [bare], current: 'a' }) });
    expect(readCareer(storage).drivers).toEqual([two.drivers[0]]);
  });

  it('tells when the browser refuses to keep it', () => {
    expect(saveCareer(null, two)).toBe(false);
    const full = {
      setItem: () => {
        throw new Error('full');
      },
    };
    expect(saveCareer(full, two)).toBe(false);
  });
});

describe('rankKey', () => {
  it('names a rank for a woman or a man', () => {
    const driver = two.drivers[0];
    expect(rankKey('expert', { ...driver, look: { ...look, sex: 'female' } })).toBe(
      'career.rank_expert_female',
    );
  });
});

describe('standing', () => {
  it('gives the rank from its threshold on, and the way to the next', () => {
    expect(standing(0, P)).toEqual({ rank: 'apprentice', next: 'trainee', missing: 2000, share: 0 });
    expect(standing(1999, P).rank).toBe('apprentice');
    expect(standing(2000, P).rank).toBe('trainee');
    expect(standing(4000, P)).toEqual({ rank: 'trainee', next: 'qualified', missing: 2000, share: 0.5 });
  });

  it('has nothing after the last rank', () => {
    expect(standing(99999, P)).toEqual({ rank: 'expert', next: null, missing: 0, share: 1 });
  });
});

describe('the career between the menu and the game', () => {
  const seat = [{ line: '17', route: 0, dep: '07:32', bus: 'std' }];
  it('names the driver in the address, only in the career', () => {
    const query = (/** @type {string} */ career) =>
      new URLSearchParams(gameQuery({ day: '20261218', date: '', career }, seat, () => false));
    expect(query('a').get('career')).toBe('a');
    expect(query('').has('career')).toBe(false);
  });

  it('is remembered by the menu', () => {
    expect(parseMenuState({ mode: 'career' }).mode).toBe('career');
    expect(parseMenuState({ mode: 'other' }).mode).toBe('drive');
  });
});
