// @ts-check
/**
 * Mansions drawn by hand (#298), from the `mansions` of data/grenoble/landmarks.json: the Hôtel de
 * Lesdiguières (1602), the Hôtel de préfecture de l'Isère (1866), the former bishop's palace, the Musée de
 * l'Ancien Évêché, the Musée-bibliothèque (1870), the Monastère de Sainte-Marie-d'en-Haut (1619), on its
 * terraces up the hillside, and the Muséum d'histoire naturelle (1855), its facades drawn by
 * tuscan.js, the Palais du Parlement du Dauphiné, by parliament.js, and the Musée Hébert, by villa.js. Walls on the whole outline and round its courts, each part
 * up to the eaves of its wing with a bay of windows on one to three storeys over a plinth: render with
 * shutters, or ashlar between pilasters under the bands of the storeys (the museum's on one or two storeys over
 * a tall plinth); or on one to four storeys over a banded ground floor, render with framed windows; the slopes of the hipped roofs of its wings, of slate (of canal tiles over rusticated walls), cut
 * at the outline by the build, and the walls closing them where they are cut above the eaves; dormers with a
 * pediment along the facades; walls of render with shutters over a plinth of grey stone under flat tiles on
 * up to five storeys, each wing from the terrace it stands on, the plinth down to the lowest ground; bell-cotes
 * hung with slate with arched openings under a slate spire on the ridges;
 * a frontispiece of dressed stone with its arched doors, balcony and carved band, under a dormer with a
 * clock; round towers of two stones under a slate cone.
 */
import * as THREE from 'three';
import { archedOpening, ashlar, canvasOf, clockOn, lambert, runningLengths, textured } from './drawing.js';
import { insideRings } from './ground.js';
import { apseDrawing } from './parliament.js';
import { buildSections } from './sections.js';
import { porchMeshes } from './villa.js';

/** @typedef {import('./ground.js').Ground} Ground */
/** @typedef {import('../settings/settings.js').Settings['mansions']} MansionSettings */

/**
 * @typedef {object} MansionData
 * @property {string} name @property {'render' | 'ashlar' | 'rusticated' | 'museum' | 'convent' | 'tuscan' |
 *   'parliament' | 'villa'} facade the drawing
 *   of the walls and the cover of the roofs
 * @property {number[][]} outline [x, y] (m)
 * @property {{eave: number, storeys: number, along: number, line: number[][], floor?: number,
 *   section?: import('./sections.js').Section, bays?: number}[]} walls the
 *   outline in parts from its first corner, each up to the eaves of its wing (m) with its rows of windows; the
 *   length of the outline before it, so that the bays run on from part to part; the terrace its storeys start
 *   from on a hillside (m, default 0: the lowest ground); on facades composed of sections, the kind of the
 *   section and its bays
 * @property {{eave: number, ring: number[][], holes: number[][][]}[]} tops the flat tops of the parts of the
 *   walls, the courts left open
 * @property {number[][][]} roofs planar slopes, [[x, y, z], ...] (m)
 * @property {number[][][]} closing walls over the eaves where a slope is cut, or where a part of the walls
 *   rises over a lower one, four corners [x, y, z]
 * @property {{at: number[], out: number[], pitch: number, eave: number}[]} dormers the foot of each on its
 *   facade, the unit normal out of it, the pitch of the slope behind it and the eaves under it
 * @property {{ring: number[][], eave: number, clock: {at: number[], out: number[]}} | null} front the
 *   frontispiece: four corners, its front from corner 0 to 1, its back on the facade; the eaves behind it;
 *   the foot of its clock on the facade
 * @property {{centre: number[], radius: number, base: number, wall: number, top: number}[]} towers round
 *   towers: the top of the base of other stone, of the walls and of the cone (m)
 * @property {{centre: number[], sides: number, radius: number, foot: number, wall: number, top: number}[]}
 *   [lanterns] bell-cotes on the ridges: the foot of their walls under the slopes, the top of the walls and
 *   of the spire (m)
 * @property {{ring: number[][], foot: number, top: number}[]} [attics] low walls over the cornice, four corners
 *   each, from the eaves (m)
 * @property {{ring: number[][], foot: number, top: number}[]} [chimneys] stacks of brick, four corners each (m)
 * @property {{centre: number[], sides: number, turn: number, radius: number, wall: number, top: number}[]} [apses]
 *   towers of `sides` faces standing out of the facade, the angle of their first corner (rad), the top of their
 *   walls and of their slate roof (m)
 * @property {import('./villa.js').Porch[]} [porches] balconies on pillars in front of the facade
 */

/**
 * Whether a point lies in a mansion or one of its towers (its building of the data is then left out).
 * @param {MansionData[]} mansions @param {number} x @param {number} y
 */
export function insideMansion(mansions, x, y) {
  return mansions.some(
    (m) =>
      insideRings([m.outline.flat()], x, y) ||
      m.towers.some((t) => Math.hypot(x - t.centre[0], y - t.centre[1]) < t.radius),
  );
}

/**
 * The outline of a dormer with a clock, from its left foot over its scrolls to its top and down to its
 * right foot: [across from the middle, height] (m).
 * @param {number} width at its feet @param {number} height
 * @returns {number[][]}
 */
export function cartouche(width, height) {
  const half = width / 2;
  // one side, from the foot up: the scroll curls in, then the shoulder rounds up to the crown
  const side = [
    [half, 0],
    [half, height * 0.2],
    [half * 0.7, height * 0.35],
    [half * 0.62, height * 0.6],
    [half * 0.45, height * 0.82],
    [half * 0.2, height * 0.96],
  ];
  return [...side.map(([u, z]) => [-u, z]), [0, height], ...side.reverse()];
}

/**
 * Every mansion in one group.
 * @param {Ground} ground @param {MansionData[]} mansions @param {MansionSettings} p
 */
export function buildMansions(ground, mansions, p) {
  const group = new THREE.Group();
  for (const m of mansions) group.add(mansion(ground, m, p));
  return group;
}

/** @param {number[]} P @param {number[][]} q */
const quad = (P, q) => P.push(...q[0], ...q[1], ...q[2], ...q[0], ...q[2], ...q[3]);

/**
 * One mansion.
 * @param {Ground} ground @param {MansionData} m @param {MansionSettings} p
 */
function mansion(ground, m, p) {
  const low = Math.min(...m.outline.map(([x, y]) => ground.h(x, y)));
  const base = -0.5;
  const v = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) => [x, low + z, -y];

  // the walls, a bay of the drawing repeated along each part: one mesh for each height and rows of windows
  const look = facadeLook(m.facade, p);
  const bay = look.bay;
  /** @type {Map<string, {eave: number, storeys: number, floor: number, P: number[], U: number[]}>} */
  const walls = new Map();
  /** @type {import('./sections.js').SectionWall[]} */ const sections = [];
  for (const wall of m.walls) {
    const { section, bays } = wall;
    if (section && bays) {
      sections.push({ ...wall, section, bays });
      continue;
    }
    const floor = wall.floor ?? 0;
    const key = `${wall.eave}/${wall.storeys}/${floor}`;
    if (!walls.has(key)) walls.set(key, { eave: wall.eave, storeys: wall.storeys, floor, P: [], U: [] });
    const mesh = /** @type {{P: number[], U: number[]}} */ (walls.get(key));
    const lengths = runningLengths(wall.line);
    for (let k = 0; k + 1 < wall.line.length; k++) {
      const [x0, y0] = wall.line[k],
        [x1, y1] = wall.line[k + 1];
      quad(mesh.P, [v(x0, y0, base), v(x1, y1, base), v(x1, y1, wall.eave), v(x0, y0, wall.eave)]);
      const u0 = (wall.along + lengths[k]) / bay,
        u1 = (wall.along + lengths[k + 1]) / bay;
      mesh.U.push(u0, 0, u1, 0, u1, 1, u0, 0, u1, 1, u0, 1);
    }
  }

  // the slate (or the tiles): the tops of the walls under the roofs, the slopes as the build cut them
  /** @type {number[]} */ const slate = [];
  /** @type {number[]} */ const render = [];
  /** @type {number[]} */ const stone = [];
  for (const top of m.tops) {
    const plan = (/** @type {number[][]} */ ring) => ring.map(([x, y]) => new THREE.Vector2(x, y));
    const corners = [top.ring, ...top.holes].flat();
    for (const t of THREE.ShapeUtils.triangulateShape(plan(top.ring), top.holes.map(plan)))
      for (const i of t) slate.push(...v(corners[i][0], corners[i][1], top.eave));
  }
  for (const face of m.roofs) {
    const plan = face.map(([x, y]) => new THREE.Vector2(x, y));
    for (const t of THREE.ShapeUtils.triangulateShape(plan, []))
      for (const i of t) slate.push(...v(face[i][0], face[i][1], face[i][2]));
  }
  for (const q of m.closing)
    quad(
      render,
      q.map(([x, y, z]) => v(x, y, z)),
    );

  /** @type {{P: number[], U: number[]}} */ const dormerFronts = { P: [], U: [] };
  const windows = dormerLook(m.facade, p);
  for (const d of m.dormers) dormer(d, v, dormerFronts, slate, render, windows);

  const group = new THREE.Group();
  for (const w of walls.values())
    group.add(textured(w, wallDrawing(m.facade, w.eave - base, w.floor - base, w.storeys, p), true));
  if (sections.length)
    group.add(
      ...buildSections(
        sections,
        m.outline,
        m.attics ?? [],
        m.chimneys ?? [],
        look.chimney ?? look.plain,
        base,
        v,
        p,
      ),
    );
  if (m.porches?.length) group.add(...porchMeshes(m.porches, v, p));
  for (const a of m.apses ?? []) group.add(apse(a, base, v, slate, p));
  group.add(textured(dormerFronts, dormerDrawing(windows)));
  if (m.front) group.add(...frontispiece(m.front, base, v, stone, p));
  for (const t of m.towers) group.add(tower(t, base, v, slate, p));
  // the spires of the bell-cotes stay slate over roofs of tiles
  /** @type {number[]} */ const spires = [];
  for (const l of m.lanterns ?? []) group.add(lantern(l, v, spires, p));
  if (spires.length) group.add(lambert(spires, p.slateColor, true));
  group.add(lambert(slate, look.roof, true), lambert(render, look.plain, true));
  if (stone.length) group.add(lambert(stone, p.stoneColor, true));
  return group;
}

/**
 * The length of a bay of the walls of a drawing, the colour of its plain walls (the walls closing the
 * roofs, the cheeks of the dormers) and of its roofs.
 * @param {MansionData['facade']} facade @param {MansionSettings} p
 * @returns {{bay: number, plain: string, roof: string, chimney?: string}}
 */
function facadeLook(facade, p) {
  if (facade === 'ashlar') return { bay: p.ashlar.bayLength, plain: p.ashlar.wallColor, roof: p.slateColor };
  if (facade === 'museum') return { bay: p.museum.bayLength, plain: p.museum.wallColor, roof: p.slateColor };
  if (facade === 'rusticated')
    return { bay: p.rusticated.bayLength, plain: p.rusticated.wallColor, roof: p.rusticated.roofColor };
  if (facade === 'convent')
    return { bay: p.convent.bayLength, plain: p.convent.renderColor, roof: p.convent.roofColor };
  if (facade === 'parliament')
    return {
      bay: p.bayLength,
      plain: p.parliament.whiteColor,
      roof: p.slateColor,
      chimney: p.parliament.brickColor,
    };
  if (facade === 'villa') return { bay: p.bayLength, plain: p.villa.wallColor, roof: p.villa.roofColor };
  if (facade === 'tuscan') return { bay: p.bayLength, plain: p.tuscan.ashlarColor, roof: p.slateColor };
  return { bay: p.bayLength, plain: p.renderColor, roof: p.slateColor };
}

/**
 * The settings of the dormers of a drawing: the mansions' own, or those of the Parlement.
 * @param {MansionData['facade']} facade @param {MansionSettings} p @returns {MansionSettings}
 */
function dormerLook(facade, p) {
  if (facade !== 'parliament') return p;
  const { dormerWidth, dormerHeight, dormerGable, whiteLight, whiteShade } = p.parliament;
  return { ...p, dormerWidth, dormerHeight, dormerGable, stoneColor: whiteLight, slatColor: whiteShade };
}

/**
 * A dormer on the slope behind its foot: the front with its pediment (drawn), the cheeks down to the slope
 * and its small gabled roof running back into the slope.
 * @param {MansionData['dormers'][number]} d
 * @param {(x: number, y: number, z: number) => number[]} v @param {{P: number[], U: number[]}} fronts
 * @param {number[]} slate @param {number[]} render @param {MansionSettings} p
 */
function dormer(d, v, fronts, slate, render, p) {
  const [ox, oy] = d.out;
  const half = p.dormerWidth / 2,
    tall = p.dormerHeight,
    gable = p.dormerGable;
  const z0 = d.eave + d.pitch * p.dormerSetback;
  /** `w` back from the facade into the roof, `s` across to the left seen from outside, at z */
  const at = (/** @type {number} */ w, /** @type {number} */ s, /** @type {number} */ z) =>
    v(d.at[0] - ox * w - oy * s, d.at[1] - oy * w + ox * s, z);
  const front = p.dormerSetback,
    back = front + (tall + gable) / d.pitch;
  const contour = [
    [-half, 0],
    [half, 0],
    [half, tall],
    [0, tall + gable],
    [-half, tall],
  ].map(([s, z]) => new THREE.Vector2(s, z));
  for (const t of THREE.ShapeUtils.triangulateShape(contour, []))
    for (const i of t) {
      const q = contour[i];
      fronts.P.push(...at(front, q.x, z0 + q.y));
      fronts.U.push((q.x + half) / p.dormerWidth, q.y / (tall + gable));
    }
  // the cheeks: from the front down the slope to where it reaches their top
  const reach = front + tall / d.pitch;
  for (const s of [-half, half])
    render.push(...at(front, s, z0), ...at(front, s, z0 + tall), ...at(reach, s, z0 + tall));
  const o = p.dormerOverhang;
  for (const s of [-half - o, half + o])
    quad(slate, [
      at(front - o, s, z0 + tall - (gable * o) / half),
      at(back, s, z0 + tall - (gable * o) / half),
      at(back, 0, z0 + tall + gable),
      at(front - o, 0, z0 + tall + gable),
    ]);
}

/**
 * The frontispiece: a block of dressed stone standing out of the facade up to the cornice, its drawn front,
 * and the dormer with its clock standing on the cornice over its middle.
 * @param {NonNullable<MansionData['front']>} f @param {number} base
 * @param {(x: number, y: number, z: number) => number[]} v @param {number[]} stone @param {MansionSettings} p
 */
function frontispiece(f, base, v, stone, p) {
  const [c0, c1, c2, c3] = f.ring;
  const eave = f.eave;
  const top = eave + p.corniceHeight;
  // the sides and the top of the block
  for (const [a, b] of [
    [c1, c2],
    [c3, c0],
  ])
    quad(stone, [v(a[0], a[1], base), v(b[0], b[1], base), v(b[0], b[1], top), v(a[0], a[1], top)]);
  quad(stone, [v(c0[0], c0[1], top), v(c1[0], c1[1], top), v(c2[0], c2[1], top), v(c3[0], c3[1], top)]);
  const width = Math.hypot(c1[0] - c0[0], c1[1] - c0[1]);
  const [ox, oy] = f.clock.out;
  // a hair out of the block, so that the drawing does not flicker with its front
  const e = p.texel / 4;
  /** @type {{P: number[], U: number[]}} */ const face = { P: [], U: [] };
  quad(face.P, [
    v(c0[0] + ox * e, c0[1] + oy * e, base),
    v(c1[0] + ox * e, c1[1] + oy * e, base),
    v(c1[0] + ox * e, c1[1] + oy * e, top),
    v(c0[0] + ox * e, c0[1] + oy * e, top),
  ]);
  face.U.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1);

  // the dormer with the clock, its front over the front of the block
  const depth = Math.hypot(c3[0] - c0[0], c3[1] - c0[1]);
  const at = (/** @type {number} */ w, /** @type {number} */ s, /** @type {number} */ z) =>
    v(f.clock.at[0] + ox * (depth + e - w) - oy * s, f.clock.at[1] + oy * (depth + e - w) + ox * s, z);
  const outline = cartouche(p.clockWidth, p.clockHeight);
  const shape = outline.map(([s, z]) => new THREE.Vector2(s, z));
  const triangles = THREE.ShapeUtils.triangulateShape(shape, []);
  /** @type {{P: number[], U: number[]}} */ const clock = { P: [], U: [] };
  for (const t of triangles)
    for (const i of t) {
      const q = shape[i];
      clock.P.push(...at(0, q.x, top + q.y));
      clock.U.push(q.x / p.clockWidth + 0.5, q.y / p.clockHeight);
      stone.push(...at(p.clockDepth, q.x, top + q.y));
    }
  for (let k = 0; k + 1 < outline.length; k++) {
    const [s0, z0] = outline[k],
      [s1, z1] = outline[k + 1];
    quad(stone, [
      at(0, s0, top + z0),
      at(0, s1, top + z1),
      at(p.clockDepth, s1, top + z1),
      at(p.clockDepth, s0, top + z0),
    ]);
  }
  return [
    textured(face, frontDrawing(width, top - base, -base, eave, p)),
    textured(clock, clockDrawing(outline, p)),
  ];
}

/**
 * A round tower: the walls of two stones, drawn round it, and its cone of slate with a finial (added to
 * `slate`).
 * @param {MansionData['towers'][number]} t @param {number} base
 * @param {(x: number, y: number, z: number) => number[]} v @param {number[]} slate @param {MansionSettings} p
 */
function tower(t, base, v, slate, p) {
  const walls = roundWalls(t, p.towerSegments, base, p.towerOverhang, v, slate, p);
  for (let k = 0; k < walls.U.length; k += 2) walls.U[k] /= p.towerSegments;
  return textured(walls, towerDrawing(2 * Math.PI * t.radius, t, base, p));
}

/**
 * A bell-cote on a ridge: its walls hung with slate, an arched opening on each side, drawn once a side, and
 * its slate spire with a finial (added to `spires`).
 * @param {NonNullable<MansionData['lanterns']>[number]} l
 * @param {(x: number, y: number, z: number) => number[]} v @param {number[]} spires @param {MansionSettings} p
 */
function lantern(l, v, spires, p) {
  const walls = roundWalls(l, l.sides, l.foot, p.convent.lanternOverhang, v, spires, p);
  const side = 2 * l.radius * Math.sin(Math.PI / l.sides);
  return textured(walls, lanternDrawing(side, l.wall - l.foot, p), true);
}

/**
 * An apse standing out of the facade: its walls, drawn once a side, and its slate roof (added to `slate`).
 * @param {NonNullable<MansionData['apses']>[number]} a @param {number} base
 * @param {(x: number, y: number, z: number) => number[]} v @param {number[]} slate @param {MansionSettings} p
 */
function apse(a, base, v, slate, p) {
  const walls = roundWalls(a, a.sides, base, p.towerOverhang, v, slate, p);
  const side = 2 * a.radius * Math.sin(Math.PI / a.sides);
  return textured(walls, apseDrawing(side, a.wall - base, -base, p), true);
}

/**
 * The walls of `n` faces round a centre from `foot` to `t.wall`, u counting the faces; their roof of `n`
 * slopes, out `overhang` past them, up to `t.top`, and the finial over it (added to `slate`).
 * @param {{centre: number[], radius: number, wall: number, top: number, turn?: number}} t @param {number} n @param {number} foot
 * @param {number} overhang @param {(x: number, y: number, z: number) => number[]} v @param {number[]} slate
 * @param {MansionSettings} p
 */
function roundWalls(t, n, foot, overhang, v, slate, p) {
  const [cx, cy] = t.centre;
  /** @type {{P: number[], U: number[]}} */ const walls = { P: [], U: [] };
  const around = (/** @type {number} */ k, /** @type {number} */ r) => {
    const a = (t.turn ?? 0) + (k / n) * 2 * Math.PI;
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
  };
  const o = overhang,
    eaves = t.wall - (o * (t.top - t.wall)) / t.radius;
  for (let k = 0; k < n; k++) {
    const [x0, y0] = around(k, t.radius),
      [x1, y1] = around(k + 1, t.radius);
    quad(walls.P, [v(x0, y0, foot), v(x1, y1, foot), v(x1, y1, t.wall), v(x0, y0, t.wall)]);
    walls.U.push(k, 0, k + 1, 0, k + 1, 1, k, 0, k + 1, 1, k, 1);
    const [e0, f0] = around(k, t.radius + o),
      [e1, f1] = around(k + 1, t.radius + o);
    slate.push(...v(e0, f0, eaves), ...v(e1, f1, eaves), ...v(cx, cy, t.top));
  }
  // the finial: a thin square spike over the tip
  const s = p.finialWidth / 2;
  const ring = [
    [cx - s, cy - s],
    [cx + s, cy - s],
    [cx + s, cy + s],
    [cx - s, cy + s],
  ];
  for (let k = 0; k < 4; k++) {
    const [x0, y0] = ring[k],
      [x1, y1] = ring[(k + 1) % 4];
    slate.push(...v(x0, y0, t.top - 0.5), ...v(x1, y1, t.top - 0.5), ...v(cx, cy, t.top + p.finialHeight));
  }
  return walls;
}

/**
 * The colours and sizes of render walls with shutters: the mansion's own, or a group of its settings.
 * @typedef {Pick<MansionSettings, 'bayLength' | 'renderColor' | 'plinthColor' | 'plinthHeight' | 'stoneColor' |
 *   'shutterColor' | 'slatColor' | 'corniceHeight' | 'windowWidth' | 'shutterWidth' | 'frame'>} RenderLook
 */

/**
 * A window with its stone frame between two shutters, its sill at y.
 * @param {CanvasRenderingContext2D} g @param {number} x middle @param {number} y @param {number} height
 * @param {RenderLook} r @param {MansionSettings} p
 */
function shutteredWindow(g, x, y, height, r, p) {
  const half = r.windowWidth / 2;
  g.fillStyle = r.shutterColor;
  g.fillRect(x - half - r.shutterWidth, y, r.shutterWidth, height);
  g.fillRect(x + half, y, r.shutterWidth, height);
  // the slats of the shutters, a shadow every few texels
  g.fillStyle = r.slatColor;
  for (let z = y; z < y + height; z += p.texel * 3) {
    g.fillRect(x - half - r.shutterWidth, z, r.shutterWidth, p.texel);
    g.fillRect(x + half, z, r.shutterWidth, p.texel);
  }
  g.fillStyle = r.stoneColor;
  g.fillRect(x - half, y - r.frame, r.windowWidth, height + 2 * r.frame);
  g.fillStyle = p.windowColor;
  g.fillRect(x - half + r.frame, y, r.windowWidth - 2 * r.frame, height);
  // the mullion and the transom of the casement
  g.fillStyle = r.stoneColor;
  g.fillRect(x - p.texel / 2, y, p.texel, height);
  g.fillRect(x - half + r.frame, y + height * 0.7, r.windowWidth - 2 * r.frame, p.texel);
}

/**
 * A bay of the walls of a facade, `height` from the foot of the walls (`foot` under the ground), with the
 * windows of its storeys.
 * @param {MansionData['facade']} facade @param {number} height @param {number} foot @param {number} count
 * @param {MansionSettings} p
 */
function wallDrawing(facade, height, foot, count, p) {
  if (facade === 'ashlar') return ashlarDrawing(height, foot, storeyRows(p.ashlar, count), p.ashlar, p);
  if (facade === 'museum') return ashlarDrawing(height, foot, museumRows(p.museum, count), p.museum, p);
  if (facade === 'rusticated') return rusticatedDrawing(height, foot, rusticatedRows(p.rusticated, count), p);
  if (facade === 'convent') return bayDrawing(height, foot, conventRows(p.convent, count), p.convent, p);
  return bayDrawing(height, foot, storeyRows(p, count), p, p);
}

/**
 * A bay of render over a banded ground floor: a window on each storey, framed in white stone on the ground
 * floor and in molasse above, on a white sill; the cornice under the eaves.
 * @param {number} height @param {number} foot @param {number[][]} rows sill and height of the windows of
 *   each storey @param {MansionSettings} p
 */
function rusticatedDrawing(height, foot, rows, p) {
  const r = p.rusticated,
    width = r.bayLength;
  const { c, g } = canvasOf(width, height, p.texel);
  g.fillStyle = r.wallColor;
  g.fillRect(0, 0, width, height);
  g.fillStyle = r.bandColor;
  g.fillRect(0, 0, width, foot + r.bandedHeight);
  g.fillStyle = r.channelColor;
  for (let z = foot + r.course; z < foot + r.bandedHeight; z += r.course) g.fillRect(0, z, width, p.texel);
  rows.forEach(([sill, tall], k) => {
    const x = width / 2 - r.windowWidth / 2,
      y = foot + sill;
    g.fillStyle = k ? r.frameColor : r.stoneColor;
    g.fillRect(x - r.frame, y, r.windowWidth + 2 * r.frame, tall + r.frame);
    // the sill sticks out a little on both sides of the frame
    g.fillStyle = r.stoneColor;
    g.fillRect(
      x - r.frame - r.sillHeight,
      y - r.sillHeight,
      r.windowWidth + 2 * (r.frame + r.sillHeight),
      r.sillHeight,
    );
    g.fillStyle = p.windowColor;
    g.fillRect(x, y, r.windowWidth, tall);
    // the mullion and the transom of the casement
    g.fillStyle = r.stoneColor;
    g.fillRect(width / 2 - p.texel / 2, y, p.texel, tall);
    g.fillRect(x, y + tall * 0.7, r.windowWidth, p.texel);
  });
  g.fillStyle = r.stoneColor;
  g.fillRect(0, height - r.corniceHeight, width, r.corniceHeight);
  g.fillStyle = r.channelColor;
  g.fillRect(0, height - r.corniceHeight, width, p.texel);
  return c;
}

/**
 * A bay of ashlar between two pilasters (half of each at its sides) over a plinth: a framed casement on each
 * storey, a band between the storeys, the entablature under the eaves.
 * @param {number} height @param {number} foot @param {number[][]} rows sill and height of the windows of
 *   each storey @param {MansionSettings['ashlar'] | MansionSettings['museum']} a the stones and their sizes
 * @param {MansionSettings} p
 */
function ashlarDrawing(height, foot, rows, a, p) {
  const width = a.bayLength;
  const { c, g } = canvasOf(width, height, p.texel);
  ashlar(g, width, height, a.wallColor, a.course, a.jointColor, p.texel);
  g.fillStyle = a.plinthColor;
  g.fillRect(0, 0, width, foot + a.plinthHeight);
  g.fillStyle = a.pilasterColor;
  g.fillRect(0, foot + a.plinthHeight, a.pilasterWidth / 2, height - foot - a.plinthHeight);
  g.fillRect(
    width - a.pilasterWidth / 2,
    foot + a.plinthHeight,
    a.pilasterWidth / 2,
    height - foot - a.plinthHeight,
  );
  // the band halfway between the top of the windows of a storey and the sills over them
  g.fillStyle = a.bandColor;
  for (let k = 0; k + 1 < rows.length; k++) {
    const middle = foot + (rows[k][0] + rows[k][1] + rows[k + 1][0]) / 2;
    g.fillRect(0, middle - a.bandHeight / 2, width, a.bandHeight);
  }
  for (const [sill, tall] of rows) {
    const x = width / 2 - a.windowWidth / 2,
      y = foot + sill;
    g.fillStyle = a.bandColor;
    g.fillRect(x - a.frame, y - a.frame, a.windowWidth + 2 * a.frame, tall + 2 * a.frame);
    g.fillStyle = p.windowColor;
    g.fillRect(x, y, a.windowWidth, tall);
    // the mullion and the transom of the casement
    g.fillStyle = a.bandColor;
    g.fillRect(width / 2 - p.texel / 2, y, p.texel, tall);
    g.fillRect(x, y + tall * 0.75, a.windowWidth, p.texel);
  }
  g.fillStyle = a.bandColor;
  g.fillRect(0, height - a.corniceHeight, width, a.corniceHeight);
  g.fillStyle = a.jointColor;
  g.fillRect(0, height - a.corniceHeight, width, p.texel);
  return c;
}

/**
 * A bay of the walls: render over a stone plinth, a shuttered window on each storey, the cornice.
 * @param {number} height @param {number} foot @param {number[][]} rows sill and height of the windows of
 *   each storey @param {RenderLook} r @param {MansionSettings} p
 */
function bayDrawing(height, foot, rows, r, p) {
  const width = r.bayLength;
  const { c, g } = canvasOf(width, height, p.texel);
  g.fillStyle = r.renderColor;
  g.fillRect(0, 0, width, height);
  g.fillStyle = r.plinthColor;
  g.fillRect(0, 0, width, foot + r.plinthHeight);
  for (const [sill, tall] of rows) shutteredWindow(g, width / 2, foot + sill, tall, r, p);
  g.fillStyle = r.stoneColor;
  g.fillRect(0, height - r.corniceHeight, width, r.corniceHeight);
  return c;
}

/**
 * A side of a bell-cote, `height` from the foot of its walls under the roof: hung with slate, an arched
 * opening under its spire.
 * @param {number} width @param {number} height @param {MansionSettings} p
 */
function lanternDrawing(width, height, p) {
  const r = p.convent;
  const { c, g } = canvasOf(width, height, p.texel);
  g.fillStyle = p.slateColor;
  g.fillRect(0, 0, width, height);
  const feet = height - r.lanternArchTop - r.lanternArchHeight;
  archedOpening(g, width / 2, feet, r.lanternArchWidth, r.lanternArchHeight, p.windowColor, 0, p.slateColor);
  return c;
}

/**
 * The sill and the height of the windows of each storey, from the ground up: the ground floor alone, one
 * higher storey over it, or two storeys over it (#298).
 * @param {Pick<MansionSettings, 'lowerSill' | 'lowerHeight' | 'middleSill' | 'middleHeight' | 'upperSill' |
 *   'upperHeight' | 'twoStoreySill' | 'twoStoreyHeight'>} p
 * @param {number} count 1 to 3
 * @returns {number[][]}
 */
export function storeyRows(p, count) {
  if (count === 1) return [[p.lowerSill, p.lowerHeight]];
  if (count === 2)
    return [
      [p.lowerSill, p.lowerHeight],
      [p.twoStoreySill, p.twoStoreyHeight],
    ];
  if (count === 3)
    return [
      [p.lowerSill, p.lowerHeight],
      [p.middleSill, p.middleHeight],
      [p.upperSill, p.upperHeight],
    ];
  throw new Error(`walls of ${count} storeys`);
}

/**
 * The sill and the height of the windows of each storey of rusticated walls, from the ground up: the
 * first `count` of the ground floor and the three storeys over it (#298).
 * @param {Pick<MansionSettings['rusticated'], 'lowerSill' | 'lowerHeight' | 'firstSill' | 'firstHeight' |
 *   'secondSill' | 'secondHeight' | 'thirdSill' | 'thirdHeight'>} r
 * @param {number} count 1 to 4
 * @returns {number[][]}
 */
export function rusticatedRows(r, count) {
  const rows = [
    [r.lowerSill, r.lowerHeight],
    [r.firstSill, r.firstHeight],
    [r.secondSill, r.secondHeight],
    [r.thirdSill, r.thirdHeight],
  ];
  if (count < 1 || count > rows.length) throw new Error(`rusticated walls of ${count} storeys`);
  return rows.slice(0, count);
}

/**
 * The sill and the height of the windows of each storey of the museum's walls, from the ground up: the tall
 * ground-floor windows alone (the galleries), or the low upper windows over them (#298).
 * @param {Pick<MansionSettings['museum'], 'lowerSill' | 'lowerHeight' | 'upperSill' | 'upperHeight'>} m
 * @param {number} count 1 or 2
 * @returns {number[][]}
 */
export function museumRows(m, count) {
  const rows = [
    [m.lowerSill, m.lowerHeight],
    [m.upperSill, m.upperHeight],
  ];
  if (count < 1 || count > rows.length) throw new Error(`museum walls of ${count} storeys`);
  return rows.slice(0, count);
}

/**
 * The sill and the height of the windows of each storey of the convent's walls, from its floor up: storeys of
 * one height, a window of one size on each (#298).
 * @param {Pick<MansionSettings['convent'], 'sill' | 'storeyHeight' | 'windowHeight'>} c
 * @param {number} count 1 to 5
 * @returns {number[][]}
 */
export function conventRows(c, count) {
  if (count < 1 || count > 5) throw new Error(`convent walls of ${count} storeys`);
  return Array.from({ length: count }, (_, k) => [c.sill + k * c.storeyHeight, c.windowHeight]);
}

/**
 * The front of a dormer: its stone frame and pediment around the casement.
 * @param {MansionSettings} p
 */
function dormerDrawing(p) {
  const width = p.dormerWidth,
    height = p.dormerHeight + p.dormerGable;
  const { c, g } = canvasOf(width, height, p.texel);
  g.fillStyle = p.stoneColor;
  g.fillRect(0, 0, width, height);
  const glass = p.dormerWidth - 2 * p.dormerFrame;
  g.fillStyle = p.windowColor;
  g.fillRect(p.dormerFrame, p.dormerFrame, glass, p.dormerHeight - 2 * p.dormerFrame);
  g.fillStyle = p.stoneColor;
  g.fillRect(width / 2 - p.texel / 2, p.dormerFrame, p.texel, p.dormerHeight - 2 * p.dormerFrame);
  // the cornice of the pediment, in the shade of its rakes
  g.fillStyle = p.slatColor;
  g.fillRect(0, p.dormerHeight, width, p.texel);
  return c;
}

/**
 * The front of the frontispiece: courses of dressed stone, three bays of arched doors under the balcony,
 * tall windows behind its railing, the carved band, the upper windows, the cornice.
 * @param {number} width @param {number} height @param {number} foot @param {number} eave
 * @param {MansionSettings} p
 */
function frontDrawing(width, height, foot, eave, p) {
  const { c, g } = canvasOf(width, height, p.texel);
  ashlar(g, width, height, p.stoneColor, p.frontCourse, p.jointColor, p.texel);
  const bay = width / p.frontBays;
  const [, [middleSill, middleHeight], [upperSill, upperHeight]] = storeyRows(p, 3);
  for (let k = 0; k < p.frontBays; k++) {
    const x = (k + 0.5) * bay;
    archedOpening(g, x, foot, p.frontArchWidth, p.frontArchHeight, p.windowColor, p.frame, p.stoneColor);
    for (const [sill, tall] of [
      [middleSill, middleHeight],
      [upperSill, upperHeight],
    ])
      archedOpening(g, x, foot + sill, p.windowWidth, tall, p.windowColor, p.frame, p.stoneColor);
  }
  // the balcony: its slab across the front, the iron railing over it
  const floor = foot + middleSill;
  g.fillStyle = p.jointColor;
  g.fillRect(0, floor - p.texel * 2, width, p.texel * 2);
  g.fillStyle = p.ironColor;
  g.fillRect(0, floor + p.railHeight, width, p.texel);
  for (let x = 0; x < width; x += p.texel * 2) g.fillRect(x, floor, p.texel, p.railHeight);
  // the carved band between the upper storeys: a row of garlands
  const band = foot + (middleSill + middleHeight + upperSill) / 2;
  g.fillStyle = p.jointColor;
  for (let x = bay / 4; x < width; x += bay / 2) {
    g.beginPath();
    g.arc(x, band, p.garland, Math.PI, 0, true);
    g.lineTo(x + p.garland - p.texel, band);
    g.arc(x, band, p.garland - p.texel, 0, Math.PI, false);
    g.fill();
  }
  g.fillStyle = p.stoneColor;
  g.fillRect(0, foot + eave, width, height - foot - eave);
  g.fillStyle = p.jointColor;
  g.fillRect(0, foot + eave, width, p.texel);
  return c;
}

/**
 * The dormer with the clock: stone in the outline of its scrolls, the clock in its middle.
 * @param {number[][]} outline @param {MansionSettings} p
 */
function clockDrawing(outline, p) {
  const width = p.clockWidth,
    height = p.clockHeight;
  const { c, g } = canvasOf(width, height, p.texel);
  g.fillStyle = p.stoneColor;
  g.fillRect(0, 0, width, height);
  // the scrolls, a carved line inside the outline
  g.strokeStyle = p.jointColor;
  g.lineWidth = p.texel;
  g.beginPath();
  outline.forEach(([s, z], k) => {
    const x = width / 2 + s * 0.85,
      y = z * 0.9 + p.texel;
    if (k) g.lineTo(x, y);
    else g.moveTo(x, y);
  });
  g.stroke();
  clockOn(
    g,
    width / 2,
    height * 0.5,
    {
      radius: p.clockRadius,
      ring: p.clockRing,
      stone: p.stoneColor,
      dial: p.dialColor,
      marks: p.windowColor,
    },
    p.texel,
  );
  return c;
}

/**
 * The walls of a round tower unrolled: white courses up to its base, the yellow ones above, a band between
 * them, small windows under the cone and barred ones over the base.
 * @param {number} width the girth @param {MansionData['towers'][number]} t @param {number} base
 * @param {MansionSettings} p
 */
function towerDrawing(width, t, base, p) {
  const height = t.wall - base,
    foot = -base;
  const { c, g } = canvasOf(width, height, p.texel);
  ashlar(g, width, height, p.towerColor, p.towerCourse, p.jointColor, p.texel);
  ashlar(g, width, foot + t.base, p.towerBaseColor, p.towerCourse, p.jointColor, p.texel);
  g.fillStyle = p.towerBaseColor;
  g.fillRect(0, foot + t.base, width, p.towerCourse / 2);
  for (const f of [0.1, 0.35]) {
    g.fillStyle = p.windowColor;
    const x = width * f;
    g.fillRect(
      x - p.towerWindowWidth / 2,
      height - p.towerWindowTop,
      p.towerWindowWidth,
      p.towerWindowHeight,
    );
    g.fillRect(
      x - p.towerWindowWidth / 2,
      foot + t.base - p.towerWindowTop,
      p.towerWindowWidth,
      p.towerWindowHeight,
    );
    // the bars of the lower windows
    g.fillStyle = p.ironColor;
    for (let k = 1; k < 4; k++)
      g.fillRect(
        x - p.towerWindowWidth / 2 + (k * p.towerWindowWidth) / 4,
        foot + t.base - p.towerWindowTop,
        p.texel,
        p.towerWindowHeight,
      );
  }
  g.fillStyle = p.towerBaseColor;
  g.fillRect(0, height - p.corniceHeight, width, p.corniceHeight);
  return c;
}
