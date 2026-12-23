// @ts-check
/**
 * Outlines that stop the vehicles and the pedestrian at the landmarks drawn by hand (#324). The buildings of
 * the data standing there are left out of the world (see `skips` in landmarks.js), so the landmarks bring their
 * own outlines to the collision index: what is drawn at ground level is what blocks. A shelter only blocks by
 * its posts. The passage of a gate stays open between its piers, and so does the carriageway of every road
 * that crosses an outline (a passage under the town hall, a gate in the walls of the Bastille), as the build
 * clips the other buildings off the carriageway. Pure logic, metres.
 */
import { castleFootprint } from './castle.js';
import { compositeFootprint } from './composite.js';
import { gatePassage } from './gate.js';
import { postRings } from './monuments.js';
import { shellFootprint } from './shellGeometry.js';

/** @typedef {import('./landmarks.js').LandmarksData} LandmarksData */

/** @typedef {import('../common/types.js').RoadsData} RoadsData */
/** @typedef {[number, number, number, number, number]} Opening a way through an outline: its axis from
 * (x0, y0) to (x1, y1) and its half width (m) */
/** @typedef {{ring: number[][], openings: Opening[]}} LandmarkWall */
/** @typedef {Pick<import('../settings/settings.js').Settings['landmarks'], 'wallThickness' | 'pylonFoot'>} WallSettings */

/** sides of the polygon that stands for a round tower */
const ROUND_SIDES = 12;

/**
 * A regular polygon around a centre.
 * @param {number[]} centre @param {number} radius @param {number} sides @param {number} turn angle of the first
 * corner (rad)
 */
function polygon([x, y], radius, sides, turn = 0) {
  return Array.from({ length: sides }, (_, k) => {
    const a = turn + (k / sides) * Math.PI * 2;
    return [x + radius * Math.cos(a), y + radius * Math.sin(a)];
  });
}

/**
 * The band of a fortification wall, one rectangle per segment, as it is drawn.
 * @param {number[][]} line @param {number} thickness (m)
 */
function wallRings(line, thickness) {
  return line.slice(1).flatMap(([bx, by], k) => {
    const [ax, ay] = line[k];
    const length = Math.hypot(bx - ax, by - ay);
    if (!length) return [];
    const nx = ((by - ay) / length) * (thickness / 2),
      ny = (-(bx - ax) / length) * (thickness / 2);
    return [
      [
        [ax + nx, ay + ny],
        [bx + nx, by + ny],
        [bx - nx, by - ny],
        [ax - nx, ay - ny],
      ],
    ];
  });
}

/**
 * Every outline of the landmarks but the gates, at ground level, [[x, y], ...] each.
 * @param {LandmarksData} data @param {WallSettings} p
 * @returns {number[][][]}
 */
function outlines(data, p) {
  const { stations, pylons } = data.cable_car;
  // the mast of a pylon is square, its sides along the cables
  const heading = stations.length
    ? Math.atan2(stations[1][1] - stations[0][1], stations[1][0] - stations[0][0])
    : 0;
  return [
    ...data.towers.map((t) => polygon([t.x, t.y], t.radius, ROUND_SIDES)),
    ...pylons.map((at) => polygon(at, p.pylonFoot, 4, heading + Math.PI / 4)),
    ...data.walls.flatMap((line) => wallRings(line, p.wallThickness)),
    ...(data.monuments ?? []).flatMap((m) => (m.style === 'shelter' ? postRings(m.ring) : [m.ring])),
    ...(data.stadiums ?? []).flatMap((s) => [
      s.sections.map(([, , x, y]) => [x, y]),
      ...(s.annexes ?? []).map((a) => a.ring),
    ]),
    ...(data.halls ?? []).flatMap((h) => [h.ring, ...h.annexes.map((a) => a.ring)]),
    ...(data.shells ?? []).flatMap(shellFootprint),
    ...(data.composites ?? []).flatMap(compositeFootprint),
    ...(data.castles ?? []).flatMap((c) => [
      ...castleFootprint(c),
      ...c.towers.map((t) => polygon(t.centre, t.radius + t.batter, ROUND_SIDES)),
    ]),
    ...(data.churches ?? []).flatMap((c) => [
      c.outline,
      ...(c.tower ? [c.tower.ring] : []),
      ...(c.portal?.plinths ?? []),
      ...(c.steps ? [c.steps] : []),
    ]),
    ...(data.mansions ?? []).flatMap((m) => [
      m.outline,
      ...(m.front ? [m.front.ring] : []),
      ...m.towers.map((t) => polygon(t.centre, t.radius, ROUND_SIDES)),
      ...(m.apses ?? []).map((a) => polygon(a.centre, a.radius, a.sides, a.turn)),
      ...(m.porches ?? []).flatMap((o) => o.pillars),
    ]),
  ];
}

/** Bounding box [x0, y0, x1, y1] of a ring. @param {number[][]} ring */
function boxOf(ring) {
  const xs = ring.map((p) => p[0]),
    ys = ring.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

/** Whether the box of an opening meets a box. @param {Opening} o @param {number[]} box */
function meets([ax, ay, bx, by, half], [x0, y0, x1, y1]) {
  return (
    Math.max(ax, bx) + half > x0 &&
    Math.min(ax, bx) - half < x1 &&
    Math.max(ay, by) + half > y0 &&
    Math.min(ay, by) - half < y1
  );
}

/**
 * The carriageways at ground level that pass through a box, one opening per straight piece of road.
 * @param {Pick<RoadsData, 'edges'>} roads @param {number[]} box @returns {Opening[]}
 */
function carriageways(roads, box) {
  /** @type {Opening[]} */
  const out = [];
  for (const [, , , width, layer, , ...line] of roads.edges) {
    // a bridge or an underpass does not cross the outline on the ground
    if (layer !== 0) continue;
    for (let k = 0; k + 3 < line.length; k += 2) {
      /** @type {Opening} */
      const piece = [line[k] / 10, line[k + 1] / 10, line[k + 2] / 10, line[k + 3] / 10, width / 20];
      if (meets(piece, box)) out.push(piece);
    }
  }
  return out;
}

/**
 * What blocks at the landmarks: their outlines, with the ways left open through them.
 * @param {LandmarksData} data @param {Pick<RoadsData, 'edges'>} roads
 * @param {WallSettings} p
 * @returns {LandmarkWall[]}
 */
export function landmarkWalls(data, roads, p) {
  const walls = [
    ...outlines(data, p).map((ring) => ({ ring, openings: /** @type {Opening[]} */ ([]) })),
    ...(data.gates ?? []).map((g) => ({ ring: g.ring, openings: [gatePassage(g)] })),
  ];
  if (!walls.length) return walls;
  // the roads around the landmarks first, the whole network has tens of thousands of edges
  const near = carriageways(roads, boxOf(walls.flatMap((w) => w.ring)));
  for (const wall of walls) {
    const box = boxOf(wall.ring);
    wall.openings.push(...near.filter((piece) => meets(piece, box)));
  }
  return walls;
}

/**
 * Whether a disc of radius `margin` at (x, y) fits in one of the openings of an outline.
 * @param {Opening[]} openings @param {number} x @param {number} y @param {number} margin
 */
export function inOpening(openings, x, y, margin) {
  return openings.some(([ax, ay, bx, by, half]) => {
    const dx = bx - ax,
      dy = by - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(x - ax - dx * t, y - ay - dy * t) <= half - margin;
  });
}
