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
 * Gap to the timetable that counts at a stop (s, negative when early): none for being early at the first
 * stop, where the driver takes the service before the departure and waits there for it.
 * @param {number} index of the stop @param {number} gap s
 */
export function stopGap(index, gap) {
  return index === 0 ? Math.max(0, gap) : gap;
}

/**
 * Gap to the timetable where the vehicle is now (s, negative when early), shown by the SAE: the time it
 * should pass here runs from the time of the stop behind to that of the stop ahead along the leg between
 * them, so that leaving a stop on time reads on time rather than as early as the time to the next stop.
 * Before the first stop there is no stop behind: the gap is that of the first stop (no advance).
 * @param {{index: number, now: number, previous: number | null, next: number, remaining: number,
 *   length: number}} leg `index` of the stop ahead; `now` the clock, `previous` and `next` the times of the
 *   stops behind and ahead (s); `remaining` m to the stop ahead along a leg `length` m long
 */
export function positionGap({ index, now, previous, next, remaining, length }) {
  if (previous === null) return stopGap(index, now - next);
  const done = length > 0 ? Math.min(1, Math.max(0, 1 - remaining / length)) : 1;
  return now - (previous + done * (next - previous));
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

/**
 * Most points a service could have earned: each stop that counted (served or missed) served on time, and no
 * fault. The stars compare the points with it, so a long line and a short one are scored alike (#280).
 * @param {ServiceRecord} record @param {ScoreSettings} p
 */
export function maxPoints(record, p) {
  return (record.served + record.missed) * (p.servedStop + p.onTimeBonus);
}

/**
 * Stars of a finished service, 1 to 3: one for reaching the terminus, two and three from a share of the
 * most points it could have earned (#280).
 * @param {number} earned points @param {number} best `maxPoints` of the service @param {ScoreSettings} p
 * @returns {1 | 2 | 3}
 */
export function stars(earned, best, p) {
  if (best <= 0) return 1;
  const share = earned / best;
  return share >= p.threeStars ? 3 : share >= p.twoStars ? 2 : 1;
}

/**
 * @typedef {object} ScoreLine one line of the end-of-service report
 * @property {'served' | 'onTime' | 'minutesOff' | 'missed' | 'redLights' | 'bumps' | 'overSpeeds'} key
 * @property {number} count stops, minutes or faults @property {number} points earned (> 0) or taken (< 0)
 */

/**
 * The points of a service line by line, in the order of the report; lines with nothing to count are left
 * out. Their sum is `points` before the rounding and the floor at zero.
 * @param {ServiceRecord} record @param {{redLights: number, bumps: number, overSpeeds?: number}} faults
 * @param {ScoreSettings} p @returns {ScoreLine[]}
 */
export function breakdown(record, faults, p) {
  const minutes = record.late / 60;
  /** @type {ScoreLine[]} */
  const lines = [
    { key: 'served', count: record.served, points: record.served * p.servedStop },
    { key: 'onTime', count: record.onTime, points: record.onTime * p.onTimeBonus },
    {
      key: 'minutesOff',
      count: Math.round(minutes * 10) / 10,
      points: -Math.round(minutes * p.perMinuteOff),
    },
    { key: 'missed', count: record.missed, points: -record.missed * p.missedStop },
    { key: 'redLights', count: faults.redLights, points: -faults.redLights * p.redLight },
    { key: 'bumps', count: faults.bumps, points: -faults.bumps * p.bump },
    { key: 'overSpeeds', count: faults.overSpeeds ?? 0, points: -(faults.overSpeeds ?? 0) * p.overSpeed },
  ];
  return lines.filter((line) => line.points !== 0);
}
