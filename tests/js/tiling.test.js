// @ts-check
import { describe, expect, it } from 'vitest';
import {
  buildOrder,
  rectDistance,
  tileLevels,
  tileRect,
  tilesNear,
  tilesToDrop,
  tilesToStream,
} from '../../src/hd2d/tiling.js';
import { SETTINGS } from './fixtures.js';

const p = {
  ...SETTINGS.tiles,
  loadRadius: 1000,
  unloadRadius: 1200,
  fineGroundDistance: 500,
  streetDistance: 600,
  treeDistance: 400,
  roadsideDistance: 300,
};

describe('rectDistance', () => {
  const rect = { x0: 0, y0: 0, x1: 500, y1: 500 };

  it('is zero inside and measures to the nearest edge or corner outside', () => {
    expect(rectDistance(rect, 250, 250)).toBe(0);
    expect(rectDistance(rect, 600, 250)).toBe(100);
    expect(rectDistance(rect, 250, -40)).toBe(40);
    expect(rectDistance(rect, -30, 540)).toBe(50);
  });
});

describe('tileLevels', () => {
  it('shows more layers the nearer the tile', () => {
    expect(tileLevels(0, p)).toEqual({
      keep: true,
      want: true,
      fineGround: true,
      streets: true,
      trees: true,
      roadside: true,
    });
    expect(tileLevels(450, p)).toMatchObject({
      fineGround: true,
      streets: true,
      trees: false,
      roadside: false,
    });
    expect(tileLevels(550, p)).toMatchObject({ fineGround: false, streets: true });
    expect(tileLevels(800, p)).toMatchObject({ want: true, streets: false });
  });

  it('keeps a built tile a little beyond the load radius, then frees it', () => {
    expect(tileLevels(1100, p)).toMatchObject({ want: false, keep: true });
    expect(tileLevels(1300, p)).toMatchObject({ want: false, keep: false });
  });
});

describe('buildOrder', () => {
  const tiles = [0, 1, 2, 3, 4].map((i) => ({
    key: `${i}_0`,
    rect: { x0: i * 500, y0: 0, x1: i * 500 + 500, y1: 500 },
  }));

  it('builds the wanted tiles that are not built yet, nearest first', () => {
    // the bus in tile 2: tiles 1 and 3 touch it, 0 and 4 are 500 m away, all within 1000 m
    expect(buildOrder(tiles, new Set(['2_0']), [{ x: 1250, y: 250 }], p)).toEqual([
      '1_0',
      '3_0',
      '0_0',
      '4_0',
    ]);
    expect(buildOrder(tiles, new Set(), [{ x: -1600, y: 250 }], p)).toEqual([]);
  });

  it('builds around every player, by the distance to the nearest one (#51)', () => {
    // one bus far to the west wants nothing; the other in tile 4 wants the tiles within 1000 m of it
    const points = [
      { x: -1600, y: 250 },
      { x: 2250, y: 250 },
    ];
    expect(buildOrder(tiles, new Set(['4_0']), points, p)).toEqual(['3_0', '2_0']);
    expect(buildOrder(tiles, new Set(), [], p)).toEqual([]);
  });
});

describe('tilesNear', () => {
  const index = { x0: 0, y0: 0, size: 100, tiles: ['0_0', '1_0', '2_0', '3_0', '0_1', '3_3'] };
  /** @param {number[]} xs @param {number[]} ys */
  const route = (xs, ys) => ({ x: xs, y: ys, n: xs.length });

  it('keeps the existing tiles within the margin of a route point, in the order of the index', () => {
    expect(tilesNear(index, [route([50, 150], [50, 50])], 20)).toEqual(['0_0', '1_0']);
    expect(tilesNear(index, [route([150], [50])], 60)).toEqual(['0_0', '1_0', '2_0']);
  });

  it('needs a tile to exist and to be really near, not only in the square around the point', () => {
    // (290, 290) is 10 m from 3_3 on each axis: 14 m away
    expect(tilesNear(index, [route([290], [290])], 12)).toEqual([]);
    expect(tilesNear(index, [route([290], [290])], 15)).toEqual(['3_3']);
    expect(tilesNear(index, [route([450], [50]), route([50], [150])], 60)).toEqual(['0_0', '3_0', '0_1']);
  });
});

describe('tiles loaded on the way (#149)', () => {
  const index = { x0: 0, y0: 0, size: 500, tiles: ['0_0', '1_0', '2_0', '5_5', '0_1'] };

  it('loads the tiles of the index near the viewer, nearest first, not those loaded', () => {
    const loaded = new Set(['0_0']);
    expect(tilesToStream(index, loaded, [{ x: 1200, y: 250 }], 600)).toEqual(['2_0', '1_0']);
    expect(tilesToStream(index, loaded, [{ x: 1200, y: 250 }], 100)).toEqual(['2_0']);
    // not in the index: no data, the natural terrain stays
    expect(tilesToStream(index, new Set(), [{ x: 1200, y: 1200 }], 200)).toEqual([]);
  });

  it('loads around every viewer, each tile once, by the nearest viewer (#51)', () => {
    const points = [
      { x: 1200, y: 250 },
      { x: 2800, y: 2800 },
    ];
    expect(tilesToStream(index, new Set(['0_0']), points, 100)).toEqual(['2_0', '5_5']);
    expect(tilesToStream(index, new Set(['0_0']), [...points, { x: 1300, y: 250 }], 300)).toEqual([
      '2_0',
      '5_5',
      '1_0',
    ]);
  });

  it('drops the tiles loaded on the way once far', () => {
    expect(tilesToDrop(index, ['1_0', '5_5'], [{ x: 0, y: 0 }], 1000)).toEqual(['5_5']);
    // a tile stays while one of the players is near it (#51)
    expect(
      tilesToDrop(
        index,
        ['1_0', '5_5'],
        [
          { x: 0, y: 0 },
          { x: 2700, y: 2700 },
        ],
        1000,
      ),
    ).toEqual([]);
    expect(tileRect(index, '1_0')).toEqual({ x0: 500, y0: 0, x1: 1000, y1: 500 });
  });
});
