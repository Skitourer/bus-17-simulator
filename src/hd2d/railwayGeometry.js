// @ts-check
/**
 * Shapes of the train tracks (ADR 0023): ballast, banks and walls down to the ground, bridge decks and rails,
 * from the pieces of data/grenoble/railways.json. Pure geometry, no WebGL.
 */

/** Kinds of a piece of track (tools/railways.py). */
export const PIECE = { ballast: 0, bridge: 1, crossing: 2 };

/** @typedef {import('../settings/settings.js').Settings['railway']} RailwaySettings */
/**
 * @typedef {object} RailwayGround
 * @property {(x: number, y: number) => number} h ground height (m)
 * @property {(x: number, y: number) => boolean} onRoad
 * @property {(x: number, y: number) => boolean} keepClear whether a bank here would cover a road or a tram track
 * @property {(x: number, y: number) => number | null} waterLevel
 * @property {(x: number, y: number) => boolean} pierBlocked whether a pier here would stand on a road or a
 * tram track
 */
/** @typedef {{x: number, y: number, z: number, nx: number, ny: number, s: number}} Sample nx, ny: to the left; s: m from the start */
/** @typedef {'rail' | 'ballast' | 'bank' | 'wall' | 'deck' | 'crossing'} Part */
/** @typedef {{positions: number[], parts: Part[]}} Faces two triangles a face, and the part each one belongs to */
/** @typedef {[number, number, number]} Vertex x, height, -y */

/**
 * The samples of a piece, no farther apart than `step` m, with the direction across the track at each.
 * @param {number[]} record [kind, x, y, z, ...]: dm from the tile origin, z in cm @param {number[]} origin
 * @param {number} step @returns {Sample[]}
 */
export function samplesOf(record, [ox, oy], step) {
  /** @type {Sample[]} */
  const out = [];
  let s = 0;
  for (let k = 1; k + 2 < record.length; k += 3) {
    const x = ox + record[k] / 10,
      y = oy + record[k + 1] / 10,
      z = record[k + 2] / 100;
    const from = out[out.length - 1];
    if (!from) {
      out.push({ x, y, z, nx: 0, ny: 0, s });
      continue;
    }
    const length = Math.hypot(x - from.x, y - from.y);
    const parts = Math.max(1, Math.ceil(length / step));
    for (let q = 1; q <= parts; q++) {
      const f = q / parts;
      out.push({
        x: from.x + (x - from.x) * f,
        y: from.y + (y - from.y) * f,
        z: from.z + (z - from.z) * f,
        nx: 0,
        ny: 0,
        s: s + length * f,
      });
    }
    s += length;
  }
  out.forEach((p, k) => {
    const a = out[Math.max(0, k - 1)],
      b = out[Math.min(out.length - 1, k + 1)];
    const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    p.nx = -(b.y - a.y) / length;
    p.ny = (b.x - a.x) / length;
  });
  return out;
}

/**
 * Whether (x, y) lies within `reach` m of one of the polylines.
 * @param {number[][][]} lines [x, y] points (m) @param {number} x @param {number} y @param {number} reach
 */
export function nearLines(lines, x, y, reach) {
  return lines.some((line) =>
    line.some(([ax, ay], k) => {
      if (k + 1 === line.length) return false;
      const dx = line[k + 1][0] - ax,
        dy = line[k + 1][1] - ay;
      const f = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
      return Math.hypot(ax + dx * f - x, ay + dy * f - y) < reach;
    }),
  );
}

/**
 * Height of the nearest train track within `reach` m of (x, y), null without one.
 * @param {number[][][]} tracks [x, y, z] points (m) @param {number} x @param {number} y @param {number} reach
 * @returns {number | null}
 */
export function nearestTrackHeight(tracks, x, y, reach) {
  let best = reach;
  /** @type {number | null} */
  let z = null;
  for (const track of tracks)
    for (let k = 0; k + 1 < track.length; k++) {
      const [ax, ay, az] = track[k],
        [bx, by, bz] = track[k + 1];
      const dx = bx - ax,
        dy = by - ay;
      const f = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
      const d = Math.hypot(ax + dx * f - x, ay + dy * f - y);
      if (d >= best) continue;
      best = d;
      z = az + (bz - az) * f;
    }
  return z;
}

/** The vertex `d` m to the left of a sample, at height `z`. @param {Sample} p @param {number} d @param {number} z @returns {Vertex} */
const beside = (p, d, z) => [p.x + p.nx * d, z, -(p.y + p.ny * d)];

/**
 * One side of the bed at a sample, from its edge down to the ground: a ballast shoulder, then a grass bank, or a
 * wall straight down where the bank would spread over a road or a tram track.
 * @param {RailwayGround} ground @param {Sample} p @param {number} side 1 left, -1 right @param {RailwaySettings} r
 * @returns {{line: [Vertex, Vertex, Vertex], wall: boolean}}
 */
export function bankSide(ground, p, side, r) {
  const half = r.bedWidth / 2;
  /** @param {number} d */
  const groundAt = (d) => ground.h(p.x + p.nx * side * d, p.y + p.ny * side * d);
  const drop = Math.max(0, p.z - groundAt(half));
  const shoulder = Math.min(drop, r.shoulderHeight);
  const run = Math.min(r.bankMaxRun, (drop - shoulder) * r.bankSlope);
  const high = drop > r.shoulderHeight;
  const wall =
    high &&
    [0, 0.5, 1].some((f) => {
      const d = (half + shoulder + run * f) * side;
      return ground.keepClear(p.x + p.nx * d, p.y + p.ny * d);
    });
  const knee = wall ? half : half + shoulder;
  const foot = wall ? half : knee + run;
  const kneeZ = p.z - shoulder;
  return {
    line: [
      beside(p, side * half, p.z),
      beside(p, side * knee, kneeZ),
      beside(p, side * foot, Math.min(kneeZ, groundAt(foot)) - r.groundOverlap),
    ],
    wall,
  };
}

/**
 * Everything drawn for the pieces of one tile: `bed`, the textured top of the ballast (positions, and uv with v
 * counting the sleepers), the plain `faces`, and the `flush` ones that lie on a road like its markings.
 * @param {RailwayGround} ground @param {number[][]} records @param {number[]} origin tile origin (m)
 * @param {RailwaySettings} r @param {number} gauge m between the rails @param {{road: number, sidewalk: number}} lifts
 * height above the ground of what is painted on a road and on a sidewalk (m)
 */
export function railwayGeometry(ground, records, origin, r, gauge, lifts) {
  /** @type {number[]} */
  const bedPositions = [];
  /** @type {number[]} */
  const bedUvs = [];
  /** @type {Faces} */
  const faces = { positions: [], parts: [] };
  /** @type {Faces} */
  const flush = { positions: [], parts: [] };
  /** @param {Vertex} a @param {Vertex} b @param {Vertex} c @param {Vertex} d @param {Part} part @param {Faces} [to] */
  const quad = (a, b, c, d, part, to = faces) => {
    to.positions.push(...a, ...b, ...c, ...a, ...c, ...d);
    to.parts.push(part);
  };

  /** @param {Sample[]} pts */
  const bed = (pts) => {
    const half = r.bedWidth / 2;
    const length = pts[pts.length - 1].s;
    // a whole number of sleepers, so that no sleeper is cut where two pieces meet
    const perMetre = Math.max(1, Math.round(length / r.sleeperSpacing)) / (length || 1);
    for (let k = 0; k + 1 < pts.length; k++) {
      const p = pts[k],
        q = pts[k + 1];
      const [a, b, c, d] = [
        beside(p, half, p.z),
        beside(p, -half, p.z),
        beside(q, -half, q.z),
        beside(q, half, q.z),
      ];
      bedPositions.push(...a, ...b, ...c, ...a, ...c, ...d);
      const v0 = p.s * perMetre,
        v1 = q.s * perMetre;
      bedUvs.push(0, v0, 1, v0, 1, v1, 0, v0, 1, v1, 0, v1);
    }
  };

  /** @param {Sample[]} pts */
  const rails = (pts) => {
    for (const side of [-1, 1]) {
      const inner = (side * gauge) / 2 - r.railWidth / 2,
        outer = inner + r.railWidth;
      for (let k = 0; k + 1 < pts.length; k++) {
        const p = pts[k],
          q = pts[k + 1],
          topP = p.z + r.railHeight,
          topQ = q.z + r.railHeight;
        quad(
          beside(p, outer, topP),
          beside(p, inner, topP),
          beside(q, inner, topQ),
          beside(q, outer, topQ),
          'rail',
        );
        for (const d of [inner, outer])
          quad(beside(p, d, p.z), beside(q, d, q.z), beside(q, d, topQ), beside(p, d, topP), 'rail');
      }
    }
  };

  /** A level crossing: the rails in a darker strip, flush with the road and its sidewalks. @param {Sample[]} pts */
  const crossing = (pts) => {
    /** @param {Sample} p @param {number} d @param {number} up @returns {Vertex} */
    const onRoad = (p, d, up) => {
      const x = p.x + p.nx * d,
        y = p.y + p.ny * d;
      // the slope from a sidewalk to the road lies over the road: under the sidewalk it would be hidden
      const kerbNear = [-1, 0, 1].some(
        (k) => !ground.onRoad(x + p.ny * k * r.crossingStep, y - p.nx * k * r.crossingStep),
      );
      const lift = kerbNear ? lifts.sidewalk : lifts.road;
      return beside(p, d, ground.h(x, y) + lift + up);
    };
    /** @param {number} from @param {number} to @param {number} up @param {Part} part */
    const strip = (from, to, up, part) => {
      for (let k = 0; k + 1 < pts.length; k++) {
        const p = pts[k],
          q = pts[k + 1];
        quad(onRoad(p, to, up), onRoad(p, from, up), onRoad(q, from, up), onRoad(q, to, up), part, flush);
      }
    };
    // in narrow strips, as the kerb of a road crossed at an angle passes under one before the next
    const lanes = 4,
      lane = r.crossingWidth / lanes;
    for (let k = 0; k < lanes; k++) strip((k - lanes / 2) * lane, (k + 1 - lanes / 2) * lane, 0, 'crossing');
    for (const side of [-1, 1]) {
      const middle = (side * gauge) / 2;
      strip(middle - r.railWidth / 2, middle + r.railWidth / 2, 0.01, 'rail');
    }
  };

  /** @param {Sample[]} pts */
  const banks = (pts) => {
    const sides = [1, -1].map((side) => pts.map((p) => bankSide(ground, p, side, r)));
    for (const sections of sides)
      for (let k = 0; k + 1 < pts.length; k++) {
        const { line: a, wall } = sections[k],
          { line: b, wall: nextWall } = sections[k + 1];
        const walled = wall || nextWall;
        quad(a[0], a[1], b[1], b[0], walled ? 'wall' : 'ballast');
        quad(a[1], a[2], b[2], b[1], walled ? 'wall' : 'bank');
      }
    // both ends closed: a bank may end at a bridge or a level crossing
    for (const k of [0, pts.length - 1]) {
      const [left, right] = sides.map((sections) => sections[k].line);
      quad(left[0], left[1], right[1], right[0], 'wall');
      quad(left[1], left[2], right[2], right[1], 'wall');
    }
  };

  /** @param {Sample[]} pts */
  const deck = (pts) => {
    const half = r.bedWidth / 2 + r.deckMargin;
    let sinceLastPier = r.pierSpacing / 2;
    for (let k = 0; k + 1 < pts.length; k++) {
      const p = pts[k],
        q = pts[k + 1];
      const low = -r.deckDepth;
      for (const side of [-1, 1])
        quad(
          beside(p, side * half, p.z + low),
          beside(q, side * half, q.z + low),
          beside(q, side * half, q.z + r.deckKerb),
          beside(p, side * half, p.z + r.deckKerb),
          'deck',
        );
      // under the ballast and seen from below
      for (const dz of [low, -r.deckDepth / 2])
        quad(
          beside(p, half, p.z + dz),
          beside(p, -half, p.z + dz),
          beside(q, -half, q.z + dz),
          beside(q, half, q.z + dz),
          'deck',
        );
      sinceLastPier += q.s - p.s;
      if (sinceLastPier < r.pierSpacing) continue;
      const groundZ = ground.h(q.x, q.y);
      // in a river the pier stands on the bed, below the water surface
      const foot = Math.min(groundZ, (ground.waterLevel(q.x, q.y) ?? Infinity) - 1);
      if (q.z + low - foot < r.pierMinHeight || ground.pierBlocked(q.x, q.y)) continue;
      sinceLastPier = 0;
      pier(q, foot - r.groundOverlap, q.z + low);
    }
  };

  /** A wall pier across the track. @param {Sample} p @param {number} foot @param {number} top */
  const pier = (p, foot, top) => {
    const along = r.pierWidth / 2,
      across = r.bedWidth / 2;
    /** @param {number} a along @param {number} d across @param {number} z @returns {Vertex} */
    const at = (a, d, z) => [p.x + p.ny * a + p.nx * d, z, -(p.y - p.nx * a + p.ny * d)];
    const corners = [
      [-along, -across],
      [along, -across],
      [along, across],
      [-along, across],
    ];
    corners.forEach(([a, d], k) => {
      const [b, e] = corners[(k + 1) % 4];
      quad(at(a, d, foot), at(b, e, foot), at(b, e, top), at(a, d, top), 'deck');
    });
  };

  for (const record of records) {
    const kind = record[0];
    const pts = samplesOf(record, origin, kind === PIECE.crossing ? r.crossingStep : r.sampleStep);
    if (pts.length < 2) continue;
    if (kind === PIECE.crossing) {
      crossing(pts);
      continue;
    }
    rails(pts);
    bed(pts);
    if (kind === PIECE.bridge) deck(pts);
    else banks(pts);
  }
  return { bed: { positions: bedPositions, uvs: bedUvs }, faces, flush };
}
