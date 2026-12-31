// @ts-check
/**
 * Riding a bus or a tram as a passenger (#205): the pedestrian stands by a door of a vehicle at a stop, which
 * waits for them a little, boards, rides, requests the stop of a bus, gets off at the next stop (a tram has no
 * stop request: it serves every stop and the passenger gets off at any of them), and is put off at the
 * terminus when the service ends. Pure logic, no Three.js; the vehicles are those of the fleets (fleet.js),
 * read again at every update because `Fleet.update` recreates them at each step.
 */

/** @typedef {import('../settings/settings.js').Settings['ride']} RideSettings */
/** @typedef {import('./fleet.js').FleetBus} FleetBus */
/** @typedef {import('../world/track.js').Track} Track */

/**
 * @typedef {object} RideDirection the stops of one direction of a fleet, as its vehicles see them
 * @property {Track} track route (bus) or rail track (tram); the `s` of its stops is where the `s` of a vehicle
 * stops: the front door of a bus, the front of a tram
 * @property {(s: number) => number} lane offset of the vehicle axis from the track at `s` (m to the right)
 * @property {readonly number[]} [sides] side of the doors at each stop: 1 right, -1 left (the platform of a
 * tram stop); right when missing
 */

/**
 * @typedef {object} RideFleet a fleet whose vehicles the pedestrian can ride
 * @property {'bus' | 'tram'} kind
 * @property {readonly RideDirection[]} directions by direction index, as in the fleet
 * @property {readonly number[]} doors distance of each door behind the `s` of a vehicle along its track (m):
 * 0 for the front door of a bus, the offsets of `doorOffsets` along the modules of a tram
 * @property {readonly number[]} [exits] the doors to get off by, when there are more than to board, as `doors`
 * @property {number} halfWidth half the width of the body (m)
 * @property {{running: ReadonlyMap<string, FleetBus>, hold: (key: string, until: number) => void}} fleet
 */

/** @typedef {{x: number, y: number}} Point */
/** @typedef {{x: number, y: number, h: number}} Place a point and a heading (math angle) */
/** @typedef {{fleet: number, key: string}} ServiceRef a vehicle: its fleet and its "direction:departure" */
/** @typedef {'walking' | 'waiting' | 'boarding' | 'onBoard' | 'stopRequested' | 'alighting'} RidePhase */
/**
 * @typedef {'board' | 'aboard' | 'bell' | 'alight' | 'terminus' | 'walk'} RideEvent what happened in an update:
 * boarding started, on board, stop requested (the bell rings), getting off at a stop, put off at the end of the
 * service, walking again
 */

/**
 * Index of the stop the `s` of a vehicle stands at, or -1 between two stops.
 * @param {RideDirection} direction @param {number} s @param {number} tolerance m
 */
export function stopAt(direction, s, tolerance) {
  return direction.track.stops.findIndex((stop) => Math.abs(stop.s - s) <= tolerance);
}

/**
 * Index of the next stop ahead of `s` (a stop it stands at does not count), or -1 past the last one.
 * @param {RideDirection} direction @param {number} s @param {number} tolerance m
 */
export function nextStopOf(direction, s, tolerance) {
  return direction.track.stops.findIndex((stop) => stop.s > s + tolerance);
}

/**
 * The leg a vehicle at `s` drives, for the passenger SAE and the announcements: the next stop ahead, the
 * stop behind it (null before the first stop) and the metres left to the next one. Null past the last stop.
 * @param {RideDirection} direction @param {number} s @param {number} tolerance m
 * @returns {{next: number, from: number | null, to: number, remaining: number} | null}
 */
export function rideLeg(direction, s, tolerance) {
  const next = nextStopOf(direction, s, tolerance);
  if (next < 0) return null;
  const stops = direction.track.stops;
  const to = stops[next].s;
  return { next, from: next > 0 ? stops[next - 1].s : null, to, remaining: Math.max(0, to - s) };
}

/**
 * The doors of a vehicle on one side, front first, on the outside of its body.
 * @param {RideFleet} fleet @param {FleetBus} vehicle @param {number} side 1 right, -1 left
 * @param {number} [out] distance beyond the side of the body (m)
 * @param {readonly number[]} [doors] the doors wanted, those to board by default
 * @returns {Place[]} `h` is the heading of the track at the door
 */
export function doorPlaces(fleet, vehicle, side, out = 0, doors = fleet.doors) {
  const direction = fleet.directions[vehicle.dir];
  return doors.map((offset) => {
    const at = vehicle.s - offset;
    const p = direction.track.pos(at, direction.lane(at) + side * (fleet.halfWidth + out));
    return { x: p.x, y: p.y, h: p.h };
  });
}

/**
 * Side of the doors of a vehicle standing at stop `stop`.
 * @param {RideDirection} direction @param {number} stop
 */
function sideAt(direction, stop) {
  return direction.sides?.[stop] ?? 1;
}

/**
 * The nearest vehicle the pedestrian at `pos` can board: standing at a stop that is not its last one, with a
 * door on the side of the stop within `reach`. Null when there is none.
 * @param {readonly RideFleet[]} fleets @param {Point} pos @param {number} reach m @param {number} tolerance m
 * (stopTolerance)
 * @returns {(ServiceRef & {door: Place, distance: number, stop: number}) | null}
 */
export function boardable(fleets, pos, reach, tolerance) {
  /** @type {(ServiceRef & {door: Place, distance: number, stop: number}) | null} */
  let best = null;
  fleets.forEach((fleet, f) => {
    for (const [key, vehicle] of fleet.fleet.running) {
      if (!vehicle.dwelling) continue;
      const direction = fleet.directions[vehicle.dir];
      const stop = stopAt(direction, vehicle.s, tolerance);
      if (stop < 0 || stop === direction.track.stops.length - 1) continue;
      for (const door of doorPlaces(fleet, vehicle, sideAt(direction, stop))) {
        const distance = Math.hypot(door.x - pos.x, door.y - pos.y);
        if (distance <= reach && (!best || distance < best.distance))
          best = { fleet: f, key, door, distance, stop };
      }
    }
  });
  return best;
}

/**
 * Pose of the vehicle the pedestrian rides (its centre, its route altitude, its heading), or null once its
 * service is over.
 * @param {readonly RideFleet[]} fleets @param {ServiceRef} ref
 * @returns {{x: number, y: number, z: number, h: number} | null}
 */
export function onBoardPose(fleets, ref) {
  const vehicle = fleets[ref.fleet].fleet.running.get(ref.key);
  return vehicle ? { x: vehicle.x, y: vehicle.y, z: vehicle.z, h: vehicle.h } : null;
}

/**
 * Where a passenger gets off: out of the doors on `side`, `alightOffset` beyond the body, then one more step
 * out from every door at each round (`alightTries` rounds), then the same on the other side; the first place
 * `free` accepts (never on a track, a
 * building or water: the caller decides). When none is free, the first place tried. The doors are tried from
 * the nearest to the passenger, who walks about on board.
 * @param {RideFleet} fleet @param {FleetBus} vehicle @param {number} side 1 right, -1 left
 * @param {(x: number, y: number) => boolean} free whether a pedestrian may stand there
 * @param {RideSettings} params @param {Point} pos where the passenger is
 * @returns {Place}
 */
export function alightPoint(fleet, vehicle, side, free, params, pos) {
  /** @type {Place[]} */
  const tries = [];
  for (const sideTried of [side, -side])
    for (let k = 1; k <= params.alightTries; k++)
      tries.push(
        ...doorPlaces(fleet, vehicle, sideTried, k * params.alightOffset, fleet.exits).sort(
          (a, b) => Math.hypot(a.x - pos.x, a.y - pos.y) - Math.hypot(b.x - pos.x, b.y - pos.y),
        ),
      );
  // nearest first on the stop side: each door one step out, then each door two steps out…
  return tries.find((place) => free(place.x, place.y)) ?? tries[0];
}

/**
 * @typedef {object} RideInput what the pedestrian does in an update
 * @property {Point} pos where the pedestrian stands, on the ground or on board (m)
 * @property {boolean} action the context action was pressed: board, alight from a tram at a platform, request
 * the stop on a bus
 * @property {boolean} [out] on board, the pedestrian walked out through an open door
 * @property {boolean} request the dedicated "stop requested" button was pressed (nothing on a tram)
 */

/**
 * The ride of one pedestrian: the phase, the vehicle waited for or ridden, and where they are put off.
 */
export class Ride {
  /** @param {RideSettings} params */
  constructor(params) {
    this.p = params;
    /** @type {RidePhase} */
    this.phase = 'walking';
    /** @type {ServiceRef | null} the vehicle waited for, boarded or ridden */
    this.service = null;
    /** @type {Place | null} the door boarded through */
    this.door = null;
    /** @type {Place | null} where the pedestrian is put off */
    this.at = null;
    /** end of the boarding or of the alighting (game time, s) */
    this.until = 0;
    /** index of the stop requested, -1 when none */
    this.requested = -1;
    /** @type {FleetBus | null} the vehicle ridden as last seen, to put the passenger off once it is gone */
    this.last = null;
    /**
     * Until when each vehicle waits, fixed when the pedestrian first reaches it at a stop: walking away and
     * back does not start the wait again (#205).
     * @type {Map<string, number>}
     */
    this.deadlines = new Map();
  }

  /** The pedestrian is back on foot somewhere else, whatever it rode. */
  reset() {
    this.phase = 'walking';
    this.service = this.door = this.at = this.last = null;
    this.requested = -1;
  }

  /**
   * One step of the ride at the game time `now`; holds or releases the vehicle waited for.
   * @param {number} now game time (s since midnight) @param {RideInput} input
   * @param {readonly RideFleet[]} fleets @param {(x: number, y: number) => boolean} free where a pedestrian
   * may stand, for the alighting point
   * @returns {RideEvent[]}
   */
  update(now, input, fleets, free) {
    switch (this.phase) {
      case 'walking':
      case 'waiting':
        return this.approach(now, input, fleets);
      case 'boarding':
        return this.board(now, fleets);
      case 'onBoard':
      case 'stopRequested':
        return this.travel(now, input, fleets, free);
      case 'alighting':
        if (now < this.until) return [];
        this.phase = 'walking';
        this.service = null;
        return ['walk'];
    }
  }

  /**
   * Walking or waiting at a door: the nearest vehicle at a stop waits for the pedestrian until its deadline;
   * the action boards it.
   * @param {number} now @param {RideInput} input @param {readonly RideFleet[]} fleets @returns {RideEvent[]}
   */
  approach(now, input, fleets) {
    this.forgetDeadlines(fleets);
    const near = boardable(fleets, input.pos, this.p.doorReach, this.p.stopTolerance);
    const before = this.service;
    if (before && (!near || near.fleet !== before.fleet || near.key !== before.key))
      fleets[before.fleet].fleet.hold(before.key, now);
    if (!near) {
      this.phase = 'walking';
      this.service = null;
      return [];
    }
    const id = near.fleet + '|' + near.key;
    const deadline = this.deadlines.get(id) ?? now + this.p.holdTime;
    this.deadlines.set(id, deadline);
    this.service = { fleet: near.fleet, key: near.key };
    const fleet = fleets[near.fleet].fleet;
    if (!input.action) {
      this.phase = 'waiting';
      fleet.hold(near.key, deadline);
      return [];
    }
    this.phase = 'boarding';
    this.door = near.door;
    this.until = now + this.p.boardTime;
    // half in the door: the vehicle waits for the end of the boarding even past its deadline
    fleet.hold(near.key, Math.max(deadline, this.until));
    return ['board'];
  }

  /**
   * Forget the deadlines of the vehicles gone or no longer standing at a stop.
   * @param {readonly RideFleet[]} fleets
   */
  forgetDeadlines(fleets) {
    for (const id of this.deadlines.keys()) {
      const [fleet, key] = id.split('|');
      if (!fleets[Number(fleet)].fleet.running.get(key)?.dwelling) this.deadlines.delete(id);
    }
  }

  /** @param {number} now @param {readonly RideFleet[]} fleets @returns {RideEvent[]} */
  board(now, fleets) {
    const service = /** @type {ServiceRef} */ (this.service);
    const vehicle = fleets[service.fleet].fleet.running.get(service.key);
    if (vehicle) this.last = vehicle;
    if (now < this.until) return [];
    this.phase = 'onBoard';
    this.requested = -1;
    fleets[service.fleet].fleet.hold(service.key, now);
    return ['aboard'];
  }

  /**
   * On board: request the stop of a bus and get off there, or get off a tram at any platform with the action,
   * put off at the terminus or once the service has gone.
   * @param {number} now @param {RideInput} input @param {readonly RideFleet[]} fleets
   * @param {(x: number, y: number) => boolean} free @returns {RideEvent[]}
   */
  travel(now, input, fleets, free) {
    const service = /** @type {ServiceRef} */ (this.service);
    const fleet = fleets[service.fleet];
    const vehicle = fleet.fleet.running.get(service.key);
    // the service is over (gone after its last stop): put off where the vehicle was last seen
    if (!vehicle)
      return this.alight(now, fleet, /** @type {FleetBus} */ (this.last), free, 'terminus', input.pos);
    this.last = vehicle;
    const direction = fleet.directions[vehicle.dir];
    const stop = vehicle.dwelling ? stopAt(direction, vehicle.s, this.p.stopTolerance) : -1;
    if (stop >= 0 && stop === direction.track.stops.length - 1)
      return this.alight(now, fleet, vehicle, free, 'terminus', input.pos);
    if (stop >= 0 && this.phase === 'stopRequested' && stop >= this.requested)
      return this.alight(now, fleet, vehicle, free, 'alight', input.pos);
    // out through a door: they open at every stop served, asked for or not
    if (input.out && stop >= 0) return this.alight(now, fleet, vehicle, free, 'alight', input.pos);
    // a tram has no stop request: it serves every stop
    if (fleet.kind === 'tram')
      return input.action && stop >= 0 ? this.alight(now, fleet, vehicle, free, 'alight', input.pos) : [];
    if (!(input.request || input.action) || this.phase === 'stopRequested') return [];
    const next = nextStopOf(direction, vehicle.s, this.p.stopTolerance);
    if (next < 0) return [];
    this.phase = 'stopRequested';
    this.requested = next;
    return ['bell'];
  }

  /**
   * Get off the vehicle at the stop it stands at, or where it was last seen.
   * @param {number} now @param {RideFleet} fleet @param {FleetBus} vehicle @param {(x: number, y: number) =>
   * boolean} free @param {'alight' | 'terminus'} event @param {Point} pos where the passenger is
   * @returns {RideEvent[]}
   */
  alight(now, fleet, vehicle, free, event, pos) {
    const direction = fleet.directions[vehicle.dir];
    const stop = stopAt(direction, vehicle.s, this.p.stopTolerance);
    this.at = alightPoint(fleet, vehicle, sideAt(direction, Math.max(0, stop)), free, this.p, pos);
    this.phase = 'alighting';
    this.until = now + this.p.alightTime;
    this.requested = -1;
    const service = /** @type {ServiceRef} */ (this.service);
    // the doors stay open while the passenger steps off
    if (fleet.fleet.running.has(service.key)) fleet.fleet.hold(service.key, this.until);
    return [event];
  }
}
