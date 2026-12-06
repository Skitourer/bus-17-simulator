// @ts-check
import { describe, expect, it } from 'vitest';
import { LoadProgress } from '../../src/hd2d/loading.js';

const WEIGHTS = { data: 10, tiles: 50, lines: 15, world: 25 };

/** @returns {{progress: LoadProgress, shown: number[]}} */
function progress() {
  /** @type {number[]} */
  const shown = [];
  return { progress: new LoadProgress(WEIGHTS, (p) => shown.push(p)), shown };
}

describe('LoadProgress', () => {
  it('adds the done stages and the part of the current one', () => {
    const { progress: p, shown } = progress();
    p.step('data', 1, 2);
    p.step('tiles', 25, 100);
    p.step('world', 0, 1);
    p.step('world', 1, 1);
    expect(shown).toEqual([5, 22, 75, 100]);
  });

  it('never goes back nor repeats a percentage', () => {
    const { progress: p, shown } = progress();
    p.step('tiles', 10, 10);
    p.step('data', 1, 1);
    p.step('tiles', 10, 10);
    p.step('lines', 0, 0);
    expect(shown).toEqual([60, 75]);
    expect(p.percent).toBe(75);
  });

  it('counts promises as they settle, failed ones too', async () => {
    const { progress: p, shown } = progress();
    const tracked = p.track('data', [Promise.resolve(1), Promise.reject(new Error('x'))]);
    expect(await tracked[0]).toBe(1);
    await expect(tracked[1]).rejects.toThrow('x');
    expect(shown).toEqual([5, 10]);
  });

  it('refuses weights adding up to nothing', () => {
    expect(() => new LoadProgress({ data: 0, tiles: 0, lines: 0, world: 0 }, () => {})).toThrow();
  });
});
