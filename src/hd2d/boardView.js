// @ts-check
/** The board of a job of the arcade mode on the screen (ADR 0027): one canvas, drawn by the painter of each kind of job. */
import { circuitPainter } from './circuitView.js';
import { tanksPainter } from './airTanksView.js';
import { bagPainter } from './bagView.js';
import { carriagePainter } from './carriageView.js';
import { roadblocksPainter } from './roadblocksView.js';
import { winchPainter } from './winchView.js';

/** @typedef {import('./mission.js').Board} Board */
/**
 * How a kind of board is drawn, in units of its own; the style sheet sets its size on the screen.
 * @template {Board} B
 * @typedef {object} Painter
 * @property {(board: B) => {width: number, height: number}} size
 * @property {(board: B, x: number, y: number) => {column: number, row: number} | null} placeAt the piece at a point
 * @property {(g: CanvasRenderingContext2D, board: B, now: number) => void} paint `now` in s, for what moves by itself
 */

/** @type {Record<Board['kind'], Painter<any>>} */
const PAINTERS = {
  circuit: circuitPainter,
  tanks: tanksPainter,
  bag: bagPainter,
  carriage: carriagePainter,
  roadblocks: roadblocksPainter,
  // the two parts of the winch
  gears: winchPainter,
  tension: winchPainter,
};
/** Pixels of the canvas for a unit of the drawing: sharp on a phone too. */
const SHARP = { scale: 2 };

export class BoardView {
  /** @param {HTMLCanvasElement} canvas @param {(column: number, row: number) => void} onPick a piece is clicked or tapped */
  constructor(canvas, onPick) {
    this.canvas = canvas;
    this.brush = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
    /** the board drawn, for the clicks @type {Board | null} */
    this.board = null;
    canvas.onpointerdown = (e) => {
      e.preventDefault();
      if (!this.board) return;
      const painter = PAINTERS[this.board.kind];
      const box = canvas.getBoundingClientRect();
      const { width, height } = painter.size(this.board);
      const x = ((e.clientX - box.left) / box.width) * width,
        y = ((e.clientY - box.top) / box.height) * height;
      const at = painter.placeAt(this.board, x, y);
      if (at) onPick(at.column, at.row);
    };
  }

  /** @param {Board} board @param {number} now s */
  draw(board, now) {
    this.board = board;
    const painter = PAINTERS[board.kind];
    const { width, height } = painter.size(board);
    const { canvas, brush } = this;
    const { scale } = SHARP;
    if (canvas.width !== width * scale || canvas.height !== height * scale) {
      canvas.width = width * scale;
      canvas.height = height * scale;
    }
    brush.setTransform(scale, 0, 0, scale, 0, 0);
    brush.clearRect(0, 0, width, height);
    painter.paint(brush, board, now);
  }
}
