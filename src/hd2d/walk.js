// @ts-check
/**
 * The walking pedestrian of the pedestrian mode (#205, ADR 0022): free walking on a disc that slides along
 * obstacles, heights followed like a vehicle on bridges. Same frame as `drive.js`: x east, y north, heading h =
 * math angle (0 = east, counter-clockwise). Pure: the obstacles and the surface are injected.
 */

/** @typedef {import('../settings/settings.js').Settings['walk']} WalkSettings */
/**
 * Walking keys or stick, 0 to 1: forward and back along the heading, left and right strafe (they never turn).
 * @typedef {object} WalkInput
 * @property {boolean | number} up forward
 * @property {boolean | number} down back
 * @property {boolean | number} left step to the left
 * @property {boolean | number} right step to the right
 * @property {boolean} [run]
 */
/**
 * Whether a walker centred at (x, y), standing at height z, overlaps an obstacle (building, water, vehicle).
 * @typedef {(x: number, y: number, z: number) => boolean} Blocked
 */
/** Walkable height at (x, y) for a walker now at height zRef (`Ground.surface`). @typedef {(x: number, y: number, zRef: number) => number} Surface */
/** @typedef {{x: number, y: number}} Spot */

// a blocked move is tried again turned by these angles (rad), shortened to its share along the new way,
// so that the walker slides along a wall at any slant; 5° steps keep it close to a slanted wall
const SLIDE_ANGLES = Array.from({ length: 17 }, (_, i) => ((i + 1) * 5 * Math.PI) / 180);

/** Angle brought back to (-π, π]. @param {number} a */
function wrap(a) {
  const turns = Math.round(a / (2 * Math.PI));
  return a - turns * 2 * Math.PI;
}

export class Walk {
  /** @param {WalkSettings} params */
  constructor(params) {
    this.p = params;
    this.x = 0;
    this.y = 0;
    this.h = 0;
    /** height of the feet, also the reference that keeps the walker on a bridge deck or under it */
    this.z = 0;
    this.vx = 0;
    this.vy = 0;
  }

  /** Stand still at (x, y), heading h, height z. @param {number} x @param {number} y @param {number} h @param {number} z */
  place(x, y, h, z) {
    this.x = x;
    this.y = y;
    this.h = wrap(h);
    this.z = z;
    this.vx = 0;
    this.vy = 0;
  }

  /** Speed (m/s). */
  get v() {
    return Math.hypot(this.vx, this.vy);
  }

  /** Height of the walker under the name the player code reads for a vehicle. */
  get busZ() {
    return this.z;
  }

  get center() {
    return { x: this.x, y: this.y };
  }

  /** Point `f` m ahead and `r` m to the right, as `Drive.point`. @param {number} f @param {number} [r] */
  point(f, r = 0) {
    const c = Math.cos(this.h),
      s = Math.sin(this.h);
    return { x: this.x + c * f + s * r, y: this.y + s * f - c * r };
  }

  /** Mouse look: turn by `delta` rad, counter-clockwise. @param {number} delta */
  look(delta) {
    this.h = wrap(this.h + delta);
  }

  /** Right stick: turn at `amount` (-1 to 1, positive to the left) of the turn rate for `dt` s. @param {number} amount @param {number} dt */
  turn(amount, dt) {
    this.look(amount * this.p.turnRate * dt);
  }

  /**
   * Walk for `dt` s: the velocity goes towards the input at the walker's acceleration, then the move slides
   * along what blocks it.
   * @param {WalkInput} input @param {number} dt @param {Surface} surface @param {Blocked} blocked
   */
  update(input, dt, surface, blocked) {
    this.accelerate(input, dt);
    const dx = this.vx * dt,
      dy = this.vy * dt;
    const length = Math.hypot(dx, dy);
    if (length === 0) return;
    // steps no longer than the radius, so that a fast walker on a slow frame cannot jump over a thin wall
    const steps = Math.ceil(length / this.p.radius);
    const x0 = this.x,
      y0 = this.y;
    for (let i = 0; i < steps; i++) if (!this.step(dx / steps, dy / steps, surface, blocked)) break;
    // what was lost against an obstacle is lost for the speed too: no push building up into a wall
    this.vx = (this.x - x0) / dt;
    this.vy = (this.y - y0) / dt;
  }

  /** @param {WalkInput} input @param {number} dt */
  accelerate(input, dt) {
    const p = this.p;
    let forward = Number(input.up) - Number(input.down),
      side = Number(input.right) - Number(input.left);
    // a diagonal is no faster than a straight walk
    const push = Math.hypot(forward, side);
    if (push > 1) {
      forward /= push;
      side /= push;
    }
    const speed = input.run ? p.runSpeed : p.speed;
    const c = Math.cos(this.h),
      s = Math.sin(this.h);
    const tx = (c * forward + s * side) * speed,
      ty = (s * forward - c * side) * speed;
    const ex = tx - this.vx,
      ey = ty - this.vy;
    const gap = Math.hypot(ex, ey),
      most = p.acceleration * dt;
    const k = gap <= most ? 1 : most / gap;
    this.vx += ex * k;
    this.vy += ey * k;
  }

  /**
   * Move by (dx, dy), else by the same move turned and shortened to slide along the obstacle; false when the
   * walker could not move at all.
   * @param {number} dx @param {number} dy @param {Surface} surface @param {Blocked} blocked
   */
  step(dx, dy, surface, blocked) {
    if (this.tryMove(dx, dy, surface, blocked)) return true;
    for (const a of SLIDE_ANGLES) {
      const c = Math.cos(a),
        s = Math.sin(a);
      for (const side of [1, -1]) {
        const rx = (dx * c - dy * s * side) * c,
          ry = (dx * s * side + dy * c) * c;
        if (this.tryMove(rx, ry, surface, blocked)) return true;
      }
    }
    return false;
  }

  /**
   * Move by (dx, dy) when the walker can stand there: no obstacle, no step up higher than `maxStep`, no drop
   * deeper than `maxDrop` (the side of a bridge deck).
   * @param {number} dx @param {number} dy @param {Surface} surface @param {Blocked} blocked
   */
  tryMove(dx, dy, surface, blocked) {
    const x = this.x + dx,
      y = this.y + dy;
    const z = surface(x, y, this.z);
    if (z - this.z > this.p.maxStep || this.z - z > this.p.maxDrop || blocked(x, y, z)) return false;
    this.x = x;
    this.y = y;
    this.z = z;
    return true;
  }

  /**
   * "Replace" (R): put a stuck walker on the nearest free candidate, at the height under it, stopped and
   * heading the same way; false when none is free.
   * @param {(x: number, y: number) => Iterable<Spot>} candidates @param {Surface} surface @param {Blocked} blocked
   */
  replace(candidates, surface, blocked) {
    const spot = nearestFree(
      this.x,
      this.y,
      candidates,
      (c) => !blocked(c.x, c.y, surface(c.x, c.y, this.z)),
    );
    if (!spot) return false;
    this.place(spot.x, spot.y, this.h, surface(spot.x, spot.y, this.z));
    return true;
  }
}

/**
 * Nearest of the candidates around (x, y) that is free, null when none is.
 * @template {Spot} T
 * @param {number} x @param {number} y @param {(x: number, y: number) => Iterable<T>} candidates
 * @param {(spot: T) => boolean} free
 * @returns {T | null}
 */
export function nearestFree(x, y, candidates, free) {
  const sorted = [...candidates(x, y)].sort(
    (a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y),
  );
  return sorted.find(free) ?? null;
}
