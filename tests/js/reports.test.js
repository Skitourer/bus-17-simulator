// @ts-check
import { describe, expect, it } from 'vitest';
import { eyeOf, keepReport, localReports, sendReport } from '../../src/hd2d/reports.js';

/** @returns {import('../../src/hd2d/reports.js').Report} a report at a fictitious place */
function report() {
  return {
    kind: 'hole',
    text: 'trou',
    x: 10,
    y: 20,
    z: 200,
    eye: [0, 0, 30, 45, 20],
    line: 'A',
    route: 1,
    vehicle: 'tram',
    shot: 'data:image/jpeg;base64,AAAA',
  };
}

/** A storage in memory. */
function memory() {
  /** @type {Map<string, string>} */
  const items = new Map();
  return {
    getItem: (/** @type {string} */ k) => items.get(k) ?? null,
    setItem: (/** @type {string} */ k, /** @type {string} */ v) => void items.set(k, v),
  };
}

describe('eyeOf', () => {
  it('turns a camera of the Three.js frame into the eye= view (#193)', () => {
    // 30 m above a 200 m ground, looking north-east and 45° down
    const d = Math.SQRT1_2;
    const eye = eyeOf({ x: 100, y: 230, z: 50 }, { x: d * d, y: -d, z: -d * d }, 200);
    expect(eye).toEqual([100, -50, 30, 45, 45]);
  });
});

describe('browser reports', () => {
  it('keeps the reports numbered, without their screenshot', () => {
    const storage = memory();
    const now = new Date(Date.UTC(2026, 11, 6, 16, 0, 0));
    expect(keepReport(storage, report(), now).id).toBe(1);
    const second = keepReport(storage, report(), now);
    expect(second).toMatchObject({ id: 2, date: '2026-12-06T16:00:00Z', kind: 'hole' });
    expect(second.shot).toBeUndefined();
    expect(localReports(storage)).toHaveLength(2);
  });

  it('reads nothing from a missing or broken storage', () => {
    expect(localReports(null)).toEqual([]);
    expect(localReports({ getItem: () => '{oops' })).toEqual([]);
    expect(localReports({ getItem: () => '{"a": 1}' })).toEqual([]);
  });
});

describe('sendReport', () => {
  it('posts the report as JSON, false without a server', async () => {
    /** @type {{url: string, init: RequestInit}[]} */
    const calls = [];
    const ok = await sendReport(async (url, init) => (calls.push({ url, init }), { ok: true }), report());
    expect(ok).toBe(true);
    expect(calls[0].url).toBe('reports');
    expect(JSON.parse(String(calls[0].init.body)).kind).toBe('hole');
    expect(await sendReport(async () => ({ ok: false }), report())).toBe(false);
    expect(
      await sendReport(async () => {
        throw new Error('offline');
      }, report()),
    ).toBe(false);
  });
});
