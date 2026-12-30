// @ts-check
/**
 * The look of a driver of the career (ADR 0026): what the player may choose, a look drawn at random, and the
 * check of a look read from the browser. Pure logic; `portrait.js` and `walkerSprite.js` draw it.
 */

/** Everything a player may choose, in the order of the editor. */
export const LOOKS = /** @type {const} */ ({
  sex: ['female', 'male'],
  skin: ['#f3cfb0', '#e0ac80', '#c89468', '#a9714a', '#875234', '#5f3a26'],
  hair: ['short', 'buzz', 'quiff', 'bald', 'bob', 'long', 'bun', 'afro'],
  hairColour: ['#1b1614', '#3a2418', '#6b4226', '#c9a050', '#b05a28', '#9a9a9a'],
  beard: ['none', 'stubble', 'moustache', 'goatee', 'full'],
  shirt: ['#ffffff', '#bcd8f2', '#f3c6d2', '#f6e3a8', '#bfe3c4', '#4a4f5a'],
  suit: ['#26345a', '#3b3f47', '#24262c', '#1f5540', '#6a2338', '#5a4633'],
  tie: ['none', '#c0303a', '#e0a020', '#2f7f8c', '#6b3fa0', '#1b2a55'],
  cap: ['on', 'off'],
});

/** @typedef {typeof LOOKS} Choices */
/** @typedef {{[K in keyof Choices]: Choices[K][number]}} Look */

/** The haircuts drawn at random for each sex; the player may choose any. */
const USUAL_HAIR = /** @type {const} */ ({
  female: ['short', 'bob', 'long', 'bun', 'afro'],
  male: ['short', 'buzz', 'quiff', 'bald', 'afro'],
});

/** @template T @param {readonly T[]} list @param {() => number} random from 0 up to 1 */
const pick = (list, random) => list[Math.floor(random() * list.length)];

/** A look drawn at random. @param {() => number} random from 0 up to 1 @returns {Look} */
export function randomLook(random) {
  const sex = pick(LOOKS.sex, random);
  return {
    sex,
    skin: pick(LOOKS.skin, random),
    hair: pick(USUAL_HAIR[sex], random),
    hairColour: pick(LOOKS.hairColour, random),
    beard: sex === 'male' ? pick(LOOKS.beard, random) : 'none',
    shirt: pick(LOOKS.shirt, random),
    suit: pick(LOOKS.suit, random),
    tie: pick(LOOKS.tie, random),
    cap: 'on',
  };
}

/**
 * The look a driver is created with: drawn from its id, so that it is the same each time it is read.
 * @param {string} id @returns {Look}
 */
export function lookOf(id) {
  // FNV-1a hash, then the numbers of mulberry32
  let seed = 0x811c9dc5;
  for (const letter of id) seed = Math.imul(seed ^ (letter.codePointAt(0) ?? 0), 0x01000193);
  return randomLook(() => {
    seed = (seed + 0x6d2b79f5) | 0;
    let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  });
}

/**
 * A look read from the browser: what is missing or unknown is taken from the look of its driver's id.
 * @param {unknown} value @param {string} id @returns {Look}
 */
export function readLook(value, id) {
  const given =
    typeof value === 'object' && value !== null ? /** @type {Record<string, unknown>} */ (value) : {};
  const own = Object.entries(LOOKS).filter(([key, list]) =>
    /** @type {readonly unknown[]} */ (list).includes(given[key]),
  );
  return { ...lookOf(id), ...Object.fromEntries(own.map(([key]) => [key, given[key]])) };
}
