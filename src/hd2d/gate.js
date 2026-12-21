// @ts-check
/**
 * City gates drawn by hand (#298), from the `gates` of data/grenoble/landmarks.json: the Porte de France
 * (1620). A stone block on its four corners with a vaulted passage through two opposite faces, ashlar faces
 * with pilasters, a blind arch and the voussoirs of the passage, rendered side walls with quoins, a cornice,
 * a pediment with two trophies above each arched face and a two-tier slate roof under a finial.
 */
import * as THREE from 'three';

/** @typedef {import('./ground.js').Ground} Ground */
/** @typedef {import('../settings/settings.js').Settings['gates']} GateSettings */

/**
 * @typedef {object} GateData
 * @property {string} name @property {number[][]} ring four corners [x, y] (m)
 * @property {number} facade index of the first arched face (corner k to k + 1); the opposite one is arched too
 * @property {number} height walls up to the cornice (m) @property {number} top of the roof (m)
 * @property {number[]} arch width and height of the passage to the crown of its arch (m)
 * @property {number} pediment height above the cornice (m)
 */

/**
 * Outline of a passage in the plane of its face, from its foot on one side over the arch to the foot on the
 * other: [u from the middle of the face, v above the ground] (m).
 * @param {number} width @param {number} height to the crown @param {number} segments of the half circle
 * @param {number} foot height of the feet (below the ground, so that the passage meets it)
 * @returns {number[][]}
 */
export function archProfile(width, height, segments, foot) {
  const r = width / 2,
    spring = height - r;
  const out = [[-r, foot]];
  for (let k = 0; k <= segments; k++) {
    const a = Math.PI - (Math.PI * k) / segments;
    out.push([r * Math.cos(a), spring + r * Math.sin(a)]);
  }
  out.push([r, foot]);
  return out;
}

/**
 * Whether a point lies inside a gate (its building of the data is then left out).
 * @param {GateData[]} gates @param {number} x @param {number} y
 */
export function insideGate(gates, x, y) {
  return gates.some(({ ring }) => {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i],
        [xj, yj] = ring[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  });
}

/**
 * Every gate in one group.
 * @param {Ground} ground @param {GateData[]} gates @param {GateSettings} p
 */
export function buildGates(ground, gates, p) {
  const group = new THREE.Group();
  for (const g of gates) group.add(gate(ground, g, p));
  return group;
}

/**
 * A face of the block in its own plane: corner `a` to corner `b`, `out` its outward unit normal (map frame).
 * @typedef {{a: number[], b: number[], length: number, along: number[], out: number[]}} Face
 */

/** @param {number[][]} ring @param {number} k @param {number[]} centre @returns {Face} */
function faceOf(ring, k, centre) {
  const a = ring[k % 4],
    b = ring[(k + 1) % 4];
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const along = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
  let out = [along[1], -along[0]];
  const mx = (a[0] + b[0]) / 2 - centre[0],
    my = (a[1] + b[1]) / 2 - centre[1];
  if (out[0] * mx + out[1] * my < 0) out = [-out[0], -out[1]];
  return { a, b, length, along, out };
}

/**
 * One gate.
 * @param {Ground} ground @param {GateData} g @param {GateSettings} p
 */
function gate(ground, g, p) {
  const ring = g.ring;
  const centre = [ring.reduce((s, c) => s + c[0], 0) / 4, ring.reduce((s, c) => s + c[1], 0) / 4];
  const low = Math.min(...ring.map(([x, y]) => ground.h(x, y)));
  const base = -0.5,
    wall = g.height;
  /** map point (x, y) at height z above the lowest corner, in the Three.js frame */
  const v = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) => [x, low + z, -y];
  /** @param {Face} f @param {number} u from the middle of the face @param {number} z @param {number} [o] outwards */
  const onFace = (f, u, z, o = 0) => {
    const s = f.length / 2 + u;
    return v(f.a[0] + f.along[0] * s + f.out[0] * o, f.a[1] + f.along[1] * s + f.out[1] * o, z);
  };
  const faces = [0, 1, 2, 3].map((k) => faceOf(ring, g.facade + k, centre));
  const profile = archProfile(g.arch[0], g.arch[1], p.archSegments, base);

  /** @type {{P: number[], U: number[]}} */ const arched = { P: [], U: [] };
  /** @type {{P: number[], U: number[]}} */ const plain = { P: [], U: [] };
  /** @type {number[]} */ const passage = [];
  /** @type {number[]} */ const stone = [];
  /** @type {number[]} */ const roof = [];
  /** @param {number[]} P @param {number[][]} q */
  const quad = (P, q) => P.push(...q[0], ...q[1], ...q[2], ...q[0], ...q[2], ...q[3]);

  for (const k of [0, 2]) {
    // the arched face, triangulated around the passage
    const f = faces[k];
    const L = f.length / 2;
    const contour = [
      [-L, base],
      [L, base],
      [L, wall],
      [-L, wall],
    ].map(([a, b]) => new THREE.Vector2(a, b));
    const hole = profile.map(([a, b]) => new THREE.Vector2(a, b));
    // the passage reaches the foot of the face: the face goes a hair lower, so that the hole stays inside it
    contour[0].y = contour[1].y = base - 0.01;
    const points = [...contour, ...hole];
    for (const t of THREE.ShapeUtils.triangulateShape(contour, [hole]))
      for (const i of t) {
        const q = points[i];
        arched.P.push(...onFace(f, q.x, q.y));
        arched.U.push((q.x + L) / f.length, (q.y - base) / (wall - base));
      }
  }
  // the vault of the passage, from one arched face to the other (the opposite face runs the other way)
  for (let i = 0; i + 1 < profile.length; i++) {
    const [u0, z0] = profile[i],
      [u1, z1] = profile[i + 1];
    quad(passage, [
      onFace(faces[0], u0, z0),
      onFace(faces[0], u1, z1),
      onFace(faces[2], -u1, z1),
      onFace(faces[2], -u0, z0),
    ]);
  }
  for (const k of [1, 3]) {
    const f = faces[k];
    const L = f.length / 2;
    quad(plain.P, [onFace(f, -L, base), onFace(f, L, base), onFace(f, L, wall), onFace(f, -L, wall)]);
    plain.U.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1);
  }

  // the cornice: a band standing out all around the top of the walls
  const d = p.corniceDepth;
  const cornice = faces.map((f) => onFace(f, -f.length / 2 - d, 0, d));
  const corners = faces.map((f) => onFace(f, -f.length / 2, 0));
  const at = (/** @type {number[]} */ c, /** @type {number} */ z) => [c[0], low + z, c[2]];
  const under = wall - p.corniceThickness;
  for (let k = 0; k < 4; k++) {
    const k1 = (k + 1) % 4;
    quad(stone, [at(cornice[k], under), at(cornice[k1], under), at(cornice[k1], wall), at(cornice[k], wall)]);
    // its underside, seen from the street
    quad(stone, [
      at(corners[k], under),
      at(corners[k1], under),
      at(cornice[k1], under),
      at(cornice[k], under),
    ]);
  }
  for (const t of [
    [0, 1, 2],
    [0, 2, 3],
  ])
    for (const k of t) stone.push(...at(cornice[k], wall));

  // the roof: a steep lower tier from the cornice to its break, then a pyramid up to the finial
  const apex = [centre[0], low + g.top, -centre[1]];
  const breakZ = wall + (g.top - wall) * p.roofBreak;
  const inner = cornice.map((c) => [
    c[0] + (apex[0] - c[0]) * p.roofInset,
    low + breakZ,
    c[2] + (apex[2] - c[2]) * p.roofInset,
  ]);
  for (let k = 0; k < 4; k++) {
    const k1 = (k + 1) % 4;
    quad(roof, [at(cornice[k], wall), at(cornice[k1], wall), inner[k1], inner[k]]);
    roof.push(...inner[k], ...inner[k1], ...apex);
  }
  cone(roof, apex, p.finialRadius, p.finialHeight);

  // above each arched face: the pediment on the cornice, a trophy at each end
  for (const k of [0, 2]) {
    const f = faces[k];
    pediment(stone, f, onFace, wall, g.pediment, p);
    for (const u of [-1, 1]) {
      const c = onFace(f, u * (f.length / 2 - p.trophySize), wall, d - p.trophySize / 2);
      box(stone, c, p.trophySize * 0.6, p.trophySize, f);
      cone(stone, [c[0], c[1] + p.trophySize, c[2]], p.trophySize * 0.3, p.trophySize * 0.8);
    }
  }

  const group = new THREE.Group();
  group.add(
    textured(arched, facadeDrawing(faces[0].length, wall - base, -base, g, p)),
    textured(plain, sideDrawing(faces[1].length, wall - base, -base, p)),
    lambert(passage, p.passageColor),
    lambert(stone, p.ashlarColor),
    lambert(roof, p.slateColor, true),
  );
  return group;
}

/**
 * A pediment standing on the cornice of a face: straight sides, then a segmental top up to `height`.
 * @param {number[]} P @param {Face} f @param {(f: Face, u: number, z: number, o?: number) => number[]} onFace
 * @param {number} wall @param {number} height @param {GateSettings} p
 */
function pediment(P, f, onFace, wall, height, p) {
  if (height <= 0) return;
  const half = (f.length * p.pedimentWidth) / 2,
    side = height * p.pedimentShoulder;
  /** @type {number[][]} [u, z] */
  const outline = [[-half, wall]];
  for (let k = 0; k <= p.archSegments; k++) {
    const t = k / p.archSegments;
    outline.push([-half + 2 * half * t, wall + side + (height - side) * Math.sin(Math.PI * t)]);
  }
  outline.push([half, wall]);
  const front = p.corniceDepth,
    back = p.corniceDepth - p.pedimentDepth;
  for (const o of [front, back])
    for (let k = 1; k + 1 < outline.length; k++)
      P.push(
        ...onFace(f, outline[0][0], outline[0][1], o),
        ...onFace(f, outline[k][0], outline[k][1], o),
        ...onFace(f, outline[k + 1][0], outline[k + 1][1], o),
      );
  for (let k = 0; k + 1 < outline.length; k++) {
    const [u0, z0] = outline[k],
      [u1, z1] = outline[k + 1];
    const q = [
      onFace(f, u0, z0, front),
      onFace(f, u1, z1, front),
      onFace(f, u1, z1, back),
      onFace(f, u0, z0, back),
    ];
    P.push(...q[0], ...q[1], ...q[2], ...q[0], ...q[2], ...q[3]);
  }
}

/**
 * A box on its base centre `c` (Three.js frame), `size` along the face and `height` high, square in plan.
 * @param {number[]} P @param {number[]} c @param {number} size @param {number} height @param {Face} f
 */
function box(P, c, size, height, f) {
  const ax = (f.along[0] * size) / 2,
    az = (-f.along[1] * size) / 2,
    ox = (f.out[0] * size) / 2,
    oz = (-f.out[1] * size) / 2;
  const corners = [
    [c[0] - ax - ox, c[2] - az - oz],
    [c[0] + ax - ox, c[2] + az - oz],
    [c[0] + ax + ox, c[2] + az + oz],
    [c[0] - ax + ox, c[2] - az + oz],
  ];
  for (let k = 0; k < 4; k++) {
    const [x0, z0] = corners[k],
      [x1, z1] = corners[(k + 1) % 4];
    P.push(
      x0,
      c[1],
      z0,
      x1,
      c[1],
      z1,
      x1,
      c[1] + height,
      z1,
      x0,
      c[1],
      z0,
      x1,
      c[1] + height,
      z1,
      x0,
      c[1] + height,
      z0,
    );
  }
  const top = corners.map(([x, z]) => [x, c[1] + height, z]);
  P.push(...top[0], ...top[1], ...top[2], ...top[0], ...top[2], ...top[3]);
}

/**
 * A four-sided cone standing on `c` (Three.js frame).
 * @param {number[]} P @param {number[]} c @param {number} radius @param {number} height
 */
function cone(P, c, radius, height) {
  for (let k = 0; k < 4; k++) {
    const a0 = (k * Math.PI) / 2,
      a1 = ((k + 1) * Math.PI) / 2;
    P.push(
      c[0] + radius * Math.cos(a0),
      c[1],
      c[2] + radius * Math.sin(a0),
      c[0] + radius * Math.cos(a1),
      c[1],
      c[2] + radius * Math.sin(a1),
      c[0],
      c[1] + height,
      c[2],
    );
  }
}

/** @param {number[]} P @param {string} colour @param {boolean} [flat] */
function lambert(P, colour, flat = false) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(
    geo,
    new THREE.MeshLambertMaterial({ color: colour, side: THREE.DoubleSide, flatShading: flat }),
  );
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

/** @param {{P: number[], U: number[]}} w @param {HTMLCanvasElement} canvas */
function textured(w, canvas) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(w.P, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(w.U, 2));
  geo.computeVertexNormals();
  const t = new THREE.CanvasTexture(canvas);
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestMipmapNearestFilter;
  t.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: t, side: THREE.DoubleSide }));
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

/**
 * A canvas `width` × `height` metres at the texel of the gates, with a drawing helper in metres from its
 * bottom-left corner.
 * @param {number} width @param {number} height @param {GateSettings} p
 */
function canvasOf(width, height, p) {
  const c = document.createElement('canvas');
  c.width = Math.ceil(width / p.texel);
  c.height = Math.ceil(height / p.texel);
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
  // metres, y up from the bottom of the wall
  g.setTransform(1 / p.texel, 0, 0, -1 / p.texel, 0, c.height);
  return { c, g };
}

/**
 * Courses of ashlar between x0 and x1, from y0 to y1: joints every courseHeight, staggered blocks.
 * @param {CanvasRenderingContext2D} g @param {number} x0 @param {number} x1 @param {number} y0 @param {number} y1
 * @param {GateSettings} p
 */
function ashlar(g, x0, x1, y0, y1, p) {
  g.fillStyle = p.jointColor;
  for (let y = y0, row = 0; y < y1; y += p.courseHeight, row++) {
    g.fillRect(x0, y, x1 - x0, p.texel);
    for (let x = x0 + (row % 2 ? p.blockLength / 2 : 0); x < x1; x += p.blockLength)
      g.fillRect(x, y, p.texel, p.courseHeight);
  }
}

/**
 * Quoins up a vertical edge at x: long and short blocks in turn, `inwards` +1 or -1.
 * @param {CanvasRenderingContext2D} g @param {number} x @param {number} height @param {number} inwards
 * @param {GateSettings} p
 */
function quoins(g, x, height, inwards, p) {
  for (let y = 0, k = 0; y < height; y += p.courseHeight, k++) {
    const w = (k % 2 ? 1 : 0.6) * p.quoin * 2;
    g.fillStyle = p.trimColor;
    g.fillRect(inwards > 0 ? x : x - w, y, w, p.courseHeight);
    g.fillStyle = p.jointColor;
    g.fillRect(inwards > 0 ? x : x - w, y, w, p.texel);
  }
}

/**
 * An arched face: ashlar, two pilasters, the entablature, a blind arch above it and the voussoirs around the
 * passage (the passage itself is a hole in the face).
 * @param {number} width @param {number} height @param {number} foot of the face below the ground (m)
 * @param {GateData} gate @param {GateSettings} p
 */
function facadeDrawing(width, height, foot, gate, p) {
  const { c, g } = canvasOf(width, height, p);
  g.fillStyle = p.ashlarColor;
  g.fillRect(0, 0, width, height);
  ashlar(g, 0, width, 0, height, p);
  const mid = width / 2,
    [aw, ah] = gate.arch;
  // the voussoirs: a band of light stone around the arch of the passage
  g.fillStyle = p.trimColor;
  g.beginPath();
  g.arc(mid, foot + ah - aw / 2, aw / 2 + p.quoin, 0, Math.PI);
  g.lineTo(mid - aw / 2 - p.quoin, foot);
  g.lineTo(mid + aw / 2 + p.quoin, foot);
  g.closePath();
  g.fill();
  // the entablature across the face, and the pilasters up to the cornice
  const entablature = foot + (height - foot) * p.entablature;
  g.fillRect(0, entablature, width, p.courseHeight);
  for (const x of [width * 0.18, width * 0.82]) g.fillRect(x - p.quoin, 0, 2 * p.quoin, height);
  // the blind arch above the entablature, a shadowed recess
  const half = width * 0.2,
    top = height - p.courseHeight * 2;
  g.fillStyle = p.jointColor;
  g.beginPath();
  g.moveTo(mid - half, entablature + p.courseHeight);
  g.lineTo(mid - half, top - half);
  g.arc(mid, top - half, half, Math.PI, 0, true);
  g.lineTo(mid + half, entablature + p.courseHeight);
  g.closePath();
  g.fill();
  quoins(g, 0, height, 1, p);
  quoins(g, width, height, -1, p);
  return c;
}

/**
 * A rendered side wall with quoins at both edges and in the middle, crossed by the entablature.
 * @param {number} width @param {number} height @param {number} foot of the wall below the ground (m)
 * @param {GateSettings} p
 */
function sideDrawing(width, height, foot, p) {
  const { c, g } = canvasOf(width, height, p);
  g.fillStyle = p.renderColor;
  g.fillRect(0, 0, width, height);
  g.fillStyle = p.trimColor;
  g.fillRect(0, foot + (height - foot) * p.entablature, width, p.courseHeight / 2);
  quoins(g, 0, height, 1, p);
  quoins(g, width, height, -1, p);
  quoins(g, width / 2 - p.quoin, height, 1, p);
  return c;
}
