// @ts-check
/**
 * Castles drawn by hand (#298), from the `castles` of data/grenoble/landmarks.json: the Château de Vizille.
 * Blocks of render between string courses of stone and quoins under hipped slate roofs, their columns of
 * windows and their dormers, a square dome under its lantern, round towers under a cone, chimneys, and the
 * terraces and flights of steps with their balustrades. Plainer buildings of the same shapes take a `look`:
 * tiled roofs, painted render, shutters and arched windows, or metal roofs and glazed bays,
 * or the render and the machicolations of a keep. The stone front of a church is in castleFront.js.
 */
import * as THREE from 'three';
import { archedOpening, canvasOf, lambert, textured } from './drawing.js';
import { archOutline, convexFace, frontTriangles } from './castleFront.js';
import { insideRings } from './ground.js';

/** @typedef {import('./ground.js').Ground} Ground */
/** @typedef {import('../settings/settings.js').Settings['castles']} CastleSettings */
/** @typedef {{P: number[], U: number[]}} Drawn positions and drawing coordinates */

/**
 * @typedef {object} Side places along a wall from its first corner (m)
 * @property {number[]} windows @property {number[][]} dormers [middle, width] @property {number[]} arches
 * @property {number[][]} [openings] single windows [middle, sill, width, height, panes across, panes up]
 * @property {number[][]} [clocks] clock faces [middle, height, radius]
 * @property {number[][]} [bays] large glazed arches [middle, sill, width, height]
 */
/**
 * @typedef {object} CastleBlock
 * @property {number[][]} ring four corners [x, y], the ridge along sides 0 and 2
 * @property {number} eave @property {number | null} ridge null: under a dome
 * @property {number[]} hips length of the hips at sides 1 and 3 (m, 0: a gable, or a roof running into
 *   another one) @property {Side[]} sides @property {number} shift height added to the drawing of its walls (m)
 * @property {boolean} [flat] a flat roof, neither slates nor tiles
 * @property {number[]} [corbels] the top of the walls out on corbels: how far, foot, head and spacing (m)
 */
/**
 * @typedef {object} CastleData
 * @property {string} name @property {number[]} level [x, y] of the ground its heights start from
 * @property {number[][]} storeys from the lowest: string course, sill, head and width of the windows (m)
 * @property {string[]} [shapes] shape of the windows of each storey: 'plain' (default), 'shutters', 'arch',
 *   'bay' or 'brick'
 * @property {'cream' | 'ochre' | 'bays' | 'keep' | 'striped' | 'rose' | 'yellow'} [look] colours of a plainer building, instead of those of a castle
 * @property {number[][]} [cover] ring where the buildings of the data are left out too
 * @property {CastleBlock[]} blocks
 * @property {{block: number, top: number, lantern_radius: number, lantern_wall: number,
 *   lantern_top: number}[]} domes
 * @property {{centre: number[], radius: number, wall: number, top: number, batter: number}[]} towers
 * @property {{ring: number[][], tops: number[], rails: number[], sides: [number, Side][],
 *   gallery?: boolean}[]} terraces a gallery is roofed, its first side an arcade
 * @property {{ring: number[][], foot: number, top: number}[]} chimneys
 * @property {{centre: number[], radius: number, foot: number, wall: number, top: number}[]} [belfries]
 * @property {import('./castleFront.js').Front[]} [fronts] stone fronts of churches
 */

/**
 * Outlines of the blocks and terraces standing on the ground (the towers are round, see landmarkWalls.js).
 * @param {CastleData} castle @returns {number[][][]}
 */
export function castleFootprint(castle) {
  return [...castle.blocks, ...castle.terraces, ...(castle.fronts ?? [])].map((part) => part.ring);
}

/**
 * Whether a point lies in a castle (its building of the data is then left out).
 * @param {CastleData[]} castles @param {number} x @param {number} y
 */
export function insideCastle(castles, x, y) {
  return castles.some(
    (c) =>
      [...castleFootprint(c), ...(c.cover ? [c.cover] : [])].some((ring) =>
        insideRings([ring.flat()], x, y),
      ) || c.towers.some((t) => Math.hypot(x - t.centre[0], y - t.centre[1]) < t.radius),
  );
}

/**
 * A wall of `length` cut into stretches of plain render and columns of windows: [from, to, whether it has
 * windows], in metres along it.
 * @param {number} length @param {number[]} windows middles of the columns, in order @param {number} width
 * @returns {[number, number, boolean][]}
 */
export function wallStretches(length, windows, width) {
  /** @type {[number, number, boolean][]} */ const out = [];
  let from = 0;
  for (const middle of windows) {
    const start = Math.max(from, middle - width / 2),
      end = Math.min(length, middle + width / 2);
    if (start > from) out.push([from, start, false]);
    out.push([start, end, true]);
    from = end;
  }
  if (from < length) out.push([from, length, false]);
  return out;
}

/**
 * The slopes of a hipped roof, as rings of [x, y, z]: its eaves `overhang` out of the walls, its ridge halfway
 * between sides 0 and 2. An end without a hip keeps an upright gable, the third value of its ring's pair.
 * @param {CastleBlock} block @param {number} overhang
 * @returns {{slopes: number[][][], gables: number[][][]}}
 */
export function hippedRoof({ ring, eave, ridge, hips }, overhang) {
  const top = ridge ?? eave;
  const [a, b, , d] = ring;
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]),
    depth = Math.hypot(d[0] - a[0], d[1] - a[1]);
  const along = [(b[0] - a[0]) / length, (b[1] - a[1]) / length],
    across = [(d[0] - a[0]) / depth, (d[1] - a[1]) / depth];
  const at = (/** @type {number} */ s, /** @type {number} */ t, /** @type {number} */ z) => [
    a[0] + along[0] * s + across[0] * t,
    a[1] + along[1] * s + across[1] * t,
    z,
  ];
  const o = overhang;
  const [e0, e1, e2, e3] = [
    at(-o, -o, eave),
    at(length + o, -o, eave),
    at(length + o, depth + o, eave),
    at(-o, depth + o, eave),
  ];
  const right = at(hips[0] ? length - hips[0] : length + o, depth / 2, top),
    left = at(hips[1] ? hips[1] : -o, depth / 2, top);
  const slopes = [
    [e0, e1, right, left],
    [e2, e3, left, right],
  ];
  /** @type {number[][][]} */ const gables = [];
  if (hips[0]) slopes.push([e1, e2, right]);
  else gables.push([at(length, 0, eave), at(length, depth, eave), at(length, depth / 2, top)]);
  if (hips[1]) slopes.push([e3, e0, left]);
  else gables.push([at(0, depth, eave), at(0, 0, eave), at(0, depth / 2, top)]);
  return { slopes, gables };
}

/**
 * Every castle in one group.
 * @param {Ground} ground @param {CastleData[]} castles @param {CastleSettings} p
 */
export function buildCastles(ground, castles, p) {
  const group = new THREE.Group();
  for (const c of castles) group.add(castle(ground, c, p));
  return group;
}

/** @param {number[]} P @param {number[][]} q */
const quad = (P, q) => P.push(...q[0], ...q[1], ...q[2], ...q[0], ...q[2], ...q[3]);
/** @param {number[][]} ring @param {number} k */
const edge = (ring, k) => [ring[k], ring[(k + 1) % ring.length]];

/**
 * The frame of a wall seen from outside: a point `s` along it, `w` out of it, at the height z.
 * @param {number[][]} line
 */
function wallFrame([a, b]) {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const [ux, uy] = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
  return {
    length,
    at: (/** @type {number} */ s, /** @type {number} */ w) => [
      a[0] + ux * s + uy * w,
      a[1] + uy * s - ux * w,
    ],
  };
}

/** The looks without quoins. */
const PAINTED = new Set(['cream', 'bays', 'rose', 'yellow']);

/**
 * The settings of a building under its look: tiles, painted walls and white windows, or metal and bays.
 * @param {CastleData['look']} look @param {CastleSettings} p @returns {CastleSettings}
 */
export function lookSettings(look, p) {
  if (!look) return p;
  if (look === 'bays')
    return {
      ...p,
      slateColor: p.metalRoofColor,
      renderColor: p.bayWallColor,
      stoneColor: p.bayWallColor,
      jointColor: p.bayWallColor,
      woodColor: p.bayPanelColor,
      columnWidth: p.bayColumnWidth,
    };
  if (look === 'striped')
    return {
      ...p,
      slateColor: p.stripedTileColor,
      renderColor: p.stripedColor,
      stoneColor: p.stripedStoneColor,
      jointColor: p.stripedStoneColor,
      woodColor: p.stripedWoodColor,
      doorColor: p.stripedWoodColor,
      eaveOverhang: p.broadOverhang,
    };
  if (look === 'keep')
    return {
      ...p,
      slateColor: p.keepTileColor,
      renderColor: p.keepColor,
      stoneColor: p.keepStoneColor,
      jointColor: p.keepJointColor,
    };
  const shared = { ...p, slateColor: p.tileColor, woodColor: p.paintColor };
  if (look === 'rose' || look === 'yellow')
    return {
      ...shared,
      renderColor: look === 'rose' ? p.roseColor : p.yellowColor,
      stoneColor: p.creamFrameColor,
      jointColor: p.creamFrameColor,
    };
  return look === 'cream'
    ? {
        ...shared,
        renderColor: p.creamColor,
        stoneColor: p.creamFrameColor,
        jointColor: p.creamFrameColor,
        shutterColor: p.yellowShutterColor,
        columnWidth: p.broadColumnWidth,
      }
    : {
        ...shared,
        renderColor: p.ochreColor,
        stoneColor: p.ochreStoneColor,
        jointColor: p.ochreColor,
      };
}

/** One castle, one mesh for each colour or drawing. @param {Ground} ground @param {CastleData} c @param {CastleSettings} settings */
function castle(ground, c, settings) {
  const p = lookSettings(c.look, settings);
  const level = ground.h(c.level[0], c.level[1]);
  const v = (/** @type {number[]} */ [x, y], /** @type {number} */ z) => [x, level + z, -y];
  const drawn = () => /** @type {Drawn} */ ({ P: [], U: [] });
  const plain = drawn(),
    columns = drawn(),
    upperColumns = drawn(),
    quoins = drawn(),
    arches = drawn(),
    rails = drawn(),
    galleries = drawn(),
    friezes = drawn(),
    dormers = drawn(),
    broadDormers = drawn();
  /** @type {number[]} */ const slate = [];
  /** @type {number[]} */ const render = [];
  /** @type {number[]} */ const stone = [];
  /** @type {number[]} */ const brick = [];
  /** @type {number[]} */ const flat = [];
  /** @type {number[]} */ const glass = [];
  /** @type {number[]} */ const shade = [];
  /** @type {number[]} */ const wood = [];
  /** @type {number[]} */ const frontWall = [];
  /** @type {number[]} */ const frontTrim = [];
  /** @type {number[]} */ const frontDoor = [];
  // the chimneys of a building under tiles are of brick, that of a keep is rendered as its walls
  const stacks = c.look === 'keep' ? render : c.look ? brick : stone;
  const height = Math.max(
    ...c.blocks.map((b) => b.eave - b.shift),
    ...c.towers.map((t) => t.wall),
    ...c.storeys.map((s) => s[2]),
  );
  const lowest = (/** @type {number[][]} */ ring) =>
    Math.min(...ring.map(([x, y]) => ground.h(x, y))) - level - p.foundation;

  /**
   * An upright piece of a drawing, its two feet and its two tops, u from u0 to u1.
   * @param {Drawn} skin @param {number[][]} line @param {number[]} us @param {number[]} foot at each end
   * @param {number[]} tops @param {(z: number) => number} toV
   */
  const piece = (skin, [q0, q1], [u0, u1], foot, tops, toV) => {
    quad(skin.P, [v(q0, foot[0]), v(q1, foot[1]), v(q1, tops[1]), v(q0, tops[0])]);
    const [f0, f1, t0, t1] = [foot[0], foot[1], tops[0], tops[1]].map(toV);
    skin.U.push(u0, f0, u1, f1, u1, t1, u0, f0, u1, t1, u0, t0);
  };

  /**
   * A wall between two corners, its columns of windows, its arched doors.
   * @param {number[][]} line @param {number} foot @param {number[]} tops @param {Side | undefined} side
   * @param {number} shift @param {Drawn} skin the drawing of its columns
   */
  const wall = (line, foot, tops, side, shift, skin) => {
    const f = wallFrame(line);
    const topAt = (/** @type {number} */ s) => tops[0] + ((tops[1] - tops[0]) * s) / f.length;
    const toV = (/** @type {number} */ z) => (z - shift) / height;
    for (const [from, to, windows] of wallStretches(f.length, side?.windows ?? [], p.columnWidth)) {
      const ends = [f.at(from, 0), f.at(to, 0)],
        us = windows ? [0, 1] : [from / p.plainLength, to / p.plainLength];
      piece(windows ? skin : plain, ends, us, [foot, foot], [topAt(from), topAt(to)], toV);
    }
    for (const middle of side?.arches ?? []) {
      const ends = [-1, 1].map((e) => f.at(middle + (e * p.archColumn) / 2, p.relief));
      piece(
        arches,
        ends,
        [0, 1],
        [0, 0],
        [p.archDrawnHeight, p.archDrawnHeight],
        (z) => z / p.archDrawnHeight,
      );
    }
  };

  for (const block of c.blocks) {
    const { ring, eave, ridge, hips, sides, shift } = block;
    const foot = lowest(ring);
    const lengths = ring.map((_, k) => wallFrame(edge(ring, k)).length);
    ring.forEach((_, k) => {
      const line = edge(ring, k);
      wall(line, foot, [eave, eave], sides[k], shift, columns);
      const f = wallFrame(line);
      for (const opening of sides[k].openings ?? []) singleWindow(f, opening);
      for (const clock of sides[k].clocks ?? []) clockFace(f, clock);
      for (const bay of sides[k].bays ?? []) glazedArch(f, bay);
      const friezeFoot = eave - p.friezeHeight;
      // the frieze stops on either side of a clock as high as itself
      if (c.look === 'striped' && !sides[k].clocks?.some(([, z, r]) => z + r > friezeFoot)) {
        const ends = [f.at(0, p.relief / 2), f.at(f.length, p.relief / 2)];
        const toV = (/** @type {number} */ z) => (z - friezeFoot) / p.friezeHeight;
        piece(friezes, ends, [0, f.length / p.friezeLength], [friezeFoot, friezeFoot], [eave, eave], toV);
      }
      if (block.corbels) machicolations(f, block.corbels, eave);
      // the quoins, out of the wall at both ends; painted walls have none
      for (const [from, to] of PAINTED.has(c.look ?? '')
        ? []
        : [
            [-p.relief, p.quoinWidth],
            [f.length - p.quoinWidth, f.length + p.relief],
          ])
        piece(
          quoins,
          [f.at(from, p.relief), f.at(to, p.relief)],
          [0, 1],
          [foot, foot],
          [eave, eave],
          (z) => z,
        );
      if (ridge === null) return;
      const run = k % 2 ? hips[(k - 1) / 2] : lengths[1] / 2;
      for (const [middle, width] of run ? sides[k].dormers : [])
        dormer(f, middle, width, eave, (ridge - eave) / run);
    });
    if (ridge === null) continue;
    const roof = hippedRoof(block, p.eaveOverhang + (block.corbels?.[0] ?? 0));
    for (const slope of roof.slopes) fan(block.flat ? flat : slate, slope);
    for (const gable of roof.gables) fan(render, gable);
  }

  /**
   * An upright rectangle on a wall. @param {number[]} P @param {ReturnType<typeof wallFrame>} f
   * @param {number[]} span from, to along it @param {number[]} heights @param {number} out of the wall
   */
  function patch(P, f, [s0, s1], [z0, z1], out) {
    quad(P, [v(f.at(s0, out), z0), v(f.at(s1, out), z0), v(f.at(s1, out), z1), v(f.at(s0, out), z1)]);
  }

  /** A window of its own in its frame of stone. @param {ReturnType<typeof wallFrame>} f @param {number[]} opening */
  function singleWindow(f, [middle, sill, width, tall, across, up]) {
    const [left, edgeWidth] = [middle - width / 2, p.openingFrame];
    patch(
      stone,
      f,
      [left - edgeWidth, left + width + edgeWidth],
      [sill - edgeWidth, sill + tall + edgeWidth],
      p.relief / 2,
    );
    const [w, h] = [
      (width - (across - 1) * p.mullionWidth) / across,
      (tall - (up - 1) * p.mullionWidth) / up,
    ];
    for (let i = 0; i < across; i++)
      for (let j = 0; j < up; j++) {
        const [s, z] = [left + i * (w + p.mullionWidth), sill + j * (h + p.mullionWidth)];
        patch(glass, f, [s, s + w], [z, z + h], p.relief);
      }
  }

  /** Triangles of [along the wall, up, out of it]. @param {number[]} P @param {ReturnType<typeof wallFrame>} f @param {number[][]} corners */
  function onWall(P, f, corners) {
    for (const [s, z, out] of corners) P.push(...v(f.at(s, out), z));
  }

  /** A large glazed arch in its frame, cut into panes. @param {ReturnType<typeof wallFrame>} f @param {number[]} bay */
  function glazedArch(f, bay) {
    const [middle, sill, width, tall] = bay;
    const e = p.openingFrame;
    const frame = [middle, sill - e, width + 2 * e, tall + 2 * e];
    onWall(stone, f, convexFace(archOutline(frame, p.towerSegments), p.relief / 2));
    onWall(glass, f, convexFace(archOutline(bay, p.towerSegments), p.relief));
    const [w, radius] = [p.mullionWidth / 2, width / 2];
    const spring = sill + tall - radius;
    for (const share of [-0.5, 0, 0.5]) {
      const s = middle + share * width * 0.5;
      const top = spring + Math.sqrt(radius ** 2 - (s - middle) ** 2);
      patch(stone, f, [s - w, s + w], [sill, top], p.relief * 1.5);
    }
    patch(stone, f, [middle - radius, middle + radius], [spring - w, spring + w], p.relief * 1.5);
  }

  /** A clock at nine in its ring of stone. @param {ReturnType<typeof wallFrame>} f @param {number[]} clock */
  function clockFace(f, [middle, z, radius]) {
    const n = p.towerSegments;
    const disc = (/** @type {number[]} */ P, /** @type {number} */ r, /** @type {number} */ out) => {
      const rim = (/** @type {number} */ k) => {
        const a = (k / n) * 2 * Math.PI;
        return v(f.at(middle + Math.cos(a) * r, out), z + Math.sin(a) * r);
      };
      for (let k = 0; k < n; k++) P.push(...v(f.at(middle, out), z), ...rim(k), ...rim(k + 1));
    };
    disc(stone, radius + p.openingFrame, p.relief);
    disc(glass, radius, p.relief * 1.5);
    const w = p.mullionWidth / 2;
    patch(stone, f, [middle - w, middle + w], [z, z + radius * 0.8], p.relief * 2);
    patch(stone, f, [middle - radius * 0.5, middle], [z - w, z + w], p.relief * 2);
  }

  /**
   * The top of a wall carried out on corbels, dark between them.
   * @param {ReturnType<typeof wallFrame>} f @param {number[]} corbels @param {number} eave
   */
  function machicolations(f, [out, foot, head, spacing], eave) {
    patch(render, f, [-out, f.length + out], [head, eave], out);
    const under = [f.at(-out, out), f.at(-out, 0), f.at(f.length + out, 0), f.at(f.length + out, out)];
    quad(shade, under.map((q) => v(q, head))); // prettier-ignore
    patch(shade, f, [0, f.length], [(foot + head) / 2, head], p.relief / 2);
    const count = Math.round(f.length / spacing);
    for (let k = 0; k <= count; k++) {
      const middle = (k * f.length) / count;
      const [s0, s1] = [middle - p.corbelWidth / 2, middle + p.corbelWidth / 2];
      quad(stone, [
        v(f.at(s0, 0), foot),
        v(f.at(s1, 0), foot),
        v(f.at(s1, out), head),
        v(f.at(s0, out), head),
      ]);
      for (const s of [s0, s1]) stone.push(...v(f.at(s, 0), foot), ...v(f.at(s, out), head), ...v(f.at(s, 0), head)); // prettier-ignore
    }
  }

  /** @param {number[]} P @param {number[][]} ring [x, y, z] */
  function fan(P, ring) {
    for (let k = 1; k + 1 < ring.length; k++)
      for (const q of [ring[0], ring[k], ring[k + 1]]) P.push(...v(q, q[2]));
  }

  /**
   * A dormer on the wall itself, breaking the eaves: its drawn front, its cheeks and its small roof running
   * back into the slope.
   * @param {ReturnType<typeof wallFrame>} f @param {number} middle @param {number} width @param {number} eave
   * @param {number} pitch
   */
  function dormer(f, middle, width, eave, pitch) {
    const [s0, s1] = [middle - width / 2, middle + width / 2];
    const foot = eave - p.dormerSink,
      top = eave + p.dormerRise,
      peak = top + p.dormerGable;
    const skin = width > p.columnWidth ? broadDormers : dormers;
    const drawnHeight = peak - foot;
    // in front of the eaves, that would cross it
    const front = p.eaveOverhang + p.relief / 2;
    piece(
      skin,
      [f.at(s0, front), f.at(s1, front)],
      [0, 1],
      [foot, foot],
      [top, top],
      (z) => (z - foot) / drawnHeight,
    );
    skin.P.push(...v(f.at(s0, front), top), ...v(f.at(s1, front), top), ...v(f.at(middle, front), peak));
    skin.U.push(0, (top - foot) / drawnHeight, 1, (top - foot) / drawnHeight, 0.5, 1);
    // its underside
    quad(stone, [
      v(f.at(s0, front), foot),
      v(f.at(s1, front), foot),
      v(f.at(s1, 0), foot),
      v(f.at(s0, 0), foot),
    ]);
    for (const s of [s0, s1]) {
      quad(stone, [v(f.at(s, front), foot), v(f.at(s, 0), foot), v(f.at(s, 0), top), v(f.at(s, front), top)]);
      stone.push(...v(f.at(s, 0), eave), ...v(f.at(s, 0), top), ...v(f.at(s, -(top - eave) / pitch), top));
    }
    const back = -(peak - eave) / pitch,
      out = front + p.relief;
    for (const s of [s0 - p.relief, s1 + p.relief])
      quad(slate, [
        v(f.at(s, out), top),
        v(f.at(s, back), top),
        v(f.at(middle, back), peak),
        v(f.at(middle, out), peak),
      ]);
  }

  for (const { ring, tops, rails: railed, sides, gallery } of c.terraces) {
    const foot = lowest(ring);
    const own = new Map(sides);
    ring.forEach((_, k) => {
      const line = edge(ring, k),
        ends = [tops[k], tops[(k + 1) % tops.length]];
      if (gallery && k === 0) {
        const { length } = wallFrame(line);
        const toV = (/** @type {number} */ z) => z / ends[0];
        piece(galleries, line, [0, Math.round(length / p.galleryBay)], [foot, foot], ends, toV);
        return;
      }
      wall(line, foot, ends, own.get(k), 0, c.look === 'striped' ? columns : upperColumns);
      if (!railed.includes(k)) return;
      const f = wallFrame(line);
      const crest = ends.map((z) => z + p.railHeight);
      const [q0, q1] = [f.at(0, 0), f.at(f.length, 0)];
      quad(rails.P, [v(q0, ends[0]), v(q1, ends[1]), v(q1, crest[1]), v(q0, crest[0])]);
      const u = f.length / p.balusterSpacing;
      rails.U.push(0, 0, u, 0, u, 1, 0, 0, u, 1, 0, 1);
      // the coping, over and in front of the balusters
      const [i0, i1, o0, o1] = [
        f.at(0, -p.relief),
        f.at(f.length, -p.relief),
        f.at(0, p.relief),
        f.at(f.length, p.relief),
      ];
      quad(stone, [v(o0, crest[0]), v(o1, crest[1]), v(i1, crest[1]), v(i0, crest[0])]);
      const under = crest.map((z) => z - p.relief);
      quad(stone, [v(o0, under[0]), v(o1, under[1]), v(o1, crest[1]), v(o0, crest[0])]);
    });
    const plan = ring.map(([x, y]) => new THREE.Vector2(x, y));
    for (const t of THREE.ShapeUtils.triangulateShape(plan, []))
      for (const i of t) (gallery ? slate : stone).push(...v(ring[i], tops[i]));
  }

  for (const t of c.towers) roundTower(t);

  /** @param {CastleData['towers'][number]} t */
  function roundTower({ centre: [cx, cy], radius, wall: top, top: tip, batter }) {
    const n = p.towerSegments;
    const around = (/** @type {number} */ k, /** @type {number} */ r) => {
      const a = (k / n) * 2 * Math.PI;
      return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
    };
    const foot = lowest(Array.from({ length: n }, (_, k) => around(k, radius)));
    const knee = c.storeys[1][0];
    const toV = (/** @type {number} */ z) => z / height;
    const face = (2 * Math.PI * radius) / n / p.plainLength;
    const cone = [
      [radius + p.eaveOverhang, top],
      [radius * p.coneKneeRadius, top + (tip - top) * p.coneKneeHeight],
      [0, tip],
    ];
    for (let k = 0; k < n; k++) {
      const ring = (/** @type {number} */ r) => [around(k, r), around(k + 1, r)];
      const windows = k % p.towerWindowEvery === 0;
      // the foot spreads out up to the first full storey
      const [b0, b1] = ring(radius + batter),
        [q0, q1] = ring(radius);
      quad(plain.P, [v(b0, foot), v(b1, foot), v(q1, knee), v(q0, knee)]);
      const [u0, u1] = [k * face, (k + 1) * face];
      plain.U.push(u0, toV(foot), u1, toV(foot), u1, toV(knee), u0, toV(foot), u1, toV(knee), u0, toV(knee));
      piece(windows ? columns : plain, [q0, q1], windows ? [0, 1] : [u0, u1], [knee, knee], [top, top], toV);
      for (let i = 0; i + 1 < cone.length; i++) {
        const [r0, z0] = cone[i],
          [r1, z1] = cone[i + 1];
        const [a, b] = ring(r0),
          [d, e] = ring(r1);
        quad(slate, [v(a, z0), v(b, z0), v(e, z1), v(d, z1)]);
      }
    }
    spike(cx, cy, tip);
  }

  /** A thin finial over a roof. @param {number} x @param {number} y @param {number} z */
  function spike(x, y, z) {
    const s = p.finialWidth / 2;
    const ring = [[x - s, y - s], [x + s, y - s], [x + s, y + s], [x - s, y + s]]; // prettier-ignore
    ring.forEach((_, k) => {
      const [a, b] = edge(ring, k);
      slate.push(
        ...v(a, z - p.finialWidth * 2),
        ...v(b, z - p.finialWidth * 2),
        ...v([x, y], z + p.finialHeight),
      );
    });
  }

  for (const d of c.domes) {
    const { ring, eave } = c.blocks[d.block];
    const [cx, cy] = [0, 1].map((i) => (ring[0][i] + ring[2][i]) / 2);
    const half = Math.hypot(ring[1][0] - ring[0][0], ring[1][1] - ring[0][1]) / 2;
    const out = 1 + p.eaveOverhang / half;
    const steps = Array.from({ length: p.domeSteps + 1 }, (_, k) => {
      const a = (k / p.domeSteps) * (Math.PI / 2);
      return { scale: Math.cos(a) * out, z: eave + (d.top - eave) * Math.sin(a) };
    });
    const corner = (/** @type {number[]} */ q, /** @type {number} */ scale) => [
      cx + (q[0] - cx) * scale,
      cy + (q[1] - cy) * scale,
    ];
    for (let i = 0; i + 1 < steps.length; i++)
      ring.forEach((_, k) => {
        const [a, b] = edge(ring, k);
        const { scale: s0, z: z0 } = steps[i],
          { scale: s1, z: z1 } = steps[i + 1];
        quad(slate, [v(corner(a, s0), z0), v(corner(b, s0), z0), v(corner(b, s1), z1), v(corner(a, s1), z1)]);
      });
    // the lantern: posts round an open middle, under a small cap
    const sides = p.lanternSides,
      foot = d.top - p.foundation;
    const post = (/** @type {number} */ k, /** @type {number} */ r) => {
      const a = (k / sides) * 2 * Math.PI;
      return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
    };
    for (let k = 0; k < sides; k++) {
      const [a, b] = [post(k - p.lanternPost, d.lantern_radius), post(k + p.lanternPost, d.lantern_radius)];
      quad(stone, [v(a, foot), v(b, foot), v(b, d.lantern_wall), v(a, d.lantern_wall)]);
      const [e0, e1] = [
        post(k, d.lantern_radius + p.relief * 2),
        post(k + 1, d.lantern_radius + p.relief * 2),
      ];
      slate.push(...v(e0, d.lantern_wall), ...v(e1, d.lantern_wall), ...v([cx, cy], d.lantern_top));
      const [f0, f1] = [post(k, d.lantern_radius + p.relief), post(k + 1, d.lantern_radius + p.relief)];
      quad(stone, [v(f0, foot), v(f1, foot), v(f1, d.top + p.relief), v(f0, d.top + p.relief)]);
    }
    spike(cx, cy, d.lantern_top);
  }

  for (const { centre, radius, foot, wall: head, top } of c.belfries ?? []) {
    const [cx, cy] = centre;
    const at = (/** @type {number} */ k, /** @type {number} */ r) => {
      const a = (k / p.belfrySides) * 2 * Math.PI;
      return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
    };
    for (let k = 0; k < p.belfrySides; k++) {
      const [a, b] = [at(k - p.lanternPost, radius), at(k + p.lanternPost, radius)];
      quad(wood, [v(a, foot), v(b, foot), v(b, head), v(a, head)]);
      // the parapet at the foot of the posts, then the cap
      const [q0, q1] = [at(k, radius), at(k + 1, radius)];
      const sill = foot + (head - foot) / 3;
      quad(wood, [v(q0, foot), v(q1, foot), v(q1, sill), v(q0, sill)]);
      const [e0, e1] = [at(k, radius * p.belfryCap), at(k + 1, radius * p.belfryCap)];
      slate.push(...v(e0, head), ...v(e1, head), ...v(centre, top));
    }
    spike(cx, cy, top);
  }

  for (const front of c.fronts ?? []) {
    const f = wallFrame(edge(front.ring, 0));
    const parts = frontTriangles(front, p);
    onWall(frontWall, f, parts.wall);
    onWall(frontTrim, f, parts.trim);
    onWall(shade, f, parts.shade);
    onWall(frontDoor, f, parts.door);
    for (const clock of front.clocks) clockFace(f, clock);
  }

  for (const { ring, foot, top } of c.chimneys) {
    ring.forEach((_, k) => {
      const [a, b] = edge(ring, k);
      quad(stacks, [v(a, foot), v(b, foot), v(b, top), v(a, top)]);
    });
    quad(stacks, ring.map((q) => v(q, top))); // prettier-ignore
  }

  const group = new THREE.Group();
  group.add(
    textured(plain, wallDrawing(p.plainLength, height, c, false, p), true),
    textured(columns, wallDrawing(p.columnWidth, height, c, true, p)),
    textured(upperColumns, wallDrawing(p.columnWidth, height, c, true, p, 1)),
    lambert(slate, p.slateColor, true),
    lambert(stone, p.stoneColor, true),
  );
  const quoinMesh = textured(quoins, quoinDrawing(p));
  const { map } = /** @type {THREE.MeshLambertMaterial} */ (quoinMesh.material);
  if (map) map.wrapT = THREE.RepeatWrapping;
  group.add(quoinMesh);
  if (brick.length) group.add(lambert(brick, p.brickColor, true));
  if (glass.length) group.add(lambert(glass, p.glassColor));
  if (wood.length) group.add(lambert(wood, p.woodColor, true));
  if (frontWall.length)
    group.add(
      lambert(frontWall, p.frontColor, true),
      lambert(frontTrim, p.frontTrimColor, true),
      lambert(frontDoor, p.frontDoorColor),
    );
  if (galleries.P.length) {
    const eaves = c.terraces.find((t) => t.gallery)?.tops[0] ?? 0;
    group.add(textured(galleries, galleryDrawing(eaves, p), true));
  }
  if (friezes.P.length) group.add(textured(friezes, friezeDrawing(p), true));
  if (shade.length) group.add(lambert(shade, p.shadeColor, true));
  if (flat.length) group.add(lambert(flat, p.flatRoofColor, true));
  if (render.length) group.add(lambert(render, p.renderColor, true));
  if (arches.P.length) group.add(textured(arches, archDrawing(p)));
  if (rails.P.length) group.add(textured(rails, railDrawing(p), true));
  const front = p.dormerSink + p.dormerRise + p.dormerGable;
  if (dormers.P.length) group.add(textured(dormers, dormerDrawing(p.dormerDrawnWidth, front, 1, p)));
  if (broadDormers.P.length)
    group.add(textured(broadDormers, dormerDrawing(p.dormerDrawnWidth * 2, front, 2, p)));
  return group;
}

/**
 * A window in its frame of rough stone: the wooden casement, its mullion and its transom.
 * @param {CanvasRenderingContext2D} g @param {number} x middle @param {number} sill @param {number} head
 * @param {number} width @param {CastleSettings} p
 */
function window(g, x, sill, head, width, p) {
  const t = p.texel;
  g.fillStyle = p.stoneColor;
  g.fillRect(x - width / 2 - p.frame, sill - p.frame, width + 2 * p.frame, head - sill + 2 * p.frame);
  // the joints of the blocks of the frame
  g.fillStyle = p.jointColor;
  for (let z = sill; z < head; z += p.courseHeight)
    for (const side of [x - width / 2 - p.frame, x + width / 2]) g.fillRect(side, z, p.frame, t);
  g.fillStyle = p.woodColor;
  g.fillRect(x - width / 2, sill, width, head - sill);
  g.fillStyle = p.glassColor;
  const pane = (width - 3 * t) / 2;
  const transom = sill + (head - sill) * p.transom;
  for (const left of [x - width / 2 + t, x + t / 2]) {
    g.fillRect(left, sill + t, pane, transom - sill - t);
    g.fillRect(left, transom + t, pane, head - transom - 2 * t);
  }
}

/**
 * A window between its open shutters.
 * @param {CanvasRenderingContext2D} g @param {number} x middle @param {number} sill @param {number} head
 * @param {number} width @param {CastleSettings} p
 */
function shutteredWindow(g, x, sill, head, width, p) {
  window(g, x, sill, head, width, p);
  g.fillStyle = p.shutterColor;
  for (const left of [x - width / 2 - p.shutterWidth, x + width / 2])
    g.fillRect(left, sill, p.shutterWidth, head - sill);
}

/**
 * A window under an arch, its casements between mullions.
 * @param {CanvasRenderingContext2D} g @param {number} x middle @param {number} sill @param {number} head
 * @param {number} width @param {CastleSettings} p
 */
function archedWindow(g, x, sill, head, width, p) {
  archedOpening(g, x, sill, width, head - sill, p.glassColor, p.frame, p.stoneColor);
  g.fillStyle = p.woodColor;
  for (const share of [-0.25, 0, 0.25])
    g.fillRect(x + share * width - p.texel / 2, sill, p.texel, head - sill - width / 4);
  g.fillRect(x - width / 2, head - width / 2, width, p.texel);
}

/**
 * A glazed bay between two pillars: the glass over a solid panel.
 * @param {CanvasRenderingContext2D} g @param {number} x middle @param {number} sill @param {number} head
 * @param {number} width @param {CastleSettings} p
 */
function glazedBay(g, x, sill, head, width, p) {
  const panel = (head - sill) * p.bayPanelShare;
  g.fillStyle = p.woodColor;
  g.fillRect(x - width / 2, sill, width, panel);
  g.fillStyle = p.glassColor;
  g.fillRect(x - width / 2, sill + panel + p.texel, width, head - sill - panel - p.texel);
}

/**
 * A window over a panel of brick.
 * @param {CanvasRenderingContext2D} g @param {number} x middle @param {number} sill @param {number} head
 * @param {number} width @param {CastleSettings} p
 */
function brickWindow(g, x, sill, head, width, p) {
  window(g, x, sill, head, width, p);
  g.fillStyle = p.brickColor;
  g.fillRect(x - width / 2, sill - p.frame - p.texel, width, p.frame);
}

const WINDOWS = {
  plain: window,
  shutters: shutteredWindow,
  arch: archedWindow,
  bay: glazedBay,
  brick: brickWindow,
};

/**
 * A length of wall: render between the string courses, with a window on each storey or none.
 * @param {number} width @param {number} height @param {CastleData} castle @param {boolean} windows
 * @param {CastleSettings} p @param {number} [first] the lowest storey with windows: the openings of the cellars
 * would show cut by the terraces
 */
function wallDrawing(width, height, { storeys, shapes, look }, windows, p, first = 0) {
  const { c, g } = canvasOf(width, height, p.texel);
  g.fillStyle = p.renderColor;
  g.fillRect(0, 0, width, height);
  if (look === 'striped') {
    g.fillStyle = p.stoneColor;
    for (let z = 0; z < height; z += p.stripeSpacing) g.fillRect(0, z, width, p.stripeHeight);
  }
  for (const [k, [course, sill, head, opening]] of storeys.entries()) {
    g.fillStyle = p.stoneColor;
    g.fillRect(0, course, width, p.bandHeight);
    g.fillStyle = p.jointColor;
    g.fillRect(0, course - p.texel, width, p.texel);
    const draw = WINDOWS[/** @type {keyof typeof WINDOWS} */ (shapes?.[k] ?? 'plain')];
    if (windows && k >= first) draw(g, width / 2, sill, head, opening, p);
  }
  return c;
}

/** Two courses of rough quoins, one metre high together. @param {CastleSettings} p */
function quoinDrawing(p) {
  const { c, g } = canvasOf(p.quoinWidth, 1, p.texel);
  g.fillStyle = p.stoneColor;
  g.fillRect(0, 0, p.quoinWidth, 1);
  g.fillStyle = p.jointColor;
  g.fillRect(0, 0, p.quoinWidth, p.texel);
  g.fillRect(0, 0.5, p.quoinWidth, p.texel);
  return c;
}

/** An arched door in its frame of stone. @param {CastleSettings} p */
function archDrawing(p) {
  const { c, g } = canvasOf(p.archColumn, p.archDrawnHeight, p.texel);
  g.fillStyle = p.renderColor;
  g.fillRect(0, 0, p.archColumn, p.archDrawnHeight);
  archedOpening(g, p.archColumn / 2, 0, p.archWidth, p.archHeight, p.doorColor, p.frame, p.stoneColor);
  return c;
}

/** One bay of a gallery: an arch, then an open floor between two columns. @param {number} height @param {CastleSettings} p */
function galleryDrawing(height, p) {
  const { c, g } = canvasOf(p.galleryBay, height, p.texel);
  g.fillStyle = p.stoneColor;
  g.fillRect(0, 0, p.galleryBay, height);
  const open = p.galleryBay - p.galleryColumn;
  archedOpening(
    g,
    p.galleryBay / 2,
    0,
    open,
    p.galleryFloor - p.galleryColumn,
    p.shadeColor,
    0,
    p.stoneColor,
  );
  g.fillStyle = p.shadeColor;
  g.fillRect(p.galleryColumn / 2, p.galleryFloor, open, height - p.galleryFloor - p.galleryColumn / 2);
  g.fillStyle = p.glassColor;
  g.fillRect(p.galleryColumn / 2, p.galleryFloor + p.railHeight, open, p.texel);
  return c;
}

/** One length of the frieze under the eaves: two diamonds, then a wooden bracket. @param {CastleSettings} p */
function friezeDrawing(p) {
  const { c, g } = canvasOf(p.friezeLength, p.friezeHeight, p.texel / 2);
  g.fillStyle = p.renderColor;
  g.fillRect(0, 0, p.friezeLength, p.friezeHeight);
  g.fillStyle = p.stoneColor;
  g.fillRect(0, 0, p.friezeLength, p.texel);
  g.fillStyle = p.woodColor;
  g.fillRect(0, 0, p.friezeLength / 6, p.friezeHeight);
  g.fillRect(0, p.friezeHeight - p.texel, p.friezeLength, p.texel);
  g.fillStyle = p.glassColor;
  const half = p.friezeHeight / 3;
  for (const share of [0.4, 0.8]) {
    const [x, z] = [share * p.friezeLength, p.friezeHeight / 2];
    g.beginPath();
    g.moveTo(x, z - half);
    g.lineTo(x + half * 0.6, z);
    g.lineTo(x, z + half);
    g.lineTo(x - half * 0.6, z);
    g.fill();
  }
  return c;
}

/** One baluster between its rails. @param {CastleSettings} p */
function railDrawing(p) {
  const { c, g } = canvasOf(p.balusterSpacing, p.railHeight, p.texel);
  g.fillStyle = p.shadeColor;
  g.fillRect(0, 0, p.balusterSpacing, p.railHeight);
  g.fillStyle = p.stoneColor;
  g.fillRect(0, 0, p.balusterSpacing / 2, p.railHeight);
  g.fillRect(0, 0, p.balusterSpacing, p.texel);
  g.fillRect(0, p.railHeight - p.texel, p.balusterSpacing, p.texel);
  return c;
}

/**
 * The front of a dormer: its windows side by side under the pediment.
 * @param {number} width @param {number} height @param {number} count @param {CastleSettings} p
 */
function dormerDrawing(width, height, count, p) {
  const { c, g } = canvasOf(width, height, p.texel);
  g.fillStyle = p.stoneColor;
  g.fillRect(0, 0, width, height);
  const top = p.dormerSink + p.dormerRise;
  for (let k = 0; k < count; k++)
    window(g, (width * (k + 0.5)) / count, p.frame, top - p.frame * 2, p.dormerWindow, p);
  // the cornice under the pediment
  g.fillStyle = p.jointColor;
  g.fillRect(0, top - p.texel, width, p.texel);
  return c;
}
