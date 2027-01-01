// @ts-check
/**
 * The reckless van of the arcade mode (ADR 0027): it drives along a way of its own through the traffic, stops at no light,
 * changes its pace, slows down for the bends and overtakes what is in front of it. Pure logic, world metres (x east,
 * y north), headings in radians.
 */
import { cumulative, polylinePoint } from './traffic.js';

/** @typedef {import('../settings/settings.js').Settings['arcade']['van']} VanSettings */
/** @typedef {{x: number, y: number, h: number, v: number, length: number}} InTheWay a vehicle around, and its speed (m/s) */

/** @param {number} kmh */
const ms = (kmh) => kmh / 3.6;

/**
 * Highest speed at each point of a way, slow in the bends and before them (m/s).
 * @param {ArrayLike<number>} pts flat [x, y, ...] @param {ArrayLike<number>} cum distance at each point (m) @param {VanSettings} p
 */
export function bendSpeeds(pts, cum, p) {
  const n = cum.length;
  const speeds = new Float64Array(n).fill(ms(p.fleeing));
  const heading = (/** @type {number} */ a, /** @type {number} */ b) =>
    Math.atan2(pts[b * 2 + 1] - pts[a * 2 + 1], pts[b * 2] - pts[a * 2]);
  for (let k = 0; k < n; k++) {
    let a = k,
      b = k;
    while (a > 0 && cum[k] - cum[a] < p.bendReach) a--;
    while (b < n - 1 && cum[b] - cum[k] < p.bendReach) b++;
    if (a === k || b === k) continue;
    const turn = heading(k, b) - heading(a, k);
    const bend = Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) / ((cum[b] - cum[a]) / 2);
    if (bend > 0) speeds[k] = Math.min(speeds[k], Math.max(ms(p.slowest) / 2, Math.sqrt(p.sideways / bend)));
  }
  for (let k = n - 2; k >= 0; k--)
    speeds[k] = Math.min(speeds[k], Math.sqrt(speeds[k + 1] ** 2 + 2 * p.braking * (cum[k + 1] - cum[k])));
  return speeds;
}

export class Van {
  /**
   * @param {VanSettings} p @param {{x: number[], y: number[]}} way where it goes @param {number} start its place along it (m)
   * @param {() => number} random from 0 up to 1
   */
  constructor(p, { x, y }, start, random) {
    this.p = p;
    this.random = random;
    this.pts = Float64Array.from(x.flatMap((at, k) => [at, y[k]]));
    this.cum = cumulative(this.pts);
    this.speeds = bendSpeeds(this.pts, this.cum, p);
    /** its middle along the way, and how far it has moved aside to the left (m) */
    this.s = start;
    this.aside = 0;
    /** speed (m/s) */
    this.v = 0;
    this.pace = ms(p.slowest);
    /** time before it changes its pace, left to flee, since something stands in its way, and left to squeeze through (s) */
    this.change = 0;
    this.flee = 0;
    this.blocked = 0;
    this.squeeze = 0;
    this.braking = false;
  }

  get length() {
    return this.cum[this.cum.length - 1];
  }

  /** What is left of its way (m). */
  get left() {
    return Math.max(0, this.length - this.s);
  }

  /** Its middle, on the chord between its axles. */
  get place() {
    const half = this.p.length / 3;
    const at = (/** @type {number} */ s) => polylinePoint(this.pts, this.cum, s, -this.aside);
    const front = at(Math.min(this.length, this.s + half)),
      back = at(Math.max(0, this.s - half));
    return {
      x: (front.x + back.x) / 2,
      y: (front.y + back.y) / 2,
      h: Math.atan2(front.y - back.y, front.x - back.x),
    };
  }

  /**
   * Its trail from the place nearest to (x, y) to its back, for the player who lost sight of it at a crossing.
   * @param {import('./routeFinder.js').WayAhead} way its own @param {number} x @param {number} y @param {number} reach longest trail (m)
   * @returns {import('./routeFinder.js').WayAhead}
   */
  trail(way, x, y, reach) {
    let from = 0,
      to = 0,
      least = Infinity;
    for (let k = 0; k < this.cum.length && this.cum[k] < this.s - this.p.length; k++) {
      to = k;
      if (this.s - this.cum[k] > reach) continue;
      const distance = Math.hypot(way.x[k] - x, way.y[k] - y);
      if (distance < least) [from, least] = [k, distance];
    }
    const part = (/** @type {number[]} */ values) => values.slice(from, to + 1);
    return { x: part(way.x), y: part(way.y), left: part(way.left) };
  }

  /** It has seen the police: full speed for a while. */
  scare() {
    this.flee = this.p.fleeTime;
  }

  /**
   * One step along its way.
   * @param {number} dt s @param {number} behind distance to the police (m): left far behind, it takes its time
   * @param {readonly InTheWay[]} around the other vehicles
   */
  update(dt, behind, around) {
    const { p } = this;
    this.flee = Math.max(0, this.flee - dt);
    this.change -= dt;
    if (this.change <= 0) {
      this.change = p.paceTime * (0.5 + this.random());
      this.pace = ms(p.slowest + this.random() * (p.fastest - p.slowest));
    }
    const pace = this.flee ? ms(p.fleeing) : behind > p.calmReach ? ms(p.calm) : this.pace;
    const k = Math.min(
      this.cum.length - 1,
      this.cum.findIndex((at) => at >= this.s),
    );
    const wanted = Math.min(pace, this.speeds[Math.max(0, k)], this.steer(dt, around));
    const before = this.v;
    this.v = Math.max(0, this.v + Math.max(-p.braking * dt, Math.min(p.acceleration * dt, wanted - this.v)));
    this.braking = this.v < before || this.v === 0;
    this.s = Math.min(this.length, this.s + this.v * dt);
  }

  /** Moves aside to overtake; the speed at which it can go on (m/s). @param {number} dt @param {readonly InTheWay[]} around */
  steer(dt, around) {
    const { p } = this;
    const ahead = this.ahead(around);
    const right = ahead(0),
      left = ahead(p.overtake);
    // back on its side only once it has passed
    const overtakes = right.gap < p.lookahead && left.gap > right.gap;
    const wish = overtakes || ahead(0, -p.length).gap < p.length ? p.overtake : 0;
    const step = p.asideSpeed * dt;
    this.aside += Math.max(-step, Math.min(step, wish - this.aside));
    const { gap, v } = ahead(this.aside);
    const room = gap - p.length - p.gap;
    const speed = room > 0 ? Math.sqrt(v * v + 2 * p.braking * 0.6 * room) : Math.min(v, this.v);
    // nobody gives way to it for long: it squeezes through
    this.blocked = this.v < 1 && room < 1 ? this.blocked + dt : Math.max(0, this.blocked - dt / 2);
    if (this.blocked > p.patience) this.squeeze = p.squeezeTime;
    this.squeeze = Math.max(0, this.squeeze - dt);
    if (this.squeeze) return Math.max(speed, ms(p.slowest) / 2);
    return room > 0 ? speed : Math.max(0, Math.min(speed, v));
  }

  /**
   * The nearest vehicle ahead at some distance aside from its way: how far its middle is, and its speed the same way.
   * @param {readonly InTheWay[]} around
   */
  ahead(around) {
    const { x, y, h } = polylinePoint(this.pts, this.cum, this.s, 0);
    const [cos, sin] = [Math.cos(h), Math.sin(h)];
    const seen = around.map((one) => ({
      along: (one.x - x) * cos + (one.y - y) * sin,
      aside: (one.y - y) * cos - (one.x - x) * sin,
      v: Math.max(0, one.v * Math.cos(one.h - h)),
      longer: Math.max(0, one.length - this.p.length) / 2,
    }));
    return (/** @type {number} */ aside, /** @type {number} */ from = 0) => {
      let best = { gap: Infinity, v: 0 };
      for (const one of seen) {
        const gap = one.along - one.longer;
        if (one.along > from && gap < best.gap && Math.abs(one.aside - aside) < this.p.width)
          best = { gap, v: one.v };
      }
      return best;
    };
  }
}
