// @ts-check
/**
 * Pieces shared by the churches drawn by hand (#298): frames on their rectangles, prisms, steps, crosses and
 * quoins. Metres.
 */

/**
 * A rectangle of four corners as a frame: corner 0, the unit vector to corner 1 (`a`, length `wa`) and to
 * corner 3 (`b`, length `wb`).
 * @param {number[][]} r
 */
export function frameOf(r) {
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
 * The steps in front of a facade: `n` blocks up to `height`, each one run shallower and one rise
 * higher than the one under it.
 * @param {number[][]} steps four corners, their front from corner 0 to 1
 * @param {(x: number, y: number, z: number) => number[]} v @param {number} base @param {number} n @param {number} height (m)
 */
export function stepsMesh(steps, v, base, n, height) {
  /** @type {number[]} */ const P = [];
  const f = frameOf(steps);
  const run = f.wb / n;
  const at = (/** @type {number} */ s, /** @type {number} */ w) => [
    f.o[0] + f.a[0] * s + f.b[0] * w,
    f.o[1] + f.a[1] * s + f.b[1] * w,
  ];
  for (let k = 0; k < n; k++) {
    const w = k * run;
    prism(P, [at(0, w), at(f.wa, w), at(f.wa, f.wb), at(0, f.wb)], base, (height * (k + 1)) / n, v);
  }
  return P;
}

/**
 * A cross standing on `c` (Three.js frame), in the plane of the side a of a frame.
 * @param {number[]} P @param {number[]} c @param {number} h its height (m) @param {ReturnType<typeof frameOf>} f
 */
export function crossOn(P, c, h, f) {
  const w = h / 10;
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
 * Quoins up both edges x0 (to its right) and x1 (to its left) from y0 to y1, long and short in turn, in the
 * current fill.
 * @param {CanvasRenderingContext2D} g @param {number} x0 @param {number} x1 @param {number} y0 @param {number} y1
 * @param {number} course height of a quoin @param {{quoin: number, texel: number}} p
 */
export function quoins(g, x0, x1, y0, y1, course, p) {
  for (let y = y0, k = 0; y < y1; y += course, k++) {
    const w = k % 2 ? p.quoin : p.quoin * 2;
    g.fillRect(x0, y, w, course - p.texel);
    g.fillRect(x1 - w, y, w, course - p.texel);
  }
}
