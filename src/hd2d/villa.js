// @ts-check
/**
 * The sections of the Musée Hébert of La Tronche (#298), the house of the painter Ernest Hébert: white render
 * with grey shutters under an oval window, tall glazed doors behind a porch of four pillars with its balcony,
 * the trellised front of the low gallery with its terrace and its canopy, the plainer annexes.
 */
import { canvasOf, lambert } from './drawing.js';
import { inwardNormal } from './tuscan.js';

/** @typedef {import('../settings/settings.js').Settings['mansions']} MansionSettings */
/** @typedef {MansionSettings['villa']} VillaSettings */
/** @typedef {'house' | 'housePlain' | 'houseDoor' | 'terrace' | 'terracePlain' | 'annex'} VillaSection */
/** @typedef {(x: number, y: number, z: number) => number[]} Place */
/** @typedef {{line: number[][], bays: number, eave: number}} TerraceWall */
/** @typedef {{ring: number[][], pillars: number[][][], floor: number}} Porch the slab, its front from corner 0
 * to 1, its pillars, four corners each, and the ground they stand on (m) */

/** @type {readonly string[]} */
const KINDS = ['house', 'housePlain', 'houseDoor', 'terrace', 'terracePlain', 'annex'];

/**
 * Whether a kind of section is drawn here.
 * @param {string} section @returns {section is VillaSection}
 */
export function isVilla(section) {
  return KINDS.includes(section);
}

/**
 * The places along a wall of `length` cut into `count` equal parts, its two ends included, kept `margin` inside
 * them (m).
 * @param {number} length @param {number} count @param {number} margin
 */
export function evenly(length, count, margin) {
  return Array.from({ length: count + 1 }, (_, k) => margin + (k * (length - 2 * margin)) / count);
}

/** @param {number[]} P @param {number[][]} q */
const quad = (P, q) => P.push(...q[0], ...q[1], ...q[2], ...q[0], ...q[2], ...q[3]);

/**
 * A block over a rectangle from z0 to z1, all its sides (added to `P`).
 * @param {number[]} P @param {number[][]} ring four corners [x, y] @param {number} z0 @param {number} z1
 * @param {Place} v
 */
function block(P, ring, z0, z1, v) {
  ring.forEach(([x0, y0], k) => {
    const [x1, y1] = ring[(k + 1) % 4];
    quad(P, [v(x0, y0, z0), v(x1, y1, z0), v(x1, y1, z1), v(x0, y0, z1)]);
  });
  for (const z of [z0, z1])
    quad(
      P,
      ring.map(([x, y]) => v(x, y, z)),
    );
}

/**
 * What stands on the terrace over the gallery: stone posts with iron rails between them along its edge, the
 * flat canopy behind them on thin iron posts.
 * @param {TerraceWall[]} walls @param {number[][]} outline @param {Place} v @param {MansionSettings} p
 */
export function terraces(walls, outline, v, p) {
  const r = p.villa;
  /** @type {number[]} */ const stone = [];
  /** @type {number[]} */ const iron = [];
  /** @type {number[]} */ const canopy = [];
  /** @type {number[]} */ const paving = [];
  for (const { line, bays, eave } of walls) {
    const a = line[0],
      b = line[line.length - 1];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const [dx, dy] = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
    const [nx, ny] = inwardNormal(outline, a, b);
    /** the rectangle from `s0` to `s1` along the wall, `w0` to `w1` into the building */
    const rect = (/** @type {number[]} */ [s0, s1], /** @type {number[]} */ [w0, w1]) =>
      [
        [s0, w0],
        [s1, w0],
        [s1, w1],
        [s0, w1],
      ].map(([s, w]) => [a[0] + dx * s + nx * w, a[1] + dy * s + ny * w]);
    const half = r.postWidth / 2,
      thin = r.ironWidth / 2,
      top = eave + r.railHeight,
      under = eave + r.canopyHeight;
    for (const s of evenly(length, 2 * bays, half)) {
      block(stone, rect([s - half, s + half], [0, r.postWidth]), eave, top, v);
      block(iron, rect([s - thin, s + thin], [r.canopyFront, r.canopyFront + r.ironWidth]), eave, under, v);
    }
    for (const z of [top - r.ironWidth, (eave + top) / 2, eave + 2 * r.ironWidth])
      block(iron, rect([0, length], [half - thin, half + thin]), z - r.ironWidth, z, v);
    // the paving, a hair over the flat top of the walls
    block(paving, rect([0, length], [0, r.terraceDepth]), eave, eave + r.ironWidth / 2, v);
    const back = r.canopyFront + r.canopyDepth;
    block(
      canopy,
      rect([0, length], [r.canopyFront - r.postWidth, back]),
      under,
      under + r.canopyThickness,
      v,
    );
  }
  if (!stone.length) return [];
  return [
    lambert(stone, r.stoneColor, true),
    lambert(iron, r.ironColor, true),
    lambert(canopy, r.canopyColor, true),
    lambert(paving, r.pavingColor, true),
  ];
}

/**
 * The porches: a balcony on square pillars, its slab and its balustrade of stone.
 * @param {Porch[]} porches @param {Place} v @param {MansionSettings} p
 */
export function porchMeshes(porches, v, p) {
  const r = p.villa;
  /** @type {number[]} */ const stone = [];
  for (const { ring, pillars, floor } of porches) {
    const top = floor + r.stringTop;
    for (const pillar of pillars) block(stone, pillar, floor - r.foundation, top - r.slabHeight, v);
    block(stone, ring, top - r.slabHeight, top, v);
    // the balustrade: a hand rail on balusters along the front and the two sides
    const rail = top + r.railHeight;
    for (const [a, b] of [
      [ring[3], ring[0]],
      [ring[0], ring[1]],
      [ring[1], ring[2]],
    ]) {
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const [dx, dy] = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
      const [nx, ny] = inwardNormal(ring, a, b);
      const bar = (/** @type {number} */ s0, /** @type {number} */ s1, /** @type {number} */ wide) =>
        [
          [s0, 0],
          [s1, 0],
          [s1, wide],
          [s0, wide],
        ].map(([s, w]) => [a[0] + dx * s + nx * w, a[1] + dy * s + ny * w]);
      block(stone, bar(0, length, 2 * r.balusterWidth), rail - r.balusterWidth, rail, v);
      const count = Math.max(1, Math.round(length / r.balusterSpacing)),
        half = r.balusterWidth / 2;
      for (const s of evenly(length, count, half))
        block(stone, bar(s - half, s + half, r.balusterWidth), top, rail - r.balusterWidth, v);
    }
  }
  return stone.length ? [lambert(stone, r.stoneColor, true)] : [];
}

/**
 * A bay of a section, `height` from the foot of the walls.
 * @param {VillaSection} section @param {number} width @param {number} height @param {number} foot
 *   height of its ground in the drawing @param {MansionSettings} p
 */
export function villaDrawing(section, width, height, foot, p) {
  const r = p.villa;
  const { c, g } = canvasOf(width, height, p.texel);
  const x = width / 2;
  g.fillStyle = r.wallColor;
  g.fillRect(0, 0, width, height);
  g.fillStyle = r.stoneColor;
  g.fillRect(0, 0, width, foot + r.plinthHeight);
  if (section === 'terrace' || section === 'terracePlain') {
    // the trellis on the wall, up to the stone edge of the terrace
    g.fillStyle = r.trellisColor;
    const top = height - r.slabHeight;
    for (let s = 0; s < width; s += r.trellis) g.fillRect(s, foot + r.plinthHeight, p.texel, top - foot);
    for (let z = foot + r.plinthHeight; z < top; z += r.trellis) g.fillRect(0, z, width, p.texel);
    g.fillStyle = r.stoneColor;
    g.fillRect(0, top, width, r.slabHeight);
    g.fillStyle = r.shadeColor;
    g.fillRect(0, top, width, p.texel);
    if (section === 'terrace') {
      const half = r.windowWidth / 2 + r.shutterWidth;
      g.fillStyle = r.wallColor;
      g.fillRect(x - half, foot + r.plinthHeight, 2 * half, top - foot - r.plinthHeight - p.texel);
      shuttered(g, x, foot + r.doorSill, r.doorHeight, p);
    }
    return c;
  }
  // the cornice under the eaves, over a line of shade
  g.fillStyle = r.stoneColor;
  g.fillRect(0, height - r.corniceHeight, width, r.corniceHeight);
  g.fillStyle = r.shadeColor;
  g.fillRect(0, height - r.corniceHeight, width, p.texel);
  if (section === 'annex') {
    framed(g, x, foot + r.annexLowerSill, r.annexWidth, r.annexLowerHeight, p);
    framed(g, x, foot + r.annexUpperSill, r.annexWidth, r.annexUpperHeight, p);
    return c;
  }
  g.fillStyle = r.stoneColor;
  g.fillRect(0, foot + r.stringTop - 2 * p.texel, width, 2 * p.texel);
  g.fillStyle = r.shadeColor;
  g.fillRect(0, foot + r.stringTop - 3 * p.texel, width, p.texel);
  if (section === 'housePlain') return c;
  if (section === 'houseDoor') shuttered(g, x, foot + r.doorSill, r.doorHeight, p);
  else shuttered(g, x, foot + r.lowerSill, r.lowerHeight, p);
  shuttered(g, x, foot + r.stringTop, r.upperHeight, p);
  // the oval window of the attic
  for (const [grow, colour] of /** @type {[number, string][]} */ ([
    [r.frame, r.stoneColor],
    [0, p.windowColor],
  ])) {
    g.fillStyle = colour;
    g.beginPath();
    g.ellipse(x, foot + r.ovalHeight, r.ovalWidth / 2 + grow, r.ovalWidth / 3 + grow, 0, 0, 2 * Math.PI);
    g.fill();
  }
  return c;
}

/**
 * A window or a glazed door between open shutters, its sill at y, its blind half down.
 * @param {CanvasRenderingContext2D} g @param {number} x middle @param {number} y @param {number} height
 * @param {MansionSettings} p
 */
function shuttered(g, x, y, height, p) {
  const r = p.villa,
    half = r.windowWidth / 2;
  for (const left of [x - half - r.shutterWidth, x + half]) {
    g.fillStyle = r.shutterColor;
    g.fillRect(left, y, r.shutterWidth, height);
    g.fillStyle = r.shutterShade;
    for (const z of [y, y + height / 2, y + height - p.texel]) g.fillRect(left, z, r.shutterWidth, p.texel);
  }
  // the lintel and its keystone
  g.fillStyle = r.shadeColor;
  g.fillRect(x - half, y + height, r.windowWidth, r.frame);
  g.fillRect(x - r.frame, y + height, 2 * r.frame, 2 * r.frame);
  panes(g, x, y, r.windowWidth, height, p);
  g.fillStyle = r.blindColor;
  g.fillRect(x - half, y + height * (1 - r.blind), r.windowWidth, height * r.blind);
}

/**
 * A window in a flat stone frame, its sill at y.
 * @param {CanvasRenderingContext2D} g @param {number} x middle @param {number} y @param {number} width
 * @param {number} height @param {MansionSettings} p
 */
function framed(g, x, y, width, height, p) {
  const r = p.villa;
  g.fillStyle = r.stoneColor;
  g.fillRect(x - width / 2 - r.frame, y - r.frame, width + 2 * r.frame, height + 2 * r.frame);
  panes(g, x, y, width, height, p);
}

/**
 * Two white casements of small panes.
 * @param {CanvasRenderingContext2D} g @param {number} x middle @param {number} y @param {number} width
 * @param {number} height @param {MansionSettings} p
 */
function panes(g, x, y, width, height, p) {
  const left = x - width / 2;
  g.fillStyle = p.windowColor;
  g.fillRect(left, y, width, height);
  g.fillStyle = p.villa.casementColor;
  for (const s of [left, x - p.texel / 2, left + width - p.texel]) g.fillRect(s, y, p.texel, height);
  const rows = Math.max(1, Math.round(height / p.villa.pane));
  for (let k = 0; k <= rows; k++) g.fillRect(left, y + (k * (height - p.texel)) / rows, width, p.texel);
}
