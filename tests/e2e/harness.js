// @ts-check
/**
 * Runs the game frame by frame in a browser test: time, dates and chance are frozen, and a frame is drawn
 * only when the test asks for it, so that the same code always gives the same image. Nothing of the game
 * is changed for the tests.
 */
import { existsSync } from 'node:fs';
import { join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

/** @typedef {import('@playwright/test').Page} Page */
/** @typedef {{milliseconds: number, drawCalls: number, triangles: number}} FrameCost */

export const REPOSITORY = fileURLToPath(new URL('../..', import.meta.url));

/** The day of every test, in the calendar of the committed timetable: change it when a rebuild ends it. */
const TEST_DATE = '2026-12-01T10:00:00+01:00';

/** Game time between two frames (ms). */
export const FRAME_INTERVAL = 1000 / 30;

/**
 * Runs in the page before its scripts: freezes what changes from run to run, and counts what is drawn.
 * @param {number} today time of every date of the page (ms)
 */
function freeze(today) {
  const realNow = performance.now.bind(performance);
  Object.assign(window, { __now: realNow });
  let now = 0;
  /** @type {FrameRequestCallback[]} */
  let callbacks = [];
  const cost = { drawCalls: 0, triangles: 0 };

  // one sequence per source file: with a single one, any new object of the scene (Three.js draws a random
  // identifier for each) would move every car and pedestrian of the pictures
  /** @type {Map<string, number>} */
  const seeds = new Map();
  Math.random = () => {
    const { stackTraceLimit } = Error;
    Error.stackTraceLimit = 2;
    const caller = new Error().stack?.split('\n')[2]?.match(/[^/ (]+\.js/)?.[0] ?? '';
    Error.stackTraceLimit = stackTraceLimit;
    const seed = ((seeds.get(caller) ?? 1) * 48271) % 2147483647;
    seeds.set(caller, seed);
    return seed / 2147483647;
  };
  performance.now = () => now;
  window.requestAnimationFrame = (callback) => callbacks.push(callback);
  const RealDate = Date;
  window.Date = /** @type {DateConstructor} */ (
    new Proxy(RealDate, {
      construct: (target, given) => Reflect.construct(target, given.length ? given : [today]),
      get: (target, key) => (key === 'now' ? () => today : Reflect.get(target, key)),
    })
  );

  /** @param {number} mode @param {number} vertices @param {number} [instances] */
  const count = (mode, vertices, instances = 1) => {
    cost.drawCalls++;
    if (mode === WebGL2RenderingContext.TRIANGLES) cost.triangles += (vertices / 3) * instances;
  };
  const gl = WebGL2RenderingContext.prototype;
  const { drawArrays, drawElements, drawArraysInstanced, drawElementsInstanced } = gl;
  gl.drawArrays = function (mode, first, vertices) {
    count(mode, vertices);
    drawArrays.call(this, mode, first, vertices);
  };
  gl.drawElements = function (mode, vertices, type, offset) {
    count(mode, vertices);
    drawElements.call(this, mode, vertices, type, offset);
  };
  gl.drawArraysInstanced = function (mode, first, vertices, instances) {
    count(mode, vertices, instances);
    drawArraysInstanced.call(this, mode, first, vertices, instances);
  };
  gl.drawElementsInstanced = function (mode, vertices, type, offset, instances) {
    count(mode, vertices, instances);
    drawElementsInstanced.call(this, mode, vertices, type, offset, instances);
  };

  /** @param {number} frames @param {number} interval game time between them (ms) @returns {FrameCost[]} */
  const drawFrames = (frames, interval) => {
    const view = /** @type {HTMLCanvasElement} */ (document.getElementById('view'));
    const context = /** @type {WebGL2RenderingContext} */ (view.getContext('webgl2'));
    const pixel = new Uint8Array(4);
    return Array.from({ length: frames }, () => {
      cost.drawCalls = cost.triangles = 0;
      const start = realNow();
      now += interval;
      const due = callbacks;
      callbacks = [];
      for (const callback of due) callback(now);
      // drawing is done in the background: reading a pixel waits for its end
      context.readPixels(0, 0, 1, 1, context.RGBA, context.UNSIGNED_BYTE, pixel);
      return { milliseconds: realNow() - start, ...cost };
    });
  };
  /**
   * The next frames, then the 3D view as a PNG data URL, read before the browser clears it.
   * @param {number} frames @param {number} interval
   */
  const drawPicture = (frames, interval) => {
    drawFrames(frames, interval);
    return /** @type {HTMLCanvasElement} */ (document.getElementById('view')).toDataURL('image/png');
  };
  Object.assign(window, { drawFrames, drawPicture });
}

/**
 * Prepares a page to run the game of a folder, frozen; returns the errors it meets, filled as they come.
 * The files are read from the disk: no server and no port, and nothing from the network.
 * @param {Page} page @param {string} [folder] a checkout of the repository
 */
export async function prepare(page, folder = REPOSITORY) {
  /** @type {string[]} */
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`${message.text()} ${message.location().url}`);
  });
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    const path = join(folder, normalize(decodeURIComponent(url.pathname)));
    return url.origin === ORIGIN && existsSync(path)
      ? route.fulfill({ path })
      : route.fulfill({ status: 404 });
  });
  await page.addInitScript(freeze, Date.parse(TEST_DATE));
  return errors;
}

const ORIGIN = 'http://bus17.test';

/** @param {Page} page @param {string} file page of the game, with its parameters */
export const open = (page, file) => page.goto(`${ORIGIN}/${file}`);

/**
 * Waits until the world is loaded, or fails with the error of the loading screen; then hides the page, which
 * the browser would otherwise display after every drawing: several seconds each time on the CI machines.
 * @param {Page} page
 */
export async function waitForGame(page) {
  const state = await page.waitForFunction(
    () => {
      const { error } = document.body.dataset;
      if (error) return { error };
      return document.getElementById('loading')?.hidden ? { error: '' } : null;
    },
    null,
    // not at every frame: the test draws them itself
    { polling: 200, timeout: 240_000 },
  );
  const { error } = /** @type {{error: string}} */ (await state.jsonValue());
  if (error) throw new Error(`the game did not load: ${error}`);
  await page.addStyleTag({ content: 'body, body * { visibility: hidden !important; }' });
}

/**
 * @typedef {object} FrameDrawing what `freeze` adds to the window of the page
 * @property {(frames: number, interval: number) => FrameCost[]} drawFrames
 * @property {(frames: number, interval: number) => string} drawPicture
 */

/**
 * Draws the next frames of the game and measures them.
 * @param {Page} page @param {number} frames @returns {Promise<FrameCost[]>}
 */
export const drawFrames = (page, frames) =>
  page.evaluate(
    ([count, interval]) =>
      /** @type {FrameDrawing} */ (/** @type {unknown} */ (window)).drawFrames(count, interval),
    [frames, FRAME_INTERVAL],
  );

/**
 * Draws the next frames of the game and returns the last one, the 3D view alone, as a PNG file.
 * @param {Page} page @param {number} frames
 */
export async function drawPicture(page, frames) {
  const url = await page.evaluate(
    ([count, interval]) =>
      /** @type {FrameDrawing} */ (/** @type {unknown} */ (window)).drawPicture(count, interval),
    [frames, FRAME_INTERVAL],
  );
  return Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');
}
