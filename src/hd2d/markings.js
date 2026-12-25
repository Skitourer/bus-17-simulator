/**
 * Road marking lines (ADR 0019): the dashes of the centre, lane and edge lines along a polyline, and the
 * dash pattern of each kind of line in the tiles (tools/streets.py `LineKind`), after the French rules (IISR
 * 7th part, art. 113). Pure functions.
 */

/**
 * @typedef {object} DashSettings
 * @property {number} dashLength T'1 dash, in town (m) @property {number} dashGap its gap (m)
 * @property {number} ruralDash T1 dash, in the country and on expressways (m) @property {number} ruralGap its gap (m)
 * @property {number} shoulderDash dash along the hard shoulder (m) @property {number} shoulderGap its gap (m)
 * @property {number} linkEdgeDash edge dash of an expressway link (m) @property {number} linkEdgeGap its gap (m)
 */

/**
 * Pieces [x0, y0, x1, y1] of the dashes along a polyline: `dash` m painted every `dash + gap` m, the pattern
 * carried on across its points; a gap of 0 paints the whole line. A line that starts `start` m along a longer
 * one (#225: the next OSM way of the same road) carries its pattern on.
 * @param {number[][]} points [x, y] @param {number} dash @param {number} gap @param {number} [start]
 * @returns {number[][]}
 */
export function dashSegments(points, dash, gap, start = 0) {
  /** @type {number[][]} */
  const out = [];
  const period = dash + gap;
  let phase = gap > 0 ? ((start % period) + period) % period : 0;
  for (let k = 0; k + 1 < points.length; k++) {
    const [x0, y0] = points[k],
      [x1, y1] = points[k + 1];
    const L = Math.hypot(x1 - x0, y1 - y0);
    if (L <= 0) continue;
    if (gap <= 0) {
      out.push([x0, y0, x1, y1]);
      continue;
    }
    for (let s = -phase; s < L; s += period) {
      const a = Math.max(0, s),
        b = Math.min(L, s + dash);
      if (b > a)
        out.push([
          x0 + ((x1 - x0) * a) / L,
          y0 + ((y1 - y0) * a) / L,
          x0 + ((x1 - x0) * b) / L,
          y0 + ((y1 - y0) * b) / L,
        ]);
    }
    phase = (phase + L) % period;
  }
  return out;
}

/**
 * A painted piece cut into equal parts of `step` m at most: a long one, straight between its ends, went through
 * the road where its slope changes (#221).
 * @param {number[]} piece [x0, y0, x1, y1] @param {number} step @returns {number[][]}
 */
export function shortPieces([x0, y0, x1, y1], step) {
  const count = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / step));
  /** @param {number} k @returns {[number, number]} */
  const cut = (k) => [x0 + ((x1 - x0) * k) / count, y0 + ((y1 - y0) * k) / count];
  return Array.from({ length: count }, (_, k) => [...cut(k), ...cut(k + 1)]);
}

/**
 * Dash and gap (m) of a line of the tiles.
 * @param {'lane' | 'edge'} family `lane_lines` or `edge_lines` @param {number} kind
 * @param {DashSettings} p @returns {[number, number]}
 */
export function dashPattern(family, kind, p) {
  if (family === 'lane') return kind === 1 ? [p.ruralDash, p.ruralGap] : [p.dashLength, p.dashGap];
  if (kind === 1) return [p.shoulderDash, p.shoulderGap];
  return kind === 2 ? [p.linkEdgeDash, p.linkEdgeGap] : [1, 0];
}
