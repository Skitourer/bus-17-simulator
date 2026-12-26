// @ts-check
/**
 * The sprite sheet of the pedestrian of the player (#205): a small pixel-art person with a backpack, seen
 * from 8 sides, standing, walking and running. Every picture is computed from one jointed body, so that the
 * clothes and the steps match from every side; no image file. Pure but for `walkerSheet`.
 */
import { COLUMNS, FIRST, FRAMES, VIEWS } from './walkerMotion.js';

/** @typedef {import('./walkerMotion.js').Gait} Gait */
/** @typedef {[number, number, number]} Vector forward, left, up, in pixels of the sprite */
/** @typedef {{skin: string, hair: string, top: string, legs: string}} Clothes CSS colours "#rrggbb" */
/** @typedef {keyof Clothes | 'pack' | 'shoes' | 'eyes'} Paint */
/**
 * A rounded limb between two joints; `paint` may depend on the place on it, from the middle of the limb.
 * @typedef {{from: Vector, to: Vector, radius: number, paint: Paint | ((at: Vector) => Paint)}} Limb
 */

/** One picture, in pixels: the person is `BODY` high, its feet at the bottom centre. */
export const PICTURE = { width: 40, height: 52 };
/** Height of the standing person (px); the rest is the room for the hair and the strides. */
export const BODY = 48;

/** Heights of the hips and the shoulders, and lengths of the limbs (px). */
const BONES = { hip: 22, shoulder: 35, thigh: 10.5, shin: 9.5, upperArm: 7.5, forearm: 7 };
/**
 * How the body is drawn: seen `tilt` rad from above, as the camera stands, so that the foot in front shows
 * higher; `line`, shade of the dark line round the shapes; `gap`, depth between two neighbours that makes an
 * edge (px).
 */
const STYLE = { tilt: 0.32, line: 0.45, gap: 3.5 };
/** Light from the upper left of the picture, towards the viewer: right, up, away. */
const LIGHT = [-0.45, 0.75, -0.5];
/** Shades of a colour: in the shadow, plain, lit. */
const SHADES = [0.72, 1, 1.18];

/** Colours the clothes do not choose. */
const FIXED = { pack: '#d8892b', shoes: '#e8e4da', eyes: '#1c1820' };

/**
 * What tells the gaits apart: angles in rad, `lean` forward, `bend` of the knee standing and `lift` in the
 * swing, `flight` px off the ground between two steps, `sway` px over the foot that carries the body and
 * `twist` px of each shoulder against its leg.
 */
const GAITS = {
  idle: { stride: 0, bend: 0.04, lift: 0, arms: 0, elbow: 0.15, lean: 0, flight: 0, sway: 0, twist: 0 },
  walk: {
    stride: 0.44,
    bend: 0.1,
    lift: 0.85,
    arms: 0.5,
    elbow: 0.3,
    lean: 0.04,
    flight: 0,
    sway: 0.9,
    twist: 1.2,
  },
  run: {
    stride: 0.72,
    bend: 0.3,
    lift: 1.45,
    arms: 0.85,
    elbow: 1.45,
    lean: 0.2,
    flight: 2,
    sway: 0.9,
    twist: 1.6,
  },
};

/** From `joint`, `length` px along a limb hanging down, swung forward by `angle`. @param {Vector} joint @param {number} length @param {number} angle @returns {Vector} */
const hang = ([x, y, z], length, angle) => [x + Math.sin(angle) * length, y, z - Math.cos(angle) * length];

/**
 * The body at `phase` (0 to 1) of a gait, facing forward, its lowest foot on the ground.
 * @param {Gait} gait @param {number} phase @returns {Limb[]}
 */
export function body(gait, phase) {
  const g = GAITS[gait];
  const turn = phase * 2 * Math.PI;
  const breath = gait === 'idle' ? Math.sin(turn) * 0.5 : 0;
  /** A point of the trunk, `x` px forward and `z` px above the hips. @param {number} x @param {number} y @param {number} z @returns {Vector} */
  const trunk = (x, y, z) => [
    x * Math.cos(g.lean) + z * Math.sin(g.lean),
    y,
    BONES.hip + z * Math.cos(g.lean) - x * Math.sin(g.lean),
  ];
  const chest = BONES.shoulder - BONES.hip + breath;
  /** @type {Limb[]} */
  const limbs = [];
  for (const side of [1, -1]) {
    const swing = side * Math.sin(turn);
    // the knee bends while the foot comes forward
    const forward = Math.max(0, side * Math.cos(turn));
    const thigh = g.stride * swing + g.bend / 2;
    const shin = thigh - g.bend - g.lift * forward;
    const hip = trunk(0, side * 2.7, 0);
    const knee = hang(hip, BONES.thigh, thigh);
    const ankle = hang(knee, BONES.shin, shin);
    const foot = shin * 0.6;
    const heel = hang(ankle, -1, foot + Math.PI / 2);
    const toe = hang(ankle, 3.6, foot + Math.PI / 2);
    limbs.push(
      { from: hip, to: knee, radius: 2.7, paint: 'legs' },
      { from: knee, to: ankle, radius: 2.1, paint: 'legs' },
      { from: hang(heel, 0.6, foot), to: hang(toe, 0.4, foot), radius: 2.1, paint: 'shoes' },
    );
    // each arm goes with the opposite leg
    const upper = -g.arms * swing + g.lean / 2;
    const shoulder = trunk(-g.twist * swing, side * 6, chest - 0.5);
    const elbow = hang(shoulder, BONES.upperArm, upper);
    const hand = hang(elbow, BONES.forearm, upper + g.elbow);
    limbs.push(
      { from: shoulder, to: elbow, radius: 1.9, paint: 'top' },
      { from: elbow, to: hand, radius: 1.6, paint: 'top' },
      { from: hand, to: hand, radius: 1.8, paint: 'skin' },
      { from: trunk(0, side * 2.2, 2.5), to: trunk(0, side * 3, chest - 2), radius: 3.1, paint: torso },
      {
        from: trunk(-5, side * 1.8, 5),
        to: trunk(-4.6, side * 1.8, chest - 1.5),
        radius: 2.5,
        paint: 'pack',
      },
    );
  }
  limbs.push(
    { from: trunk(0, -2.2, 0.8), to: trunk(0, 2.2, 0.8), radius: 3, paint: 'legs' },
    { from: trunk(0, -4, chest - 0.8), to: trunk(0, 4, chest - 0.8), radius: 2.2, paint: 'top' },
    { from: trunk(0, 0, chest), to: trunk(0.5, 0, chest + 3), radius: 1.8, paint: 'skin' },
    { from: trunk(0.4, 0, chest + 6.8), to: trunk(0.4, 0, chest + 8), radius: 4.6, paint: head },
  );
  const lowest = Math.min(...limbs.map(({ from, to, radius }) => Math.min(from[2], to[2]) - radius));
  // whole pixels: the face and the clothes keep the same drawing from one picture to the next
  const rise = Math.round(g.flight * Math.abs(Math.sin(turn)) - lowest),
    sway = -Math.round(g.sway * Math.cos(turn));
  /** @param {Vector} joint @returns {Vector} */
  const moved = ([x, y, z]) => [x, y + sway, z + rise];
  return limbs.map((limb) => ({ ...limb, from: moved(limb.from), to: moved(limb.to) }));
}

/** The straps of the backpack on the front of the jacket. @param {Vector} at @returns {Paint} */
function torso([x, y]) {
  return x > 0.5 && Math.abs(y) < 0.75 ? 'pack' : 'top';
}

/** Hair on the top and the back, a face with two eyes in front. @param {Vector} at @returns {Paint} */
function head([x, y, z]) {
  if (z > 2.4 || x < (z < -2.5 ? -2.5 : 0.4)) return 'hair';
  return x > 2.5 && z > -1 && z < 0.9 && Math.abs(y) > 1 && Math.abs(y) < 2.2 ? 'eyes' : 'skin';
}

/** @param {string} css "#rrggbb" @param {number} shade @returns {number[]} */
function shaded(css, shade) {
  return [1, 3, 5].map((k) => Math.min(255, Math.round(parseInt(css.slice(k, k + 2), 16) * shade)));
}

/**
 * One picture of the sheet, RGBA from its top left corner.
 * @param {Gait} gait @param {number} phase 0 to 1 @param {number} view 0 to VIEWS - 1 @param {Clothes} clothes
 */
export function drawWalker(gait, phase, view, clothes) {
  const { width, height } = PICTURE;
  const turn = (view * 2 * Math.PI) / VIEWS;
  const c = Math.cos(turn),
    s = Math.sin(turn),
    ct = Math.cos(STYLE.tilt),
    st = Math.sin(STYLE.tilt);
  /** Body to picture: right, up, away from the viewer. @param {Vector} p @returns {Vector} */
  const project = ([x, y, z]) => {
    const away = x * c - y * s;
    return [-x * s - y * c, z * ct + away * st, away * ct - z * st];
  };
  /** The other way round, for a direction. @param {number} right @param {number} up @param {number} depth @returns {Vector} */
  const toBody = (right, up, depth) => {
    const away = up * st + depth * ct;
    return [-right * s + away * c, -right * c - away * s, up * ct - depth * st];
  };
  const depths = new Float32Array(width * height).fill(Infinity);
  /** @type {(number[] | null)[]} colour and its dark line, by pixel */
  const colours = new Array(width * height).fill(null);
  /** @type {(string | null)[]} */
  const paints = new Array(width * height).fill(null);
  const palette = { ...FIXED, ...clothes };
  // the foot behind, seen from above, must not go under the ground
  const bottom = height - 2;
  for (const { from, to, radius, paint } of body(gait, phase)) {
    const a = project(from),
      b = project(to);
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const flat = d[0] * d[0] + d[1] * d[1];
    const x0 = Math.max(0, Math.floor(Math.min(a[0], b[0]) - radius + width / 2)),
      x1 = Math.min(width - 1, Math.ceil(Math.max(a[0], b[0]) + radius + width / 2)),
      y0 = Math.max(0, Math.floor(bottom - Math.max(a[1], b[1]) - radius)),
      y1 = Math.min(height - 1, Math.ceil(bottom - Math.min(a[1], b[1]) + radius));
    for (let py = y0; py <= y1; py++)
      for (let px = x0; px <= x1; px++) {
        const right = px + 0.5 - width / 2,
          up = bottom - py - 0.5;
        const along = flat ? ((right - a[0]) * d[0] + (up - a[1]) * d[1]) / flat : 0;
        const t = Math.max(0, Math.min(1, along));
        const nx = right - a[0] - d[0] * t,
          ny = up - a[1] - d[1] * t;
        const inside = radius * radius - nx * nx - ny * ny;
        if (inside < 0) continue;
        const nz = -Math.sqrt(inside);
        const depth = a[2] + d[2] * t + nz;
        const k = py * width + px;
        if (depth >= depths[k]) continue;
        depths[k] = depth;
        const light = (nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2]) / radius;
        const name = typeof paint === 'string' ? paint : paint(toBody(nx, ny, nz));
        paints[k] = name;
        colours[k] = shaded(palette[name], SHADES[light < -0.1 ? 0 : light < 0.75 ? 1 : 2]);
      }
  }
  return outlined(depths, colours, paints, palette);
}

/**
 * The picture with a dark line round the person and where a limb passes in front of another.
 * @param {Float32Array} depths @param {(number[] | null)[]} colours @param {(string | null)[]} paints
 * @param {Record<string, string>} palette
 */
function outlined(depths, colours, paints, palette) {
  const { width, height } = PICTURE;
  const pixels = new Uint8ClampedArray(width * height * 4);
  colours.forEach((colour, k) => {
    if (!colour) return;
    const x = k % width;
    const neighbours = [
      x > 0 ? depths[k - 1] : Infinity,
      x < width - 1 ? depths[k + 1] : Infinity,
      k >= width ? depths[k - width] : Infinity,
      k + width < depths.length ? depths[k + width] : Infinity,
    ];
    const edge = neighbours.some((depth) => depth - depths[k] > STYLE.gap);
    const shown = edge ? shaded(palette[/** @type {string} */ (paints[k])], STYLE.line) : colour;
    pixels.set([...shown, 255], k * 4);
  });
  return pixels;
}

/**
 * The sprite sheet, a row per view and the pictures of the gaits side by side (`WalkerMotion.picture`).
 * @param {Clothes} clothes
 */
export function walkerSheet(clothes) {
  const { width, height } = PICTURE;
  const sheet = document.createElement('canvas');
  sheet.width = width * COLUMNS;
  sheet.height = height * VIEWS;
  const g = /** @type {CanvasRenderingContext2D} */ (sheet.getContext('2d'));
  for (let view = 0; view < VIEWS; view++)
    for (const gait of /** @type {Gait[]} */ (Object.keys(FRAMES)))
      for (let k = 0; k < FRAMES[gait]; k++) {
        const pixels = drawWalker(gait, k / FRAMES[gait], view, clothes);
        g.putImageData(new ImageData(pixels, width, height), (FIRST[gait] + k) * width, view * height);
      }
  return sheet;
}
