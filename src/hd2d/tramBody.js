// @ts-check
/**
 * Layout of the tram body (#234): the kind and the doors of each module, the open ends between two modules
 * (a frame round the bellows, the bellows a hollow shell) and the passenger room of every module, so that
 * the view runs down the whole tram. Pure logic, no DOM and no WebGL: tram3d.js draws these boxes.
 * Module frame: +x forward, +y up, +z right, origin at the back of the module on the rails (m).
 */

/** @typedef {import('../settings/settings.js').Settings['tramCar']} TramCar */
/** @typedef {'front' | 'middle' | 'back'} ModuleKind */
/** @typedef {'floor' | 'ceiling' | 'wall' | 'pillar' | 'cabFloor' | 'seat' | 'seatBack' | 'bellows' | 'pole'} Part */
/** @typedef {{part: Part, from: number[], to: number[]}} RoomBox two opposite corners [x, y, z] */
/** @typedef {{from: number[], to: number[]}} Box */

/**
 * Heights of the passenger room above the rails, depth of the cabs and distance between two window pillars
 * (m), those the front module had before #234: the floor of a low-floor tram 0.35 m above the rails, the cab floor raised over the bogie.
 */
export const ROOM = {
  floor: 0.35,
  sill: 0.95,
  header: 2.6,
  ceiling: 3.0,
  cabFloor: 0.75,
  cabLength: 2.0,
  pillarPitch: 1.5,
};

/**
 * Seats facing forward on each side of the aisle (m): depth of a seat with its back, distance between
 * two rows, half-width of the aisle, and the half-length kept free in front of a door (the double door
 * of the side texture is 1.5 m wide, plus room to stand).
 */
export const SEATS = { depth: 0.45, pitch: 0.95, aisle: 0.35, doorClearance: 0.9 };

/**
 * Places to stand in front of a door once the seats are taken (#278), as offsets from the door (m): along
 * the module, inside the free space kept in front of the door, and across it, clear of its walls.
 */
const STANDING = { along: [-0.5, 0, 0.5], across: [-0.75, -0.25, 0.25, 0.75] };

/** Inset of the bellows from the body on each side, roof and floor (m), and the thickness of its shell. */
const BELLOWS = { side: 0.1, top: 0.15, bottom: 0.15, shell: 0.05 };

/**
 * Kind of each module, front to back: a cab at each end.
 * @param {number} count @returns {ModuleKind[]}
 */
export function moduleKinds(count) {
  return Array.from({ length: count }, (_, k) => (k === 0 ? 'front' : k === count - 1 ? 'back' : 'middle'));
}

/**
 * Door positions of a module (m from its back): one double door behind the cab of an end module, one in
 * the middle of a middle module.
 * @param {number} length @param {ModuleKind} kind @param {number} setback end of the tram to its door
 */
export function doorsOf(length, kind, setback) {
  if (kind === 'front') return [length - setback];
  if (kind === 'back') return [setback];
  return [length / 2];
}

/**
 * Box in the form of `boxes()` (instances.js), from two opposite corners.
 * @param {number[]} from @param {number[]} to @returns {number[]} [length, height, width, x, bottom, z]
 */
export function boxOf(from, to) {
  return [
    Math.abs(to[0] - from[0]),
    Math.abs(to[1] - from[1]),
    Math.abs(to[2] - from[2]),
    (from[0] + to[0]) / 2,
    Math.min(from[1], to[1]),
    (from[2] + to[2]) / 2,
  ];
}

/**
 * Outline of the bellows seen from outside: inset from the body, the same as the solid box it was.
 * @param {TramCar} car
 */
function bellowsOutline(car) {
  return {
    half: car.bodyWidth / 2 - BELLOWS.side,
    bottom: 0.3 + BELLOWS.bottom,
    top: car.bodyHeight - BELLOWS.top,
  };
}

/**
 * Half-width of the passage through the bellows, inside its shell (m).
 * @param {TramCar} car
 */
export function gangwayHalfWidth(car) {
  return bellowsOutline(car).half - BELLOWS.shell;
}

/**
 * The bellows in front of a module as a hollow shell: two sides, a roof and a floor plate, open at both
 * ends; it overlaps each module by 5 cm so that no slit opens in a curve.
 * @param {TramCar} car @param {number} length of the module behind the bellows @returns {Box[]}
 */
export function bellowsShell(car, length) {
  const { half, bottom, top } = bellowsOutline(car);
  const x0 = length - 0.05,
    x1 = length + car.jointGap + 0.05,
    inner = half - BELLOWS.shell;
  return [
    { from: [x0, bottom, -half], to: [x1, top, -inner] },
    { from: [x0, bottom, inner], to: [x1, top, half] },
    { from: [x0, top - BELLOWS.shell, -inner], to: [x1, top, inner] },
    { from: [x0, bottom, -inner], to: [x1, bottom + BELLOWS.shell, inner] },
  ];
}

/**
 * The open ends of a module (towards the bellows), as the frames left of its end faces: the end face
 * minus the outline of the bellows, so that the body looks closed from outside.
 * @param {TramCar} car @param {number} length @param {ModuleKind} kind @returns {Box[]}
 */
export function endFrames(car, length, kind) {
  const { half, bottom, top } = bellowsOutline(car);
  const body = car.bodyWidth / 2,
    thickness = 0.02;
  /** @type {[number, number][]} */
  const ends = [];
  if (kind !== 'front') ends.push([length - thickness, length]);
  if (kind !== 'back') ends.push([0, thickness]);
  return ends.flatMap(([x0, x1]) => [
    { from: [x0, 0.3, -body], to: [x1, car.bodyHeight, -half] },
    { from: [x0, 0.3, half], to: [x1, car.bodyHeight, body] },
    { from: [x0, top, -half], to: [x1, car.bodyHeight, half] },
    { from: [x0, 0.3, -half], to: [x1, bottom, half] },
  ]);
}

/**
 * Start of each row of seats of a module (m from its back): rows packed from the back of each free stretch
 * of the room, between its ends, its cab and the free space in front of its doors.
 * @param {number} length @param {ModuleKind} kind @param {TramCar} car @returns {number[]}
 */
export function seatRows(length, kind, car) {
  const { rear, front } = roomEnds(length, kind);
  const start = kind === 'back' ? rear + ROOM.cabLength : rear,
    end = kind === 'front' ? front - ROOM.cabLength : front;
  const doors = doorsOf(length, kind, car.frontDoorSetback).sort((a, b) => a - b);
  return packRows([
    start,
    ...doors.flatMap((at) => [at - SEATS.doorClearance, at + SEATS.doorClearance]),
    end,
  ]);
}

/**
 * Start of each row of seats packed from the back of each free stretch.
 * @param {number[]} bounds start and end of each stretch, flat, in order (m) @returns {number[]}
 */
export function packRows(bounds) {
  // the gap between two rows is also kept at each end of a stretch
  const gap = SEATS.pitch - SEATS.depth;
  /** @type {number[]} */
  const rows = [];
  for (let k = 0; k < bounds.length; k += 2)
    for (let x = bounds[k] + gap; x + SEATS.depth <= bounds[k + 1] - gap + 1e-9; x += SEATS.pitch)
      rows.push(x);
  return rows;
}

/**
 * The stretches of a wall from `from` to `to` left by its door openings.
 * @param {number} from @param {number} to @param {readonly number[]} doors middle of each opening, in order
 * @param {number} half half-width of an opening, 0 for a wall without openings (m)
 * @returns {[number, number][]}
 */
export function wallStretches(from, to, doors, half) {
  if (half <= 0) return [[from, to]];
  const ends = [from, ...doors.flatMap((at) => [at - half, at + half]), to];
  /** @type {[number, number][]} */
  const out = [];
  for (let k = 0; k < ends.length; k += 2) if (ends[k + 1] > ends[k]) out.push([ends[k], ends[k + 1]]);
  return out;
}

/**
 * Ends of the room of a module: up to the end where it opens on the bellows, 5 cm inside a cab end.
 * @param {number} length @param {ModuleKind} kind
 */
function roomEnds(length, kind) {
  return { rear: kind === 'back' ? 0.05 : 0, front: kind === 'front' ? length - 0.05 : length };
}

/**
 * The passenger room of a module (#234): floor, ceiling, the walls under and over the windows, the window
 * pillars, the seats, the shell of each cab (raised floor, corner pillars, partition with its door), the
 * portal at each open end and, but in the front module, the lining of the bellows in front of it.
 * @param {number} length @param {ModuleKind} kind @param {TramCar} car
 * @param {number} [doorHalf] half-width of the door openings cut in the walls, for the room a pedestrian walks
 * in (m); 0 leaves the walls whole, as seen from the cab
 * @returns {{boxes: RoomBox[], seats: number[][], standing: number[][]}} seats: where a seated passenger
 * sits; standing: where a standing passenger stands, in the door areas
 */
export function passengerRoom(length, kind, car, doorHalf = 0) {
  const { rear, front } = roomEnds(length, kind);
  const half = car.bodyWidth / 2 - 0.06;
  const { floor, sill, header, ceiling } = ROOM;
  /** @type {RoomBox[]} */
  const boxes = [];
  /** @param {Part} part @param {number[]} from @param {number[]} to */
  const add = (part, from, to) => boxes.push({ part, from, to });
  add('floor', [rear, floor - 0.04, -half], [front, floor, half]);
  add('ceiling', [rear, ceiling, -half], [front, ceiling + 0.04, half]);
  const doors = doorsOf(length, kind, car.frontDoorSetback);
  for (const s of [-1, 1]) {
    for (const [x0, x1] of wallStretches(rear, front, doors, doorHalf))
      add('wall', [x0, floor, s * half - 0.03], [x1, sill, s * half + 0.03]);
    add('wall', [rear, header, s * half - 0.03], [front, ceiling, s * half + 0.03]);
  }
  // no pillar in the cabs: their windscreen wraps round
  const windowsFrom = kind === 'back' ? rear + ROOM.cabLength + 0.3 : rear,
    windowsTo = kind === 'front' ? front - ROOM.cabLength - 0.3 : front;
  for (let x = windowsFrom; x + 0.1 <= windowsTo + 1e-9; x += ROOM.pillarPitch) {
    // none across a door opening
    if (doors.some((at) => x < at + doorHalf && x + 0.1 > at - doorHalf && doorHalf > 0)) continue;
    for (const s of [-1, 1]) add('pillar', [x, sill, s * half - 0.05], [x + 0.1, header, s * half + 0.05]);
  }
  if (kind === 'front') cabShell(add, front, -1, half);
  if (kind === 'back') cabShell(add, rear, 1, half);
  const gangway = gangwayHalfWidth(car);
  if (kind !== 'front') {
    portal(add, length - 0.05, length, gangway, half);
    bellowsLining(add, length, car.jointGap, gangway);
  }
  if (kind !== 'back') portal(add, 0, 0.05, gangway, half);
  /** @type {number[][]} */
  const seats = [];
  for (const x of seatRows(length, kind, car))
    for (const s of [-1, 1]) {
      const z0 = s * SEATS.aisle,
        z1 = s * (half - 0.05);
      add('seat', [x, floor, z0], [x + SEATS.depth, 0.8, z1]);
      add('seatBack', [x, 0.8, z0], [x + 0.08, 1.4, z1]);
      for (const share of [0.25, 0.75]) seats.push([x + 0.25, floor + 0.15, z0 + (z1 - z0) * share]);
    }
  const standing = doors.flatMap((door) =>
    STANDING.along.flatMap((along) => STANDING.across.map((across) => [door + along, floor, across])),
  );
  return { boxes, seats, standing };
}

/**
 * Shell of a cab at an end of the room: raised floor, thin corner pillars and the lintel of the
 * windscreen, the partition with its door between the cab and the passengers.
 * @param {(part: Part, from: number[], to: number[]) => void} add @param {number} end x of the cab end
 * @param {number} inward -1 when the room lies behind the end (front cab), 1 in front of it (back cab)
 * @param {number} half half-width of the room
 */
function cabShell(add, end, inward, half) {
  const { floor, sill, header, ceiling, cabFloor, cabLength } = ROOM;
  /** @param {number} a @param {number} b distances from the end */
  const along = (a, b) => [end + inward * a, end + inward * b].sort((u, v) => u - v);
  const [f0, f1] = along(0, cabLength);
  add('cabFloor', [f0, floor, -half], [f1, cabFloor, half]);
  const [c0, c1] = along(0, 0.1);
  for (const s of [-1, 1]) add('pillar', [c0, sill, s * (half - 0.06)], [c1, header, s * half]);
  const [l0, l1] = along(0, 0.06);
  add('pillar', [l0, header, -half], [l1, ceiling, half]);
  const [p0, p1] = along(cabLength, cabLength + 0.05);
  add('pillar', [p0, floor, -half], [p1, ceiling, -0.45]);
  add('pillar', [p0, floor, 0.45], [p1, ceiling, half]);
  add('pillar', [p0, 2.1, -0.45], [p1, ceiling, 0.45]);
}

/**
 * Portal of an open end of the room: the short walls between the room and the narrower passage of the
 * bellows.
 * @param {(part: Part, from: number[], to: number[]) => void} add @param {number} x0 @param {number} x1
 * @param {number} gangway half-width of the passage @param {number} half half-width of the room
 */
function portal(add, x0, x1, gangway, half) {
  for (const s of [-1, 1])
    add('pillar', [x0, ROOM.floor, s * gangway], [x1, ROOM.ceiling, s * (half + 0.03)]);
}

/**
 * Inside of the bellows in front of a module: floor, sides and roof of the passage, overlapping both
 * modules by 5 cm.
 * @param {(part: Part, from: number[], to: number[]) => void} add @param {number} length of the module
 * @param {number} gap between the modules @param {number} gangway half-width of the passage
 */
function bellowsLining(add, length, gap, gangway) {
  const x0 = length - 0.05,
    x1 = length + gap + 0.05;
  add('floor', [x0, ROOM.floor - 0.04, -gangway], [x1, ROOM.floor, gangway]);
  add('bellows', [x0, ROOM.ceiling, -gangway], [x1, ROOM.ceiling + 0.04, gangway]);
  for (const s of [-1, 1])
    add('bellows', [x0, ROOM.floor, s * gangway], [x1, ROOM.ceiling, s * (gangway + 0.04)]);
}
