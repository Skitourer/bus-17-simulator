// @ts-check
/**
 * City gates drawn by hand (#298), from the `gates` of data/grenoble/landmarks.json: the Porte de France
 * (1620) and the Porte Saint-Laurent (1615). A stone block on its four corners with a vaulted passage through
 * two opposite faces, ashlar faces with the voussoirs of the passage, rendered side walls with quoins and a
 * cornice; then, as each gate has them, pilasters and a blind arch, a great arch recessed around the passage,
 * pedestrian doors, a pediment with two trophies, bretèches, a dormer, and a pavilion roof under a finial or
 * a hipped roof, of slate or tile.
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
 * @property {'pavilion' | 'hipped'} roof @property {'slate' | 'tile'} cover
 * @property {number} band height of the band across the faces, as a fraction of the walls
 * @property {number} pediment height above the cornice (m), 0 for none
 * @property {number[] | null} great_arch width and crown height of the arch recessed around the passage (m)
 * @property {string[]} features pilasters, side_doors (both arched faces), bretesses, dormer (face `facade`)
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
  // on a slope each end of the passage starts at the ground before its own face
  const lift = faces.map((f) => {
    const [x, , z] = onFace(f, 0, 0, 1);
    return Math.max(0, ground.h(x, -z) - low);
  });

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
    const hole = profile.map(([a, b]) => new THREE.Vector2(a, b + lift[k]));
    // the passage reaches the foot of the face: the face goes a hair lower, so that the hole stays inside it
    contour[0].y = contour[1].y = base - 0.01;
    const points = [...contour, ...hole];
    for (const t of THREE.ShapeUtils.triangulateShape(contour, [hole]))
      for (const i of t) {
        const q = points[i];
        arched.P.push(...onFace(f, q.x, q.y));
        // both faces share one drawing, side by side
        arched.U.push(((q.x + L) / f.length + k / 2) / 2, (q.y - base) / (wall - base));
      }
  }
  // the vault of the passage, from one arched face to the other (the opposite face runs the other way)
  for (let i = 0; i + 1 < profile.length; i++) {
    const [u0, z0] = profile[i],
      [u1, z1] = profile[i + 1];
    quad(passage, [
      onFace(faces[0], u0, z0 + lift[0]),
      onFace(faces[0], u1, z1 + lift[0]),
      onFace(faces[2], -u1, z1 + lift[2]),
      onFace(faces[2], -u0, z0 + lift[2]),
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

  const apex = [centre[0], low + g.top, -centre[1]];
  if (g.roof === 'hipped')
    hippedRoof(
      roof,
      cornice.map((c) => at(c, wall)),
      faces,
      apex,
    );
  else {
    // a steep lower tier from the cornice to its break, then a pyramid up to the finial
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
  }

  // above each arched face: the pediment on the cornice, a trophy at each end
  if (g.pediment > 0)
    for (const k of [0, 2]) {
      const f = faces[k];
      pediment(stone, f, onFace, wall, g.pediment, p);
      for (const u of [-1, 1]) {
        const c = onFace(f, u * (f.length / 2 - p.trophySize), wall, d - p.trophySize / 2);
        box(stone, c, p.trophySize * 0.6, p.trophySize * 0.6, p.trophySize, f);
        cone(stone, [c[0], c[1] + p.trophySize, c[2]], p.trophySize * 0.3, p.trophySize * 0.8);
      }
    }
  const outer = faces[0];
  // the bretèches stand out of the outer face above the pedestrian doors they protected
  if (g.features.includes('bretesses'))
    for (const u of [-1, 1]) {
      const c = onFace(outer, u * (outer.length / 2 - p.doorInset), wall - p.bretesseDrop - p.bretesseHeight);
      const o = p.bretesseDepth / 2;
      box(
        stone,
        [c[0] + outer.out[0] * o, c[1], c[2] - outer.out[1] * o],
        p.bretesseWidth,
        p.bretesseDepth,
        p.bretesseHeight,
        outer,
      );
    }
  // the dormer on the roof above the outer face, its window dark, under a small hip
  if (g.features.includes('dormer')) {
    const o = -p.dormerDepth / 2;
    const c = onFace(outer, 0, wall - p.corniceThickness, o);
    box(stone, c, p.dormerWidth, p.dormerDepth, p.dormerHeight, outer);
    cone(roof, [c[0], c[1] + p.dormerHeight, c[2]], p.dormerWidth * 0.75, p.dormerWidth * 0.5);
    const w = p.dormerWidth / 4,
      z0 = wall,
      z1 = wall - p.corniceThickness + p.dormerHeight * 0.8;
    quad(passage, [
      onFace(outer, -w, z0, 0.02),
      onFace(outer, w, z0, 0.02),
      onFace(outer, w, z1, 0.02),
      onFace(outer, -w, z1, 0.02),
    ]);
  }

  const group = new THREE.Group();
  group.add(
    textured(arched, facadeDrawing(faces[0].length, wall - base, [lift[0] - base, lift[2] - base], g, p)),
    textured(plain, sideDrawing(faces[1].length, wall - base, -base, g, p)),
    lambert(passage, p.passageColor),
    lambert(stone, p.ashlarColor),
    lambert(roof, g.cover === 'tile' ? p.tileColor : p.slateColor, true),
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
 * A box on its base centre `c` (Three.js frame), `width` along the face, `depth` across it, `height` high.
 * @param {number[]} P @param {number[]} c @param {number} width @param {number} depth @param {number} height
 * @param {Face} f
 */
function box(P, c, width, depth, height, f) {
  const ax = (f.along[0] * width) / 2,
    az = (-f.along[1] * width) / 2,
    ox = (f.out[0] * depth) / 2,
    oz = (-f.out[1] * depth) / 2;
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
 * A hipped roof over four eave corners (Three.js frame, corner k at the start of face k): its ridge at the apex
 * height along the longer side, shorter by the width, so that all four faces have the same pitch.
 * @param {number[]} P @param {number[][]} eaves @param {Face[]} faces @param {number[]} apex
 */
function hippedRoof(P, eaves, faces, apex) {
  // the ridge ends lie towards the two shorter faces
  const k = faces[0].length <= faces[1].length ? 0 : 1;
  const half = Math.abs(faces[1].length - faces[0].length) / 2;
  /** @param {Face} f */
  const end = (f) => [apex[0] + f.out[0] * half, apex[1], apex[2] - f.out[1] * half];
  const ends = [end(faces[k]), end(faces[k + 2])];
  const e = (/** @type {number} */ i) => eaves[i % 4];
  // the hip triangles on the shorter faces, the trapezoids on the longer ones
  P.push(...e(k), ...e(k + 1), ...ends[0]);
  P.push(...e(k + 2), ...e(k + 3), ...ends[1]);
  P.push(...e(k + 1), ...e(k + 2), ...ends[1], ...e(k + 1), ...ends[1], ...ends[0]);
  P.push(...e(k + 3), ...e(k + 4), ...ends[0], ...e(k + 3), ...ends[0], ...ends[1]);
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
 * The two arched faces side by side, the first on the left: ashlar, the band across them, the voussoirs
 * around the passage (a hole in the face), and as the gate has them two pilasters with a blind arch, the
 * great arch around the passage, pedestrian doors.
 * @param {number} width @param {number} height @param {number[]} foots ground above the foot of each face (m)
 * @param {GateData} gate @param {GateSettings} p
 */
function facadeDrawing(width, height, foots, gate, p) {
  const { c, g } = canvasOf(2 * width, height, p);
  foots.forEach((foot, k) => {
    g.save();
    g.translate(k * width, 0);
    facePanel(g, width, height, foot, gate, p);
    g.restore();
  });
  return c;
}

/**
 * One arched face of `facadeDrawing`, from x = 0 to `width`.
 * @param {CanvasRenderingContext2D} g @param {number} width @param {number} height
 * @param {number} foot height of the ground above the foot of the face (m) @param {GateData} gate
 * @param {GateSettings} p
 */
function facePanel(g, width, height, foot, gate, p) {
  g.fillStyle = p.ashlarColor;
  g.fillRect(0, 0, width, height);
  ashlar(g, 0, width, 0, height, p);
  const mid = width / 2,
    [aw, ah] = gate.arch;
  // the band across the face
  const band = foot + (height - foot) * gate.band;
  g.fillStyle = p.trimColor;
  g.fillRect(0, band, width, p.courseHeight);
  if (gate.features.includes('pilasters')) {
    // pilasters up to the cornice, and a blind arch above the band, a shadowed recess
    for (const x of [width * 0.18, width * 0.82]) g.fillRect(x - p.quoin, 0, 2 * p.quoin, height);
    const half = width * 0.2,
      top = height - p.courseHeight * 2;
    g.fillStyle = p.jointColor;
    g.beginPath();
    g.moveTo(mid - half, band + p.courseHeight);
    g.lineTo(mid - half, top - half);
    g.arc(mid, top - half, half, Math.PI, 0, true);
    g.lineTo(mid + half, band + p.courseHeight);
    g.closePath();
    g.fill();
  }
  if (gate.great_arch) {
    // the great arch, recessed from the ground to its crown around the passage, a window in its wall
    const [gw, gh] = gate.great_arch;
    g.fillStyle = p.trimColor;
    g.beginPath();
    g.arc(mid, foot + gh - gw / 2, gw / 2 + p.quoin, 0, Math.PI);
    g.lineTo(mid - gw / 2 - p.quoin, foot);
    g.lineTo(mid + gw / 2 + p.quoin, foot);
    g.closePath();
    g.fill();
    g.fillStyle = p.jointColor;
    g.beginPath();
    g.arc(mid, foot + gh - gw / 2, gw / 2, 0, Math.PI);
    g.lineTo(mid - gw / 2, foot);
    g.lineTo(mid + gw / 2, foot);
    g.closePath();
    g.fill();
    g.fillStyle = p.doorColor;
    const sill = foot + (ah + gh - gw / 2) / 2;
    g.fillRect(mid - p.doorWidth / 2, sill, p.doorWidth, p.doorHeight * 0.6);
  }
  if (gate.features.includes('side_doors')) {
    // the pedestrian doors on both sides of the passage
    g.fillStyle = p.doorColor;
    for (const x of [p.doorInset, width - p.doorInset]) {
      const r = p.doorWidth / 2;
      g.beginPath();
      g.arc(x, foot + p.doorHeight - r, r, 0, Math.PI);
      g.lineTo(x - r, foot);
      g.lineTo(x + r, foot);
      g.closePath();
      g.fill();
    }
  }
  // the voussoirs: a band of light stone around the arch of the passage
  g.fillStyle = p.trimColor;
  g.beginPath();
  g.arc(mid, foot + ah - aw / 2, aw / 2 + p.quoin, 0, Math.PI);
  g.lineTo(mid - aw / 2 - p.quoin, foot);
  g.lineTo(mid + aw / 2 + p.quoin, foot);
  g.closePath();
  g.fill();
  quoins(g, 0, height, 1, p);
  quoins(g, width, height, -1, p);
}

/**
 * A rendered side wall with quoins at both edges and in the middle, crossed by the band.
 * @param {number} width @param {number} height @param {number} foot of the wall below the ground (m)
 * @param {GateData} gate @param {GateSettings} p
 */
function sideDrawing(width, height, foot, gate, p) {
  const { c, g } = canvasOf(width, height, p);
  g.fillStyle = p.renderColor;
  g.fillRect(0, 0, width, height);
  g.fillStyle = p.trimColor;
  g.fillRect(0, foot + (height - foot) * gate.band, width, p.courseHeight / 2);
  quoins(g, 0, height, 1, p);
  quoins(g, width, height, -1, p);
  quoins(g, width / 2 - p.quoin, height, 1, p);
  return c;
}
