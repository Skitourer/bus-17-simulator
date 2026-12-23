// @ts-check
/**
 * Height of the contact wire of the trams above their rails: the usual height, brought down at a gentle grade
 * to pass under the road bridges over a track. The drawn wire and the pantographs read it here. Pure logic.
 */
import { DECK_DEPTH, deckHeight } from './ground.js';
import { densify, worldPoints } from './tramway.js';

/** @typedef {import('./ground.js').Ground} Ground */
/** @typedef {{x: number, y: number, height: number}} LowPoint a point of a track under a bridge, and the wire there */

export class ContactWire {
  /**
   * @param {Ground} ground @param {Map<string, import('./ground.js').TileData>} tiles loaded tiles, by key
   * @param {import('../settings/settings.js').Settings['trams']} trams
   */
  constructor(ground, tiles, trams) {
    this.ground = ground;
    this.tiles = tiles;
    this.trams = trams;
    /** farthest a bridge can bring the wire down (m) */
    this.reach = (trams.wireHeight - trams.wireBridgeRise + DECK_DEPTH + trams.wireDeckGap) / trams.wireGrade;
    /** @type {Map<string, LowPoint[]>} by tile */
    this.lowPoints = new Map();
    this.revision = -1;
  }

  /** Height of the wire above the rails at (x, y) of a track (m). @param {number} x @param {number} y */
  height(x, y) {
    const { x0, y0, size } = this.ground.index,
      { wireHeight, wireGrade } = this.trams;
    const column = (/** @type {number} */ v) => Math.floor((v - x0) / size),
      row = (/** @type {number} */ v) => Math.floor((v - y0) / size);
    let height = wireHeight;
    for (let i = column(x - this.reach); i <= column(x + this.reach); i++)
      for (let j = row(y - this.reach); j <= row(y + this.reach); j++)
        for (const low of this.lowPointsOf(i, j))
          height = Math.min(height, low.height + wireGrade * Math.hypot(low.x - x, low.y - y));
    return height;
  }

  /** Whether (x, y) lies under a bridge over the ground there. @param {number} x @param {number} y */
  underBridge(x, y) {
    const { ground } = this;
    return this.risesOver(x, y, () => ground.h(x, y)).length > 0;
  }

  /**
   * How high the bridges over (x, y) stand above `base()`, read only where there is one.
   * @param {number} x @param {number} y @param {() => number} base
   */
  risesOver(x, y, base) {
    const { ground, trams } = this;
    return ground.tileDecks(ground.decksByTile, x, y).flatMap((deck) => {
      const top = deckHeight(deck, x, y);
      const rise = top === null ? 0 : top - base();
      return rise > trams.wireBridgeRise ? [rise] : [];
    });
  }

  /**
   * The points of the tracks of a tile under a bridge, found again once tiles have come or gone: a bridge can
   * belong to the next tile.
   * @param {number} i @param {number} j @returns {LowPoint[]}
   */
  lowPointsOf(i, j) {
    const { ground, trams } = this;
    if (this.revision !== ground.revision) {
      this.lowPoints.clear();
      this.revision = ground.revision;
    }
    const key = `${i}_${j}`;
    const rails = this.tiles.get(key)?.rails;
    if (!rails) return [];
    let points = this.lowPoints.get(key);
    if (!points) {
      const { x0, y0, size } = ground.index;
      points = rails
        .flatMap((flat) => densify(worldPoints(flat, x0 + i * size, y0 + j * size), trams.railSampleStep))
        .flatMap(([x, y]) =>
          this.risesOver(x, y, () => ground.trackHeight(x, y)).map((rise) => ({
            x,
            y,
            height: rise - DECK_DEPTH - trams.wireDeckGap,
          })),
        );
      this.lowPoints.set(key, points);
    }
    return points;
  }
}
