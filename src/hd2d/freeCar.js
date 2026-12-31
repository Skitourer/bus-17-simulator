// @ts-check
/**
 * The cars the player of the arcade mode drives in the city (ADR 0027): a car within reach, parked or driven, is taken,
 * driven with the bicycle model of `drive.js`, and left where it stops, where it stays an obstacle and can be
 * taken again. Pure logic, no Three.js: the drawing, the obstacles and the controls are the caller's.
 */
import { outlineDistance } from './roadside.js';

/** @typedef {import('../settings/settings.js').Settings} Settings */
/** @typedef {import('./roadside.js').ParkedCar} ParkedCar */
/**
 * A car left by the player: its height (m), its colour, how long it has kept vehicles waiting (s), the bumps it took
 * in a mission, and whether they broke it down.
 * @typedef {ParkedCar & {z: number, colour: number, blocking?: number, bumps?: number, broken?: boolean}} MovedCar
 */
/** @typedef {Pose & {z?: number, v: number, length: number, width: number}} RoadUser a vehicle of the traffic, at its middle */
/** @typedef {{x: number, y: number, h: number}} Pose */

/**
 * Body of a car for `Drive`: the size of the parked cars and of the traffic, the axles as far from each end.
 * @param {Pick<Settings['traffic'], 'carLength' | 'carWidth' | 'wheelbaseShare'>} t
 * @returns {{bodyLength: number, bodyWidth: number, wheelbase: number, rearOverhang: number}}
 */
export function carBody(t) {
  const wheelbase = t.carLength * t.wheelbaseShare;
  return {
    bodyLength: t.carLength,
    bodyWidth: t.carWidth,
    wheelbase,
    rearOverhang: (t.carLength - wheelbase) / 2,
  };
}

/**
 * Where the driver may step out of a car, `clear` m from its body: by its own door on the left, then by the
 * right one, behind and before the car.
 * @param {Pose} car @param {{carLength: number, carWidth: number}} size @param {number} clear m
 * @returns {{x: number, y: number}[]}
 */
export function exitSpots(car, size, clear) {
  const c = Math.cos(car.h),
    s = Math.sin(car.h);
  const side = size.carWidth / 2 + clear,
    end = size.carLength / 2 + clear;
  return [
    [0, side],
    [0, -side],
    [-end, 0],
    [end, 0],
  ].map(([along, left]) => ({ x: car.x + c * along - s * left, y: car.y + s * along + c * left }));
}

/**
 * The nearest car of the traffic whose body is within `reach` m of (x, y), stopped or moving; never a bike.
 * @template {{x: number, y: number, h: number, bike: boolean}} V
 * @param {readonly V[]} vehicles @param {{carLength: number, carWidth: number}} size
 * @param {number} x @param {number} y @param {number} reach
 * @returns {{car: V, distance: number} | null}
 */
export function nearestDriven(vehicles, size, x, y, reach) {
  let best = null;
  for (const car of vehicles) {
    if (car.bike) continue;
    const distance = outlineDistance(car, size, x, y);
    if (distance <= (best?.distance ?? reach)) best = { car, distance };
  }
  return best;
}

/**
 * Turn of the view around the car after `dt`: the player's own while it looks around, then back behind the
 * car, once `delay` s have passed without a look and while the car drives.
 * @param {number} yaw rad @param {number} idle s since the last look @param {boolean} moving @param {number} dt
 * @param {{lookDelay: number, lookReturnTime: number}} p
 */
export function settleLook(yaw, idle, moving, dt, p) {
  if (!moving || idle < p.lookDelay) return yaw;
  const wrapped = Math.atan2(Math.sin(yaw), Math.cos(yaw));
  return wrapped * Math.exp(-dt / p.lookReturnTime);
}

/**
 * Whether a vehicle stands just behind a car left in its way, less than `reach` m from it.
 * @param {RoadUser} vehicle @param {MovedCar} car @param {{carLength: number, carWidth: number}} size
 * @param {{towReach: number, towSide: number, waitSpeed: number}} p
 */
export function waitsBehind(vehicle, car, size, p) {
  if (vehicle.v > p.waitSpeed) return false;
  const c = Math.cos(vehicle.h),
    s = Math.sin(vehicle.h);
  const dx = car.x - vehicle.x,
    dy = car.y - vehicle.y;
  if (dx * c + dy * s <= 0) return false;
  // a car parked beside the lane is no obstacle: the vehicle waits there for something else
  const turn = car.h - vehicle.h;
  const across = Math.abs(Math.sin(turn)) * size.carLength + Math.abs(Math.cos(turn)) * size.carWidth;
  if (Math.abs(dy * c - dx * s) > (across + vehicle.width) / 2 + p.towSide) return false;
  const nose = { x: vehicle.x + (c * vehicle.length) / 2, y: vehicle.y + (s * vehicle.length) / 2 };
  return outlineDistance(car, size, nose.x, nose.y) < p.towReach;
}

/** The cars the player left on its way, the oldest given up when there are too many. */
export class MovedCars {
  /**
   * @param {{carLength: number, carWidth: number}} size @param {number} most cars kept
   * @param {number} levelGap a car this much higher or lower is on another level (m)
   */
  constructor(size, most, levelGap) {
    this.size = size;
    this.most = most;
    this.levelGap = levelGap;
    /** @type {MovedCar[]} */
    this.cars = [];
  }

  /** @param {MovedCar} car */
  leave(car) {
    this.cars.push(car);
    if (this.cars.length > this.most) this.cars.shift();
  }

  /** @param {MovedCar} car */
  take(car) {
    this.cars = this.cars.filter((one) => one !== car);
  }

  /**
   * Tow away the cars that keep vehicles waiting for `delay` s in all: nothing stays blocked for ever.
   * @param {number} dt @param {(car: MovedCar) => boolean} blocks whether a vehicle waits for the car now
   * @param {number} delay s @returns {MovedCar[]} the cars towed now
   */
  tow(dt, blocks, delay) {
    for (const car of this.cars) if (blocks(car)) car.blocking = (car.blocking ?? 0) + dt;
    const towed = this.cars.filter((car) => (car.blocking ?? 0) >= delay);
    if (towed.length) this.cars = this.cars.filter((car) => !towed.includes(car));
    return towed;
  }

  /**
   * The nearest car whose body is within `reach` m of (x, y), at the height z; one that broke down drives no more.
   * @param {number} x @param {number} y @param {number} z @param {number} reach
   * @returns {{car: MovedCar, distance: number} | null}
   */
  nearest(x, y, z, reach) {
    let best = null;
    for (const car of this.cars) {
      if (car.broken) continue;
      const distance = outlineDistance(car, this.size, x, y);
      if (Math.abs(car.z - z) < this.levelGap && distance <= (best?.distance ?? reach))
        best = { car, distance };
    }
    return best;
  }

  /**
   * Whether a car comes within `margin` m of (x, y), at the height z; a negative margin lets a vehicle graze it.
   * @param {number} x @param {number} y @param {number} z @param {number} margin
   */
  hit(x, y, z, margin) {
    return this.cars.some(
      (car) => Math.abs(car.z - z) < this.levelGap && outlineDistance(car, this.size, x, y) < margin,
    );
  }
}
