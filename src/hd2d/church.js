// @ts-check
/**
 * Churches drawn by hand (#298), from the `churches` of data/grenoble/landmarks.json: the Basilique
 * Saint-Joseph (1924) and the Chapelle Sainte-Marie-d'en-Bas (1647). Walls on the whole outline with a bay of
 * tall arched windows repeated along them, a gabled or hipped tile roof over the nave and, as each church has
 * them, a gabled roof over the transept, the apse roof fanning up to its apex and the square tower: a stone
 * shaft with tall windows and a clock, a white belfry, a pyramid and a cross. The style "basilica" draws
 * rubble stone and the facade gable with its great arch, rose window, portal and small arched windows under
 * the rakes; the style "chapel" draws render over an ashlar base, and the flat facade with its portal of
 * paired columns standing out of it, its inscribed panel, arms, urns, clock and cornice on consoles.
 */
import * as THREE from 'three';
import { canvasOf, lambert, textured } from './drawing.js';
import { insideRings } from './ground.js';

/** @typedef {import('./ground.js').Ground} Ground */
/** @typedef {import('../settings/settings.js').Settings['churches']} ChurchSettings */

/**
 * @typedef {object} ChurchData
 * @property {string} name @property {number[][]} outline [x, y] (m) @property {number} eave top of the walls (m)
 * @property {'basilica' | 'chapel'} [style] drawings of the walls and the facade (default basilica)
 * @property {'gabled' | 'hipped'} [roof] of the nave (default gabled)
 * @property {number} ridge of the nave (m)
 * @property {number[][]} nave four corners, the facade from corner 0 to 1
 * @property {number[][] | null} [transept] four corners, its gables from corner 0 to 1 and 2 to 3
 * @property {{ring: number[][], apex: number[], top: number} | null} [apse]
 * @property {{ring: number[][], shaft: number, belfry: number, spire: number} | null} [tower]
 * @property {{ring: number[][], plinths: number[][][], columns: number[][]} | null} [portal] standing out of
 *   the facade: the entablature over `ring` (its front from corner 0 to 1), two columns on each plinth
 */

/**
 * Whether a point lies in a church (its building of the data is then left out).
 * @param {ChurchData[]} churches @param {number} x @param {number} y
 */
export function insideChurch(churches, x, y) {
  return churches.some(
    (c) => insideRings([c.outline.flat()], x, y) || (!!c.tower && insideRings([c.tower.ring.flat()], x, y)),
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
  const chapel = c.style === 'chapel';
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
  const bay = chapel ? p.chapelBayLength : p.bayLength;
  c.outline.forEach(([x0, y0], k) => {
    const [x1, y1] = c.outline[(k + 1) % c.outline.length];
    quad(walls.P, [v(x0, y0, base), v(x1, y1, base), v(x1, y1, c.eave), v(x0, y0, c.eave)]);
    const u0 = lengths[k] / bay,
      u1 = lengths[k + 1] / bay;
    walls.U.push(u0, 0, u1, 0, u1, 1, u0, 0, u1, 1, u0, 1);
  });
  /** @type {number[]} */ const roof = [];
  // the tops of the walls, roofed low between the gabled roofs
  const flat = c.outline.map(([x, y]) => new THREE.Vector2(x, y));
  for (const t of THREE.ShapeUtils.triangulateShape(flat, []))
    for (const i of t) roof.push(...v(c.outline[i][0], c.outline[i][1], c.eave));

  // the nave and the transept: gabled roofs over their frames, the gables from side a; or the nave hipped
  /** @type {number[]} */ const stone = [];
  const o = p.eaveOverhang;
  const nave = frameOf(c.nave);
  const pitch = (c.ridge - c.eave) / (nave.wa / 2);
  const drop = pitch * o;
  /** @param {ReturnType<typeof frameOf>} f @param {number} ridge */
  const gabled = (f, ridge) => {
    const half = f.wa / 2;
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
  /** the four slopes of a hipped roof, its ridge set back from both ends by half the width */
  const hipped = (/** @type {ReturnType<typeof frameOf>} */ f) => {
    const half = f.wa / 2,
      e = c.eave - drop;
    const eaves = [
      on(f, -o, -o, e),
      on(f, f.wa + o, -o, e),
      on(f, f.wa + o, f.wb + o, e),
      on(f, -o, f.wb + o, e),
    ];
    const front = on(f, half, half, c.ridge),
      back = on(f, half, f.wb - half, c.ridge);
    roof.push(...eaves[0], ...eaves[1], ...front, ...eaves[2], ...eaves[3], ...back);
    quad(roof, [eaves[1], eaves[2], back, front]);
    quad(roof, [eaves[3], eaves[0], front, back]);
  };
  if (c.roof === 'hipped') hipped(nave);
  else gabled(nave, c.ridge);
  if (c.transept) {
    const transept = frameOf(c.transept);
    gabled(transept, c.eave + pitch * (transept.wa / 2));
  }

  // the apse: a roof fanning from the top of its walls up to its apex
  if (c.apse) {
    const apex = v(c.apse.apex[0], c.apse.apex[1], c.apse.top);
    for (const [k, [x0, y0]] of c.apse.ring.entries()) {
      const [x1, y1] = c.apse.ring[(k + 1) % c.apse.ring.length];
      roof.push(...v(x0, y0, c.eave), ...v(x1, y1, c.eave), ...apex);
    }
  }

  // the facade: drawn up to its gable, or to the eaves under a hipped roof, a hair out of the walls under it
  /** @type {{P: number[], U: number[]}} */ const facade = { P: [], U: [] };
  const d = -p.facadeDepth;
  const top = c.roof === 'hipped' ? c.eave : c.ridge;
  const contour = [
    [0, base],
    [nave.wa, base],
    [nave.wa, c.eave],
    ...(top > c.eave ? [[nave.wa / 2, top]] : []),
    [0, c.eave],
  ].map(([a, b]) => new THREE.Vector2(a, b));
  for (const t of THREE.ShapeUtils.triangulateShape(contour, []))
    for (const i of t) {
      const q = contour[i];
      facade.P.push(...on(nave, q.x, d, q.y));
      facade.U.push(q.x / nave.wa, (q.y - base) / (top - base));
    }
  if (!chapel) crossOn(stone, on(nave, nave.wa / 2, 0, c.ridge), p, nave);

  const group = new THREE.Group();
  if (chapel) {
    // the portal stands on the axis of the facade drawing, the urns over its plinths
    const along = (/** @type {number[][]} */ r) =>
      ((r[0][0] + r[1][0]) / 2 - nave.o[0]) * nave.a[0] + ((r[0][1] + r[1][1]) / 2 - nave.o[1]) * nave.a[1];
    const axis = along(c.portal?.ring ?? c.nave);
    const urns = (c.portal?.plinths ?? []).map(along);
    group.add(
      textured(walls, chapelBayDrawing(c.eave - base, -base, p), true),
      textured(facade, chapelFacadeDrawing(nave.wa, axis, urns, c, base, p)),
      lambert(roof, p.chapelRoofColor, true),
    );
    if (c.portal) group.add(lambert(portalMesh(c.portal, v, base, p), p.chapelAshlarColor, true));
  } else
    group.add(
      textured(walls, bayDrawing(c.eave - base, -base, p), true),
      textured(facade, facadeDrawing(nave.wa, c, base, p)),
      lambert(roof, p.roofColor, true),
    );
  if (c.tower) group.add(...tower(c.tower, on, stone, base, p));
  if (stone.length) group.add(lambert(stone, p.dressedColor, true));
  return group;
}

/**
 * The tower: a stone shaft, the white belfry, a cornice and the pyramid under its cross (its cross added
 * to `stone`).
 * @param {NonNullable<ChurchData['tower']>} t @param {(f: ReturnType<typeof frameOf>, s: number, w: number, z: number) => number[]} on
 * @param {number[]} stone @param {number} base @param {ChurchSettings} p
 */
function tower(t, on, stone, base, p) {
  const f = frameOf(t.ring);
  const o = p.eaveOverhang;
  /** @param {number[]} P @param {number[][]} q */
  const quad = (P, q) => P.push(...q[0], ...q[1], ...q[2], ...q[0], ...q[2], ...q[3]);
  /** @type {{P: number[], U: number[]}} */ const shaft = { P: [], U: [] };
  /** @type {{P: number[], U: number[]}} */ const belfry = { P: [], U: [] };
  const corners = [
    [0, 0],
    [f.wa, 0],
    [f.wa, f.wb],
    [0, f.wb],
  ];
  for (let k = 0; k < 4; k++) {
    const [s0, w0] = corners[k],
      [s1, w1] = corners[(k + 1) % 4];
    quad(shaft.P, [on(f, s0, w0, base), on(f, s1, w1, base), on(f, s1, w1, t.shaft), on(f, s0, w0, t.shaft)]);
    shaft.U.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1);
    quad(belfry.P, [
      on(f, s0, w0, t.shaft),
      on(f, s1, w1, t.shaft),
      on(f, s1, w1, t.belfry),
      on(f, s0, w0, t.belfry),
    ]);
    belfry.U.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1);
  }
  /** @type {number[]} */ const spire = [];
  const tip = on(f, f.wa / 2, f.wb / 2, t.spire);
  const eaves = corners.map(([s, w]) =>
    on(f, s + Math.sign(s - f.wa / 2) * o, w + Math.sign(w - f.wb / 2) * o, t.belfry),
  );
  for (let k = 0; k < 4; k++) spire.push(...eaves[k], ...eaves[(k + 1) % 4], ...tip);
  crossOn(stone, tip, p, f);
  return [
    textured(shaft, shaftDrawing(f.wa, t.shaft - base, -base, p)),
    textured(belfry, belfryDrawing(f.wa, t.belfry - t.shaft, p)),
    lambert(spire, p.spireColor, true),
  ];
}

/**
 * Upright prism over a ring, from z0 to z1: its sides and its top.
 * @param {number[]} P @param {number[][]} ring @param {number} z0 @param {number} z1
 * @param {(x: number, y: number, z: number) => number[]} v
 */
export function prism(P, ring, z0, z1, v) {
  for (const [k, [x0, y0]] of ring.entries()) {
    const [x1, y1] = ring[(k + 1) % ring.length];
    P.push(
      ...v(x0, y0, z0),
      ...v(x1, y1, z0),
      ...v(x1, y1, z1),
      ...v(x0, y0, z0),
      ...v(x1, y1, z1),
      ...v(x0, y0, z1),
    );
  }
  for (let k = 1; k + 1 < ring.length; k++)
    P.push(
      ...v(ring[0][0], ring[0][1], z1),
      ...v(ring[k][0], ring[k][1], z1),
      ...v(ring[k + 1][0], ring[k + 1][1], z1),
    );
}

/**
 * The portal of a chapel standing out of its facade: the plinths, the round columns on them and the
 * entablature over them.
 * @param {NonNullable<ChurchData['portal']>} portal @param {(x: number, y: number, z: number) => number[]} v
 * @param {number} base @param {ChurchSettings} p
 */
function portalMesh(portal, v, base, p) {
  /** @type {number[]} */ const P = [];
  for (const plinth of portal.plinths) prism(P, plinth, base, p.chapelPlinthHeight, v);
  const n = p.chapelColumnSides,
    r = p.chapelColumnRadius;
  for (const [x, y] of portal.columns) {
    const ring = Array.from({ length: n }, (_, k) => [
      x + r * Math.cos((2 * Math.PI * k) / n),
      y + r * Math.sin((2 * Math.PI * k) / n),
    ]);
    prism(P, ring, p.chapelPlinthHeight, p.chapelColumnTop, v);
  }
  prism(P, portal.ring, p.chapelColumnTop, p.chapelEntablatureTop, v);
  return P;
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

/**
 * A bay of the walls of a chapel: grey render, a tall round-arched window high over the neighbouring houses.
 * @param {number} height @param {number} foot @param {ChurchSettings} p
 */
function chapelBayDrawing(height, foot, p) {
  const width = p.chapelBayLength;
  const { c, g } = canvasOf(width, height, p.texel);
  g.fillStyle = p.chapelWallColor;
  g.fillRect(0, 0, width, height);
  archedOpening(
    g,
    width / 2,
    foot + p.chapelWindowSill,
    p.chapelWindowWidth,
    p.chapelWindowHeight,
    p.windowColor,
    p,
  );
  return c;
}

/**
 * Courses of ashlar from the bottom of the canvas up to `top`, the joints staggered.
 * @param {CanvasRenderingContext2D} g @param {number} width @param {number} top @param {ChurchSettings} p
 */
function ashlar(g, width, top, p) {
  g.fillStyle = p.chapelAshlarColor;
  g.fillRect(0, 0, width, top);
  g.fillStyle = p.dressedColor;
  const course = p.chapelCourse;
  for (let row = 0, y = 0; y < top; y += course, row++) {
    g.fillRect(0, y, width, p.texel);
    for (let x = row % 2 ? course : 0; x < width; x += 2 * course) g.fillRect(x, y, p.texel, course);
  }
}

/**
 * The flat facade of a chapel, on the axis of its portal: the ashlar base, the doors in their frame, the
 * inscribed panel with the arms above it, the two urns, the clock, and the cornice on its consoles.
 * @param {number} width @param {number} axis middle of the portal along the facade
 * @param {number[]} urns middles of the urns along the facade
 * @param {ChurchData} ch @param {number} base @param {ChurchSettings} p
 */
function chapelFacadeDrawing(width, axis, urns, ch, base, p) {
  const height = ch.eave - base,
    foot = -base;
  const { c, g } = canvasOf(width, height, p.texel);
  g.fillStyle = p.chapelRenderColor;
  g.fillRect(0, 0, width, height);
  ashlar(g, width, foot + p.chapelAshlarHeight, p);
  /** a block of ashlar colour from y0 to y1, `w` wide on the axis, with an outline of dressed stone */
  const panel = (/** @type {number} */ w, /** @type {number} */ y0, /** @type {number} */ y1) => {
    g.fillStyle = p.dressedColor;
    g.fillRect(axis - w / 2, foot + y0, w, y1 - y0);
    g.fillStyle = p.chapelAshlarColor;
    g.fillRect(axis - w / 2 + p.texel, foot + y0 + p.texel, w - 2 * p.texel, y1 - y0 - 2 * p.texel);
  };
  // the doors in their frame
  const door = p.chapelDoorWidth;
  panel(door + 2 * p.frame, 0, p.chapelDoorHeight + p.frame);
  g.fillStyle = p.chapelDoorColor;
  g.fillRect(axis - door / 2, foot, door, p.chapelDoorHeight);
  g.fillStyle = p.windowColor;
  g.fillRect(axis - p.texel / 2, foot, p.texel, p.chapelDoorHeight);
  // the inscribed panel, two dark lines of letters, and the carved arms over it
  const entablature = p.chapelEntablatureTop;
  panel(p.chapelCartoucheWidth, entablature, p.chapelCartoucheTop);
  g.fillStyle = p.windowColor;
  const line = (p.chapelCartoucheTop - entablature) / 5;
  g.fillRect(
    axis - p.chapelCartoucheWidth * 0.3,
    foot + entablature + line * 3,
    p.chapelCartoucheWidth * 0.6,
    line * 0.8,
  );
  g.fillRect(
    axis - p.chapelCartoucheWidth * 0.35,
    foot + entablature + line * 1.5,
    p.chapelCartoucheWidth * 0.7,
    line * 0.5,
  );
  panel(p.chapelArmsWidth, p.chapelCartoucheTop, p.chapelArmsTop);
  g.fillStyle = p.dressedColor;
  g.beginPath();
  g.arc(axis, foot + (p.chapelCartoucheTop + p.chapelArmsTop) / 2, p.chapelArmsWidth / 3, 0, 2 * Math.PI);
  g.fill();
  // the urns on the entablature, over the pairs of columns
  for (const x of urns) {
    const u = p.chapelUrnHeight;
    g.fillStyle = p.dressedColor;
    g.fillRect(x - u / 4, foot + entablature, u / 2, u * 0.2);
    g.fillStyle = p.chapelAshlarColor;
    g.beginPath();
    g.ellipse(x, foot + entablature + u * 0.5, u / 4, u * 0.3, 0, 0, 2 * Math.PI);
    g.fill();
    g.fillRect(x - u / 16, foot + entablature + u * 0.75, u / 8, u * 0.25);
  }
  // the cornice and its consoles, spaced on the axis of the portal; the clock ring stands over them
  const cornice = p.chapelCorniceHeight;
  g.fillStyle = p.chapelAshlarColor;
  g.fillRect(0, height - cornice, width, cornice);
  g.fillStyle = p.dressedColor;
  g.fillRect(0, height - cornice, width, p.texel);
  for (let k = 0; k < p.chapelConsoles; k++) {
    const x = axis + ((k + 0.5) / p.chapelConsoles - 0.5) * width;
    g.fillStyle = p.chapelAshlarColor;
    g.fillRect(x - cornice / 4, height - cornice * 2, cornice / 2, cornice);
  }
  // the clock: its dial in a stone ring, the hour marks and two hands
  const cy = foot + p.chapelClockHeight,
    r = p.chapelClockRadius;
  g.fillStyle = p.chapelAshlarColor;
  g.beginPath();
  g.arc(axis, cy, r + p.chapelClockRing, 0, 2 * Math.PI);
  g.fill();
  g.fillStyle = p.chapelDialColor;
  g.beginPath();
  g.arc(axis, cy, r, 0, 2 * Math.PI);
  g.fill();
  g.fillStyle = p.windowColor;
  for (let k = 0; k < 12; k++) {
    const a = (k * Math.PI) / 6;
    g.fillRect(
      axis + Math.cos(a) * r * 0.8 - p.texel / 2,
      cy + Math.sin(a) * r * 0.8 - p.texel / 2,
      p.texel,
      p.texel,
    );
  }
  g.strokeStyle = p.windowColor;
  g.lineWidth = p.texel;
  g.beginPath();
  g.moveTo(axis - r * 0.35, cy + r * 0.2);
  g.lineTo(axis, cy);
  g.lineTo(axis + r * 0.15, cy + r * 0.6);
  g.stroke();
  return c;
}
