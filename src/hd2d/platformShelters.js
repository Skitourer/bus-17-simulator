// @ts-check
/**
 * Where the shelters of the tram platforms stand (#187): on the platform, against its edge away from the
 * track (both tracks: in its middle), clear of the overhead-line poles. Pure logic; src/hd2d/world.js draws
 * them like the bus shelters.
 */

/**
 * @typedef {object} ShelterRules
 * @property {number} shelterLength along the platform (m) @property {number} shelterDepth across it (m)
 * @property {number} shelterMinWidth narrower platforms get none (m)
 * @property {number} shelterLongPlatform longer platforms get two (m)
 * @property {number} shelterBackSetback back wall to the far edge of the platform (m)
 * @property {number} shelterPoleClearance poles kept this far from the shelter (m)
 * @property {number} shelterTrackSearch tracks farther than this from the platform edge are not its own (m)
 */

/**
 * A shelter: middle of its roof (m), and the heading of its length; its back wall is on its right (+Z of
 * the bus shelters, the side away from the track).
 * @typedef {{x: number, y: number, heading: number}} ShelterPlace
 */

/**
 * The rectangle of least area around a ring, along one of its edges.
 * @param {number[][]} ring [x, y] points, not closed
 * @returns {{cx: number, cy: number, ux: number, uy: number, length: number, width: number}}
 * centre, unit axis along the length, length and width (m)
 */
export function platformBox(ring) {
  let best = { cx: 0, cy: 0, ux: 1, uy: 0, length: 0, width: 0 };
  let bestArea = Infinity;
  for (let k = 0; k < ring.length; k++) {
    const [ax, ay] = ring[k];
    const [bx, by] = ring[(k + 1) % ring.length];
    const L = Math.hypot(bx - ax, by - ay);
    if (L < 1e-6) continue;
    const ux = (bx - ax) / L,
      uy = (by - ay) / L;
    let a0 = Infinity,
      a1 = -Infinity,
      c0 = Infinity,
      c1 = -Infinity;
    for (const [x, y] of ring) {
      const along = x * ux + y * uy,
        across = -x * uy + y * ux;
      a0 = Math.min(a0, along);
      a1 = Math.max(a1, along);
      c0 = Math.min(c0, across);
      c1 = Math.max(c1, across);
    }
    const area = (a1 - a0) * (c1 - c0);
    if (area >= bestArea) continue;
    bestArea = area;
    const a = (a0 + a1) / 2,
      c = (c0 + c1) / 2;
    const [length, width, vx, vy] =
      a1 - a0 >= c1 - c0 ? [a1 - a0, c1 - c0, ux, uy] : [c1 - c0, a1 - a0, -uy, ux];
    best = { cx: a * ux - c * uy, cy: a * uy + c * ux, ux: vx, uy: vy, length, width };
  }
  return best;
}

/** @param {number} x @param {number} y @param {number[][]} ring */
function inside(x, y, ring) {
  let odd = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i],
      [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) odd = !odd;
  }
  return odd;
}

/** Distance from a point to a segment. @param {number} px @param {number} py @param {number[]} a @param {number[]} b */
function toSegment(px, py, [ax, ay], [bx, by]) {
  const dx = bx - ax,
    dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}

/**
 * The shelters of one platform.
 * @param {number[][]} ring outline of the platform, [x, y] (m), closed or not
 * @param {number[][][]} rails track axes nearby, [x, y] polylines (m)
 * @param {number[][]} poles overhead-line poles nearby, [x, y] (m)
 * @param {ShelterRules} p
 * @returns {ShelterPlace[]}
 */
export function platformShelters(ring, rails, poles, p) {
  const last = ring[ring.length - 1];
  const open = ring.length > 1 && last[0] === ring[0][0] && last[1] === ring[0][1] ? ring.slice(0, -1) : ring;
  if (open.length < 3) return [];
  const box = platformBox(open);
  if (box.width < p.shelterMinWidth || box.length < p.shelterLength) return [];
  // across axis: left of the length
  const nx = -box.uy,
    ny = box.ux;
  // which sides the tracks run along: offset across of the nearest point of each nearby track
  const sides = new Set();
  for (const line of rails)
    for (let k = 0; k + 1 < line.length; k++) {
      const [ax, ay] = line[k],
        [bx, by] = line[k + 1];
      const mx = (ax + bx) / 2,
        my = (ay + by) / 2;
      const across = (mx - box.cx) * nx + (my - box.cy) * ny;
      const along = (mx - box.cx) * box.ux + (my - box.cy) * box.uy;
      if (Math.abs(along) > box.length / 2 + p.shelterTrackSearch) continue;
      if (Math.abs(across) - box.width / 2 > p.shelterTrackSearch) continue;
      sides.add(Math.sign(across));
    }
  // back wall away from the single track, or in the middle between two tracks (island platform)
  const island = sides.has(1) && sides.has(-1);
  const away = island || sides.size === 0 ? -1 : -[...sides][0];
  const offset = island ? 0 : (box.width / 2 - p.shelterBackSetback - p.shelterDepth / 2) * away;
  // heading such that the right of the shelter (-left normal) points `away`
  const hx = away < 0 ? box.ux : -box.ux,
    hy = away < 0 ? box.uy : -box.uy;
  const heading = Math.atan2(hy, hx);
  const count = island || box.length > p.shelterLongPlatform ? 2 : 1;
  const spots = count === 2 ? [-box.length / 4, box.length / 4] : [0];
  /** @type {ShelterPlace[]} */
  const out = [];
  for (const spot of spots) {
    const place = fit(box, nx, ny, offset, spot, open, poles, p);
    if (place) out.push({ ...place, heading });
  }
  return out;
}

/**
 * A shelter at `spot` along the platform, moved along it by up to its own length to stay clear of the poles
 * and inside the outline; null when it finds no room.
 * @param {ReturnType<typeof platformBox>} box @param {number} nx @param {number} ny @param {number} offset
 * @param {number} spot @param {number[][]} ring @param {number[][]} poles @param {ShelterRules} p
 */
function fit(box, nx, ny, offset, spot, ring, poles, p) {
  const halfLength = p.shelterLength / 2,
    halfDepth = p.shelterDepth / 2;
  for (const shift of [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5]) {
    const along = spot + shift;
    if (Math.abs(along) + halfLength > box.length / 2) continue;
    const x = box.cx + box.ux * along + nx * offset,
      y = box.cy + box.uy * along + ny * offset;
    /** @type {number[][]} */
    const corners = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].map(([a, c]) => [
      x + box.ux * a * halfLength + nx * c * halfDepth,
      y + box.uy * a * halfLength + ny * c * halfDepth,
    ]);
    if (!corners.every(([cx, cy]) => inside(cx, cy, ring))) continue;
    const clear = poles.every(([px, py]) => {
      if (inside(px, py, corners)) return false;
      return corners.every((c, k) => toSegment(px, py, c, corners[(k + 1) % 4]) >= p.shelterPoleClearance);
    });
    if (clear) return { x, y };
  }
  return null;
}
