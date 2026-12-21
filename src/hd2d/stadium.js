// @ts-check
/**
 * Stadiums drawn by hand (#298), from the `stadiums` of data/grenoble/landmarks.json: the Stade des Alpes
 * (Chaix & Morel, 2008), its pitch with its lines, four stands joined at rounded corners and the swelling glass
 * roof on steel arches that wraps the stands and comes down onto the outline. Each cross-section of the data
 * joins the edge of the pitch to the outline, so the stands and the roof are strips between sections.
 */
import * as THREE from 'three';
import { orientedBox } from './roofs.js';

/** @typedef {import('./ground.js').Ground} Ground */
/** @typedef {import('../settings/settings.js').Settings['stadium']} StadiumSettings */

/**
 * @typedef {object} StadiumData
 * @property {string} name @property {number} height of the crest of the roof above the pitch (m)
 * @property {number[][]} sections [px, py, ox, oy] on each ray from the centre of the pitch: edge of the
 * pitch, outline (m), counter-clockwise
 * @property {{ring: number[][], height: number}[]} [annexes] light structures around it, drawn plain (m)
 */

/**
 * Height of the roof above the pitch at `u` across it, from its inner edge (0) to the outline (1): a quarter
 * sine up to the crest, then a quarter cosine down to the eave, so that it swells and falls steeply outside.
 * @param {number} u @param {number} crestHeight (m) @param {StadiumSettings} p
 */
export function roofHeight(u, crestHeight, p) {
  const c = p.roofCrest;
  if (u <= c)
    return p.roofInnerHeight + (crestHeight - p.roofInnerHeight) * Math.sin((Math.PI / 2) * (u / c));
  return p.eaveHeight + (crestHeight - p.eaveHeight) * Math.cos((Math.PI / 2) * ((u - c) / (1 - c)));
}

/**
 * The point at fraction `f` of a cross-section, from the edge of the pitch (0) to the outline (1).
 * @param {number[]} section [px, py, ox, oy] @param {number} f @returns {[number, number]}
 */
export function along(section, f) {
  const [px, py, ox, oy] = section;
  return [px + (ox - px) * f, py + (oy - py) * f];
}

/**
 * Every stadium in one group.
 * @param {Ground} ground @param {StadiumData[]} stadiums @param {StadiumSettings} p
 */
export function buildStadiums(ground, stadiums, p) {
  const group = new THREE.Group();
  for (const s of stadiums) group.add(stadium(ground, s, p));
  return group;
}

/**
 * One stadium: pitch, stands with the plinth under the eave, glass roof and its arches.
 * @param {Ground} ground @param {StadiumData} s @param {StadiumSettings} p
 */
function stadium(ground, s, p) {
  const group = new THREE.Group();
  const n = s.sections.length;
  // the pitch is level: at the highest ground of its edge, the stands hide the gap below it elsewhere
  let level = -Infinity;
  for (const [px, py] of s.sections) level = Math.max(level, ground.h(px, py));
  /** @param {number} x @param {number} y @param {number} z */
  const v = (x, y, z) => [x, level + z, -y];

  // stands: the pitch wall, the rows up to the top, the back wall down to the pitch level
  /** @type {number[]} */ const standP = [];
  /** @type {number[]} */ const standU = [];
  // the plinth: glazed concourse along the outline, from the ground to the eave
  /** @type {number[]} */ const plinth = [];
  /** @type {number[]} */ const roof = [];
  /** @type {number[]} */ const ribs = [];
  const rowRepeat = Math.hypot(p.standTop - p.standFront, 1) / p.seatRow;
  /** @param {number[]} P @param {number[][]} q four corners, counter-clockwise */
  const quad = (P, q) => P.push(...q[0], ...q[1], ...q[2], ...q[0], ...q[2], ...q[3]);
  const roofAt = (/** @type {number[]} */ section, /** @type {number} */ u) => {
    const [x, y] = along(section, p.roofInner + (1 - p.roofInner) * u);
    return v(x, y, roofHeight(u, s.height, p));
  };
  for (let k = 0; k < n; k++) {
    const a = s.sections[k],
      b = s.sections[(k + 1) % n];
    const [ax, ay] = along(a, 0),
      [bx, by] = along(b, 0);
    const [atx, aty] = along(a, p.standDepth),
      [btx, bty] = along(b, p.standDepth);
    quad(standP, [v(ax, ay, -1), v(bx, by, -1), v(bx, by, p.standFront), v(ax, ay, p.standFront)]);
    quad(standP, [
      v(ax, ay, p.standFront),
      v(bx, by, p.standFront),
      v(btx, bty, p.standTop),
      v(atx, aty, p.standTop),
    ]);
    quad(standP, [v(atx, aty, p.standTop), v(btx, bty, p.standTop), v(btx, bty, -1), v(atx, aty, -1)]);
    // the rows of seats repeat up the rake; the walls take the plain colour of the first texel row
    standU.push(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
    standU.push(0, 0, 1, 0, 1, rowRepeat, 0, 0, 1, rowRepeat, 0, rowRepeat);
    standU.push(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
    const [aox, aoy] = along(a, 1),
      [box, boy] = along(b, 1);
    const ga = ground.h(aox, aoy) - level - 0.5,
      gb = ground.h(box, boy) - level - 0.5;
    quad(plinth, [v(aox, aoy, ga), v(box, boy, gb), v(box, boy, p.eaveHeight), v(aox, aoy, p.eaveHeight)]);
    for (let r = 0; r < p.roofRows; r++) {
      const u0 = r / p.roofRows,
        u1 = (r + 1) / p.roofRows;
      quad(roof, [roofAt(a, u0), roofAt(b, u0), roofAt(b, u1), roofAt(a, u1)]);
    }
    // the steel: an arch across the roof every few sections, and the inner edge and the crest all around,
    // flat bars standing just outside the glass
    const across = unit(a),
      round = unit([a[2], a[3], b[2], b[3]]);
    /** @param {number[]} section @param {number} u */
    const steelAt = (section, u) => {
      const [x, y, z] = roofAt(section, u);
      return [x + across[0] * p.ribOutside, y + p.ribOutside, z - across[1] * p.ribOutside];
    };
    if (k % p.ribEvery === 0)
      for (let r = 0; r < p.roofRows; r++)
        bar(ribs, steelAt(a, r / p.roofRows), steelAt(a, (r + 1) / p.roofRows), round, p.ribWidth);
    for (const u of [0, Math.round(p.roofCrest * p.roofRows) / p.roofRows])
      bar(ribs, steelAt(a, u), steelAt(b, u), across, p.ribWidth);
  }

  const stands = mesh(
    standP,
    new THREE.MeshLambertMaterial({ map: seatRows(), color: p.seatColor, side: THREE.DoubleSide }),
  );
  stands.geometry.setAttribute('uv', new THREE.Float32BufferAttribute(standU, 2));
  const base = mesh(plinth, new THREE.MeshLambertMaterial({ color: p.plinthColor, side: THREE.DoubleSide }));
  // glass lets the light through: only the stands, the plinth and the arches cast shadows
  const glass = mesh(
    roof,
    new THREE.MeshLambertMaterial({
      color: p.roofColor,
      transparent: true,
      opacity: p.roofOpacity,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  glass.castShadow = false;
  const steel = mesh(ribs, new THREE.MeshLambertMaterial({ color: p.ribColor, side: THREE.DoubleSide }));
  group.add(pitch(s, level, p), stands, base, glass, steel);
  if (s.annexes?.length) group.add(annexes(ground, s.annexes, p));
  return group;
}

/**
 * The light structures around a stadium: plain blocks on the ground, without the windows of a building.
 * @param {Ground} ground @param {{ring: number[][], height: number}[]} list @param {StadiumSettings} p
 */
function annexes(ground, list, p) {
  /** @type {number[]} */
  const P = [];
  for (const { ring, height } of list) {
    let low = Infinity;
    for (const [x, y] of ring) low = Math.min(low, ground.h(x, y));
    const base = low - 0.5,
      top = low + height;
    for (let i = 0; i < ring.length; i++) {
      const [x0, y0] = ring[i],
        [x1, y1] = ring[(i + 1) % ring.length];
      P.push(x0, base, -y0, x1, base, -y1, x1, top, -y1, x0, base, -y0, x1, top, -y1, x0, top, -y0);
    }
    for (const t of THREE.ShapeUtils.triangulateShape(
      ring.map(([x, y]) => new THREE.Vector2(x, y)),
      [],
    ))
      for (const k of [t[0], t[2], t[1]]) P.push(ring[k][0], top, -ring[k][1]);
  }
  return mesh(P, new THREE.MeshLambertMaterial({ color: p.annexColor, side: THREE.DoubleSide }));
}

/**
 * Horizontal unit vector from the first to the second point of [x0, y0, x1, y1].
 * @param {number[]} q @returns {[number, number]}
 */
function unit(q) {
  const dx = q[2] - q[0],
    dy = q[3] - q[1];
  const L = Math.hypot(dx, dy) || 1;
  return [dx / L, dy / L];
}

/**
 * A flat bar from `from` to `to` (Three.js frame), `width` wide along the horizontal map direction `side`.
 * @param {number[]} P @param {number[]} from @param {number[]} to @param {[number, number]} side
 * @param {number} width
 */
function bar(P, from, to, side, width) {
  const ox = (side[0] * width) / 2,
    oz = (-side[1] * width) / 2;
  const corner = (/** @type {number[]} */ q, /** @type {number} */ s) => [q[0] + ox * s, q[1], q[2] + oz * s];
  const q = [corner(from, -1), corner(to, -1), corner(to, 1), corner(from, 1)];
  P.push(...q[0], ...q[1], ...q[2], ...q[0], ...q[2], ...q[3]);
}

/**
 * A mesh of triangles [x, y, z, ...] that casts and receives shadows.
 * @param {number[]} P @param {THREE.Material} material
 */
function mesh(P, material) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, material);
  m.castShadow = m.receiveShadow = true;
  return m;
}

/** Rows of seats: a light row and its darker step, repeating up the stands. */
function seatRows() {
  const c = document.createElement('canvas');
  c.width = 1;
  c.height = 4;
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 1, 4);
  g.fillStyle = '#9a9a9a';
  g.fillRect(0, 3, 1, 1);
  return pixelTexture(c, true);
}

/** @param {HTMLCanvasElement} c @param {boolean} repeat */
function pixelTexture(c, repeat) {
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestMipmapNearestFilter;
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/**
 * The pitch: the area inside the stands, mown in stripes, the field of play marked in its middle along the
 * long axis of the area.
 * @param {StadiumData} s @param {number} level @param {StadiumSettings} p
 */
function pitch(s, level, p) {
  const edge = s.sections.map(([px, py]) => [px, py]);
  const box = orientedBox(edge);
  const vx = -box.uy,
    vy = box.ux;
  const P = [],
    U = [];
  for (const t of THREE.ShapeUtils.triangulateShape(
    edge.map(([x, y]) => new THREE.Vector2(x, y)),
    [],
  ))
    for (const k of [t[0], t[2], t[1]]) {
      const [x, y] = edge[k];
      const a = (x - box.cx) * box.ux + (y - box.cy) * box.uy,
        b = (x - box.cx) * vx + (y - box.cy) * vy;
      P.push(x, level + 0.15, -y);
      U.push(a / box.length + 0.5, b / box.width + 0.5);
    }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  geo.computeVertexNormals();
  const m = new THREE.Mesh(
    geo,
    new THREE.MeshLambertMaterial({ map: pitchDrawing(box.length, box.width, p), side: THREE.DoubleSide }),
  );
  m.receiveShadow = true;
  return m;
}

/**
 * Drawing of the pitch area, `length` × `width` metres, one pixel every pitchTexel: stripes and markings.
 * @param {number} length @param {number} width @param {StadiumSettings} p
 */
function pitchDrawing(length, width, p) {
  const c = document.createElement('canvas');
  c.width = Math.ceil(length / p.pitchTexel);
  c.height = Math.ceil(width / p.pitchTexel);
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
  const px = 1 / p.pitchTexel;
  g.fillStyle = p.pitchColor;
  g.fillRect(0, 0, c.width, c.height);
  // stripes across the length, from the middle of the field so that they fall symmetrically
  g.fillStyle = p.pitchStripeColor;
  const first = length / 2 - Math.ceil(length / 2 / p.pitchStripe) * p.pitchStripe;
  for (let x = first, k = 0; x < length; x += p.pitchStripe, k++)
    if (k % 2) g.fillRect(Math.round(x * px), 0, Math.round(p.pitchStripe * px), c.height);
  // the markings, one pixel wide, centred on the area
  g.strokeStyle = p.pitchLineColor;
  g.lineWidth = 1;
  g.translate(c.width / 2, c.height / 2);
  g.scale(px, px);
  g.lineWidth = p.pitchTexel;
  const L = p.pitchLength / 2,
    W = p.pitchWidth / 2;
  g.strokeRect(-L, -W, 2 * L, 2 * W);
  g.beginPath();
  g.moveTo(0, -W);
  g.lineTo(0, W);
  g.moveTo(p.centreCircle, 0);
  g.arc(0, 0, p.centreCircle, 0, Math.PI * 2);
  g.stroke();
  for (const side of [-1, 1]) {
    for (const area of [
      { depth: p.penaltyAreaDepth, width: p.penaltyAreaWidth },
      { depth: p.goalAreaDepth, width: p.goalAreaWidth },
    ])
      g.strokeRect(side > 0 ? L - area.depth : -L, -area.width / 2, area.depth, area.width);
    g.fillStyle = p.pitchLineColor;
    g.fillRect(side * (L - p.penaltyMark) - p.pitchTexel / 2, -p.pitchTexel / 2, p.pitchTexel, p.pitchTexel);
  }
  return pixelTexture(c, false);
}

/**
 * Whether a point lies inside the outline of a stadium or one of its annexes (its building of the data is
 * then left out).
 * @param {StadiumData[]} stadiums @param {number} x @param {number} y
 */
export function insideStadium(stadiums, x, y) {
  return stadiums.some(
    (s) =>
      insideRing(
        s.sections.map(([, , ox, oy]) => [ox, oy]),
        x,
        y,
      ) || (s.annexes ?? []).some((a) => insideRing(a.ring, x, y)),
  );
}

/** Even-odd test of a point in a ring. @param {number[][]} r @param {number} x @param {number} y */
function insideRing(r, x, y) {
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i],
      [xj, yj] = r[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
