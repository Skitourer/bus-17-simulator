// @ts-check
/** Speed the test pilot (?auto) asks for (#85): pure logic, no Three.js. */

import { approachSpeed } from './signals.js';

/**
 * Highest speed for the bends of a track over the next metres: v² / radius stays below `acceleration`.
 * @param {{curv: (s: number) => number}} track its curvature (1/m)
 * @param {number} s distance along the track (m) @param {number} reach how far ahead it looks (m)
 * @param {number} acceleration sideways acceleration allowed (m/s²) @returns {number} m/s
 */
export function bendSpeed(track, s, reach, acceleration) {
  let sharpest = 0;
  for (let d = 0; d <= reach; d++) sharpest = Math.max(sharpest, Math.abs(track.curv(s + d)));
  return Math.sqrt(acceleration / sharpest); // straight on: infinite
}

/**
 * Speed the autopilot aims at: its top speed, braking progressively a metre before a red stop line, behind
 * the vehicle ahead and at the end of its route. Past the end of a bus route its progress stays at the route
 * length while it drives on, and its look-ahead point there would turn it round and round: it stops.
 * @param {object} room
 * @param {number | null} room.stopLine distance to the stop line where it must wait (m), or null
 * @param {number} room.clear free distance to the vehicle ahead (m)
 * @param {number} room.toRouteEnd distance from the middle of the bus to the end of its route (m)
 * @param {number} room.bend highest speed for the bends ahead (m/s, see bendSpeed)
 * @param {number} room.top highest speed allowed (m/s) @param {number} room.braking deceleration (m/s²)
 * @returns {number} m/s
 */
export function autopilotSpeed({ stopLine, clear, toRouteEnd, bend, top, braking }) {
  const room = Math.min(stopLine === null ? Infinity : stopLine - 1, clear, toRouteEnd);
  return Math.min(top, bend, approachSpeed(room, braking));
}
