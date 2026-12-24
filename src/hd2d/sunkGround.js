// @ts-check
/**
 * Ground sunk under the terraces (#150): a 5 m ground triangle beside a road held level can rise above it,
 * and the grass came out through the asphalt. Such a triangle is cut into smaller ones that pass below.
 */

/**
 * A ground triangle of a tile cut finer and sunk under the terraces, null when it stays below them. Its
 * sides are cut at the same places as those of its neighbours, which sink at the same points: no gap opens beyond the lift of the road.
 * @param {import('./ground.js').Ground} ground
 * @param {string} key of the tile, "i_j" @param {number} cell row by row from the south-west
 * @param {boolean} southEast the triangle south-east of the diagonal, else the north-west one
 * @param {readonly import('./ground.js').Deck[]} terraces those that reach into the cell (`terracesByCell`)
 * @param {{terraceGroundCut: number, terraceGroundMargin: number, roadLift: number}} settings
 * @returns {{points: [number, number, number][], triangles: number[]} | null}
 */
export function sunkTriangle(ground, key, cell, southEast, terraces, settings) {
  const { x0, y0, size, step } = ground.index,
    margin = settings.terraceGroundMargin,
    n = ground.n;
  const heights = ground.grids.get(key);
  if (!heights) return null;
  const [i, j] = key.split('_').map(Number);
  const column = cell % (n - 1),
    row = Math.floor(cell / (n - 1));
  const x = x0 + i * size + column * step,
    y = y0 + j * size + row * step;
  // the south-west corner, the one across a side of the cell, the one across the diagonal
  const first = row * n + column,
    corner = heights[first],
    side = heights[southEast ? first + 1 : first + n],
    far = heights[first + n + 1];
  if (Math.max(corner, side, far) - settings.roadLift <= ground.terraceFloor(terraces, margin)) return null;
  const cut = Math.max(1, Math.round(step / settings.terraceGroundCut));
  /** @type {[number, number, number][]} */
  const points = [];
  // ground above the terrace by less than the lift of the road stays hidden under it
  let sunk = false;
  // row by row from the south-west corner: row r holds the r + 1 points at r / cut of the way to the far side
  for (let r = 0; r <= cut; r++)
    for (let q = 0; q <= r; q++) {
      const px = x + ((southEast ? r : q) * step) / cut,
        py = y + ((southEast ? q : r) * step) / cut;
      const grid = corner + ((side - corner) * r + (far - side) * q) / cut,
        terrace = ground.terraceHeight(px, py, margin, terraces, grid) ?? Infinity;
      sunk ||= terrace < grid - settings.roadLift;
      points.push([px, py, Math.min(grid, terrace)]);
    }
  return sunk ? { points, triangles: cutTriangles(cut, southEast) } : null;
}

/**
 * The small triangles between the points of a ground triangle cut `cut` times, counter-clockwise seen from
 * above.
 * @param {number} cut @param {boolean} southEast
 */
function cutTriangles(cut, southEast) {
  /** @type {number[]} */
  const triangles = [];
  for (let r = 0; r < cut; r++)
    for (let q = 0; q <= r; q++) {
      const here = (r * (r + 1)) / 2 + q,
        next = here + r + 1;
      triangles.push(...(southEast ? [here, next, next + 1] : [here, next + 1, next]));
      if (q < r) triangles.push(...(southEast ? [here, next + 1, here + 1] : [here, here + 1, next + 1]));
    }
  return triangles;
}
