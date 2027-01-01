// @ts-check
/**
 * A tram to catch (arcade mode, ADR 0027): which service it is, and at which of its next stops the player can be first.
 * Pure logic.
 */

/** @typedef {import('../settings/settings.js').Settings['arcade']['chase']} ChaseSettings */
/** @typedef {{eta: number, distance: number}} Meeting when the tram gets to a stop (s), 0 while it stands there, -Infinity once gone; how far the player is from it (m) */

/**
 * How late a tram is (s): since when its timetable has had it further than it is.
 * @param {(elapsed: number) => number} due where it should be that long after its departure, never going back (m)
 * @param {number} s where it is (m) @param {number} elapsed since its departure (s)
 */
export function lateness(due, s, elapsed) {
  if (due(elapsed) <= s) return 0;
  let onTime = 0,
    late = elapsed;
  // to a tenth of a second
  while (late - onTime > 0.1) {
    const middle = (onTime + late) / 2;
    if (due(middle) <= s) onTime = middle;
    else late = middle;
  }
  return elapsed - onTime;
}

/**
 * When a tram gets to each of its stops, for `Meeting`; by its timetable while it has not appeared.
 * @param {readonly {t: number}[]} stops @param {number} elapsed since its departure (s)
 * @param {{stop: number, dwelling: boolean, late: number} | null} tram as it runs
 */
export function arrivals(stops, elapsed, tram) {
  return stops.map(({ t }, k) => {
    const due = t - elapsed;
    if (!tram) return due >= 0 ? due : -Infinity;
    if (k < tram.stop) return -Infinity;
    if (k === tram.stop && tram.dwelling) return 0;
    return Math.max(1, due + tram.late);
  });
}

/** How long the player needs to go that far: on foot, or to a car and by car (s). @param {number} distance m @param {ChaseSettings} p */
export function timeToReach(distance, p) {
  return Math.min(distance / p.walkSpeed, p.toCar + distance / p.carSpeed);
}

/**
 * Index of the stop to go to: the first one where the player is before the tram, else the last one it has not left;
 * -1 once it has left them all.
 * @param {readonly Meeting[]} meetings in the order of the route @param {number} shown the one shown until now, given
 * up less easily so that the way does not hesitate @param {ChaseSettings} p
 */
export function stopToMeet(meetings, shown, p) {
  const first = meetings.findIndex(
    ({ eta, distance }, k) => eta >= 0 && eta >= timeToReach(distance, p) * (k === shown ? p.keep : 1),
  );
  return first >= 0 ? first : meetings.reduce((last, { eta }, k) => (eta >= 0 ? k : last), -1);
}

/**
 * The departure of the service to catch, which left the stop about `p.ago` s ago: one of the timetable, else one more.
 * @param {readonly number[]} departures (s since midnight) @param {number} t time of the stop after the departure (s)
 * @param {number} now s since midnight @param {ChaseSettings} p
 * @param {(dep: number) => boolean} free whether that service runs, or has room to appear where it should be
 */
export function serviceAgo(departures, t, now, p, free) {
  const wanted = now - t - p.ago;
  const gap = (/** @type {number} */ dep) => Math.abs(dep - wanted);
  const near = departures.filter((dep) => gap(dep) <= p.agoSpread).sort((a, b) => gap(a) - gap(b));
  const added = [wanted];
  for (let d = p.agoStep; d <= p.agoSpread; d += p.agoStep) added.push(wanted + d, wanted - d);
  return near.find(free) ?? added.find(free) ?? wanted;
}
