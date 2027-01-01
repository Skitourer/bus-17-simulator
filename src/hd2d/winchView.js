// @ts-check
/** The winch of the cable car on the screen (arcade mode, ADR 0027): its gears, then the gauge of its cable, and the marmot. */
import { drawMarmot } from './marmot.js';
import { RADII } from './winch.js';

/** @typedef {import('./winch.js').Winch} Winch */
/** @typedef {import('./winch.js').Gear} Gear */
/** @typedef {CanvasRenderingContext2D} Brush */

/** Pixels for a unit of the board, height of the tray of gears under it, and speed of the teeth (units/s). */
const LOOK = { unit: 11, tray: 46, speed: 3 };
const COLOURS = {
  board: '#12202b',
  tray: '#0c161e',
  peg: '#8fa3b0',
  hole: '#2b3f4d',
  still: '#6d7f8b',
  turning: '#4fb07a',
  jammed: '#d2523f',
  motor: '#e0a03a',
  wheel: '#c8b68a',
  hub: '#12202b',
  chosen: '#ffffff',
  words: '#dfe7ec',
  arrow: '#ffd02e',
  cable: '#c9ced2',
  tower: '#455a68',
  green: '#33a457',
  red: '#c8452f',
  low: '#31495a',
};

/** @type {import('./boardView.js').Painter<Winch>} */
export const winchPainter = {
  size: ({ size }) => ({ width: size.width * LOOK.unit, height: size.height * LOOK.unit + LOOK.tray }),

  placeAt(winch, x, y) {
    // anywhere pulls the cable
    if (winch.kind === 'tension') return { column: 0, row: 0 };
    const distances = winch.pegs.map((peg) => Math.hypot(peg.x - x / LOOK.unit, peg.y - y / LOOK.unit));
    const column = distances.indexOf(Math.min(...distances));
    return distances[column] < 3 ? { column, row: 0 } : null;
  },

  paint(g, winch, now) {
    const { width, height } = winchPainter.size(winch);
    g.fillStyle = COLOURS.board;
    g.fillRect(0, 0, width, height);
    if (winch.kind === 'gears') drawGears(g, winch, now);
    else drawCable(g, winch, now);
  },
};

/** @param {Brush} g @param {Winch} winch @param {number} now s */
function drawGears(g, winch, now) {
  const { turns, wheel, jammed } = winch.turning();
  const shake = jammed ? Math.sin(now * 60) * 0.04 : 0;
  const angle = (/** @type {number} */ turn, /** @type {number} */ radius) =>
    jammed ? shake : (turn * now * LOOK.speed) / radius;
  const colour = (/** @type {number} */ turn) =>
    !turn ? COLOURS.still : jammed ? COLOURS.jammed : COLOURS.turning;
  winch.pegs.forEach(({ x, y }, k) => {
    const gear = winch.gearAt(k);
    if (gear) return gearShape(g, gear, angle(turns[k], gear.radius), colour(turns[k]));
    disc(g, x, y, 0.75, COLOURS.hole);
    disc(g, x, y, 0.4, COLOURS.peg);
  });
  gearShape(g, winch.motor, angle(winch.motorTurn, winch.motor.radius), COLOURS.motor);
  const well = wheel === winch.wanted && !jammed;
  gearShape(
    g,
    winch.wheel,
    angle(wheel, winch.wheel.radius),
    well ? COLOURS.turning : wheel ? COLOURS.jammed : COLOURS.wheel,
  );
  turnArrow(g, winch.motor, winch.motorTurn, COLOURS.hub);
  turnArrow(g, winch.wheel, winch.wanted, well ? COLOURS.chosen : COLOURS.hub);
  const { x, y } = winch.pegs[winch.cursor];
  const around = Math.max(1.8, winch.sizes[winch.cursor] + 0.6) * LOOK.unit;
  g.strokeStyle = COLOURS.chosen;
  g.lineWidth = 3;
  g.strokeRect(x * LOOK.unit - around, y * LOOK.unit - around, 2 * around, 2 * around);
  drawTray(g, winch);
}

/** The gears not used yet. @param {Brush} g @param {Winch} winch */
function drawTray(g, winch) {
  const { width, height } = winchPainter.size(winch);
  const top = height - LOOK.tray;
  g.fillStyle = COLOURS.tray;
  g.fillRect(0, top, width, LOOK.tray);
  g.fillStyle = COLOURS.words;
  g.font = 'bold 20px sans-serif';
  g.textBaseline = 'middle';
  RADII.forEach((radius, k) => {
    const left = winch.left(radius);
    const x = 40 + k * 104;
    g.globalAlpha = left ? 1 : 0.3;
    g.save();
    g.translate(x, top + LOOK.tray / 2);
    // as large as the tray allows, in the same proportions
    g.scale(0.44, 0.44);
    gearShape(g, { x: 0, y: 0, radius }, 0, COLOURS.still);
    g.restore();
    g.fillStyle = COLOURS.words;
    g.fillText(`× ${left}`, x + 28, top + LOOK.tray / 2 + 1);
    g.globalAlpha = 1;
  });
  drawMarmot(g, width - 50, height - 7, 2, 'cable');
}

/** @param {Brush} g @param {number} x units @param {number} y units @param {number} radius units @param {string} colour */
function disc(g, x, y, radius, colour) {
  g.fillStyle = colour;
  g.beginPath();
  g.arc(x * LOOK.unit, y * LOOK.unit, radius * LOOK.unit, 0, 2 * Math.PI);
  g.fill();
}

/** A gear with its teeth and its holes. @param {Brush} g @param {Gear} gear @param {number} angle rad @param {string} colour */
function gearShape(g, { x, y, radius }, angle, colour) {
  const teeth = radius * 5;
  g.save();
  g.translate(x * LOOK.unit, y * LOOK.unit);
  g.rotate(angle);
  g.fillStyle = colour;
  g.beginPath();
  for (let k = 0; k < teeth; k++) {
    const at = (/** @type {number} */ share) => ((k + share) / teeth) * 2 * Math.PI;
    for (const [share, far] of [
      [0, -0.28],
      [0.25, 0.22],
      [0.5, 0.22],
      [0.75, -0.28],
    ]) {
      const r = (radius + far) * LOOK.unit;
      g.lineTo(Math.cos(at(share)) * r, Math.sin(at(share)) * r);
    }
  }
  g.closePath();
  g.fill();
  g.fillStyle = COLOURS.hub;
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * 2 * Math.PI;
    g.beginPath();
    g.arc(
      Math.cos(a) * radius * 0.55 * LOOK.unit,
      Math.sin(a) * radius * 0.55 * LOOK.unit,
      radius * 0.17 * LOOK.unit,
      0,
      7,
    );
    g.fill();
  }
  g.beginPath();
  g.arc(0, 0, 0.45 * LOOK.unit, 0, 7);
  g.fill();
  g.restore();
}

/** The way a gear must turn. @param {Brush} g @param {Gear} gear @param {number} turn 1 clockwise @param {string} colour */
function turnArrow(g, { x, y, radius }, turn, colour) {
  const r = (radius + 1.1) * LOOK.unit;
  const [from, to] = turn > 0 ? [-2.5, -0.9] : [-0.64, -2.24];
  g.save();
  g.translate(x * LOOK.unit, y * LOOK.unit);
  for (const [line, paint] of /** @type {[number, string][]} */ ([
    [8, colour],
    [4, COLOURS.arrow],
  ])) {
    g.strokeStyle = g.fillStyle = paint;
    g.lineWidth = line;
    g.beginPath();
    g.arc(0, 0, r, from, to, turn < 0);
    g.stroke();
    g.save();
    g.translate(Math.cos(to) * r, Math.sin(to) * r);
    g.rotate(to + (turn * Math.PI) / 2);
    const head = line + 4;
    g.beginPath();
    g.moveTo(head + 2, 0);
    g.lineTo(-2, -head);
    g.lineTo(-2, head);
    g.fill();
    g.restore();
  }
  g.restore();
}

/** The cabin that rises as the cable is held tight, and the gauge of its tension. @param {Brush} g @param {Winch} winch @param {number} now s */
function drawCable(g, winch, now) {
  const { width, height } = winchPainter.size(winch);
  const share = Math.min(1, winch.held / winch.p.holdTime);
  const slack = 46 * (1 - Math.min(1, winch.tension));
  const [left, right] = [
    { x: 24, y: height - 96 },
    { x: width - 24, y: 42 },
  ];
  const wave = Math.sin(now * 7) * 3 * (1 - winch.tension);
  const middle = { x: width / 2, y: (left.y + right.y) / 2 + slack * 2 + wave };
  g.fillStyle = COLOURS.tower;
  g.fillRect(left.x - 9, left.y - 6, 18, 60);
  g.fillRect(right.x - 9, right.y - 6, 18, height - right.y - 76);
  g.strokeStyle = winch.tension > winch.p.greenTo ? COLOURS.red : COLOURS.cable;
  g.lineWidth = 4;
  g.beginPath();
  g.moveTo(left.x, left.y);
  g.quadraticCurveTo(middle.x, middle.y, right.x, right.y);
  g.stroke();
  const t = 0.12 + 0.7 * share;
  const along = (/** @type {'x' | 'y'} */ axis) =>
    (1 - t) ** 2 * left[axis] + 2 * t * (1 - t) * middle[axis] + t ** 2 * right[axis];
  const [x, y] = [along('x'), along('y')];
  g.fillStyle = COLOURS.red;
  g.fillRect(x - 2, y, 4, 16);
  disc(g, x / LOOK.unit, (y + 36) / LOOK.unit, 2, '#cdbca2');
  g.fillStyle = COLOURS.low;
  g.fillRect(x - 18, y + 26, 36, 14);
  drawMarmot(g, x - 16, y + 44, 1, 'cable');
  drawGauge(g, winch, { x: 20, y: height - 40, width: width - 40, height: 26 });
}

/** @param {Brush} g @param {Winch} winch @param {{x: number, y: number, width: number, height: number}} box */
function drawGauge(g, { tension, green, p }, { x, y, width, height }) {
  const at = (/** @type {number} */ share) => x + share * width;
  for (const [from, to, colour] of /** @type {[number, number, string][]} */ ([
    [0, p.greenFrom, COLOURS.low],
    [p.greenFrom, p.greenTo, COLOURS.green],
    [p.greenTo, 1, COLOURS.red],
  ])) {
    g.fillStyle = colour;
    g.fillRect(at(from), y, at(to) - at(from), height);
  }
  g.fillStyle = COLOURS.chosen;
  const needle = at(Math.min(1, tension));
  g.fillRect(needle - 3, y - 7, 6, height + 14);
  g.strokeStyle = green ? COLOURS.chosen : COLOURS.hole;
  g.lineWidth = 2;
  g.strokeRect(x, y, width, height);
}
