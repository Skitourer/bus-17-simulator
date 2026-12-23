// @ts-check
/**
 * The sections of a mansion's facades in the Tuscan order (#298), the Muséum d'histoire naturelle of Grenoble
 * (1855): pavilions and an avant-corps of white ashlar, wings of render between them, over a banded ground
 * floor or over a gallery open behind a row of columns; low attics over the cornice.
 */
import { archedOpening, ashlar, canvasOf, lambert, runningLengths, textured } from './drawing.js';

/** @typedef {import('../settings/settings.js').Settings['mansions']} MansionSettings */
/** @typedef {MansionSettings['tuscan']} TuscanSettings */
/** @typedef {'pavilion' | 'wing' | 'portico' | 'arcade'} Section */
/** @typedef {(x: number, y: number, z: number) => number[]} Place */

/**
 * @typedef {object} SectionWall
 * @property {Section} section what is drawn on it @property {number} bays its bays, one window on each storey
 * @property {number} eave (m) @property {number[][]} line its [x, y] corners, in the order of the outline (m)
 */

/**
 * The unit normal into a building from an edge of its outline.
 * @param {number[][]} outline [x, y] corners, either way round @param {number[]} a @param {number[]} b the edge,
 *   in the order of the outline
 */
export function inwardNormal(outline, a, b) {
  let area = 0;
  outline.forEach(([x, y], k) => {
    const [x1, y1] = outline[(k + 1) % outline.length];
    area += x * y1 - x1 * y;
  });
  const side = Math.sign(area) / Math.hypot(b[0] - a[0], b[1] - a[1]);
  return [-(b[1] - a[1]) * side, (b[0] - a[0]) * side];
}

/**
 * The middles of the columns along a gallery, the first and the last against its ends (m from its start).
 * @param {number} length of the gallery @param {number} count @param {number} radius of the columns
 */
export function columnPlaces(length, count, radius) {
  if (count < 2) throw new Error(`a gallery of ${count} columns`);
  return Array.from({ length: count }, (_, k) => radius + (k * (length - 2 * radius)) / (count - 1));
}

/** @param {number[]} P @param {number[][]} q */
const quad = (P, q) => P.push(...q[0], ...q[1], ...q[2], ...q[0], ...q[2], ...q[3]);

/**
 * The walls of every section, a mesh for each kind of them, and the stone standing out of them.
 * @param {SectionWall[]} walls @param {number[][]} outline @param {{ring: number[][], foot: number,
 *   top: number}[]} attics low walls over the cornice, four corners each @param {number} base foot of the walls
 * @param {Place} v @param {MansionSettings} p
 */
export function buildSections(walls, outline, attics, base, v, p) {
  const t = p.tuscan;
  /** @type {Map<string, {eave: number, section: Section | 'gallery', P: number[], U: number[]}>} */
  const meshes = new Map();
  const meshOf = (/** @type {Section | 'gallery'} */ section, /** @type {number} */ eave) => {
    const key = `${section}/${eave}`;
    const found = meshes.get(key) ?? { eave, section, P: [], U: [] };
    meshes.set(key, found);
    return found;
  };
  /** @type {number[]} */ const stone = [];
  for (const wall of walls) {
    const { line, eave, section, bays } = wall;
    const mesh = meshOf(section, eave);
    // runningLengths closes the ring: the length of the open line is the one before
    const lengths = runningLengths(line);
    const length = lengths[line.length - 1];
    // over a gallery the wall starts from the top of its columns
    const foot = section === 'portico' ? t.columnHeight : base;
    const v0 = (foot - base) / (eave - base);
    for (let k = 0; k + 1 < line.length; k++) {
      const [[x0, y0], [x1, y1]] = [line[k], line[k + 1]];
      const u0 = (lengths[k] / length) * bays,
        u1 = (lengths[k + 1] / length) * bays;
      quad(mesh.P, [v(x0, y0, foot), v(x1, y1, foot), v(x1, y1, eave), v(x0, y0, eave)]);
      mesh.U.push(u0, v0, u1, v0, u1, 1, u0, v0, u1, 1, u0, 1);
    }
    if (section === 'portico') gallery(wall, outline, meshOf('gallery', eave), base, v, stone, t);
  }
  for (const a of attics) box(stone, a.ring, a.foot, a.top, v);
  const out = [...meshes.values()].map((m) =>
    textured(m, sectionDrawing(m.section, bayOf(walls, m.section), m.eave - base, -base, p), true),
  );
  if (stone.length) out.push(lambert(stone, t.ashlarColor, true));
  return out;
}

/**
 * The mean length of the bays of a kind of section (m), which its drawing is made for.
 * @param {SectionWall[]} walls @param {Section | 'gallery'} section
 */
export function bayOf(walls, section) {
  const kind = section === 'gallery' ? 'portico' : section;
  let length = 0,
    bays = 0;
  for (const w of walls)
    if (w.section === kind) {
      length += runningLengths(w.line)[w.line.length - 1];
      bays += w.bays;
    }
  return length / bays;
}

/**
 * The gallery behind a row of columns: its back wall (added to `back`), its ends, its ceiling and the columns
 * on their plinths (added to `stone`).
 * @param {SectionWall} wall @param {number[][]} outline @param {{P: number[], U: number[]}} back
 * @param {number} base @param {Place} v @param {number[]} stone @param {TuscanSettings} t
 */
function gallery(wall, outline, back, base, v, stone, t) {
  const a = wall.line[0],
    b = wall.line[wall.line.length - 1];
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const [dx, dy] = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
  const [nx, ny] = inwardNormal(outline, a, b);
  /** `s` along the gallery, `w` into the building, at z */
  const at = (/** @type {number} */ s, /** @type {number} */ w, /** @type {number} */ z) =>
    v(a[0] + dx * s + nx * w, a[1] + dy * s + ny * w, z);
  const d = t.galleryDepth,
    top = t.columnHeight;
  const v1 = (top - base) / (wall.eave - base);
  quad(back.P, [at(0, d, base), at(length, d, base), at(length, d, top), at(0, d, top)]);
  back.U.push(0, 0, wall.bays, 0, wall.bays, v1, 0, 0, wall.bays, v1, 0, v1);
  for (const s of [0, length]) quad(stone, [at(s, 0, base), at(s, d, base), at(s, d, top), at(s, 0, top)]);
  quad(stone, [at(0, 0, top), at(length, 0, top), at(length, d, top), at(0, d, top)]);

  const r = t.columnRadius,
    block = t.columnBlock;
  for (const s of columnPlaces(length, t.columns, r)) {
    // the shaft between its square plinth and its abacus
    for (let k = 0; k < t.columnSides; k++) {
      const [c0, s0, c1, s1] = [k, k + 1].flatMap((j) => {
        const angle = (j / t.columnSides) * 2 * Math.PI;
        return [Math.cos(angle) * r * 0.9, Math.sin(angle) * r * 0.9];
      });
      quad(stone, [
        at(s + c0, r + s0, base),
        at(s + c1, r + s1, base),
        at(s + c1, r + s1, top - block),
        at(s + c0, r + s0, top - block),
      ]);
    }
    for (const [z0, z1] of [
      [base, block],
      [top - block, top],
    ]) {
      const corners = [
        [-r, 0],
        [r, 0],
        [r, 2 * r],
        [-r, 2 * r],
      ];
      corners.forEach(([u, w], k) => {
        const [u1, w1] = corners[(k + 1) % 4];
        quad(stone, [at(s + u, w, z0), at(s + u1, w1, z0), at(s + u1, w1, z1), at(s + u, w, z1)]);
      });
      const z = z0 === base ? z1 : z0;
      quad(
        stone,
        corners.map(([u, w]) => at(s + u, w, z)),
      );
    }
  }
}

/**
 * The sides and the top of a block of stone (added to `stone`).
 * @param {number[]} stone @param {number[][]} ring four corners @param {number} foot @param {number} top
 * @param {Place} v
 */
function box(stone, ring, foot, top, v) {
  ring.forEach(([x0, y0], k) => {
    const [x1, y1] = ring[(k + 1) % 4];
    quad(stone, [v(x0, y0, foot), v(x1, y1, foot), v(x1, y1, top), v(x0, y0, top)]);
  });
  quad(
    stone,
    ring.map(([x, y]) => v(x, y, top)),
  );
}

/**
 * A bay of a section: a window on the main floor and one under the cornice; over a banded ground floor with a
 * barred window or an arch. The back wall of a gallery has only its window.
 * @param {Section | 'gallery'} section @param {number} width @param {number} height @param {number} foot
 *   height of the ground in the drawing @param {MansionSettings} p
 */
function sectionDrawing(section, width, height, foot, p) {
  const t = p.tuscan;
  const { c, g } = canvasOf(width, height, p.texel);
  if (section === 'gallery') {
    g.fillStyle = t.galleryColor;
    g.fillRect(0, 0, width, height);
    g.fillStyle = t.ashlarColor;
    g.fillRect(0, 0, width, foot + t.galleryPlinth);
    casement(g, width / 2, foot + t.lowerSill, t.lowerHeight, false, p);
    return c;
  }
  const stone = section === 'pavilion' || section === 'arcade';
  if (stone) ashlar(g, width, height, t.ashlarColor, t.course, t.jointColor, p.texel);
  else {
    g.fillStyle = t.renderColor;
    g.fillRect(0, 0, width, height);
  }
  // the ground floor: courses with deep joints
  g.fillStyle = t.ashlarColor;
  g.fillRect(0, 0, width, foot + t.stringTop);
  g.fillStyle = t.jointColor;
  for (let z = foot; z < foot + t.stringTop - t.stringHeight; z += t.course) g.fillRect(0, z, width, p.texel);
  if (section === 'arcade')
    archedOpening(g, width / 2, foot, t.archWidth, t.archHeight, t.passageColor, t.frame, t.ashlarColor);
  else casement(g, width / 2, foot + t.lowerSill, t.lowerHeight, true, p);
  // the string course under the main floor
  g.fillStyle = t.jointColor;
  g.fillRect(0, foot + t.stringTop - t.stringHeight, width, p.texel);
  g.fillRect(0, foot + t.stringTop, width, p.texel);
  if (stone) {
    // half a pilaster on each side of the bay, and the cornice over the main window
    g.fillStyle = t.pilasterColor;
    const tall = height - foot - t.stringTop - p.texel;
    for (const x of [0, width - t.pilasterWidth / 2])
      g.fillRect(x, foot + t.stringTop + p.texel, t.pilasterWidth / 2, tall);
  }
  casement(g, width / 2, foot + t.mainSill, t.mainHeight, false, p);
  if (stone) {
    g.fillStyle = t.jointColor;
    const wide = t.windowWidth + 4 * t.frame;
    g.fillRect(width / 2 - wide / 2, foot + t.mainSill + t.mainHeight + 2 * t.frame, wide, p.texel);
  }
  // the iron railing across the foot of the main window
  g.fillStyle = p.ironColor;
  g.fillRect(width / 2 - t.windowWidth / 2, foot + t.mainSill, t.windowWidth, t.railHeight);
  casement(g, width / 2, foot + t.atticSill, t.atticHeight, false, p);
  // the entablature: its frieze between two shadows
  g.fillStyle = t.pilasterColor;
  g.fillRect(0, height - t.corniceHeight, width, t.corniceHeight);
  g.fillStyle = t.jointColor;
  g.fillRect(0, height - t.corniceHeight, width, p.texel);
  g.fillRect(0, height - t.corniceHeight / 3, width, p.texel);
  return c;
}

/**
 * A casement in its stone frame, its sill at y, with bars on the ground floor.
 * @param {CanvasRenderingContext2D} g @param {number} x middle @param {number} y @param {number} height
 * @param {boolean} barred @param {MansionSettings} p
 */
function casement(g, x, y, height, barred, p) {
  const t = p.tuscan,
    left = x - t.windowWidth / 2;
  g.fillStyle = t.pilasterColor;
  g.fillRect(left - t.frame, y - t.frame, t.windowWidth + 2 * t.frame, height + 2 * t.frame);
  g.fillStyle = p.windowColor;
  g.fillRect(left, y, t.windowWidth, height);
  g.fillStyle = barred ? p.ironColor : t.pilasterColor;
  g.fillRect(x - p.texel / 2, y, p.texel, height);
  // a glazing bar about every metre
  const panes = Math.max(1, Math.round(height));
  for (let k = 1; k < panes; k++) g.fillRect(left, y + (k * height) / panes, t.windowWidth, p.texel);
}
