// @ts-check
/**
 * Where the names and line badges of the stops go on the map (#205): beside each stop, on the side of its
 * pole, else on another side, and only those that do not cover one already placed. Pure logic, in CSS pixels.
 */

/**
 * @typedef {object} StopLabel
 * @property {number} index of the stop in the list @property {number} x @property {number} y top left corner
 */

/** @typedef {{x: number, y: number, w: number, h: number}} Box */

/** @param {Box} a @param {Box} b */
function overlap(a, b) {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

/**
 * The labels that fit, the first stops first.
 * @param {readonly {x: number, y: number, h: number, w: number, tall: number}[]} stops on the screen, with
 * the heading of their vehicles (math angle) and the size of their label
 * @param {number} gap between a stop and its label
 * @returns {StopLabel[]}
 */
export function placeLabels(stops, gap) {
  /** no label over the mark of another stop @type {Box[]} */
  const marks = stops.map(({ x, y }) => ({ x: x - gap / 2, y: y - gap / 2, w: gap, h: gap }));
  /** @type {Box[]} */
  const taken = [];
  /** @type {StopLabel[]} */
  const out = [];
  stops.forEach((stop, index) => {
    // the pole is on the right of the way the vehicles go: north is up on the screen
    const rightX = Math.sin(stop.h),
      rightY = Math.cos(stop.h);
    const middle = { x: stop.x - stop.w / 2, y: stop.y - stop.tall / 2, w: stop.w, h: stop.tall };
    const right = { ...middle, x: stop.x + gap },
      left = { ...middle, x: stop.x - gap - stop.w },
      below = { ...middle, y: stop.y + gap },
      above = { ...middle, y: stop.y - gap - stop.tall };
    const across = rightX > 0 ? [right, left] : [left, right],
      upright = rightY > 0 ? [below, above] : [above, below];
    const sides =
      Math.abs(rightX) > Math.SQRT1_2
        ? [across[0], ...upright, across[1]]
        : [upright[0], ...across, upright[1]];
    const box = sides.find(
      (side) =>
        !taken.some((other) => overlap(other, side)) &&
        !marks.some((mark, k) => k !== index && overlap(mark, side)),
    );
    if (!box) return;
    taken.push(box);
    out.push({ index, x: box.x, y: box.y });
  });
  return out;
}
