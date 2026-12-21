// @ts-check
/** Speed the test pilot (?auto) asks for (#85): pure logic, no Three.js. */

import { approachSpeed } from './signals.js';

/**
 * Speed the autopilot aims at: its top speed, braking progressively a metre before a red stop line, behind
 * the vehicle ahead and at the end of its route. Past the end of a bus route its progress stays at the route
 * length while it drives on, and its look-ahead point there would turn it round and round: it stops.
 * @param {object} room
 * @param {number | null} room.stopLine distance to the stop line where it must wait (m), or null
 * @param {number} room.clear free distance to the vehicle ahead (m)
 * @param {number} room.toRouteEnd distance from the middle of the bus to the end of its route (m)
 * @param {number} room.top highest speed allowed (m/s) @param {number} room.braking deceleration (m/s²)
 * @returns {number} m/s
 */
export function autopilotSpeed({ stopLine, clear, toRouteEnd, top, braking }) {
  const room = Math.min(stopLine === null ? Infinity : stopLine - 1, clear, toRouteEnd);
  return Math.min(top, approachSpeed(room, braking));
}
