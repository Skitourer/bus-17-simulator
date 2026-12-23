// @ts-check
import { describe, expect, it } from 'vitest';
import { cameraUnderBridge, coversNear, railwayDecks } from '../../src/hd2d/underBridge.js';
import { PIECE } from '../../src/hd2d/railwayGeometry.js';
import { SETTINGS } from './fixtures.js';

const R = SETTINGS.railway;
const P = SETTINGS.camera.underBridge;

// a bridge along y over a road along x at 50 m: the ballast at 55 m, between y = -100 and 100
const tiles = { '0_0': [[PIECE.bridge, 1000, 0, 5500, 1000, 2000, 5500]] };
const decks = railwayDecks(tiles, () => [-100, -100], R);
const cover = /** @type {NonNullable<ReturnType<typeof coversNear>>} */ (
  coversNear(decks, { x: 0, y: 0, z: 50 }, 100, R)
);
const open = () => false;

/** A 12 m bus heading east at x, and its usual camera 36 m behind and 18 m up. @param {number} x */
const bus = (x) => ({ x, y: 0, z: 50, h: 0, half: 6 });
/** @param {number} x */
const camera = (x) => ({ x: x - 36, y: 0, z: 68 });

describe('railway decks', () => {
  it('reads the bridges only, with the width and the thickness drawn', () => {
    const ballast = { '0_0': [[PIECE.ballast, 1000, 0, 5500, 1000, 2000, 5500]] };
    expect(railwayDecks(ballast, () => [0, 0], R)).toEqual([]);
    expect(cover(0, 0)).toEqual({ under: 55 - R.deckDepth, top: 55 + R.deckKerb });
    expect(cover(R.bedWidth / 2 + R.deckMargin + 0.1, 0)).toBeNull();
  });

  it('finds no bridge out of reach', () => {
    expect(coversNear(decks, { x: 200, y: 0, z: 50 }, 100, R)).toBeNull();
  });
});

describe('cameraUnderBridge', () => {
  it('leaves the camera alone before the bridge and well after it', () => {
    expect(cameraUnderBridge(bus(-40), camera(-40), cover, open, P)).toBeNull();
    expect(cameraUnderBridge(bus(40), camera(40), cover, open, P)).toBeNull();
  });

  it('sees the whole bus from under the deck while it passes', () => {
    const eye = 50 + P.sightHeight;
    const half = R.bedWidth / 2 + R.deckMargin;
    for (const x of [-4, 0, 8]) {
      const place = cameraUnderBridge(bus(x), camera(x), cover, open, P);
      if (!place) throw new Error(`the bridge hides the bus at ${x} m`);
      expect(place.x).toBeCloseTo(x - 6 - P.distance);
      // the sight line to the front of the bus is under the deck at its near side
      const front = x + 6;
      const z = eye + ((place.z - eye) * (front + half)) / (front - place.x);
      expect(z).toBeLessThan(55 - R.deckDepth);
    }
  });

  it('comes down before the bridge hides the bus', () => {
    const early = cameraUnderBridge(bus(-12), camera(-12), cover, open, P);
    expect(early?.z).toBeLessThan(68);
  });

  it('stops before a building, and stays in place without room', () => {
    const wall = cameraUnderBridge(bus(0), camera(0), cover, (x) => x < -15, P);
    expect(wall?.x).toBeGreaterThanOrEqual(-15);
    expect(cameraUnderBridge(bus(0), camera(0), cover, (x) => x < -3, P)).toBeNull();
  });

  it('ignores the bridge that carries the vehicle', () => {
    expect(cameraUnderBridge({ ...bus(0), z: 55 }, { ...camera(0), z: 73 }, cover, open, P)).toBeNull();
  });
});
