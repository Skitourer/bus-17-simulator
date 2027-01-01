// @ts-check
/**
 * The other buses of the line (#48): every service of the chosen day running at the game time, in both
 * directions, placed from the GTFS timetable. A bus dwells at each stop, slows down before it, and waits
 * behind the player's bus (or the bus ahead of it) instead of running into it, and at the red lights (#85),
 * then catches up with its timetable, speeding up and slowing down as when a player drives it. Pure logic, no Three.js. Local frame: x east, y north, heading = math angle.
 */

import {
  brakingEnvelope,
  brakingSpeed,
  envelopeAt,
  neededBraking,
  speedBefore,
  stepSpeed,
} from './fleetMotion.js';
import { stopLineAhead } from './signals.js';
import { clearsTracks, holdBeforeTracks, routeCrossingZones } from './trackCrossings.js';
import { limitAt } from './tramSignals.js';

/** @typedef {import('../settings/settings.js').Settings['fleet']} FleetSettings */
/** @typedef {import('../world/track.js').Track} Track */
/** @typedef {import('./fleetMotion.js').Motion} Motion */
/** @typedef {{s: number, t: number}} TimedStop distance along the route (m) and time from the departure (s) */
/** @typedef {import('./signals.js').RouteStopLine} RouteStopLine */
/**
 * @typedef {object} FleetSignals traffic lights the buses obey
 * @property {(group: number, phase: 0 | 1) => import('./signals.js').Light} light
 * @property {number} atLine reach of a stop line (m)
 * @property {(dir: number, key: string, front: number) => number | null} [blockGap] distance to the block
 * signal where a tram must stop, or null (#237)
 * @property {(dir: number, key: string, front: number) => boolean} [appear] whether a new service may
 * appear there, its blocks free (#237)
 */

/**
 * @typedef {object} ScheduledPlace where the timetable puts a service
 * @property {number} s front door position along the route (m) @property {number} v speed (m/s)
 * @property {boolean} dwelling @property {number} stop index of the stop it stands at, else of the next one
 */

/**
 * Where a service is `elapsed` s after its departure: dwelling at a stop, or between two stops with a
 * smooth start and stop. Null before the departure and once the last dwell is over.
 * @param {readonly TimedStop[]} stops @param {number} elapsed @param {FleetSettings} params
 * @returns {ScheduledPlace | null}
 */
export function scheduledPosition(stops, elapsed, params) {
  const last = stops[stops.length - 1];
  if (elapsed < 0 || !last || elapsed > last.t + params.dwellTime) return null;
  let i = 0;
  while (i + 1 < stops.length && stops[i + 1].t <= elapsed) i++;
  if (i === stops.length - 1) return { s: last.s, v: 0, dwelling: true, stop: i };
  const a = stops[i],
    b = stops[i + 1];
  // the dwell never takes more than its share of the time to the next stop
  const leave = a.t + Math.min(params.dwellTime, (b.t - a.t) * params.maxDwellShare);
  if (elapsed < leave) return { s: a.s, v: 0, dwelling: true, stop: i };
  const f = (elapsed - leave) / (b.t - leave);
  const eased = f * f * (3 - 2 * f); // slow start after the stop, slow arrival at the next one
  const v = ((b.s - a.s) * 6 * f * (1 - f)) / (b.t - leave);
  return { s: a.s + (b.s - a.s) * eased, v, dwelling: false, stop: i + 1 };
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
 * @property {number} acceleration in the last step (m/s²)
 * @property {boolean} dwelling
 * @property {number} stop index of the stop it stands at, else of the next one it serves
 * @property {number} stood how long it has stood at that stop (s)
 * @property {RouteStopLine | null} yielding stop line it brakes for: it no longer goes through it on amber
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
 * @property {Float64Array} [envelope] highest speed there that can still slow down in comfort for the lower
 * limits ahead (m/s), set by the fleet
 * @property {Uint8Array} [ground] 0 where the point of the track is on a bridge deck, 1 on the ground
 * @property {number[]} [trackZones] stretches of the track that cross the tram tracks, flat [start, end, ...]
 * along it (m), set by Fleet.crossTracks
 */

/**
 * A player's vehicle. `standing` for a car that stands (ADR 0027): it blocks the buses whose body would touch it,
 * whichever way it heads, and not those that pass beside it or on another level.
 * @typedef {{x: number, y: number, h: number, length: number,
 *   standing?: {width: number, z: number, levelGap: number}}} FleetPlayer
 */

export class Fleet {
  /**
   * @param {FleetDirection[]} directions by direction index
   * @param {FleetSettings} params
   * @param {{bodyLength: number, bodyWidth: number, frontDoorSetback: number, motion: Motion}} bus shape of
   * the other buses, and how they speed up and slow down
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
    /** the players' vehicles that hold a service at the last step: one waits behind, or cannot appear @type {Set<FleetPlayer>} */
    this.heldBy = new Set();
    /** services out of order, which stand where they are for good @type {FleetBus[]} */
    this.stranded = [];
    /** where those that set off again leave the streets, along their route (m) @type {Map<FleetBus, number>} */
    this.leaving = new Map();
    /** finds the tram crossings of a route, set by crossTracks @type {((direction: FleetDirection) => number[]) | null} */
    this.crossingZones = null;
    for (const direction of directions) this.prepare(direction);
  }

  /**
   * Prepare a direction: where it slows down for its speed limits, and where it crosses the tram tracks once
   * they are known.
   * @param {FleetDirection} direction
   */
  prepare(direction) {
    if (direction.limits)
      direction.envelope = brakingEnvelope(direction.limits, direction.track.step, this.bus.motion.braking);
    if (this.crossingZones) direction.trackZones = this.crossingZones(direction);
  }

  /**
   * Add a direction while the game runs, prepared before: its services appear where the timetable puts them.
   * The directions keep their index, which is in the keys of the services.
   * @param {FleetDirection} direction
   */
  add(direction) {
    this.directions.push(direction);
    // the players are looked for again along every route
    this.hints = [];
    this.farFrom = [];
  }

  /**
   * Keep the service `key` at the stop it stands at until the game time `until`; a service moving between
   * two stops is not stopped. A time already past releases it. Once released it catches up with its
   * timetable at `catchUpSpeed` at most, speeding up as when driven.
   * @param {string} key "direction:departure" @param {number} until game time (s since midnight)
   */
  hold(key, until) {
    this.holds.set(key, until);
  }

  /**
   * A vehicle out of order stands at a stop for good, outside the timetable (ADR 0027): the services behind it wait.
   * @param {number} dir @param {number} stop index @returns {FleetBus}
   */
  strand(dir, stop) {
    const { track, lane } = this.directions[dir];
    const s = track.stops[stop].s;
    const centre = s + this.bus.frontDoorSetback - this.bus.bodyLength / 2;
    const still = { v: 0, acceleration: 0, dwelling: false, stood: 0, yielding: null, braking: false };
    const one = { ...still, dir, dep: -1, s, stop, ...track.pos(centre, lane(centre)) };
    this.stranded.push(one);
    return one;
  }

  /** One out of order is mended: it sets off, and leaves the streets after `reach` metres. @param {FleetBus} one @param {number} reach m */
  setOff(one, reach) {
    this.leaving.set(one, one.s + reach);
  }

  /** None is out of order any more. */
  clearStranded() {
    this.stranded.length = 0;
    this.leaving.clear();
  }

  /** The one mended drives on along its route. @param {FleetBus} one @param {number} dt */
  driveAway(one, dt) {
    const until = this.leaving.get(one);
    if (until === undefined) return;
    const { track, lane, limits } = this.directions[one.dir];
    const { acceleration } = this.bus.motion;
    const limit = limits?.[Math.floor(one.s / track.step)] ?? Infinity;
    one.v = Math.min(one.v + acceleration * dt, limit, this.p.catchUpSpeed);
    one.s += one.v * dt;
    const centre = one.s + this.bus.frontDoorSetback - this.bus.bodyLength / 2;
    Object.assign(one, track.pos(centre, lane(centre)));
    if (one.s < until && one.s < track.stops[track.stops.length - 1].s) return;
    this.stranded.splice(this.stranded.indexOf(one), 1);
    this.leaving.delete(one);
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
    this.crossingZones = (direction) =>
      routeCrossingZones(direction.track, ground, (i) => direction.ground?.[i] !== 0, {
        // a bus body this close to the axis of a track overlaps a tram on it
        reach: tramWidth / 2 + this.bus.bodyWidth / 2 + crossings.trackMargin,
        sample: crossings.trackSample,
        crossAngle: crossings.trackCrossAngle,
        // a bus cannot wait between two tracks closer than its length
        merge: this.bus.bodyLength + this.p.gap,
      });
    for (const direction of this.directions) direction.trackZones = this.crossingZones(direction);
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
    this.heldBy.clear();
    for (const one of [...this.leaving.keys()]) this.driveAway(one, dt);
    this.directions.forEach((direction, dir) => {
      /**
       * Back of what blocks the buses of this direction, along its route (m), and its speed (m/s).
       * @type {{back: number, v: number, player?: FleetPlayer}[]}
       */
      const blockers = [];
      const stranded = this.stranded.filter((one) => one.dir === dir);
      for (const one of stranded) {
        next.set(dir + ':' + one.dep, one);
        blockers.push({ back: one.s + this.bus.frontDoorSetback - this.bus.bodyLength, v: one.v });
      }
      players.forEach((player, k) => {
        const hints = (this.hints[k] ??= this.directions.map(() => 0));
        const farFrom = (this.farFrom[k] ??= []);
        // a route that cannot have come within the lane is not searched again: with every player looked for
        // along every route at every step, the whole-route searches took most of the time of a split screen
        const last = farFrom[dir];
        const step = direction.track.step;
        // a standing car is measured from the lane of the bus, some metres off the route
        const reach = player.standing ? this.p.searchWindow / 2 : this.p.laneTolerance;
        if (last && last.d - Math.hypot(player.x - last.x, player.y - last.y) - step > reach) return;
        farFrom[dir] = null;
        let p = projectOnTrack(direction.track, player.x, player.y, hints[dir], this.p.searchWindow);
        // far from where it was (teleported, or on another street): search the whole route
        if (p.d > this.p.searchWindow / 2) {
          p = projectOnTrack(direction.track, player.x, player.y, 0, 0);
          if (p.d > reach) farFrom[dir] = { x: player.x, y: player.y, d: p.d };
        }
        hints[dir] = p.s;
        if (player.standing) {
          const half = this.standingReach(direction, player, player.standing, p.s);
          if (half !== null) blockers.push({ back: p.s - half, v: 0, player });
          return;
        }
        // a player blocks this direction when driving in its lane, the same way
        if (p.d < this.p.laneTolerance && Math.abs(wrapAngle(player.h - p.h)) < this.p.headingTolerance)
          // the speed of a player is not known: it counts as standing, which never puts a bus on the tracks
          blockers.push({ back: p.s - player.length / 2, v: 0 });
      });
      /** @type {{key: string, dep: number, held: boolean, target: ScheduledPlace}[]} */
      const wanted = [];
      for (const dep of direction.departures) {
        if (this.own.some((own) => own.dir === dir && own.dep === dep)) continue;
        const key = dir + ':' + dep;
        const previous = this.running.get(key);
        const held = previous?.dwelling === true && now < (this.holds.get(key) ?? 0);
        const target = held
          ? { s: previous.s, v: 0, dwelling: true, stop: previous.stop }
          : this.aim(direction.track.stops, now - dep, previous);
        if (target) wanted.push({ key, dep, held, target });
      }
      // leading bus first, so that each bus knows where the one ahead of it stands
      const placeOf = (/** @type {typeof wanted[number]} */ w) => this.running.get(w.key)?.s ?? w.target.s;
      wanted.sort((a, b) => placeOf(b) - placeOf(a));
      const setback = this.bus.frontDoorSetback;
      for (const { key, dep, held, target } of wanted) {
        const previous = this.running.get(key);
        const { s, yielding } =
          previous && !held
            ? this.drive(direction, dir, key, previous, target, blockers, dt)
            : { s: target.s, yielding: previous?.yielding ?? null };
        const centre = s + setback - this.bus.bodyLength / 2;
        const pos = direction.track.pos(centre, direction.lane(centre));
        // a bus never appears on top of a player's vehicle: it waits at the depot until there is room
        const onPlayer = players.some(
          (player) =>
            (!player.standing || blockers.some((b) => b.player === player)) &&
            Math.hypot(pos.x - player.x, pos.y - player.y) <
              (this.bus.bodyLength + player.length) / 2 + this.p.gap,
        );
        const clear = this.bus.bodyLength + this.p.gap;
        // nor on one out of order
        if (!previous && stranded.some((one) => Math.abs(one.s - s) < clear)) continue;
        if (!previous && onPlayer) this.noteHeld(blockers, centre, this.bus.bodyLength + this.p.gap);
        if (!previous && (onPlayer || this.signals?.appear?.(dir, key, s + setback) === false)) continue;
        let v = previous ? previous.v : this.appearSpeed(direction, dir, key, target, blockers, dt);
        if (previous && dt > 0) v = (s - previous.s) / dt;
        const acceleration = previous && dt > 0 ? (v - previous.v) / dt : 0;
        // the doors open once it stands
        const dwelling = held || (target.dwelling && Math.abs(target.s - s) < 1 && v < this.p.doorSpeed);
        const braking = v < this.p.brakeSpeed || (previous !== undefined && v < previous.v - 1e-6);
        if (!dwelling && v < this.p.brakeSpeed) this.noteHeld(blockers, s + setback, 1.5 * this.p.gap);
        const stood = dwelling ? (previous?.stop === target.stop ? previous.stood + dt : 0) : 0;
        const place = { x: pos.x, y: pos.y, z: pos.z, h: pos.h };
        next.set(key, {
          acceleration,
          dir,
          dep,
          s,
          v,
          dwelling,
          stop: target.stop,
          stood,
          yielding,
          braking,
          ...place,
        });
        blockers.push({ back: s + setback - this.bus.bodyLength, v });
      }
    });
    this.running = next;
    for (const [key, until] of this.holds) if (now >= until || !next.has(key)) this.holds.delete(key);
  }

  /**
   * How far a standing car reaches along a route from its middle (m), or null when the bus passes beside it,
   * over it or under it.
   * @param {FleetDirection} direction @param {FleetPlayer} car
   * @param {NonNullable<FleetPlayer['standing']>} standing @param {number} s its place along the route (m)
   */
  standingReach(direction, car, standing, s) {
    const lane = direction.track.pos(s, direction.lane(s));
    if (Math.abs(lane.z - standing.z) > standing.levelGap) return null;
    const along = Math.abs(Math.cos(car.h - lane.h)),
      across = Math.abs(Math.sin(car.h - lane.h));
    const lateral = Math.abs((car.y - lane.y) * Math.cos(lane.h) - (car.x - lane.x) * Math.sin(lane.h));
    const width = (across * car.length + along * standing.width + this.bus.bodyWidth) / 2;
    return lateral < width ? (along * car.length + across * standing.width) / 2 : null;
  }

  /**
   * Note the players' vehicles that hold a service at `s`: those less than `reach` m ahead of it.
   * @param {readonly {back: number, player?: FleetPlayer}[]} blockers @param {number} s @param {number} reach
   */
  noteHeld(blockers, s, reach) {
    for (const { back, player } of blockers)
      if (player && Math.abs(back - s) < reach) this.heldBy.add(player);
  }

  /**
   * Where a service heads for: its place in the timetable, or when late the first stop it has not served
   * yet, which it leaves after a short dwell; it runs until it has served its last stop, or is much too late.
   * @param {readonly TimedStop[]} stops @param {number} elapsed time since its departure (s)
   * @param {FleetBus | undefined} previous the service at the last step @returns {ScheduledPlace | null}
   */
  aim(stops, elapsed, previous) {
    const scheduled = scheduledPosition(stops, elapsed, this.p);
    if (!previous) return scheduled;
    // stuck for good (behind a parked player): the queue does not grow without end
    if (elapsed > stops[stops.length - 1].t + this.p.maxLateness) return null;
    const served = previous.stood >= this.p.lateDwellTime;
    const due = scheduled?.stop ?? (elapsed < 0 ? 0 : stops.length);
    const stop = previous.stop + (served && due > previous.stop ? 1 : 0);
    if (stop >= due || stop >= stops.length) return scheduled;
    return { s: stops[stop].s, v: 0, dwelling: true, stop };
  }

  /**
   * Where a running service is `dt` s later: towards its timetable, never backwards, as fast as its motor,
   * the speed limits and what it must stop at allow.
   * @param {FleetDirection} direction @param {number} dir its index @param {string} key
   * @param {FleetBus} previous the service at the last step @param {ScheduledPlace} target
   * @param {readonly {back: number, v: number}[]} blockers @param {number} dt
   * @returns {{s: number, yielding: RouteStopLine | null}}
   */
  drive(direction, dir, key, previous, target, blockers, dt) {
    const motion = this.bus.motion;
    const front = previous.s + this.bus.frontDoorSetback;
    const toStop = direction.track.stops[target.stop].s - previous.s;
    // late, it closes in on the place of the timetable and meets it at its speed; it stops at the stop
    let wish = Math.min(
      this.p.catchUpSpeed,
      brakingSpeed(target.s - previous.s, target.v, motion.braking, dt),
      brakingSpeed(toStop, 0, motion.braking, dt),
    );
    // never above the speed limit of the road under it, even to catch up with the timetable (#266)
    if (direction.limits && direction.envelope)
      wish = Math.min(
        wish,
        limitAt(direction.limits, direction.track.step, front, this.bus.bodyLength),
        envelopeAt(direction.envelope, direction.track.step, front),
      );
    let speed = stepSpeed(previous.v, wish, motion, dt);
    // only what is ahead blocks: a bus already alongside or past keeps going
    const obstacles = blockers
      .filter((blocker) => front <= blocker.back)
      .map(({ back, v }) => ({ gap: back - this.p.gap - front, v }));
    const { stop, yielding } = this.stopAhead(direction, dir, key, previous, front, blockers, dt);
    if (stop !== Infinity) obstacles.push({ gap: stop, v: 0 });
    for (const { gap, v } of obstacles) speed = Math.min(speed, speedBefore(gap, v, previous.v, motion, dt));
    // whatever its brakes, it stands before a stop line and off the vehicle ahead
    const room = Math.min(...obstacles.map((o) => o.gap), Infinity);
    return { s: previous.s + Math.max(0, Math.min(speed * dt, room)), yielding };
  }

  /**
   * Speed of a service that appears: between two stops it already runs at the speed of its timetable, unless
   * a speed limit, a light or a vehicle ahead asks for less.
   * @param {FleetDirection} direction @param {number} dir @param {string} key @param {ScheduledPlace} target
   * @param {readonly {back: number, v: number}[]} blockers @param {number} dt @returns {number} m/s
   */
  appearSpeed(direction, dir, key, target, blockers, dt) {
    const front = target.s + this.bus.frontDoorSetback;
    const { stop } = this.stopAhead(direction, dir, key, { v: 0, yielding: null }, front, blockers, dt);
    const gaps = blockers.filter(({ back }) => front <= back).map(({ back }) => back - this.p.gap - front);
    const limit = direction.envelope ? envelopeAt(direction.envelope, direction.track.step, front) : Infinity;
    const room = brakingSpeed(Math.min(stop, ...gaps), 0, this.bus.motion.braking, dt);
    return Math.max(0, Math.min(target.v, this.p.catchUpSpeed, limit, room));
  }

  /**
   * Free distance to where a service must stop: a red light, a closed block signal, or before the tram tracks
   * when it could not clear them; Infinity when it may go on. Also the stop line of the light.
   * @param {FleetDirection} direction @param {number} dir @param {string} key @param {Pick<FleetBus, 'v' | 'yielding'>} previous
   * @param {number} front its front along the route (m)
   * @param {readonly {back: number, v: number}[]} blockers @param {number} dt
   * @returns {{stop: number, yielding: RouteStopLine | null}}
   */
  stopAhead(direction, dir, key, previous, front, blockers, dt) {
    const signals = this.signals;
    if (!signals) return { stop: Infinity, yielding: null };
    const length = this.bus.bodyLength;
    const { braking, maxBraking } = this.bus.motion;
    const zones = this.zonesAround(direction, front);
    const hold = { minGap: this.p.gap, trackClearMargin: this.p.trackClearMargin, maxBraking };
    // a bus that has come to the tracks stands there, as at a stop line: its last step ended its stop
    const atTracks = zones.some((start, k) => k % 2 === 0 && start >= 0 && start <= signals.atLine);
    const speed = atTracks ? 0 : previous.v;
    /** @param {readonly RouteStopLine[]} lines @param {number} comfortable */
    const lightAhead = (lines, comfortable) =>
      stopLineAhead(lines, front, signals.light, previous.v, {
        braking: comfortable,
        maxBraking,
        atLine: signals.atLine,
      });
    const next = lightAhead(direction.lines ?? [], braking);
    // once braking for a line it does not change its mind on amber
    const kept = previous.yielding && lightAhead([previous.yielding], maxBraking);
    let light = next === null ? kept : Math.min(next, kept ?? Infinity);
    // on tracks just before the line when it turns red: it drives on to clear them
    if (light !== null && clearsTracks(zones, light, length, speed, hold)) light = null;
    // the light turned as it reached the line, too fast to stop there: it goes on
    if (light !== null && neededBraking(light, 0, previous.v, dt) > maxBraking + 1e-6) light = null;
    const block = signals.blockGap?.(dir, key, front) ?? null;
    // never waits on the tracks: before them, unless there is room to stop beyond them
    let stop =
      light === null ? Infinity : holdBeforeTracks(zones, light, 0, length, speed, { ...hold, minGap: 0 });
    for (const { back, v } of blockers)
      if (front <= back) stop = Math.min(stop, holdBeforeTracks(zones, back - front, v, length, speed, hold));
    const at = light === null ? null : front + light;
    const yielding =
      at === null ? null : (direction.lines?.find((line) => Math.abs(line.s - at) < 1e-3) ?? null);
    return { stop: Math.min(stop, light ?? Infinity, block ?? Infinity), yielding };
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
 * (the ground under a bridge, or the deck) like the player's bus. The height of its route is only looked for
 * the first time it is drawn.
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
   * Height a bus is placed from: its drawn height of the last frame, else the height of its route.
   * @param {string} key @param {() => number} routeHeight
   */
  reference(key, routeHeight) {
    return this.previous.get(key) ?? routeHeight();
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
