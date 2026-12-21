// @ts-check
/**
 * Next departures at a stop for the pedestrian mode (#205): the stops of every simulated direction (buses
 * and trams) grouped by pole or platform side, and the next services of a group from the timetable of the
 * service day. Pure logic.
 */

/** @typedef {import('../settings/settings.js').Settings['departures']} DeparturesSettings */

/**
 * @typedef {object} DepartureDirection a direction the fleet simulates
 * @property {string} line line id, e.g. "17" or "A"
 * @property {{stops: import('../common/types.js').Stop[], headsign: string,
 *   pos: (s: number) => {x: number, y: number, h: number}}} track its route; for a tram, `stop.s` is where the
 *   front of the tram stops at the platform
 * @property {number[]} departures departure times on the service clock (s since the midnight of the service
 *   date, past 86400 after midnight)
 * @property {boolean} [tram]
 */

/**
 * @typedef {object} StopGroup the stops served at one pole, or one edge of a tram platform
 * @property {string} name stop name (from the data, not translated)
 * @property {number} x @property {number} y @property {number} h place and heading of the vehicles there: its
 *   first member's point on its route
 * @property {boolean} tram
 * @property {{dir: number, stop: number}[]} members direction index and stop index in that direction
 */

/**
 * @typedef {object} Departure
 * @property {string} line @property {string} terminus headsign of the direction
 * @property {number} dir direction index @property {number} departure departure from the first stop
 *   (service clock, s)
 * @property {number} time scheduled time at the stop (service clock, s; `hm` writes it modulo 24 h)
 * @property {number} minutes whole minutes left, rounded down as the stop boards do (0 = imminent)
 */

/**
 * The stop groups of the simulated directions. A stop joins a group of the same name and kind (bus pole or
 * tram platform: they are different places) whose first stop is within `groupGap` and whose vehicles go the
 * same way (headings less than 90° apart): the two directions of a street, or the two edges of an island
 * platform, are two groups even a few metres apart, as their departures are boarded on different sides.
 * @param {readonly DepartureDirection[]} directions @param {DeparturesSettings} params
 * @returns {StopGroup[]}
 */
export function stopGroups(directions, params) {
  /** @type {StopGroup[]} */
  const groups = [];
  directions.forEach((direction, dir) => {
    const tram = direction.tram === true;
    direction.track.stops.forEach((stop, index) => {
      const { x, y, h } = direction.track.pos(stop.s);
      const group = groups.find(
        (g) =>
          g.name === stop.name &&
          g.tram === tram &&
          Math.hypot(g.x - x, g.y - y) <= params.groupGap &&
          Math.cos(g.h - h) > 0,
      );
      if (group) group.members.push({ dir, stop: index });
      else groups.push({ name: stop.name, x, y, h, tram, members: [{ dir, stop: index }] });
    });
  });
  return groups;
}

/**
 * The next `count` departures at a stop group, at `now` or later and at most `horizon` s ahead, by time then
 * line: each service's departure plus the time of the stop in it. Only the timetable of the service day is
 * read, as only its services are simulated: past midnight, the board shows the night services of that day
 * ("24:10") and none of the next day. A direction does not leave from its last stop (it arrives there).
 * @param {readonly DepartureDirection[]} directions @param {StopGroup} group @param {number} now service clock (s)
 * @param {number} count @param {number} horizon s
 * @returns {Departure[]}
 */
export function nextDepartures(directions, group, now, count, horizon) {
  /** @type {Departure[]} */
  const out = [];
  for (const member of group.members) {
    const direction = directions[member.dir];
    const stops = direction.track.stops;
    if (member.stop === stops.length - 1) continue;
    const terminus = direction.track.headsign || stops[stops.length - 1].name;
    for (const departure of direction.departures) {
      const time = departure + stops[member.stop].t;
      if (time < now || time - now > horizon) continue;
      const minutes = Math.floor((time - now) / 60);
      out.push({ line: direction.line, terminus, dir: member.dir, departure, time, minutes });
    }
  }
  out.sort((a, b) => a.time - b.time || a.line.localeCompare(b.line) || a.terminus.localeCompare(b.terminus));
  return out.slice(0, count);
}
