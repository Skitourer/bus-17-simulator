// @ts-check
/**
 * The Église Saint-Ferjus of La Tronche (#298), a church of the style "aisled": a tall nave and its round
 * apse rising over low aisles and annexes with lean-to roofs, the square tower with its belfry, and a facade
 * of two storeys: an order of pilasters across the nave and the aisles, a niche on each side of the door, then
 * the upper storey of the nave with its clock and its pediment.
 */
import * as THREE from 'three';
import { crossOn, frameOf, quoins, stepsMesh } from './churchParts.js';
import { archedOpening, canvasOf, clockOn, lambert, runningLengths, textured } from './drawing.js';

/** @typedef {import('./ground.js').Ground} Ground */
/** @typedef {import('./church.js').ChurchData} ChurchData */
/** @typedef {import('../settings/settings.js').Settings['churches']} ChurchSettings */
/** @typedef {(x: number, y: number, z: number) => number[]} Place */
/** @typedef {{P: number[], U: number[]}} Drawn */

/**
 * The front of the nave, from its left foot round by its right one: its walls, the pediment standing out
 * over them; [along the facade, height] (m).
 * @param {number} width of the nave @param {number} base foot of the walls @param {number} top of the pediment
 * @param {ChurchSettings['aisled']} a
 * @returns {number[][]}
 */
export function naveFront(width, base, top, a) {
  const out = a.pedimentOverhang,
    under = a.pedimentBase - a.corniceHeight;
  return [
    [0, base],
    [width, base],
    [width, under],
    [width + out, under],
    [width + out, a.pedimentBase],
    [width / 2, top],
    [-out, a.pedimentBase],
    [-out, under],
    [0, under],
  ];
}

/** @param {number[]} P @param {number[][]} q four corners */
const quad = (P, q) => P.push(...q[0], ...q[1], ...q[2], ...q[0], ...q[2], ...q[3]);

/**
 * The church.
 * @param {Ground} ground @param {ChurchData} c @param {ChurchSettings} p
 */
export function aisledChurch(ground, c, p) {
  const a = p.aisled,
    base = -a.foundation;
  const low = Math.min(...c.outline.map(([x, y]) => ground.h(x, y)));
  /** @type {Place} */
  const v = (x, y, z) => [x, low + z, -y];
  const nave = frameOf(c.nave);
  const on = (/** @type {number} */ s, /** @type {number} */ w, /** @type {number} */ z) =>
    v(nave.o[0] + nave.a[0] * s + nave.b[0] * w, nave.o[1] + nave.a[1] * s + nave.b[1] * w, z);
  /** @type {number[]} */ const roof = [];
  /** @type {number[]} */ const stone = [];
  /** @type {number[]} */ const render = [];

  // the nave and its apse, one tall wall with a window high in each bay
  /** @type {Drawn} */ const tall = { P: [], U: [] };
  const [q0, q1, q2, q3] = c.nave;
  wallsAlong(tall, [q1, q2], base, c.eave, a.bayLength, v);
  wallsAlong(tall, [q3, q0], base, c.eave, a.bayLength, v);
  if (c.apse) {
    const ring = [...c.apse.ring, c.apse.ring[0]];
    wallsAlong(tall, ring, base, c.eave, a.bayLength, v);
    const apex = v(c.apse.apex[0], c.apse.apex[1], c.apse.top);
    for (const [k, [x, y]] of c.apse.ring.entries())
      roof.push(...v(x, y, c.eave), ...v(ring[k + 1][0], ring[k + 1][1], c.eave), ...apex);
  }
  // the two slopes of the nave, from behind its front to the apse
  const drop = ((c.ridge - c.eave) / (nave.wa / 2)) * p.eaveOverhang;
  for (const [out, half] of [
    [-p.eaveOverhang, nave.wa / 2],
    [nave.wa + p.eaveOverhang, nave.wa / 2],
  ])
    quad(roof, [
      on(out, 0, c.eave - drop),
      on(out, nave.wb, c.eave - drop),
      on(half, nave.wb, c.ridge),
      on(half, 0, c.ridge),
    ]);

  // the aisles and the annexes: walls up to their lean-to roofs, with their own windows
  /** @type {Drawn} */ const lowWalls = { P: [], U: [] };
  for (const { ring } of c.aisles ?? []) {
    const lengths = runningLengths(ring);
    const tallest = a.lowerWall + a.foundation;
    for (const [k, [x0, y0, z0]] of ring.entries()) {
      const [x1, y1, z1] = ring[(k + 1) % ring.length];
      quad(lowWalls.P, [v(x0, y0, base), v(x1, y1, base), v(x1, y1, z1), v(x0, y0, z0)]);
      const u0 = lengths[k] / a.bayLength,
        u1 = lengths[k + 1] / a.bayLength,
        h0 = (z0 + a.foundation) / tallest,
        h1 = (z1 + a.foundation) / tallest;
      lowWalls.U.push(u0, 0, u1, 0, u1, h1, u0, 0, u1, h1, u0, h0);
    }
    const flat = ring.map(([x, y]) => new THREE.Vector2(x, y));
    for (const t of THREE.ShapeUtils.triangulateShape(flat, []))
      for (const i of t) roof.push(...v(ring[i][0], ring[i][1], ring[i][2]));
  }

  // the front of the nave, and the lower one of an aisle on each side, set back from it
  const d = -p.facadeDepth;
  /** @type {Drawn} */ const front = { P: [], U: [] };
  const contour = naveFront(nave.wa, base, a.pedimentTop, a);
  const out = a.pedimentOverhang,
    across = nave.wa + 2 * out;
  for (const t of THREE.ShapeUtils.triangulateShape(
    contour.map(([s, z]) => new THREE.Vector2(s, z)),
    [],
  ))
    for (const i of t) {
      const [s, z] = contour[i];
      front.P.push(...on(s, d, z));
      front.U.push((s + out) / across, (z + a.foundation) / (a.pedimentTop + a.foundation));
    }
  // its thickness: the returns of its cornice and of its rakes
  for (const [k, [s0, z0]] of contour.entries()) {
    const [s1, z1] = contour[(k + 1) % contour.length];
    quad(k === 1 || k === 8 ? render : stone, [
      on(s0, d, z0),
      on(s1, d, z1),
      on(s1, a.frontDepth, z1),
      on(s0, a.frontDepth, z0),
    ]);
  }
  /** @type {Drawn} */ const sides = { P: [], U: [] };
  const back = a.sideSetback,
    wide = a.sideWidth;
  for (const [near, far] of [
    [nave.wa, nave.wa + wide],
    [0, -wide],
  ]) {
    quad(sides.P, [
      on(near, back + d, base),
      on(far, back + d, base),
      on(far, back + d, a.atticTop),
      on(near, back + d, a.atticTop),
    ]);
    sides.U.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1);
    // the end and the top of the attic, and its back over the roof of the aisle
    const behind = back + a.frontDepth;
    quad(stone, [
      on(far, back + d, base),
      on(far, behind, base),
      on(far, behind, a.atticTop),
      on(far, back + d, a.atticTop),
    ]);
    quad(stone, [
      on(near, back + d, a.atticTop),
      on(far, back + d, a.atticTop),
      on(far, behind, a.atticTop),
      on(near, behind, a.atticTop),
    ]);
    quad(stone, [
      on(near, behind, base),
      on(far, behind, base),
      on(far, behind, a.atticTop),
      on(near, behind, a.atticTop),
    ]);
  }
  crossOn(stone, on(nave.wa / 2, 0, a.pedimentTop), a.crossHeight, nave);

  const group = new THREE.Group();
  group.add(
    textured(tall, bayDrawing(c.eave + a.foundation, a.upperSill, a.upperHeight, p), true),
    textured(lowWalls, bayDrawing(a.lowerWall + a.foundation, a.lowerSill, a.lowerHeight, p), true),
    textured(front, naveDrawing(nave.wa, p)),
    textured(sides, sideDrawing(p)),
    lambert(roof, a.roofColor, true),
    lambert(render, a.renderColor, true),
  );
  if (c.steps) group.add(lambert(stepsMesh(c.steps, v, base, a.steps, a.stepsHeight), a.stepsColor, true));
  if (c.tower) group.add(...tower(c.tower, v, stone, p));
  group.add(lambert(stone, a.stoneColor, true));
  return group;
}

/**
 * Walls along a line, from `base` up to `eave`, the drawing of a bay repeated along them.
 * @param {Drawn} w @param {number[][]} line @param {number} base @param {number} eave @param {number} bay
 * @param {Place} v
 */
function wallsAlong(w, line, base, eave, bay, v) {
  let u0 = 0;
  for (let k = 0; k + 1 < line.length; k++) {
    const [x0, y0] = line[k],
      [x1, y1] = line[k + 1];
    const u1 = u0 + Math.hypot(x1 - x0, y1 - y0) / bay;
    quad(w.P, [v(x0, y0, base), v(x1, y1, base), v(x1, y1, eave), v(x0, y0, eave)]);
    w.U.push(u0, 0, u1, 0, u1, 1, u0, 0, u1, 1, u0, 1);
    u0 = u1;
  }
}

/**
 * The tower: its four faces, the low pyramid standing far out of them, the cross on its tip.
 * @param {NonNullable<ChurchData['tower']>} t @param {Place} v @param {number[]} stone
 * @param {ChurchSettings} p
 */
function tower(t, v, stone, p) {
  const a = p.aisled;
  const f = frameOf(t.ring);
  /** @type {Drawn} */ const walls = { P: [], U: [] };
  for (const [k, [x0, y0]] of t.ring.entries()) {
    const [x1, y1] = t.ring[(k + 1) % 4];
    quad(walls.P, [
      v(x0, y0, -a.foundation),
      v(x1, y1, -a.foundation),
      v(x1, y1, t.belfry),
      v(x0, y0, t.belfry),
    ]);
    walls.U.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1);
  }
  const at = (/** @type {number} */ s, /** @type {number} */ w, /** @type {number} */ z) =>
    v(f.o[0] + f.a[0] * s + f.b[0] * w, f.o[1] + f.a[1] * s + f.b[1] * w, z);
  const o = a.towerOverhang;
  const eaves = [
    at(-o, -o, t.belfry),
    at(f.wa + o, -o, t.belfry),
    at(f.wa + o, f.wb + o, t.belfry),
    at(-o, f.wb + o, t.belfry),
  ];
  const tip = at(f.wa / 2, f.wb / 2, t.spire);
  /** @type {number[]} */ const roof = [];
  for (let k = 0; k < 4; k++) roof.push(...eaves[k], ...eaves[(k + 1) % 4], ...tip);
  /** @type {number[]} */ const soffit = [];
  quad(soffit, eaves);
  crossOn(stone, tip, a.towerCrossHeight, f);
  return [
    textured(walls, towerDrawing(f.wa, t.belfry + a.foundation, t.shaft + a.foundation, p)),
    lambert(roof, a.roofColor, true),
    lambert(soffit, a.soffitColor, true),
  ];
}

/**
 * A bay of the walls of the nave or of an aisle: render, an arched window, a stone band under the roof.
 * @param {number} height @param {number} sill over the ground @param {number} tall of the window
 * @param {ChurchSettings} p
 */
function bayDrawing(height, sill, tall, p) {
  const a = p.aisled,
    width = a.bayLength;
  const { c, g } = canvasOf(width, height, p.texel);
  g.fillStyle = a.renderColor;
  g.fillRect(0, 0, width, height);
  archedOpening(g, width / 2, sill + a.foundation, a.windowWidth, tall, p.windowColor, a.frame, a.stoneColor);
  return c;
}

/**
 * A face of the tower: render, the band at the foot of the belfry, its quoins, its louvred opening.
 * @param {number} width @param {number} height @param {number} band @param {ChurchSettings} p
 */
function towerDrawing(width, height, band, p) {
  const a = p.aisled;
  const { c, g } = canvasOf(width, height, p.texel);
  g.fillStyle = a.renderColor;
  g.fillRect(0, 0, width, height);
  g.fillStyle = a.shadeColor;
  g.fillRect(0, band - p.texel, width, 2 * p.texel);
  g.fillStyle = a.quoinColor;
  quoins(g, 0, width, band + a.belfrySill, height, a.quoinHeight, p);
  g.fillRect(0, height - a.quoinHeight, width, a.quoinHeight);
  const foot = band + a.belfrySill,
    mid = width / 2;
  archedOpening(g, mid, foot, a.belfryWidth, a.belfryHeight, p.windowColor, a.frame, a.quoinColor);
  // the slats, up to the spring of the arch
  g.fillStyle = a.stoneColor;
  for (let y = foot + a.slat; y < foot + a.belfryHeight - a.belfryWidth / 2; y += a.slat)
    g.fillRect(mid - a.belfryWidth / 2, y, a.belfryWidth, p.texel);
  return c;
}

/**
 * The lower order, on a facade drawing: the base, the entablature under its dark cornice, the attic.
 * @param {CanvasRenderingContext2D} g @param {number} x0 @param {number} width @param {ChurchSettings} p
 */
function lowerOrder(g, x0, width, p) {
  const a = p.aisled;
  g.fillStyle = a.stoneColor;
  g.fillRect(x0, 0, width, a.stepsHeight + a.foundation);
  g.fillRect(x0, a.orderTop + a.foundation, width, a.atticTop - a.orderTop);
  g.fillStyle = a.shadeColor;
  g.fillRect(x0, a.orderTop + a.corniceHeight + a.foundation, width, p.texel);
  g.fillRect(x0, a.corniceTop - a.corniceHeight + a.foundation, width, a.corniceHeight);
  g.fillRect(x0, a.atticTop + a.foundation - p.texel, width, p.texel);
}

/**
 * A pilaster with its base and its capital.
 * @param {CanvasRenderingContext2D} g @param {number} x its left edge @param {number} y0 @param {number} y1
 * @param {ChurchSettings} p
 */
function pilaster(g, x, y0, y1, p) {
  const a = p.aisled;
  g.fillStyle = a.stoneColor;
  g.fillRect(x, y0, a.pilasterWidth, y1 - y0);
  g.fillStyle = a.shadeColor;
  for (const y of [y0 + 2 * p.texel, y1 - 3 * p.texel]) g.fillRect(x, y, a.pilasterWidth, p.texel);
}

/**
 * The front of the nave: the lower order with the door under its canopy, the upper storey with the clock,
 * the pediment. The canvas is as wide as the pediment.
 * @param {number} nave its width @param {ChurchSettings} p
 */
function naveDrawing(nave, p) {
  const a = p.aisled,
    out = a.pedimentOverhang,
    width = nave + 2 * out,
    height = a.pedimentTop + a.foundation,
    mid = width / 2;
  const { c, g } = canvasOf(width, height, p.texel);
  g.fillStyle = a.renderColor;
  g.fillRect(0, 0, width, height);
  lowerOrder(g, 0, width, p);
  const entablature = a.pedimentBase - a.corniceHeight - a.friezeHeight;
  for (const x of [out, width - out - a.pilasterWidth]) {
    pilaster(g, x, a.stepsHeight + a.foundation, a.orderTop + a.foundation, p);
    pilaster(g, x, a.atticTop + a.foundation, entablature + a.foundation, p);
  }
  // the door in its frame, the canopy on it with the name of the church
  const sill = a.stepsHeight + a.foundation;
  g.fillStyle = a.stoneColor;
  g.fillRect(
    mid - a.doorWidth / 2 - a.frame,
    sill,
    a.doorWidth + 2 * a.frame,
    a.canopyTop + a.foundation - sill,
  );
  g.fillStyle = a.doorColor;
  g.fillRect(mid - a.doorWidth / 2, sill, a.doorWidth, a.doorHeight);
  g.fillStyle = a.shadeColor;
  g.fillRect(mid - p.texel / 2, sill, p.texel, a.doorHeight);
  g.fillRect(mid - a.canopyWidth / 2, a.canopyTop + a.foundation - 2 * p.texel, a.canopyWidth, 2 * p.texel);
  g.fillRect(mid - a.doorWidth / 2, sill + a.doorHeight + 2 * p.texel, a.doorWidth, p.texel);
  clockOn(
    g,
    mid,
    a.clockHeight + a.foundation,
    {
      radius: a.clockRadius,
      ring: a.clockRing,
      stone: a.stoneColor,
      dial: a.dialColor,
      marks: p.windowColor,
    },
    p.texel,
  );
  // the upper entablature, the cornice under the pediment and its rakes
  g.fillStyle = a.stoneColor;
  g.fillRect(0, entablature + a.foundation, width, a.friezeHeight + a.corniceHeight);
  g.fillStyle = a.shadeColor;
  g.fillRect(0, a.pedimentBase - a.corniceHeight + a.foundation, width, p.texel);
  g.strokeStyle = a.stoneColor;
  g.lineWidth = 2 * a.corniceHeight;
  g.beginPath();
  g.moveTo(0, a.pedimentBase + a.foundation);
  g.lineTo(mid, height);
  g.lineTo(width, a.pedimentBase + a.foundation);
  g.stroke();
  return c;
}

/**
 * The front of an aisle, from the nave to its corner: the lower order, a niche between two pilasters.
 * @param {ChurchSettings} p
 */
function sideDrawing(p) {
  const a = p.aisled,
    width = a.sideWidth;
  const { c, g } = canvasOf(width, a.atticTop + a.foundation, p.texel);
  g.fillStyle = a.renderColor;
  g.fillRect(0, 0, width, a.atticTop + a.foundation);
  lowerOrder(g, 0, width, p);
  for (const x of [-a.pilasterWidth / 2, width - a.pilasterWidth])
    pilaster(g, x, a.stepsHeight + a.foundation, a.orderTop + a.foundation, p);
  archedOpening(
    g,
    width / 2 - a.pilasterWidth / 4,
    a.nicheSill + a.foundation,
    a.nicheWidth,
    a.nicheHeight,
    a.shadeColor,
    p.texel,
    a.stoneColor,
  );
  return c;
}
