// @ts-check
/**
 * The other passengers of the bus or tram a pedestrian rides (#205, ADR 0022): seated or standing, the same
 * from one stop to the next; at a stop some walk to a door and get off, others get on and walk to a place.
 * How many comes from `drawService` (stops.js), the passengers of that service. Pure logic, no Three.js.
 */
import { random } from './stops.js';
import { clearPlaces } from './ridePlan.js';

/** @typedef {import('./ridePlan.js').RidePlan} RidePlan */
/** @typedef {import('./ridePlan.js').Place} Place */
/** @typedef {import('./ridePlan.js').Spot} Spot */
/** @typedef {import('../settings/settings.js').Settings['ride']['inside']} InsideSettings */
/** @typedef {{looks: number, walkSpeed: number, interval: number}} PeopleSettings from the passengers settings */

/**
 * A passenger on board. `way` holds the points left to walk, empty once at its place; `leaving` ends the way
 * outside a door; `wait` is the time before it sets off (s).
 * `h` is the way it walks on the plan (rad, 0 forward, counter-clockwise), `walked` how far (m), `moving` now.
 * @typedef {{look: number, place: Place, u: number, r: number, way: Spot[], leaving: boolean, wait: number,
 * h: number, walked: number, moving: boolean}} Rider
 */

/**
 * People on board when a service leaves the stop `stop`.
 * @param {import('./stops.js').ServicePlan} service @param {number} stop -1 before the first one
 */
export function onBoardAfter(service, stop) {
  let count = service.onBoard;
  for (const { alight, board } of service.stops.slice(0, stop + 1)) count += board - alight;
  return count;
}

export class RideCrowd {
  /** @param {RidePlan} plan @param {InsideSettings} params @param {PeopleSettings} people @param {number} seed */
  constructor(plan, params, people, seed) {
    this.plan = plan;
    this.p = params;
    this.people = people;
    this.next = random(seed);
    this.places = clearPlaces(plan, params);
    /** @type {Rider[]} */
    this.riders = [];
  }

  /**
   * A free place, seated for most people; never a standing one where the player is. Null when all are taken.
   * @param {Spot | null} player @returns {Place | null}
   */
  freePlace(player) {
    const free = this.places.filter(
      (place) =>
        !this.riders.some((rider) => rider.place === place) && (place.seated || !this.near(place, player)),
    );
    const stands = this.next() < this.p.standingShare;
    const wanted = free.filter((place) => place.seated !== stands);
    const among = wanted.length ? wanted : free;
    return among[Math.floor(this.next() * among.length)] ?? null;
  }

  /** Whether the player is too near a spot for someone to stand there. @param {Spot} at @param {Spot | null} player */
  near(at, player) {
    const apart = this.p.radius + this.p.passengerRadius + this.p.clearance;
    return player !== null && Math.hypot(at.u - player.u, at.r - player.r) < apart;
  }

  /** @param {Spot | null} player @returns {Rider | null} */
  add(player) {
    const place = this.freePlace(player);
    if (!place) return null;
    const look = Math.floor(this.next() * this.people.looks);
    const rider = {
      look,
      place,
      u: place.u,
      r: place.r,
      way: [],
      leaving: false,
      wait: 0,
      h: 0,
      walked: 0,
      moving: false,
    };
    this.riders.push(rider);
    return rider;
  }

  /** People already at their places as the player gets on. @param {number} count @param {Spot | null} player */
  fill(count, player) {
    for (let k = 0; k < count && this.add(player); k++);
  }

  /**
   * The exchange at a stop: `off` people leave through the door nearest to them, one after the other, and `on`
   * people come in through the door nearest to the place they take.
   * @param {number} off @param {number} on @param {number} side of the open doors @param {Spot | null} player
   */
  exchange(off, on, side, player) {
    const settled = this.riders.filter((rider) => !rider.leaving);
    /** @type {Map<number, number>} people at each door so far */
    const queue = new Map();
    for (let k = 0; k < off && settled.length; k++) {
      const [rider] = settled.splice(Math.floor(this.next() * settled.length), 1);
      const door = this.nearestDoor(rider);
      rider.leaving = true;
      rider.wait = this.turn(queue, door);
      rider.way = this.wayTo(rider, door, side);
    }
    for (let k = 0; k < on; k++) {
      const rider = this.add(player);
      if (!rider) return;
      const door = this.nearestDoor(rider.place);
      const [first, ...way] = this.wayTo(rider.place, door, side).reverse();
      rider.wait = this.turn(queue, door);
      rider.way = [...way, { u: rider.place.u, r: rider.place.r }];
      rider.u = first.u;
      rider.r = first.r;
    }
  }

  /** Wait before the next person goes through a door (s). @param {Map<number, number>} queue @param {number} door */
  turn(queue, door) {
    const rank = queue.get(door) ?? 0;
    queue.set(door, rank + 1);
    return rank * this.people.interval;
  }

  /** @param {Spot} at @returns {number} middle of the nearest door along the plan */
  nearestDoor(at) {
    return this.plan.doors.reduce(
      (best, { u }) => (Math.abs(u - at.u) < Math.abs(best - at.u) ? u : best),
      this.plan.doors[0].u,
    );
  }

  /** From a place to the outside of a door, by the aisle. @param {Spot} at @param {number} door @param {number} side @returns {Spot[]} */
  wayTo(at, door, side) {
    return [
      { u: at.u, r: 0 },
      { u: door, r: 0 },
      { u: door, r: side * this.plan.half },
    ];
  }

  /**
   * Move the people on their way; who meets the player waits a little, then squeezes past, and nobody settles
   * where the player stands. With the doors shut, nobody goes through them any more.
   * @param {number} dt @param {Spot | null} player @param {boolean} open doors
   */
  update(dt, player, open) {
    // too late to get on, or already on the platform for the one getting off
    if (!open) this.riders = this.riders.filter((rider) => !this.atDoor(rider));
    for (const rider of this.riders) this.walk(rider, dt, player);
    this.riders = this.riders.filter((rider) => !(rider.leaving && rider.way.length === 0));
  }

  /** Whether a rider is still outside, or leaving. @param {Rider} rider */
  atDoor(rider) {
    return rider.leaving || Math.abs(rider.r) >= this.plan.half;
  }

  /** @param {Rider} rider @param {number} dt @param {Spot | null} player */
  walk(rider, dt, player) {
    rider.moving = false;
    if (!rider.way.length) return;
    if (rider.wait > 0) {
      rider.wait -= dt;
      return;
    }
    const to = rider.way[0];
    const left = Math.hypot(to.u - rider.u, to.r - rider.r);
    const step = this.people.walkSpeed * dt;
    const f = left <= step ? 1 : step / left;
    const at = { u: rider.u + (to.u - rider.u) * f, r: rider.r + (to.r - rider.r) * f };
    // a standing place is taken only once the player has left it
    const settling = rider.way.length === 1 && !rider.leaving && !rider.place.seated;
    if (settling && this.near(rider.place, player)) return;
    if (this.near(at, player) && this.closer(at, rider, player) && this.held(rider, dt)) return;
    rider.moving = left > 0;
    if (rider.moving) rider.h = Math.atan2(rider.r - at.r, at.u - rider.u);
    rider.walked += left * f;
    rider.u = at.u;
    rider.r = at.r;
    if (f === 1) rider.way.shift();
  }

  /** @param {Spot} at @param {Spot} from @param {Spot | null} player */
  closer(at, from, player) {
    return (
      player !== null &&
      Math.hypot(at.u - player.u, at.r - player.r) < Math.hypot(from.u - player.u, from.r - player.r)
    );
  }

  /**
   * Whether a rider still waits behind the player: `wait` counts down below zero while it does.
   * @param {Rider} rider @param {number} dt
   */
  held(rider, dt) {
    rider.wait -= dt;
    return rider.wait > -this.p.patience;
  }

  /** The people standing at their places: they stop the player. @returns {Spot[]} */
  standing() {
    return this.riders.filter((rider) => !rider.place.seated && rider.way.length === 0);
  }

  /** Whether a rider is drawn seated: in its seat, and not yet on its way. @param {Rider} rider */
  seated(rider) {
    return rider.place.seated && rider.u === rider.place.u && rider.r === rider.place.r;
  }

  /** The people seen: those waiting outside for their turn are not. @returns {Rider[]} */
  visible() {
    return this.riders.filter((rider) => rider.leaving || Math.abs(rider.r) < this.plan.half);
  }
}
