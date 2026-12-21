// @ts-check
/**
 * Churches drawn by hand (#298), from the `churches` of data/grenoble/landmarks.json: the Basilique
 * Saint-Joseph (1924). Rubble stone walls on the whole outline with a bay of tall arched windows repeated
 * along them, a gabled tile roof over the nave and over the transept, the apse roof fanning up to its apex,
 * the facade gable with its great arch, rose window, portal and row of small arched windows under the rakes,
 * and the square tower: a stone shaft with tall windows and a clock, a white belfry, a pyramid and a cross.
 */
import * as THREE from 'three';
import { canvasOf, lambert, textured } from './drawing.js';
import { insideRings } from './ground.js';

/** @typedef {import('./ground.js').Ground} Ground */
/** @typedef {import('../settings/settings.js').Settings['churches']} ChurchSettings */

/**
 * @typedef {object} ChurchData
 * @property {string} name @property {number[][]} outline [x, y] (m) @property {number} eave top of the walls (m)
 * @property {number} ridge of the nave (m)
 * @property {number[][]} nave four corners, the facade from corner 0 to 1
 * @property {number[][]} transept four corners, its gables from corner 0 to 1 and 2 to 3
 * @property {{ring: number[][], apex: number[], top: number}} apse
 * @property {{ring: number[][], shaft: number, belfry: number, spire: number}} tower
 */

/**
 * Whether a point lies in a church (its building of the data is then left out).
 * @param {ChurchData[]} churches @param {number} x @param {number} y
 */
export function insideChurch(churches, x, y) {
  return churches.some(
    (c) => insideRings([c.outline.flat()], x, y) || insideRings([c.tower.ring.flat()], x, y),
  );
}

/**
 * Lengths along a ring from its first corner, closing back to it: [0, |p0p1|, ..., perimeter].
 * @param {number[][]} ring @returns {number[]}
 */
export function runningLengths(ring) {
  const out = [0];
  for (let k = 0; k < ring.length; k++) {
    const [x0, y0] = ring[k],
      [x1, y1] = ring[(k + 1) % ring.length];
    out.push(out[k] + Math.hypot(x1 - x0, y1 - y0));
  }
  return out;
}

/**
 * Every church in one group.
 * @param {Ground} ground @param {ChurchData[]} churches @param {ChurchSettings} p
 */
export function buildChurches(ground, churches, p) {
  const group = new THREE.Group();
  for (const c of churches) group.add(church(ground, c, p));
  return group;
}

/**
 * A rectangle of four corners as a frame: corner 0, the unit vector to corner 1 (`a`, length `wa`) and to
 * corner 3 (`b`, length `wb`).
 * @param {number[][]} r
 */
function frameOf(r) {
  const wa = Math.hypot(r[1][0] - r[0][0], r[1][1] - r[0][1]),
    wb = Math.hypot(r[3][0] - r[0][0], r[3][1] - r[0][1]);
  return {
    o: r[0],
    a: [(r[1][0] - r[0][0]) / wa, (r[1][1] - r[0][1]) / wa],
    b: [(r[3][0] - r[0][0]) / wb, (r[3][1] - r[0][1]) / wb],
    wa,
    wb,
  };
}

/**
 * One church.
 * @param {Ground} ground @param {ChurchData} c @param {ChurchSettings} p
 */
function church(ground, c, p) {
  const low = Math.min(...c.outline.map(([x, y]) => ground.h(x, y)));
  const base = -0.5;
  const v = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) => [x, low + z, -y];
  /** @param {number[]} P @param {number[][]} q */
  const quad = (P, q) => P.push(...q[0], ...q[1], ...q[2], ...q[0], ...q[2], ...q[3]);
  /** point of a frame: `s` along a, `w` along b, at z */
  const on = (
    /** @type {ReturnType<typeof frameOf>} */ f,
    /** @type {number} */ s,
    /** @type {number} */ w,
    /** @type {number} */ z,
  ) => v(f.o[0] + f.a[0] * s + f.b[0] * w, f.o[1] + f.a[1] * s + f.b[1] * w, z);

  // the walls, a bay of the drawing repeated along the outline
  /** @type {{P: number[], U: number[]}} */ const walls = { P: [], U: [] };
  const lengths = runningLengths(c.outline);
  c.outline.forEach(([x0, y0], k) => {
    const [x1, y1] = c.outline[(k + 1) % c.outline.length];
    quad(walls.P, [v(x0, y0, base), v(x1, y1, base), v(x1, y1, c.eave), v(x0, y0, c.eave)]);
    const u0 = lengths[k] / p.bayLength,
      u1 = lengths[k + 1] / p.bayLength;
    walls.U.push(u0, 0, u1, 0, u1, 1, u0, 0, u1, 1, u0, 1);
  });
  /** @type {number[]} */ const roof = [];
  // the tops of the walls, roofed low between the gabled roofs
  const flat = c.outline.map(([x, y]) => new THREE.Vector2(x, y));
  for (const t of THREE.ShapeUtils.triangulateShape(flat, []))
    for (const i of t) roof.push(...v(c.outline[i][0], c.outline[i][1], c.eave));

  // the nave and the transept: gabled roofs over their frames, the gables from side a
  /** @type {number[]} */ const stone = [];
  const o = p.eaveOverhang;
  const nave = frameOf(c.nave);
  const pitch = (c.ridge - c.eave) / (nave.wa / 2);
  /** @param {ReturnType<typeof frameOf>} f @param {number} ridge */
  const gabled = (f, ridge) => {
    const half = f.wa / 2,
      drop = pitch * o;
    for (const side of [0, f.wa]) {
      const out = side ? side + o : -o;
      quad(roof, [
        on(f, out, -o, c.eave - drop),
        on(f, out, f.wb + o, c.eave - drop),
        on(f, half, f.wb + o, ridge),
        on(f, half, -o, ridge),
      ]);
    }
    for (const w of [0, f.wb])
      stone.push(...on(f, 0, w, c.eave), ...on(f, f.wa, w, c.eave), ...on(f, half, w, ridge));
  };
  gabled(nave, c.ridge);
  const transept = frameOf(c.transept);
  gabled(transept, c.eave + pitch * (transept.wa / 2));

  // the apse: a roof fanning from the top of its walls up to its apex
  const apex = v(c.apse.apex[0], c.apse.apex[1], c.apse.top);
  c.apse.ring.forEach(([x0, y0], k) => {
    const [x1, y1] = c.apse.ring[(k + 1) % c.apse.ring.length];
    roof.push(...v(x0, y0, c.eave), ...v(x1, y1, c.eave), ...apex);
  });

  // the facade: its gable drawn, standing a hair out of the walls under it
  /** @type {{P: number[], U: number[]}} */ const facade = { P: [], U: [] };
  const d = -p.facadeDepth;
  const contour = [
    [0, base],
    [nave.wa, base],
    [nave.wa, c.eave],
    [nave.wa / 2, c.ridge],
    [0, c.eave],
  ].map(([a, b]) => new THREE.Vector2(a, b));
  for (const t of THREE.ShapeUtils.triangulateShape(contour, []))
    for (const i of t) {
      const q = contour[i];
      facade.P.push(...on(nave, q.x, d, q.y));
      facade.U.push(q.x / nave.wa, (q.y - base) / (c.ridge - base));
    }
  const cross = on(nave, nave.wa / 2, 0, c.ridge);
  crossOn(stone, cross, p, nave);

  // the tower: a stone shaft, the white belfry, a cornice and the pyramid under its cross
  const tower = frameOf(c.tower.ring);
  /** @type {{P: number[], U: number[]}} */ const shaft = { P: [], U: [] };
  /** @type {{P: number[], U: number[]}} */ const belfry = { P: [], U: [] };
  const corners = [
    [0, 0],
    [tower.wa, 0],
    [tower.wa, tower.wb],
    [0, tower.wb],
  ];
  for (let k = 0; k < 4; k++) {
    const [s0, w0] = corners[k],
      [s1, w1] = corners[(k + 1) % 4];
    quad(shaft.P, [
      on(tower, s0, w0, base),
      on(tower, s1, w1, base),
      on(tower, s1, w1, c.tower.shaft),
      on(tower, s0, w0, c.tower.shaft),
    ]);
    shaft.U.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1);
    quad(belfry.P, [
      on(tower, s0, w0, c.tower.shaft),
      on(tower, s1, w1, c.tower.shaft),
      on(tower, s1, w1, c.tower.belfry),
      on(tower, s0, w0, c.tower.belfry),
    ]);
    belfry.U.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1);
  }
  /** @type {number[]} */ const spire = [];
  const top = on(tower, tower.wa / 2, tower.wb / 2, c.tower.spire);
  const eaves = corners.map(([s, w]) =>
    on(tower, s + Math.sign(s - tower.wa / 2) * o, w + Math.sign(w - tower.wb / 2) * o, c.tower.belfry),
  );
  for (let k = 0; k < 4; k++) spire.push(...eaves[k], ...eaves[(k + 1) % 4], ...top);
  crossOn(stone, top, p, tower);

  const group = new THREE.Group();
  group.add(
    textured(walls, bayDrawing(c.eave - base, -base, p), true),
    textured(facade, facadeDrawing(nave.wa, c, base, p)),
    textured(shaft, shaftDrawing(tower.wa, c.tower.shaft - base, -base, p)),
    textured(belfry, belfryDrawing(tower.wa, c.tower.belfry - c.tower.shaft, p)),
    lambert(roof, p.roofColor, true),
    lambert(stone, p.dressedColor, true),
    lambert(spire, p.spireColor, true),
  );
  return group;
}

/**
 * A cross standing on `c` (Three.js frame), in the plane of the side a of a frame.
 * @param {number[]} P @param {number[]} c @param {ChurchSettings} p @param {ReturnType<typeof frameOf>} f
 */
function crossOn(P, c, p, f) {
  const h = p.crossHeight,
    w = h / 10;
  /** @param {number} s0 @param {number} s1 @param {number} z0 @param {number} z1 */
  const bar = (s0, s1, z0, z1) => {
    const x0 = c[0] + f.a[0] * s0,
      z_0 = c[2] - f.a[1] * s0,
      x1 = c[0] + f.a[0] * s1,
      z_1 = c[2] - f.a[1] * s1;
    P.push(
      x0,
      c[1] + z0,
      z_0,
      x1,
      c[1] + z0,
      z_1,
      x1,
      c[1] + z1,
      z_1,
      x0,
      c[1] + z0,
      z_0,
      x1,
      c[1] + z1,
      z_1,
      x0,
      c[1] + z1,
      z_0,
    );
  };
  bar(-w, w, 0, h);
  bar(-h / 3, h / 3, h * 0.6, h * 0.6 + 2 * w);
}

/**
 * Rubble stone over the whole canvas: courses of blocks of three shades.
 * @param {CanvasRenderingContext2D} g @param {number} width @param {number} height @param {ChurchSettings} p
 */
function rubble(g, width, height, p) {
  g.fillStyle = p.stoneColor;
  g.fillRect(0, 0, width, height);
  const shades = [p.stoneColor, p.stoneDarkColor, p.dressedColor];
  for (let row = 0, y = 0; y < height; y += p.rubbleCourse, row++)
    for (let col = 0, x = row % 2 ? -p.rubbleBlock / 2 : 0; x < width; x += p.rubbleBlock, col++) {
      // a fixed pattern of shades, the same at every build
      g.fillStyle = shades[(row * 7 + col * 3) % 5 < 3 ? 0 : (row + col) % 2 ? 1 : 2];
      g.fillRect(x + p.texel, y + p.texel, p.rubbleBlock - p.texel, p.rubbleCourse - p.texel);
    }
}

/**
 * A dark arched opening in a frame of dressed stone, its feet at y, `width` wide and `height` high to its crown.
 * @param {CanvasRenderingContext2D} g @param {number} x middle @param {number} y @param {number} width
 * @param {number} height @param {string} colour @param {ChurchSettings} p
 */
function archedOpening(g, x, y, width, height, colour, p) {
  for (const [grow, fill] of [
    [p.frame, p.dressedColor],
    [0, colour],
  ]) {
    const r = width / 2 + /** @type {number} */ (grow);
    g.fillStyle = /** @type {string} */ (fill);
    g.beginPath();
    g.moveTo(x - r, y - /** @type {number} */ (grow));
    g.lineTo(x - r, y + height - width / 2);
    g.arc(x, y + height - width / 2, r, Math.PI, 0, true);
    g.lineTo(x + r, y - /** @type {number} */ (grow));
    g.closePath();
    g.fill();
  }
}

/**
 * A bay of the walls: rubble over a dressed plinth, a tall arched window, the cornice.
 * @param {number} height @param {number} foot @param {ChurchSettings} p
 */
function bayDrawing(height, foot, p) {
  const width = p.bayLength;
  const { c, g } = canvasOf(width, height, p.texel);
  rubble(g, width, height, p);
  g.fillStyle = p.dressedColor;
  g.fillRect(0, 0, width, foot + p.plinthHeight);
  g.fillRect(0, height - p.corniceHeight, width, p.corniceHeight);
  archedOpening(g, width / 2, foot + p.windowSill, p.windowWidth, p.windowHeight, p.windowColor, p);
  return c;
}

/**
 * The facade gable: the great arch with the rose window and three windows under it, the portal, the side
 * bays with their doors and windows, the cornice, and the row of small arched windows under the rakes.
 * @param {number} width @param {ChurchData} ch @param {number} base @param {ChurchSettings} p
 */
function facadeDrawing(width, ch, base, p) {
  const height = ch.ridge - base,
    foot = -base,
    mid = width / 2;
  const { c, g } = canvasOf(width, height, p.texel);
  rubble(g, width, height, p);
  g.fillStyle = p.dressedColor;
  g.fillRect(0, 0, width, foot + p.plinthHeight);
  // the great arch: a dressed band, the wall inside set back in shade
  const spring = foot + p.archSpring,
    r = p.archRadius;
  archedOpening(
    g,
    mid,
    foot + p.plinthHeight,
    2 * r,
    spring + r - foot - p.plinthHeight,
    p.stoneDarkColor,
    p,
  );
  g.fillStyle = p.dressedColor;
  g.beginPath();
  g.arc(mid, spring + r * 0.15, p.roseRadius + p.frame, 0, 2 * Math.PI);
  g.fill();
  g.fillStyle = p.windowColor;
  g.beginPath();
  g.arc(mid, spring + r * 0.15, p.roseRadius, 0, 2 * Math.PI);
  g.fill();
  for (const dx of [-1, 0, 1])
    archedOpening(
      g,
      mid + dx * p.windowWidth * 0.9,
      spring - p.windowHeight * 0.7,
      p.windowWidth * 0.6,
      p.windowHeight * 0.5,
      p.windowColor,
      p,
    );
  archedOpening(g, mid, foot, p.portalWidth, p.portalHeight, p.windowColor, p);
  // the side bays, a door under a window
  for (const x of [mid - r - (mid - r) / 2, mid + r + (mid - r) / 2]) {
    archedOpening(g, x, foot, p.portalWidth * 0.7, p.portalHeight * 0.75, p.windowColor, p);
    archedOpening(g, x, foot + p.windowSill + 1, p.windowWidth, p.windowHeight * 0.8, p.windowColor, p);
  }
  // the cornice at the eaves, and the small windows stepping up under the rakes
  const eave = foot + ch.eave;
  g.fillStyle = p.dressedColor;
  g.fillRect(0, eave - p.corniceHeight, width, p.corniceHeight);
  const rise = ch.ridge - ch.eave;
  for (let x = p.clerestorySpacing; x < width - p.clerestorySpacing / 2; x += p.clerestorySpacing) {
    const rake = eave + rise * (1 - Math.abs(x - mid) / mid);
    const sill = eave + 0.3;
    const h = Math.min(p.clerestoryHeight, rake - sill - 0.6);
    if (h > p.clerestoryWidth) archedOpening(g, x, sill, p.clerestoryWidth, h, p.windowColor, p);
  }
  return c;
}

/**
 * A face of the shaft of the tower: rubble between dressed quoins, the tall double window, the clock.
 * @param {number} width @param {number} height @param {number} foot @param {ChurchSettings} p
 */
function shaftDrawing(width, height, foot, p) {
  const { c, g } = canvasOf(width, height, p.texel);
  rubble(g, width, height, p);
  g.fillStyle = p.dressedColor;
  for (let y = 0, k = 0; y < height; y += p.rubbleCourse * 2, k++) {
    const w = k % 2 ? p.quoin : p.quoin * 2;
    g.fillRect(0, y, w, p.rubbleCourse * 2 - p.texel);
    g.fillRect(width - w, y, w, p.rubbleCourse * 2 - p.texel);
  }
  for (const dx of [-0.55, 0.55])
    archedOpening(
      g,
      width / 2 + dx * p.windowWidth * 1.1,
      foot + p.towerWindowSill,
      p.windowWidth,
      p.towerWindowHeight,
      p.windowColor,
      p,
    );
  const clock = height - p.clockRadius * 2;
  g.fillStyle = p.dressedColor;
  g.beginPath();
  g.arc(width / 2, clock, p.clockRadius + p.frame, 0, 2 * Math.PI);
  g.fill();
  g.fillStyle = p.clockColor;
  g.beginPath();
  g.arc(width / 2, clock, p.clockRadius, 0, 2 * Math.PI);
  g.fill();
  return c;
}

/**
 * A face of the belfry: white stone, a row of tall arched openings, the cornice.
 * @param {number} width @param {number} height @param {ChurchSettings} p
 */
function belfryDrawing(width, height, p) {
  const { c, g } = canvasOf(width, height, p.texel);
  g.fillStyle = p.belfryColor;
  g.fillRect(0, 0, width, height);
  const n = p.belfryOpenings,
    step = width / (n + 1);
  for (let k = 1; k <= n; k++)
    archedOpening(g, k * step, height * 0.2, step * 0.55, height * 0.6, p.windowColor, p);
  g.fillStyle = p.dressedColor;
  g.fillRect(0, height - p.corniceHeight, width, p.corniceHeight);
  return c;
}
