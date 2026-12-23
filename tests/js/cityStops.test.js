// @ts-check
import { describe, expect, it } from 'vitest';
import { mergeStops, networkStops, polesAround } from '../../src/hd2d/cityStops.js';
import { placeStop, TileKerbs } from '../../src/hd2d/kerb.js';
import { straightTrack } from './fixtures.js';

/** @param {number} x @param {number} h @param {string} line @param {boolean} [tram] */
const at = (x, h, line, tram = false) => ({ x, y: 0, h, tram, lines: [line] });

describe('mergeStops', () => {
  it('keeps one pole for the lines that stop at the same place', () => {
    const stops = [at(0, 0, '17'), at(10, 0.2, 'C1'), at(12, 0, '17'), at(200, 0, 'C1')];
    expect(mergeStops(stops, 25).map(({ x, lines }) => [x, lines])).toEqual([
      [0, ['17', 'C1']],
      [200, ['C1']],
    ]);
    // the stops given are left as they were
    expect(stops[0].lines).toEqual(['17']);
  });

  it('keeps both sides of a street, and a tram platform beside a bus stop', () => {
    expect(mergeStops([at(0, 0, '17'), at(5, Math.PI, '17'), at(3, 0, 'A', true)], 25)).toHaveLength(3);
  });

  it('merges across the edge of a search square', () => {
    expect(mergeStops([at(24, 0, '17'), at(26, 0, '18'), at(-1, 0, '19')], 25)).toHaveLength(2);
  });
});

describe('networkStops', () => {
  it('places the stops of every line on its route, with the way it goes there', () => {
    const route = { xy: [0, 0, 20, 0, 40, 0, 60, 0], stops: [0, 0, 60, 90] };
    const back = { xy: [60, 0, 40, 0, 20, 0, 0, 0], stops: [0, 0, 60, 90] };
    const stops = networkStops(
      {
        step: 20,
        lines: [
          { id: '17', routes: [route, back] },
          { id: '18', routes: [route] },
          { id: 'A', mode: 'tram', routes: [route] },
        ],
      },
      25,
    );
    expect(stops.filter((stop) => !stop.tram && stop.x === 60).map(({ h, lines }) => [h, lines])).toEqual([
      [0, ['17', '18']],
      [Math.PI, ['17']],
    ]);
    expect(stops.filter((stop) => stop.tram)).toHaveLength(2);
  });
});

describe('polesAround', () => {
  const track = straightTrack(2000);
  track.stops = [100, 900].map((s, k) => ({
    ...{ name: 'AB'[k], commune: 'V', off: 0, y: -3, t: k * 100 },
    ...{ s, x: s },
  }));
  // a kerb 4 m right of the route (heading east), on the tile of the stop A only
  const index = { x0: 0, y0: -500, size: 500 };
  const tiles = new Map([['0_0', { kerbs: [[0, 4960, 5000, 4960]] }]]);
  const kerbs = new TileKerbs(tiles, index, 16);
  const params = { kerbSearch: 12, shelterSetback: 1.5, laneOffset: 0, bodyWidth: 2.5 };
  const place = (
    /** @type {Parameters<typeof placeStop>[0]} */ route,
    /** @type {{s: number, x: number, y: number}} */ stop,
  ) => placeStop(route, stop, kerbs, params);
  const bus = { track, departures: [0] };

  it('stands at the kerb, with every line that stops there', () => {
    const directions = [
      { ...bus, line: '17' },
      { ...bus, line: 'C1' },
    ];
    const poles = polesAround(directions, 100, 0, 300, place, 25);
    expect(poles).toHaveLength(1);
    expect(poles[0]).toMatchObject({ name: 'A', lines: ['17', 'C1'], tram: false });
    expect(poles[0].y).toBeCloseTo(-4);
    expect(poles[0].shelterY).toBeCloseTo(-5.5);
  });

  it('finds the kerbs of a tile loaded since', () => {
    const far = () => polesAround([{ ...bus, line: '17' }], 900, 0, 300, place, 25)[0].y;
    expect(far()).toBeCloseTo(-3);
    tiles.set('1_0', { kerbs: [[0, 4950, 5000, 4950]] });
    expect(far()).toBeCloseTo(-5);
  });

  it('stands on the platform of a tram stop, where people wait', () => {
    const waits = [
      { x: 100, y: 6, h: Math.PI },
      { x: 900, y: 6, h: 0 },
    ];
    const poles = polesAround([{ ...bus, line: 'A', tram: true, waits }], 100, 0, 300, place, 25);
    expect(poles).toEqual([
      { x: 100, y: 6, h: Math.PI, shelterX: 100, shelterY: 6, tram: true, name: 'A', lines: ['A'] },
    ]);
  });
});
