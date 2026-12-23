// @ts-check
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildCastles,
  castleFootprint,
  hippedRoof,
  insideCastle,
  lookSettings,
  wallStretches,
} from '../../src/hd2d/castle.js';
import { landmarkWalls } from '../../src/hd2d/landmarkWalls.js';
import { skips } from '../../src/hd2d/landmarks.js';
import { SETTINGS } from './fixtures.js';
import landmarks from '../../data/grenoble/landmarks.json';

/** @param {number} x0 @param {number} y0 @param {number} x1 @param {number} y1 */
const rect = (x0, y0, x1, y1) => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];
const blind = { windows: [], dormers: [], arches: [] };
const front = { windows: [4, 10, 16], dormers: [[4, 2.2], [13, 4.6]], arches: [10] }; // prettier-ignore
/** @type {import('../../src/hd2d/castle.js').CastleData} a fictitious castle */
const castle = {
  name: 'Castle',
  level: [0, -5],
  storeys: [[3, 4, 5, 1], [6, 7, 9, 1.4]], // prettier-ignore
  blocks: [
    {
      ring: rect(0, 0, 20, 10),
      eave: 12,
      ridge: 16,
      hips: [4, 0],
      sides: [front, blind, blind, blind],
      shift: 0,
    },
    {
      ring: rect(0, 10, 6, 16),
      eave: 15,
      ridge: null,
      hips: [0, 0],
      sides: [blind, blind, blind, blind],
      shift: 0,
    },
  ],
  domes: [{ block: 1, top: 20, lantern_radius: 1, lantern_wall: 22, lantern_top: 24 }],
  towers: [{ centre: [-5, 0], radius: 3, wall: 12, top: 20, batter: 1 }],
  terraces: [
    { ring: rect(20, 0, 30, 10), tops: [0, 5, 5, 0], rails: [0], sides: [[1, { ...blind, windows: [5] }]] },
  ],
  chimneys: [{ ring: rect(9, 4, 10, 6), foot: 14, top: 18 }],
};
const data = { cable_car: { stations: [], pylons: [] }, towers: [], walls: [], castles: [castle] };

describe('wallStretches', () => {
  it('cuts a wall into render and columns of windows, end to end', () => {
    expect(wallStretches(10, [3, 5, 9.5], 2)).toEqual([
      [0, 2, false],
      [2, 4, true],
      [4, 6, true],
      [6, 8.5, false],
      [8.5, 10, true],
    ]);
    expect(wallStretches(10, [], 2)).toEqual([[0, 10, false]]);
  });
});

describe('hippedRoof', () => {
  it('ends in a hip on one side and in a gable on the other', () => {
    const { slopes, gables } = hippedRoof(castle.blocks[0], 0.5);
    expect(slopes).toHaveLength(3);
    // the hip rises from the eaves of side 1 to the end of the ridge, 4 m inside
    expect(slopes[2]).toEqual([[20.5, -0.5, 12], [20.5, 10.5, 12], [16, 5, 16]]); // prettier-ignore
    expect(gables).toEqual([[[0, 10, 12], [0, 0, 12], [0, 5, 16]]]); // prettier-ignore
  });

  it('may end in two gables', () => {
    const { slopes, gables } = hippedRoof({ ...castle.blocks[0], hips: [0, 0] }, 0);
    expect(slopes).toHaveLength(2);
    expect(gables).toHaveLength(2);
  });
});

describe('what stands on the ground', () => {
  it('blocks at the blocks, the terraces and the spread foot of the towers', () => {
    expect(castleFootprint(castle)).toHaveLength(3);
    const walls = landmarkWalls(data, { edges: [] }, { wallThickness: 1, pylonFoot: 1 });
    expect(walls).toHaveLength(4);
    expect(walls[3].ring[0]).toEqual([-1, 0]);
  });

  it('leaves out the buildings of the data in it', () => {
    expect(insideCastle([castle], 10, 5)).toBe(true);
    expect(insideCastle([castle], -5, 1)).toBe(true);
    expect(insideCastle([castle], 40, 5)).toBe(false);
    expect(skips(data, 25, 5)).toBe(true);
    expect(skips(data, 40, 5)).toBe(false);
    expect(insideCastle([{ ...castle, cover: rect(35, 0, 45, 10) }], 40, 5)).toBe(true);
  });
});

describe('buildCastles', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  /** @param {import('../../src/hd2d/castle.js').CastleData} c */
  const build = (c) => {
    const context = new Proxy({}, { get: () => () => {}, set: () => true });
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => context }) });
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const ground = /** @type {any} */ ({ h: () => 100 });
    const [group] = buildCastles(ground, [c], SETTINGS.castles).children;
    expect(error).not.toHaveBeenCalled();
    return group;
  };

  it('gives every point a place and its drawing, up to the lantern', () => {
    let top = 0;
    for (const child of build(castle).children) {
      const { position, uv } = /** @type {any} */ (child).geometry.attributes;
      expect(position.count).toBeGreaterThan(0);
      if (uv) expect(uv.count).toBe(position.count);
      for (const value of position.array) expect(Number.isFinite(value)).toBe(true);
      for (let k = 1; k < position.array.length; k += 3) top = Math.max(top, position.array[k]);
    }
    expect(top).toBeCloseTo(124 + SETTINGS.castles.finialHeight, 1);
  });

  it('draws a plain block with no mesh for what it does not have', () => {
    const block = { ...castle.blocks[0], hips: [4, 4], sides: [blind, blind, blind, blind] };
    const plain = { ...castle, blocks: [block], domes: [], towers: [], terraces: [], chimneys: [] };
    expect(build(plain).children.length).toBeLessThan(build(castle).children.length);
  });

  it('draws a plainer building under tiles, with brick chimneys and a flat roof', () => {
    const [block, link] = castle.blocks;
    const plain = {
      ...castle,
      domes: [],
      towers: [],
      terraces: [],
      blocks: [block, { ...link, ridge: 15.1 }],
    };
    /** @param {import('../../src/hd2d/castle.js').CastleData} c */
    const colours = (c) => build(c).children.map((m) => /** @type {any} */ (m).material.color.getHexString());
    const tiled = {
      ...plain,
      blocks: [block, { ...plain.blocks[1], flat: true }],
      look: /** @type {const} */ ('cream'),
      shapes: ['arch', 'shutters'],
    };
    const { metalRoofColor } = SETTINGS.castles;
    const bays = { ...tiled, look: /** @type {const} */ ('bays'), shapes: ['bay', 'bay'] };
    expect(colours(bays)).toContain(metalRoofColor.slice(1));
    const { tileColor, brickColor, flatRoofColor } = SETTINGS.castles;
    for (const colour of [tileColor, brickColor, flatRoofColor]) {
      expect(colours(tiled)).toContain(colour.slice(1));
      expect(colours(plain)).not.toContain(colour.slice(1));
    }
  });
});

describe('a keep', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('has its single windows in front of the wall and its top out on corbels', () => {
    const context = new Proxy({}, { get: () => () => {}, set: () => true });
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => context }) });
    const p = SETTINGS.castles;
    const block = {
      ...castle.blocks[0],
      sides: [{ ...blind, openings: [[5, 3, 1, 2, 2, 2]] }, blind, blind, blind],
      corbels: [0.8, 9, 10, 1],
    };
    const keep = { ...castle, look: /** @type {const} */ ('keep'), blocks: [block], domes: [], towers: [], terraces: [] }; // prettier-ignore
    const [group] = buildCastles(/** @type {any} */ ({ h: () => 0 }), [keep], p).children;
    const positions = (/** @type {string} */ colour) => {
      const mesh = group.children.find(
        (m) => /** @type {any} */ (m).material.color.getHexString() === colour.slice(1),
      );
      return [.../** @type {any} */ (mesh).geometry.attributes.position.array];
    };
    const glass = positions(p.glassColor);
    // four panes of two triangles, on the front at y = 0
    expect(glass).toHaveLength(4 * 6 * 3);
    expect(Math.min(...glass.filter((_, i) => i % 3 === 2))).toBeCloseTo(p.relief, 3);
    // the roof covers the walls carried out by the corbels
    const roof = positions(p.keepTileColor).filter((_, i) => i % 3 === 2);
    expect(Math.max(...roof)).toBeCloseTo(0.8 + p.eaveOverhang, 3);
  });
});

describe('a striped building', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('has its clock, its belfry, its frieze and the arcade of its gallery', () => {
    const context = new Proxy({}, { get: () => () => {}, set: () => true });
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => context }) });
    const p = SETTINGS.castles;
    /** @param {number[][]} clocks */
    const meshes = (clocks) => {
      const block = { ...castle.blocks[0], sides: [{ ...blind, clocks }, blind, blind, blind] };
      const gallery = { ring: rect(0, -4, 20, 0), tops: [3, 3, 5, 5], rails: [], sides: [], gallery: true }; // prettier-ignore
      const school = { ...castle, look: /** @type {const} */ ('striped'), blocks: [block], domes: [], towers: [], terraces: [gallery], belfries: [{ centre: [5, 5], radius: 1, foot: 15, wall: 18, top: 19 }] }; // prettier-ignore
      return buildCastles(/** @type {any} */ ({ h: () => 0 }), [school], p).children[0].children;
    };
    const positions = (/** @type {any} */ mesh) => [...mesh.geometry.attributes.position.array];
    const coloured = (/** @type {any[]} */ all, /** @type {string} */ colour) =>
      positions(all.find((m) => m.material.color.getHexString() === colour.slice(1)));
    const low = meshes([[10, 8, 1]]);
    const face = coloured(low, p.glassColor);
    expect(Math.max(...face.filter((_, i) => i % 3 === 1))).toBeCloseTo(9, 1);
    const posts = coloured(low, p.stripedWoodColor).filter((_, i) => i % 3 === 1);
    expect([Math.min(...posts), Math.max(...posts)]).toEqual([15, 18]);
    // a clock as high as the frieze takes the frieze of its wall away
    const count = (/** @type {any[]} */ all) =>
      all.map(positions).reduce((sum, list) => sum + list.length, 0);
    expect(count(low) - count(meshes([[10, 11.5, 1]]))).toBe(2 * 3 * 3);
  });
});

describe('the front of a chapel', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('stops the player and has its stone, its clock and the glazed arches beside it', () => {
    const context = new Proxy({}, { get: () => () => {}, set: () => true });
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => context }) });
    const p = SETTINGS.castles;
    const block = { ...castle.blocks[0], sides: [{ ...blind, bays: [[10, 5, 4, 5]] }, blind, blind, blind] };
    const front = { ring: rect(30, 0, 40, 1), outline: rect(0, 0, 10, 12), mouldings: [[0, 10, 5, 6, 0.5]], pediments: [], niches: [], doors: [], clocks: [[5, 9, 1]] }; // prettier-ignore
    const chapel = { ...castle, look: /** @type {const} */ ('rose'), blocks: [block], domes: [], towers: [], terraces: [], fronts: [front] }; // prettier-ignore
    expect(castleFootprint(chapel)).toContainEqual(front.ring);
    const { children } = buildCastles(/** @type {any} */ ({ h: () => 0 }), [chapel], p).children[0];
    const heights = (/** @type {string} */ colour) => {
      const mesh = /** @type {any} */ (children.find((m) => /** @type {any} */ (m).material.color.getHexString() === colour.slice(1))); // prettier-ignore
      return [...mesh.geometry.attributes.position.array].filter((_, i) => i % 3 === 1);
    };
    expect(Math.max(...heights(p.frontColor))).toBeCloseTo(12);
    expect(Math.max(...heights(p.frontTrimColor))).toBeCloseTo(6);
    // the arch of glass up to 10 m, as the clock
    expect(Math.max(...heights(p.glassColor))).toBeCloseTo(10, 1);
    expect(Math.min(...heights(p.glassColor))).toBeCloseTo(5);
  });
});

describe('the bay pitch', () => {
  it('is the width of a bay drawn by the game', () => {
    const [building] = landmarks.castles.filter((c) => c.look === 'bays');
    const [first, second] = building.blocks[0].sides[0].windows;
    expect(second - first).toBeCloseTo(SETTINGS.castles.bayColumnWidth, 2);
  });
});

describe('lookSettings', () => {
  it('changes the colours of a plainer building only', () => {
    const p = SETTINGS.castles;
    expect(lookSettings(undefined, p)).toBe(p);
    const [cream, ochre] = [lookSettings('cream', p), lookSettings('ochre', p)];
    expect([cream.slateColor, ochre.slateColor]).toEqual([p.tileColor, p.tileColor]);
    expect([cream.renderColor, ochre.renderColor]).toEqual([p.creamColor, p.ochreColor]);
    const metal = lookSettings('bays', p);
    expect(lookSettings('keep', p).renderColor).toBe(p.keepColor);
    const [rose, yellow] = [lookSettings('rose', p), lookSettings('yellow', p)];
    expect([rose.renderColor, yellow.renderColor]).toEqual([p.roseColor, p.yellowColor]);
    expect(lookSettings('striped', p).eaveOverhang).toBe(p.broadOverhang);
    expect([metal.slateColor, metal.columnWidth]).toEqual([p.metalRoofColor, p.bayColumnWidth]);
    expect([cream.columnWidth, ochre.columnWidth]).toEqual([p.broadColumnWidth, p.columnWidth]);
  });
});
