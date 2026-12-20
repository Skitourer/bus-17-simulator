// @ts-check
import { describe, expect, it } from 'vitest';
import {
  RECORDS_KEY,
  bestStarsOfLine,
  keepRecord,
  readRecords,
  recordAllowed,
  recordKey,
  saveRecords,
  starText,
} from '../../src/common/records.js';

/** A storage in memory. @param {Record<string, string>} [items] */
function memory(items = {}) {
  return {
    items,
    getItem: (/** @type {string} */ key) => items[key] ?? null,
    setItem: (/** @type {string} */ key, /** @type {string} */ value) => void (items[key] = value),
  };
}

describe('keepRecord (#280)', () => {
  const first = { points: 1200, stars: 2, date: '20261218' };
  it('keeps the first service of a line and direction as its record', () => {
    const { records, beaten, previous } = keepRecord({}, recordKey('17', 0), first);
    expect(beaten).toBe(true);
    expect(previous).toBeNull();
    expect(records).toEqual({ '17|0': first });
  });

  it('replaces the record only when beaten, and leaves the given records unchanged', () => {
    const records = { '17|0': first };
    const worse = keepRecord(records, '17|0', { points: 900, stars: 1, date: '20261219' });
    expect(worse.beaten).toBe(false);
    expect(worse.records).toBe(records);
    expect(worse.previous).toEqual(first);
    const better = keepRecord(records, '17|0', { points: 1500, stars: 3, date: '20261219' });
    expect(better.beaten).toBe(true);
    expect(better.records['17|0'].points).toBe(1500);
    expect(records['17|0']).toBe(first);
    // the other direction is a record of its own
    expect(keepRecord(records, '17|1', { points: 10, stars: 1, date: '' }).beaten).toBe(true);
  });
});

describe('readRecords and saveRecords (#280)', () => {
  it('reads back what it saved, between sessions', () => {
    const storage = memory();
    expect(saveRecords(storage, { 'C1|1': { points: 800, stars: 2, date: '20261201' } })).toBe(true);
    expect(readRecords(storage)).toEqual({ 'C1|1': { points: 800, stars: 2, date: '20261201' } });
  });

  it('drops broken data and survives a storage that refuses', () => {
    expect(readRecords(null)).toEqual({});
    expect(readRecords(memory({ [RECORDS_KEY]: '{oops' }))).toEqual({});
    expect(readRecords(memory({ [RECORDS_KEY]: '[1]' }))).toEqual({});
    const mixed = { a: { points: 5, stars: 1, date: '' }, b: { points: 5, stars: 7, date: '' }, c: 3 };
    expect(Object.keys(readRecords(memory({ [RECORDS_KEY]: JSON.stringify(mixed) })))).toEqual(['a']);
    const refusing = {
      setItem() {
        throw new Error('quota');
      },
    };
    expect(saveRecords(refusing, {})).toBe(false);
    expect(saveRecords(null, {})).toBe(false);
  });
});

describe('bestStarsOfLine (#280)', () => {
  it('takes the most stars of the line over its directions, not those of another line', () => {
    const records = {
      '17|0': { points: 1, stars: 1, date: '' },
      '17|1': { points: 1, stars: 3, date: '' },
      '170|0': { points: 1, stars: 2, date: '' },
    };
    expect(bestStarsOfLine(records, '17')).toBe(3);
    expect(bestStarsOfLine(records, '170')).toBe(2);
    expect(bestStarsOfLine(records, 'A')).toBe(0);
    expect(starText(2)).toBe('★★☆');
  });
});

describe('recordAllowed (#280)', () => {
  it('keeps a record only for a service driven without the debug mode, the autopilot or a jump', () => {
    const clean = { debug: false, autopilot: false, jumped: false };
    expect(recordAllowed(clean)).toBe(true);
    expect(recordAllowed({ ...clean, debug: true })).toBe(false);
    expect(recordAllowed({ ...clean, autopilot: true })).toBe(false);
    expect(recordAllowed({ ...clean, jumped: true })).toBe(false);
  });
});
