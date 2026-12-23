// @ts-check
/**
 * The stone front of a church, as triangles of [along the face, up, out of it] (m): its cut outline and its
 * thickness, its pilasters and cornices, its pediments, its arched niches and its doors.
 */
import * as THREE from 'three';

/**
 * @typedef {object} Front places on the face from its left (m)
 * @property {number[][]} ring four corners [x, y] of its base, side 0 the face
 * @property {number[][]} outline [along, up], counterclockwise
 * @property {number[][]} mouldings [from, to, foot, head, how far out]
 * @property {number[][]} pediments [middle, foot, width, height, how far out]
 * @property {number[][]} niches [middle, sill, width, height] @property {number[][]} doors the same
 * @property {number[][]} clocks [middle, height, radius]
 */
/** @typedef {number[]} Corner [along, up, out] */

/**
 * The outline of an opening under a round arch, counterclockwise: [along, up].
 * @param {number[]} opening middle, sill, width, height @param {number} segments of the arch
 */
export function archOutline([middle, sill, width, height], segments) {
  const radius = width / 2,
    spring = sill + height - radius;
  /** @type {number[][]} */ const points = [
    [middle - radius, sill],
    [middle + radius, sill],
  ];
  for (let k = 0; k <= segments; k++) {
    const a = (k / segments) * Math.PI;
    points.push([middle + Math.cos(a) * radius, spring + Math.sin(a) * radius]);
  }
  return points;
}

/** The triangles of a convex outline, `out` of the face. @param {number[][]} points @param {number} out */
export function convexFace(points, out) {
  /** @type {Corner[]} */ const triangles = [];
  for (let k = 1; k + 1 < points.length; k++)
    for (const [s, z] of [points[0], points[k], points[k + 1]]) triangles.push([s, z, out]);
  return triangles;
}

/**
 * The upright sides of an outline between two depths, facing out of it.
 * @param {number[][]} points counterclockwise @param {number} back @param {number} out
 */
function rim(points, back, out) {
  return points.flatMap(([s0, z0], k) => {
    const [s1, z1] = points[(k + 1) % points.length];
    const corners = [[s0, z0, back], [s1, z1, back], [s1, z1, out], [s0, z0, out]]; // prettier-ignore
    return [0, 1, 2, 0, 2, 3].map((i) => corners[i]);
  });
}

/**
 * The corners of the triangles of a front, three by three, for each of its materials.
 * @param {Front} front
 * @param {{relief: number, towerSegments: number, openingFrame: number, pedimentRim: number}} p
 * @returns {{wall: Corner[], trim: Corner[], shade: Corner[], door: Corner[]}}
 */
export function frontTriangles({ ring, outline, mouldings, pediments, niches, doors }, p) {
  const depth = Math.hypot(ring[2][0] - ring[1][0], ring[2][1] - ring[1][1]);
  const flat = outline.map(([s, z]) => new THREE.Vector2(s, z));
  const wall = [
    ...THREE.ShapeUtils.triangulateShape(flat, []).flatMap((t) =>
      t.map((k) => [outline[k][0], outline[k][1], 0]),
    ),
    ...rim(outline, -depth, 0),
  ];
  /** @type {Corner[]} */ const trim = [];
  for (const [from, to, foot, head, out] of mouldings) {
    const box = [[from, foot], [to, foot], [to, head], [from, head]]; // prettier-ignore
    trim.push(...convexFace(box, out), ...rim(box, 0, out));
  }
  for (const [middle, foot, width, height, out] of pediments) {
    const triangle = (/** @type {number} */ share, /** @type {number} */ base) => [
      [middle - (width / 2) * share, base],
      [middle + (width / 2) * share, base],
      [middle, base + height * share],
    ];
    const outer = triangle(1, foot);
    trim.push(...convexFace(outer, out), ...rim(outer, 0, out));
    // the field of the pediment, between its cornices
    wall.push(...convexFace(triangle(p.pedimentRim, foot + (height * (1 - p.pedimentRim)) / 3), out + p.relief / 3)); // prettier-ignore
  }
  /** @type {Corner[]} */ const shade = [];
  for (const niche of niches) {
    const [middle, sill, width, height] = niche;
    const e = p.openingFrame;
    const frame = [middle, sill - e, width + 2 * e, height + 2 * e];
    trim.push(...convexFace(archOutline(frame, p.towerSegments), p.relief / 2));
    shade.push(...convexFace(archOutline(niche, p.towerSegments), p.relief));
  }
  const door = doors.flatMap(([middle, sill, width, height]) => {
    const [left, right] = [middle - width / 2, middle + width / 2];
    return convexFace([[left, sill], [right, sill], [right, sill + height], [left, sill + height]], p.relief); // prettier-ignore
  });
  return { wall, trim, shade, door };
}
