// @ts-check
/**
 * The portrait of a driver of the career (ADR 0026): pixel art from the look the player chose, cut a little
 * under the shoulders, with the sign of the rank: a badge, then one to four stripes, and the cap of the last
 * rank. Computed, no image file. Pure: `drawPortrait` puts the pixels on a canvas.
 */

/** @typedef {import('../common/look.js').Look} Look */
/** @typedef {[number, number, number]} Colour */
/** Whether a point is in a shape: x from the middle of the portrait, y from its top (px). @typedef {(x: number, y: number) => boolean} Shape */
/** @typedef {{edge?: boolean, shade?: boolean}} Finish dark line round the shape; light from the upper left */

/** Side of the portrait (px). */
export const PORTRAIT = { size: 64 };
/** Shades: the dark line, the side away from the light, the side towards it. */
const TONES = { edge: 0.48, dark: 0.82, lit: 1.1 };
const COLOURS = {
  eyes: '#1c1820',
  glint: '#ffffff',
  lips: '#b4483f',
  silver: '#d5dae0',
  gold: '#f0c040',
  epaulette: '#161c2c',
  cap: '#1d2740',
  peak: '#10141f',
  badge: '#f2f2f2',
  badgeLine: '#33a457',
};

/** @param {string} colour "#rrggbb" @param {number} [tone] @returns {Colour} */
function rgb(colour, tone = 1) {
  const [r, g, b] = [1, 3, 5].map((k) =>
    Math.min(255, Math.round(parseInt(colour.slice(k, k + 2), 16) * tone)),
  );
  return [r, g, b];
}

/** The pixels of a portrait, painted shape over shape. */
class Canvas {
  constructor() {
    this.pixels = new Uint8ClampedArray(PORTRAIT.size * PORTRAIT.size * 4);
  }

  /** @param {number} column @param {number} row @param {Colour} colour */
  dot(column, row, colour) {
    this.pixels.set([...colour, 255], (row * PORTRAIT.size + column) * 4);
  }

  /** @param {Shape} shape @param {string} colour @param {Finish & {tone?: number}} [finish] */
  layer(shape, colour, { edge = true, shade = true, tone = 1 } = {}) {
    const { size } = PORTRAIT;
    const on = (/** @type {number} */ x, /** @type {number} */ y) =>
      x >= 0 && y >= 0 && x < size && shape(x + 0.5 - size / 2, y + 0.5);
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        if (!on(x, y)) continue;
        // the shapes go on under the portrait: no line nor shadow along its cut
        const below = (/** @type {number} */ d) => y + d >= size || on(x, y + d);
        let light = 1;
        if (edge && !(on(x - 1, y) && on(x + 1, y) && on(x, y - 1) && below(1))) light = TONES.edge;
        else if (shade && !(on(x + 4, y) && below(3))) light = TONES.dark;
        else if (shade && !(on(x - 3, y) && on(x, y - 3))) light = TONES.lit;
        this.dot(x, y, rgb(colour, tone * light));
      }
  }
}

const FLAT = { edge: false, shade: false };
const NO_EDGE = { edge: false };

/** @param {number} x0 @param {number} x1 @param {number} y0 @param {number} y1 @returns {Shape} */
const box = (x0, x1, y0, y1) => (x, y) => x > x0 && x < x1 && y > y0 && y < y1;
/** A rounded shape round (cx, cy): 2 for an ellipse, more for a squarer one. @param {number} cx @param {number} cy @param {number} rx @param {number} ry @param {number} [power] @returns {Shape} */
const round =
  (cx, cy, rx, ry, power = 2) =>
  (x, y) =>
    Math.abs((x - cx) / rx) ** power + Math.abs((y - cy) / ry) ** power < 1;
/** Both sides of the portrait. @param {Shape} shape of the side where x is positive @returns {Shape} */
const both = (shape) => (x, y) => shape(Math.abs(x), y);

/** The build of each sex: half-width of the face, how fast it narrows to the chin, half-width of the shoulders. */
const BUILD = {
  female: { face: 10, chin: 0.42, shoulders: 22 },
  male: { face: 11, chin: 0.3, shoulders: 25 },
};

/** Hair behind the head, painted first. @type {Partial<Record<Look['hair'], Shape>>} */
const HAIR_BEHIND = {
  long: (x, y) =>
    round(0, 24, 14.5, 16, 2.3)(x, y) || (y > 22 && y < 51 && Math.abs(x) < 14.5 - Math.max(0, y - 46) * 0.7),
  bob: (x, y) => round(0, 24, 14.5, 16, 2.3)(x, y) || (y > 22 && y < 38 && Math.abs(x) < 14.5),
  afro: round(0, 19, 17.5, 16),
  bun: round(0, 7, 5.5, 5),
};
/** Hair over the forehead and the temples, painted last. @type {Record<Look['hair'], Shape>} */
const HAIR_IN_FRONT = {
  short: (x, y) =>
    round(0, 24, 12.8, 15.5, 2.3)(x, y) && (y < (x > 2 ? 19 : 17.5) || (Math.abs(x) > 10.3 && y < 25)),
  buzz: (x, y) =>
    round(0, 24.5, 11.8, 13.8, 2.3)(x, y) && (y < 15.5 + Math.abs(x) * 0.1 || (Math.abs(x) > 10 && y < 23)),
  quiff: (x, y) =>
    (round(1, 12, 11.8, 7.5, 2.3)(x, y) && y < 17) ||
    (Math.abs(x) > 10.2 && Math.abs(x) < 12.6 && y > 12 && y < 24),
  bald: both(box(10.2, 12.6, 20, 28)),
  bob: (x, y) => (round(0, 24, 14, 15.8, 2.3)(x, y) && y < 20) || both(box(10.4, 14.4, 16, 36))(x, y),
  long: (x, y) =>
    (round(0, 24, 14, 15.8, 2.3)(x, y) && y < 15 + Math.abs(x + 4) * 0.55) ||
    both(box(10.4, 14.4, 16, 44))(x, y),
  bun: (x, y) => round(0, 24, 12.4, 15.2, 2.3)(x, y) && y < 13.5 + Math.abs(x) * 0.55,
  afro: (x, y) => round(0, 19, 16.8, 15.4)(x, y) && y < 16 + Math.abs(x) * 0.25,
};

/** @param {Look} look @returns {Shape} */
function faceOf(look) {
  const { face, chin } = BUILD[look.sex];
  return (x, y) =>
    y < 27
      ? round(0, 25, face + 0.5, 13, 2.3)(x, y)
      : y < 41 && Math.abs(x) < face + 0.5 - Math.max(0, y - 31) ** 1.5 * chin;
}

/** The neck, the jacket, the shirt and the tie. @param {Canvas} canvas @param {Look} look */
function drawClothes(canvas, look) {
  const { shoulders } = BUILD[look.sex];
  canvas.layer(box(-5, 5, 34, 50), look.skin, { tone: 0.86 });
  canvas.layer((x, y) => y > 45 && Math.abs(x) < Math.min(shoulders, 9 + (y - 45) * 4.2), look.suit);
  /** half-width of the jacket opening */
  const opening = (/** @type {number} */ y) => Math.max(0, (66 - y) * 0.46);
  canvas.layer((x, y) => y > 46.5 && Math.abs(x) < opening(y), look.shirt, NO_EDGE);
  for (const side of [-1, 1]) {
    // lapel, then collar
    canvas.layer((x, y) => y > 47 && y < 63 && Math.abs(x * side - opening(y) - 2) < 2.1, look.suit, {
      tone: 1.28,
    });
    canvas.layer(
      (x, y) => y > 43.5 && y < 51 && x * side > 1 && x * side < 8.6 - (y - 44) * 0.55,
      look.shirt,
    );
  }
  canvas.layer(box(-3.2, 3.2, 43, 46), look.skin, { ...FLAT, tone: 0.8 });
  if (look.tie === 'none') return;
  canvas.layer((x, y) => y > 46 && y < 50.5 && Math.abs(x) < 3.4 - (y - 46) * 0.35, look.tie);
  canvas.layer((x, y) => y >= 50 && Math.abs(x) < 2 + (y - 50) * 0.13, look.tie);
}

/** @param {Canvas} canvas @param {Look} look @param {Shape} face */
function drawBeard(canvas, look, face) {
  const mouth = (/** @type {number} */ x, /** @type {number} */ y) => Math.abs(x) < 3 && y > 34.5 && y < 36.6;
  /** @type {Shape} */
  const jaw = (x, y) =>
    face(x, y) && y > 30 && (Math.abs(x) > 7.2 - (y - 30) * 0.2 || y > 33.2) && !mouth(x, y);
  /** @type {Shape} */
  const moustache = (x, y) => y > 32.8 && y < 34.8 && Math.abs(x) < 4.8;
  /** @type {Shape} */
  const chin = (x, y) => face(x, y) && y > 33 && Math.abs(x) < 4.6 && !mouth(x, y);
  if (look.beard === 'stubble') canvas.layer(jaw, look.skin, { ...FLAT, tone: 0.78 });
  if (look.beard === 'full') canvas.layer(jaw, look.hairColour, NO_EDGE);
  if (look.beard === 'goatee') canvas.layer(chin, look.hairColour, NO_EDGE);
  if (look.beard === 'goatee' || look.beard === 'moustache')
    canvas.layer(moustache, look.hairColour, NO_EDGE);
}

/** Eyebrows, eyes, nose and mouth, pixel by pixel. @param {Canvas} canvas @param {Look} look */
function drawFeatures(canvas, look) {
  const brow = rgb(look.hairColour, 0.7),
    eyes = rgb(COLOURS.eyes),
    line = (/** @type {number} */ tone) => rgb(look.skin, tone);
  for (const column of [26, 27, 28, 35, 36, 37]) canvas.dot(column, 23, brow);
  for (const column of [27, 28, 35, 36]) for (const row of [26, 27, 28]) canvas.dot(column, row, eyes);
  for (const column of [27, 35]) canvas.dot(column, 26, rgb(COLOURS.glint));
  if (look.sex === 'female') for (const column of [26, 27, 36, 37]) canvas.dot(column, 25, eyes);
  for (const [column, row] of [
    [32, 30],
    [33, 31],
    [32, 31],
  ])
    canvas.dot(column, row, line(0.74));
  const lips = look.sex === 'female' ? rgb(COLOURS.lips) : line(0.52);
  for (let column = 29; column < 35; column++) canvas.dot(column, 35, lips);
  for (const column of [28, 35]) canvas.dot(column, 34, line(0.6));
}

/**
 * The sign of the rank: a badge for the first, then one silver stripe and two to four gold ones on the
 * shoulders, and a tie clip from the third stripe on.
 * @param {Canvas} canvas @param {Look} look @param {number} rank 0 for the first
 */
function drawRank(canvas, look, rank) {
  if (!rank) {
    canvas.layer(box(11, 19, 56, 60), COLOURS.badge);
    for (let column = 45; column < 49; column++) canvas.dot(column, 57, rgb(COLOURS.badgeLine));
    return;
  }
  const { shoulders } = BUILD[look.sex];
  const slope = (/** @type {number} */ x) => (x - 10) * 0.22;
  canvas.layer(
    both((x, y) => x > 10 && x < shoulders - 1 && y > 47 + slope(x) && y < 51.5 + slope(x)),
    COLOURS.epaulette,
  );
  for (let k = 0; k < rank; k++) {
    const at = shoulders - 3 - k * 3;
    canvas.layer(
      both((x, y) => x > at - 1 && x < at + 1 && y > 48 + slope(x) && y < 50.8 + slope(x)),
      rank > 1 ? COLOURS.gold : COLOURS.silver,
      FLAT,
    );
  }
  if (rank >= 3 && look.tie !== 'none')
    for (let column = 30; column < 35; column++) canvas.dot(column, 57, rgb(COLOURS.gold));
}

/** @param {Canvas} canvas */
function drawCap(canvas) {
  canvas.layer(round(0, 9, 18, 7.5, 2.3), COLOURS.cap);
  canvas.layer(box(-13.4, 13.4, 12, 17), COLOURS.gold);
  canvas.layer((x, y) => y >= 16 && y < 20.5 - Math.abs(x) * 0.14 && Math.abs(x) < 12.5, COLOURS.peak);
  canvas.layer(round(0, 9.5, 3, 2.8), COLOURS.gold);
}

/** Whether a driver wears the cap of the last rank. @param {Look} look @param {number} rank */
export const wearsCap = (look, rank) => rank >= 4 && look.cap === 'on';

/**
 * The portrait, RGBA, transparent around the driver.
 * @param {Look} look @param {number} rank 0 for the first to 4 for the last @returns {Uint8ClampedArray<ArrayBuffer>}
 */
export function portraitPixels(look, rank) {
  const canvas = new Canvas();
  const cap = wearsCap(look, rank);
  const behind = HAIR_BEHIND[look.hair];
  // the bun and the top of an afro do not go through the cap
  if (behind) canvas.layer((x, y) => behind(x, y) && (!cap || y > 14), look.hairColour);
  drawClothes(canvas, look);
  const face = faceOf(look);
  canvas.layer(both(round(BUILD[look.sex].face + 0.6, 28, 2.3, 3.4)), look.skin);
  canvas.layer(face, look.skin);
  drawBeard(canvas, look, face);
  drawFeatures(canvas, look);
  const front = HAIR_IN_FRONT[look.hair];
  canvas.layer((x, y) => front(x, y) && (!cap || y > 14), look.hairColour, {
    edge: look.hair !== 'buzz',
  });
  drawRank(canvas, look, rank);
  if (cap) drawCap(canvas);
  return canvas.pixels;
}

/** @param {HTMLCanvasElement} canvas @param {Look} look @param {number} rank */
export function drawPortrait(canvas, look, rank) {
  canvas.width = canvas.height = PORTRAIT.size;
  canvas
    .getContext('2d')
    ?.putImageData(new ImageData(portraitPixels(look, rank), PORTRAIT.size, PORTRAIT.size), 0, 0);
}
