// @ts-check
/**
 * Ground and drivable surface (ADR 0003): 1 km tiles of ground shaped by the roads (5 m grid, #92), bridge decks
 * above them, and the coarse IGN grid outside the tiles. Local frame in metres: x east, y north.
 *
 * Heights inside a tile cell use the same two triangles as the rendered mesh (diagonal from the south-west
 * to the north-east corner), so objects sit exactly on what is drawn.
 */
import { Heightfield } from './heightfield.js';

/** m: width of the terraces that hold the bed of a tram track in the tile data (BED_WIDTH, tools/trackbed.py) */
export const TRACK_TERRACE_WIDTH = 3;
/** depth of a bridge deck as drawn, from the road to its underside (m) */
export const DECK_DEPTH = 0.8;

/**
 * @typedef {object} TileIndex
 * @property {number} x0
 * @property {number} y0
 * @property {number} size tile side (m)
 * @property {number} step ground grid step (m)
 * @property {number} nx
 * @property {number} ny
 * @property {string[]} tiles keys "i_j" of the tiles that exist (only those near the lines, ADR 0010)
 */

/**
 * @typedef {object} TileData
 * @property {number[]} ground n x n heights (dm), row by row from the south
 * @property {number[][][]} road carriageway polygons: rings [x, y, ...] (dm, relative to the tile origin)
 * @property {number[][]} bridges [width, x, y, z, x, y, z, ...] (dm, x and y relative to the tile origin)
 * @property {number[][]} [tunnels] floors of the tunnels (#86, #175): [edge, width, x, y, z, ...], the road edge
 * of roads.json then like `bridges`
 * @property {number[][]} [terraces] roads held up by a retaining wall above a lower road (#108), like `bridges`:
 * inside them the ground height is the terrace height
 * @property {number[][][]} sidewalks sidewalk polygons, like `road`
 * @property {number[][]} kerbs carriageway outline along sidewalks: [x, y, ...] (dm, relative to the tile origin)
 * @property {number[][]} centre_lines dashed centre lines: [x, y, ...] (dm, relative)
 * @property {number[][]} [lane_lines] lines between the lanes, centre lines in the country, on the
 *   bridges and in the tunnels: [kind, level, x, y, ...] (kind 0 T'1 in town, 1 T1; level 0 ground, 1 bridge deck, 2 tunnel; dm,
 *   relative)
 * @property {number[][]} [barriers] expressway crash barriers: [kind, level, x, y, ...] (kind 0 concrete, 1
 *   steel; level as for the lane lines)
 * @property {number[][]} [edge_lines] expressway edge lines: [kind, level, x, y, ...] (kind 0 continuous, 1
 *   along the hard shoulder, 2 on a link)
 * @property {number[]} [lane_starts] for each lane line, how far along its chain of edges it starts (dm): its
 *   dashes go on from the line before (#225)
 * @property {number[]} [edge_starts] the same for the edge lines
 * @property {number[][]} crossings zebra stripes: [x, y, x, y, x, y, x, y] (dm, relative)
 * @property {number[][]} buildings [height, kind, style, roof rise, roof shape, x, y, ...] (dm; clipped off the carriageway,
 * counter-clockwise; see tools/build_buildings.py)
 * @property {number[][]} [lintels] [height, kind, style, roof rise, roof shape, base, x, y, ...] parts of buildings over a
 * passage, drawn from `base` above the ground to `height` (dm, counter-clockwise)
 * @property {number[][]} [portals] tunnel mouths [x, y, heading into the tunnel (mrad), width] (dm, relative)
 * @property {number[]} trees [x, y, ...] (dm, relative to the tile origin)
 * @property {number[][][]} water water polygons cut along the ground triangles, like `road`
 * @property {number[]} water_level n x n water surface heights (dm), like `ground`; empty without water
 * @property {number[]} wet ground triangles under water (not drawn): k < (n-1)^2 is the first triangle of
 * cell k, else the second triangle of cell k - (n-1)^2
 * @property {number[][][]} dry dry parts of the wet triangles, like `road`
 * @property {number[]} [holes] ground triangles left out over the tunnel mouths (#86), like `wet`
 * @property {number[][][]} [mouth_ground] parts of the `holes` outside the tunnels (#219), like `road`
 * @property {number[][]} banks water edges: [x, y, ...] (dm, relative to the tile origin)
 * @property {number[][]} [rails] axes of the tram tracks on the ground: [x, y, ...] (dm, relative; #79)
 * @property {number[][]} [platforms] tram platforms: outlines (closed) or lines [x, y, ...] (dm, relative)
 * @property {number[][]} [bridge_rails] axes of the tram tracks on bridges, like `rails` (#155)
 * @property {number[][]} [poles] overhead-line poles: [x, y, heading] (dm, relative; milliradians), and a
 * fourth value 1 on a bridge (#155)
 */

/**
 * A bridge deck as a centreline with heights, in metres (world frame).
 * @typedef {{halfWidth: number, x: number[], y: number[], z: number[], box: number[]}} Deck
 */

/** @param {number[]} rec @param {number} ox @param {number} oy @returns {Deck} */
export function deckFromRecord(rec, ox, oy) {
  /** @type {Deck} */
  const deck = { halfWidth: rec[0] / 20, x: [], y: [], z: [], box: [] };
  for (let k = 1; k + 2 < rec.length; k += 3) {
    deck.x.push(ox + rec[k] / 10);
    deck.y.push(oy + rec[k + 1] / 10);
    deck.z.push(rec[k + 2] / 10);
  }
  const m = deck.halfWidth;
  deck.box = [
    Math.min(...deck.x) - m,
    Math.min(...deck.y) - m,
    Math.max(...deck.x) + m,
    Math.max(...deck.y) + m,
  ];
  return deck;
}

/**
 * An end of a deck: its direction outwards (unit vector) and the slope (m/m) at which its road goes on.
 * @typedef {{x: number, y: number, outX: number, outY: number, grade: number}} DeckEnd
 */

/**
 * The start and the end of a deck.
 * @param {Deck} deck @param {number} span m over which the slope is taken at least, as the heights are in dm
 * @returns {DeckEnd[]}
 */
function deckEnds({ x, y, z }, span) {
  const last = x.length - 1;
  return [
    { end: 0, inward: 1 },
    { end: last, inward: -1 },
  ].map(({ end, inward }) => {
    let length = 0,
      outX = 0,
      outY = 0,
      k = end;
    for (; length < span && k + inward >= 0 && k + inward <= last; k += inward) {
      const dx = x[k] - x[k + inward],
        dy = y[k] - y[k + inward],
        piece = Math.hypot(dx, dy);
      // the first points can be at the same place, once rounded to dm
      if (!length && piece) [outX, outY] = [dx / piece, dy / piece];
      length += piece;
    }
    return { x: x[end], y: y[end], outX, outY, grade: length ? (z[end] - z[k]) / length : 0 };
  });
}

/**
 * Height of the deck at (x, y), the distance to its centreline and how far it is beyond an end (m) if the point is on the deck (its sides
 * widened by `margin` m), else null. Past its ends, round, it is level, or goes on at the slope of its `ends`.
 * @param {Deck} deck @param {number} x @param {number} y @param {number} margin @param {DeckEnd[]} [ends]
 */
function onDeck(deck, x, y, margin, ends = []) {
  const [x0, y0, x1, y1] = deck.box;
  if (x < x0 - margin || y < y0 - margin || x > x1 + margin || y > y1 + margin) return null;
  let distance = Infinity,
    z = 0;
  for (let i = 0; i + 1 < deck.x.length; i++) {
    const ax = deck.x[i],
      ay = deck.y[i],
      dx = deck.x[i + 1] - ax,
      dy = deck.y[i + 1] - ay;
    const l2 = dx * dx + dy * dy || 1e-9;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2));
    const awayX = ax + dx * t - x,
      awayY = ay + dy * t - y;
    // not Math.hypot, several times slower: every point of the ground beside a terrace comes here
    const d = Math.sqrt(awayX * awayX + awayY * awayY);
    if (d < distance) {
      distance = d;
      z = deck.z[i] + (deck.z[i + 1] - deck.z[i]) * t;
    }
  }
  if (distance > deck.halfWidth + margin) return null;
  let beyond = 0;
  for (const end of ends) {
    const past = (x - end.x) * end.outX + (y - end.y) * end.outY;
    // past an end, it is the nearest point of the deck, but for rounding
    if (past > 0 && Math.hypot(x - end.x, y - end.y) <= distance + 1e-6) {
      z += end.grade * past;
      beyond = past;
    }
  }
  return { z, distance, beyond };
}

/**
 * Deck height at (x, y) if the point is on the deck (its sides widened by `margin` m), else null.
 * @param {Deck} deck @param {number} x @param {number} y
 */
export function deckHeight(deck, x, y, margin = 0) {
  return onDeck(deck, x, y, margin)?.z ?? null;
}

/**
 * Height of a deck as drawn at (x, y) (its sides widened by `margin` m), else null: square at its ends, unlike
 * `deckHeight`, which reaches round beyond them so that a vehicle drives on from the ramp.
 * @param {Deck} deck @param {number} x @param {number} y
 */
function deckSurface(deck, x, y, margin = 0) {
  for (let i = 0; i + 1 < deck.x.length; i++) {
    const ax = deck.x[i],
      ay = deck.y[i],
      dx = deck.x[i + 1] - ax,
      dy = deck.y[i + 1] - ay;
    const l2 = dx * dx + dy * dy || 1e-9;
    const t = ((x - ax) * dx + (y - ay) * dy) / l2;
    if (t >= 0 && t <= 1 && Math.hypot(ax + dx * t - x, ay + dy * t - y) < deck.halfWidth + margin)
      return deck.z[i] + (deck.z[i + 1] - deck.z[i]) * t;
  }
  return null;
}

/**
 * Whether a point of a parapet of deck `own` stands on another deck within `reach` (m) of its height `z`:
 * where the deck of a slip road overlaps the deck of the expressway at a gore, that parapet would wall off
 * the lanes of the expressway.
 * @param {Deck[]} decks @param {Deck} own @param {number} x @param {number} y @param {number} z
 * @param {number} reach
 */
export function parapetOnOtherDeck(decks, own, x, y, z, reach) {
  return decks.some((deck) => {
    if (deck === own || deckSurface(deck, x, y) === null) return false;
    const h = deckHeight(deck, x, y);
    return h !== null && Math.abs(h - z) < reach;
  });
}

/**
 * The parts of a wall from `p` to `q`, as fractions [start, end] of it, left once it is opened where tram
 * tracks cross it: a street crossed at grade can be held by a wall just beyond the tracks.
 * @param {number[]} p [x, y] (m) @param {number[]} q
 * @param {number[][][]} rails axes of the tracks, [x, y] points @param {number} halfWidth of a track (m)
 * @returns {[number, number][]}
 */
export function wallBesideTracks(p, q, rails, halfWidth) {
  const wx = q[0] - p[0],
    wy = q[1] - p[1];
  /** @type {[number, number][]} */
  let parts = [[0, 1]];
  for (const rail of rails)
    for (let i = 0; i + 1 < rail.length; i++) {
      const [ax, ay] = rail[i];
      const dx = rail[i + 1][0] - ax,
        dy = rail[i + 1][1] - ay;
      const cross = wx * dy - wy * dx;
      if (!cross) continue;
      const along = ((ax - p[0]) * dy - (ay - p[1]) * dx) / cross,
        onRail = ((ax - p[0]) * wy - (ay - p[1]) * wx) / cross;
      const gap = Math.abs((halfWidth * Math.hypot(dx, dy)) / cross);
      if (onRail < 0 || onRail > 1 || along < -gap || along > 1 + gap) continue;
      parts = parts.flatMap(([from, to]) => {
        /** @type {[number, number][]} */
        const sides = [
          [from, Math.min(to, along - gap)],
          [Math.max(from, along + gap), to],
        ];
        return sides.filter(([start, end]) => end > start);
      });
    }
  return parts;
}

export class Ground {
  /**
   * @param {import('../common/types.js').TerrainData} terrain natural IGN grids (fallback outside the tiles)
   * @param {TileIndex} index @param {Map<string, TileData>} tiles key "i_j"
   * @param {number} deckCatch a vehicle closer than this (m) to a deck height drives on the deck
   * @param {number} deckMargin the water does not stop a vehicle this close (m) beyond the side of a deck
   * @param {number} terraceBlend overlapping terraces closer than this (m) in height are one place for a track, and
   * the end of a terrace this close to the ground joins it
   */
  constructor(terrain, index, tiles, deckCatch, deckMargin, terraceBlend) {
    this.deckCatch = deckCatch;
    this.terraceBlend = terraceBlend;
    this.deckMargin = deckMargin;
    this.natural = new Heightfield(terrain);
    this.index = index;
    this.n = Math.round(index.size / index.step) + 1;
    /** @type {Map<string, Float32Array>} heights in metres */
    this.grids = new Map();
    /** @type {Map<string, Float32Array>} water surface heights in metres, for the tiles with water */
    this.levels = new Map();
    /** @type {Map<string, Map<number, number[][][]>>} water pieces by tile and ground triangle (m, tile frame) */
    this.water = new Map();
    /** @type {Map<string, number[][][]>} carriageway of the tiles on the ground (dm, tile frame), as loaded */
    this.roadData = new Map();
    /** @type {Map<string, Map<number, number[][][]>>} the same by ground triangle (m), made when first asked */
    this.roads = new Map();
    /** @type {Deck[]} */
    this.decks = [];
    /** @type {Deck[]} floors of the tunnels (#86, #175), driven like decks: by vehicles near their height */
    this.tunnels = [];
    /** @type {Deck[]} terraces (#108): stretches of road held up by a retaining wall */
    this.terraces = [];
    /** @type {WeakMap<Deck, DeckEnd[]>} the ends of each terrace */
    this.terraceEnds = new WeakMap();
    /** @type {Map<string, Deck[]>} terraces by the tiles their box touches */
    this.terracesByTile = new Map();
    // decks and tunnel floors by the tiles their box touches: `surface` is asked for every vehicle and
    // walker drawn in every view, and looking through all of them took a large part of a split screen (#51)
    /** @type {Map<string, Deck[]>} */
    this.decksByTile = new Map();
    /** @type {Map<string, Deck[]>} */
    this.tunnelsByTile = new Map();
    /** tile range [i0, j0, i1, j1] of the tiles loaded at the start */
    this.range = [Infinity, Infinity, -Infinity, -Infinity];
    /** counts the tiles that came or went, for what is worked out from the decks */
    this.revision = 0;
    /** @type {Map<string, {decks: Deck[], tunnels: Deck[], terraces: Deck[]}>} what each tile brought */
    this.parts = new Map();
    for (const [key, tile] of tiles) {
      const [ti, tj] = key.split('_').map(Number);
      this.range = [
        Math.min(this.range[0], ti),
        Math.min(this.range[1], tj),
        Math.max(this.range[2], ti),
        Math.max(this.range[3], tj),
      ];
      this.addTile(key, tile);
    }
  }

  /**
   * Heights, water, decks, underpasses and terraces of a tile, at the start or when it is loaded on the way
   * (#149).
   * @param {string} key "i_j" @param {TileData} tile
   */
  addTile(key, tile) {
    if (this.grids.has(key)) return;
    const index = this.index;
    if (tile.water.length) this.water.set(key, this.piecesByTriangle(tile.water));
    if (tile.road.length) this.roadData.set(key, tile.road);
    this.grids.set(
      key,
      Float32Array.from(tile.ground, (v) => v / 10),
    );
    if (tile.water_level.length)
      this.levels.set(
        key,
        Float32Array.from(tile.water_level, (v) => v / 10),
      );
    const [i, j] = key.split('_').map(Number);
    const ox = index.x0 + i * index.size,
      oy = index.y0 + j * index.size;
    const decks = tile.bridges.map((rec) => deckFromRecord(rec, ox, oy));
    const terraces = (tile.terraces ?? []).map((rec) => deckFromRecord(rec, ox, oy));
    const tunnels = (tile.tunnels ?? []).map(([, ...rec]) => deckFromRecord(rec, ox, oy));
    this.decks.push(...decks);
    this.tunnels.push(...tunnels);
    for (const deck of decks) this.byTiles(this.decksByTile, deck);
    for (const floor of tunnels) this.byTiles(this.tunnelsByTile, floor);
    for (const terrace of terraces) this.addTerrace(terrace);
    this.parts.set(key, { decks, tunnels, terraces });
    this.revision++;
  }

  /**
   * Forget a tile loaded on the way, once far (#149): heights fall back to the natural terrain there.
   * @param {string} key
   */
  removeTile(key) {
    const parts = this.parts.get(key);
    if (!parts) return;
    this.grids.delete(key);
    this.levels.delete(key);
    this.water.delete(key);
    this.roadData.delete(key);
    this.roads.delete(key);
    const gone = new Set([...parts.decks, ...parts.tunnels, ...parts.terraces]);
    this.decks = this.decks.filter((d) => !gone.has(d));
    this.tunnels = this.tunnels.filter((d) => !gone.has(d));
    this.terraces = this.terraces.filter((d) => !gone.has(d));
    for (const byTile of [this.terracesByTile, this.decksByTile, this.tunnelsByTile])
      for (const [tileKey, list] of byTile) {
        const kept = list.filter((d) => !gone.has(d));
        if (kept.length) byTile.set(tileKey, kept);
        else byTile.delete(tileKey);
      }
    this.parts.delete(key);
    this.revision++;
  }

  /** @param {Deck} terrace */
  addTerrace(terrace) {
    this.terraces.push(terrace);
    this.terraceEnds.set(terrace, deckEnds(terrace, this.index.step));
    this.byTiles(this.terracesByTile, terrace);
  }

  /**
   * File a deck under every tile its box touches.
   * @param {Map<string, Deck[]>} byTile @param {Deck} deck
   */
  byTiles(byTile, deck) {
    const ix = this.index,
      [x0, y0, x1, y1] = deck.box;
    for (let j = Math.floor((y0 - ix.y0) / ix.size); j <= Math.floor((y1 - ix.y0) / ix.size); j++)
      for (let i = Math.floor((x0 - ix.x0) / ix.size); i <= Math.floor((x1 - ix.x0) / ix.size); i++) {
        const key = i + '_' + j,
          list = byTile.get(key);
        if (list) list.push(deck);
        else byTile.set(key, [deck]);
      }
  }

  /**
   * The decks filed under the tile of (x, y), none outside them.
   * @param {Map<string, Deck[]>} byTile @param {number} x @param {number} y @returns {readonly Deck[]}
   */
  tileDecks(byTile, x, y) {
    const ix = this.index;
    return byTile.get(Math.floor((x - ix.x0) / ix.size) + '_' + Math.floor((y - ix.y0) / ix.size)) ?? [];
  }

  /**
   * Height of the terrace at (x, y), null outside every terrace. Where the sidewalks of two terraces overlap,
   * each road keeps its own height up to its edge: the terrace whose centreline is nearest, for its width
   * (#150; the first of the list held half of the other road up). Past its ends, the
   * terrace goes on at the slope of its road and joins the ground little by little (`joinGround`): at either
   * height alone, it ended on a step.
   * @param {number} x @param {number} y @param {number} margin m by which their sides are widened
   * @param {readonly Deck[]} terraces those to look through @param {number} [grid] height of the ground grid
   * there, when already known
   */
  terraceHeight(x, y, margin = 0, terraces = this.tileDecks(this.terracesByTile, x, y), grid) {
    /** @type {number | null} */
    let height = null;
    let nearest = Infinity;
    for (const terrace of terraces) {
      const on = onDeck(terrace, x, y, margin, this.terraceEnds.get(terrace));
      if (!on || on.distance / terrace.halfWidth >= nearest) continue;
      nearest = on.distance / terrace.halfWidth;
      height = on.beyond
        ? this.joinGround(on.z, grid ?? this.gridHeight(x, y), on.beyond / terrace.halfWidth)
        : on.z;
    }
    return height;
  }

  /**
   * Height past the end of a terrace, on its way to the ground. High above the ground, the end is at a bridge
   * and the road goes on there: it does not go down.
   * @param {number} z height of the road of the terrace, gone on past its end @param {number} grid ground
   * @param {number} along how far along the round end: 0 at the terrace, 1 where it stops
   */
  joinGround(z, grid, along) {
    // whole up to terraceBlend, none from twice as much: no step between the two cases
    const share = Math.max(0, Math.min(1, 2 - Math.abs(grid - z) / this.terraceBlend));
    return z + (grid - z) * share * Math.min(1, along);
  }

  /**
   * The pieces of terraces that reach into each ground cell of a tile, by cell number (row by row from the
   * south-west). Looking through whole terraces for every point of the ground froze the game for seconds.
   * @param {string} key "i_j" @param {number} margin m by which their sides are widened
   * @returns {Map<number, Deck[]>}
   */
  terracesByCell(key, margin) {
    const { x0, y0, size, step } = this.index,
      [i, j] = key.split('_').map(Number);
    const ox = x0 + i * size,
      oy = y0 + j * size,
      count = this.n - 1;
    /** @type {Map<number, Deck[]>} */
    const cells = new Map();
    /** @param {number} from @param {number} to @returns {[number, number]} first and last cell of a side */
    const range = (from, to) => [
      Math.max(0, Math.floor(from / step)),
      Math.min(count - 1, Math.floor(to / step)),
    ];
    for (const piece of this.terracePieces(i, j)) {
      const reach = margin + step * Math.SQRT1_2; // from the middle of a cell to its corners
      const [left, right] = range(piece.box[0] - margin - ox, piece.box[2] + margin - ox),
        [bottom, top] = range(piece.box[1] - margin - oy, piece.box[3] + margin - oy);
      for (let row = bottom; row <= top; row++)
        for (let column = left; column <= right; column++) {
          if (!onDeck(piece, ox + (column + 0.5) * step, oy + (row + 0.5) * step, reach)) continue;
          const cell = row * count + column,
            list = cells.get(cell);
          if (list) list.push(piece);
          else cells.set(cell, [piece]);
        }
    }
    return cells;
  }

  /**
   * The terraces of a tile and of those around it, as a neighbour can come up to the common side, cut into
   * their straight pieces.
   * @param {number} i @param {number} j @returns {Deck[]}
   */
  terracePieces(i, j) {
    /** @type {Set<Deck>} */
    const terraces = new Set();
    for (const [di, dj] of [-1, 0, 1].flatMap((di) => [-1, 0, 1].map((dj) => [di, dj])))
      for (const terrace of this.terracesByTile.get(i + di + '_' + (j + dj)) ?? []) terraces.add(terrace);
    return [...terraces].flatMap((terrace) => {
      const { halfWidth, x, y, z } = terrace,
        ends = this.terraceEnds.get(terrace) ?? [];
      return x.slice(1).map((_, k) => {
        const [xs, ys, zs] = [x, y, z].map((values) => values.slice(k, k + 2));
        const piece = {
          halfWidth,
          x: xs,
          y: ys,
          z: zs,
          box: [
            Math.min(...xs) - halfWidth,
            Math.min(...ys) - halfWidth,
            Math.max(...xs) + halfWidth,
            Math.max(...ys) + halfWidth,
          ],
        };
        const touches = (/** @type {DeckEnd} */ end) => xs.some((v, m) => v === end.x && ys[m] === end.y);
        this.terraceEnds.set(piece, ends.filter(touches));
        return piece;
      });
    });
  }

  /**
   * A height that the given terraces, widened by `margin` m, never go below, even past their ends.
   * @param {readonly Deck[]} terraces @param {number} margin
   */
  terraceFloor(terraces, margin) {
    let floor = Infinity;
    for (const terrace of terraces) {
      let grade = 0;
      for (const end of this.terraceEnds.get(terrace) ?? []) grade = Math.max(grade, Math.abs(end.grade));
      floor = Math.min(floor, Math.min(...terrace.z) - grade * (terrace.halfWidth + margin));
    }
    return floor;
  }

  /**
   * Water or road pieces grouped by the ground triangle that holds them (each piece lies in one triangle).
   * @param {number[][][]} pieces rings [x, y, ...] in dm relative to the tile origin
   */
  piecesByTriangle(pieces) {
    /** @type {Map<number, number[][][]>} */
    const out = new Map();
    for (const rings of pieces) {
      const metres = rings.map((ring) => ring.map((v) => v / 10));
      const outer = metres[0];
      let cx = 0,
        cy = 0;
      for (let k = 0; k + 1 < outer.length; k += 2) {
        cx += outer[k];
        cy += outer[k + 1];
      }
      // the mean of the vertices lies inside the (convex) triangle that holds the piece
      const k = this.triangleOf(cx / (outer.length / 2), cy / (outer.length / 2));
      const list = out.get(k);
      if (list) list.push(metres);
      else out.set(k, [metres]);
    }
    return out;
  }

  /**
   * Index of the ground triangle at a point of a tile (m from the tile origin), in the order of the tile data:
   * every cell's first triangle (south-east of the diagonal), then every cell's second triangle.
   * @param {number} lx @param {number} ly
   */
  triangleOf(lx, ly) {
    const n = this.n,
      step = this.index.step;
    const ci = Math.max(0, Math.min(n - 2, Math.floor(lx / step))),
      cj = Math.max(0, Math.min(n - 2, Math.floor(ly / step)));
    const cell = cj * (n - 1) + ci;
    return lx / step - ci >= ly / step - cj ? cell : cell + (n - 1) * (n - 1);
  }

  /**
   * Whether (x, y) lies on a water surface (rivers and lakes of the tiles).
   * @param {number} x @param {number} y
   */
  inWater(x, y) {
    return this.inPieces((key) => this.water.get(key), x, y);
  }

  /**
   * Whether (x, y) lies on the carriageway of a road on the ground (not on a bridge deck or in a tunnel).
   * @param {number} x @param {number} y
   */
  onRoad(x, y) {
    return this.inPieces(
      (key) => {
        let byTriangle = this.roads.get(key);
        const data = this.roadData.get(key);
        if (!byTriangle && data) {
          byTriangle = this.piecesByTriangle(data);
          this.roads.set(key, byTriangle);
        }
        return byTriangle;
      },
      x,
      y,
    );
  }

  /**
   * Whether (x, y) lies in one of the pieces of its tile, grouped by ground triangle.
   * @param {(key: string) => Map<number, number[][][]> | undefined} piecesOf pieces of a tile
   * @param {number} x @param {number} y
   */
  inPieces(piecesOf, x, y) {
    const ix = this.index;
    const i = Math.floor((x - ix.x0) / ix.size),
      j = Math.floor((y - ix.y0) / ix.size);
    const byTriangle = piecesOf(i + '_' + j);
    if (!byTriangle) return false;
    const lx = x - ix.x0 - i * ix.size,
      ly = y - ix.y0 - j * ix.size;
    const pieces = byTriangle.get(this.triangleOf(lx, ly));
    return !!pieces && pieces.some((rings) => insideRings(rings, lx, ly));
  }

  /**
   * Whether a vehicle at height `zRef` is on a bridge deck at (x, y), its sides widened by `margin` (m).
   * @param {number} x @param {number} y @param {number} zRef
   */
  onDeck(x, y, zRef, margin = 0) {
    return this.decks.some((deck) => {
      const z = deckHeight(deck, x, y, margin);
      return z !== null && Math.abs(z - zRef) < this.deckCatch;
    });
  }

  /**
   * Height of the lowest underpass floor at (x, y), null when there is none.
   * @param {number} x @param {number} y
   */
  tunnelAt(x, y) {
    /** @type {number | null} */
    let best = null;
    for (const floor of this.tunnels) {
      const z = deckHeight(floor, x, y);
      if (z !== null && (best === null || z < best)) best = z;
    }
    return best;
  }

  /**
   * Height of the tunnel floor below (x, y) between its two mouths, its sides widened by `margin` m, null when
   * there is none: what stands over the tunnel must not come down into it (#219).
   * @param {number} x @param {number} y @param {number} margin
   */
  tunnelBelow(x, y, margin) {
    for (const floor of this.tunnels) {
      const z = deckSurface(floor, x, y, margin);
      if (z !== null) return z;
    }
    return null;
  }

  /**
   * Height of the highest bridge deck at (x, y), null when there is none.
   * @param {number} x @param {number} y
   */
  deckAt(x, y) {
    /** @type {number | null} */
    let best = null;
    for (const deck of this.decks) {
      const z = deckHeight(deck, x, y);
      if (z !== null && (best === null || z > best)) best = z;
    }
    return best;
  }

  /**
   * Whether the water stops a vehicle at height `zRef` at (x, y): water, and no bridge deck at that height.
   * @param {number} x @param {number} y @param {number} zRef
   */
  waterBlocks(x, y, zRef) {
    // the deck margin keeps a bus that drifts in its lane, or overhangs a narrow deck, from being stopped
    return this.inWater(x, y) && !this.onDeck(x, y, zRef, this.deckMargin);
  }

  /** Rectangle around the tiles loaded at the start. */
  get bounds() {
    const ix = this.index,
      [i0, j0, i1, j1] = this.range;
    return {
      x0: ix.x0 + i0 * ix.size,
      y0: ix.y0 + j0 * ix.size,
      x1: ix.x0 + (i1 + 1) * ix.size,
      y1: ix.y0 + (j1 + 1) * ix.size,
    };
  }

  /**
   * Whether a loaded tile lies within `margin` m of (x, y), with margin at most one tile side.
   * @param {number} x @param {number} y @param {number} margin
   */
  nearTile(x, y, margin) {
    const ix = this.index;
    for (const dy of [-margin, 0, margin])
      for (const dx of [-margin, 0, margin]) {
        const i = Math.floor((x + dx - ix.x0) / ix.size),
          j = Math.floor((y + dy - ix.y0) / ix.size);
        if (this.grids.has(i + '_' + j)) return true;
      }
    return false;
  }

  /** Whether (x, y) lies on a loaded tile. @param {number} x @param {number} y */
  inFine(x, y) {
    return this.nearTile(x, y, 0);
  }

  /**
   * Ground height (m), ignoring bridge decks: the terrace height on a terrace, else the ground grid.
   * @param {number} x @param {number} y
   */
  h(x, y) {
    return this.terraceHeight(x, y) ?? this.gridHeight(x, y);
  }

  /**
   * Height of the ground grid (m), below the terraces.
   * @param {number} x @param {number} y
   */
  gridHeight(x, y) {
    return this.sample(this.grids, x, y) ?? this.natural.h(x, y);
  }

  /**
   * Water surface height (m) near water, null in the tiles without water. Away from the water it is only an
   * estimate below the ground (piers use it to reach under the water).
   * @param {number} x @param {number} y
   */
  waterLevel(x, y) {
    return this.sample(this.levels, x, y);
  }

  /**
   * Height from per-tile grids, on the two triangles of each cell like the mesh; null without a grid.
   * @param {Map<string, Float32Array>} grids @param {number} x @param {number} y
   */
  sample(grids, x, y) {
    const ix = this.index;
    const i = Math.floor((x - ix.x0) / ix.size),
      j = Math.floor((y - ix.y0) / ix.size);
    const grid = grids.get(i + '_' + j);
    if (!grid) return null;
    const n = this.n;
    const fx = (x - ix.x0 - i * ix.size) / ix.step,
      fy = (y - ix.y0 - j * ix.size) / ix.step;
    const ci = Math.min(n - 2, Math.floor(fx)),
      cj = Math.min(n - 2, Math.floor(fy));
    const tx = fx - ci,
      ty = fy - cj;
    const a = grid[cj * n + ci],
      b = grid[cj * n + ci + 1],
      c = grid[(cj + 1) * n + ci],
      d = grid[(cj + 1) * n + ci + 1];
    // same split as the mesh: triangles (a, b, d) and (a, d, c)
    return tx >= ty ? a + (b - a) * tx + (d - b) * ty : a + (c - a) * ty + (d - c) * tx;
  }

  /**
   * Drivable surface height (m): a bridge deck or an underpass floor when `zRef` (current height of the
   * vehicle) is close to it, else the ground.
   * @param {number} x @param {number} y @param {number} zRef
   */
  surface(x, y, zRef) {
    // a deck within reach wins over the ground, even when the ground is closer: the ground under a bridge
    // slopes down gently towards the river and would otherwise pull the vehicle off the deck
    /** @type {number | null} */
    let best = null;
    for (const byTile of [this.decksByTile, this.tunnelsByTile])
      for (const deck of this.tileDecks(byTile, x, y)) {
        const z = deckHeight(deck, x, y);
        if (
          z !== null &&
          Math.abs(z - zRef) < this.deckCatch &&
          (best === null || Math.abs(z - zRef) < Math.abs(best - zRef))
        )
          best = z;
      }
    return best ?? this.h(x, y);
  }

  /**
   * Height of the road a bus drives at `s` m along its route (m). The route altitude is smoothed and says
   * little beside a bridge: under one it can be nearer to the deck than to the road. So where a deck or a tunnel
   * passes, the road is followed from the nearest place where the ground is the only surface, back along the
   * route, or ahead near its start.
   * @param {import('../world/track.js').Track} track @param {number} s
   */
  routeHeight(track, s) {
    const here = track.pos(s);
    for (const direction of [-1, 1]) {
      const from = this.onlyGround(track, s, direction * track.step);
      if (from === null) continue;
      const start = track.pos(from);
      let z = this.h(start.x, start.y);
      for (let d = from; (s - d) * direction < 0; d -= direction * track.step) {
        const p = track.pos(d);
        z = this.surface(p.x, p.y, z);
      }
      return this.surface(here.x, here.y, z);
    }
    return this.surface(here.x, here.y, here.z);
  }

  /**
   * First place along a route from `s`, `step` m by `step` m, with no deck and no tunnel floor above or below
   * the ground; null when the route or the loaded tiles end before.
   * @param {import('../world/track.js').Track} track @param {number} s @param {number} step negative: backwards
   */
  onlyGround(track, s, step) {
    for (let d = s; step < 0 ? d >= 0 : d <= track.length; d += step) {
      const { x, y } = track.pos(d);
      if (!this.inFine(x, y)) return null;
      const free = [this.decksByTile, this.tunnelsByTile].every((byTile) =>
        this.tileDecks(byTile, x, y).every((deck) => deckHeight(deck, x, y) === null),
      );
      if (free) return d;
    }
    return null;
  }

  /**
   * Height of a ground-level tram track (m): its own bed where a wall holds it, a terrace as wide as the bed.
   * Elsewhere, where the terraces of roads overlap (the round end of one over the start of the next), `h`
   * steps from one to the other; the ground under them follows the track, so the track takes its height,
   * kept between theirs.
   * @param {number} x @param {number} y
   */
  trackHeight(x, y) {
    /** @type {number | null} */
    let first = null;
    let low = Infinity,
      high = -Infinity;
    for (const terrace of this.tileDecks(this.terracesByTile, x, y)) {
      const z = deckHeight(terrace, x, y);
      if (z === null) continue;
      if (terrace.halfWidth * 2 === TRACK_TERRACE_WIDTH) return z;
      first ??= z;
      if (z !== first && Math.abs(z - first) >= this.terraceBlend) continue;
      low = Math.min(low, z);
      high = Math.max(high, z);
    }
    const grid = this.gridHeight(x, y);
    return first === null ? grid : Math.max(low, Math.min(high, grid));
  }

  /**
   * Slope (m/m) along a heading on the drivable surface.
   * @param {number} x @param {number} y @param {number} hd @param {number} zRef
   */
  slopeAt(x, y, hd, zRef, span = 6) {
    const c = Math.cos(hd),
      s = Math.sin(hd);
    return (
      (this.surface(x + c * span, y + s * span, zRef) - this.surface(x - c * span, y - s * span, zRef)) /
      (2 * span)
    );
  }

  /**
   * Ground slope along a heading (bridges ignored).
   * @param {number} x @param {number} y @param {number} hd
   */
  slope(x, y, hd, span = 6) {
    return this.slopeAt(x, y, hd, -1e9, span);
  }
}

/**
 * Whether a square pier of half side `s` at (x, y) would stand on a road below the deck, or too close to it:
 * the pier then moves on along the deck, to the central reserve or the verge.
 * @param {{onRoad: (x: number, y: number) => boolean}} ground @param {number} x @param {number} y @param {number} s
 * @param {number} clearance gap kept to the edge of the carriageway (m)
 */
export function pierOnRoad(ground, x, y, s, clearance) {
  const r = s + clearance;
  return [
    [0, 0],
    [-r, -r],
    [r, -r],
    [r, r],
    [-r, r],
  ].some(([dx, dy]) => ground.onRoad(x + dx, y + dy));
}

/**
 * Even-odd point in polygon test over all the rings (outline and holes).
 * @param {number[][]} rings [x, y, ...] @param {number} x @param {number} y
 */
export function insideRings(rings, x, y) {
  let inside = false;
  for (const ring of rings) {
    const m = ring.length;
    for (let k = 0, l = m - 2; k < m; l = k, k += 2) {
      const xk = ring[k],
        yk = ring[k + 1],
        xl = ring[l],
        yl = ring[l + 1];
      if (yk > y !== yl > y && x < ((xl - xk) * (y - yk)) / (yl - yk) + xk) inside = !inside;
    }
  }
  return inside;
}
