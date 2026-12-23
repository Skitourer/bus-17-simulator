// @ts-check
/**
 * The inside of the bus or tram a pedestrian rides, as a floor plan to walk in (#205, ADR 0022). The bodies of
 * the vehicle are unrolled into one straight room: `u` metres from its back, `r` metres to the right of its
 * axis. What stops the walker comes from the very boxes that are drawn (busRoom.js, tramBody.js), so what is
 * seen is what blocks. `Frame`s then put a point of the plan in the world, each body at its own pose. Pure.
 */
import { busRoom, LEVEL } from './busRoom.js';
import { ROOM, SEATS, doorsOf, moduleKinds, passengerRoom } from './tramBody.js';

/** @typedef {import('../settings/settings.js').Settings['ride']['inside']} InsideSettings */
/** @typedef {import('./tramBody.js').RoomBox} RoomBox */
/** @typedef {{u: number, r: number}} Spot a point of the plan (m) */
/** @typedef {Spot & {y: number, seated: boolean}} Place where a passenger is, `y` the floor under it (m) */
/** @typedef {{u0: number, u1: number, r0: number, r1: number}} Solid */
/** @typedef {{u: number, half: number, sides: readonly number[]}} Door middle, half-width, sides (1 right, -1 left) */
/**
 * A body of the vehicle: its boxes in its own frame (origin at its back, on the axis), and where its back is
 * along the plan.
 * @typedef {{boxes: RoomBox[], length: number, offset: number}} Body
 */
/**
 * @typedef {object} RidePlan
 * @property {Body[]} bodies front first, as the modules of a tram
 * @property {number} half half-width of the room (m) @property {number} length (m)
 * @property {number} floor height of the floor above the road or the rails (m)
 * @property {Door[]} doors front first @property {Place[]} places seats, then standing places
 * @property {Solid[]} solids walls, seats, poles, cabs
 * @property {Place} driver
 */
/**
 * Pose of a body in the world: its origin (x east, y north, z up), heading, nose-up pitch and left-up roll (rad).
 * @typedef {{x: number, y: number, z: number, h: number, pitch: number, roll: number}} Frame
 */

/** What a walker can bump into, above the floor (m): neither the floor itself nor what is over its head. */
const BODY = { from: 0.1, to: 1.7 };

/** Half-width of the double door of a tram, as painted on its side (m). */
const TRAM_DOOR = { half: 0.75 };

/** Grab poles beside each door (m): thickness, distance from the opening and from the wall. */
const POLE = { size: 0.04, beside: 0.08, inside: 0.12 };

/** Half the length over which the heading passes from one body to the next (m): no jerk in the bellows. */
const JOINT = { blend: 0.6 };

/** The plan of a standard bus. @param {import('../settings/settings.js').Settings['bus']} bus @returns {RidePlan} */
export function busPlan(bus) {
  const room = busRoom(bus);
  const doors = room.doors.map((u) => ({ u, half: room.doorHalf, sides: [1] }));
  const boxes = [...room.boxes, ...doors.flatMap((door) => polesOf(door, room.half, LEVEL))];
  return planOf([{ boxes, length: bus.bodyLength, offset: 0 }], {
    half: room.half,
    length: bus.bodyLength,
    floor: LEVEL.floor,
    doors,
    seats: room.seats,
    standing: room.standing,
    driver: room.driver,
  });
}

/**
 * The plan of a tram: its modules one behind the other, the bellows between them.
 * @param {import('../settings/settings.js').Settings['tramCar']} car
 * @param {import('./tram.js').TramGeometry} tram @returns {RidePlan}
 */
export function tramPlan(car, tram) {
  const kinds = moduleKinds(tram.modules.length);
  const half = car.bodyWidth / 2 - 0.06;
  let back = tram.length;
  /** @type {Body[]} */
  const bodies = [];
  /** @type {Door[]} */
  const doors = [];
  /** @type {number[][]} */
  const seats = [];
  /** @type {number[][]} */
  const standing = [];
  tram.modules.forEach((length, k) => {
    back -= length;
    const offset = back;
    const room = passengerRoom(length, kinds[k], car, TRAM_DOOR.half);
    const own = doorsOf(length, kinds[k], car.frontDoorSetback).map((u) => ({
      u,
      half: TRAM_DOOR.half,
      sides: [1, -1],
    }));
    const boxes = [
      ...room.boxes,
      ...own.flatMap((door) => polesOf(door, half, ROOM)),
      ...cabDesk(length, kinds[k], half),
    ];
    bodies.push({ boxes, length, offset });
    doors.push(...own.map((door) => ({ ...door, u: door.u + offset })));
    seats.push(...room.seats.map(([x, y, z]) => [x + offset, y, z]));
    standing.push(...room.standing.map(([x, y, z]) => [x + offset, y, z]));
    back -= tram.gap;
  });
  const driver = [tram.length - 1.8, ROOM.cabFloor + 0.1, 0];
  return planOf(bodies, { half, length: tram.length, floor: ROOM.floor, doors, seats, standing, driver });
}

/**
 * The desk of a cab and the seat of the driver, seen from the room through the door of its partition.
 * @param {number} length @param {import('./tramBody.js').ModuleKind} kind @param {number} half
 * @returns {RoomBox[]}
 */
function cabDesk(length, kind, half) {
  if (kind === 'middle') return [];
  const [x0, x1] = kind === 'front' ? [length - 0.95, length - 0.05] : [0.05, 0.95];
  /** @type {RoomBox[]} */
  const desk = [{ part: 'seatBack', from: [x0, ROOM.cabFloor, -half], to: [x1, 1.25, half] }];
  if (kind === 'front')
    desk.push({
      part: 'seatBack',
      from: [length - 2, ROOM.cabFloor, -0.28],
      to: [length - 1.6, 1.25, 0.28],
    });
  return desk;
}

/**
 * The grab poles on each side of a door opening, along the wall: they show where the doors are.
 * @param {Door} door @param {number} half @param {{floor: number, ceiling: number}} level @returns {RoomBox[]}
 */
function polesOf(door, half, level) {
  const p = POLE.size / 2;
  return door.sides.flatMap((side) =>
    [-1, 1].map((end) => {
      const x = door.u + end * (door.half + POLE.beside),
        z = side * (half - POLE.inside);
      return {
        part: /** @type {const} */ ('pole'),
        from: [x - p, level.floor, z - p],
        to: [x + p, level.ceiling, z + p],
      };
    }),
  );
}

/**
 * @param {Body[]} bodies
 * @param {{half: number, length: number, floor: number, doors: Door[], seats: number[][], standing: number[][],
 * driver: number[]}} room
 * @returns {RidePlan}
 */
function planOf(bodies, { half, length, floor, doors, seats, standing, driver }) {
  const place = (/** @type {number[]} */ [u, , r], seated = true) => ({ u, r, y: floor, seated });
  return {
    bodies,
    half,
    length,
    floor,
    doors,
    places: [...seats.map((at) => place(at)), ...standing.map((at) => place(at, false))],
    solids: bodies.flatMap(({ boxes, offset }) => boxes.flatMap((box) => solidOf(box, offset, floor))),
    driver: { u: driver[0], r: driver[2], y: driver[1], seated: true },
  };
}

/**
 * A box as an obstacle of the plan, if a body meets it. A seat takes the legroom in front of it too: rows
 * make one smooth edge along the aisle, with no gap to get caught in.
 * @param {RoomBox} box @param {number} offset @param {number} floor @returns {Solid[]}
 */
function solidOf({ part, from, to }, offset, floor) {
  const legroom = part === 'seat' ? SEATS.pitch - SEATS.depth : 0;
  const low = Math.min(from[1], to[1]),
    high = Math.max(from[1], to[1]);
  if (high <= floor + BODY.from || low >= floor + BODY.to) return [];
  return [
    {
      u0: offset + Math.min(from[0], to[0]),
      u1: offset + Math.max(from[0], to[0]) + legroom,
      r0: Math.min(from[2], to[2]),
      r1: Math.max(from[2], to[2]),
    },
  ];
}

/**
 * The standing places a passenger may take: clear of the aisle and of the way to every door, so that the
 * walker can always go anywhere, to any door, however full the vehicle.
 * @param {RidePlan} plan @param {InsideSettings} p @returns {Place[]}
 */
export function clearPlaces(plan, p) {
  const free = p.radius + p.passengerRadius + p.clearance;
  return plan.places.filter(
    (place) =>
      place.seated ||
      (Math.abs(place.r) >= free &&
        plan.doors.every(
          (door) => !door.sides.includes(Math.sign(place.r)) || Math.abs(place.u - door.u) >= free,
        )),
  );
}

/** Whether a disc overlaps a solid. @param {Solid} s @param {number} u @param {number} r @param {number} radius */
function touches(s, u, r, radius) {
  const du = u - Math.max(s.u0, Math.min(s.u1, u)),
    dr = r - Math.max(s.r0, Math.min(s.r1, r));
  return du * du + dr * dr < radius * radius;
}

/** The leaves of the doors shut on each side. @param {RidePlan} plan @param {number} openSide 1, -1, 0 none */
function shutLeaves(plan, openSide) {
  return plan.doors.flatMap((door) =>
    door.sides
      .filter((side) => side !== openSide)
      .map((side) => ({
        u0: door.u - door.half,
        u1: door.u + door.half,
        r0: side * plan.half - 0.03,
        r1: side * plan.half + 0.03,
      })),
  );
}

/**
 * What stops a walker of `radius` on the plan now: the vehicle, its shut doors, the standing passengers.
 * @param {RidePlan} plan @param {number} openSide side of the open doors: 1 right, -1 left, 0 none
 * @param {readonly Spot[]} passengers standing passengers @param {InsideSettings} p
 * @returns {(u: number, r: number) => boolean}
 */
export function planBlocked(plan, openSide, passengers, p) {
  const solids = [...plan.solids, ...shutLeaves(plan, openSide)];
  const apart = p.radius + p.passengerRadius;
  return (u, r) =>
    solids.some((s) => touches(s, u, r, p.radius)) ||
    passengers.some((q) => Math.hypot(q.u - u, q.r - r) < apart);
}

/** Whether a walker has stepped through the wall, which only an open door allows. @param {RidePlan} plan @param {Spot} at */
export function steppedOut(plan, at) {
  return Math.abs(at.r) >= plan.half;
}

/**
 * Free spots around a point, for a walker caught by a door that shuts.
 * @param {number} u @param {number} r @param {number} [reach] @param {number} [step] m
 */
export function spotsAround(u, r, reach = 1.5, step = 0.1) {
  /** @type {{x: number, y: number}[]} */
  const out = [];
  const n = Math.round(reach / step);
  for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) out.push({ x: u + i * step, y: r + j * step });
  return out;
}

/** @param {number} a */
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * The bodies a place along the plan belongs to, with the share of each: one, or two around a joint.
 * @param {RidePlan} plan @param {number} u @returns {{k: number, share: number}[]}
 */
function bodiesAt(plan, u) {
  const { bodies } = plan;
  for (let k = 0; k + 1 < bodies.length; k++) {
    const joint = (bodies[k].offset + bodies[k + 1].offset + bodies[k + 1].length) / 2;
    if (u >= joint + JOINT.blend) return [{ k, share: 1 }];
    if (u > joint - JOINT.blend) {
      const share = (u - joint + JOINT.blend) / (2 * JOINT.blend);
      return [
        { k, share },
        { k: k + 1, share: 1 - share },
      ];
    }
  }
  return [{ k: bodies.length - 1, share: 1 }];
}

/**
 * World point of a point of a body: `along` forward, `up`, `right` (m).
 * @param {Frame} f @param {number} along @param {number} up @param {number} right
 */
export function framePoint(f, along, up, right) {
  // pitch about the axle, then roll about the axis of the vehicle, then its heading
  const a = along * Math.cos(f.pitch) - up * Math.sin(f.pitch),
    v = along * Math.sin(f.pitch) + up * Math.cos(f.pitch);
  const z = v * Math.cos(f.roll) - right * Math.sin(f.roll),
    b = v * Math.sin(f.roll) + right * Math.cos(f.roll);
  return {
    x: f.x + a * Math.cos(f.h) + b * Math.sin(f.h),
    y: f.y + a * Math.sin(f.h) - b * Math.cos(f.h),
    z: f.z + z,
  };
}

/**
 * A point of the plan in the world, `up` m above the road, and the heading of the vehicle there.
 * @param {RidePlan} plan @param {readonly Frame[]} frames of the bodies @param {Spot} at @param {number} up
 * @returns {{x: number, y: number, z: number, h: number}}
 */
export function planPoint(plan, frames, at, up) {
  const shares = bodiesAt(plan, at.u);
  const first = frames[shares[0].k].h;
  const out = { x: 0, y: 0, z: 0, h: first };
  for (const { k, share } of shares) {
    const p = framePoint(frames[k], at.u - plan.bodies[k].offset, up, at.r);
    out.x += p.x * share;
    out.y += p.y * share;
    out.z += p.z * share;
    out.h += wrap(frames[k].h - first) * share;
  }
  return out;
}

/**
 * The spot just inside the door nearest to a world point: where a passenger who boards there comes in.
 * @param {RidePlan} plan @param {readonly Frame[]} frames @param {{x: number, y: number}} from
 * @param {number} side of the doors @param {InsideSettings} p @returns {Spot}
 */
export function entrance(plan, frames, from, side, p) {
  const r = side * (plan.half - p.radius - p.clearance);
  const [best] = plan.doors
    .map((door) => {
      const at = planPoint(plan, frames, { u: door.u, r }, plan.floor);
      return { spot: { u: door.u, r }, d: Math.hypot(at.x - from.x, at.y - from.y) };
    })
    .sort((a, b) => a.d - b.d);
  return best.spot;
}
