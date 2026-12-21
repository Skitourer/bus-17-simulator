// @ts-check
/**
 * Tram signals and speed limits (#139): the speed limit along the rail track of the tram (OSM `maxspeed`
 * of its tracks), the tram stop lines before the signalised junctions it goes through, the junctions it
 * calls for priority as it comes, and the signal it runs at stop. Pure logic, no DOM and no WebGL.
 * Frame: x east, y north (m).
 */

/** @typedef {import('../world/track.js').Track} Track */
/** @typedef {'stop' | 'go'} TramLight horizontal bar (stop) or vertical bar (go) of the French tram signals */

/**
 * @typedef {object} TramStopLine a tram signal on the way of the tram
 * @property {number} s distance along the rail track where the front of the tram stops (m)
 * @property {number} clear distance along the track that the back of the tram must pass to clear the
 * junction (m) @property {number} group signal group of the junction
 * @property {number} x @property {number} y foot of the signal pole (m) @property {number} h heading of the
 * track there (rad) @property {number} z height of the rail there (m): on a bridge the pole stands on the deck
 */

/**
 * @typedef {object} JunctionArea a signalised junction as the tram sees it
 * @property {number[]} xs @property {number[]} ys its graph nodes (m)
 * @property {number} reach distance from a node where its stop lines stand (m)
 */

/**
 * Speed limit of every sample of the track in m/s: its track's limit (km/h), or `fallback` (km/h) when
 * the track has none.
 * @param {readonly number[]} limits km/h per sample, 0 unknown @param {number} fallback km/h
 */
export function speedLimits(limits, fallback) {
  return Float64Array.from(limits, (v) => (v > 0 ? v : fallback) / 3.6);
}

/**
 * Speed limit of the tram whose front is `front` m along the track: the lowest limit under its whole
 * length, so that a higher limit only applies once the back of the tram has passed the sign.
 * @param {Float64Array} limits m/s per sample @param {number} step m between samples
 * @param {number} front @param {number} length of the tram (m)
 */
export function limitAt(limits, step, front, length) {
  const last = limits.length - 1;
  const i0 = Math.max(0, Math.min(last, Math.floor((front - length) / step)));
  const i1 = Math.max(0, Math.min(last, Math.floor(front / step)));
  let low = Infinity;
  for (let i = i0; i <= i1; i++) low = Math.min(low, limits[i]);
  return low;
}

/**
 * Next speed limit lower than `current` within `reach` m ahead of the front of the tram (#190): the limit
 * (m/s) and the distance from the front to where it starts (m), or null.
 * @param {Float64Array} limits m/s per sample @param {number} step m between samples
 * @param {number} front @param {number} current speed limit now (m/s) @param {number} reach
 * @returns {{limit: number, distance: number} | null}
 */
export function nextLimit(limits, step, front, current, reach) {
  const last = Math.min(limits.length - 1, Math.floor((front + reach) / step));
  for (let i = Math.max(0, Math.floor(front / step) + 1); i <= last; i++)
    if (limits[i] < current) return { limit: limits[i], distance: i * step - front };
  return null;
}

/**
 * Tram stop lines: each time the track enters a signalised junction (comes within `reach` of one of its
 * nodes), a line where it enters and a signal pole `setback` m to the right of the track there. A track
 * that leaves the junction and enters it again less than `rejoin` m further (between two nodes of one
 * group, #235) keeps its first line, called until it leaves the junction for good.
 * @param {Track} rail @param {readonly JunctionArea[]} junctions by signal group @param {number} setback
 * @param {number} rejoin m @returns {TramStopLine[]} in track order
 */
export function tramStopLines(rail, junctions, setback, rejoin) {
  /** @type {TramStopLine[]} */
  const out = [];
  junctions.forEach((junction, group) => {
    let inside = false,
      enter = 0;
    /** @type {TramStopLine | null} */
    let last = null;
    for (let i = 0; i <= rail.n; i++) {
      const now = i < rail.n && near(rail.x[i], rail.y[i], junction);
      if (now && !inside) enter = i * rail.step;
      if (!now && inside) {
        if (last && enter - last.clear < rejoin) last.clear = i * rail.step;
        else {
          const pole = rail.pos(enter, setback);
          last = { s: enter, clear: i * rail.step, group, x: pole.x, y: pole.y, h: pole.h, z: pole.z };
          out.push(last);
        }
      }
      inside = now;
    }
  });
  return out.sort((a, b) => a.s - b.s);
}

/**
 * The signals to draw for several routes (#235): routes sharing a trunk (B and C, A and E…) each have a
 * stop line at the same junction, a sample or two apart; one pole stands for those of the same group and
 * the same direction (headings less than a quarter turn apart) within `radius` m of each other.
 * @param {readonly TramStopLine[]} lines @param {number} radius m @returns {TramStopLine[]}
 */
export function distinctPoles(lines, radius) {
  /** @type {TramStopLine[]} */
  const out = [];
  for (const line of lines)
    if (
      !out.some(
        (kept) =>
          kept.group === line.group &&
          Math.cos(kept.h - line.h) > 0 &&
          Math.hypot(kept.x - line.x, kept.y - line.y) < radius,
      )
    )
      out.push(line);
  return out;
}

/** @param {number} x @param {number} y @param {JunctionArea} junction */
function near(x, y, junction) {
  for (let k = 0; k < junction.xs.length; k++)
    if (Math.hypot(junction.xs[k] - x, junction.ys[k] - y) < junction.reach) return true;
  return false;
}

/**
 * Junctions the tram calls for priority: those whose stop line lies less than `distance` m ahead of its
 * front, until its back has cleared them.
 * @param {readonly TramStopLine[]} lines @param {number} front @param {number} length of the tram (m)
 * @param {number} distance m @returns {Set<number>} signal groups
 */
export function calledGroups(lines, front, length, distance) {
  const out = new Set();
  for (const line of lines) if (front > line.s - distance && front - length < line.clear) out.add(line.group);
  return out;
}

/**
 * The tram stop line that the front of the tram passed at stop between two steps, or null.
 * @param {readonly TramStopLine[]} lines @param {number} before @param {number} after front (m)
 * @param {(group: number) => TramLight} light
 */
export function runAtStop(lines, before, after, light) {
  for (const line of lines)
    if (before < line.s && after >= line.s && light(line.group) === 'stop') return line;
  return null;
}

/**
 * The next signal on the way of the tram, repeated in the cab, with the distance left to it (m), or null
 * beyond `reach`: the first stop line ahead of the front, or the one the tram stands at (its front stops a
 * little past the line).
 * @template {{s: number}} Line a tram stop line, as `TramStopLine`
 * @param {readonly Line[]} lines in order along the track @param {number} front m
 * @param {number} reach m @returns {{line: Line, distance: number} | null}
 */
export function nextSignal(lines, front, reach) {
  const line = lines.find((l) => l.s >= front - 1);
  if (!line || line.s - front >= reach) return null;
  return { line, distance: Math.max(0, line.s - front) };
}
