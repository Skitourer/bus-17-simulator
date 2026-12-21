// @ts-check
/**
 * Where the roads cross the tram tracks, so that the cars never wait on them: the stretches of each lane where
 * a car would stand in the way of a tram, and the rule that holds a car before such a stretch unless it has
 * the room to clear it beyond ("don't block the tracks", like a level crossing: French Code de la route,
 * article R422-3). Only the crossings count: a lane running along the tracks, the tram in the middle of the
 * street, is not one. Pure logic, world metres (x east, y north).
 */

import { SegmentCells } from './segmentCells.js';

/** @typedef {import('./traffic.js').Lane} Lane */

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
 * @param {Lane[]} lanes @param {Float64Array[]} tracks axes of the tracks on the ground, flat [x, y, ...]
 * @param {(lane: Lane) => number} offsetOf where the cars drive, right of the lane centre line (m)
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
    if (start <= 0) continue;
    // it stops before the tracks anyway, or has the room to stop beyond them
    if (gap <= start) return Infinity;
    if (room >= end + length + p.minGap + p.trackClearMargin) continue;
    if (start >= (speed * speed) / (2 * p.maxBraking)) return start;
  }
  return Infinity;
}
