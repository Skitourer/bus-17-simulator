// @ts-check
import { describe, expect, it } from 'vitest';
import { BODY, PICTURE, body, drawShape, paintShape, paletteOf } from '../../src/hd2d/walkerSprite.js';
import { FRAMES, VIEWS } from '../../src/hd2d/walkerMotion.js';

const CLOTHES = { skin: '#f0c0a0', hair: '#503020', top: '#2050a0', legs: '#303540' };
const PALETTE = paletteOf(CLOTHES);
/** @type {[import('../../src/hd2d/walkerSprite.js').Pose, number][]} */
const POSES = [
  ['idle', FRAMES.idle],
  ['walk', FRAMES.walk],
  ['run', FRAMES.run],
  ['sit', 1],
];

/** @param {import('../../src/hd2d/walkerSprite.js').Pose} pose @param {number} phase @param {number} view @param {import('../../src/hd2d/walkerSprite.js').Outfit} [outfit] */
const draw = (pose, phase, view, outfit) => paintShape(drawShape(pose, phase, view, outfit), PALETTE);

/** Whether a picture has a pixel at (x, y). @param {Uint8ClampedArray} pixels @param {number} x @param {number} y */
const drawn = (pixels, x, y) => pixels[(y * PICTURE.width + x) * 4 + 3] > 0;

/** Pixels of one exact colour. @param {Uint8ClampedArray} pixels @param {number[]} colour */
function count(pixels, colour) {
  let n = 0;
  for (let k = 0; k < pixels.length; k += 4) if (colour.every((c, i) => pixels[k + i] === c)) n++;
  return n;
}

describe('body', () => {
  it('stands about as high as a person of the sheet', () => {
    const top = Math.max(...body('idle', 0).map(({ from, to, radius }) => Math.max(from[2], to[2]) + radius));
    expect(Math.abs(top - BODY)).toBeLessThan(1.5);
  });

  it('swings each arm against its leg', () => {
    const [thigh, , , upperArm] = body('walk', 0.25);
    expect(thigh.to[0]).toBeGreaterThan(thigh.from[0]);
    expect(upperArm.to[0]).toBeLessThan(upperArm.from[0]);
  });
});

describe('seated body', () => {
  it('has its thighs level, its knees ahead and its feet on the floor', () => {
    const [thigh, shin, shoe] = body('sit', 0);
    expect(Math.abs(thigh.to[2] - thigh.from[2])).toBeLessThan(3);
    expect(thigh.to[0] - thigh.from[0]).toBeGreaterThan(9);
    expect(Math.abs(shin.to[0] - shin.from[0])).toBeLessThan(1);
    expect(shoe.to[2] - shoe.radius).toBeLessThan(1);
  });
});

describe('drawShape', () => {
  it('keeps every picture inside its frame, on the ground', () => {
    for (const [pose, count] of POSES)
      for (let k = 0; k < count; k++)
        for (let view = 0; view < VIEWS; view++) {
          const pixels = draw(pose, k / count, view, { pack: true, longHair: true });
          const { width, height } = PICTURE;
          for (let x = 0; x < width; x++) expect(drawn(pixels, x, 0)).toBe(false);
          for (let y = 0; y < height; y++)
            expect(drawn(pixels, 0, y) || drawn(pixels, width - 1, y)).toBe(false);
          const lowRows = Array.from({ length: 7 * width }, (_, i) => i + (height - 7) * width);
          expect(lowRows.some((i) => pixels[i * 4 + 3] > 0)).toBe(true);
        }
  });

  it('shows the backpack from behind and the face in front', () => {
    const pack = [0xd8, 0x89, 0x2b],
      skin = [0xf0, 0xc0, 0xa0];
    const behind = draw('idle', 0, 0, { pack: true }),
      front = draw('idle', 0, VIEWS / 2, { pack: true });
    expect(count(behind, pack)).toBeGreaterThan(count(front, pack));
    expect(count(front, skin)).toBeGreaterThan(count(behind, skin) + 10);
  });

  it('is another picture at each step of the walk seen from behind', () => {
    const pictures = Array.from({ length: FRAMES.walk }, (_, k) => draw('walk', k / FRAMES.walk, 0).join());
    expect(new Set(pictures).size).toBe(FRAMES.walk);
  });

  it('shows long hair over the back', () => {
    const hair = [0x50, 0x30, 0x20];
    expect(count(draw('sit', 0, 0, { longHair: true }), hair)).toBeGreaterThan(
      count(draw('sit', 0, 0), hair) + 10,
    );
  });
});
