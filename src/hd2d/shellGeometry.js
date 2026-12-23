// @ts-check
/**
 * Shape of the halls under four crossing concrete vaults (#298), from the `shells` of
 * data/grenoble/landmarks.json: the Palais des Sports (1967). Each vault, an arm, has a level ridge from its
 * tip to the centre and falls as the square of the distance to it, down to the supports on both sides; two
 * neighbours meet along the line from their support to the centre. Pure geometry, metres.
 */
import { insideRings } from './ground.js';

/**
 * @typedef {object} ShellArm
 * @property {number} tip index of the corner under the ridge in the rim
 * @property {number[][]} rim edge of the roof [x, y] from one support to the next
 * @property {number} ridge top of the ridge above the ground
 * @property {number} inner the arm stops at this distance from the centre, under the middle (0: it runs to it)
 */
/**
 * @typedef {object} ShellData
 * @property {string} name @property {number[]} centre @property {number} foot top of the shell on its supports
 * @property {number} ridge of the middle @property {number} thickness of the shell
 * @property {number[]} walls distance from the rim to the facades, at their foot and at their top
 * @property {number} skirt height of the glazed ground floor
 * @property {number[]} pier block under a support: width, and length towards the centre
 * @property {ShellArm[]} arms
 */
/**
 * @typedef {object} HalfArm one side of an arm, sampled from the ridge to the support
 * @property {number[]} outer points of the rim [x, y, z] @property {number[]} inner points towards the centre
 */

/** @param {number[]} a @param {number[]} b @param {number} t */
const between = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

/**
 * Height of a vault at a share of the way from its ridge (0) to its support (1).
 * @param {number} ridge @param {number} foot @param {number} share
 */
export function vaultHeight(ridge, foot, share) {
  return ridge - (ridge - foot) * share * share;
}

/**
 * The frame of an arm: its axis from the tip to the centre, and the place of a point along and across it.
 * @param {ShellData} shell @param {ShellArm} arm
 */
function frameOf(shell, arm) {
  const tip = arm.rim[arm.tip];
  const length = Math.hypot(shell.centre[0] - tip[0], shell.centre[1] - tip[1]);
  const axis = [(shell.centre[0] - tip[0]) / length, (shell.centre[1] - tip[1]) / length];
  return {
    tip,
    length,
    /** [along, across] of a point @param {number[]} p */
    local: ([x, y]) => [
      (x - tip[0]) * axis[0] + (y - tip[1]) * axis[1],
      (y - tip[1]) * axis[0] - (x - tip[0]) * axis[1],
    ],
    /** the point at [along, across] @param {number} a @param {number} c */
    point: (a, c) => [tip[0] + axis[0] * a - axis[1] * c, tip[1] + axis[1] * a + axis[0] * c],
  };
}

/** The two sides of the rim of an arm, each from the tip to its support. @param {ShellArm} arm */
function sidesOf(arm) {
  return [arm.rim.slice(0, arm.tip + 1).reverse(), arm.rim.slice(arm.tip)];
}

/**
 * The point of a side of the rim at a distance across the ridge, the side going away from it.
 * @param {number[][]} side @param {(p: number[]) => number[]} local @param {number} across unsigned
 */
function rimAt(side, local, across) {
  let from = Math.abs(local(side[0])[1]);
  for (let k = 1; k < side.length; k++) {
    const to = Math.abs(local(side[k])[1]);
    if (across <= to || k === side.length - 1)
      return between(side[k - 1], side[k], to > from ? Math.min(1, (across - from) / (to - from)) : 1);
    from = to;
  }
  return side[0];
}

/**
 * The surfaces of the roof, one strip per side of an arm: rows of [outer, inner] points [x, y, z] from the
 * ridge to the support. An arm that stops before the centre is followed by the piece of the middle over it,
 * and by the step between both (`gaps`: rows of [low, high] points, up to the underside of the middle).
 * @param {ShellData} shell @param {number} steps from a ridge to a support
 * @returns {{strips: number[][][][], gaps: number[][][][], rims: number[][][]}} `rims`: the free edges, on
 * the top of the shell
 */
export function shellSurfaces(shell, steps) {
  /** @type {number[][][][]} */ const strips = [];
  /** @type {number[][][][]} */ const gaps = [];
  /** @type {number[][][]} */ const rims = [];
  for (const arm of shell.arms) {
    const { length, local, point } = frameOf(shell, arm);
    const stop = arm.inner ? point(length - arm.inner, 0) : shell.centre;
    for (const side of sidesOf(arm)) {
      const support = side[side.length - 1];
      const reach = Math.abs(local(support)[1]);
      /** @type {number[][][]} */ const strip = [];
      /** @type {number[][][]} */ const middle = [];
      /** @type {number[][][]} */ const gap = [];
      for (let k = 0; k <= steps; k++) {
        const share = k / steps;
        const z = vaultHeight(arm.ridge, shell.foot, share);
        const inner = between(stop, support, share);
        strip.push([
          [...rimAt(side, local, share * reach), z],
          [...inner, z],
        ]);
        if (!arm.inner) continue;
        const high = vaultHeight(shell.ridge, shell.foot, share);
        middle.push([
          [...inner, high],
          [...between(shell.centre, support, share), high],
        ]);
        gap.push([
          [...inner, z],
          [...inner, Math.max(z, high - shell.thickness)],
        ]);
      }
      strips.push(strip);
      rims.push(strip.map(([outer]) => outer));
      if (!arm.inner) continue;
      strips.push(middle);
      gaps.push(gap);
      rims.push(middle.map(([outer]) => outer));
    }
  }
  return { strips, gaps, rims };
}

/**
 * The facades, one per side of an arm, from under its tip to the line of the support: rows of [foot, top]
 * points [x, y, z]. They are parallel to the rim beside the tip, and lean out up to the underside of the roof.
 * @param {ShellData} shell @param {number} steps
 * @returns {number[][][][]}
 */
export function shellFacades(shell, steps) {
  return shell.arms.flatMap((arm) => {
    const { length, local, point } = frameOf(shell, arm);
    return sidesOf(arm).map((side) => {
      const [along, across] = local(side[side.length - 1]);
      const reach = Math.abs(across),
        sign = Math.sign(across);
      const first = local(side[1]);
      const slope = first[0] / Math.abs(first[1]);
      // the line at `inset` from the rim, from the ridge until it meets the line from the support to the centre
      const lines = shell.walls.map((inset) => {
        const start = inset * Math.hypot(1, slope);
        return { start, end: (length - start) / (slope + (length - along) / reach) };
      });
      return Array.from({ length: steps + 1 }, (_, k) => {
        const [foot, top] = lines.map(({ start, end }) => {
          const c = (end * k) / steps;
          return { at: point(start + slope * c, sign * c), share: c / reach };
        });
        return [
          [...foot.at, 0],
          [...top.at, vaultHeight(arm.ridge, shell.foot, top.share) - shell.thickness],
        ];
      });
    });
  });
}

/**
 * The blocks under the supports, four corners each.
 * @param {ShellData} shell @returns {number[][][]}
 */
export function shellPiers(shell) {
  const [width, length] = shell.pier;
  return shell.arms.map((arm) => {
    const [x, y] = arm.rim[0];
    const d = Math.hypot(shell.centre[0] - x, shell.centre[1] - y);
    const ax = (shell.centre[0] - x) / d,
      ay = (shell.centre[1] - y) / d;
    return [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].map(([a, c]) => [
      x + (ax * a * length - ay * c * width) / 2,
      y + (ay * a * length + ax * c * width) / 2,
    ]);
  });
}

/**
 * What stands on the ground: the ring of the facades and the blocks under the supports.
 * @param {ShellData} shell @returns {number[][][]}
 */
export function shellFootprint(shell) {
  const ring = shellFacades(shell, 1).flatMap(([corner, end], k) =>
    // the first side of an arm runs from its tip back to the support before it
    k % 2 ? [end[0]] : [corner[0]],
  );
  return [ring.map(([x, y]) => [x, y]), ...shellPiers(shell)];
}

/**
 * Whether a point lies under a shell roof (its building of the data is then left out).
 * @param {ShellData[]} shells @param {number} x @param {number} y
 */
export function insideShell(shells, x, y) {
  return shells.some((s) => insideRings([s.arms.flatMap((arm) => arm.rim.flat())], x, y));
}
