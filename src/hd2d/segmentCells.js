// @ts-check
/** Spatial index of polyline segments: the tram tracks near a sidewalk (#191) or a lane. Pure logic, world metres. */

/** Segments of polylines bucketed in square cells, to find those near a point. */
export class SegmentCells {
  /** @param {Float64Array[]} lines flat [x, y, ...] @param {number} cell side of the cells (m) */
  constructor(lines, cell) {
    this.lines = lines;
    this.cell = cell;
    /** @type {Map<string, number[]>} flat [line, point index, ...] of each segment by cell */
    this.cells = new Map();
    lines.forEach((pts, line) => {
      for (let k = 0; k + 3 < pts.length; k += 2) {
        const i0 = Math.floor(Math.min(pts[k], pts[k + 2]) / cell),
          i1 = Math.floor(Math.max(pts[k], pts[k + 2]) / cell);
        const j0 = Math.floor(Math.min(pts[k + 1], pts[k + 3]) / cell),
          j1 = Math.floor(Math.max(pts[k + 1], pts[k + 3]) / cell);
        for (let i = i0; i <= i1; i++)
          for (let j = j0; j <= j1; j++) {
            const list = this.cells.get(i + '_' + j);
            if (list) list.push(line, k);
            else this.cells.set(i + '_' + j, [line, k]);
          }
      }
    });
  }

  /** Whether a segment passes within `reach` of (x, y). @param {number} x @param {number} y @param {number} reach */
  within(x, y, reach) {
    return this.some(x, y, reach, () => true);
  }

  /**
   * Whether a segment passing within `reach` of (x, y) passes `test`.
   * @param {number} x @param {number} y @param {number} reach
   * @param {(ax: number, ay: number, bx: number, by: number) => boolean} test
   */
  some(x, y, reach, test) {
    const c = this.cell;
    for (let i = Math.floor((x - reach) / c); i <= Math.floor((x + reach) / c); i++)
      for (let j = Math.floor((y - reach) / c); j <= Math.floor((y + reach) / c); j++) {
        const list = this.cells.get(i + '_' + j) ?? [];
        for (let n = 0; n < list.length; n += 2) {
          const pts = this.lines[list[n]],
            k = list[n + 1];
          if (
            segmentDistance(pts[k], pts[k + 1], pts[k + 2], pts[k + 3], x, y) <= reach &&
            test(pts[k], pts[k + 1], pts[k + 2], pts[k + 3])
          )
            return true;
        }
      }
    return false;
  }
}

/**
 * Distance from (x, y) to the segment (ax, ay)-(bx, by).
 * @param {number} ax @param {number} ay @param {number} bx @param {number} by @param {number} x @param {number} y
 */
function segmentDistance(ax, ay, bx, by, x, y) {
  const ex = bx - ax,
    ey = by - ay;
  const len2 = ex * ex + ey * ey;
  const f = len2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / len2)) : 0;
  return Math.hypot(ax + ex * f - x, ay + ey * f - y);
}
