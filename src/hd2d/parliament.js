// @ts-check
/**
 * The drawings of the Palais du Parlement du Dauphiné (#298): mullioned windows between columns over blind
 * arches, in the white stone of the part of Louis XII and in the grey one of the Renaissance; doors under a
 * coat of arms; the pedimented windows of the extension of 1897; the sides of the apse of the chapel.
 */
import { archedOpening, ashlar, canvasOf } from './drawing.js';

/** @typedef {import('../settings/settings.js').Settings['mansions']} MansionSettings */
/** @typedef {MansionSettings['parliament']} ParliamentSettings */
/** @typedef {'white' | 'whitePlain' | 'whiteDoor' | 'grey' | 'greyPlain' | 'greyDoor' | 'extension' |
 *   'extensionPlain'} ParliamentSection */

/**
 * The stone of a section, and what stands in its bays.
 * @param {ParliamentSection} section
 * @returns {{stone: 'white' | 'grey', bay: 'windows' | 'plain' | 'door', extension: boolean}}
 */
export function sectionParts(section) {
  const bay = section.endsWith('Plain') ? 'plain' : section.endsWith('Door') ? 'door' : 'windows';
  return {
    stone: section.startsWith('grey') ? 'grey' : 'white',
    bay,
    extension: section.startsWith('extension'),
  };
}

/**
 * A bay of a section, `height` from the foot of the walls.
 * @param {ParliamentSection} section @param {number} width @param {number} height @param {number} foot
 *   height of the ground in the drawing @param {MansionSettings} p
 */
export function parliamentDrawing(section, width, height, foot, p) {
  const r = p.parliament;
  const { stone, bay, extension } = sectionParts(section);
  const wall = stone === 'grey' ? r.greyColor : r.whiteColor,
    shade = stone === 'grey' ? r.greyShade : r.whiteShade,
    light = stone === 'grey' ? r.greyLight : r.whiteLight;
  const { c, g } = canvasOf(width, height, p.texel);
  const x = width / 2;
  // the courses of the ground floor, smooth stone over it
  g.fillStyle = wall;
  g.fillRect(0, 0, width, height);
  g.fillStyle = shade;
  for (let z = foot + r.course; z < foot + r.stringTop - r.stringHeight; z += r.course)
    if (extension) g.fillRect(0, z, width, p.texel);
  // the string course and the cornice, light over their shade
  for (const [top, tall] of [
    [foot + r.stringTop, r.stringHeight],
    [height, r.corniceHeight],
  ]) {
    g.fillStyle = light;
    g.fillRect(0, top - tall, width, tall);
    g.fillStyle = shade;
    g.fillRect(0, top - tall - p.texel, width, p.texel);
  }
  if (bay === 'plain') return c;
  if (extension) {
    casement(g, x, foot + r.lowerSill, r.extensionWidth, r.extensionLowerHeight, 1, light, p);
    casement(g, x, foot + r.extensionSill, r.extensionWidth, r.extensionHeight, 3, light, p);
    // the pediment over the main window
    const y = foot + r.extensionSill + r.extensionHeight + 2 * r.frame,
      half = r.extensionWidth / 2 + 2 * r.frame;
    g.fillStyle = shade;
    g.beginPath();
    g.moveTo(x - half, y);
    g.lineTo(x + half, y);
    g.lineTo(x, y + half / 2);
    g.closePath();
    g.fill();
    return c;
  }
  // half a column on each side of the bay, its capitals at the string course, mid-height and the cornice
  const shaft = r.columnWidth / 2;
  for (const left of [0, width - shaft]) {
    g.fillStyle = light;
    g.fillRect(left, foot, shaft, height - foot - r.corniceHeight);
    g.fillStyle = shade;
    g.fillRect(left ? left - p.texel : shaft, foot, p.texel, height - foot - r.corniceHeight);
  }
  if (bay === 'door') {
    archedOpening(g, x, foot, r.doorWidth, r.doorHeight, r.doorColor, 2 * r.frame, light);
    // two narrow windows over the door, the coat of arms over them
    const apart = width / 5;
    for (const side of [-apart, apart])
      casement(g, x + side, foot + r.mainSill, r.windowWidth / 2, r.mainHeight / 2, 2, light, p);
    const y = foot + r.mainSill + r.mainHeight * 0.8;
    g.fillStyle = shade;
    g.beginPath();
    g.arc(x, y, r.armsRadius, 0, 2 * Math.PI);
    g.fill();
    g.fillStyle = light;
    g.beginPath();
    g.arc(x, y, r.armsRadius / 2, 0, 2 * Math.PI);
    g.fill();
    return c;
  }
  // a blind arch with its roundel over the ground-floor window
  const arch = width / 2 - shaft - p.texel,
    spring = foot + r.stringTop - r.stringHeight - 2 * p.texel - arch;
  g.fillStyle = shade;
  g.beginPath();
  g.arc(x, spring, arch, 0, Math.PI, false);
  g.arc(x, spring, arch - p.texel, Math.PI, 0, true);
  g.fill();
  g.beginPath();
  g.arc(x, spring + arch / 2, r.roundel, 0, 2 * Math.PI);
  g.fill();
  casement(g, x, foot + r.lowerSill, r.lowerWidth, r.lowerHeight, 1, light, p);
  casement(g, x, foot + r.mainSill, r.windowWidth, r.mainHeight, 3, light, p);
  // the panel between the window and the cornice
  const low = foot + r.mainSill + r.mainHeight + 3 * r.frame,
    high = height - r.corniceHeight - 2 * r.frame;
  g.fillStyle = shade;
  g.fillRect(x - r.windowWidth / 2, low, r.windowWidth, high - low);
  g.fillStyle = light;
  g.fillRect(
    x - r.windowWidth / 2 + p.texel,
    low + p.texel,
    r.windowWidth - 2 * p.texel,
    high - low - 2 * p.texel,
  );
  return c;
}

/**
 * A window in its frame, its sill at y: two lights and `rows` of them behind stone mullions, red casements.
 * @param {CanvasRenderingContext2D} g @param {number} x middle @param {number} y @param {number} width
 * @param {number} height @param {number} rows @param {string} light the stone of the frame
 * @param {MansionSettings} p
 */
function casement(g, x, y, width, height, rows, light, p) {
  const r = p.parliament,
    left = x - width / 2;
  g.fillStyle = light;
  g.fillRect(left - r.frame, y - r.frame, width + 2 * r.frame, height + 2 * r.frame);
  g.fillStyle = r.casementColor;
  g.fillRect(left, y, width, height);
  // the panes, a texel of red casement left around each of them
  const panes = width > 1 ? 2 : 1;
  for (let row = 0; row < rows; row++)
    for (let k = 0; k < panes; k++) {
      g.fillStyle = p.windowColor;
      g.fillRect(
        left + (k * width) / panes + p.texel,
        y + (row * height) / rows + p.texel,
        width / panes - 2 * p.texel,
        height / rows - 2 * p.texel,
      );
    }
  if (rows === 1) return;
  g.fillStyle = light;
  for (let row = 1; row < rows; row++)
    g.fillRect(left, y + (row * height) / rows - p.texel / 2, width, p.texel);
  if (panes === 2) g.fillRect(x - p.texel / 2, y, p.texel, height);
}

/**
 * A side of the apse of the chapel: a tall pointed window over the corbel, a small one under the eaves.
 * @param {number} width @param {number} height @param {number} foot @param {MansionSettings} p
 */
export function apseDrawing(width, height, foot, p) {
  const r = p.parliament;
  const { c, g } = canvasOf(width, height, p.texel);
  const x = width / 2;
  ashlar(g, width, height, r.whiteColor, 2 * r.course, r.whiteLight, p.texel);
  // the shade of the corbel that carries the chapel, and the light sill over it
  g.fillStyle = r.whiteShade;
  g.fillRect(0, foot + r.apseSill - r.corbelHeight, width, r.corbelHeight);
  g.fillStyle = r.whiteLight;
  g.fillRect(0, foot + r.apseSill - 2 * p.texel, width, 2 * p.texel);
  g.fillRect(0, height - r.corniceHeight / 2, width, r.corniceHeight / 2);
  // the pointed window: two arcs meeting over its middle
  for (const [grow, colour] of /** @type {[number, string][]} */ ([
    [r.frame, r.whiteShade],
    [0, p.windowColor],
  ])) {
    const half = r.apseWindowWidth / 2 + grow,
      spring = foot + r.apseSill + r.apseWindowHeight - r.apseWindowWidth;
    g.fillStyle = colour;
    g.beginPath();
    g.moveTo(x - half, foot + r.apseSill);
    g.lineTo(x - half, spring);
    g.quadraticCurveTo(x - half, spring + half, x, spring + 2 * half);
    g.quadraticCurveTo(x + half, spring + half, x + half, spring);
    g.lineTo(x + half, foot + r.apseSill);
    g.closePath();
    g.fill();
  }
  const top = height - r.corniceHeight - r.apseUpperHeight;
  casement(g, x, top, r.apseWindowWidth, r.apseUpperHeight, 1, r.whiteLight, p);
  return c;
}
