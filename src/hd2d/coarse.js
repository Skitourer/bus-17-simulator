// @ts-check
/**
 * Heights of the coarse far terrain (300 m IGN grid) drawn around the world tiles (#167). Where a tile is
 * loaded, every vertex whose triangles may cover it goes below the lowest ground of the tile under them,
 * so the far terrain never shows through the detailed ground as a green veil. Pure logic, no Three.js.
 *
 * The coarse mesh splits its cells along the same south-west to north-east diagonal as the tiles, and a
 * point lies only in the cells around the vertices within one step of it: a vertex below the lowest ground
 * within one step around it keeps all its triangles below the tiles.
 */

/** @typedef {import('../common/types.js').TerrainGrid} TerrainGrid */
/** @typedef {{x0: number, y0: number, size: number, step: number}} TileGrid */
/** @typedef {{coarseSink: number, coarseMargin: number}} SinkParams */

/**
 * Lowest ground height (m) of the loaded tiles inside a rectangle, or null where no tile is loaded. The
 * range is widened to whole grid cells, so the lowest point of every ground triangle inside counts.
 * @param {TileGrid} index @param {Map<string, Float32Array>} grids tile heights (m) by key "i_j"
 * @param {number} x0 @param {number} y0 @param {number} x1 @param {number} y1
 * @param {string} [skip] a tile left out (being forgotten)
 * @returns {number | null}
 */
export function lowestGround(index, grids, x0, y0, x1, y1, skip = '') {
  const n = Math.round(index.size / index.step) + 1;
  let low = Infinity;
  const i0 = Math.floor((x0 - index.x0) / index.size),
    i1 = Math.floor((x1 - index.x0) / index.size);
  const j0 = Math.floor((y0 - index.y0) / index.size),
    j1 = Math.floor((y1 - index.y0) / index.size);
  for (let tj = j0; tj <= j1; tj++)
    for (let ti = i0; ti <= i1; ti++) {
      const key = ti + '_' + tj;
      const grid = key === skip ? undefined : grids.get(key);
      if (!grid) continue;
      const ox = index.x0 + ti * index.size,
        oy = index.y0 + tj * index.size;
      const c0 = Math.max(0, Math.floor((x0 - ox) / index.step)),
        c1 = Math.min(n - 1, Math.ceil((x1 - ox) / index.step));
      const r0 = Math.max(0, Math.floor((y0 - oy) / index.step)),
        r1 = Math.min(n - 1, Math.ceil((y1 - oy) / index.step));
      for (let r = r0; r <= r1; r++)
        for (let c = c0; c <= c1; c++) if (grid[r * n + c] < low) low = grid[r * n + c];
    }
  return low === Infinity ? null : low;
}

/**
 * Drawn height (m) of coarse vertex k: the natural height, or under the loaded tiles around it at least
 * `coarseSink` below it and `coarseMargin` below their lowest ground (deep enough for the underpass floors).
 * @param {TerrainGrid} coarse @param {TileGrid} index @param {Map<string, Float32Array>} grids
 * @param {number} k vertex index, row by row from the south @param {SinkParams} p @param {string} [skip]
 */
export function coarseHeight(coarse, index, grids, k, p, skip = '') {
  const x = coarse.x0 + (k % coarse.nx) * coarse.step,
    y = coarse.y0 + Math.floor(k / coarse.nx) * coarse.step;
  const natural = coarse.dm[k] / 10;
  const s = coarse.step;
  const low = lowestGround(index, grids, x - s, y - s, x + s, y + s, skip);
  return low === null ? natural : Math.min(natural - p.coarseSink, low - p.coarseMargin);
}

/**
 * Coarse vertices whose triangles may cover a tile: those within one coarse step of it.
 * @param {TerrainGrid} coarse @param {TileGrid} index @param {string} key "i_j"
 * @returns {number[]}
 */
export function verticesNearTile(coarse, index, key) {
  const [ti, tj] = key.split('_').map(Number);
  const ox = index.x0 + ti * index.size,
    oy = index.y0 + tj * index.size;
  const s = coarse.step;
  const i0 = Math.max(0, Math.ceil((ox - s - coarse.x0) / s)),
    i1 = Math.min(coarse.nx - 1, Math.floor((ox + index.size + s - coarse.x0) / s));
  const j0 = Math.max(0, Math.ceil((oy - s - coarse.y0) / s)),
    j1 = Math.min(coarse.ny - 1, Math.floor((oy + index.size + s - coarse.y0) / s));
  /** @type {number[]} */
  const out = [];
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) out.push(j * coarse.nx + i);
  return out;
}
