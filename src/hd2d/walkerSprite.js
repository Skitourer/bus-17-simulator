// @ts-check
/**
 * The pixel-art people (#205): the pedestrian of the player and everybody else, seen from 8 sides, standing,
 * walking, running and seated. Every picture is computed from one jointed body, so that the clothes and the
 * steps match from every side; no image file. `bikeSprite.js` draws the cyclists the same way. Pure: the sheets
 * are made in `people.js`.
 */
import { VIEWS } from './walkerMotion.js';

/** @typedef {import('./walkerMotion.js').Gait | 'sit'} Pose */
/**
 * What changes the outline of a person; `suit`, a jacket open on a shirt and a tie, `braid` on its shoulders;
 * `hair`, a cut other than short or long
 * @typedef {{pack?: boolean, longHair?: boolean, suit?: boolean, braid?: boolean, cap?: boolean,
 *   beard?: boolean, hair?: 'bald' | 'bob' | 'bun' | 'afro'}} Outfit
 */
/** @typedef {[number, number, number]} Vector forward, left, up, in pixels of the sprite */
/** @typedef {{skin: string, hair: string, top: string, legs: string}} Clothes CSS colours "#rrggbb" */
/** @typedef {'helmet' | 'tyre' | 'rim' | 'spoke' | 'metal' | 'black' | 'frame' | 'guard' | 'box' | 'child' | 'lamp' | 'rearLamp'} BikePaint see `bikeSprite.js` */
/** @typedef {'pack' | 'shoes' | 'eyes' | 'shirt' | 'tie' | 'braid' | 'cap' | BikePaint} FixedPaint those the clothes may leave out */
/** @typedef {keyof Clothes | FixedPaint} Paint */
/**
 * A rounded limb between two joints; `paint` may depend on the place on it, from the middle of the limb;
 * `thin`, without the dark line round it, which would hide the tubes of a bike.
 * @typedef {{from: Vector, to: Vector, radius: number, paint: Paint | ((at: Vector) => Paint), thin?: boolean}} Limb
 */
/**
 * Size of a picture (px); `foot`, how far the middle of the feet or of the wheels is above its bottom.
 * @typedef {{width: number, height: number, foot: number}} Frame
 */

/** One picture, in pixels: the person is `BODY` high, its feet at the bottom centre. */
export const PICTURE = { width: 40, height: 52, foot: 2 };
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
const FIXED = {
  pack: '#d8892b',
  shoes: '#e8e4da',
  eyes: '#1c1820',
  shirt: '#ffffff',
  tie: '#c0303a',
  braid: '#e8b93a',
  cap: '#1d2740',
  helmet: '#f2f2f2',
  tyre: '#1b1c20',
  rim: '#b9bec6',
  spoke: '#7d828b',
  metal: '#c3c8d0',
  black: '#26282e',
  frame: '#f7c600',
  guard: '#26282e',
  box: '#8a5a34',
  child: '#33a457',
  lamp: '#fff4c8',
  rearLamp: '#e02626',
};

/** Standing still; the other poses change some of these. */
const STANDING = {
  /** angle of the thighs and of the arms forward (rad) */
  raise: 0,
  reach: 0,
  /** swing of the legs and of the arms (rad) */
  stride: 0,
  arms: 0,
  /** bend of the knees, more of it while the foot comes forward, and bend of the elbows (rad) */
  bend: 0.04,
  lift: 0,
  elbow: 0.15,
  /** the trunk forward (rad) */
  lean: 0,
  /** off the ground between two steps (px) */
  flight: 0,
  /** over the foot that carries the body, and each shoulder against its leg (px) */
  sway: 0,
  twist: 0,
};
/** @type {Record<Pose, typeof STANDING>} */
const POSES = {
  idle: STANDING,
  walk: {
    ...STANDING,
    stride: 0.44,
    arms: 0.5,
    bend: 0.1,
    lift: 0.85,
    elbow: 0.3,
    lean: 0.04,
    sway: 0.9,
    twist: 1.2,
  },
  run: {
    ...STANDING,
    stride: 0.72,
    arms: 0.85,
    bend: 0.3,
    lift: 1.45,
    elbow: 1.45,
    lean: 0.2,
    flight: 2,
    sway: 0.9,
    twist: 1.6,
  },
  sit: { ...STANDING, raise: 0.72, reach: 0.5, bend: 1.45, elbow: 0.7 },
};

/** From `joint`, `length` px along a limb hanging down, swung forward by `angle`. @param {Vector} joint @param {number} length @param {number} angle @returns {Vector} */
const hang = ([x, y, z], length, angle) => [x + Math.sin(angle) * length, y, z - Math.cos(angle) * length];

/**
 * The body at `phase` (0 to 1) of a pose, facing forward, its lowest foot on the ground.
 * @param {Pose} pose @param {number} phase @param {Outfit} [outfit] @returns {Limb[]}
 */
export function body(pose, phase, outfit = {}) {
  const g = POSES[pose];
  const turn = phase * 2 * Math.PI;
  const breath = pose === 'idle' ? Math.sin(turn) * 0.5 : 0;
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
    const thigh = g.raise + g.stride * swing + g.bend / 2;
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
    const upper = g.reach - g.arms * swing + g.lean / 2;
    const shoulder = trunk(-g.twist * swing, side * 6, chest - 0.5);
    const elbow = hang(shoulder, BONES.upperArm, upper);
    const hand = hang(elbow, BONES.forearm, upper + g.elbow);
    limbs.push(
      { from: shoulder, to: elbow, radius: 1.9, paint: 'top' },
      { from: elbow, to: hand, radius: 1.6, paint: 'top' },
      { from: hand, to: hand, radius: 1.8, paint: 'skin' },
      {
        from: trunk(0, side * 2.2, 2.5),
        to: trunk(0, side * 3, chest - 2),
        radius: 3.1,
        paint: outfit.pack ? torso : outfit.suit ? jacket(side) : 'top',
      },
    );
    if (outfit.braid)
      limbs.push({
        from: trunk(-0.2, side * 4.6, chest + 0.9),
        to: trunk(-0.2, side * 6.6, chest + 0.3),
        radius: 1.7,
        paint: 'braid',
      });
    if (outfit.pack)
      limbs.push({
        from: trunk(-5, side * 1.8, 5),
        to: trunk(-4.6, side * 1.8, chest - 1.5),
        radius: 2.5,
        paint: 'pack',
      });
    if (outfit.longHair || outfit.hair === 'bob')
      limbs.push({
        from: trunk(-2.4, side * 2.4, chest + 6),
        to: trunk(-2.8, side * 2.8, chest + (outfit.longHair ? 0.5 : 3.5)),
        radius: 2.3,
        paint: 'hair',
      });
  }
  limbs.push(
    { from: trunk(0, -2.2, 0.8), to: trunk(0, 2.2, 0.8), radius: 3, paint: 'legs' },
    { from: trunk(0, -4, chest - 0.8), to: trunk(0, 4, chest - 0.8), radius: 2.2, paint: 'top' },
    { from: trunk(0, 0, chest), to: trunk(0.5, 0, chest + 3), radius: 1.8, paint: 'skin' },
    { from: trunk(0.4, 0, chest + 6.8), to: trunk(0.4, 0, chest + 8), radius: 4.6, paint: headOf(outfit) },
  );
  if (outfit.hair === 'bun' && !outfit.cap)
    limbs.push({
      from: trunk(-0.6, 0, chest + 13.4),
      to: trunk(-0.6, 0, chest + 13.4),
      radius: 2,
      paint: 'hair',
    });
  if (outfit.hair === 'afro' && !outfit.cap)
    limbs.push({
      from: trunk(-1.8, 0, chest + 7.6),
      to: trunk(-1.8, 0, chest + 9),
      radius: 5.6,
      paint: 'hair',
    });
  // the cap, wider than the head and round from above
  if (outfit.cap)
    for (const [x, y] of [
      [2.8, 0],
      [0, 2.8],
    ])
      limbs.push({
        from: trunk(0.4 - x, -y, chest + 11.6),
        to: trunk(0.4 + x, y, chest + 11.6),
        radius: 2.7,
        paint: 'cap',
      });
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

/** One side of a jacket, open on the shirt and the tie in the middle of the chest. @param {number} side @returns {(at: Vector) => Paint} */
const jacket =
  (side) =>
  ([x, y]) => {
    const fromMiddle = Math.abs(y + side * 2.6);
    if (x < 0.6 || fromMiddle > 1.7) return 'top';
    return fromMiddle < 0.75 ? 'tie' : 'shirt';
  };

/** The head with its haircut, its beard and the cap over it. @param {Outfit} outfit @returns {(at: Vector) => Paint} */
export const headOf = (outfit) => (at) => {
  const [x, y, z] = at;
  if (outfit.cap && z > 1.4) return 'braid';
  if (outfit.beard && x > 0.4 && z < -2) return 'hair';
  // bald: hair only round the back of the head
  if (outfit.hair === 'bald' && (z > 0.8 || (x > -0.8 && Math.abs(y) < 4)))
    return x > 0.4 && z < 0.9 ? head(at) : 'skin';
  return head(at);
};

/** Hair on the top and the back, a face with two eyes in front. @param {Vector} at @returns {Paint} */
function head([x, y, z]) {
  if (z > 2.4 || x < (z < -2.5 ? -2.5 : 0.4)) return 'hair';
  return x > 2.5 && z > -1 && z < 0.9 && Math.abs(y) > 1 && Math.abs(y) < 2.2 ? 'eyes' : 'skin';
}

/** Every paint, by its number in a shape. */
const PAINTS = [
  ...[
    'skin',
    'hair',
    'top',
    'legs',
    'pack',
    'shoes',
    'eyes',
    'shirt',
    'tie',
    'braid',
    'cap',
    'helmet',
    'tyre',
  ],
  ...['rim', 'spoke', 'metal', 'black', 'frame', 'guard', 'box', 'child', 'lamp', 'rearLamp'],
];
/** Tones of a paint in a shape: the shades, then the dark line. */
const TONES = [...SHADES, STYLE.line];
/**
 * The lamps shine at night: the `opacity` of their pixels, 0 to 255, tells them from the others, and `people.js`
 * lights itself those `under` this one, 0 to 1.
 */
export const LAMPS = {
  paints: [PAINTS.indexOf('lamp'), PAINTS.indexOf('rearLamp')],
  opacity: 204,
  under: 0.9,
};

/**
 * The shape of a person, to be coloured by `paintShape`: for each pixel from the top left corner 0 when empty,
 * else 1 + its paint times the number of tones + its tone. One shape serves everybody of the same outfit.
 * @param {Pose} pose @param {number} phase 0 to 1 @param {number} view 0 to VIEWS - 1 @param {Outfit} [outfit]
 */
export const drawShape = (pose, phase, view, outfit = {}) =>
  drawLimbs(body(pose, phase, outfit), view, PICTURE);

/**
 * The shape of any jointed body, as `drawShape`.
 * @param {Limb[]} limbs @param {number} view 0 to VIEWS - 1 @param {Frame} frame
 */
export function drawLimbs(limbs, view, { width, height, foot }) {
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
  const shape = new Uint8Array(width * height);
  const thinPixels = new Uint8Array(width * height);
  // the foot behind, seen from above, must not go under the ground
  const bottom = height - foot;
  for (const { from, to, radius, paint, thin } of limbs) {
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
        thinPixels[k] = thin ? 1 : 0;
        const light = (nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2]) / radius;
        const name = typeof paint === 'string' ? paint : paint(toBody(nx, ny, nz));
        const tone = light < -0.1 ? 0 : light < 0.75 ? 1 : 2;
        shape[k] = 1 + PAINTS.indexOf(/** @type {string} */ (name)) * TONES.length + tone;
      }
  }
  return outlined(shape, depths, thinPixels, width);
}

/**
 * The shape with a dark line round the person and where a limb passes in front of another.
 * @param {Uint8Array} shape @param {Float32Array} depths @param {Uint8Array} thin pixels without that line
 * @param {number} width of the picture
 */
function outlined(shape, depths, thin, width) {
  return shape.map((code, k) => {
    if (!code || thin[k]) return code;
    const x = k % width;
    const neighbours = [
      x > 0 ? depths[k - 1] : Infinity,
      x < width - 1 ? depths[k + 1] : Infinity,
      k >= width ? depths[k - width] : Infinity,
      k + width < depths.length ? depths[k + width] : Infinity,
    ];
    const edge = neighbours.some((depth) => depth - depths[k] > STYLE.gap);
    if (!edge) return code;
    // an eye on the edge of the face would be a black hole in its outline
    const paint = Math.floor((code - 1) / TONES.length);
    const line = PAINTS[paint] === 'eyes' ? PAINTS.indexOf('skin') : paint;
    return (line + 1) * TONES.length;
  });
}

/**
 * The colours of a shape for someone's clothes: RGB of each code, three numbers per code.
 * @param {Clothes & Partial<Record<FixedPaint, string>>} clothes
 */
export function paletteOf(clothes) {
  /** @type {Record<string, string>} */
  const colours = { ...FIXED, ...clothes };
  const shades = PAINTS.flatMap((paint) =>
    TONES.flatMap((tone) =>
      [1, 3, 5].map((k) => Math.min(255, Math.round(parseInt(colours[paint].slice(k, k + 2), 16) * tone))),
    ),
  );
  return Uint8ClampedArray.from([0, 0, 0, ...shades]);
}

/** A shape in colours, RGBA. @param {Uint8Array} shape @param {Uint8ClampedArray} palette from `paletteOf` */
export function paintShape(shape, palette) {
  const pixels = new Uint8ClampedArray(shape.length * 4);
  shape.forEach((code, k) => {
    if (!code) return;
    for (let c = 0; c < 3; c++) pixels[k * 4 + c] = palette[code * 3 + c];
    pixels[k * 4 + 3] = LAMPS.paints.includes(Math.floor((code - 1) / TONES.length)) ? LAMPS.opacity : 255;
  });
  return pixels;
}

/** Colours of the uniform of a driver: its shoes, and the braid of the first stripe, then of the others. */
const UNIFORM = { shoes: '#22252b', silver: '#c9ced6', gold: '#e8b93a' };

/**
 * A driver of the career in uniform (ADR 0026): too small to count its stripes, so the braid is silver for the
 * first one and gold from the second on.
 * @param {import('../common/look.js').Look} look @param {number} rank 0 for the first to 4 for the last
 * @param {boolean} cap whether it wears the cap
 */
export function driverSprite(look, rank, cap) {
  const cut = look.hair;
  /** @type {Outfit} */
  const outfit = {
    suit: true,
    braid: rank > 0,
    cap,
    beard: look.beard === 'full' || look.beard === 'goatee',
    longHair: cut === 'long',
    ...(cut === 'bald' || cut === 'bob' || cut === 'bun' || cut === 'afro' ? { hair: cut } : {}),
  };
  const clothes = {
    skin: look.skin,
    hair: look.hairColour,
    top: look.suit,
    legs: look.suit,
    shirt: look.shirt,
    tie: look.tie === 'none' ? look.shirt : look.tie,
    shoes: UNIFORM.shoes,
    braid: rank > 1 ? UNIFORM.gold : UNIFORM.silver,
  };
  return { outfit, clothes };
}
