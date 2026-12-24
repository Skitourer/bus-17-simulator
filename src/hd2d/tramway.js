// @ts-check
/**
 * Tram tracks in the world (#79): track bed and rails along the track axes of the tiles, raised platforms and
 * overhead-line poles with their contact wire. Data: the "rails", "platforms" and "poles" of the tiles
 * (tools/build_streets.py, ADR 0016).
 */
import * as THREE from 'three';

/**
 * A polyline shifted sideways by `d` m (left of its direction when d > 0), its points kept in step.
 * @param {number[][]} pts [x, y] points @param {number} d @returns {number[][]}
 */
export function offsetLine(pts, d) {
  return pts.map(([x, y], k) => {
    const [ax, ay] = pts[Math.max(0, k - 1)];
    const [bx, by] = pts[Math.min(pts.length - 1, k + 1)];
    const L = Math.hypot(bx - ax, by - ay) || 1;
    return [x - ((by - ay) / L) * d, y + ((bx - ax) / L) * d];
  });
}

/**
 * A polyline with extra points so that no segment is longer than `step` m: drawn on the ground, the bed and
 * the rails then follow the ground triangles instead of cutting under them (#148).
 * @param {number[][]} pts [x, y] points @param {number} step @returns {number[][]}
 */
export function densify(pts, step) {
  if (pts.length < 2) return pts.slice();
  const out = [pts[0]];
  for (let k = 1; k < pts.length; k++) {
    const [ax, ay] = pts[k - 1],
      [bx, by] = pts[k];
    const parts = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / step));
    for (let q = 1; q <= parts; q++) out.push([ax + ((bx - ax) * q) / parts, ay + ((by - ay) * q) / parts]);
  }
  return out;
}

/**
 * Points of a flat [x, y, ...] list in decimetres relative to a tile origin, in metres in the world.
 * @param {number[]} flat @param {number} ox @param {number} oy @returns {number[][]}
 */
export function worldPoints(flat, ox, oy) {
  const out = [];
  for (let k = 0; k + 1 < flat.length; k += 2) out.push([ox + flat[k] / 10, oy + flat[k + 1] / 10]);
  return out;
}

/**
 * The tram tracks, platforms and poles of tiles, as one mesh of vertex colours.
 * @param {{h: (x: number, y: number) => number, trackHeight: (x: number, y: number) => number, deckAt: (x: number, y: number) => number | null, tunnelBelow: (x: number, y: number, margin: number) => number | null}} ground drawn
 * ground heights and bridge decks
 * @param {{origin: number[], rails: number[][], bridgeRails: number[][], platforms: number[][], poles: number[][]}[]} tiles
 * @param {import('../settings/settings.js').Settings['trams']} trams
 * @param {number} lift height of the bed above the road (m), like the road markings
 * @param {Pick<import('./contactWire.js').ContactWire, 'height' | 'underBridge'>} contactWire
 * @param {(x: number, y: number) => number | null} trainTrack height of the train track beside a point, if any
 */
export function tramway(ground, tiles, trams, lift, contactWire, trainTrack) {
  /** @type {number[]} */
  const P = [];
  /** @type {number[]} */
  const C = [];
  const colour = (/** @type {string} */ c) => new THREE.Color(c);
  const bed = colour(trams.trackBedColor),
    rail = colour(trams.railColor),
    top = colour(trams.platformColor),
    edge = colour(trams.platformEdgeColor),
    pole = colour(trams.poleColor),
    wire = colour(trams.wireColor);
  /** @param {number[][]} q four corners [x, height, -y] @param {THREE.Color} col */
  const quad = (q, col) => {
    P.push(...q[0], ...q[1], ...q[2], ...q[0], ...q[2], ...q[3]);
    for (let k = 0; k < 6; k++) C.push(col.r, col.g, col.b);
  };
  /** height of the ground, or of the deck for the tracks on bridges (#155) */
  let base = (/** @type {number} */ x, /** @type {number} */ y) => ground.h(x, y);
  const onGround = base;
  const onTrack = (/** @type {number} */ x, /** @type {number} */ y) => ground.trackHeight(x, y);
  const onDeck = (/** @type {number} */ x, /** @type {number} */ y) => ground.deckAt(x, y) ?? ground.h(x, y);
  /** @param {number} x @param {number} y @param {number} up */
  const at = (x, y, up) => [x, base(x, y) + up, -y];
  /** @param {number[]} p [x, y] @param {number} up */
  const on = ([x, y], up) => at(x, y, up);
  /**
   * Flat band between two parallel lines.
   * @param {number[][]} a @param {number[][]} b @param {number} up @param {THREE.Color} col
   */
  const band = (a, b, up, col) => {
    for (let k = 0; k + 1 < a.length; k++)
      quad([on(a[k], up), on(b[k], up), on(b[k + 1], up), on(a[k + 1], up)], col);
  };
  for (const tile of tiles) {
    const [ox, oy] = tile.origin;
    for (const [flat, deck] of [
      ...tile.rails.map((r) => /** @type {[number[], boolean]} */ ([r, false])),
      ...tile.bridgeRails.map((r) => /** @type {[number[], boolean]} */ ([r, true])),
    ]) {
      base = deck ? onDeck : onTrack;
      const axis = densify(worldPoints(flat, ox, oy), trams.railSampleStep);
      const half = trams.trackBedWidth / 2;
      band(offsetLine(axis, half), offsetLine(axis, -half), lift, bed);
      for (const side of [-1, 1]) {
        const centre = (side * trams.gauge) / 2;
        band(
          offsetLine(axis, centre + trams.railWidth / 2),
          offsetLine(axis, centre - trams.railWidth / 2),
          lift + 0.01,
          rail,
        );
      }
      // contact wire above the axis, seen from the side
      for (let k = 0; k + 1 < axis.length; k++) {
        const [x0, y0] = axis[k],
          [x1, y1] = axis[k + 1];
        const h0 = contactWire.height(x0, y0),
          h1 = contactWire.height(x1, y1);
        quad([at(x0, y0, h0 - 0.06), at(x1, y1, h1 - 0.06), at(x1, y1, h1), at(x0, y0, h0)], wire);
      }
    }
    base = onGround;
    for (const flat of tile.platforms) platform(worldPoints(flat, ox, oy));
    for (const [px, py, mrad, level = 0] of tile.poles)
      mast(ox + px / 10, oy + py / 10, mrad / 1000, level === 1);
  }

  /** A raised platform: an outline (closed) or a narrow line widened to 2 m. @param {number[][]} pts */
  function platform(pts) {
    const closed =
      pts.length >= 4 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1];
    const ring = closed ? pts.slice(0, -1) : [...offsetLine(pts, 1), ...offsetLine(pts, -1).reverse()];
    // a platform beside a train track on its bank: a corner over the foot of the bank stays level with the
    // track, the platform would come down through the street under the railway (#219)
    const level = ring.map(([x, y]) => {
      const z = ground.h(x, y),
        track = trainTrack(x, y);
      return (track !== null && track - z > trams.platformBankHeight ? track : z) + trams.platformHeight;
    });
    const contour = ring.map(([x, y]) => new THREE.Vector2(x, y));
    for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(contour, [])) {
      for (const v of [a, b, c]) P.push(ring[v][0], level[v], -ring[v][1]);
      for (let k = 0; k < 3; k++) C.push(top.r, top.g, top.b);
    }
    for (let k = 0; k < ring.length; k++) {
      const next = (k + 1) % ring.length;
      const side = densify([ring[k], ring[next]], trams.railSampleStep);
      for (let q = 0; q + 1 < side.length; q++) {
        const [[x0, y0], [x1, y1]] = [side[q], side[q + 1]];
        /** @param {number} f @returns {number} height of the top of the side, a share f along it */
        const topAt = (f) => level[k] + ((level[next] - level[k]) * f) / (side.length - 1);
        const [t0, t1] = [topAt(q), topAt(q + 1)];
        // down to the ground, but not into a tunnel below (#219)
        const over = [side[q], side[q + 1]].some(([x, y]) => ground.tunnelBelow(x, y, 0) !== null);
        const [b0, b1] = over
          ? [t0 - trams.platformHeight, t1 - trams.platformHeight]
          : [ground.h(x0, y0), ground.h(x1, y1)];
        quad(
          [
            [x0, b0, -y0],
            [x1, b1, -y1],
            [x1, t1, -y1],
            [x0, t0, -y0],
          ],
          edge,
        );
      }
    }
  }

  /**
   * An overhead-line pole beside the track, its arm over the track; on the deck for a bridge track.
   * @param {number} x @param {number} y @param {number} heading @param {boolean} deck
   */
  function mast(x, y, heading, deck) {
    const ax = x - Math.sin(heading) * 2.2,
      ay = y + Math.cos(heading) * 2.2;
    // under a bridge the wire hangs from the deck
    if (!deck && (contactWire.underBridge(x, y) || contactWire.underBridge(ax, ay))) return;
    const w = trams.poleWidth / 2,
      H = trams.poleHeight;
    const corners = [
      [x - w, y - w],
      [x + w, y - w],
      [x + w, y + w],
      [x - w, y + w],
    ];
    const foot = deck ? onDeck(x, y) : ground.h(x, y);
    // the arm goes by the track: the pole may stand lower, in the trench of a street under it (#219)
    const z = deck ? foot : onTrack(ax, ay);
    /** @param {number[]} c @param {number} up */
    const p = ([cx, cy], up) => [cx, z + up, -cy];
    for (let k = 0; k < 4; k++)
      quad(
        [
          p(corners[k], foot - z),
          p(corners[(k + 1) % 4], foot - z),
          p(corners[(k + 1) % 4], H),
          p(corners[k], H),
        ],
        pole,
      );
    // arm to the left of the heading (over the track), at the wire height
    const h = contactWire.height(ax, ay) + 0.3;
    quad([p([x, y], h), p([ax, ay], h), p([ax, ay], h + 0.12), p([x, y], h + 0.12)], wire);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(
    geo,
    new THREE.MeshLambertMaterial({
      vertexColors: true,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -12,
    }),
  );
  mesh.receiveShadow = true;
  mesh.renderOrder = 3;
  return mesh;
}
