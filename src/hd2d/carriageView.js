// @ts-check
/** The passengers of a tram on the screen (arcade mode, ADR 0027): two rows of seats, their clothes and their luggage. */

/** @typedef {import('./carriage.js').Carriage} Carriage */
/** @typedef {import('./carriage.js').Passenger} Passenger */
/** @typedef {CanvasRenderingContext2D} Brush */

/** A seat; `aisle`, the space between the two rows. */
const SEAT = { width: 48, height: 84, top: 26, aisle: 14 };
const COLOURS = {
  wall: '#dfe5e8',
  floor: '#8d979e',
  seat: '#2f6d92',
  door: '#9fd0e6',
  frame: '#33464f',
  bar: '#e9c43a',
  chosen: '#ffffff',
  ring: '#14191e',
  asked: 'rgba(20, 25, 30, 0.62)',
  warning: '#e5453a',
};
const TOPS = { red: '#d8402f', yellow: '#f0c62c', blue: '#2f6fd0', green: '#3aa655', purple: '#8a4fb5' };
const SKINS = ['#f3c9a2', '#d9a06b', '#a8693f', '#7b4a2c'];
const HAIR = ['#2b1d14', '#6b4423', '#c9a04e', '#1b1a20', '#9a9a9a'];

/** @type {import('./boardView.js').Painter<Carriage>} */
export const carriagePainter = {
  size: ({ p }) => ({ width: p.columns * SEAT.width, height: SEAT.top + p.rows * SEAT.height + SEAT.aisle }),

  placeAt({ p }, x, y) {
    const column = Math.floor(x / SEAT.width),
      row = Math.floor((y - SEAT.top) / (SEAT.height + SEAT.aisle / 2));
    return column >= 0 && column < p.columns && row >= 0 && row < p.rows ? { column, row } : null;
  },

  paint(g, board, now) {
    const { width, height } = carriagePainter.size(board);
    g.save();
    // everybody is thrown forward
    if (board.braking) g.translate(4 + 2 * Math.sin(now * 40), 0);
    g.fillStyle = COLOURS.wall;
    g.fillRect(-8, 0, width + 16, height);
    g.fillStyle = COLOURS.floor;
    g.fillRect(-8, SEAT.top + SEAT.height - 6, width + 16, SEAT.aisle + 12);
    drawDoors(g, board, height);
    drawHandles(g, board, width, now);
    board.seats.forEach((seats, column) =>
      seats.forEach((one, row) => {
        g.save();
        g.translate(column * SEAT.width, rowTop(row));
        drawPassenger(g, one);
        g.restore();
      }),
    );
    const x = board.cursor.column * SEAT.width,
      y = rowTop(board.cursor.row);
    for (const [colour, line] of /** @type {[string, number][]} */ ([
      [COLOURS.ring, 6],
      [COLOURS.chosen, 3],
    ])) {
      g.strokeStyle = colour;
      g.lineWidth = line;
      g.strokeRect(x + 3, y + 3, SEAT.width - 6, SEAT.height - 6);
    }
    g.restore();
    if (!board.warned && !board.braking) return;
    g.strokeStyle = COLOURS.warning;
    g.lineWidth = 6;
    g.strokeRect(3, 3, width - 6, height - 6);
  },
};

/** @param {number} row */
const rowTop = (row) => SEAT.top + row * (SEAT.height + SEAT.aisle);

/** The doors, between two columns of seats near them. @param {Brush} g @param {Carriage} board @param {number} height */
function drawDoors(g, { seats, p }, height) {
  for (let column = 1; column < p.columns; column++) {
    if (seats[column][0].zone !== 'door' || seats[column - 1][0].zone !== 'door') continue;
    const x = column * SEAT.width;
    for (const y of [0, height - 12]) {
      g.fillStyle = COLOURS.frame;
      g.fillRect(x - 24, y, 48, 12);
      g.fillStyle = COLOURS.door;
      g.fillRect(x - 21, y + 3, 19, 6);
      g.fillRect(x + 2, y + 3, 19, 6);
    }
  }
}

/** The handles hang from their bar; they swing when the tram is about to brake. @param {Brush} g @param {Carriage} board @param {number} width @param {number} now s */
function drawHandles(g, board, width, now) {
  g.fillStyle = COLOURS.bar;
  g.fillRect(0, 13, width, 3);
  const swing = board.braking ? 0.9 : board.warned ? 0.6 * Math.sin(now * 14) : 0;
  g.strokeStyle = COLOURS.bar;
  g.lineWidth = 2;
  for (let x = SEAT.width; x < width; x += SEAT.width) {
    g.beginPath();
    g.moveTo(x, 14);
    g.lineTo(x + Math.sin(swing) * 12, 14 + Math.cos(swing) * 12);
    g.stroke();
  }
}

/** @param {Brush} g @param {Passenger} one in a seat `SEAT.width` wide */
function drawPassenger(g, { top, bag, look, asked }) {
  const middle = SEAT.width / 2;
  g.fillStyle = COLOURS.seat;
  g.fillRect(6, 10, SEAT.width - 12, SEAT.height - 18);
  // the body, then the head
  g.fillStyle = TOPS[top];
  g.fillRect(middle - 12, 40, 24, 26);
  g.fillRect(middle - 16, 43, 32, 15);
  g.fillStyle = SKINS[look % SKINS.length];
  g.fillRect(middle - 8, 20, 16, 18);
  g.fillRect(middle - 16, 58, 5, 5);
  g.fillRect(middle + 11, 58, 5, 5);
  g.fillStyle = HAIR[Math.floor(look / 7) % HAIR.length];
  g.fillRect(middle - 9, 15, 18, 8);
  if (look % 2) {
    g.fillRect(middle - 11, 17, 4, 18);
    g.fillRect(middle + 7, 17, 4, 18);
  }
  g.fillStyle = '#1c1820';
  g.fillRect(middle - 5, 27, 3, 3);
  g.fillRect(middle + 2, 27, 3, 3);
  LUGGAGE[bag](g);
  if (!asked) return;
  g.fillStyle = COLOURS.asked;
  g.fillRect(4, 8, SEAT.width - 8, SEAT.height - 14);
}

/** What a passenger carries, over the seat. @type {Record<import('./carriage.js').Luggage, (g: Brush) => void>} */
const LUGGAGE = {
  none: () => {},
  backpack(g) {
    g.fillStyle = '#7a3e1d';
    g.fillRect(28, 52, 17, 23);
    g.fillStyle = '#b8642f';
    g.fillRect(31, 62, 11, 10);
    g.fillRect(33, 48, 7, 4);
  },
  suitcase(g) {
    g.fillStyle = '#14191e';
    g.fillRect(31, 44, 3, 12);
    g.fillRect(41, 44, 3, 12);
    g.fillRect(31, 44, 13, 3);
    g.fillStyle = '#3f4a52';
    g.fillRect(28, 54, 18, 22);
    g.fillStyle = '#8fa0ab';
    for (const x of [32, 37, 42]) g.fillRect(x, 57, 2, 16);
  },
  umbrella(g) {
    g.fillStyle = '#14191e';
    g.fillRect(38, 40, 3, 36);
    g.fillStyle = '#e65fa0';
    g.fillRect(36, 46, 7, 22);
    g.fillRect(37, 68, 5, 4);
  },
  balloon(g) {
    g.fillStyle = '#14191e';
    g.fillRect(40, 20, 1, 40);
    g.fillStyle = '#ff7a1a';
    g.beginPath();
    g.ellipse(40, 13, 8, 10, 0, 0, 2 * Math.PI);
    g.fill();
  },
};
