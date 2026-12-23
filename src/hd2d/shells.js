// @ts-check
/**
 * Draws the halls under four crossing concrete vaults (#298), see shellGeometry.js: the grey roof, its light
 * concrete edge, the shadowed underside, the glazing between the low vaults and the middle, the wooden
 * facades with their fins on a glazed ground floor, and the blocks under the supports.
 */
import * as THREE from 'three';
import { canvasOf, lambert, textured } from './drawing.js';
import { shellFacades, shellPiers, shellSurfaces } from './shellGeometry.js';

/** @typedef {import('./ground.js').Ground} Ground */
/** @typedef {import('./shellGeometry.js').ShellData} ShellData */
/** @typedef {import('../settings/settings.js').Settings['shells']} ShellSettings */

/**
 * Every shell roof in one group.
 * @param {Ground} ground @param {ShellData[]} shells @param {ShellSettings} p
 */
export function buildShells(ground, shells, p) {
  const group = new THREE.Group();
  for (const shell of shells) group.add(shellHall(ground, shell, p));
  return group;
}

/**
 * Triangles between consecutive rows of two points.
 * @param {number[]} P @param {number[][][]} rows in the Three.js frame
 */
function ribbon(P, rows) {
  for (let k = 0; k + 1 < rows.length; k++) {
    const [a, b] = rows[k],
      [d, c] = rows[k + 1];
    P.push(...a, ...b, ...c, ...a, ...c, ...d);
  }
}

/** @param {Ground} ground @param {ShellData} shell @param {ShellSettings} p */
function shellHall(ground, shell, p) {
  const piers = shellPiers(shell);
  const low = Math.min(...piers.flat().map(([x, y]) => ground.h(x, y)));
  /** in the Three.js frame, moved by `dz` @param {number[]} q @param {number} [dz] */
  const at = ([x, y, z], dz = 0) => [x, low + z + dz, -y];
  const { strips, gaps, rims } = shellSurfaces(shell, p.vaultSteps);

  /** @type {number[]} */ const roof = [];
  /** @type {number[]} */ const underside = [];
  /** @type {number[]} */ const edge = [];
  /** @type {number[]} */ const glazing = [];
  for (const strip of strips) {
    ribbon(
      roof,
      strip.map((row) => row.map((q) => at(q))),
    );
    ribbon(
      underside,
      strip.map((row) => row.map((q) => at(q, -shell.thickness))),
    );
  }
  for (const rim of rims)
    ribbon(
      edge,
      rim.map((q) => [at(q), at(q, -shell.thickness)]),
    );
  for (const gap of gaps)
    ribbon(
      glazing,
      gap.map((row) => row.map((q) => at(q))),
    );

  /** @type {{P: number[], U: number[]}} */ const cladding = { P: [], U: [] };
  /** @type {{P: number[], U: number[]}} */ const groundFloor = { P: [], U: [] };
  const bay = p.finSpacing * p.repeatedFins;
  for (const facade of shellFacades(shell, p.vaultSteps)) {
    const [first, last] = [facade[0][0], facade[facade.length - 1][0]];
    const bays = Math.max(1, Math.round(Math.hypot(last[0] - first[0], last[1] - first[1]) / p.finSpacing));
    const u = (/** @type {number} */ k) => ((k / (facade.length - 1)) * bays) / p.repeatedFins;
    const raised = facade.map(([[x, y], top]) => [at([x, y, shell.skirt]), at(top)]);
    ribbon(cladding.P, raised);
    ribbon(
      groundFloor.P,
      facade.map(([[x, y]]) => [at([x, y, -p.foundation]), at([x, y, shell.skirt])]),
    );
    for (let k = 0; k + 1 < facade.length; k++) {
      const v = [k, k + 1].map((i) => (facade[i][1][2] - shell.skirt) / (shell.ridge - shell.skirt));
      cladding.U.push(u(k), 0, u(k), v[0], u(k + 1), v[1], u(k), 0, u(k + 1), v[1], u(k + 1), 0);
      groundFloor.U.push(u(k), 0, u(k), 1, u(k + 1), 1, u(k), 0, u(k + 1), 1, u(k + 1), 0);
    }
  }

  /** @type {number[]} */ const blocks = [];
  for (const ring of piers) {
    const closed = [...ring, ring[0]];
    ribbon(
      blocks,
      closed.map(([x, y]) => [at([x, y, -p.foundation]), at([x, y, shell.foot])]),
    );
    const [a, b, c, d] = ring.map(([x, y]) => at([x, y, shell.foot]));
    blocks.push(...a, ...b, ...c, ...a, ...c, ...d);
  }

  const group = new THREE.Group();
  group.add(
    lambert(roof, p.roofColor),
    lambert(underside, p.undersideColor),
    lambert(edge, p.edgeColor),
    lambert(glazing, p.glazingColor, true),
    lambert(blocks, p.edgeColor, true),
    textured(cladding, claddingDrawing(bay, shell.ridge - shell.skirt, p), true),
    textured(groundFloor, groundFloorDrawing(bay, shell.skirt + p.foundation, p), true),
  );
  return group;
}

/**
 * Vertical boards of uneven shades between light fins.
 * @param {number} width @param {number} height @param {ShellSettings} p
 */
function claddingDrawing(width, height, p) {
  const { c, g } = canvasOf(width, height, p.texel);
  const shades = [p.boardColor, p.boardDarkColor, p.boardLightColor];
  for (let k = 0, x = 0; x < width; x += p.boardWidth, k++)
    for (let row = 0, y = 0; y < height; y += p.boardLength, row++) {
      // a fixed scatter of the three shades, no two neighbours in step
      g.fillStyle = shades[(k * k + 2 * row * row + k * row) % shades.length];
      g.fillRect(x, y, p.boardWidth, p.boardLength);
    }
  g.fillStyle = p.finColor;
  for (let k = 0; k < p.repeatedFins; k++) g.fillRect(k * p.finSpacing, 0, p.finWidth, height);
  return c;
}

/**
 * Dark glazing between concrete posts, mullions between them, a beam above.
 * @param {number} width @param {number} height @param {ShellSettings} p
 */
function groundFloorDrawing(width, height, p) {
  const { c, g } = canvasOf(width, height, p.texel);
  g.fillStyle = p.glazingColor;
  g.fillRect(0, 0, width, height);
  g.fillStyle = p.finColor;
  for (let x = 0; x < width; x += p.finSpacing / 2) g.fillRect(x, 0, p.texel, height);
  g.fillStyle = p.edgeColor;
  g.fillRect(0, 0, p.postWidth, height);
  g.fillStyle = p.undersideColor;
  g.fillRect(0, height - p.beamHeight, width, p.beamHeight);
  return c;
}
