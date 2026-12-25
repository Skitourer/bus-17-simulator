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
    this.halfLength = car.carLength / 2;
    this.halfWidth = car.carWidth / 2;
    /** @type {Map<string, Map<string, ParkedCar[]>>} cars of each cell, by tile */
    this.tiles = new Map();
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
    if (!this.data) return false;
    const { x0, y0, size } = this.grid;
    const reach = this.halfLength + this.halfWidth + Math.max(0, margin);
    const i0 = Math.floor((x - reach) / CELL),
      i1 = Math.floor((x + reach) / CELL),
      j0 = Math.floor((y - reach) / CELL),
      j1 = Math.floor((y + reach) / CELL);
    for (let ti = Math.floor((x - reach - x0) / size); ti <= Math.floor((x + reach - x0) / size); ti++)
      for (let tj = Math.floor((y - reach - y0) / size); tj <= Math.floor((y + reach - y0) / size); tj++) {
        const cells = this.cellsOf(ti + '_' + tj);
        if (!cells.size) continue;
        for (let i = i0; i <= i1; i++)
          for (let j = j0; j <= j1; j++)
            for (const car of cells.get(i + '_' + j) ?? []) if (this.touches(car, x, y, margin)) return true;
      }
    return false;
  }

  /** @param {ParkedCar} car @param {number} x @param {number} y @param {number} margin */
  touches(car, x, y, margin) {
    const c = Math.cos(car.h),
      s = Math.sin(car.h);
    const along = Math.abs((x - car.x) * c + (y - car.y) * s) - this.halfLength,
      across = Math.abs((y - car.y) * c - (x - car.x) * s) - this.halfWidth;
    if (margin <= 0) return Math.max(along, across) < margin;
    return Math.hypot(Math.max(0, along), Math.max(0, across)) < margin;
  }
}
