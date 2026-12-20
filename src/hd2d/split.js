// @ts-check
/**
 * Split screen of a game with several players (#51): the part of the screen of each player's view, and of
 * the shared map when a cell is left over. Pure logic, no DOM.
 */

/** @typedef {{x: number, y: number, w: number, h: number}} Rect a part of the screen, from its top left (px) */

/**
 * The views of `count` players on a `width` × `height` screen: one player has the whole screen; two share it
 * one above the other, or side by side when `sideBySide`; three and four share it in a 2×2 grid, the map
 * taking the fourth cell of three players. Cells are whole pixels and cover the screen without gaps.
 * @param {number} count 1 to 4 @param {number} width @param {number} height @param {boolean} sideBySide
 * @returns {{views: Rect[], map: Rect | null}}
 */
export function splitScreen(count, width, height, sideBySide) {
  const halfW = Math.round(width / 2),
    halfH = Math.round(height / 2);
  const left = { x: 0, w: halfW },
    right = { x: halfW, w: width - halfW };
  const top = { y: 0, h: halfH },
    bottom = { y: halfH, h: height - halfH };
  if (count <= 1) return { views: [{ x: 0, y: 0, w: width, h: height }], map: null };
  if (count === 2)
    return {
      views: sideBySide
        ? [
            { ...left, y: 0, h: height },
            { ...right, y: 0, h: height },
          ]
        : [
            { x: 0, w: width, ...top },
            { x: 0, w: width, ...bottom },
          ],
      map: null,
    };
  const cells = [
    { ...left, ...top },
    { ...right, ...top },
    { ...left, ...bottom },
    { ...right, ...bottom },
  ];
  return { views: cells.slice(0, count), map: count === 3 ? cells[3] : null };
}

/**
 * Player whose view holds the point (x, y) of the screen, or -1 (the map cell).
 * @param {{views: readonly Rect[]}} layout @param {number} x @param {number} y
 */
export function viewAt(layout, x, y) {
  return layout.views.findIndex((r) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h);
}

/**
 * Centre and zoom of the shared map that keep every player in sight (#51): the middle of their positions, at
 * the chosen zoom unless they stand too far apart, then zoomed out until they fit inside `margin` px of the
 * edges of a `width` × `height` map.
 * @param {readonly {x: number, y: number}[]} points @param {number} width px @param {number} height px
 * @param {number} zoom chosen zoom (px per m) @param {number} margin px
 */
export function mapFrame(points, width, height, zoom, margin) {
  const xs = points.map((p) => p.x),
    ys = points.map((p) => p.y);
  const x0 = Math.min(...xs),
    x1 = Math.max(...xs),
    y0 = Math.min(...ys),
    y1 = Math.max(...ys);
  const roomX = Math.max(1, width - 2 * margin),
    roomY = Math.max(1, height - 2 * margin);
  const fit = Math.min(x1 > x0 ? roomX / (x1 - x0) : Infinity, y1 > y0 ? roomY / (y1 - y0) : Infinity);
  return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, zoom: Math.min(zoom, fit) };
}

/**
 * Render settings for `count` views (#51): from `split.fromViews` views on, every view draws the city again,
 * so the horizon comes nearer (never farther than chosen) and the mirrors are drawn again less often.
 * @param {{viewDistance: number, fogNear: number, fogFar: number}} render
 * @param {{fromViews: number, viewDistance: number, fogNear: number, fogFar: number, mirrorInterval: number}} split
 * @param {number} count number of views
 */
export function splitRender(render, split, count) {
  if (count < split.fromViews) return { ...render, mirrorInterval: 1 };
  return {
    viewDistance: Math.min(render.viewDistance, split.viewDistance),
    fogNear: Math.min(render.fogNear, split.fogNear),
    fogFar: Math.min(render.fogFar, split.fogFar),
    mirrorInterval: split.mirrorInterval,
  };
}
