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
 * @property {{stops: import('../common/types.js').Stop[], headsign: string, step: number,
 *   pos: (s: number) => {x: number, y: number, h: number}}} track its route, a point every `step` m; for a
 *   tram, `stop.s` is where the front of the tram stops at the platform
 * @property {number[]} departures departure times on the service clock (s since the midnight of the service
 *   date, past 86400 after midnight)
 * @property {boolean} [tram]
 * @property {readonly {x: number, y: number, h: number}[]} [waits] where people wait at each stop of a tram
 * @property {number} [length] body length of its vehicles (m): a vehicle stopped at a stop covers its route
 *   this far back from the stopping point (0 when left out)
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

/**
 * The stop group a walker at (x, y) stands at (#205), or null: the nearest group whose vehicles, stopped
 * there, pass within `reach` of it, with the other groups of the same name in reach merged in (the two
 * edges of an island platform, a narrow street with both poles: one board lists them all). A stopped vehicle
 * covers its route from the stopping point back by its `length`, so that the whole length of a tram
 * platform counts, not only the place where the front of the tram stops.
 * @param {readonly DepartureDirection[]} directions @param {readonly StopGroup[]} groups
 * @param {number} x @param {number} y @param {number} reach m
 * @returns {StopGroup | null}
 */
export function groupAt(directions, groups, x, y, reach) {
  const near = groups
    .map((group) => ({ group, distance: stoppedDistance(directions, group, x, y, reach) }))
    .filter((one) => one.distance <= reach)
    .sort((a, b) => a.distance - b.distance);
  if (!near.length) return null;
  const nearest = near[0].group;
  const members = near.filter((one) => one.group.name === nearest.name).flatMap((one) => one.group.members);
  return { ...nearest, members };
}

/**
 * Distance from (x, y) to the route a stopped vehicle of the group covers, Infinity when it is surely
 * farther than `reach` (its stopping point farther than its length plus `reach`).
 * @param {readonly DepartureDirection[]} directions @param {StopGroup} group
 * @param {number} x @param {number} y @param {number} reach
 */
function stoppedDistance(directions, group, x, y, reach) {
  const { dir, stop } = group.members[0];
  const direction = directions[dir];
  const length = direction.length ?? 0;
  if (Math.hypot(group.x - x, group.y - y) > length + reach) return Infinity;
  const track = direction.track;
  const end = track.stops[stop].s;
  const start = Math.max(0, end - length);
  // the route of the stopped vehicle, point by point of its track
  /** @type {{x: number, y: number}} */
  let previous = track.pos(end);
  let best = Math.hypot(previous.x - x, previous.y - y);
  /** @param {{x: number, y: number}} point */
  const reachTo = (point) => {
    best = Math.min(best, segmentDistance(x, y, previous, point));
    previous = point;
  };
  for (let s = end - track.step; s > start - track.step; s -= track.step)
    reachTo(track.pos(Math.max(start, s)));
  // at the first stop of a route the vehicle waits with its rear before the start of its track
  if (end < length) {
    const first = track.pos(0);
    const behind = length - end;
    reachTo({ x: first.x - Math.cos(first.h) * behind, y: first.y - Math.sin(first.h) * behind });
  }
  return best;
}

/**
 * Distance from (x, y) to the segment from a to b.
 * @param {number} x @param {number} y @param {{x: number, y: number}} a @param {{x: number, y: number}} b
 */
function segmentDistance(x, y, a, b) {
  const dx = b.x - a.x,
    dy = b.y - a.y;
  const squared = dx * dx + dy * dy;
  const f = squared ? Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / squared)) : 0;
  return Math.hypot(a.x + f * dx - x, a.y + f * dy - y);
}
