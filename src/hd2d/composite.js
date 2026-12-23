// @ts-check
/**
 * Modern buildings drawn by hand as plain volumes (#298), from the `composites` of
 * data/grenoble/landmarks.json, such as the Musée de Grenoble (1994). White panels with their joints, glass
 * between mullions, metal roofs, windows laid on the walls, and curved roofs on glazed sides; grey concrete,
 * strips of windows between coloured fins, tall doors and stairs climbing along a wall; courses of stone,
 * tinted glass between light mullions, fluted concrete, solar panels and the letters of a name.
 */
import * as THREE from 'three';
import { canvasOf, lambert, runningLengths, textured } from './drawing.js';
import { insideRings } from './ground.js';

/** @typedef {import('./ground.js').Ground} Ground */
/** @typedef {import('../settings/settings.js').Settings['composites']} CompositeSettings */
/** @typedef {{P: number[], U: number[]}} Drawn positions and drawing coordinates */

/**
 * @typedef {object} Prism
 * @property {number[][]} ring [x, y] @property {number | null} foot null: on the ground @property {number} top
 * @property {string} skin 'panel' | 'glass' | 'stone' | 'metal' | 'white' | 'concrete' | 'slate' | 'solar'
 * @property {number[][]} [cap] its top ring when its walls lean, corner for corner
 * @property {number[]} [tops] the height of its top over each corner when it slopes
 */
/**
 * @typedef {object} CompositeData
 * @property {string} name @property {number[]} level [x, y] of the ground its heights start from
 * @property {number[][]} [cover] ring where the buildings of the data are left out too
 * @property {Prism[]} prisms
 * @property {{line: number[][], foot: number, top: number, skin?: string, text?: string}[]} panes windows,
 * from left to right from outside: 'glass' (default), 'fins', 'doors', 'stairs', 'tinted', 'flutes',
 * or 'letters' (white) and 'dark_letters', which read `text`
 * @property {{ring: number[][], foot: number, eave: number, ridge: number}[]} vaults curved roofs on glazed
 * sides, the ridge halfway between corners 0-1 and 2-3
 */

/**
 * Outlines of the volumes standing on the ground.
 * @param {CompositeData} composite @returns {number[][][]}
 */
export function compositeFootprint(composite) {
  return composite.prisms.filter((prism) => prism.foot === null).map((prism) => prism.ring);
}

/**
 * Whether a point lies in a composite building (its building of the data is then left out).
 * @param {CompositeData[]} composites @param {number} x @param {number} y
 */
export function insideComposite(composites, x, y) {
  return composites.some((c) =>
    [...compositeFootprint(c), ...(c.cover ? [c.cover] : [])].some((ring) =>
      insideRings([ring.flat()], x, y),
    ),
  );
}

/**
 * Cross-section of a curved roof from one eave over the ridge to the other: [share of the way across, height],
 * a parabola.
 * @param {number} eave @param {number} ridge @param {number} steps
 * @returns {number[][]}
 */
export function vaultSection(eave, ridge, steps) {
  return Array.from({ length: steps + 1 }, (_, k) => {
    const share = k / steps;
    return [share, eave + (ridge - eave) * 4 * share * (1 - share)];
  });
}

/**
 * The two ends of a window moved out of its wall, to its right when it goes from left to right from outside.
 * @param {number[][]} line @param {number} distance
 */
export function paneLine([a, b], distance) {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const out = [(b[1] - a[1]) / length, -(b[0] - a[0]) / length];
  return [a, b].map(([x, y]) => [x + out[0] * distance, y + out[1] * distance]);
}

/**
 * Every composite building in one group.
 * @param {Ground} ground @param {CompositeData[]} composites @param {CompositeSettings} p
 */
export function buildComposites(ground, composites, p) {
  const group = new THREE.Group();
  for (const c of composites) group.add(composite(ground, c, p));
  return group;
}

/** @param {number[]} P @param {number[][]} q */
const quad = (P, q) => P.push(...q[0], ...q[1], ...q[2], ...q[0], ...q[2], ...q[3]);

/** @param {Ground} ground @param {CompositeData} c @param {CompositeSettings} p */
function composite(ground, c, p) {
  const level = ground.h(c.level[0], c.level[1]);
  const v = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) => [x, level + z, -y];
  /** @type {Drawn} */ const panels = { P: [], U: [] };
  /** @type {Drawn} */ const glass = { P: [], U: [] };
  /** @type {Drawn} */ const stone = { P: [], U: [] };
  /** @type {Record<string, Drawn>} */ const strips = {
    fins: { P: [], U: [] },
    doors: { P: [], U: [] },
    stairs: { P: [], U: [] },
    tinted: { P: [], U: [] },
    flutes: { P: [], U: [] },
  };
  /** @type {THREE.Mesh[]} the names, each with its own drawing */ const names = [];
  /** @type {number[]} */ const metal = [];
  /** @type {number[]} */ const concrete = [];
  /** @type {number[]} */ const slate = [];
  /** @type {number[]} */ const white = [];
  /** @type {number[]} */ const solar = [];
  /** @type {Record<string, number[]>} skins of one colour */
  const plain = { metal, concrete, slate, white, solar };
  /** @type {number[]} */ const flat = [];

  /**
   * A wall drawn from `from` metres along its ring, its drawing repeated every tile.
   * @param {Drawn} skin @param {number[][]} line @param {number} from @param {number} foot @param {number} top
   * @param {number[]} tile width and height (m)
   */
  const wall = (skin, [[x0, y0], [x1, y1]], from, foot, top, [width, height]) => {
    quad(skin.P, [v(x0, y0, foot), v(x1, y1, foot), v(x1, y1, top), v(x0, y0, top)]);
    const [u0, u1] = [from / width, (from + Math.hypot(x1 - x0, y1 - y0)) / width];
    const [w0, w1] = [foot / height, top / height];
    skin.U.push(u0, w0, u1, w0, u1, w1, u0, w0, u1, w1, u0, w1);
  };
  const panelTile = [p.panelLength * 2, p.panelTile];
  const glassTile = [p.mullionSpacing, p.transomSpacing];
  const stoneTile = [p.stoneTile, p.stoneTile];
  /** @type {Record<string, number>} width of the strips drawn once over their height (m) */
  const stripTiles = {
    fins: p.finSpacing * finColours(p).length,
    doors: p.doorSpacing,
    tinted: p.tintedSpacing,
    flutes: p.fluteWidth,
  };

  for (const { ring, foot, top, skin, cap = ring, tops } of c.prisms) {
    const topAt = (/** @type {number} */ k) => tops?.[k % ring.length] ?? top;
    const lengths = runningLengths(ring);
    // a volume on the ground goes down to the lowest ground around it
    const low = foot ?? Math.min(...ring.map(([x, y]) => ground.h(x, y))) - level - p.foundation;
    ring.forEach((a, k) => {
      const b = ring[(k + 1) % ring.length];
      if (skin === 'panel') wall(panels, [a, b], lengths[k], low, top, panelTile);
      else if (skin === 'glass') wall(glass, [a, b], lengths[k], low, top, glassTile);
      else if (skin === 'stone') wall(stone, [a, b], lengths[k], low, top, stoneTile);
      else {
        const [d, e] = [cap[k], cap[(k + 1) % ring.length]];
        quad(plain[skin], [
          v(a[0], a[1], low),
          v(b[0], b[1], low),
          v(e[0], e[1], topAt(k + 1)),
          v(d[0], d[1], topAt(k)),
        ]);
      }
    });
    // the underside only shows on a roof standing out of what carries it
    const plan = ring.map(([x, y]) => new THREE.Vector2(x, y));
    for (const t of THREE.ShapeUtils.triangulateShape(plan, []))
      for (const i of t) {
        const [x, y] = cap[i];
        (plain[skin] ?? flat).push(...v(x, y, topAt(i)));
      }
    if (skin in plain && foot !== null)
      for (const t of THREE.ShapeUtils.triangulateShape(plan, []))
        for (const i of t) plain[skin].push(...v(ring[i][0], ring[i][1], foot));
  }

  for (const { line, foot, top, skin = 'glass', text = '' } of c.panes) {
    const front = paneLine(line, p.paneOffset);
    if (skin === 'glass') wall(glass, front, 0, foot, top, glassTile);
    // a stair climbs from level to level across its whole wall, the other strips are as high as their drawing
    else if (skin === 'stairs') {
      const width = Math.hypot(line[1][0] - line[0][0], line[1][1] - line[0][1]);
      wall(strips.stairs, front, 0, foot, top, [width, p.stairLevel]);
    } else {
      const { P, U } = strips[skin] ?? { P: [], U: [] };
      const width = Math.hypot(line[1][0] - line[0][0], line[1][1] - line[0][1]);
      const u = text ? 1 : width / stripTiles[skin];
      const [[x0, y0], [x1, y1]] = front;
      quad(P, [v(x0, y0, foot), v(x1, y1, foot), v(x1, y1, top), v(x0, y0, top)]);
      U.push(0, 0, u, 0, u, 1, 0, 0, u, 1, 0, 1);
      if (text) {
        const colour = skin === 'dark_letters' ? p.slateColor : p.whiteColor;
        names.push(letters({ P, U }, letterDrawing(text, width, top - foot, colour, p)));
      }
    }
  }

  for (const { ring, foot, eave, ridge } of c.vaults) {
    const [a, b, e, d] = ring;
    const section = vaultSection(eave, ridge, p.vaultSteps);
    const across = (
      /** @type {number[]} */ from,
      /** @type {number[]} */ to,
      /** @type {number} */ share,
    ) => [from[0] + (to[0] - from[0]) * share, from[1] + (to[1] - from[1]) * share];
    wall(glass, [a, b], 0, foot, eave, glassTile);
    wall(glass, [e, d], 0, foot, eave, glassTile);
    for (let k = 0; k + 1 < section.length; k++) {
      const [s0, z0] = section[k],
        [s1, z1] = section[k + 1];
      const [a0, a1] = [across(a, d, s0), across(a, d, s1)],
        [b0, b1] = [across(b, e, s0), across(b, e, s1)];
      quad(metal, [v(a0[0], a0[1], z0), v(b0[0], b0[1], z0), v(b1[0], b1[1], z1), v(a1[0], a1[1], z1)]);
      // the ends, glazed up to the curve
      const width = Math.hypot(d[0] - a[0], d[1] - a[1]);
      for (const [q0, q1] of [
        [a0, a1],
        [b0, b1],
      ]) {
        quad(glass.P, [
          v(q0[0], q0[1], foot),
          v(q1[0], q1[1], foot),
          v(q1[0], q1[1], z1),
          v(q0[0], q0[1], z0),
        ]);
        const [u0, u1] = [(s0 * width) / glassTile[0], (s1 * width) / glassTile[0]];
        const [f, h0, h1] = [foot, z0, z1].map((z) => z / glassTile[1]);
        glass.U.push(u0, f, u1, f, u1, h1, u0, f, u1, h1, u0, h0);
      }
    }
  }

  const group = new THREE.Group();
  group.add(
    tiled(panels, panelDrawing(panelTile[0], panelTile[1], p)),
    tiled(glass, glassDrawing(glassTile[0], glassTile[1], p)),
    lambert(metal, p.metalColor, true),
    lambert(flat, p.roofColor, true),
  );
  if (concrete.length) group.add(lambert(concrete, p.concreteColor, true));
  if (slate.length) group.add(lambert(slate, p.slateColor, true));
  if (white.length) group.add(lambert(white, p.whiteColor, true));
  if (solar.length) group.add(lambert(solar, p.solarColor, true));
  if (stone.P.length) group.add(tiled(stone, stoneDrawing(p)));
  if (strips.tinted.P.length) group.add(tiled(strips.tinted, tintedDrawing(p)));
  if (strips.flutes.P.length) group.add(tiled(strips.flutes, fluteDrawing(p)));
  if (names.length) group.add(...names);
  if (strips.fins.P.length) group.add(tiled(strips.fins, finDrawing(p)));
  if (strips.doors.P.length) group.add(tiled(strips.doors, doorDrawing(p)));
  if (strips.stairs.P.length) group.add(tiled(strips.stairs, stairDrawing(p)));
  return group;
}

/** The colours of the fins, in the order they repeat. @param {CompositeSettings} p */
function finColours(p) {
  const { finRed: red, finOrange: orange, finYellow: yellow } = p;
  return [red, orange, yellow, red, red, yellow, orange, red, orange, yellow];
}

/** A drawing repeated along the walls and up them. @param {Drawn} skin @param {HTMLCanvasElement} canvas */
function tiled(skin, canvas) {
  const mesh = textured(skin, canvas, true);
  const { map } = /** @type {THREE.MeshLambertMaterial} */ (mesh.material);
  if (map) map.wrapT = THREE.RepeatWrapping;
  return mesh;
}

/** The letters of a name, nothing drawn between them. @param {Drawn} skin @param {HTMLCanvasElement} canvas */
function letters(skin, canvas) {
  const mesh = textured(skin, canvas);
  const material = /** @type {THREE.MeshLambertMaterial} */ (mesh.material);
  material.alphaTest = 0.5;
  if (material.map) material.map.minFilter = THREE.LinearMipmapLinearFilter;
  return mesh;
}

/**
 * A name in one line of capitals, as wide and as high as its place.
 * @param {string} text @param {number} width @param {number} height @param {string} colour
 * @param {CompositeSettings} p
 */
function letterDrawing(text, width, height, colour, p) {
  const { c, g } = canvasOf(width, height, p.letterTexel);
  // upright, in pixels: the letters of a canvas run down from their line
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = colour;
  g.font = `bold ${Math.round(c.height * 1.3)}px sans-serif`;
  g.textBaseline = 'alphabetic';
  g.fillText(text, 0, c.height - 1, c.width);
  return c;
}

/** Courses of pale stone of uneven heights, their joints open. @param {CompositeSettings} p */
function stoneDrawing(p) {
  const size = p.stoneTile;
  const { c, g } = canvasOf(size, size, p.texel);
  g.fillStyle = p.stoneColor;
  g.fillRect(0, 0, size, size);
  g.fillStyle = p.stoneJointColor;
  for (let y = 0, row = 0; y < size; row++) {
    g.fillRect(0, y, size, p.texel);
    y += row % 3 === 1 ? p.stoneCourse / 2 : p.stoneCourse;
  }
  return c;
}

/** One pane of tinted glass over the whole wall, a transom near its top. @param {CompositeSettings} p */
function tintedDrawing(p) {
  const { c, g } = canvasOf(p.tintedSpacing, p.tintedHeight, p.texel);
  g.fillStyle = p.tintedColor;
  g.fillRect(0, 0, p.tintedSpacing, p.tintedHeight);
  g.fillStyle = p.mullionColor;
  for (const y of [p.tintedHeight - p.tintedTransom, p.tintedHeight - 2 * p.tintedTransom - p.texel])
    g.fillRect(0, y, p.tintedSpacing, p.texel);
  g.fillStyle = p.metalColor;
  g.fillRect(0, 0, 2 * p.texel, p.tintedHeight);
  return c;
}

/** One flute of the concrete, its hollow in the shade. @param {CompositeSettings} p */
function fluteDrawing(p) {
  const { c, g } = canvasOf(p.fluteWidth, 1, p.texel);
  g.fillStyle = p.concreteColor;
  g.fillRect(0, 0, p.fluteWidth, 1);
  g.fillStyle = p.stoneJointColor;
  g.fillRect(0, 0, p.texel, 1);
  g.fillStyle = p.jointColor;
  g.fillRect(p.fluteWidth / 2, 0, p.fluteWidth / 4, 1);
  return c;
}

/**
 * Two lengths of white panels: courses of uneven heights, the upright joints staggered.
 * @param {number} width @param {number} height @param {CompositeSettings} p
 */
function panelDrawing(width, height, p) {
  const { c, g } = canvasOf(width, height, p.texel);
  g.fillStyle = p.panelColor;
  g.fillRect(0, 0, width, height);
  g.fillStyle = p.jointColor;
  // a narrow course between two broad ones
  for (let y = 0, row = 0; y < height; row++) {
    const course = row % 2 ? p.narrowCourse : p.broadCourse;
    g.fillRect(0, y, width, p.texel);
    if (row % 2 === 0)
      for (let x = (row % 4) * (p.panelLength / 4); x < width; x += p.panelLength)
        g.fillRect(x, y, p.texel, course);
    y += course;
  }
  return c;
}

/**
 * One pane of glass between its mullion and its transom.
 * @param {number} width @param {number} height @param {CompositeSettings} p
 */
function glassDrawing(width, height, p) {
  const { c, g } = canvasOf(width, height, p.texel);
  g.fillStyle = p.glassColor;
  g.fillRect(0, 0, width, height);
  g.fillStyle = p.mullionColor;
  g.fillRect(0, 0, p.texel, height);
  g.fillRect(0, 0, width, p.texel);
  return c;
}

/**
 * A strip of windows between coloured fins, some behind their blind.
 * @param {CompositeSettings} p
 */
function finDrawing(p) {
  const colours = finColours(p);
  const { c, g } = canvasOf(p.finSpacing * colours.length, p.stripHeight, p.texel);
  g.fillStyle = p.blindColor;
  g.fillRect(0, 0, p.finSpacing * colours.length, p.stripHeight);
  colours.forEach((colour, k) => {
    const x = k * p.finSpacing;
    // two windows in five are open, their glass showing
    g.fillStyle = p.glassColor;
    if (k % 5 === 1 || k % 5 === 3)
      g.fillRect(
        x + p.finWidth + p.texel,
        p.texel,
        p.finSpacing - p.finWidth - 2 * p.texel,
        p.stripHeight * 0.75,
      );
    g.fillStyle = colour;
    g.fillRect(x, 0, p.finWidth, p.stripHeight);
  });
  return c;
}

/** A tall white door in its joints, with its row of panes. @param {CompositeSettings} p */
function doorDrawing(p) {
  const { c, g } = canvasOf(p.doorSpacing, p.doorHeight, p.texel);
  g.fillStyle = p.doorColor;
  g.fillRect(0, 0, p.doorSpacing, p.doorHeight);
  g.fillStyle = p.jointColor;
  for (let y = p.doorSection; y < p.doorHeight; y += p.doorSection) g.fillRect(0, y, p.doorSpacing, p.texel);
  g.fillStyle = p.mullionColor;
  g.fillRect(0, p.doorSection * 2 + p.texel, p.doorSpacing, p.doorSection - p.texel);
  return c;
}

/** One level of a stair climbing along a wall, and the door on its landing. @param {CompositeSettings} p */
function stairDrawing(p) {
  const { c, g } = canvasOf(p.stairWidth, p.stairLevel, p.texel);
  g.fillStyle = p.concreteColor;
  g.fillRect(0, 0, p.stairWidth, p.stairLevel);
  g.fillStyle = p.metalColor;
  g.fillRect(p.stairWidth - p.stairDoor - p.texel, 0, p.stairDoor, p.stairDoor * 2);
  // the flight, one step a texel, dark under its handrail
  const run = p.stairWidth - p.stairDoor - 2 * p.texel;
  for (let x = 0; x < run; x += p.texel) {
    const y = (x / run) * p.stairLevel;
    g.fillStyle = p.slateColor;
    g.fillRect(x, y - p.texel * 2, p.texel, p.texel * 3);
    g.fillStyle = p.metalColor;
    g.fillRect(x, y + 1, p.texel, p.texel);
  }
  return c;
}
