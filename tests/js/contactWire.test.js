// @ts-check
import { describe, expect, it } from 'vitest';
import { ContactWire } from '../../src/hd2d/contactWire.js';
import { DECK_DEPTH, Ground } from '../../src/hd2d/ground.js';
import { SETTINGS, tiltedTerrain } from './fixtures.js';

const trams = SETTINGS.trams;
const index = /** @type {import('../../src/hd2d/ground.js').TileIndex} */ ({
  size: 200,
  step: 100,
  x0: 0,
  y0: 0,
});

/**
 * A flat tile at 0 m. @param {Partial<import('../../src/hd2d/ground.js').TileData>} [more]
 * @returns {import('../../src/hd2d/ground.js').TileData}
 */
const tile = (more) =>
  /** @type {import('../../src/hd2d/ground.js').TileData} */ (
    /** @type {unknown} */ ({
      ground: Array(9).fill(0),
      road: [],
      bridges: [],
      water: [],
      water_level: [],
      ...more,
    })
  );

/** A track along y = 50 on every tile, a bridge over it at x = 100, its deck at `deck` m, on the first tile. */
function wireUnder(/** @type {number} */ deck) {
  const bridge = [80, 1000, 200, deck * 10, 1000, 800, deck * 10];
  const tiles = new Map([
    ['0_0', tile({ bridges: [bridge], rails: [[0, 500, 2000, 500]] })],
    ['1_0', tile({ rails: [[0, 500, 2000, 500]] })],
  ]);
  const ground = new Ground(tiltedTerrain(0), index, tiles, SETTINGS.world.deckCatch, 1, 1);
  return { ground, tiles, wire: new ContactWire(ground, tiles, trams) };
}

describe('contact wire of the trams', () => {
  it('passes under a road bridge and climbs back at its grade', () => {
    const { wire } = wireUnder(5);
    const under = 5 - DECK_DEPTH - trams.wireDeckGap;
    expect(wire.height(100, 50)).toBeCloseTo(under);
    // the lowest points are at most a sample step inside the edge of the 8 m wide deck
    const beyond = wire.height(124, 50);
    expect(beyond).toBeGreaterThanOrEqual(under + 20 * trams.wireGrade - 1e-9);
    expect(beyond).toBeLessThanOrEqual(under + (20 + trams.railSampleStep) * trams.wireGrade);
    expect(wire.height(190, 50)).toBe(trams.wireHeight);
  });

  it('keeps its height under a high bridge and over the deck a track runs on', () => {
    expect(wireUnder(9).wire.height(100, 50)).toBe(trams.wireHeight);
    expect(wireUnder(1).wire.height(100, 50)).toBe(trams.wireHeight);
  });

  it('knows the poles that would stand under a bridge', () => {
    const { wire } = wireUnder(5);
    expect(wire.underBridge(102, 47)).toBe(true);
    expect(wire.underBridge(110, 47)).toBe(false);
  });

  it('goes back up when the tile of the bridge is gone', () => {
    const { ground, tiles, wire } = wireUnder(5);
    expect(wire.height(100, 50)).toBeLessThan(trams.wireHeight);
    ground.removeTile('0_0');
    tiles.delete('0_0');
    expect(wire.height(100, 50)).toBe(trams.wireHeight);
  });
});
