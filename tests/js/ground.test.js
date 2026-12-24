// @ts-check
import { describe, expect, it } from 'vitest';
import {
  Ground,
  deckFromRecord,
  deckHeight,
  insideRings,
  parapetOnOtherDeck,
  wallBesideTracks,
} from '../../src/hd2d/ground.js';
import { Track } from '../../src/world/track.js';
import { SETTINGS, tiltedTerrain } from './fixtures.js';

/** One 20 m tile with a 10 m grid: heights (m) given row by row from the south. */
function oneTile(
  /** @type {number[]} */ metres,
  /** @type {number[][]} */ bridges = [],
  /** @type {number[]} */ waterMetres = [],
  /** @type {number[][][]} */ water = [],
  /** @type {number[][][]} */ road = [],
) {
  /** @type {import('../../src/hd2d/ground.js').TileIndex} */
  const index = { x0: 0, y0: 0, size: 20, step: 10, nx: 1, ny: 1, tiles: ['0_0'] };
  const tiles = new Map([
    [
      '0_0',
      {
        ground: metres.map((m) => m * 10),
        road,
        sidewalks: [],
        kerbs: [],
        centre_lines: [],
        crossings: [],
        bridges,
        buildings: [],
        trees: [],
        water,
        water_level: waterMetres.map((m) => m * 10),
        wet: [],
        dry: [],
        banks: [],
      },
    ],
  ]);
  return new Ground(tiltedTerrain(0), index, tiles, SETTINGS.world.deckCatch, 1, 1);
}

/** The data of the only tile of a ground made by oneTile. @param {Ground} ground */
function tileData(ground) {
  return {
    ground: Array.from(/** @type {Float32Array} */ (ground.grids.get('0_0')), (m) => Math.round(m * 10)),
    road: [],
    sidewalks: [],
    kerbs: [],
    centre_lines: [],
    crossings: [],
    bridges: [],
    buildings: [],
    trees: [],
    water: [],
    water_level: [],
    wet: [],
    dry: [],
    banks: [],
  };
}

describe('Ground', () => {
  it('interpolates on the two triangles of each cell, like the mesh', () => {
    // cell (0, 0): a = 0, b = 10, c = 0, d = 0 -> the diagonal a-d separates the triangles
    const ground = oneTile([0, 10, 0, 0, 0, 0, 0, 0, 0]);
    expect(ground.h(0, 0)).toBeCloseTo(0);
    expect(ground.h(10, 0)).toBeCloseTo(10);
    expect(ground.h(7, 3)).toBeCloseTo(4); // triangle a-b-d: 10 * (tx - ty)
    expect(ground.h(3, 7)).toBeCloseTo(0); // triangle a-d-c
    expect(ground.h(19.99, 19.99)).toBeCloseTo(0); // north-east corner (20, 20 belongs to the next tile)
  });

  it('falls back to the natural terrain outside the tiles', () => {
    const ground = oneTile([5, 5, 5, 5, 5, 5, 5, 5, 5]);
    expect(ground.h(10, 10)).toBeCloseTo(5);
    expect(ground.h(-50, 10)).toBeCloseTo(200);
    expect(ground.inFine(10, 10)).toBe(true);
    expect(ground.inFine(-50, 10)).toBe(false);
    expect(ground.bounds).toEqual({ x0: 0, y0: 0, x1: 20, y1: 20 });
  });

  it('gives the water level on the same triangles, and none without water', () => {
    const ground = oneTile([5, 5, 5, 5, 5, 5, 5, 5, 5], [], [0, 2, 0, 0, 0, 0, 0, 0, 0]);
    expect(ground.waterLevel(7, 3)).toBeCloseTo(0.8);
    expect(ground.waterLevel(-50, 10)).toBeNull();
    expect(oneTile([5, 5, 5, 5, 5, 5, 5, 5, 5]).waterLevel(10, 10)).toBeNull();
  });

  it('keeps a vehicle on a deck within reach even when the ground below is closer', () => {
    // deck at 1 m over flat ground at 0 m: the ground under a bridge often runs close to the deck at its ends
    const deck = [40, 0, 100, 10, 200, 100, 10];
    const ground = oneTile([0, 0, 0, 0, 0, 0, 0, 0, 0], [deck]);
    expect(ground.surface(10, 10, 0.2)).toBeCloseTo(1);
    expect(ground.surface(10, 18, 0.2)).toBeCloseTo(0); // beside the deck
  });

  it('gives the highest deck at a point, none beside the decks', () => {
    const low = [40, 0, 100, 10, 200, 100, 10],
      high = [40, 100, 0, 60, 100, 200, 60];
    const ground = oneTile([0, 0, 0, 0, 0, 0, 0, 0, 0], [low, high]);
    expect(ground.deckAt(10, 10)).toBeCloseTo(6);
    expect(ground.deckAt(2, 10)).toBeCloseTo(1);
    expect(ground.deckAt(2, 2)).toBeNull();
  });

  it('gives the terrace height on a terrace and the ground grid beside and below it (#108)', () => {
    // terrace 4 m wide along y = 10, from 3 m at x = 0 to 5 m at x = 20, over flat ground at 0 m
    const tile = oneTile([0, 0, 0, 0, 0, 0, 0, 0, 0]);
    const ground = new Ground(
      tiltedTerrain(0),
      tile.index,
      new Map([['0_0', { ...tileData(tile), terraces: [[40, 0, 100, 30, 200, 100, 50]] }]]),
      SETTINGS.world.deckCatch,
      1,
      1,
    );
    expect(ground.h(10, 10)).toBeCloseTo(4);
    expect(ground.h(10, 11.9)).toBeCloseTo(4);
    expect(ground.h(10, 12.5)).toBeCloseTo(0); // beside the terrace
    expect(ground.gridHeight(10, 10)).toBeCloseTo(0);
    expect(ground.surface(10, 10, 0)).toBeCloseTo(4); // whatever the height of the vehicle
    expect(ground.terraceHeight(-50, 10)).toBeNull();
  });

  it('goes on at the slope of the road past the ends of a terrace and joins the ground (#150)', () => {
    // 5 m wide, climbing by 10 % from x = 5 to x = 15, its first two points at the same place once rounded
    const terraces = [[50, 50, 100, 10, 50, 100, 10, 150, 100, 20]];
    const tile = oneTile([0, 0, 0, 0, 0, 0, 0, 0, 0]);
    const tiles = new Map([['0_0', { ...tileData(tile), terraces }]]);
    const ground = new Ground(tiltedTerrain(0), tile.index, tiles, SETTINGS.world.deckCatch, 1, 1);
    expect(ground.h(5, 10)).toBeCloseTo(1);
    expect(ground.h(4, 10)).toBeCloseTo(0.9 * 0.6); // 1 m along the 2.5 m of its round end
    expect(ground.h(4, 11)).toBeCloseTo(0.9 * 0.6); // flat across
    expect(ground.h(16, 10)).toBeCloseTo(2.1); // too high above the ground to join it: a bridge follows
    expect(ground.h(2.51, 10)).toBeCloseTo(0); // no step on the ground
    expect(ground.h(2, 10)).toBeCloseTo(0);
  });

  it('keeps each road level where the sidewalks of two terraces overlap (#150)', () => {
    // two roads 10 m wide with their sidewalks, 7 m apart, the first of the list 2.5 m higher
    const terraces = [
      [100, 0, 120, 25, 200, 120, 25],
      [100, 0, 50, 0, 200, 50, 0],
    ];
    const tile = oneTile([0, 0, 0, 0, 0, 0, 0, 0, 0]);
    const tiles = new Map([['0_0', { ...tileData(tile), terraces }]]);
    const ground = new Ground(tiltedTerrain(0), tile.index, tiles, SETTINGS.world.deckCatch, 1, 1);
    expect(ground.h(10, 7.5)).toBeCloseTo(0); // 4.5 m from the axis of the high road, 2.5 m from the low one
    expect(ground.h(10, 2.5)).toBeCloseTo(0);
    expect(ground.h(10, 9.5)).toBeCloseTo(2.5);
  });

  it('leads a tram track from one terrace to the next without a step (Isère, line B)', () => {
    // the ground follows the track, 2 m high; the end of a terrace at 2.4 m overlaps the start of one at 1.8 m
    const terraces = [
      [40, 0, 100, 24, 100, 100, 24],
      [40, 90, 100, 18, 200, 100, 18],
    ];
    const tile = oneTile([2, 2, 2, 2, 2, 2, 2, 2, 2]);
    const tiles = new Map([['0_0', { ...tileData(tile), terraces }]]);
    const ground = new Ground(tiltedTerrain(0), tile.index, tiles, SETTINGS.world.deckCatch, 1, 1);
    expect(ground.h(10, 10)).toBeCloseTo(2.4);
    expect(ground.trackHeight(10, 10)).toBeCloseTo(2); // between the two, like the ground
    expect(ground.trackHeight(5, 10)).toBeCloseTo(2.4); // on one terrace only
    expect(ground.trackHeight(10, 15)).toBeCloseTo(2); // beside them
    // the bed of the track, held by its own wall (3 m wide), wins over the roads
    const own = [...terraces, [30, 0, 100, 22, 200, 100, 22]];
    const walled = new Ground(
      tiltedTerrain(0),
      tile.index,
      new Map([['0_0', { ...tileData(tile), terraces: own }]]),
      SETTINGS.world.deckCatch,
      1,
      1,
    );
    expect(walled.trackHeight(10, 10)).toBeCloseTo(2.2);
    // two roads far apart in height are not one place
    const apart = new Ground(tiltedTerrain(0), tile.index, tiles, SETTINGS.world.deckCatch, 1, 0.5);
    expect(apart.trackHeight(10, 10)).toBeCloseTo(2.4);
  });

  it('drives an underpass floor near its height, the street above it otherwise (#86)', () => {
    // floor 4 m wide along y = 10 at -6 m, under flat ground at 0 m
    const tile = oneTile([0, 0, 0, 0, 0, 0, 0, 0, 0]);
    const ground = new Ground(
      tiltedTerrain(0),
      tile.index,
      new Map([['0_0', { ...tileData(tile), tunnels: [[7, 40, 0, 100, -60, 200, 100, -60]] }]]),
      SETTINGS.world.deckCatch,
      1,
      1,
    );
    expect(ground.tunnelAt(10, 10)).toBeCloseTo(-6);
    expect(ground.tunnelAt(10, 15)).toBeNull();
    // over the tunnel, its walls included, but not beyond its mouths (#219)
    expect(ground.tunnelBelow(10, 10, 0)).toBeCloseTo(-6);
    expect(ground.tunnelBelow(10, 15, 0)).toBeNull();
    expect(ground.tunnelBelow(10, 15, 5)).toBeCloseTo(-6);
    expect(ground.tunnelBelow(20.5, 10, 5)).toBeNull();
    expect(ground.surface(10, 10, -5.5)).toBeCloseTo(-6);
    expect(ground.surface(10, 10, 0)).toBeCloseTo(0);
    expect(ground.h(10, 10)).toBeCloseTo(0);
  });

  it('finds the water pieces by ground triangle', () => {
    // piece (0, 0) (10, 0) (10, 5) in the first triangle of cell 0, and the whole second triangle of cell 3
    const pieces = [[[0, 0, 100, 0, 100, 50]], [[100, 100, 200, 200, 100, 200]]];
    const ground = oneTile([0, 0, 0, 0, 0, 0, 0, 0, 0], [], [], pieces);
    expect(ground.inWater(8, 2)).toBe(true);
    expect(ground.inWater(8, 7)).toBe(false); // same triangle, outside the piece
    expect(ground.inWater(2, 8)).toBe(false); // second triangle of the cell, dry
    expect(ground.inWater(12, 18)).toBe(true);
    expect(ground.inWater(18, 12)).toBe(false);
    expect(ground.inWater(-5, 5)).toBe(false); // outside the tiles
  });

  it('finds the carriageway on the ground, and forgets it with its tile (piers off the roads)', () => {
    const road = [[[0, 0, 100, 0, 100, 50]]];
    const ground = oneTile([0, 0, 0, 0, 0, 0, 0, 0, 0], [], [], [], road);
    expect(ground.onRoad(8, 2)).toBe(true);
    expect(ground.onRoad(8, 7)).toBe(false);
    expect(ground.onRoad(2, 8)).toBe(false);
    expect(ground.inWater(8, 2)).toBe(false);
    ground.removeTile('0_0');
    expect(ground.onRoad(8, 2)).toBe(false);
  });

  it('lets a vehicle cross the water only on a bridge deck', () => {
    // cell 0 fully under water (both triangles)
    const water = [[[0, 0, 100, 0, 100, 100]], [[0, 0, 100, 100, 0, 100]]];
    const deck = [40, 0, 20, 80, 200, 20, 80]; // 4 m wide at 8 m along y = 2
    const ground = oneTile([0, 0, 0, 0, 0, 0, 0, 0, 0], [deck], [], water);
    expect(ground.waterBlocks(5, 2, 0)).toBe(true); // at the water level
    expect(ground.waterBlocks(5, 2, 8)).toBe(false); // on the deck
    expect(ground.waterBlocks(5, 4.5, 8)).toBe(false); // over the side, within the 1 m margin
    expect(ground.waterBlocks(5, 8, 8)).toBe(true); // off the side of the deck
    expect(ground.waterBlocks(15, 15, 0)).toBe(false); // dry cell
  });

  it('tests points against rings with holes', () => {
    const square = [0, 0, 10, 0, 10, 10, 0, 10],
      hole = [4, 4, 6, 4, 6, 6, 4, 6];
    expect(insideRings([square], 2, 2)).toBe(true);
    expect(insideRings([square, hole], 5, 5)).toBe(false);
    expect(insideRings([square, hole], 2, 5)).toBe(true);
    expect(insideRings([square], 12, 5)).toBe(false);
  });

  it('measures slopes along a heading', () => {
    const ground = oneTile([0, 1, 2, 0, 1, 2, 0, 1, 2]); // +0.1 m per metre eastwards
    expect(ground.slope(10, 10, 0, 5)).toBeCloseTo(0.1);
    expect(ground.slope(10, 10, Math.PI / 2, 5)).toBeCloseTo(0);
  });

  it('puts a vehicle on a bridge deck only when it is at deck level', () => {
    // a 4 m wide deck at 8 m along y = 10, over flat ground at 0 m
    const deck = [40, 0, 100, 80, 200, 100, 80];
    const ground = oneTile([0, 0, 0, 0, 0, 0, 0, 0, 0], [deck]);
    expect(ground.decks).toHaveLength(1);
    expect(ground.surface(10, 10, 7.5)).toBeCloseTo(8); // driving on the deck
    expect(ground.surface(10, 10, 0.2)).toBeCloseTo(0); // driving under it
    expect(ground.surface(10, 15, 7.5)).toBeCloseTo(0); // beside the deck
    expect(ground.slopeAt(10, 10, 0, 7.5, 2)).toBeCloseTo(0);
  });
});

describe('bridge decks', () => {
  it('interpolates the height along the centreline and checks the width', () => {
    const deck = deckFromRecord([60, 0, 0, 100, 100, 0, 200], 1000, 2000);
    expect(deck.halfWidth).toBe(3);
    expect(deck.box).toEqual([997, 1997, 1013, 2003]);
    expect(deckHeight(deck, 1005, 2000)).toBeCloseTo(15);
    expect(deckHeight(deck, 1005, 2002.9)).toBeCloseTo(15);
    expect(deckHeight(deck, 1005, 2003.5)).toBeNull();
    expect(deckHeight(deck, 900, 2000)).toBeNull();
  });
});

describe('bridge parapets', () => {
  // an expressway deck 12 m wide going east at 10 m, the 5 m deck of a slip road on top of its north lanes
  const main = deckFromRecord([120, 0, 0, 100, 1000, 0, 100], 0, 0);
  const link = deckFromRecord([50, 0, 30, 100, 600, 40, 100], 0, 0);
  const decks = [main, link];

  it('leaves out the parapet of a deck where it stands on another deck at its height', () => {
    // the south parapet of the slip road, over the lanes of the expressway
    expect(parapetOnOtherDeck(decks, link, 30, 0.5, 10, 2.5)).toBe(true);
    // its north parapet, beyond the expressway deck
    expect(parapetOnOtherDeck(decks, link, 30, 6, 10, 2.5)).toBe(false);
    // the parapets of the expressway stand on no other deck
    expect(parapetOnOtherDeck(decks, main, 30, -6, 10, 2.5)).toBe(false);
  });

  it('keeps a parapet above or below another deck, and beyond its square ends', () => {
    expect(parapetOnOtherDeck(decks, link, 30, 0.5, 20, 2.5)).toBe(false);
    // just before the start of the expressway deck: a round end would reach there
    expect(parapetOnOtherDeck(decks, link, -1, 0.5, 10, 2.5)).toBe(false);
  });
});

describe('retaining walls across tram tracks', () => {
  const wall = (/** @type {number[][][]} */ rails) => wallBesideTracks([0, 0], [10, 0], rails, 1.5);

  it('opens the wall over the width of the track that crosses it', () => {
    const track = [
      [5, -20],
      [5, 20],
    ];
    expect(wall([track])).toEqual([
      [0, 0.35],
      [0.65, 1],
    ]);
  });

  it('opens it at its end only when the track passes there', () => {
    const track = [
      [10.5, -20],
      [10.5, 20],
    ];
    expect(wall([track])).toEqual([[0, 0.9]]);
  });

  it('keeps the wall whole beside a track or before its end', () => {
    const beside = [
      [0, 1],
      [10, 1],
    ];
    const before = [
      [5, 3],
      [5, 20],
    ];
    expect(wall([beside, before])).toEqual([[0, 1]]);
  });
});

describe('Ground tiles loaded on the way (#149)', () => {
  it('adds and forgets a tile with its decks', () => {
    const ground = oneTile([0, 0, 0, 0, 0, 0, 0, 0, 0]);
    const tile = {
      ...tileData(ground),
      ground: [50, 50, 50, 50, 50, 50, 50, 50, 50],
      bridges: [[60, 25, 50, 80, 35, 50, 80]],
    };
    const natural = ground.h(30, 10); // natural terrain outside the tiles
    ground.addTile('1_0', tile);
    ground.addTile('1_0', tile); // twice: once
    expect(ground.h(30, 10)).toBeCloseTo(5);
    expect(ground.decks).toHaveLength(1);
    ground.removeTile('1_0');
    ground.removeTile('1_0');
    expect(ground.decks).toHaveLength(0);
    expect(ground.h(30, 10)).toBe(natural);
  });

  it('drives a deck of a tile where it reaches over the next tile, until its tile is forgotten', () => {
    const ground = oneTile([0, 0, 0, 0, 0, 0, 0, 0, 0]);
    // 10 m long at 8 m, from 5 m inside tile 0_0 (x 15) to 5 m inside tile 1_0 (x 25)
    ground.addTile('1_0', { ...tileData(ground), bridges: [[60, -50, 50, 80, 50, 50, 80]] });
    expect(ground.surface(17, 5, 7.5)).toBeCloseTo(8);
    expect(ground.surface(23, 5, 7.5)).toBeCloseTo(8);
    ground.removeTile('1_0');
    expect(ground.surface(17, 5, 7.5)).toBeCloseTo(0);
  });
});

describe('Ground.routeHeight', () => {
  /** A route along y = 10 at altitude `z`. */
  const route = (/** @type {number} */ from, /** @type {number} */ to, /** @type {number} */ z) => {
    /** @type {number[]} */
    const pts = [];
    for (let x = from; x <= to; x++) pts.push(x, 10, z);
    const length = to - from;
    return new Track({ direction: 0, headsign: '', trips: 1, length, pts, stops: [], services: {} }, 1);
  };
  const flat = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  // a deck 5 m above the road, across the route from x = 7 to x = 13
  const across = [60, 100, 0, 50, 100, 200, 50];
  // the altitude of the route, 3 m, is closer to the deck than to the road
  const altitude = 3;

  it('keeps a bus on the road under a bridge although the route altitude is near the deck', () => {
    const ground = oneTile(flat, [across]);
    expect(ground.surface(10, 10, altitude)).toBeCloseTo(5);
    expect(ground.routeHeight(route(1, 19, altitude), 9)).toBeCloseTo(0);
  });

  it('looks ahead where the route starts under the bridge, even before its start', () => {
    const ground = oneTile(flat, [across]);
    const track = route(11, 19, altitude);
    expect(ground.routeHeight(track, 0)).toBeCloseTo(0);
    expect(ground.routeHeight(track, -3)).toBeCloseTo(0);
  });

  it('follows the route up onto a deck, both ways', () => {
    // a hump 5 m high along the route, from x = 4 to x = 16
    const ground = oneTile(flat, [[20, 40, 100, 0, 100, 100, 50, 160, 100, 0]]);
    expect(ground.routeHeight(route(1, 19, 0), 9)).toBeCloseTo(5);
    expect(ground.routeHeight(route(10, 19, 0), 0)).toBeCloseTo(5);
  });

  it('falls back on the route altitude when a deck covers the whole route', () => {
    const ground = oneTile(flat, [across]);
    expect(ground.routeHeight(route(9, 11, 4), 1)).toBeCloseTo(5);
    expect(ground.routeHeight(route(9, 11, 0), 1)).toBeCloseTo(0);
  });
});
