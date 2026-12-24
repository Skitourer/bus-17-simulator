// @ts-check
/**
 * Ground sunk under the terraces (#150): a 5 m ground triangle beside a road held level can rise above it,
 * and the grass came out through the asphalt. Such a triangle is cut into smaller ones that pass below.
 */

/**
 * The ground triangle of a cell cut finer and sunk under the terraces, null when it stays below them. Its
 * sides are cut at the same places as those of its neighbours, which sink at the same points: no gap opens beyond the lift of the road.
 * @param {import('./ground.js').Ground} ground
 * @param {number} x south-west corner of the cell (m) @param {number} y
 * @param {boolean} southEast the triangle south-east of the diagonal, else the north-west one
 * @param {{terraceGroundCut: number, terraceGroundMargin: number, roadLift: number}} settings
 * @returns {{points: [number, number, number][], triangles: number[]} | null}
 */
export function sunkTriangle(ground, x, y, southEast, settings) {
  const step = ground.index.step,
    margin = settings.terraceGroundMargin;
  if (!ground.nearTerrace(x, y, x + step, y + step, margin)) return null;
  const cut = Math.max(1, Math.round(step / settings.terraceGroundCut));
  /** @type {[number, number, number][]} */
  const points = [];
  /** @type {number[]} */
  const triangles = [];
  // ground above the terrace by less than the lift of the road stays hidden under it
  let sunk = false;
  // row by row from the south-west corner: row r holds the r + 1 points at r / cut of the way to the far side
  for (let r = 0; r <= cut; r++)
    for (let q = 0; q <= r; q++) {
      const px = x + ((southEast ? r : q) * step) / cut,
        py = y + ((southEast ? q : r) * step) / cut;
      const z = ground.drawnHeight(px, py, margin);
      sunk ||= z < ground.gridHeight(px, py) - settings.roadLift;
      points.push([px, py, z]);
      if (r === cut) continue;
      const here = (r * (r + 1)) / 2 + q,
        next = here + r + 1;
      // counter-clockwise seen from above
      triangles.push(...(southEast ? [here, next, next + 1] : [here, next + 1, next]));
      if (q < r) triangles.push(...(southEast ? [here, next + 1, here + 1] : [here, here + 1, next + 1]));
    }
  return sunk ? { points, triangles } : null;
}
