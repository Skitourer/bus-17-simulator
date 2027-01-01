// @ts-check
/** The insulated bag on the screen (arcade mode, ADR 0027): the belt with the next boxes, the bag and the box held over it. */

/** @typedef {import('./bag.js').Bag} Bag */
/** @typedef {import('./bag.js').Box} Box */
/** @typedef {CanvasRenderingContext2D} Brush */

/** Side of a cell of the bag, left of the bag, side of a cell of the boxes on the belt, margins. */
const LAYOUT = { cell: 44, bag: 132, small: 18, margin: 8 };
const COLOURS = {
  lining: '#c9d3da',
  grid: '#aab7c0',
  bag: '#b3342a',
  belt: '#2b3238',
  roller: '#454f57',
  time: '#ffe14a',
  late: '#e5453a',
  fits: '#33a457',
  blocked: '#e5453a',
  lid: 'rgba(255, 255, 255, 0.28)',
};
/** Colours of the boxes, by number. */
const BOXES = ['#e9a13b', '#5aa9d6', '#8fbf4d', '#c77bb8', '#e0705a', '#63c0ad', '#d8c34a', '#9a8be0'];

/** @type {import('./boardView.js').Painter<Bag>} */
export const bagPainter = {
  size: ({ p }) => ({
    width: LAYOUT.bag + p.columns * LAYOUT.cell + LAYOUT.margin,
    height: p.rows * LAYOUT.cell + 2 * LAYOUT.margin,
  }),

  placeAt({ p }, x, y) {
    const column = Math.floor((x - LAYOUT.bag) / LAYOUT.cell),
      row = Math.floor((y - LAYOUT.margin) / LAYOUT.cell);
    return column >= 0 && column < p.columns && row >= 0 && row < p.rows ? { column, row } : null;
  },

  paint(g, bag) {
    drawBelt(g, bag);
    const { cell, margin } = LAYOUT;
    const { columns, rows } = bag.p;
    g.fillStyle = COLOURS.bag;
    g.fillRect(LAYOUT.bag - margin, 0, columns * cell + 2 * margin, rows * cell + 2 * margin);
    g.fillStyle = COLOURS.lining;
    g.fillRect(LAYOUT.bag, margin, columns * cell, rows * cell);
    g.fillStyle = COLOURS.grid;
    for (let k = 1; k < columns; k++) g.fillRect(LAYOUT.bag + k * cell - 0.5, margin, 1, rows * cell);
    for (let k = 1; k < rows; k++) g.fillRect(LAYOUT.bag, margin + k * cell - 0.5, columns * cell, 1);
    for (const { box, at } of bag.packed)
      drawBox(g, box, LAYOUT.bag + at.column * cell, margin + at.row * cell, cell);
    const { box, cursor } = bag;
    if (!box) return;
    const x = LAYOUT.bag + cursor.column * cell,
      y = margin + cursor.row * cell;
    g.globalAlpha = 0.75;
    drawBox(g, box, x, y, cell);
    g.globalAlpha = 1;
    outline(g, box, x, y, bag.fits(box, cursor) ? COLOURS.fits : COLOURS.blocked);
  },
};

/** The belt: the box at hand with the time before it falls, and the next ones above it. @param {Brush} g @param {Bag} bag */
function drawBelt(g, bag) {
  const { small, margin, cell } = LAYOUT;
  const width = LAYOUT.bag - 3 * margin,
    height = bag.p.rows * cell + 2 * margin;
  g.fillStyle = COLOURS.belt;
  g.fillRect(0, 0, width, height);
  g.fillStyle = COLOURS.roller;
  const along = Math.max(0, bag.left / bag.p.boxTime);
  for (let y = (((1 - along) * 3) % 1) * 24; y < height; y += 24) g.fillRect(4, y, width - 8, 3);
  let bottom = height - 18;
  for (const box of bag.boxes.slice(bag.packed.length)) {
    const top = bottom - box.height * small;
    if (top < 0) break;
    drawBox(g, box, (width - box.width * small) / 2, top, small);
    bottom = top - 14;
  }
  const share = Math.min(1, along);
  g.fillStyle = share < 0.3 ? COLOURS.late : COLOURS.time;
  g.fillRect(4, height - 10, (width - 8) * share, 6);
}

/** @param {Brush} g @param {Box} box @param {number} x @param {number} y @param {number} cell */
function drawBox(g, { cells, colour }, x, y, cell) {
  const has = (/** @type {number} */ column, /** @type {number} */ row) =>
    cells.some((one) => one.column === column && one.row === row);
  for (const { column, row } of cells) {
    const left = x + column * cell,
      top = y + row * cell;
    // the cells of a box touch, with a gap around it
    const gap = cell / 16;
    const from = has(column - 1, row) ? 0 : gap,
      to = has(column + 1, row) ? 0 : gap;
    const above = has(column, row - 1) ? 0 : gap,
      below = has(column, row + 1) ? 0 : gap;
    g.fillStyle = BOXES[colour % BOXES.length];
    g.fillRect(left + from, top + above, cell - from - to, cell - above - below);
    g.fillStyle = COLOURS.lid;
    g.fillRect(left + cell * 0.3, top + cell * 0.3, cell * 0.4, cell * 0.4);
  }
}

/** @param {Brush} g @param {Box} box @param {number} x @param {number} y @param {string} colour */
function outline(g, { cells }, x, y, colour) {
  const { cell } = LAYOUT;
  const has = (/** @type {number} */ column, /** @type {number} */ row) =>
    cells.some((one) => one.column === column && one.row === row);
  g.fillStyle = colour;
  for (const { column, row } of cells) {
    const left = x + column * cell,
      top = y + row * cell;
    if (!has(column - 1, row)) g.fillRect(left, top, 4, cell);
    if (!has(column + 1, row)) g.fillRect(left + cell - 4, top, 4, cell);
    if (!has(column, row - 1)) g.fillRect(left, top, cell, 4);
    if (!has(column, row + 1)) g.fillRect(left, top + cell - 4, cell, 4);
  }
}
