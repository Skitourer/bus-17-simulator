// @ts-check
/**
 * What the vehicles do to the pedestrian (#205, ADR 0022): a bus, a tram or a car that drives onto the
 * walker pushes it out of its outline, to the nearest free side, instead of driving through it or trapping
 * it inside (the walker cannot step out of an outline it stands in, see `walk.js`). Pure.
 */

/**
 * The outline of a vehicle body: its middle, heading (rad) and half sizes (m).
 * @typedef {{x: number, y: number, h: number, halfLength: number, halfWidth: number}} Box
 */

/**
 * The walker pushed out of the boxes it overlaps (a disc of `radius`), `margin` m clear of them: to the
 * nearest side of the box where `free` lets it stand clear of the other boxes, else left where it is. `pushed` tells whether a box
 * touched it at all.
 * @param {number} x @param {number} y @param {number} radius @param {readonly Box[]} boxes
 * @param {number} margin @param {(x: number, y: number) => boolean} free
 * @returns {{x: number, y: number, pushed: boolean}}
 */
export function pushOut(x, y, radius, boxes, margin, free) {
  const box = boxes.find((b) => overlaps(b, x, y, radius));
  if (!box) return { x, y, pushed: false };
  // never into another vehicle standing next to it
  const out = outOf(box, x, y, radius + margin).find(
    (p) => free(p.x, p.y) && !boxes.some((b) => overlaps(b, p.x, p.y, radius)),
  );
  return { ...(out ?? { x, y }), pushed: true };
}

/**
 * Whether a disc of `radius` at (x, y) overlaps a box.
 * @param {Box} b @param {number} x @param {number} y @param {number} radius
 */
export function overlaps(b, x, y, radius) {
  const { along, across } = local(b, x, y);
  return Math.abs(along) < b.halfLength + radius && Math.abs(across) < b.halfWidth + radius;
}

/** @param {Box} b @param {number} x @param {number} y */
function local(b, x, y) {
  const dx = x - b.x,
    dy = y - b.y,
    c = Math.cos(b.h),
    s = Math.sin(b.h);
  return { along: dx * c + dy * s, across: -dx * s + dy * c };
}

/**
 * The places just out of a box, `clear` m from its sides, straight across from (x, y): nearest first.
 * @param {Box} b @param {number} x @param {number} y @param {number} clear
 */
function outOf(b, x, y, clear) {
  const { along, across } = local(b, x, y);
  const side = across >= 0 ? 1 : -1,
    end = along >= 0 ? 1 : -1;
  const spots = [
    { along, across: side * (b.halfWidth + clear) },
    { along, across: -side * (b.halfWidth + clear) },
    { along: end * (b.halfLength + clear), across },
    { along: -end * (b.halfLength + clear), across },
  ];
  const c = Math.cos(b.h),
    s = Math.sin(b.h);
  return spots
    .sort(
      (p, q) =>
        Math.hypot(p.along - along, p.across - across) - Math.hypot(q.along - along, q.across - across),
    )
    .map((p) => ({ x: b.x + p.along * c - p.across * s, y: b.y + p.along * s + p.across * c }));
}
