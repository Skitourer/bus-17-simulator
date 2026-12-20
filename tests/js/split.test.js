import { describe, expect, it } from 'vitest';
import { mapFrame, splitRender, splitScreen, viewAt } from '../../src/hd2d/split.js';

/** Area of the views and the map, to check that they cover the screen. @param {ReturnType<typeof splitScreen>} s */
const area = (s) => [...s.views, ...(s.map ? [s.map] : [])].reduce((sum, r) => sum + r.w * r.h, 0);

describe('splitScreen (#51)', () => {
  it('gives the whole screen to one player', () => {
    expect(splitScreen(1, 1280, 720, false)).toEqual({ views: [{ x: 0, y: 0, w: 1280, h: 720 }], map: null });
  });

  it('puts two players one above the other, or side by side', () => {
    expect(splitScreen(2, 1280, 721, false).views).toEqual([
      { x: 0, y: 0, w: 1280, h: 361 },
      { x: 0, y: 361, w: 1280, h: 360 },
    ]);
    expect(splitScreen(2, 1281, 720, true).views).toEqual([
      { x: 0, y: 0, w: 641, h: 720 },
      { x: 641, y: 0, w: 640, h: 720 },
    ]);
  });

  it('puts three and four players in a 2×2 grid, the map in the cell left by three', () => {
    const three = splitScreen(3, 1280, 720, true);
    expect(three.views.map((r) => [r.x, r.y])).toEqual([
      [0, 0],
      [640, 0],
      [0, 360],
    ]);
    expect(three.map).toEqual({ x: 640, y: 360, w: 640, h: 360 });
    const four = splitScreen(4, 1281, 721, false);
    expect(four.views).toHaveLength(4);
    expect(four.map).toBeNull();
    expect(area(four)).toBe(1281 * 721);
    expect(area(three)).toBe(1280 * 720);
  });
});

describe('viewAt (#51)', () => {
  it('finds the view under the pointer, none on the map cell', () => {
    const three = splitScreen(3, 1280, 720, false);
    expect(viewAt(three, 10, 10)).toBe(0);
    expect(viewAt(three, 640, 10)).toBe(1);
    expect(viewAt(three, 10, 700)).toBe(2);
    expect(viewAt(three, 1000, 700)).toBe(-1);
    expect(viewAt(splitScreen(1, 1280, 720, false), 1279, 719)).toBe(0);
  });
});

describe('mapFrame (#51)', () => {
  it('centres the map between the players at the chosen zoom when they fit', () => {
    expect(
      mapFrame(
        [
          { x: 0, y: 0 },
          { x: 100, y: 40 },
        ],
        300,
        200,
        0.6,
        20,
      ),
    ).toEqual({ x: 50, y: 20, zoom: 0.6 });
  });

  it('zooms out until players far apart fit inside the margins', () => {
    const frame = mapFrame(
      [
        { x: -1000, y: 0 },
        { x: 1000, y: 100 },
      ],
      300,
      200,
      0.6,
      20,
    );
    expect(frame.zoom).toBeCloseTo(260 / 2000);
    expect(frame.x).toBe(0);
  });

  it('keeps the chosen zoom for one point', () => {
    expect(mapFrame([{ x: 5, y: 7 }], 300, 200, 2, 20)).toEqual({ x: 5, y: 7, zoom: 2 });
  });
});

describe('splitRender', () => {
  const render = { viewDistance: 45000, fogNear: 900, fogFar: 26000 };
  const split = { fromViews: 3, viewDistance: 9000, fogNear: 900, fogFar: 6000, mirrorInterval: 2 };

  it('keeps the solo and two-view settings', () => {
    expect(splitRender(render, split, 1)).toEqual({ ...render, mirrorInterval: 1 });
    expect(splitRender(render, split, 2)).toEqual({ ...render, mirrorInterval: 1 });
  });

  it('brings the horizon nearer and draws the mirrors less often from three views on', () => {
    expect(splitRender(render, split, 3)).toEqual({
      viewDistance: 9000,
      fogNear: 900,
      fogFar: 6000,
      mirrorInterval: 2,
    });
    expect(splitRender(render, split, 4).viewDistance).toBe(9000);
  });

  it('never draws farther than the chosen view distance', () => {
    const near = { viewDistance: 9000, fogNear: 500, fogFar: 4000 };
    expect(splitRender(near, split, 4)).toEqual({ ...near, mirrorInterval: 2 });
  });
});
