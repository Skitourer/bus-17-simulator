// @ts-check
/** The map of a district whose streets are closed around a van (arcade mode, ADR 0027). */

/** @typedef {import('./roadblocks.js').Roadblocks} Roadblocks */
/** @typedef {CanvasRenderingContext2D} Brush */

const MAP = { cell: 46, block: 5 };
const COLOURS = {
  street: '#f4f1e8',
  block: '#c9d3bd',
  house: '#b3a790',
  closed: '#a9b59a',
  exit: '#2fa35c',
  barrier: '#e5453a',
  stripe: '#ffffff',
  van: '#8a5a2b',
  box: '#e9e3d2',
  light: '#ffcf3f',
  chosen: '#14191e',
  ring: '#ffffff',
};

/** @type {import('./boardView.js').Painter<Roadblocks>} */
export const roadblocksPainter = {
  size: ({ p }) => ({ width: p.columns * MAP.cell, height: p.rows * MAP.cell }),

  placeAt({ p }, x, y) {
    const column = Math.floor(x / MAP.cell),
      row = Math.floor(y / MAP.cell);
    return column >= 0 && column < p.columns && row >= 0 && row < p.rows ? { column, row } : null;
  },

  paint(g, board, now) {
    const { columns, rows } = board.p;
    const { width, height } = roadblocksPainter.size(board);
    g.fillStyle = COLOURS.street;
    g.fillRect(0, 0, width, height);
    for (let row = 0; row < rows; row++)
      for (let column = 0; column < columns; column++) {
        const cell = board.cell(column, row);
        const [x, y] = [column * MAP.cell, row * MAP.cell];
        if (!board.streets.has(cell)) drawBlock(g, x, y, column % 2 === 1 && row % 2 === 1);
        if (board.exits.has(cell)) drawExit(g, x, y);
        if (board.barriers.has(cell)) drawBarrier(g, x, y);
      }
    drawVan(g, board, now);
    const { column, row } = board.cursor;
    for (const [colour, line] of /** @type {[string, number][]} */ ([
      [COLOURS.chosen, 7],
      [COLOURS.ring, 3],
    ])) {
      g.strokeStyle = colour;
      g.lineWidth = line;
      g.strokeRect(column * MAP.cell + 4, row * MAP.cell + 4, MAP.cell - 8, MAP.cell - 8);
    }
  },
};

/** Houses, or a street without a way through. @param {Brush} g @param {number} x @param {number} y @param {boolean} houses */
function drawBlock(g, x, y, houses) {
  const { cell, block } = MAP;
  g.fillStyle = houses ? COLOURS.block : COLOURS.closed;
  g.fillRect(x, y, cell, cell);
  if (!houses) return;
  g.fillStyle = COLOURS.house;
  const side = (cell - 3 * block) / 2;
  for (const dx of [block, 2 * block + side])
    for (const dy of [block, 2 * block + side]) g.fillRect(x + dx, y + dy, side, side);
}

/** A way out of the district: a green place with an arrow. @param {Brush} g @param {number} x @param {number} y */
function drawExit(g, x, y) {
  const middle = MAP.cell / 2;
  g.fillStyle = COLOURS.exit;
  g.fillRect(x + 3, y + 3, MAP.cell - 6, MAP.cell - 6);
  g.fillStyle = COLOURS.stripe;
  g.fillRect(x + middle - 12, y + middle - 3, 14, 6);
  g.beginPath();
  g.moveTo(x + middle, y + middle - 11);
  g.lineTo(x + middle + 13, y + middle);
  g.lineTo(x + middle, y + middle + 11);
  g.fill();
}

/** @param {Brush} g @param {number} x @param {number} y */
function drawBarrier(g, x, y) {
  const middle = MAP.cell / 2;
  g.fillStyle = COLOURS.chosen;
  for (const dx of [10, MAP.cell - 14]) g.fillRect(x + dx, y + middle - 10, 4, 24);
  for (let k = 0; k < 6; k++) {
    g.fillStyle = k % 2 ? COLOURS.stripe : COLOURS.barrier;
    g.fillRect(x + 5 + k * 6, y + middle - 8, 6, 12);
  }
}

/** The van on its way between two cells, with a light that turns round while it waits. @param {Brush} g @param {Roadblocks} board @param {number} now s */
function drawVan(g, board, now) {
  const { columns } = board.p;
  const at = (/** @type {number} */ cell) => ({ x: cell % columns, y: Math.floor(cell / columns) });
  const from = at(board.from),
    to = at(board.to);
  const middle = MAP.cell / 2;
  g.save();
  g.translate(
    (from.x + (to.x - from.x) * board.share) * MAP.cell + middle,
    (from.y + (to.y - from.y) * board.share) * MAP.cell + middle,
  );
  g.rotate(Math.atan2(to.y - from.y, to.x - from.x));
  g.fillStyle = COLOURS.chosen;
  g.fillRect(-17, -11, 34, 22);
  g.fillStyle = COLOURS.box;
  g.fillRect(-15, -9, 20, 18);
  g.fillStyle = COLOURS.van;
  g.fillRect(-11, -4, 12, 8);
  g.fillRect(6, -9, 9, 18);
  if (Math.sin(now * 8) > 0) {
    g.fillStyle = COLOURS.light;
    g.fillRect(15, -9, 4, 4);
    g.fillRect(15, 5, 4, 4);
  }
  g.restore();
}
