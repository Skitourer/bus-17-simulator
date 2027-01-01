// @ts-check
/**
 * The electric boxes along a broken-down tram (arcade mode, ADR 0027): only one is faulty, and it throws sparks now and
 * then. Opening another one costs time. Pure logic; the drawing is `boxes3d.js`.
 */

/** @typedef {import('../settings/settings.js').Settings['arcade']['boxes']} BoxSettings */
/** @typedef {{x: number, y: number, z: number, h: number}} BoxPlace middle of a box against the tram; `h` faces away from it (rad) */

/**
 * The boxes evenly spread along one side of a tram.
 * @param {readonly {x: number, y: number, z: number, h: number}[]} modules back end of each module at the floor, from the front
 * @param {readonly number[]} lengths of the modules (m) @param {number} halfWidth of the tram (m)
 * @param {number} side 1 for the right of the tram, -1 for the left @param {BoxSettings} p
 * @returns {BoxPlace[]}
 */
export function boxPlaces(modules, lengths, halfWidth, side, p) {
  return Array.from({ length: p.count }, (_, k) => {
    // from the first module to the last one
    const n = p.count > 1 ? Math.round((k * (modules.length - 1)) / (p.count - 1)) : 0;
    const { x, y, z, h } = modules[n];
    const along = lengths[n] * p.share,
      out = side * (halfWidth + p.depth / 2);
    return {
      x: x + Math.cos(h) * along + Math.sin(h) * out,
      y: y + Math.sin(h) * along - Math.cos(h) * out,
      z: z + p.height,
      h: h - (side * Math.PI) / 2,
    };
  });
}

export class FaultyBox {
  /** @param {readonly BoxPlace[]} places @param {BoxSettings} p @param {() => number} random from 0 up to 1 */
  constructor(places, p, random) {
    this.places = places;
    this.p = p;
    this.faulty = Math.floor(random() * places.length);
    /** boxes opened, by index @type {Set<number>} */
    this.opened = new Set();
  }

  get found() {
    return this.opened.has(this.faulty);
  }

  /** The closed box in reach of a person, null for none. @param {number} x @param {number} y */
  inReach(x, y) {
    let best = null;
    let least = this.p.reach;
    this.places.forEach((place, k) => {
      const distance = Math.hypot(place.x - x, place.y - y);
      if (this.opened.has(k) || distance > least) return;
      least = distance;
      best = k;
    });
    return /** @type {number | null} */ (best);
  }

  /** Open a box: whether it is the faulty one. @param {number} k */
  open(k) {
    this.opened.add(k);
    return this.found;
  }

  /** Whether the faulty box throws sparks at the time `now` (s). @param {number} now */
  sparking(now) {
    return !this.found && now % this.p.sparkEvery < this.p.sparkTime;
  }
}
