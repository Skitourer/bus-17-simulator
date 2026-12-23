// @ts-check
/**
 * The other buses of the line (#48): every service of the chosen day running at the game time, in both
 * directions, placed from the GTFS timetable. A bus dwells at each stop, slows down before it, and waits
 * behind the player's bus (or the bus ahead of it) instead of running into it, and at the red lights (#85),
 * then catches up with its timetable. Pure logic, no Three.js. Local frame: x east, y north, heading = math angle.
 */

import { approachSpeed, stopLineAhead } from './signals.js';
import { clearsTracks, holdBeforeTracks, routeCrossingZones } from './trackCrossings.js';
import { limitAt } from './tramSignals.js';

/** @typedef {import('../settings/settings.js').Settings['fleet']} FleetSettings */
/** @typedef {import('../world/track.js').Track} Track */
/** @typedef {{s: number, t: number}} TimedStop distance along the route (m) and time from the departure (s) */
/** @typedef {import('./signals.js').RouteStopLine} RouteStopLine */
/**
 * @typedef {object} FleetSignals traffic lights the buses obey
 * @property {(group: number, phase: 0 | 1) => import('./signals.js').Light} light
 * @property {number} braking @property {number} maxBraking decelerations (m/s²)
 * @property {number} atLine reach of a stop line (m)
 * @property {(dir: number, key: string, front: number) => number | null} [blockGap] distance to the block
 * signal where a tram must stop, or null (#237)
 * @property {(dir: number, key: string, front: number) => boolean} [appear] whether a new service may
 * appear there, its blocks free (#237)
 */

/**
 * Where a service is `elapsed` s after its departure: dwelling at a stop, or between two stops with a
 * smooth start and stop. Null before the departure and once the last dwell is over.
 * @param {readonly TimedStop[]} stops @param {number} elapsed @param {FleetSettings} params
 * @returns {{s: number, dwelling: boolean} | null} `s` = front door position along the route (m)
 */
export function scheduledPosition(stops, elapsed, params) {
  const last = stops[stops.length - 1];
  if (elapsed < 0 || !last || elapsed > last.t + params.dwellTime) return null;
  let i = 0;
  while (i + 1 < stops.length && stops[i + 1].t <= elapsed) i++;
  if (i === stops.length - 1) return { s: last.s, dwelling: true };
  const a = stops[i],
    b = stops[i + 1];
  // the dwell never takes more than its share of the time to the next stop
  const leave = a.t + Math.min(params.dwellTime, (b.t - a.t) * params.maxDwellShare);
  if (elapsed < leave) return { s: a.s, dwelling: true };
  const f = (elapsed - leave) / (b.t - leave);
  const eased = f * f * (3 - 2 * f); // slow start after the stop, slow arrival at the next one
  return { s: a.s + (b.s - a.s) * eased, dwelling: false };
}

/**
 * Nearest point of the route to (x, y), between its points, searched within `window` m of `hint` (whole
 * route when 0).
 * @param {Track} track @param {number} x @param {number} y @param {number} hint @param {number} window
 */
export function projectOnTrack(track, x, y, hint, window) {
  const i0 = window ? Math.max(0, Math.floor((hint - window) / track.step)) : 0;
  const i1 = window ? Math.min(track.n - 1, Math.ceil((hint + window) / track.step)) : track.n - 1;
  let best = Infinity,
    bi = i0;
  for (let i = i0; i <= i1; i++) {
    const d = (track.x[i] - x) ** 2 + (track.y[i] - y) ** 2;
    if (d < best) {
      best = d;
      bi = i;
    }
  }
  // between the points: the nearest of the two segments around the nearest point
  let s = bi * track.step,
    d = Math.sqrt(best);
  for (const i of [bi - 1, bi]) {
    if (i < i0 || i + 1 > i1) continue;
    const dx = track.x[i + 1] - track.x[i],
      dy = track.y[i + 1] - track.y[i];
    const t = Math.max(
      0,
      Math.min(1, ((x - track.x[i]) * dx + (y - track.y[i]) * dy) / (dx * dx + dy * dy || 1)),
    );
    const dist = Math.hypot(track.x[i] + dx * t - x, track.y[i] + dy * t - y);
    if (dist < d) {
      d = dist;
      s = (i + t) * track.step;
    }
  }
  return { s, d, h: track.h[bi] };
}

/** @param {number} a */
function wrapAngle(a) {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

/**
 * @typedef {object} FleetBus
 * @property {number} dir direction index @property {number} dep departure (s since midnight)
 * @property {number} s front door position along its route (m) @property {number} v speed (m/s)
 * @property {boolean} dwelling
 * @property {boolean} braking slowing down or standing: its brake lights are on (#87)
 * @property {number} x @property {number} y @property {number} z @property {number} h centre of the bus (z: route
 *   altitude, on the deck over a bridge) and heading
 */

/**
 * @typedef {object} FleetDirection
 * @property {Track} track @property {number[]} departures departure times (s since midnight)
 * @property {(s: number) => number} lane offset of the bus lane at `s` (m to the right)
 * @property {RouteStopLine[]} [lines] stop lines of the traffic lights along the route
 * @property {Float64Array} [limits] speed limit at each point of the track (m/s, #266)
 * @property {Uint8Array} [ground] 0 where the point of the track is on a bridge deck, 1 on the ground
 * @property {number[]} [trackZones] stretches of the track that cross the tram tracks, flat [start, end, ...]
 * along it (m), set by Fleet.crossTracks
 */

/** @typedef {{x: number, y: number, h: number, length: number}} FleetPlayer a player's vehicle */

export class Fleet {
  /**
   * @param {FleetDirection[]} directions by direction index
   * @param {FleetSettings} params
   * @param {{bodyLength: number, bodyWidth: number, frontDoorSetback: number}} bus shape of the other buses
   * @param {{dir: number, dep: number}[]} own the services of the players, never drawn twice (#51)
   * @param {FleetSignals | null} [signals] traffic lights the buses stop at
   */
  constructor(directions, params, bus, own, signals = null) {
    this.directions = directions;
    this.signals = signals;
    this.p = params;
    this.bus = bus;
    this.own = own;
    /** @type {Map<string, FleetBus>} running buses by "direction:departure" */
    this.running = new Map();
    /** @type {number[][]} position of each player along each route, for the next search */
    this.hints = [];
    /**
     * Where each player stood when each route was last searched whole and found far away, and how far: the
     * route stays at least that far minus the distance walked since (#51).
     * @type {({x: number, y: number, d: number} | null)[][]}
     */
    this.farFrom = [];
    /**
     * Services kept at the stop they stand at until a game time (s), for a pedestrian at their door (#205).
     * @type {Map<string, number>}
     */
    this.holds = new Map();
    /**
     * Shortest stand at every stop (s): a late service then serves its stops down to the last one, instead
     * of driving through those its timetable has already left, so that a passenger can get off (#205).
     * 0: the timetable alone decides.
     */
    this.lateDwell = 0;
    /** Until when each service that came to a stop stands there (s), with `lateDwell` @type {Map<string, number>} */
    this.standing = new Map();
  }

  /**
   * Keep the service `key` at the stop it stands at until the game time `until`; a service moving between
   * two stops is not stopped. A time already past releases it. Once released it catches up with its
   * timetable at `catchUpSpeed` at most, as a bus that waited behind another one.
   * @param {string} key "direction:departure" @param {number} until game time (s since midnight)
   */
  hold(key, until) {
    this.holds.set(key, until);
  }

  /**
   * Find where the routes cross the tram tracks on the ground, so that the buses never wait on them: the same
   * crossings as those of the cars, as wide as a bus.
   * @param {number[][]} trackEdges edges of tracks.json (level, then the axis in decimetres)
   * @param {number} tramWidth body width of a tram (m)
   * @param {{trackMargin: number, trackSample: number, trackCrossAngle: number}} crossings how the cars
   * find them (traffic settings)
   */
  crossTracks(trackEdges, tramWidth, crossings) {
    const ground = trackEdges
      .filter((e) => e[3] === 0)
      .map((e) => Float64Array.from(e.slice(4), (v) => v / 10));
    for (const direction of this.directions)
      direction.trackZones = routeCrossingZones(direction.track, ground, (i) => direction.ground?.[i] !== 0, {
        // a bus body this close to the axis of a track overlaps a tram on it
        reach: tramWidth / 2 + this.bus.bodyWidth / 2 + crossings.trackMargin,
        sample: crossings.trackSample,
        crossAngle: crossings.trackCrossAngle,
        // a bus cannot wait between two tracks closer than its length
        merge: this.bus.bodyLength + this.p.gap,
      });
  }

  /** @returns {FleetBus[]} */
  get buses() {
    return [...this.running.values()];
  }

  /**
   * Move every running service to the game time `now`, behind the players' vehicles and the bus ahead.
   * @param {number} now game time (s since midnight) @param {number} dt
   * @param {readonly FleetPlayer[]} players centre, heading and overall length of each player's vehicle (#51)
   */
  update(now, dt, players) {
    /** @type {Map<string, FleetBus>} */
    const next = new Map();
    this.directions.forEach((direction, dir) => {
      /**
       * Back of what blocks the buses of this direction, along its route (m), and its speed (m/s).
       * @type {{back: number, v: number}[]}
       */
      const blockers = [];
      players.forEach((player, k) => {
        const hints = (this.hints[k] ??= this.directions.map(() => 0));
        const farFrom = (this.farFrom[k] ??= []);
        // a route that cannot have come within the lane is not searched again: with every player looked for
        // along every route at every step, the whole-route searches took most of the time of a split screen
        const last = farFrom[dir];
        const step = direction.track.step;
        if (last && last.d - Math.hypot(player.x - last.x, player.y - last.y) - step > this.p.laneTolerance)
          return;
        farFrom[dir] = null;
        let p = projectOnTrack(direction.track, player.x, player.y, hints[dir], this.p.searchWindow);
        // far from where it was (teleported, or on another street): search the whole route
        if (p.d > this.p.searchWindow / 2) {
          p = projectOnTrack(direction.track, player.x, player.y, 0, 0);
          if (p.d > this.p.laneTolerance) farFrom[dir] = { x: player.x, y: player.y, d: p.d };
        }
        hints[dir] = p.s;
        // a player blocks this direction when driving in its lane, the same way
        if (p.d < this.p.laneTolerance && Math.abs(wrapAngle(player.h - p.h)) < this.p.headingTolerance)
          // the speed of a player is not known: it counts as standing, which never puts a bus on the tracks
          blockers.push({ back: p.s - player.length / 2, v: 0 });
      });
      /** @type {{key: string, dep: number, target: {s: number, dwelling: boolean}}[]} */
      const wanted = [];
      for (const dep of direction.departures) {
        if (this.own.some((own) => own.dir === dir && own.dep === dep)) continue;
        const target = scheduledPosition(direction.track.stops, now - dep, this.p);
        if (target) wanted.push({ key: dir + ':' + dep, dep, target });
      }
      // first: the most advanced, ahead of a service that has just come to the last stop
      if (this.lateDwell) wanted.unshift(...this.overdue(direction, dir, now));
      // leading bus first, so that each bus knows where the one ahead of it stands
      wanted.sort((a, b) => b.target.s - a.target.s);
      const setback = this.bus.frontDoorSetback;
      for (const { key, dep, target } of wanted) {
        const previous = this.running.get(key);
        // towards the timetable, never backwards, at most catchUpSpeed when late
        let s = previous
          ? previous.s + Math.max(0, Math.min(target.s - previous.s, this.p.catchUpSpeed * dt))
          : target.s;
        const heldUntil = this.holds.get(key);
        const held =
          previous !== undefined && previous.dwelling && heldUntil !== undefined && now < heldUntil;
        if (held) s = previous.s;
        const wasFront = (previous ? previous.s : s) + setback;
        // never above the speed limit of the road under it, even to catch up with the timetable (#266)
        if (previous && direction.limits)
          s = Math.min(
            s,
            previous.s + limitAt(direction.limits, direction.track.step, wasFront, this.bus.bodyLength) * dt,
          );
        const signals = this.signals;
        const length = this.bus.bodyLength;
        if (previous && signals) {
          const zones = this.zonesAround(direction, wasFront);
          const hold = {
            minGap: this.p.gap,
            trackClearMargin: this.p.trackClearMargin,
            maxBraking: signals.maxBraking,
          };
          // a bus that has come to the tracks stands there, as at a stop line: its last step ended its stop
          const atTracks = zones.some((start, k) => k % 2 === 0 && start >= 0 && start <= signals.atLine);
          const speed = atTracks ? 0 : previous.v;
          let light = direction.lines
            ? stopLineAhead(direction.lines, wasFront, signals.light, previous.v, signals)
            : null;
          // on tracks just before the line when it turns red: it drives on to clear them
          if (light !== null && clearsTracks(zones, light, length, speed, hold)) light = null;
          const block = signals.blockGap?.(dir, key, wasFront) ?? null;
          const gap = light === null ? block : block === null ? light : Math.min(light, block);
          // never waits on the tracks: before them, unless there is room to stop beyond them
          let before =
            light === null
              ? Infinity
              : holdBeforeTracks(zones, light, 0, length, speed, { ...hold, minGap: 0 });
          for (const blocker of blockers)
            if (wasFront <= blocker.back)
              before = Math.min(
                before,
                holdBeforeTracks(zones, blocker.back - wasFront, blocker.v, length, speed, hold),
              );
          const stop = gap === null ? before : Math.min(gap, before);
          // a comfortable stop at the line: never faster than what still stops there
          if (stop !== Infinity)
            s = Math.min(s, previous.s + Math.min(stop, approachSpeed(stop, signals.braking) * dt));
        }
        for (const { back } of blockers)
          // only what is ahead blocks: a bus already alongside or past keeps going
          if (wasFront <= back && s + setback > back - this.p.gap) s = back - this.p.gap - setback;
        if (previous) s = Math.max(previous.s, s);
        const stands = previous ? this.serveStop(direction, key, previous.s, s, now) : null;
        if (stands !== null) s = stands;
        const centre = s + setback - this.bus.bodyLength / 2;
        const pos = direction.track.pos(centre, direction.lane(centre));
        // a bus never appears on top of a player's vehicle: it waits at the depot until there is room
        const onPlayer = players.some(
          (player) =>
            Math.hypot(pos.x - player.x, pos.y - player.y) <
            (this.bus.bodyLength + player.length) / 2 + this.p.gap,
        );
        if (!previous && (onPlayer || this.signals?.appear?.(dir, key, s + setback) === false)) continue;
        const dwelling = held || stands !== null || (target.dwelling && Math.abs(target.s - s) < 1);
        const v = previous && dt > 0 ? (s - previous.s) / dt : 0;
        const braking = v < this.p.brakeSpeed || (previous !== undefined && v < previous.v - 1e-6);
        next.set(key, { dir, dep, s, v, dwelling, braking, x: pos.x, y: pos.y, z: pos.z, h: pos.h });
        blockers.push({ back: s + setback - this.bus.bodyLength, v });
      }
    });
    this.running = next;
    for (const [key, until] of this.holds) if (now >= until || !next.has(key)) this.holds.delete(key);
    for (const key of this.standing.keys()) if (!next.has(key)) this.standing.delete(key);
  }

  /**
   * Where a service stands at a stop with `lateDwell`: at the stop it comes to on its way from `from` to `to`,
   * and there until its dwell is over. Null when it drives on.
   * @param {FleetDirection} direction @param {string} key @param {number} from @param {number} to m
   * @param {number} now game time (s) @returns {number | null}
   */
  serveStop(direction, key, from, to, now) {
    if (!this.lateDwell) return null;
    if (now < (this.standing.get(key) ?? -Infinity)) return from;
    // 1e-6: a service following its timetable stops at a stop up to rounding
    const stop = direction.track.stops.find((one) => one.s > from + 1e-6);
    if (!stop || to < stop.s - 1e-6) return null;
    this.standing.set(key, now + this.lateDwell);
    return stop.s;
  }

  /**
   * With `lateDwell`, the services whose timetable is over go on to their last stop and stand there.
   * @param {FleetDirection} direction @param {number} dir its index @param {number} now game time (s)
   */
  overdue(direction, dir, now) {
    const { stops } = direction.track;
    const last = stops[stops.length - 1];
    /** @type {{key: string, dep: number, target: {s: number, dwelling: boolean}}[]} */
    const out = [];
    for (const [key, { dir: own, dep, s }] of this.running) {
      if (own !== dir || now - dep <= last.t + this.p.dwellTime) continue;
      if (s < last.s - 1e-6 || now < (this.standing.get(key) ?? -Infinity))
        out.push({ key, dep, target: { s: last.s, dwelling: true } });
    }
    return out;
  }

  /**
   * Stretches of tram tracks around a bus whose front is at `front`, flat [start, end, ...] from its front:
   * those under it and ahead of it.
   * @param {FleetDirection} direction @param {number} front @returns {number[]}
   */
  zonesAround(direction, front) {
    const zones = direction.trackZones ?? [];
    /** @type {number[]} */
    const out = [];
    for (let k = 0; k < zones.length; k += 2)
      if (zones[k + 1] > front - this.bus.bodyLength) out.push(zones[k] - front, zones[k + 1] - front);
    return out;
  }

  /**
   * Whether (x, y) is inside one of the running buses (obstacle for the player's bus).
   * @param {number} x @param {number} y
   */
  hit(x, y) {
    const halfLength = this.bus.bodyLength / 2,
      halfWidth = this.bus.bodyWidth / 2;
    for (const b of this.running.values()) {
      const dx = x - b.x,
        dy = y - b.y;
      if (dx * dx + dy * dy > halfLength * halfLength + halfWidth * halfWidth) continue;
      const along = dx * Math.cos(b.h) + dy * Math.sin(b.h),
        across = -dx * Math.sin(b.h) + dy * Math.cos(b.h);
      if (Math.abs(along) <= halfLength && Math.abs(across) <= halfWidth) return true;
    }
    return false;
  }
}

/**
 * Height of each drawn bus kept from one frame to the next (#147): a bus stays on the surface it drives on
 * (the ground under a bridge, or the deck) like the player's bus. The route altitude only places a bus the
 * first time it is drawn: where the route passes under a bridge it is the height of the deck.
 */
export class DrawnHeights {
  constructor() {
    /** @type {Map<string, number>} */
    this.previous = new Map();
    /** @type {Map<string, number>} */
    this.current = new Map();
  }

  /**
   * Key of a bus of the fleet: its direction and its departure.
   * @param {FleetBus} bus
   */
  static key(bus) {
    return bus.dir + ':' + bus.dep;
  }

  /**
   * Height a bus is placed from: its drawn height of the last frame, else its route altitude.
   * @param {string} key @param {number} routeAltitude
   */
  reference(key, routeAltitude) {
    return this.previous.get(key) ?? routeAltitude;
  }

  /** @param {string} key @param {number} z height drawn this frame */
  keep(key, z) {
    this.current.set(key, z);
  }

  /** End of a frame: the buses not drawn in it are forgotten. */
  endFrame() {
    this.previous = this.current;
    this.current = new Map();
  }
}
