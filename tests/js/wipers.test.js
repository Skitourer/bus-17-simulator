// @ts-check
import { describe, expect, it } from 'vitest';
import {
  Glass,
  WiperStalk,
  bladeAngle,
  buildUpRate,
  cellWeights,
  glassBlades,
  nextWiperMode,
  strokeTravel,
} from '../../src/hd2d/wipers.js';
import { SETTINGS } from './fixtures.js';

const W = SETTINGS.wipers;

/** Index of the cell nearest a point of the glass (glass units, y up from the bottom). */
function cellAt(/** @type {Glass} */ glass, /** @type {number} */ x, /** @type {number} */ y, aspect = 1) {
  const i = Math.min(glass.columns - 1, Math.floor((x / aspect) * glass.columns));
  const j = Math.min(glass.rows - 1, Math.floor((1 - y) * glass.rows));
  return j * glass.columns + i;
}

/** Run the stalk for `seconds` in small steps, wiping the glass, and count the strokes heard. */
function run(
  /** @type {WiperStalk} */ stalk,
  /** @type {Glass} */ glass,
  /** @type {number} */ seconds,
  rate = 0,
  dt = 1 / 60,
) {
  let strokes = 0;
  for (let t = 0; t < seconds; t += dt) {
    const from = stalk.travel;
    if (stalk.step(dt)) strokes++;
    glass.step(dt, rate, from, stalk.travel);
  }
  return strokes;
}

describe('nextWiperMode', () => {
  it('goes from off to intermittent to fast and back to off', () => {
    expect(nextWiperMode('off')).toBe('intermittent');
    expect(nextWiperMode('intermittent')).toBe('fast');
    expect(nextWiperMode('fast')).toBe('off');
  });
});

describe('blades', () => {
  it('gives the bus two blades side by side and the tram one in the middle', () => {
    const bus = glassBlades(W.bus);
    expect(bus).toHaveLength(2);
    expect(bus[0].x).toBeLessThan(bus[1].x);
    const tram = glassBlades(W.tram);
    expect(tram).toHaveLength(1);
    expect(tram[0].x).toBeCloseTo(W.tram.width / W.tram.height / 2);
  });

  it('goes up and back over a cycle, parked at both ends', () => {
    expect(strokeTravel(0)).toBeCloseTo(0);
    expect(strokeTravel(0.5)).toBeCloseTo(1);
    expect(strokeTravel(1)).toBeCloseTo(0);
    const [blade] = glassBlades(W.bus);
    expect(bladeAngle(blade, 0)).toBe(W.bus.parkAngle);
    expect(bladeAngle(blade, 1)).toBe(W.bus.endAngle);
  });
});

describe('buildUpRate', () => {
  it('builds nothing on dry glass or in a tunnel, more snow or rain at speed', () => {
    expect(buildUpRate('dry', 10, false, W)).toBe(0);
    expect(buildUpRate('rain', 10, true, W)).toBe(0);
    expect(buildUpRate('rain', 0, false, W)).toBe(W.rainRate);
    expect(buildUpRate('snow', 0, false, W)).toBe(W.snowRate);
    expect(buildUpRate('rain', 14, false, W)).toBeGreaterThan(1.5 * W.rainRate);
    expect(buildUpRate('rain', -14, false, W)).toBe(buildUpRate('rain', 14, false, W));
  });
});

describe('cellWeights', () => {
  it('piles the snow up at the bottom and the sides of the glass', () => {
    const columns = 20,
      rows = 10;
    const snow = cellWeights(columns, rows, 'snow', W),
      rain = cellWeights(columns, rows, 'rain', W);
    /** @param {Float32Array} w @param {number} j @param {number} i0 @param {number} i1 */
    const mean = (w, j, i0, i1) => {
      let sum = 0;
      for (let i = i0; i < i1; i++) sum += w[j * columns + i];
      return sum / (i1 - i0);
    };
    expect(mean(snow, rows - 1, 0, columns)).toBeGreaterThan(1.5 * mean(snow, 0, 0, columns));
    expect(mean(snow, 4, 0, 3)).toBeGreaterThan(mean(snow, 4, 8, 12));
    expect(mean(rain, rows - 1, 0, columns) / mean(rain, 0, 0, columns)).toBeLessThan(1.5);
    expect(Math.min(...rain)).toBeGreaterThan(0);
  });

  it('is the same at every game', () => {
    expect(cellWeights(8, 4, 'rain', W)).toEqual(cellWeights(8, 4, 'rain', W));
  });
});

describe('WiperStalk', () => {
  it('starts a stroke at once when switched on, and parks after its cycle when switched off', () => {
    const stalk = new WiperStalk(W);
    stalk.press();
    expect(stalk.step(0.01)).toBe(true);
    expect(stalk.travel).toBeGreaterThan(0);
    stalk.press();
    stalk.press();
    expect(stalk.mode).toBe('off');
    for (let t = 0; t < 3; t += 0.05) stalk.step(0.05);
    expect(stalk.travel).toBe(0);
    expect(stalk.step(1)).toBe(false);
    expect(stalk.travel).toBe(0);
  });

  it('pauses between two cycles when intermittent, never when fast', () => {
    const glass = new Glass(W.bus, W, 'dry');
    const intermittent = new WiperStalk(W);
    intermittent.press();
    const span = 2 * (W.intermittentCycle + W.intermittentPause);
    // two strokes (up and back) per cycle
    expect(run(intermittent, glass, span - 0.1)).toBe(4);
    const fast = new WiperStalk(W);
    fast.press();
    fast.press();
    expect(fast.mode).toBe('fast');
    expect(run(fast, glass, 3 * W.fastCycle - 0.1)).toBe(6);
  });
});

describe('Glass', () => {
  it('builds up evenly without the wipers, to blind at most', () => {
    const glass = new Glass(W.bus, W, 'rain');
    glass.step(10, W.rainRate, 0, 0);
    const mean = glass.cover.reduce((a, b) => a + b, 0) / glass.cover.length;
    expect(mean).toBeCloseTo(10 * W.rainRate, 2);
    glass.step(1000, W.rainRate, 0, 0);
    expect(Math.max(...glass.cover)).toBe(1);
    expect(glass.side).toBe(1);
  });

  it('clears only what the blades sweep: the top corners and the side windows stay covered', () => {
    const aspect = W.bus.width / W.bus.height;
    const glass = new Glass(W.bus, W, 'rain');
    glass.step(1000, W.rainRate, 0, 0);
    glass.wipe(0, 1);
    const [left, right] = glass.blades;
    // above each pivot, within reach of its blade
    expect(glass.cover[cellAt(glass, left.x, 0.5, aspect)]).toBeCloseTo(W.rainResidual);
    expect(glass.cover[cellAt(glass, right.x, 0.5, aspect)]).toBeCloseTo(W.rainResidual);
    // the top corners are out of reach
    expect(glass.cover[cellAt(glass, 0.01, 0.99, aspect)]).toBe(1);
    expect(glass.cover[cellAt(glass, aspect - 0.01, 0.99, aspect)]).toBe(1);
    expect(glass.side).toBe(1);
  });

  it('clears the whole arc a blade moved through in one step, not only where it stopped', () => {
    const tram = new Glass(W.tram, W, 'rain');
    const [blade] = tram.blades;
    tram.step(1000, W.rainRate, 0, 0);
    // a big step at a low frame rate: from parked to the middle of the stroke
    tram.step(0, 0, 0, 0.5);
    const middle = bladeAngle(blade, 0.5);
    const between = (W.tram.parkAngle + middle) / 2;
    const r = (blade.inner + blade.length) / 2;
    const x = blade.x + r * Math.cos(between),
      y = blade.y + r * Math.sin(between);
    expect(tram.cover[cellAt(tram, x, y, W.tram.width / W.tram.height)]).toBeCloseTo(W.rainResidual);
    // beyond where the blade stopped, still covered
    const beyond = middle + 0.4;
    const bx = blade.x + r * Math.cos(beyond),
      by = blade.y + r * Math.sin(beyond);
    expect(tram.cover[cellAt(tram, bx, by, W.tram.width / W.tram.height)]).toBe(1);
  });

  it('keeps building up outside the swept area while the wipers run', () => {
    const glass = new Glass(W.bus, W, 'snow');
    const stalk = new WiperStalk(W);
    stalk.press();
    stalk.press();
    run(stalk, glass, 30, buildUpRate('snow', 10, false, W));
    const aspect = W.bus.width / W.bus.height;
    const [left] = glass.blades;
    expect(glass.cover[cellAt(glass, aspect - 0.01, 0.99, aspect)]).toBe(1);
    expect(glass.cover[cellAt(glass, left.x, 0.5, aspect)]).toBeLessThan(0.3);
  });

  it('leaves dry glass dry, the blades sweeping it', () => {
    const glass = new Glass(W.bus, W, 'dry');
    const stalk = new WiperStalk(W);
    stalk.press();
    run(stalk, glass, 10, buildUpRate('dry', 10, false, W));
    expect(Math.max(...glass.cover)).toBe(0);
    expect(glass.side).toBe(0);
  });
});
