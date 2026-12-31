// @ts-check
/**
 * The drivers whose car the player of the arcade mode took (ADR 0027): each one gets out unharmed, walks to the
 * roadside, and stands there grumbling at the player. Pure logic, no Three.js. World metres, headings in radians.
 */

/** @typedef {{x: number, y: number}} Spot */
/** @typedef {import('../settings/settings.js').Settings['arcade']['evicted']} EvictedSettings */

/**
 * @typedef {object} EvictedDriver
 * @property {number} x @property {number} y @property {number} z height of the road it stands on (m)
 * @property {number} h way it faces @property {number} look which of the people sprites
 * @property {Spot} to where it goes to stand @property {boolean} moving
 * @property {number} walked distance covered, for its legs (m) @property {number} stood time it has stood (s)
 */

/**
 * Where a driver goes to stand: the nearest spot of the roadside, and the side of the car it gets out on.
 * @param {readonly Spot[]} doors left and right of the car @param {readonly Spot[]} roadside free spots
 * @returns {{from: Spot, to: Spot}} beside the car when there is no roadside near it
 */
export function wayOut(doors, roadside) {
  let best = { from: doors[0], to: doors[0], length: Infinity };
  for (const from of doors)
    for (const to of roadside) {
      const length = Math.hypot(to.x - from.x, to.y - from.y);
      if (length < best.length) best = { from, to, length };
    }
  return { from: best.from, to: best.to };
}

export class EvictedDrivers {
  /** @param {EvictedSettings} p @param {number} speed they walk at (m/s) @param {number} radius of a person (m) */
  constructor(p, speed, radius) {
    this.p = p;
    this.speed = speed;
    this.radius = radius;
    /** @type {EvictedDriver[]} */
    this.people = [];
  }

  /**
   * A driver gets out; the first one of all leaves when there are too many.
   * @param {{from: Spot, to: Spot}} way @param {number} z @param {number} look
   */
  add({ from, to }, z, look) {
    const h = Math.atan2(to.y - from.y, to.x - from.x);
    this.people.push({ ...from, z, h, look, to, moving: true, walked: 0, stood: 0 });
    if (this.people.length > this.p.most) this.people.shift();
  }

  /**
   * They walk to the roadside, then stand turned to the player; far from it, they are gone.
   * @param {number} dt @param {Spot} player
   */
  update(dt, player) {
    for (const one of this.people) this.step(one, dt, player);
    this.people = this.people.filter(
      (one) => Math.hypot(one.x - player.x, one.y - player.y) < this.p.keptRadius,
    );
  }

  /** @param {EvictedDriver} one @param {number} dt @param {Spot} player */
  step(one, dt, player) {
    const dx = one.to.x - one.x,
      dy = one.to.y - one.y;
    const left = Math.hypot(dx, dy),
      length = Math.min(left, this.speed * dt);
    one.moving = left > 0;
    if (one.moving) {
      one.x += (dx / left) * length;
      one.y += (dy / left) * length;
      one.walked += length;
      one.h = Math.atan2(dy, dx);
      return;
    }
    one.stood += dt;
    one.h = Math.atan2(player.y - one.y, player.x - one.x);
  }

  /** Whether a driver still shows its anger. @param {EvictedDriver} one */
  grumbles(one) {
    return one.stood < this.p.angryTime;
  }

  /** How high a driver jumps with anger, once at the roadside (m). @param {EvictedDriver} one */
  hop(one) {
    if (one.moving || !this.grumbles(one)) return 0;
    return this.p.hopHeight * Math.abs(Math.sin((Math.PI * one.stood) / this.p.hopTime));
  }

  /** Those who still cross the road, for the traffic to brake. @returns {import('./traffic.js').Obstacle[]} */
  obstacles() {
    return this.people
      .filter((one) => one.moving)
      .map((one) => ({ x: one.x, y: one.y, z: one.z, r: this.radius, v: 0, h: one.h }));
  }
}
