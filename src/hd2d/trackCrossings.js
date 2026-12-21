// @ts-check
/**
 * Where the roads cross the tram tracks, so that the cars never wait on them: the stretches of each lane where
 * a car would stand in the way of a tram, and the rule that holds a car before such a stretch unless it has
 * the room to clear it beyond ("don't block the tracks", like a level crossing: French Code de la route,
 * article R422-3). Only the crossings count: a lane running along the tracks, the tram in the middle of the
 * street, is not one. Pure logic, world metres (x east, y north).
 */

import { SegmentCells } from './segmentCells.js';

/**
 * @typedef {Pick<import('./traffic.js').Lane, 'pts' | 'cum' | 'length' | 'bridge' | 'tunnel'>} Lane what the
 * crossings need of a lane of the traffic, or of a stretch of a bus route
 */

/** Side of the cells that index the track segments (m). */
const CELL = 50;

/**
 * @typedef {object} CrossingSettings
 * @property {number} reach a point of the car path this close to a track axis puts the car in the way of a
 * tram (m) @property {number} sample step along the lanes (m) @property {number} crossAngle smallest angle
 * between the lane and the track that makes a crossing (degrees) @property {number} merge stretches closer
 * than this make one, a car cannot wait between them (m)
 */

/**
 * Stretches of each lane that cross the tram tracks, as flat [start, end, ...] distances along the lane,
 * in order; none on a bridge or in a tunnel, which do not meet the tracks on the ground.
 * @template {Lane} L
 * @param {L[]} lanes @param {Float64Array[]} tracks axes of the tracks on the ground, flat [x, y, ...]
 * @param {(lane: L) => number} offsetOf where the cars drive, right of the lane centre line (m)
 * @param {CrossingSettings} p @returns {number[][]}
 */
export function crossingZones(lanes, tracks, offsetOf, p) {
  const cells = new SegmentCells(tracks, CELL);
  const minSin = Math.sin((p.crossAngle * Math.PI) / 180);
  return lanes.map((lane) =>
    lane.bridge || lane.tunnel ? [] : mergeZones(laneZones(lane, offsetOf(lane), cells, minSin, p), p.merge),
  );
}

/**
 * Stretches of a lane where its path meets a track at a crossing angle, not yet merged.
 * @param {Lane} lane @param {number} offset @param {SegmentCells} cells @param {number} minSin
 * @param {CrossingSettings} p @returns {number[]}
 */
function laneZones(lane, offset, cells, minSin, p) {
  const { pts, cum } = lane;
  /** @type {number[]} */
  const out = [];
  for (let k = 1; k < cum.length; k++) {
    const length = cum[k] - cum[k - 1];
    if (length <= 0) continue;
    const ux = (pts[k * 2] - pts[k * 2 - 2]) / length,
      uy = (pts[k * 2 + 1] - pts[k * 2 - 1]) / length;
    const mx = (pts[k * 2] + pts[k * 2 - 2]) / 2 + uy * offset,
      my = (pts[k * 2 + 1] + pts[k * 2 - 1]) / 2 - ux * offset;
    // most segments are far from every track: one look at their middle skips them
    if (!cells.within(mx, my, length / 2 + p.reach)) continue;
    /** @type {(ax: number, ay: number, bx: number, by: number) => boolean} */
    const across = (ax, ay, bx, by) => {
      const L = Math.hypot(bx - ax, by - ay) || 1;
      return Math.abs((ux * (by - ay) - uy * (bx - ax)) / L) >= minSin;
    };
    const steps = Math.max(1, Math.ceil(length / p.sample));
    for (let q = 0; q <= steps; q++) {
      const f = q / steps;
      const x = pts[k * 2 - 2] + ux * length * f + uy * offset,
        y = pts[k * 2 - 1] + uy * length * f - ux * offset;
      if (!cells.some(x, y, p.reach, across)) continue;
      const s = cum[k - 1] + length * f;
      const half = length / steps / 2;
      out.push(Math.max(0, s - half), Math.min(lane.length, s + half));
    }
  }
  return out;
}

/**
 * Stretches in order joined where they overlap or lie closer than `gap`.
 * @param {number[]} zones flat [start, end, ...], starts in order @param {number} gap @returns {number[]}
 */
export function mergeZones(zones, gap) {
  /** @type {number[]} */
  const out = [];
  for (let k = 0; k < zones.length; k += 2) {
    const n = out.length;
    if (n && zones[k] - out[n - 1] < gap) out[n - 1] = Math.max(out[n - 1], zones[k + 1]);
    else out.push(zones[k], zones[k + 1]);
  }
  return out;
}

/**
 * Stretches of a bus route that cross the tram tracks, as flat [start, end, ...] distances `s` along it (m), in
 * order. The route points are `step` m apart in `s`, but the buses drive them moved on to the guidance line
 * (#85), where they are not: the stretches are found along the driven line, then given back in `s`. The
 * points off the ground (on a bridge deck) cross no track.
 * @param {{x: Float64Array, y: Float64Array, n: number, step: number}} route points the buses drive
 * @param {Float64Array[]} tracks axes of the tracks on the ground, flat [x, y, ...]
 * @param {(i: number) => boolean} atGrade whether the route point `i` is on the ground
 * @param {CrossingSettings} p @returns {number[]}
 */
export function routeCrossingZones(route, tracks, atGrade, p) {
  /** @type {{first: number, lane: Lane}[]} */
  const runs = [];
  let first = 0;
  for (let i = 0; i <= route.n; i++) {
    if (i < route.n && atGrade(i)) continue;
    if (i - first >= 2) runs.push({ first, lane: driven(route, first, i) });
    first = i + 1;
  }
  const found = crossingZones(
    runs.map((run) => run.lane),
    tracks,
    () => 0,
    p,
  );
  /** @type {number[]} */
  const out = [];
  found.forEach((zones, k) => {
    for (const d of zones) out.push(routeDistance(runs[k], d, route.step));
  });
  return mergeZones(out, p.merge);
}

/**
 * The driven line of the route points [first, end) as a lane, with its real distances.
 * @param {{x: Float64Array, y: Float64Array}} route @param {number} first @param {number} end @returns {Lane}
 */
function driven(route, first, end) {
  const pts = new Float64Array((end - first) * 2);
  const cum = new Float64Array(end - first);
  for (let i = first; i < end; i++) {
    const j = i - first;
    pts[j * 2] = route.x[i];
    pts[j * 2 + 1] = route.y[i];
    if (j) cum[j] = cum[j - 1] + Math.hypot(route.x[i] - route.x[i - 1], route.y[i] - route.y[i - 1]);
  }
  return { pts, cum, length: cum[cum.length - 1], bridge: false, tunnel: false };
}

/**
 * Distance `s` along the route of the point `d` m along the driven line of a run of its points.
 * @param {{first: number, lane: Lane}} run @param {number} d @param {number} step @returns {number}
 */
function routeDistance(run, d, step) {
  const cum = run.lane.cum;
  let lo = 0,
    hi = cum.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (cum[mid] <= d) lo = mid;
    else hi = mid;
  }
  const length = cum[hi] - cum[lo];
  const f = length > 0 ? Math.min(1, Math.max(0, (d - cum[lo]) / length)) : 0;
  return (run.first + lo + f) * step;
}

/**
 * @typedef {object} HoldSettings
 * @property {number} minGap distance kept to the vehicle ahead when stopped (m)
 * @property {number} trackClearMargin room left between the tracks and the rear of a car waiting beyond (m)
 * @property {number} maxBraking hardest braking (m/s²)
 */

/**
 * Free distance a vehicle must stop within so as not to wait on the tracks, Infinity when it may go on: it
 * stops before the first stretch ahead where it would come to a halt, unless it can no longer stop before it.
 * A moving leader is counted where it would stop braking its hardest: no nearer than that, so the follower
 * never enters on the hope that it drives on. A stretch its front has entered is crossed whatever happens.
 * @param {number[]} zones stretches ahead, flat [start, end, ...] from the front of the vehicle, in order
 * @param {number} gap free distance to what it stops at (leader, stop line, obstacle; Infinity for none)
 * @param {number} leaderSpeed speed of that leader (m/s) @param {number} length of the vehicle (m)
 * @param {number} speed of the vehicle (m/s) @param {HoldSettings} p @returns {number}
 */
export function holdBeforeTracks(zones, gap, leaderSpeed, length, speed, p) {
  if (gap === Infinity) return Infinity;
  const room = gap + (leaderSpeed * leaderSpeed) / (2 * p.maxBraking);
  for (let k = 0; k < zones.length; k += 2) {
    const start = zones[k],
      end = zones[k + 1];
    // a front standing at the start of the tracks waits there: it has not entered them
    if (start < 0) continue;
    // it stops before the tracks anyway, or has the room to stop beyond them
    if (gap <= start) return Infinity;
    if (room >= end + length + p.minGap + p.trackClearMargin) continue;
    if (start >= (speed * speed) / (2 * p.maxBraking)) return start;
  }
  return Infinity;
}

/**
 * Whether a vehicle that would stop at a red light `toLine` m ahead would wait on tracks it is already
 * committed to, its body on them or its front too close to stop before them: it then drives on through the
 * light to clear them, as at a level crossing, instead of stopping there. Tracks it can still stop before are
 * left to holdBeforeTracks.
 * @param {number[]} zones stretches around the vehicle, flat [start, end, ...] from its front, in order;
 * those behind its rear are ignored
 * @param {number} toLine free distance to the stop line (m) @param {number} length of the vehicle (m)
 * @param {number} speed of the vehicle (m/s) @param {HoldSettings} p @returns {boolean}
 */
export function clearsTracks(zones, toLine, length, speed, p) {
  const brakingDistance = (speed * speed) / (2 * p.maxBraking);
  for (let k = 0; k < zones.length; k += 2) {
    const start = zones[k],
      end = zones[k + 1];
    if (end <= -length) continue;
    // a front standing at the start of the tracks has not entered them
    if (start >= toLine || start >= brakingDistance) return false;
    if (toLine < end + length + p.trackClearMargin) return true;
  }
  return false;
}
