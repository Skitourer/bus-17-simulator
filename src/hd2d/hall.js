// @ts-check
/**
 * Covered markets drawn by hand (#298), from the `halls` of data/grenoble/landmarks.json: the Halle
 * Sainte-Claire (1874). A long body on its four corners under a gabled zinc roof, with a louvred lantern
 * along the ridge; glazed gables and sides in a cast-iron frame of columns and arches above a striped brick
 * plinth, stone-framed doors in the gables, striped corner piers, and low brick annexes against it.
 */
import * as THREE from 'three';
import { canvasOf, lambert, textured } from './drawing.js';
import { insideRings } from './ground.js';

/** @typedef {import('./ground.js').Ground} Ground */
/** @typedef {import('../settings/settings.js').Settings['halls']} HallSettings */

/**
 * @typedef {object} HallData
 * @property {string} name @property {number[][]} ring four corners [x, y] (m), the gables from corner 0 to 1
 * and from 2 to 3
 * @property {number} plinth top of the brick plinth (m) @property {number} eave eaves of the long sides (m)
 * @property {number} ridge top of the gables (m) @property {number[]} lantern width and height of its louvres (m)
 * @property {{ring: number[][], height: number}[]} annexes low buildings against the body
 */

/**
 * Outline of a gable from one eave over the lantern to the other: [u from the middle, height] (m). The lower
 * and the upper slopes have the same pitch; the lantern raises the upper one by its height.
 * @param {number} width of the gable @param {number} eave @param {number} ridge @param {number[]} lantern
 * @returns {number[][]}
 */
export function gableProfile(width, eave, ridge, lantern) {
  const half = width / 2,
    inner = Math.min(lantern[0] / 2, half);
  const pitch = (ridge - lantern[1] - eave) / half;
  const foot = eave + pitch * (half - inner);
  return [
    [-half, eave],
    [-inner, foot],
    [-inner, foot + lantern[1]],
    [0, ridge],
    [inner, foot + lantern[1]],
    [inner, foot],
    [half, eave],
  ];
}

/**
 * Whether a point lies in a hall or one of its annexes (its building of the data is then left out).
 * @param {HallData[]} halls @param {number} x @param {number} y
 */
export function insideHall(halls, x, y) {
  return halls.some((h) =>
    [h.ring, ...h.annexes.map((a) => a.ring)].some((r) => insideRings([r.flat()], x, y)),
  );
}

/**
 * Every hall in one group.
 * @param {Ground} ground @param {HallData[]} halls @param {HallSettings} p
 */
export function buildHalls(ground, halls, p) {
  const group = new THREE.Group();
  for (const h of halls) group.add(hall(ground, h, p));
  return group;
}

/**
 * One hall, in a frame along its long axis: `x` from one gable to the other, `u` across from the middle.
 * @param {Ground} ground @param {HallData} h @param {HallSettings} p
 */
function hall(ground, h, p) {
  const [c0, c1, c2, c3] = h.ring;
  const centre = [(c0[0] + c1[0] + c2[0] + c3[0]) / 4, (c0[1] + c1[1] + c2[1] + c3[1]) / 4];
  const width = Math.hypot(c1[0] - c0[0], c1[1] - c0[1]);
  const length = Math.hypot(c2[0] - c1[0], c2[1] - c1[1]);
  // the long axis, from the gable c0-c1 to the gable c2-c3, and the axis across, from c0 to c1
  const X = [(c2[0] - c1[0]) / length, (c2[1] - c1[1]) / length];
  const U = [(c1[0] - c0[0]) / width, (c1[1] - c0[1]) / width];
  const low = Math.min(...h.ring.map(([x, y]) => ground.h(x, y)));
  const base = -0.5;
  /** point at `x` along, `u` across, `z` above the lowest corner, in the Three.js frame */
  const at = (/** @type {number} */ x, /** @type {number} */ u, /** @type {number} */ z) => {
    const mx = centre[0] + X[0] * x + U[0] * u,
      my = centre[1] + X[1] * x + U[1] * u;
    return [mx, low + z, -my];
  };
  /** @param {number[]} P @param {number[][]} q */
  const quad = (P, q) => P.push(...q[0], ...q[1], ...q[2], ...q[0], ...q[2], ...q[3]);
  const hl = length / 2,
    hw = width / 2;
  const profile = gableProfile(width, h.eave, h.ridge, h.lantern);

  // the gables, triangulated under their outline; both share one drawing
  /** @type {{P: number[], U: number[]}} */ const gables = { P: [], U: [] };
  const contour = [[-hw, base], [hw, base], ...profile.slice().reverse()].map(
    ([a, b]) => new THREE.Vector2(a, b),
  );
  const triangles = THREE.ShapeUtils.triangulateShape(contour, []);
  for (const x of [-hl, hl])
    for (const t of triangles)
      for (const i of t) {
        const q = contour[i];
        gables.P.push(...at(x, q.x, q.y));
        gables.U.push((q.x + hw) / width, (q.y - base) / (h.ridge - base));
      }

  // the long sides, up to the eaves
  /** @type {{P: number[], U: number[]}} */ const sides = { P: [], U: [] };
  for (const u of [-hw, hw]) {
    quad(sides.P, [at(-hl, u, base), at(hl, u, base), at(hl, u, h.eave), at(-hl, u, h.eave)]);
    sides.U.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1);
  }

  // the roof: the lower slopes, the louvred band of the lantern, the upper slopes, standing out of the walls
  const o = p.eaveOverhang;
  const pitch = (profile[1][1] - profile[0][1]) / (hw - Math.abs(profile[1][0]));
  /** @type {number[]} */ const roof = [];
  /** @type {{P: number[], U: number[]}} */ const louvres = { P: [], U: [] };
  for (const side of [-1, 1]) {
    const [, eave] = profile[0],
      [inner, foot] = profile[1],
      top = profile[2][1];
    const xs = [-hl - o, hl + o];
    const edge = side * (hw + o),
      lip = side * (Math.abs(inner) + o);
    quad(roof, [
      at(xs[0], edge, eave - pitch * o),
      at(xs[1], edge, eave - pitch * o),
      at(xs[1], side * Math.abs(inner), foot),
      at(xs[0], side * Math.abs(inner), foot),
    ]);
    quad(roof, [
      at(xs[0], lip, top - pitch * o),
      at(xs[1], lip, top - pitch * o),
      at(xs[1], 0, h.ridge),
      at(xs[0], 0, h.ridge),
    ]);
    const u = side * Math.abs(inner);
    quad(louvres.P, [at(-hl, u, foot), at(hl, u, foot), at(hl, u, top), at(-hl, u, top)]);
    louvres.U.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1);
  }

  // the corner piers: striped brick and stone up to the plinth, stone up to their cap above the eaves
  /** @type {number[]} */ const brick = [];
  /** @type {number[]} */ const stone = [];
  const half = p.pierWidth / 2;
  for (const x of [-hl, hl])
    for (const u of [-hw, hw]) {
      for (let z = base, k = 0; z < h.plinth; z += p.brickCourse, k++)
        block(k % 2 ? stone : brick, at, x, u, half, half, z, Math.min(z + p.brickCourse, h.plinth));
      block(stone, at, x, u, half, half, h.plinth, h.eave);
      block(stone, at, x, u, half * 1.2, half * 1.2, h.eave, h.eave + p.pierCap);
    }

  // the annexes: low brick walls under a stone coping
  /** @type {number[]} */ const annex = [];
  for (const a of h.annexes) {
    const ring = a.ring.map(([x, y]) => [x, low + a.height, -y]);
    for (let k = 0; k < ring.length; k++) {
      const [x0, , z0] = ring[k],
        [x1, , z1] = ring[(k + 1) % ring.length];
      quad(annex, [
        [x0, low + base, z0],
        [x1, low + base, z1],
        [x1, low + a.height, z1],
        [x0, low + a.height, z0],
      ]);
    }
    const flat = a.ring.map(([x, y]) => new THREE.Vector2(x, y));
    for (const t of THREE.ShapeUtils.triangulateShape(flat, [])) for (const i of t) stone.push(...ring[i]);
  }

  const group = new THREE.Group();
  group.add(
    textured(gables, gableDrawing(width, h, base, profile, p)),
    textured(sides, sideDrawing(length, h, base, p)),
    textured(louvres, louvreDrawing(length, profile[2][1] - profile[1][1], p)),
    lambert(roof, p.roofColor, true),
    lambert(brick, p.brickColor, true),
    lambert(stone, p.stoneColor, true),
    lambert(annex, p.annexColor, true),
  );
  return group;
}

/**
 * A box centred on (x, u) of the hall frame, `ax` along and `au` across (half sizes), from z0 to z1.
 * @param {number[]} P @param {(x: number, u: number, z: number) => number[]} at @param {number} x
 * @param {number} u @param {number} ax @param {number} au @param {number} z0 @param {number} z1
 */
function block(P, at, x, u, ax, au, z0, z1) {
  const corners = [
    [x - ax, u - au],
    [x + ax, u - au],
    [x + ax, u + au],
    [x - ax, u + au],
  ];
  for (let k = 0; k < 4; k++) {
    const [xa, ua] = corners[k],
      [xb, ub] = corners[(k + 1) % 4];
    const q = [at(xa, ua, z0), at(xb, ub, z0), at(xb, ub, z1), at(xa, ua, z1)];
    P.push(...q[0], ...q[1], ...q[2], ...q[0], ...q[2], ...q[3]);
  }
  const top = corners.map(([a, b]) => at(a, b, z1));
  P.push(...top[0], ...top[1], ...top[2], ...top[0], ...top[2], ...top[3]);
}

/**
 * The striped brick plinth under its stone coping, from x0 to x1 (drawing in metres, y up from the foot).
 * @param {CanvasRenderingContext2D} g @param {number} x0 @param {number} x1 @param {number} top of the plinth
 * @param {HallSettings} p
 */
function plinth(g, x0, x1, top, p) {
  // red courses, each under a light band half as high
  g.fillStyle = p.brickColor;
  g.fillRect(x0, 0, x1 - x0, top);
  g.fillStyle = p.brickBandColor;
  for (let y = p.brickCourse; y < top; y += p.brickCourse * 1.5)
    g.fillRect(x0, y, x1 - x0, p.brickCourse / 2);
  g.fillStyle = p.stoneColor;
  g.fillRect(x0, top - p.copingHeight, x1 - x0, p.copingHeight);
}

/**
 * Panes between cast-iron mullions and transoms, from x0 to x1 and y0 to y1.
 * @param {CanvasRenderingContext2D} g @param {number} x0 @param {number} x1 @param {number} y0
 * @param {number} y1 @param {HallSettings} p
 */
function glazing(g, x0, x1, y0, y1, p) {
  g.fillStyle = p.glassColor;
  g.fillRect(x0, y0, x1 - x0, y1 - y0);
  g.fillStyle = p.ironColor;
  for (let x = x0; x < x1; x += p.mullionSpacing) g.fillRect(x, y0, p.texel, y1 - y0);
  for (let y = y0; y < y1; y += p.transomSpacing) g.fillRect(x0, y, x1 - x0, p.texel);
}

/**
 * A cast-iron arch over the span from x0 to x1, springing at `spring`, rising by `rise` at most.
 * @param {CanvasRenderingContext2D} g @param {number} x0 @param {number} x1 @param {number} spring
 * @param {number} rise @param {HallSettings} p
 */
function arch(g, x0, x1, spring, rise, p) {
  const chord = (x1 - x0) / 2;
  const sagitta = Math.min(chord, rise);
  // the circle through both springings and the crown
  const r = (chord * chord + sagitta * sagitta) / (2 * sagitta);
  const cy = spring + sagitta - r;
  const a = Math.asin(Math.min(1, chord / r));
  g.strokeStyle = p.ironColor;
  g.lineWidth = p.ironWidth;
  g.beginPath();
  g.arc((x0 + x1) / 2, cy, r - p.ironWidth / 2, Math.PI / 2 - a, Math.PI / 2 + a);
  g.stroke();
}

/**
 * A gable: plinth with two stone-framed doors, glazing in a frame of three columns and four arches (two
 * small ones at the ends, two great ones in the middle), the louvres of the lantern end and the cornice
 * along the rakes.
 * @param {number} width @param {HallData} h @param {number} base @param {number[][]} profile
 * @param {HallSettings} p
 */
function gableDrawing(width, h, base, profile, p) {
  const height = h.ridge - base,
    foot = -base;
  const { c, g } = canvasOf(width, height, p.texel);
  const top = foot + h.plinth;
  glazing(g, 0, width, top, height, p);
  plinth(g, 0, width, top, p);
  for (const f of [0.5 - p.doorOffset, 0.5 + p.doorOffset]) {
    const x = width * f;
    g.fillStyle = p.stoneColor;
    g.fillRect(x - p.doorWidth / 2 - p.frame, foot, p.doorWidth + 2 * p.frame, p.doorHeight + p.frame);
    g.fillStyle = p.doorColor;
    g.fillRect(x - p.doorWidth / 2, foot, p.doorWidth, p.doorHeight);
  }
  g.fillStyle = p.ironColor;
  const spring = top + p.archSpring;
  for (const f of [0.2, 0.5, 0.8]) g.fillRect(width * f - p.ironWidth / 2, top, p.ironWidth, height - top);
  for (const [f0, f1] of [
    [0, 0.2],
    [0.2, 0.5],
    [0.5, 0.8],
    [0.8, 1],
  ])
    arch(g, width * f0, width * f1, spring, (width * (f1 - f0)) / 2, p);
  // the louvres closing the end of the lantern
  const [inner, low] = profile[1];
  louvreRows(g, width / 2 + inner, width / 2 - inner, foot + low, foot + profile[2][1], p);
  // the cornice along the rakes: a band under the outline
  g.fillStyle = p.ironColor;
  g.beginPath();
  profile.forEach(([u, z], k) => (k ? g.lineTo(u + width / 2, foot + z) : g.moveTo(u + width / 2, foot + z)));
  for (const [u, z] of profile.slice().reverse()) g.lineTo(u + width / 2, foot + z - p.corniceHeight);
  g.closePath();
  g.fill();
  return c;
}

/**
 * A long side: plinth, iron lattice, glazed bays under segmental arches between columns, the cornice.
 * @param {number} length @param {HallData} h @param {number} base @param {HallSettings} p
 */
function sideDrawing(length, h, base, p) {
  const height = h.eave - base,
    foot = -base;
  const { c, g } = canvasOf(length, height, p.texel);
  const top = foot + h.plinth,
    cornice = height - p.corniceHeight;
  glazing(g, 0, length, top, height, p);
  plinth(g, 0, length, top, p);
  // the lattice: crossed bars at the foot of the glazing
  g.strokeStyle = p.ironColor;
  g.lineWidth = p.texel;
  const rail = top + p.balustradeHeight;
  g.beginPath();
  for (let x = 0; x < length; x += p.balustradeHeight) {
    g.moveTo(x, top);
    g.lineTo(x + p.balustradeHeight, rail);
    g.moveTo(x + p.balustradeHeight, top);
    g.lineTo(x, rail);
  }
  g.stroke();
  g.fillStyle = p.ironColor;
  g.fillRect(0, rail, length, p.texel * 2);
  const bays = Math.max(1, Math.round(length / p.bayLength)),
    bay = length / bays;
  const spring = top + p.archSpring;
  for (let k = 0; k <= bays; k++) g.fillRect(k * bay - p.ironWidth / 2, top, p.ironWidth, height - top);
  for (let k = 0; k < bays; k++) arch(g, k * bay, (k + 1) * bay, spring, cornice - spring - p.ironWidth, p);
  g.fillStyle = p.ironColor;
  g.fillRect(0, cornice, length, p.corniceHeight);
  return c;
}

/**
 * Slats of louvres from x0 to x1 and y0 to y1: wood, a shadowed line under each slat.
 * @param {CanvasRenderingContext2D} g @param {number} x0 @param {number} x1 @param {number} y0
 * @param {number} y1 @param {HallSettings} p
 */
function louvreRows(g, x0, x1, y0, y1, p) {
  g.fillStyle = p.louvreColor;
  g.fillRect(x0, y0, x1 - x0, y1 - y0);
  g.fillStyle = p.doorColor;
  for (let y = y0; y < y1; y += p.louvreSlat) g.fillRect(x0, y, x1 - x0, p.texel);
}

/**
 * The louvred band of the lantern along the ridge, posts at every bay.
 * @param {number} length @param {number} height @param {HallSettings} p
 */
function louvreDrawing(length, height, p) {
  const { c, g } = canvasOf(length, height, p.texel);
  louvreRows(g, 0, length, 0, height, p);
  g.fillStyle = p.ironColor;
  const bays = Math.max(1, Math.round(length / p.bayLength));
  for (let k = 0; k <= bays; k++) g.fillRect((k * length) / bays - p.ironWidth / 2, 0, p.ironWidth, height);
  return c;
}
