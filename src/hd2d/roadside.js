// @ts-check
/**
 * Road signs and parked cars beside the roads (#80, ADR 0025), from data/grenoble/roadside.json: their places
 * in the world and what the parked cars stop. Pure logic, no Three.js.
 */

/**
 * @typedef {object} RoadsideData roadside.json (tools/build_roadside.py)
 * @property {string} attribution
 * @property {string[]} names kinds of signs; a number is a speed limit (km/h)
 * @property {Record<string, number[]>} signs per tile, flat [name, x, y, heading, ...]
 * @property {Record<string, number[]>} cars per tile, flat [x, y, heading, ...]
 * @property {number[]} walk flat [road edge, side, start, end, beyond, ...]: where people pass behind
 *   the parked cars, `beyond` the carriageway from `start` to `end` along the road (dm), right (1) or left (-1)
 */

/** @typedef {{x: number, y: number, h: number}} ParkedCar centre (m) and heading (rad) */
/** @typedef {{name: string, x: number, y: number, h: number}} RoadSign heading of the drivers who read it (rad) */
/** @typedef {{x0: number, y0: number, size: number}} TileGrid */

/** Origin of a tile (m). @param {TileGrid} grid @param {string} key "i_j" */
function origin(grid, key) {
  const [i, j] = key.split('_').map(Number);
  return [grid.x0 + i * grid.size, grid.y0 + j * grid.size];
}

/**
 * The parked cars of a tile, in the world.
 * @param {RoadsideData} data @param {TileGrid} grid @param {string} key "i_j" @returns {ParkedCar[]}
 */
export function parkedCars(data, grid, key) {
  const flat = data.cars[key] ?? [];
  const [ox, oy] = origin(grid, key);
  const out = [];
  for (let k = 0; k + 2 < flat.length; k += 3)
    out.push({ x: ox + flat[k] / 10, y: oy + flat[k + 1] / 10, h: flat[k + 2] / 1000 });
  return out;
}

/**
 * The road signs of a tile, in the world.
 * @param {RoadsideData} data @param {TileGrid} grid @param {string} key "i_j" @returns {RoadSign[]}
 */
export function roadSigns(data, grid, key) {
  const flat = data.signs[key] ?? [];
  const [ox, oy] = origin(grid, key);
  const out = [];
  for (let k = 0; k + 3 < flat.length; k += 4)
    out.push({
      name: data.names[flat[k]],
      x: ox + flat[k + 1] / 10,
      y: oy + flat[k + 2] / 10,
      h: flat[k + 3] / 1000,
    });
  return out;
}

/** A number drawn from a place, the same whatever the order the tiles load in. @param {number} x @param {number} y */
export function placeNumber(x, y) {
  return Math.abs(Math.imul(Math.round(x * 10), 73856093) ^ Math.imul(Math.round(y * 10), 19349663));
}

/**
 * Distance from (x, y) to the outline of a car (m), negative inside it.
 * @param {ParkedCar} car @param {{carLength: number, carWidth: number}} size @param {number} x @param {number} y
 */
export function outlineDistance(car, size, x, y) {
  const c = Math.cos(car.h),
    s = Math.sin(car.h);
  const along = Math.abs((x - car.x) * c + (y - car.y) * s) - size.carLength / 2,
    across = Math.abs((y - car.y) * c - (x - car.x) * s) - size.carWidth / 2;
  const inside = Math.max(along, across);
  return inside <= 0 ? inside : Math.hypot(Math.max(0, along), Math.max(0, across));
}

/** Side of the cells that hold the cars of a tile (m): an index, not a tunable value. */
const CELL = 20;

/** The parked cars as obstacles: each tile is indexed when something first comes near. */
export class ParkedCars {
  /**
   * @param {RoadsideData | null} data null without the file: nothing is parked @param {TileGrid} grid
   * @param {{carLength: number, carWidth: number}} car
   */
  constructor(data, grid, car) {
    this.data = data;
    this.grid = grid;
    this.size = car;
    /** @type {Map<string, Map<string, ParkedCar[]>>} cars of each cell, by tile */
    this.tiles = new Map();
    /** @type {Map<string, number[]>} the cars of a tile as they were before the first one was taken */
    this.whole = new Map();
  }

  /** The cells of a tile. @param {string} key "i_j" */
  cellsOf(key) {
    let cells = this.tiles.get(key);
    if (!cells) {
      cells = new Map();
      for (const car of this.data ? parkedCars(this.data, this.grid, key) : []) {
        const cell = Math.floor(car.x / CELL) + '_' + Math.floor(car.y / CELL);
        const list = cells.get(cell);
        if (list) list.push(car);
        else cells.set(cell, [car]);
      }
      this.tiles.set(key, cells);
    }
    return cells;
  }

  /**
   * Whether a parked car comes within `margin` m of (x, y); a negative margin lets a vehicle graze it.
   * @param {number} x @param {number} y @param {number} margin
   */
  hit(x, y, margin) {
    for (const car of this.around(x, y, margin)) if (this.touches(car, x, y, margin)) return true;
    return false;
  }

  /**
   * The parked cars that may come within `margin` m of (x, y), and a few more around.
   * @param {number} x @param {number} y @param {number} margin @returns {Generator<ParkedCar>}
   */
  *around(x, y, margin) {
    if (!this.data) return;
    const { x0, y0, size } = this.grid;
    const reach = (this.size.carLength + this.size.carWidth) / 2 + Math.max(0, margin);
    const i0 = Math.floor((x - reach) / CELL),
      i1 = Math.floor((x + reach) / CELL),
      j0 = Math.floor((y - reach) / CELL),
      j1 = Math.floor((y + reach) / CELL);
    for (let ti = Math.floor((x - reach - x0) / size); ti <= Math.floor((x + reach - x0) / size); ti++)
      for (let tj = Math.floor((y - reach - y0) / size); tj <= Math.floor((y + reach - y0) / size); tj++) {
        const cells = this.cellsOf(ti + '_' + tj);
        if (!cells.size) continue;
        for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) yield* cells.get(i + '_' + j) ?? [];
      }
  }

  /** @param {ParkedCar} car @param {number} x @param {number} y @param {number} margin */
  touches(car, x, y, margin) {
    return outlineDistance(car, this.size, x, y) < margin;
  }

  /**
   * The nearest parked car whose body is within `reach` m of (x, y).
   * @param {number} x @param {number} y @param {number} reach
   * @returns {{car: ParkedCar, distance: number} | null}
   */
  nearest(x, y, reach) {
    /** @type {{car: ParkedCar, distance: number} | null} */
    let best = null;
    for (const car of this.around(x, y, reach)) {
      const distance = outlineDistance(car, this.size, x, y);
      if (distance <= (best?.distance ?? reach)) best = { car, distance };
    }
    return best;
  }

  /**
   * A parked car driven away (arcade mode): it stops nothing any more, and its tile no longer holds it when
   * it is drawn again.
   * @param {ParkedCar} car as given by `nearest`
   */
  take(car) {
    for (const [key, cells] of this.tiles)
      for (const [cell, list] of cells) {
        if (!list.includes(car)) continue;
        cells.set(
          cell,
          list.filter((one) => one !== car),
        );
        this.forget(key, car);
        return;
      }
  }

  /** @param {string} key tile @param {ParkedCar} car */
  forget(key, car) {
    if (!this.data) return;
    const k = parkedCars(this.data, this.grid, key).findIndex((one) => one.x === car.x && one.y === car.y);
    if (k < 0) return;
    const flat = this.data.cars[key];
    if (!this.whole.has(key)) this.whole.set(key, flat);
    this.data.cars[key] = flat.filter((_, i) => Math.floor(i / 3) !== k);
  }

  /** Every car taken is back in its place (a mission played again). @returns {string[]} the tiles to draw again */
  putBack() {
    const keys = [...this.whole.keys()];
    for (const [key, flat] of this.whole) {
      if (this.data) this.data.cars[key] = flat;
      this.tiles.delete(key);
    }
    this.whole.clear();
    return keys;
  }
}
