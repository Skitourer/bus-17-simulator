// @ts-check
/**
 * The pixel-art cyclists: a rider pedalling on a bike, seen from the 8 sides of the people and drawn by the
 * same code (`walkerSprite.js`). Most ride the yellow rental bikes of the Grenoble area, of the recent and of
 * the older model, without their brand; the others their own bike. No image file. Pure: the sheet is made in
 * `people.js`.
 */
import { drawLimbs, headOf } from './walkerSprite.js';

/** @typedef {import('./walkerSprite.js').Vector} Vector */
/** @typedef {import('./walkerSprite.js').Limb} Limb */
/** @typedef {import('./walkerSprite.js').Paint} Paint */
/** @typedef {'rental' | 'oldRental' | 'city' | 'road' | 'cargo'} Model */
/**
 * A cyclist: the bike and what it carries, what changes the outline of the rider, and the colours that are not
 * those of its clothes.
 * @typedef {{model: Model, basket?: boolean, childSeat?: boolean, helmet?: boolean, pack?: boolean,
 *   longHair?: boolean, beard?: boolean, hair?: 'bob' | 'bun' | 'afro',
 *   colours?: Partial<Record<import('./walkerSprite.js').FixedPaint, string>>}} Cyclist
 */

/** One picture, in pixels, at the scale of the people; the near wheel shows below the middle of the bike. */
export const BIKE_PICTURE = { width: 64, height: 66, foot: 10 };
/** Pictures of one turn of the pedals, and length of the cranks (px). */
export const PEDALS = { frames: 8, reach: 4.4 };

/** Mudguards of the older rental bikes. */
const GREY = '#aeb4bc';
/** Everybody on a bike: two thirds on rental ones. @type {Cyclist[]} */
export const CYCLISTS = [
  { model: 'rental' },
  { model: 'city', basket: true, longHair: true, colours: { frame: '#2f7f8f' } },
  { model: 'oldRental', helmet: true, pack: true, colours: { guard: GREY } },
  { model: 'rental', hair: 'afro' },
  { model: 'rental', childSeat: true, hair: 'bun', colours: { child: '#c0303a' } },
  { model: 'cargo', helmet: true, beard: true, colours: { frame: '#2b4a6b', helmet: '#c0262e' } },
  { model: 'rental', basket: true, helmet: true, longHair: true, colours: { helmet: '#2f57a8' } },
  { model: 'oldRental', hair: 'bob', colours: { guard: GREY } },
  { model: 'road', helmet: true, colours: { frame: '#d8dde2', helmet: '#26282e' } },
  { model: 'rental', pack: true, longHair: true, colours: { pack: '#c0262e' } },
  { model: 'oldRental', basket: true, beard: true, colours: { guard: GREY } },
  { model: 'city', pack: true, hair: 'bob', colours: { frame: '#a8322c', pack: '#2f7f8f' } },
];

/** Radius of the wheels, and their distance from the middle of the bike (px): 0.68 m wheels 1.04 m apart. */
const WHEEL = { radius: 9.2, away: 14.2 };
/** The two wheels of a cargo bike, longer, the front one small. */
const CARGO = { front: 24.2, frontRadius: 6.8, rear: -16.2 };
/** Joints of the frame, forward and up from the ground (px): crank, top of the seat tube, steering tube. */
const CRANK = /** @type {Vector} */ ([-2.2, 0, 8.2]);
const SEAT = /** @type {Vector} */ ([-7.2, 0, 17.5]);
const STEERING = /** @type {Vector} */ ([9.2, 0, 23]);
/** The rider: hips on the saddle, height of the shoulders above them, lengths of the limbs (px). */
const RIDER = { hip: [-8.6, 23.2], chest: 13, thigh: 10.5, shin: 9.8, upperArm: 7.6, forearm: 7.4 };
/** How far the trunk leans forward (rad), and where the hands are: forward, aside, up (px). */
const POSTURE = {
  upright: { lean: 0.2, hands: [6, 6.8, 29.6] },
  sporty: { lean: 0.72, hands: [12.6, 4.6, 26.4] },
};
const SIDES = [1, -1];

/** A thin part of the bike. @param {Vector} from @param {Vector} to @param {number} radius @param {Paint} paint @returns {Limb} */
const tube = (from, to, radius, paint) => ({ from, to, radius, paint, thin: true });
/** A part of a body, or anything with a dark line round it. @param {Vector} from @param {Vector} to @param {number} radius @param {Limb['paint']} paint @returns {Limb} */
const limb = (from, to, radius, paint) => ({ from, to, radius, paint });
/** The same joint, `y` px to the left. @param {Vector} joint @param {number} y @returns {Vector} */
const aside = ([x, , z], y) => [x, y, z];
/** @param {number} x @param {number} z @param {number} radius @param {number} angle from ahead, upwards @param {number} [y] @returns {Vector} */
const around = (x, z, radius, angle, y = 0) => [
  x + Math.cos(angle) * radius,
  y,
  z + Math.sin(angle) * radius,
];

/** An arc of tubes. @param {number} x @param {number} z centre @param {number} radius @param {[number, number]} angles @param {number} steps @param {number} width @param {Paint} paint */
const arc = (x, z, radius, [start, end], steps, width, paint) =>
  Array.from({ length: steps }, (_, k) => {
    const at = (/** @type {number} */ i) => around(x, z, radius, start + ((end - start) * i) / steps);
    return tube(at(k), at(k + 1), width, paint);
  });

/** Flat bars one above the other. @param {Vector} from @param {Vector} to @param {number} top @param {number} step @param {number} radius @param {Paint} paint */
function panel(from, to, top, step, radius, paint) {
  /** @type {Limb[]} */
  const bars = [];
  for (let up = 0; from[2] + up <= top; up += step)
    bars.push(tube([from[0], from[1], from[2] + up], [to[0], to[1], to[2] + up], radius, paint));
  return bars;
}

/** A box open at the top. @param {[number, number]} along @param {number} side half its width @param {[number, number]} heights @param {number} step @param {number} radius @param {Paint} paint */
const openBox = ([back, front], side, [low, top], step, radius, paint) => [
  ...SIDES.flatMap((s) => panel([back, s * side, low], [front, s * side, low], top, step, radius, paint)),
  ...[back, front].flatMap((x) => panel([x, -side, low], [x, side, low], top, step, radius, paint)),
];

/** A wheel on the ground, its spokes turned with the pedals. @param {number} x @param {number} radius @param {number} phase */
function wheel(x, radius, phase) {
  const round = /** @type {[number, number]} */ ([0, 2 * Math.PI]);
  return [
    ...arc(x, radius, radius - 0.8, round, 28, 0.95, 'tyre'),
    ...arc(x, radius, radius - 1.9, round, 28, 0.5, 'rim'),
    // two crossed diameters: half a turn brings the same picture back
    ...[0, 0.5].map((quarter) => {
      const angle = (quarter - phase) * Math.PI;
      return tube(
        around(x, radius, radius - 2, angle),
        around(x, radius, radius - 2, angle + Math.PI),
        0.42,
        'spoke',
      );
    }),
    tube([x, -1, radius], [x, 1, radius], 1.3, 'metal'),
  ];
}

/** The frame of a bike other than a cargo bike. @param {Model} model @returns {Limb[]} */
function frame(model) {
  const high = model === 'road' || model === 'city';
  const width = high ? 1.15 : 1.7;
  // the rental bikes have one low tube, easy to step over
  const main = high
    ? [tube([-6.6, 0, 18.5], [9.4, 0, 21], width, 'frame'), tube(CRANK, [10.4, 0, 18.5], width, 'frame')]
    : [
        tube(CRANK, [4, 0, 11.5], width, 'frame'),
        tube([4, 0, 11.5], [8.6, 0, 18.5], width + 0.2, 'frame'),
        tube([8.6, 0, 18.5], [9.4, 0, 22], width + 0.2, 'frame'),
        tube([-5.2, 0, 13.5], [2, 0, 10.6], 1, 'frame'),
      ];
  return [
    ...main,
    tube(CRANK, SEAT, width, 'frame'),
    ...[1.3, -1.3].flatMap((y) => [
      tube(aside(CRANK, y), [-WHEEL.away, y, WHEEL.radius], 0.85, 'frame'),
      tube([-6.8, y, 16.5], [-WHEEL.away, y, WHEEL.radius], 0.75, 'frame'),
      tube([10.2, y, 19.5], [WHEEL.away, y, WHEEL.radius], 0.9, 'frame'),
    ]),
  ];
}

/** The frame of a cargo bike, with a child in the box before the rider. @returns {Limb[]} */
function cargoFrame() {
  const rear = /** @type {Vector} */ ([CARGO.rear, 0, WHEEL.radius]);
  return [
    tube(rear, CRANK, 1, 'frame'),
    tube(rear, SEAT, 1, 'frame'),
    tube(CRANK, SEAT, 1.3, 'frame'),
    tube(CRANK, [6, 0, 6], 1.5, 'frame'),
    tube([6, 0, 6], [19, 0, 6], 1.5, 'frame'),
    tube([19, 0, 6], [22, 0, 13], 1.3, 'frame'),
    tube([22, 0, 13], [CARGO.front, 0, CARGO.frontRadius], 1, 'frame'),
    tube([5, 0, 6.5], [6.4, 0, 24], 1.2, 'frame'),
    tube(SEAT, [5.8, 0, 17], 1.2, 'frame'),
    ...openBox([8.2, 20.8], 4.5, [9, 16], 1.7, 1.1, 'box'),
    limb([14, 0, 17], [14, 0, 19.5], 3.2, 'child'),
    limb([14, 0, 24.5], [14, 0, 25], 3.6, childHead),
  ];
}

/** Saddle, handlebar and its stem. @param {Model} model @returns {Limb[]} */
function controls(model) {
  const seatPost = tube(SEAT, [-7.9, 0, 20], 0.9, 'metal');
  if (model === 'road')
    return [
      seatPost,
      tube([-11, 0, 20.8], [-6, 0, 21], 1.1, 'black'),
      tube(STEERING, [10.5, 0, 25], 0.9, 'metal'),
      ...SIDES.flatMap((s) => [
        tube([10.5, 0, 25], [11, s * 4.6, 25.2], 0.85, 'metal'),
        tube([11, s * 4.6, 25.2], [14, s * 4.6, 24.2], 1, 'black'),
        tube([14, s * 4.6, 24.2], [12.6, s * 4.6, 21.6], 0.9, 'black'),
      ]),
    ];
  return [
    seatPost,
    tube([-11, 0, 20.8], [-6, 0, 21], 1.7, 'black'),
    tube(model === 'cargo' ? [6.4, 0, 24] : STEERING, [8.4, 0, 27.5], 0.9, 'metal'),
    ...SIDES.flatMap((s) => [
      tube([8.4, 0, 27.5], [8.6, s * 6, 28.6], 0.85, 'metal'),
      tube([8.6, s * 6, 28.6], [5, s * 7, 28.2], 1, 'black'),
    ]),
  ];
}

/** The luggage rack of a rental bike, and the plates that tell its two models apart. @param {boolean} old @returns {Limb[]} */
function rentalParts(old) {
  const rack = [
    ...[2.2, -2.2].flatMap((y) => [
      tube([-9.5, y, 19.6], [-22, y, 19.6], 0.75, 'black'),
      tube([-19, y, 19.6], [-WHEEL.away, y, WHEEL.radius], 0.55, 'black'),
    ]),
    tube([-22, -2.2, 19.6], [-22, 2.2, 19.6], 0.75, 'black'),
  ];
  if (!old)
    return [
      ...rack,
      ...SIDES.flatMap((s) => panel([-20.5, s * 2.7, 13], [-13, s * 2.7, 13], 18.6, 1.4, 0.9, 'black')),
    ];
  // yellow plates over the wheels, on the side of the rider
  const plate = (/** @type {number} */ x, /** @type {number} */ start, /** @type {number} */ y) =>
    Array.from({ length: 7 }, (_, k) => {
      const angle = start + k * 0.19;
      const at = (/** @type {number} */ radius) => around(x, WHEEL.radius, radius, angle, y);
      return tube(at(2.7), at(8.1), 1.1, 'frame');
    });
  return [
    ...rack,
    ...[1.7, -1.7].flatMap((y) => [...plate(WHEEL.away, 1.75, y), ...plate(-WHEEL.away, 0.75, y)]),
  ];
}

/**
 * A bike facing forward, on the ground.
 * @param {Model} model @param {number} phase turn of the pedals, 0 to 1 @returns {Limb[]}
 */
function bike(model, phase) {
  const cargo = model === 'cargo';
  const front = cargo ? CARGO.front : WHEEL.away,
    rear = cargo ? CARGO.rear : -WHEEL.away,
    frontRadius = cargo ? CARGO.frontRadius : WHEEL.radius;
  const parts = [
    ...wheel(rear, WHEEL.radius, phase),
    ...wheel(front, frontRadius, phase),
    ...(cargo ? cargoFrame() : frame(model)),
    ...controls(model),
  ];
  if (model === 'rental' || model === 'oldRental') parts.push(...rentalParts(model === 'oldRental'));
  // a road bike has neither mudguards nor lamps
  if (model === 'road') return parts;
  const lamp = /** @type {Vector} */ ([front - 2.2, 0, frontRadius + (cargo ? 8.5 : 12)]);
  const rearLamp = /** @type {Vector} */ ([rear - 8, 0, WHEEL.radius + 9]);
  parts.push(
    ...arc(rear, WHEEL.radius, WHEEL.radius + 1, [0.35, 2.7], 10, 1.15, 'guard'),
    ...arc(front, frontRadius, frontRadius + 1, [0.75, 2.5], 10, 1.15, 'guard'),
    tube(lamp, lamp, 1.5, 'lamp'),
    tube(rearLamp, rearLamp, 1.3, 'rearLamp'),
  );
  return parts;
}

/** A child in its seat, over the rear wheel. @returns {Limb[]} */
const childSeat = () => [
  limb([-16, 0, 21.5], [-17.5, 0, 28], 3.2, 'black'),
  limb([-14.5, 0, 23.5], [-15, 0, 28], 2.8, 'child'),
  limb([-14.6, 0, 33], [-14.6, 0, 33.6], 3.6, childHead),
  ...SIDES.map((s) => limb([-13, s * 2.4, 23], [-10.5, s * 3.6, 18.5], 1.4, 'legs')),
];

/** A small head under a helmet. @param {Vector} at @returns {Paint} */
function childHead([x, y, z]) {
  if (z > 0.2) return 'helmet';
  if (x > 1.6 && z > -1.4 && Math.abs(y) > 0.6 && Math.abs(y) < 1.8) return 'eyes';
  return x < 0 ? 'hair' : 'skin';
}

/**
 * The joint between two bones, such as a knee, in the plane of the bike.
 * @param {Vector} from @param {Vector} to @param {number} first @param {number} second lengths of the bones
 * @param {number} side 1 to bend forward when `to` is below, -1 backwards @returns {Vector}
 */
export function bend(from, to, first, second, side) {
  const dx = to[0] - from[0],
    dz = to[2] - from[2];
  const distance = Math.min(Math.hypot(dx, dz), first + second);
  const along = (first * first - second * second + distance * distance) / (2 * distance);
  const off = Math.sqrt(Math.max(0, first * first - along * along)) * side;
  const ux = dx / distance,
    uz = dz / distance;
  return [from[0] + ux * along - uz * off, (from[1] + to[1]) / 2, from[2] + uz * along + ux * off];
}

/** The leg of a side and its pedal. @param {number} side @param {number} phase @returns {Limb[]} */
function leg(side, phase) {
  const angle = -phase * 2 * Math.PI + (side > 0 ? 0 : Math.PI);
  const [x, , z] = around(CRANK[0], CRANK[2], PEDALS.reach, angle);
  const hip = /** @type {Vector} */ ([RIDER.hip[0] + 0.4, side * 2.7, RIDER.hip[1]]),
    ankle = /** @type {Vector} */ ([x - 1.6, side * 3.3, z + 3.4]);
  const knee = bend(hip, ankle, RIDER.thigh, RIDER.shin, 1);
  return [
    tube(aside(CRANK, side * 2), [x, side * 2.2, z], 0.8, 'metal'),
    limb(hip, knee, 2.7, 'legs'),
    limb(knee, ankle, 2.1, 'legs'),
    limb([x - 1.8, side * 3.4, z + 1.6], [x + 2, side * 3.4, z + 1.4], 1.9, 'shoes'),
  ];
}

/** The head, its hair and its helmet. @param {Cyclist} cyclist @param {Vector} neck @returns {Limb[]} */
function headParts(cyclist, neck) {
  /** @param {number} x @param {number} y @param {number} z @returns {Vector} */
  const at = (x, y, z) => [neck[0] + x, y, neck[2] + z];
  const parts = [
    limb(at(0, 0, 0), at(0.8, 0, 3), 1.8, 'skin'),
    limb(at(0.9, 0, 6.8), at(0.9, 0, 8), 4.6, headOf({ beard: cyclist.beard })),
  ];
  if (cyclist.longHair || cyclist.hair === 'bob')
    for (const s of SIDES)
      parts.push(limb(at(-2, s * 2.4, 6), at(-3.2, s * 2.8, cyclist.longHair ? 0.3 : 3.5), 2.3, 'hair'));
  if (cyclist.hair === 'bun') parts.push(limb(at(-3.8, 0, 11), at(-3.8, 0, 11), 2.1, 'hair'));
  if (cyclist.hair === 'afro') parts.push(limb(at(-1.6, 0, 7.8), at(-1.6, 0, 9.2), 5.6, 'hair'));
  if (cyclist.helmet)
    parts.push(
      limb(at(-1.4, 0, 10.6), at(1.8, 0, 10.6), 4.1, 'helmet'),
      limb(at(0.3, -1.4, 10.4), at(0.3, 1.4, 10.4), 4.1, 'helmet'),
    );
  return parts;
}

/** The rider, its hands on the handlebar. @param {Cyclist} cyclist @param {number} phase @returns {Limb[]} */
function rider(cyclist, phase) {
  const sporty = cyclist.model === 'road';
  const { lean, hands } = POSTURE[sporty ? 'sporty' : 'upright'];
  const { chest } = RIDER;
  /** A point of the trunk, `x` px before the back and `z` px above the hips. @param {number} x @param {number} y @param {number} z @returns {Vector} */
  const trunk = (x, y, z) => [
    RIDER.hip[0] + x * Math.cos(lean) + z * Math.sin(lean),
    y,
    RIDER.hip[1] + z * Math.cos(lean) - x * Math.sin(lean),
  ];
  const parts = SIDES.flatMap((s) => {
    const shoulder = trunk(0, s * 5.8, chest - 0.7),
      hand = /** @type {Vector} */ ([hands[0], s * hands[1], hands[2]]);
    const elbow = aside(bend(shoulder, hand, RIDER.upperArm, RIDER.forearm, -1), s * 7);
    return [
      ...leg(s, phase),
      limb(shoulder, elbow, 1.9, 'top'),
      limb(elbow, hand, 1.6, 'top'),
      limb(hand, hand, 1.8, 'skin'),
      limb(trunk(0, s * 2.2, 1.5), trunk(0, s * 3, chest - 2), 3.1, 'top'),
      ...(cyclist.pack ? [limb(trunk(-5, s * 1.8, 4), trunk(-4.6, s * 1.8, chest - 1.5), 2.5, 'pack')] : []),
    ];
  });
  const [x, , z] = trunk(0, 0, chest);
  // bent over the handlebar, the head is held ahead of the shoulders
  const neck = /** @type {Vector} */ (sporty ? [x + 2, 0, z - 1] : [x, 0, z]);
  return [
    ...parts,
    limb(trunk(0, -2.2, 0), trunk(0, 2.2, 0), 3, 'legs'),
    limb(trunk(0, -4, chest - 0.8), trunk(0, 4, chest - 0.8), 2.2, 'top'),
    ...headParts(cyclist, neck),
  ];
}

/**
 * A cyclist and its bike, facing forward, the wheels on the ground.
 * @param {Cyclist} cyclist @param {number} phase turn of the pedals, 0 to 1 @returns {Limb[]}
 */
export const cyclistLimbs = (cyclist, phase) => [
  ...bike(cyclist.model, phase),
  ...(cyclist.basket ? openBox([12, 18], 3.4, [22, 27], 1.5, 0.9, 'black') : []),
  ...(cyclist.childSeat ? childSeat() : []),
  ...rider(cyclist, phase),
];

/**
 * The shape of a cyclist, to be coloured by `paintShape`.
 * @param {Cyclist} cyclist @param {number} phase turn of the pedals, 0 to 1 @param {number} view 0 to VIEWS - 1
 */
export const drawCyclist = (cyclist, phase, view) =>
  drawLimbs(cyclistLimbs(cyclist, phase), view, BIKE_PICTURE);
