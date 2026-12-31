// @ts-check
import { describe, expect, it } from 'vitest';
import {
  MISSION_RECORDS_KEY,
  keepMissionRecord,
  readMissionRecords,
  saveMissionRecords,
} from '../../src/common/missionRecords.js';

/** @param {string | null} text */
const holding = (text) => ({ getItem: () => text });

describe('the results of the missions', () => {
  it('are read back as saved', () => {
    /** @type {Record<string, string>} */
    const kept = {};
    const storage = {
      setItem: (/** @type {string} */ key, /** @type {string} */ text) => void (kept[key] = text),
    };
    expect(saveMissionRecords(storage, { nap: { left: 41, stars: 2 } })).toBe(true);
    expect(readMissionRecords(holding(kept[MISSION_RECORDS_KEY]))).toEqual({ nap: { left: 41, stars: 2 } });
  });

  it('are none without a readable storage, and drop what is broken', () => {
    for (const text of [null, '', '{', '[]', '3']) expect(readMissionRecords(holding(text))).toEqual({});
    expect(readMissionRecords(null)).toEqual({});
    const mixed = {
      nap: { left: 5, stars: 1 },
      a: null,
      b: { left: -1, stars: 1 },
      c: { left: 1, stars: 4 },
    };
    expect(readMissionRecords(holding(JSON.stringify(mixed)))).toEqual({ nap: { left: 5, stars: 1 } });
  });

  it('keep the most time and the most stars, even of two games', () => {
    const first = keepMissionRecord({}, 'nap', { left: 50, stars: 2 });
    expect(first).toEqual({ records: { nap: { left: 50, stars: 2 } }, beaten: true, previous: null });
    const slower = keepMissionRecord(first.records, 'nap', { left: 46, stars: 3 });
    expect(slower.beaten).toBe(false);
    expect(slower.records.nap).toEqual({ left: 50, stars: 3 });
    const faster = keepMissionRecord(slower.records, 'nap', { left: 60, stars: 2 });
    expect([faster.beaten, faster.previous?.left, faster.records.nap.stars]).toEqual([true, 50, 3]);
  });

  it('tell when the browser refuses to keep them', () => {
    const full = {
      setItem() {
        throw new Error('full');
      },
    };
    expect([saveMissionRecords(full, {}), saveMissionRecords(null, {})]).toEqual([false, false]);
  });
});
