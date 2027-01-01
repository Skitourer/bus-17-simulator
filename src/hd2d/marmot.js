// @ts-check
/** The marmot of the arcade mode (ADR 0027), drawn by hand in pixels: on a board, and as a picture in the cabin. */

/** Sitting up, seen from the front: each letter is a colour of `FUR`. */
const SITTING = [
  '....bb......bb..',
  '....bbbbbbbbbb..',
  '....bbbbbbbbbb..',
  '...bbkwbbbkwbb..',
  '...bbkkbbbkkbb..',
  '...bttttnntttb..',
  '...btttnnnnttb..',
  '....ttttwwttt...',
  '....bttttttbb...',
  '...bbbttttbbbb..',
  '..bbbttttttbbb..',
  '..bdbttttttbdb..',
  '..bdbttttttbdb..',
  '..bbbttttttbbb..',
  '..dbbbttttbbbdd.',
  '..ddkkbbbbkkddd.',
];
/** @type {Record<string, string>} */
const FUR = { b: '#8a5a34', d: '#6a4226', t: '#d9b384', k: '#1c1410', w: '#ffffff', n: '#3a2418' };
/** What it holds under its nose, by pixel: a cable with a spark, or a bag of nuts. @type {Record<'cable' | 'nuts', [number, number, number, number, string][]>} */
const HELD = {
  cable: [
    [0, 8, 16, 1, '#2b2d31'],
    [0, 7, 2, 1, '#ffd02e'],
    [14, 9, 2, 1, '#ffd02e'],
  ],
  nuts: [
    [5, 10, 6, 5, '#c9a76a'],
    [6, 9, 4, 1, '#8c6b3a'],
    [6, 8, 2, 1, '#a8642c'],
    [8, 8, 2, 1, '#c27a3a'],
  ],
};
/** Side of the drawing (pixels). */
export const MARMOT = Object.freeze({ side: 16 });

/**
 * @param {CanvasRenderingContext2D} g @param {number} x left @param {number} y bottom @param {number} scale of a pixel
 * @param {'cable' | 'nuts'} holds
 */
export function drawMarmot(g, x, y, scale, holds) {
  const top = y - MARMOT.side * scale;
  SITTING.forEach((row, j) =>
    [...row].forEach((letter, i) => {
      if (letter === '.') return;
      g.fillStyle = FUR[letter];
      g.fillRect(x + i * scale, top + j * scale, scale, scale);
    }),
  );
  for (const [i, j, width, height, colour] of HELD[holds]) {
    g.fillStyle = colour;
    g.fillRect(x + i * scale, top + j * scale, width * scale, height * scale);
  }
}
