// @ts-check
/**
 * Buildings drawn by hand (#16), from the `monuments` of data/grenoble/landmarks.json: the churches with
 * their bell towers and spires, the town hall, the cable car stations, the buildings of the Bastille fort and a
 * few others. Each block is extruded from the ground with a wall pattern of its material (stone courses,
 * bricks, windows, glazing), under a flat or gabled roof, a spire on the towers.
 */
import * as THREE from 'three';
import { gabledRoof, isGable, orientedBox } from './roofs.js';

/** @typedef {import('./ground.js').Ground} Ground */
/** @typedef {import('../settings/settings.js').Settings['monuments']} MonumentSettings */
/** @typedef {{P: number[], U: number[]}} Triangles positions and texture coordinates of wall triangles */

/**
 * @typedef {object} Monument
 * @property {string} style of the walls: a key of WALLS, or shelter (a roof on four posts)
 * @property {number[][]} ring footprint [x, y] (m)
 * @property {number} height walls above the highest corner (m)
 * @property {'flat' | 'gabled'} roof @property {number} rise of a gabled roof (m)
 * @property {string} cover of the roof and of the spire: a key of COVERS @property {number} spire (m)
 * @property {{style: string, height: number}} [foot] the bottom of the walls, up to `height` above the
 * highest corner (m), in another style
 */

/** pixels per pattern repeat: the HD-2D resolution of the facades (8 px per metre for a 4 m repeat) */
const PATTERN = 32;

/** @param {(g: CanvasRenderingContext2D) => void} draw */
function pattern(draw) {
  const c = document.createElement('canvas');
  c.width = c.height = PATTERN;
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, PATTERN, PATTERN);
  draw(g);
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestMipmapNearestFilter;
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Wall patterns in white and greys, tinted by the colour of each material. */
const PATTERNS = {
  /** @param {CanvasRenderingContext2D} g ashlar courses of 0.5 m, joints staggered */
  stone(g) {
    g.fillStyle = '#d6d6d6';
    for (let y = 0; y < PATTERN; y += 4) {
      g.fillRect(0, y + 3, PATTERN, 1);
      for (let x = (y / 4) % 2 ? 0 : 5; x < PATTERN; x += 10) g.fillRect(x, y, 1, 3);
    }
    g.fillStyle = '#3a3f47';
    g.fillRect(14, 6, 4, 10); // a narrow window
  },
  /** @param {CanvasRenderingContext2D} g brick courses */
  brick(g) {
    g.fillStyle = '#cfcfcf';
    for (let y = 0; y < PATTERN; y += 2) {
      g.fillRect(0, y + 1, PATTERN, 1);
      for (let x = (y / 2) % 2 ? 0 : 2; x < PATTERN; x += 4) g.fillRect(x, y, 1, 1);
    }
    g.fillStyle = '#2f343b';
    g.fillRect(13, 4, 6, 14); // a tall arched window
    g.fillRect(14, 3, 4, 1);
  },
  /** @param {CanvasRenderingContext2D} g a band of windows every 3 m floor (12 px of the 4 m repeat) */
  concrete(g) {
    g.fillStyle = '#39414b';
    for (let y = 2; y < PATTERN; y += 12) for (let x = 1; x < PATTERN; x += 8) g.fillRect(x, y, 6, 7);
  },
  /** @param {CanvasRenderingContext2D} g dark loggias staggered between white balconies */
  balconies(g) {
    g.fillStyle = '#4a525b';
    g.fillRect(3, 3, 8, 11);
    g.fillRect(19, 19, 8, 11);
  },
  /** @param {CanvasRenderingContext2D} g tall windows between thin fins running up the whole wall */
  curtain(g) {
    g.fillStyle = '#84898b';
    g.fillRect(0, 0, PATTERN, PATTERN);
    g.fillStyle = '#989d9f';
    for (let y = 0; y < PATTERN; y += 12) g.fillRect(0, y, PATTERN, 2);
    g.fillStyle = '#ffffff';
    for (let x = 0; x < PATTERN; x += 8) g.fillRect(x, 0, 1, PATTERN);
  },
  /** @param {CanvasRenderingContext2D} g wide dark openings in plain concrete */
  openings(g) {
    g.fillStyle = '#23262e';
    g.fillRect(7, 6, 18, 18);
  },
  /** @param {CanvasRenderingContext2D} g ribbed metal sheeting */
  sheeting(g) {
    g.fillStyle = '#d0d0d0';
    for (let x = 0; x < PATTERN; x += 4) g.fillRect(x, 0, 1, PATTERN);
  },
  /** @param {CanvasRenderingContext2D} g glazing between steel mullions */
  glass(g) {
    g.fillStyle = '#8d949c';
    g.fillRect(0, 0, PATTERN, PATTERN);
    g.fillStyle = '#d8dde2';
    for (let x = 0; x < PATTERN; x += 8) g.fillRect(x, 0, 1, PATTERN);
    g.fillRect(0, 15, PATTERN, 2);
  },
  /** @param {CanvasRenderingContext2D} g dark boards of several shades, a row of closed blinds every 4 m floor */
  cladding(g) {
    const shades = ['#7a7a7d', '#6c6c70', '#848487'];
    for (let y = 0; y < PATTERN; y += 2)
      for (let x = 0; x < PATTERN; x += 8) {
        g.fillStyle = shades[(x / 8 + y * 3 + (y >> 2)) % 3];
        g.fillRect(x, y, 8, 2);
      }
    g.fillStyle = '#ffffff';
    g.fillRect(2, 9, 28, 13);
    g.fillStyle = '#d4d4d6';
    for (let y = 10; y < 22; y += 2) g.fillRect(2, y, 28, 1);
  },
};

/**
 * Materials of the walls by style: their pattern and their colour.
 * @type {Record<string, {pattern: keyof typeof PATTERNS, colour: (p: MonumentSettings) => string}>}
 */
export const WALLS = {
  stone: { pattern: 'stone', colour: (p) => p.stone },
  brick: { pattern: 'brick', colour: (p) => p.brick },
  pale_brick: { pattern: 'brick', colour: (p) => p.paleBrick },
  concrete: { pattern: 'concrete', colour: (p) => p.concrete },
  white_concrete: { pattern: 'balconies', colour: (p) => p.whiteConcrete },
  openings: { pattern: 'openings', colour: (p) => p.whiteConcrete },
  curtain: { pattern: 'curtain', colour: (p) => p.curtainWall },
  glass: { pattern: 'glass', colour: (p) => p.glass },
  sheeting: { pattern: 'sheeting', colour: (p) => p.sheeting },
  cladding: { pattern: 'cladding', colour: (p) => p.cladding },
};

/** Colours of the roofs and spires by cover. @type {Record<string, (p: MonumentSettings) => string>} */
export const COVERS = {
  slate: (p) => p.slate,
  tile: (p) => p.tile,
  stone: (p) => p.spireStone,
  gravel: (p) => p.gravel,
  pale: (p) => p.paleRoof,
  turf: (p) => p.turf,
  flat: (p) => p.flatRoof,
};

/**
 * Every hand-drawn building in one group.
 * @param {Ground} ground @param {Monument[]} blocks @param {MonumentSettings} p
 */
export function buildMonuments(ground, blocks, p) {
  const group = new THREE.Group();
  /** @type {Record<string, Triangles>} wall triangles by style */
  const walls = {};
  /** @type {Record<string, number[]>} roof triangles by cover */
  const roofs = {};
  for (const b of blocks) addBlock(ground, b, walls, roofs, p.textureMetres);
  for (const [style, { P, U }] of Object.entries(walls)) {
    const { pattern: name, colour } = WALLS[style] ?? WALLS.concrete;
    const material = new THREE.MeshLambertMaterial({ map: pattern(PATTERNS[name]), color: colour(p) });
    group.add(meshOf(P, material, U));
  }
  for (const [cover, P] of Object.entries(roofs)) {
    const color = (COVERS[cover] ?? COVERS.flat)(p);
    group.add(meshOf(P, new THREE.MeshLambertMaterial({ color, flatShading: true })));
  }
  return group;
}

/**
 * @param {number[]} P positions @param {THREE.MeshLambertMaterial} material seen from both sides
 * @param {number[]} [U] texture coordinates
 */
function meshOf(P, material, U) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  if (U) geometry.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  geometry.computeVertexNormals();
  material.side = THREE.DoubleSide;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

/**
 * Walls, roof and spire of one block.
 * @param {Ground} ground @param {Monument} b @param {Record<string, Triangles>} walls by style
 * @param {Record<string, number[]>} roofs by cover @param {number} metres size of a repeat of the patterns
 */
function addBlock(ground, b, walls, roofs, metres) {
  const { ring, cover } = b;
  const heights = ring.map(([x, y]) => ground.h(x, y));
  const base = Math.min(...heights) - 0.5,
    high = Math.max(...heights),
    top = high + b.height;
  /** @param {string} style */
  const wall = (style) => (walls[style] ??= { P: [], U: [] });
  // a shelter is a roof on four posts; every other block has walls all around
  if (b.style === 'shelter') for (const post of postRings(ring)) wallsOf(wall('stone'), post, base, top, 4);
  else {
    const foot = b.foot ? high + b.foot.height : base;
    if (b.foot) wallsOf(wall(b.foot.style), ring, base, foot, metres);
    wallsOf(wall(b.style), ring, foot, top, metres);
  }
  const roof = (roofs[cover] ??= []);
  const faces = b.roof === 'gabled' && b.rise > 0 ? gabledRoof(ring, b.rise, GABLE) : null;
  if (faces)
    for (const face of faces) {
      // the gable ends are walls of the block
      const gable = isGable(face) ? wall(b.style) : null;
      for (let k = 1; k + 1 < face.length; k++)
        for (const [x, y, z] of [face[0], face[k], face[k + 1]])
          if (gable) (gable.P.push(x, top + z, -y), gable.U.push(0, 0));
          else roof.push(x, top + z, -y);
    }
  else flatTop(roof, ring, top, b.roof === 'gabled');
  if (b.spire > 0) spire(roof, ring, top, b.spire);
}

/** a gabled roof over any footprint: the ridge along its long axis, however irregular the outline */
const GABLE = { roofPitch: 2, roofCompactness: 0 };

/**
 * Walls of a ring from `base` to `top`, the pattern repeating every `metres`.
 * @param {{P: number[], U: number[]}} w @param {number[][]} ring @param {number} base @param {number} top
 * @param {number} metres
 */
function wallsOf(w, ring, base, top, metres) {
  let u = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x0, y0] = ring[i],
      [x1, y1] = ring[(i + 1) % ring.length];
    const L = Math.hypot(x1 - x0, y1 - y0);
    const u0 = u / metres,
      u1 = (u + L) / metres,
      v0 = 0,
      v1 = (top - base) / metres;
    w.P.push(x0, base, -y0, x1, base, -y1, x1, top, -y1, x0, base, -y0, x1, top, -y1, x0, top, -y0);
    w.U.push(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1);
    u += L;
  }
}

/**
 * Outlines of the four square posts of a shelter, at the corners of the smallest rectangle around its ring.
 * @param {number[][]} ring @returns {number[][][]}
 */
export function postRings(ring) {
  const box = orientedBox(ring);
  const vx = -box.uy,
    vy = box.ux,
    s = 0.25;
  const out = [];
  for (const a of [-1, 1])
    for (const c of [-1, 1]) {
      const x = box.cx + box.ux * (a * (box.length / 2 - s)) + vx * (c * (box.width / 2 - s));
      const y = box.cy + box.uy * (a * (box.length / 2 - s)) + vy * (c * (box.width / 2 - s));
      out.push([
        [x - s, y - s],
        [x + s, y - s],
        [x + s, y + s],
        [x - s, y + s],
      ]);
    }
  return out;
}

/**
 * Flat top of a ring (a slab 0.4 m thick for a roof that could not be gabled).
 * @param {number[]} out triangles @param {number[][]} ring @param {number} top @param {boolean} slab
 */
function flatTop(out, ring, top, slab) {
  const contour = ring.map(([x, y]) => new THREE.Vector2(x, y));
  for (const t of THREE.ShapeUtils.triangulateShape(contour, []))
    for (const k of [t[0], t[2], t[1]]) out.push(ring[k][0], top + (slab ? 0.4 : 0), -ring[k][1]);
}

/**
 * A four-sided spire over the smallest rectangle around a tower.
 * @param {number[]} out triangles @param {number[][]} ring @param {number} top @param {number} height
 */
function spire(out, ring, top, height) {
  const box = orientedBox(ring);
  const vx = -box.uy,
    vy = box.ux;
  /** @param {number} a @param {number} c */
  const corner = (a, c) => [
    box.cx + box.ux * (a * box.length) * 0.5 + vx * (c * box.width) * 0.5,
    box.cy + box.uy * (a * box.length) * 0.5 + vy * (c * box.width) * 0.5,
  ];
  const corners = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)];
  for (let k = 0; k < 4; k++) {
    const [ax, ay] = corners[k],
      [bx, by] = corners[(k + 1) % 4];
    out.push(ax, top, -ay, bx, top, -by, box.cx, top + height, -box.cy);
  }
}

/**
 * Whether a point lies inside a hand-drawn building (its building of the data is then left out).
 * @param {Monument[]} blocks @param {number} x @param {number} y
 */
export function insideMonument(blocks, x, y) {
  return blocks.some((b) => {
    let inside = false;
    const r = b.ring;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [xi, yi] = r[i],
        [xj, yj] = r[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  });
}
