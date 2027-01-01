// @ts-check
/** The circuit of a tram on the screen (arcade mode, ADR 0027): its pieces of wire, the current and the piece chosen. */
import { endsOf } from './circuit.js';

/** @typedef {import('./circuit.js').Circuit} Circuit */
/** @typedef {import('./circuit.js').Side} Side */
/** @typedef {CanvasRenderingContext2D} Brush */

/** Side of a piece in the units of the drawing; the style sheet sets its size on the screen. */
const PIECE = { size: 48, half: 24 };
/** Middle of each side of a piece, clockwise from the top. */
const EDGES = [
  [PIECE.half, 0],
  [PIECE.size, PIECE.half],
  [PIECE.half, PIECE.size],
  [0, PIECE.half],
];
const COLOURS = {
  board: '#10241c',
  piece: '#1d3b30',
  stuck: '#4a3324',
  live: '#31502c',
  edge: '#0b1813',
  wire: '#b87333',
  rust: '#8c6a52',
  current: '#ffe14a',
  chosen: '#ffffff',
  shape: '#dfe7ec',
};

export class CircuitView {
  /** @param {HTMLCanvasElement} canvas @param {(column: number, row: number) => void} onPick a piece is clicked or tapped */
  constructor(canvas, onPick) {
    this.canvas = canvas;
    this.brush = /** @type {Brush} */ (canvas.getContext('2d'));
    /** the board drawn, for the clicks @type {Circuit | null} */
    this.circuit = null;
    canvas.onpointerdown = (e) => {
      e.preventDefault();
      const box = canvas.getBoundingClientRect();
      if (!this.circuit) return;
      const { columns, rows } = this.circuit.p;
      // a column at each end holds the pantograph and the motor
      const column = Math.floor(((e.clientX - box.left) / box.width) * (columns + 2)) - 1;
      const row = Math.floor(((e.clientY - box.top) / box.height) * rows);
      if (column >= 0 && column < columns && row >= 0 && row < rows) onPick(column, row);
    };
  }

  /** @param {Circuit} circuit @param {number} now s, for the current that flickers */
  draw(circuit, now) {
    this.circuit = circuit;
    const { columns, rows } = circuit.p;
    const { size } = PIECE;
    const scale = 2;
    const g = this.brush;
    if (this.canvas.width !== (columns + 2) * size * scale) {
      this.canvas.width = (columns + 2) * size * scale;
      this.canvas.height = rows * size * scale;
    }
    g.setTransform(scale, 0, 0, scale, 0, 0);
    g.clearRect(0, 0, (columns + 2) * size, rows * size);
    g.fillStyle = COLOURS.board;
    g.fillRect(size, 0, columns * size, rows * size);
    const at = (/** @type {number} */ column, /** @type {number} */ row, /** @type {() => void} */ paint) => {
      g.save();
      g.translate((column + 1) * size, row * size);
      paint();
      g.restore();
    };
    circuit.pieces.forEach((pieces, column) =>
      pieces.forEach((piece, row) => at(column, row, () => this.piece(piece, circuit.live(column, row)))),
    );
    at(-1, circuit.inRow, () => pantograph(g, circuit.wait, circuit.p.firstWait));
    at(columns, circuit.outRow, () => motor(g, circuit.done));
    circuit.lit.forEach(({ column, row, from, to }, k) => {
      const share = k === circuit.lit.length - 1 ? circuit.progress : 1;
      at(column, row, () => this.current(from, to, Math.min(1, share), now));
    });
    at(circuit.cursor.column, circuit.cursor.row, () => {
      g.strokeStyle = COLOURS.chosen;
      g.lineWidth = 3;
      g.strokeRect(2.5, 2.5, size - 5, size - 5);
    });
  }

  /** @param {import('./circuit.js').Piece} piece @param {boolean} live */
  piece(piece, live) {
    const g = this.brush;
    const { size } = PIECE;
    g.fillStyle = COLOURS.edge;
    g.fillRect(0, 0, size, size);
    g.fillStyle = piece.stuck ? COLOURS.stuck : live ? COLOURS.live : COLOURS.piece;
    g.fillRect(1.5, 1.5, size - 3, size - 3);
    wire(g, ...endsOf(piece), 1);
    strokes(g, [
      [COLOURS.edge, 14],
      [piece.stuck ? COLOURS.rust : COLOURS.wire, 9],
    ]);
    if (!piece.stuck) return;
    // four screws hold it
    g.fillStyle = COLOURS.rust;
    for (const x of [5, size - 9]) for (const y of [5, size - 9]) g.fillRect(x, y, 4, 4);
  }

  /** @param {Side} from @param {Side} to @param {number} share of the piece, 0 to 1 @param {number} now s */
  current(from, to, share, now) {
    wire(this.brush, from, to, share);
    strokes(this.brush, [[COLOURS.current, 6 + 1.5 * Math.sin(now * 30)]]);
  }
}

/** Path of a wire from one side to another, by the middle, up to a share of it. @param {Brush} g @param {Side} from @param {Side} to @param {number} share */
function wire(g, from, to, share) {
  const { half } = PIECE;
  const [ax, ay] = EDGES[from],
    [bx, by] = EDGES[to];
  const first = Math.min(1, share * 2),
    second = Math.max(0, share * 2 - 1);
  g.beginPath();
  g.moveTo(ax, ay);
  g.lineTo(ax + (half - ax) * first, ay + (half - ay) * first);
  if (second) g.lineTo(half + (bx - half) * second, half + (by - half) * second);
}

/** @param {Brush} g @param {[string, number][]} lines colour and width, the widest first */
function strokes(g, lines) {
  g.lineJoin = 'round';
  for (const [colour, width] of lines) {
    g.strokeStyle = colour;
    g.lineWidth = width;
    g.stroke();
  }
}

/** The pantograph that brings the current, with the time left before it comes. @param {Brush} g @param {number} wait s @param {number} most s */
function pantograph(g, wait, most) {
  const { size, half } = PIECE;
  g.strokeStyle = COLOURS.shape;
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(6, 8);
  g.lineTo(34, 8);
  g.moveTo(20, 8);
  g.lineTo(9, 20);
  g.lineTo(20, 32);
  g.lineTo(31, 20);
  g.closePath();
  g.stroke();
  g.strokeStyle = COLOURS.wire;
  g.lineWidth = 9;
  g.beginPath();
  g.moveTo(34, half);
  g.lineTo(size, half);
  g.stroke();
  g.fillStyle = '#3a444d';
  g.fillRect(4, 38, 34, 6);
  g.fillStyle = COLOURS.current;
  g.fillRect(4, 38, 34 * (1 - Math.max(0, Math.min(1, wait / most))), 6);
}

/** The motor the current must reach. @param {Brush} g @param {boolean} running */
function motor(g, running) {
  const { half } = PIECE;
  g.fillStyle = COLOURS.wire;
  g.fillRect(0, half - 4.5, 12, 9);
  g.fillStyle = running ? '#33a457' : COLOURS.shape;
  g.beginPath();
  g.arc(28, half, 17, 0, 2 * Math.PI);
  g.fill();
  g.fillStyle = COLOURS.edge;
  g.font = '800 20px sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('M', 28, half + 1);
}
