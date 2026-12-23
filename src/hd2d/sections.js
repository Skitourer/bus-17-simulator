// @ts-check
/**
 * Facades of a mansion composed of sections (#298): the walls of each kind of section, a bay of its drawing
 * repeated along it, the galleries behind their columns, the attics over the cornice, the terraces and the
 * chimneys.
 */
import { lambert, runningLengths, textured } from './drawing.js';
import { parliamentDrawing } from './parliament.js';
import { gallery, tuscanDrawing } from './tuscan.js';
import { isVilla, terraces, villaDrawing } from './villa.js';

/** @typedef {import('../settings/settings.js').Settings['mansions']} MansionSettings */
/** @typedef {import('./tuscan.js').TuscanSection | import('./parliament.js').ParliamentSection |
 *   import('./villa.js').VillaSection} Section */
/** @typedef {(x: number, y: number, z: number) => number[]} Place */

/**
 * @typedef {object} SectionWall
 * @property {Section} section what is drawn on it @property {number} bays its bays, one window on each storey
 * @property {number} eave (m) @property {number} [floor] the ground it stands on over the lowest one (m, default 0)
 * @property {number[][]} line its [x, y] corners, in the order of the outline (m)
 */

/** @param {number[]} P @param {number[][]} q */
const quad = (P, q) => P.push(...q[0], ...q[1], ...q[2], ...q[0], ...q[2], ...q[3]);

/**
 * The walls of every section, a mesh for each kind of them, and what stands out of them: the stone of the
 * galleries and the attics, the brick of the chimneys.
 * @param {SectionWall[]} walls @param {number[][]} outline @param {{ring: number[][], foot: number,
 *   top: number}[]} attics low walls over the cornice, four corners each
 * @param {{ring: number[][], foot: number, top: number}[]} chimneys @param {string} chimneyColor
 * @param {number} base foot of the walls
 * @param {Place} v @param {MansionSettings} p
 */
export function buildSections(walls, outline, attics, chimneys, chimneyColor, base, v, p) {
  const t = p.tuscan;
  /** @type {Map<string, {eave: number, floor: number, section: Section | 'gallery', P: number[], U: number[]}>} */
  const meshes = new Map();
  const meshOf = (/** @type {Section | 'gallery'} */ section, /** @type {number} */ eave, floor = 0) => {
    const key = `${section}/${eave}/${floor}`;
    const found = meshes.get(key) ?? { eave, floor, section, P: [], U: [] };
    meshes.set(key, found);
    return found;
  };
  /** @type {number[]} */ const stone = [];
  for (const wall of walls) {
    const { line, eave, section, bays } = wall;
    const mesh = meshOf(section, eave, wall.floor);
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
    textured(m, drawingOf(m.section, bayOf(walls, m.section), m.eave - base, m.floor - base, p), true),
  );
  if (stone.length) out.push(lambert(stone, t.ashlarColor, true));
  out.push(
    ...terraces(
      walls.filter((w) => w.section === 'terrace'),
      outline,
      v,
      p,
    ),
  );
  /** @type {number[]} */ const brick = [];
  for (const c of chimneys) box(brick, c.ring, c.foot, c.top, v);
  if (brick.length) out.push(lambert(brick, chimneyColor, true));
  return out;
}

/**
 * The drawing of a bay of a section, in the style it belongs to.
 * @param {Section | 'gallery'} section @param {number} width @param {number} height @param {number} foot
 * @param {MansionSettings} p
 */
function drawingOf(section, width, height, foot, p) {
  switch (section) {
    case 'pavilion':
    case 'wing':
    case 'portico':
    case 'arcade':
    case 'gallery':
      return tuscanDrawing(section, width, height, foot, p);
    default:
      if (isVilla(section)) return villaDrawing(section, width, height, foot, p);
      return parliamentDrawing(section, width, height, foot, p);
  }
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
