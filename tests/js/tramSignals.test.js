// @ts-check
import { describe, expect, it } from 'vitest';
import {
  calledGroups,
  distinctPoles,
  limitAt,
  nextLimit,
  nextSignal,
  runAtStop,
  speedLimits,
  tramStopLines,
} from '../../src/hd2d/tramSignals.js';
import { Track } from '../../src/world/track.js';

/** A straight track eastwards along y = 0 from x = 0 to x = 400, sampled every 5 m. */
function straightTrack() {
  const pts = [];
  for (let x = 0; x <= 400; x += 5) pts.push(x, 0, 200);
  return new Track(/** @type {any} */ ({ pts, stops: [] }), 5);
}

describe('speed limits', () => {
  it('turns km/h into m/s and fills the unknown limits', () => {
    expect([...speedLimits([36, 0], 54)]).toEqual([10, 15]);
  });

  it('keeps the lowest limit under the whole tram', () => {
    const limits = Float64Array.from([20, 20, 10, 10, 20, 20, 20, 20]);
    expect(limitAt(limits, 5, 5, 4)).toBe(20);
    expect(limitAt(limits, 5, 10, 4)).toBe(10);
    // the back of a 12 m tram is still on the slow stretch
    expect(limitAt(limits, 5, 25, 12)).toBe(10);
    expect(limitAt(limits, 5, 32, 12)).toBe(20);
    expect(limitAt(limits, 5, 1000, 12)).toBe(20);
  });
});

describe('nextLimit', () => {
  const limits = Float64Array.from([20, 20, 20, 15, 15, 20, 10, 20]);

  it('finds the next lower limit ahead and the distance to it (#190)', () => {
    expect(nextLimit(limits, 5, 2, 20, 100)).toEqual({ limit: 15, distance: 13 });
    // already on the 15 m/s stretch: the next lower one is 10
    expect(nextLimit(limits, 5, 16, 15, 100)).toEqual({ limit: 10, distance: 14 });
  });

  it('finds nothing beyond the reach, nor past the end of the track', () => {
    expect(nextLimit(limits, 5, 2, 20, 10)).toBeNull();
    expect(nextLimit(limits, 5, 31, 10, 100)).toBeNull();
    expect(nextLimit(limits, 5, 1000, 20, 100)).toBeNull();
  });
});

describe('tram stop lines', () => {
  const rail = straightTrack();
  const junctions = [
    { xs: [200], ys: [3], reach: 10 },
    { xs: [1000], ys: [0], reach: 10 },
  ];

  it('stand where the track enters a junction, with the pole on its right', () => {
    const lines = tramStopLines(rail, junctions, 2, 40);
    expect(lines).toHaveLength(1);
    const [line] = lines;
    expect(line.group).toBe(0);
    expect(line.s).toBeCloseTo(195);
    expect(line.clear).toBeCloseTo(210);
    expect(line.x).toBeCloseTo(195);
    expect(line.y).toBeCloseTo(-2);
    // the height of the rail, not of the ground: on a bridge the pole stands on the deck
    expect(line.z).toBeCloseTo(200);
  });

  it('call the junction from a distance until the back of the tram has cleared it', () => {
    const lines = tramStopLines(rail, junctions, 2, 40);
    expect(calledGroups(lines, 50, 30, 120)).toEqual(new Set());
    expect(calledGroups(lines, 80, 30, 120)).toEqual(new Set([0]));
    expect(calledGroups(lines, 235, 30, 120)).toEqual(new Set([0]));
    expect(calledGroups(lines, 245, 30, 120)).toEqual(new Set());
  });

  it('tell when the tram passes its signal at stop', () => {
    const lines = tramStopLines(rail, junctions, 2, 40);
    expect(runAtStop(lines, 190, 196, () => 'stop')?.group).toBe(0);
    expect(runAtStop(lines, 190, 196, () => 'go')).toBeNull();
    expect(runAtStop(lines, 196, 200, () => 'stop')).toBeNull();
  });
});

describe('repeated tram signals (#235)', () => {
  const rail = straightTrack();
  // two nodes of one signal group 30 m apart: the track leaves the reach of the first before the second
  const twoNodes = [{ xs: [200, 230], ys: [0, 0], reach: 10 }];

  it('give one stop line to a junction the track leaves and enters again shortly after', () => {
    const lines = tramStopLines(rail, twoNodes, 2, 40);
    expect(lines).toHaveLength(1);
    expect(lines[0].s).toBeCloseTo(195);
    // the call lasts until the back of the tram leaves the last node
    expect(lines[0].clear).toBeCloseTo(240);
  });

  it('give two stop lines when the track comes back to the junction farther away', () => {
    const lines = tramStopLines(rail, twoNodes, 2, 5);
    expect(lines.map((l) => l.s)).toEqual([195, 225]);
  });

  /** @param {number} x @param {number} y @param {number} h @param {number} group */
  const pole = (x, y, h, group) => ({ s: 0, clear: 10, group, x, y, h, z: 200 });

  it('draw one pole where two routes on a shared trunk have one each', () => {
    // 1.5 m apart along the track: the positions round to different metres
    const poles = distinctPoles([pole(10.4, 0, 0, 3), pole(11.9, 0.1, 0.05, 3)], 5);
    expect(poles).toHaveLength(1);
  });

  it('keep the poles of the other direction and of another junction', () => {
    const poles = distinctPoles(
      [pole(10, 0, 0, 3), pole(11, 0, Math.PI, 3), pole(12, 0, 0, 4), pole(10, 0, -2 * Math.PI, 3)],
      5,
    );
    expect(poles.map((l) => [l.x, l.group])).toEqual([
      [10, 3],
      [11, 3],
      [12, 4],
    ]);
  });
});

describe('nextSignal', () => {
  /** @param {number} s @param {number} group */
  const line = (s, group) => ({ s, clear: s + 20, group });
  const lines = [line(100, 0), line(250, 1), line(600, 2)];

  it('gives the first signal ahead of the front and the distance left to it', () => {
    expect(nextSignal(lines, 40, 300)).toEqual({ line: lines[0], distance: 60 });
    expect(nextSignal(lines, 120, 300)).toEqual({ line: lines[1], distance: 130 });
  });

  it('keeps the signal the tram stands at, its front a little past the stop line', () => {
    expect(nextSignal(lines, 100.5, 300)).toEqual({ line: lines[0], distance: 0 });
  });

  it('shows nothing when the next signal is beyond the reach', () => {
    expect(nextSignal(lines, 260, 300)).toBeNull();
    expect(nextSignal([], 0, 300)).toBeNull();
  });
});
