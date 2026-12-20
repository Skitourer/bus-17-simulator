// @ts-check
/**
 * Score of a player of a split-screen game (#51): the stops served and how close to the timetable, the
 * stops missed, the red lights run, the bumps and the over-speeds (#266); then the ranking of the players. Pure logic, no DOM.
 */

/** @typedef {import('../settings/settings.js').Settings['score']} ScoreSettings */

/**
 * What a player did on its service; the red lights and bumps are counted by the player itself.
 * @typedef {object} ServiceRecord
 * @property {number} served stops served @property {number} onTime stops served on time
 * @property {number} late time away from the timetable at the stops served off time, early or late, each
 *   stop counting at most its cap (s)
 * @property {number} missed stops passed without serving them
 */

/** @returns {ServiceRecord} */
export function newRecord() {
  return { served: 0, onTime: 0, late: 0, missed: 0 };
}

/**
 * Count a stop in the record: served with its gap to the timetable (s, negative when early), or missed.
 * @param {ServiceRecord} record changed in place @param {'served' | 'missed' | 'passed'} type
 * @param {number} gap s @param {number} tolerance a gap under this is on time (s)
 * @param {number} cap most of a gap that counts, so that one bad stop does not wipe out a service (s)
 */
export function recordStop(record, type, gap, tolerance, cap) {
  if (type === 'missed') record.missed++;
  if (type !== 'served') return;
  record.served++;
  if (Math.abs(gap) < tolerance) record.onTime++;
  else record.late += Math.min(Math.abs(gap), cap);
}

/**
 * Points of a service, never below zero.
 * @param {ServiceRecord} record @param {{redLights: number, bumps: number, overSpeeds?: number}} faults
 * @param {ScoreSettings} p
 */
export function points(record, faults, p) {
  const total =
    record.served * p.servedStop +
    record.onTime * p.onTimeBonus -
    (record.late / 60) * p.perMinuteOff -
    record.missed * p.missedStop -
    faults.redLights * p.redLight -
    faults.bumps * p.bump -
    (faults.overSpeeds ?? 0) * p.overSpeed;
  return Math.max(0, Math.round(total));
}

/**
 * Order of the players, best first: by points, then by fewer missed stops, then in player order.
 * @param {readonly {points: number, missed: number}[]} results @returns {number[]} player indices
 */
export function ranking(results) {
  return results
    .map((r, k) => ({ ...r, k }))
    .sort((a, b) => b.points - a.points || a.missed - b.missed || a.k - b.k)
    .map((r) => r.k);
}
