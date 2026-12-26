// @ts-check
import { describe, expect, it } from 'vitest';
import { BODY, PICTURE, body, drawWalker } from '../../src/hd2d/walkerSprite.js';
import { FRAMES, VIEWS } from '../../src/hd2d/walkerMotion.js';

const CLOTHES = { skin: '#f0c0a0', hair: '#503020', top: '#2050a0', legs: '#303540' };
const GAITS = /** @type {import('../../src/hd2d/walkerMotion.js').Gait[]} */ (Object.keys(FRAMES));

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

describe('drawWalker', () => {
  it('keeps every picture inside its frame, on the ground', () => {
    for (const gait of GAITS)
      for (let k = 0; k < FRAMES[gait]; k++)
        for (let view = 0; view < VIEWS; view++) {
          const pixels = drawWalker(gait, k / FRAMES[gait], view, CLOTHES);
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
    const behind = drawWalker('idle', 0, 0, CLOTHES),
      front = drawWalker('idle', 0, VIEWS / 2, CLOTHES);
    expect(count(behind, pack)).toBeGreaterThan(count(front, pack));
    expect(count(front, skin)).toBeGreaterThan(count(behind, skin) + 10);
  });

  it('is another picture at each step of the walk seen from behind', () => {
    const pictures = Array.from({ length: FRAMES.walk }, (_, k) =>
      drawWalker('walk', k / FRAMES.walk, 0, CLOTHES).join(),
    );
    expect(new Set(pictures).size).toBe(FRAMES.walk);
  });
});
