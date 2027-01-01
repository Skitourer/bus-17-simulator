// @ts-check
/** The air tanks of a bus on the screen (arcade mode, ADR 0027): the compressor, the pipes, the valves and the gauges. */

/** @typedef {import('./airTanks.js').AirTanks} AirTanks */
/** @typedef {CanvasRenderingContext2D} Brush */

const SIZE = { width: 384, height: 236 };
/** Left of the first tank, width of a tank and distance from one to the next; top and bottom of the tanks. */
const TANK = { left: 92, width: 56, apart: 100, top: 10, bottom: 130 };
/** Height of the valves, and of the lowest pipe; the others run above it. */
const VALVE = { y: 158, half: 15 };
const PIPES = { lowest: 222, apart: 16 };
const COMPRESSOR = { x: 34, top: 150 };
const COLOURS = {
  board: '#12202b',
  tank: '#233542',
  edge: '#5b7282',
  air: '#6db7e8',
  right: '#33a457',
  green: 'rgba(51, 164, 87, 0.45)',
  high: 'rgba(200, 60, 45, 0.5)',
  pipe: '#455a68',
  shut: '#c8452f',
  open: '#33c46a',
  chosen: '#ffffff',
  words: '#dfe7ec',
};

/** Middle of a tank. @param {number} k */
const middleOf = (k) => TANK.left + k * TANK.apart + TANK.width / 2;

/** @type {import('./boardView.js').Painter<AirTanks>} */
export const tanksPainter = {
  size: () => SIZE,

  // the whole column of a tank answers, as wide as a finger
  placeAt({ tanks }, x) {
    const column = Math.floor((x - TANK.left + (TANK.apart - TANK.width) / 2) / TANK.apart);
    return column >= 0 && column < tanks.length ? { column, row: 0 } : null;
  },

  paint(g, board, now) {
    g.fillStyle = COLOURS.board;
    g.fillRect(0, 0, SIZE.width, SIZE.height);
    board.tanks.forEach((_, k) => drawPipe(g, board, k, now));
    drawCompressor(g, now);
    board.tanks.forEach((tank, k) => {
      drawTank(g, board, k);
      drawValve(g, middleOf(k), tank.open);
    });
    g.strokeStyle = COLOURS.chosen;
    g.lineWidth = 3;
    const x = middleOf(board.cursor.column);
    g.strokeRect(x - 22, VALVE.y - 22, 44, 44);
  },
};

/** The pipe that feeds a tank, from its feeder; the air shows when it flows. @param {Brush} g @param {AirTanks} board @param {number} k @param {number} now s */
function drawPipe(g, { tanks, chain }, k, now) {
  const { feeder, open } = tanks[k];
  const y = PIPES.lowest - chain.indexOf(k) * PIPES.apart;
  const from = feeder < 0 ? COMPRESSOR.x : middleOf(feeder) + 20;
  const to = middleOf(k);
  g.beginPath();
  g.moveTo(from, feeder < 0 ? COMPRESSOR.top : TANK.bottom);
  g.lineTo(from, y);
  g.lineTo(to, y);
  g.lineTo(to, TANK.bottom);
  g.lineJoin = 'round';
  g.lineWidth = 9;
  g.strokeStyle = COLOURS.pipe;
  g.stroke();
  if (!open) return;
  g.save();
  g.lineWidth = 4;
  g.strokeStyle = COLOURS.air;
  g.setLineDash([9, 7]);
  g.lineDashOffset = -now * 40;
  g.stroke();
  g.restore();
}

/** @param {Brush} g @param {number} now s */
function drawCompressor(g, now) {
  const { x, top } = COMPRESSOR;
  g.fillStyle = COLOURS.edge;
  g.fillRect(x - 26, top - 52, 52, 56);
  g.fillStyle = COLOURS.tank;
  g.fillRect(x - 22, top - 48, 44, 48);
  // its fan turns
  g.strokeStyle = COLOURS.words;
  g.lineWidth = 4;
  for (let blade = 0; blade < 3; blade++) {
    const turn = now * 6 + (blade * 2 * Math.PI) / 3;
    g.beginPath();
    g.moveTo(x, top - 24);
    g.lineTo(x + Math.cos(turn) * 16, top - 24 + Math.sin(turn) * 16);
    g.stroke();
  }
}

/** A tank, its pressure and its green zone. @param {Brush} g @param {AirTanks} board @param {number} k */
function drawTank(g, board, k) {
  const tank = board.tanks[k];
  const { top, bottom, width } = TANK;
  const left = middleOf(k) - width / 2;
  const heightOf = (/** @type {number} */ level) =>
    bottom - 4 - (Math.min(level, board.p.most) / board.p.most) * (bottom - top - 8);
  g.fillStyle = COLOURS.edge;
  g.fillRect(left, top, width, bottom - top);
  g.fillStyle = COLOURS.tank;
  g.fillRect(left + 4, top + 4, width - 8, bottom - top - 8);
  const band = (/** @type {string} */ colour, /** @type {number} */ from, /** @type {number} */ to) => {
    g.fillStyle = colour;
    g.fillRect(left + 4, heightOf(to), width - 8, heightOf(from) - heightOf(to));
  };
  band(board.right(tank) ? COLOURS.right : COLOURS.air, 0, tank.level);
  band(COLOURS.high, board.p.most - board.p.warning, board.p.most);
  band(COLOURS.green, tank.green.from, tank.green.to);
  g.strokeStyle = COLOURS.open;
  g.lineWidth = 2;
  g.strokeRect(
    left + 3,
    heightOf(tank.green.to),
    width - 6,
    heightOf(tank.green.from) - heightOf(tank.green.to),
  );
  // the needle
  g.fillStyle = COLOURS.chosen;
  g.fillRect(left - 5, heightOf(tank.level) - 2, width + 10, 4);
}

/** A butterfly valve: along the pipe when open, across it when shut. @param {Brush} g @param {number} x @param {boolean} open */
function drawValve(g, x, open) {
  const { y, half } = VALVE;
  g.fillStyle = COLOURS.tank;
  g.beginPath();
  g.arc(x, y, half, 0, 2 * Math.PI);
  g.fill();
  g.fillStyle = open ? COLOURS.open : COLOURS.shut;
  if (open) g.fillRect(x - 4, y - half, 8, 2 * half);
  else g.fillRect(x - half, y - 4, 2 * half, 8);
}
