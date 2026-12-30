// @ts-check
import { describe, expect, it } from 'vitest';
import { LOOKS, lookOf, randomLook, readLook } from '../../src/common/look.js';
import { PORTRAIT, portraitPixels, wearsCap } from '../../src/ui/portrait.js';

const keys = /** @type {(keyof typeof LOOKS)[]} */ (Object.keys(LOOKS));
const looks = Array.from({ length: 40 }, (_, k) => lookOf(`driver ${k}`));

describe('looks of the drivers', () => {
  it('are drawn among the choices', () => {
    for (const look of looks)
      for (const key of keys) expect(/** @type {readonly string[]} */ (LOOKS[key])).toContain(look[key]);
  });

  it('differ from a driver to the next, and stay the same for one', () => {
    expect(new Set(looks.map((look) => JSON.stringify(look))).size).toBe(looks.length);
    expect(new Set(looks.map((look) => look.sex)).size).toBe(2);
    expect(lookOf('driver 3')).toEqual(looks[3]);
  });

  it('draw no beard for a woman', () => {
    for (const look of looks) if (look.sex === 'female') expect(look.beard).toBe('none');
    expect(randomLook(() => 0).beard).toBe('none');
  });

  it('are read back from the browser, what is unknown completed', () => {
    const look = { ...lookOf('b'), hair: 'bun', tie: 'none' };
    expect(readLook(look, 'a')).toEqual(look);
    expect(readLook({ ...look, hair: 'wig', skin: 3 }, 'a')).toEqual({
      ...look,
      hair: lookOf('a').hair,
      skin: lookOf('a').skin,
    });
    for (const broken of [null, undefined, 'x', []]) expect(readLook(broken, 'a')).toEqual(lookOf('a'));
  });
});

describe('portraitPixels', () => {
  const look = { ...lookOf('a'), hair: /** @type {const} */ ('long'), cap: /** @type {const} */ ('on') };
  const picture = (/** @type {typeof look | import('../../src/common/look.js').Look} */ chosen, rank = 0) =>
    portraitPixels(chosen, rank).join();

  it('fills the bottom of the portrait and leaves its corners empty', () => {
    const pixels = portraitPixels(look, 0);
    const alpha = (/** @type {number} */ x, /** @type {number} */ y) =>
      pixels[(y * PORTRAIT.size + x) * 4 + 3];
    expect(alpha(PORTRAIT.size / 2, PORTRAIT.size - 1)).toBe(255);
    expect(alpha(0, 0)).toBe(0);
    expect(alpha(PORTRAIT.size - 1, 0)).toBe(0);
  });

  it('changes with every choice of the player', () => {
    for (const key of keys) {
      const rank = key === 'cap' ? 4 : 0;
      const pictures = LOOKS[key].map((value) => picture({ ...look, sex: 'male', [key]: value }, rank));
      expect(new Set(pictures).size, key).toBe(LOOKS[key].length);
    }
  });

  it('has another sign at each rank, the cap at the last one', () => {
    const ranks = [0, 1, 2, 3, 4];
    expect(new Set(ranks.map((rank) => picture(look, rank))).size).toBe(ranks.length);
    expect(ranks.filter((rank) => wearsCap(look, rank))).toEqual([4]);
    expect(wearsCap({ ...look, cap: 'off' }, 4)).toBe(false);
  });
});
