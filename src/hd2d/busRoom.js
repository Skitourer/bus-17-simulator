// @ts-check
/**
 * The room of a standard bus as a pedestrian walks in it (#205, ADR 0022): the same kind of boxes as a tram
 * module (tramBody.js), with openings at the doors painted on the outside of the bus. Pure logic, no WebGL.
 * Frame: +x forward, +y up, +z right (door side), origin at the back of the body on the road (m).
 */
import { SEATS, packRows, wallStretches } from './tramBody.js';

/** @typedef {import('../settings/settings.js').Settings['bus']} BusSettings */
/** @typedef {import('./tramBody.js').RoomBox} RoomBox */

/** Interior heights (m above the road) of a low-floor city bus; windows between the sill and the header. */
export const LEVEL = { floor: 0.35, sill: 1.05, header: 2.45, ceiling: 2.95 };

/** Right side doors: front edge of the front, middle and rear doors of a 12 m bus (m from the front). */
export const STANDARD_DOORS = [0.6, 5.2, 9.0];

/** Width of a door as painted on the side of the bus: 9 pixels at 8 pixels per metre (bus3d.js `side`). */
const DOOR = { width: 9 / 8 };

/** The driver's place on the left (m): its depth from the front, the edge of the aisle beside it, its top. */
const CAB = { depth: 2, aisle: -0.35, top: 1.45, dash: 0.6, dashTop: 1.15 };

/** Standing places (m): along the bus from a door, and across, near each wall. */
const STANDING = { along: [-0.5, 0.5], across: 0.8, bay: [-0.6, 0, 0.6] };

/** Window pillars (m): distance between two of them, and their width. */
const PILLARS = { pitch: 1.5, width: 0.12 };

/** Middle of each door from the front of the bus, front door first (m). */
export function busDoorSetbacks() {
  return STANDARD_DOORS.map((edge) => edge + DOOR.width / 2);
}

/**
 * The room of a bus: floor, ceiling, walls open at the doors on the right, window pillars, seats facing
 * forward on each side of the aisle, a bay without seats facing the middle door, the driver's place.
 * @param {BusSettings} bus
 * @returns {{boxes: RoomBox[], seats: number[][], standing: number[][], doors: number[], doorHalf: number,
 * half: number, driver: number[]}} seats and standing: where the passengers are, [x, y, z]; doors: middle of
 * each door, front first; driver: where the driver sits
 */
export function busRoom(bus) {
  const front = bus.bodyLength - 0.05,
    rear = 0.05,
    half = bus.bodyWidth / 2 - 0.06;
  const { floor, sill, header, ceiling } = LEVEL;
  const doorHalf = DOOR.width / 2;
  const doors = busDoorSetbacks().map((setback) => bus.bodyLength - setback);
  /** @type {RoomBox[]} */
  const boxes = [];
  /** @param {import('./tramBody.js').Part} part @param {number[]} from @param {number[]} to */
  const add = (part, from, to) => boxes.push({ part, from, to });
  add('floor', [rear, floor - 0.04, -half], [front, floor, half]);
  add('ceiling', [rear, ceiling, -half], [front, ceiling + 0.04, half]);
  add('wall', [rear - 0.04, floor, -half], [rear, ceiling, half]);
  const byDoor = [...doors].sort((a, b) => a - b);
  for (const s of [-1, 1]) {
    const openings = s > 0 ? byDoor : [];
    for (const [x0, x1] of wallStretches(rear, front, openings, doorHalf))
      add('wall', [x0, floor, s * half - 0.03], [x1, sill, s * half + 0.03]);
    add('wall', [rear, header, s * half - 0.03], [front, ceiling, s * half + 0.03]);
    for (let x = rear; x <= front - CAB.depth; x += PILLARS.pitch)
      if (!openings.some((at) => x < at + doorHalf && x + PILLARS.width > at - doorHalf))
        add('pillar', [x, sill, s * half - 0.05], [x + PILLARS.width, header, s * half + 0.05]);
    // corner of the windscreen
    add('pillar', [front - 0.08, sill, s * (half - 0.08)], [front, header, s * half]);
  }
  add('pillar', [front - 0.05, header, -half], [front, ceiling, half]);
  driverPlace(add, front, half);
  const { seats, standing } = passengerPlaces(add, { rear, front, half, doors: byDoor });
  return { boxes, seats, standing, doors, doorHalf, half, driver: [front - 1.2, floor + 0.15, -0.78] };
}

/**
 * The driver's place on the left at the front: dashboard across the bus, partition behind and low door beside.
 * @param {(part: import('./tramBody.js').Part, from: number[], to: number[]) => void} add
 * @param {number} front @param {number} half
 */
function driverPlace(add, front, half) {
  const { floor } = LEVEL;
  const back = front - CAB.depth;
  add('cabFloor', [front - CAB.dash, floor, -half], [front, CAB.dashTop, half]);
  add('pillar', [back, floor, -half], [back + 0.05, 2.1, CAB.aisle]);
  add('pillar', [back, floor, CAB.aisle - 0.05], [front - CAB.dash, CAB.top, CAB.aisle]);
  add('seat', [front - 1.4, floor, -1.05], [front - 1, 0.85, -0.5]);
  add('seatBack', [front - 1.5, floor, -1.05], [front - 1.4, 1.55, -0.5]);
}

/**
 * The seats and the standing places of the passengers.
 * @param {(part: import('./tramBody.js').Part, from: number[], to: number[]) => void} add
 * @param {{rear: number, front: number, half: number, doors: number[]}} room doors from the back
 */
function passengerPlaces(add, { rear, front, half, doors }) {
  const { floor } = LEVEL;
  const end = front - CAB.depth;
  const clear = (/** @type {number} */ at) => [at - SEATS.doorClearance, at + SEATS.doorClearance];
  const [back, middle, entry] = doors;
  const rows = {
    // the bay for the prams and the wheelchairs, facing the middle door
    left: packRows([rear, ...clear(middle), end]),
    right: packRows([rear, ...clear(back), ...clear(middle), entry - SEATS.doorClearance]),
  };
  /** @type {number[][]} */
  const seats = [];
  for (const [s, starts] of /** @type {const} */ ([
    [-1, rows.left],
    [1, rows.right],
  ]))
    for (const x of starts) {
      const z0 = s * SEATS.aisle,
        z1 = s * (half - 0.05);
      add('seat', [x, floor, z0], [x + SEATS.depth, 0.8, z1]);
      add('seatBack', [x, 0.8, z0], [x + 0.08, 1.4, z1]);
      for (const share of [0.25, 0.75]) seats.push([x + 0.25, floor + 0.15, z0 + (z1 - z0) * share]);
    }
  const standing = [
    ...[back, middle].flatMap((at) => STANDING.along.map((along) => [at + along, floor, STANDING.across])),
    ...STANDING.bay.map((along) => [middle + along, floor, -STANDING.across]),
  ];
  return { seats, standing };
}
