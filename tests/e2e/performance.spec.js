// @ts-check
/**
 * Performance test (#19): the same drive in this version and in the one before it, on the same machine, in
 * turns. Machines differ too much for a budget in milliseconds. PERFORMANCE_BASE is the folder of a checkout
 * of the version before.
 */
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { FRAME_TIME_BUDGET, compareFrameTimes, median } from './frameTimes.js';
import { drawFrames, open, prepare, waitForGame } from './harness.js';

const BASE = process.env.PERFORMANCE_BASE;
/** Shaders are compiled during the first frames. */
const WARM_UP_FRAMES = 4;
// few frames: on the CI machines one took 0.5 to 3 s, always the same time within 5 % during a run, but
// now and then one is held for up to a minute; the median of a round ignores it
const ROUNDS = 4;
const FRAMES_PER_ROUND = 3;

const DRIVE = 'line=17&route=0&dep=10:00&day=20261201&date=20261201&weather=dry&auto&s=3000&ff=20';
const VIEWS = { outside: DRIVE, cab: `${DRIVE}&cam=3` };

for (const [view, query] of Object.entries(VIEWS))
  test(`frame time of the bus, ${view}`, async ({ browser }) => {
    test.skip(!BASE, 'PERFORMANCE_BASE is not set');
    const versions = await Promise.all(
      [resolve(BASE ?? ''), undefined].map(async (folder) => {
        const page = await browser.newPage();
        await prepare(page, folder);
        await open(page, `hd2d.html?${query}`);
        await waitForGame(page);
        await drawFrames(page, WARM_UP_FRAMES);
        return { page, rounds: /** @type {import('./harness.js').FrameCost[][]} */ ([]) };
      }),
    );
    for (let round = 0; round < ROUNDS; round++)
      for (const version of round % 2 ? versions : versions.toReversed())
        version.rounds.push(await drawFrames(version.page, FRAMES_PER_ROUND));

    const [before, after] = versions.map(({ rounds }) => rounds.map((r) => r.map((f) => f.milliseconds)));
    const result = compareFrameTimes(before, after);
    /** @param {'drawCalls' | 'triangles'} what */
    const counts = (what) =>
      versions.map(({ rounds }) => Math.round(median(rounds.flat().map((f) => f[what])))).join(' -> ');
    const report =
      `${view}: ${result.before.toFixed(0)} -> ${result.after.toFixed(0)} ms per frame ` +
      `(x${result.ratio.toFixed(2)}, budget x${FRAME_TIME_BUDGET}), draw calls ${counts('drawCalls')}, ` +
      `triangles ${counts('triangles')}`;
    console.log(report);
    expect(result.within, report).toBe(true);
    for (const { page } of versions) await page.close();
  });
