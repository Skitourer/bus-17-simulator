// @ts-check
import { describe, expect, it } from 'vitest';
import {
  OVERRIDES_KEY,
  applyOverrides,
  entryAt,
  loadOverrides,
  parseOverrides,
  sameValue,
  saveOverrides,
  valueProblem,
  withoutPrefix,
} from '../../src/settings/overrides.js';
import { parseSettings, settingPaths } from '../../src/settings/settings.js';
import game from '../../src/settings/game.json';

/** A small settings file: one number group, one nested group with an integer and a colour. */
const FILE = {
  drive: { maxSpeed: { value: 50, unit: 'km/h', doc: 'Top speed.', min: 10, max: 120 } },
  trams: {
    signals: {
      count: { value: 3, unit: 'lights', doc: 'Lights.', min: 1, max: 5, integer: true },
      colour: { value: '#33A457', unit: 'colour', doc: 'Body.' },
    },
  },
};

/** A storage in memory, like localStorage. */
function memory(initial = /** @type {string | null} */ (null)) {
  /** @type {Map<string, string>} */
  const items = new Map(initial === null ? [] : [[OVERRIDES_KEY, initial]]);
  return {
    items,
    getItem: (/** @type {string} */ key) => items.get(key) ?? null,
    setItem: (/** @type {string} */ key, /** @type {string} */ value) => void items.set(key, value),
    removeItem: (/** @type {string} */ key) => void items.delete(key),
  };
}

describe('entryAt', () => {
  it('finds a documented entry by its path, and nothing else', () => {
    expect(entryAt(FILE, 'trams.signals.count')?.value).toBe(3);
    expect(entryAt(FILE, 'trams.signals')).toBeNull();
    expect(entryAt(FILE, 'trams.signals.count.value')).toBeNull();
    expect(entryAt(FILE, 'drive.toString')).toBeNull();
    expect(entryAt(FILE, 'nowhere.at.all')).toBeNull();
  });

  it('finds every parameter of game.json', () => {
    const paths = settingPaths(game);
    expect(paths.length).toBeGreaterThan(600);
    for (const path of paths) expect(entryAt(game, path), path).not.toBeNull();
  });
});

describe('valueProblem', () => {
  const speed = FILE.drive.maxSpeed,
    count = FILE.trams.signals.count,
    colour = FILE.trams.signals.colour;

  it('accepts the values the file would accept', () => {
    expect(valueProblem(speed, 10)).toBeNull();
    expect(valueProblem(speed, 87.5)).toBeNull();
    expect(valueProblem(count, 5)).toBeNull();
    expect(valueProblem(colour, '#ff0000')).toBeNull();
  });

  it('refuses a value out of its bounds, a fraction for an integer, or the wrong type', () => {
    expect(valueProblem(speed, 9.9)).toBe('range');
    expect(valueProblem(speed, 121)).toBe('range');
    expect(valueProblem(count, 2.5)).toBe('integer');
    expect(valueProblem(speed, '50')).toBe('type');
    expect(valueProblem(speed, NaN)).toBe('type');
    expect(valueProblem(speed, Infinity)).toBe('type');
    expect(valueProblem(colour, 'red')).toBe('type');
    expect(valueProblem(colour, 12)).toBe('type');
  });
});

describe('parseOverrides', () => {
  it('keeps the valid changes and lists the refused paths', () => {
    const raw = {
      'drive.maxSpeed': 80,
      'trams.signals.count': 9,
      'trams.signals.colour': '#123456',
      'drive.unknown': 1,
      trams: 2,
    };
    expect(parseOverrides(FILE, raw)).toEqual({
      overrides: { 'drive.maxSpeed': 80, 'trams.signals.colour': '#123456' },
      refused: ['trams.signals.count', 'drive.unknown', 'trams'],
    });
  });

  it('drops a change equal to the file value, colours compared without case', () => {
    expect(parseOverrides(FILE, { 'drive.maxSpeed': 50, 'trams.signals.colour': '#33a457' })).toEqual({
      overrides: {},
      refused: [],
    });
    expect(sameValue(FILE.trams.signals.colour, '#33a457')).toBe(true);
    expect(sameValue(FILE.drive.maxSpeed, 51)).toBe(false);
  });

  it('refuses data that is not an object, and takes nothing as no change', () => {
    expect(parseOverrides(FILE, [1, 2])).toEqual({ overrides: {}, refused: ['(root)'] });
    expect(parseOverrides(FILE, null)).toEqual({ overrides: {}, refused: [] });
  });
});

describe('applyOverrides', () => {
  it('puts the changed values in a copy of the file, which still validates', () => {
    const changed = applyOverrides(FILE, { 'drive.maxSpeed': 80, 'trams.signals.count': 1 });
    expect(changed.drive.maxSpeed.value).toBe(80);
    expect(changed.trams.signals.count.value).toBe(1);
    expect(FILE.drive.maxSpeed.value).toBe(50);
    expect(parseSettings(changed)).toMatchObject({ drive: { maxSpeed: 80 } });
  });

  it('applies the bounds of every parameter of game.json', () => {
    /** @type {Record<string, number | string>} */
    const extremes = {};
    for (const path of settingPaths(game)) {
      const entry = /** @type {import('../../src/settings/overrides.js').Entry} */ (entryAt(game, path));
      extremes[path] = typeof entry.value === 'string' ? '#000000' : /** @type {number} */ (entry.max);
    }
    expect(() => parseSettings(applyOverrides(game, parseOverrides(game, extremes).overrides))).not.toThrow();
  });
});

describe('loadOverrides and saveOverrides', () => {
  it('keeps the changes in the storage and reads them back, checked against the file', () => {
    const storage = memory();
    expect(saveOverrides(storage, { 'drive.maxSpeed': 80 })).toBe(true);
    expect(storage.items.get(OVERRIDES_KEY)).toBe('{"drive.maxSpeed":80}');
    expect(loadOverrides(storage, FILE)).toEqual({ overrides: { 'drive.maxSpeed': 80 }, refused: [] });
    // a value the file no longer accepts (bounds narrowed since) is dropped when read back
    const narrower = structuredClone(FILE);
    narrower.drive.maxSpeed.max = 70;
    expect(loadOverrides(storage, narrower)).toEqual({ overrides: {}, refused: ['drive.maxSpeed'] });
  });

  it('removes the entry when nothing is changed', () => {
    const storage = memory('{"drive.maxSpeed":80}');
    expect(saveOverrides(storage, {})).toBe(true);
    expect(storage.items.has(OVERRIDES_KEY)).toBe(false);
  });

  it('falls back to the file on broken JSON or a blocked storage', () => {
    expect(loadOverrides(memory('{broken'), FILE).overrides).toEqual({});
    expect(loadOverrides(null, FILE).overrides).toEqual({});
    expect(saveOverrides(null, {})).toBe(false);
    const full = {
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
      removeItem: () => {},
    };
    expect(saveOverrides(full, { 'drive.maxSpeed': 80 })).toBe(false);
  });
});

describe('withoutPrefix', () => {
  const overrides = { 'drive.maxSpeed': 80, 'trams.signals.count': 4, 'trams.signalsGap': 2, trams2: 1 };

  it('resets one parameter or one group, not their namesakes', () => {
    expect(withoutPrefix(overrides, 'drive.maxSpeed')).toEqual({
      'trams.signals.count': 4,
      'trams.signalsGap': 2,
      trams2: 1,
    });
    expect(withoutPrefix(overrides, 'trams.signals')).toEqual({
      'drive.maxSpeed': 80,
      'trams.signalsGap': 2,
      trams2: 1,
    });
    expect(withoutPrefix(overrides, 'trams')).toEqual({ 'drive.maxSpeed': 80, trams2: 1 });
  });
});
