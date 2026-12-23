// @ts-check
import { describe, expect, it } from 'vitest';
import { bayOf } from '../../src/hd2d/sections.js';

describe('bayOf', () => {
  /** @type {import('../../src/hd2d/sections.js').SectionWall[]} */
  const walls = [
    {
      section: 'pavilion',
      bays: 3,
      eave: 13.6,
      line: [
        [0, 0],
        [9, 0],
      ],
    },
    {
      section: 'portico',
      bays: 2,
      eave: 13.6,
      line: [
        [9, 0],
        [12, 0],
        [17, 0],
      ],
    },
    {
      section: 'pavilion',
      bays: 1,
      eave: 13.6,
      line: [
        [17, 0],
        [17, 5],
      ],
    },
  ];
  it('gives the mean bay of a kind of section, the back wall of a gallery as its columns', () => {
    expect(bayOf(walls, 'pavilion')).toBe(3.5);
    expect(bayOf(walls, 'portico')).toBe(4);
    expect(bayOf(walls, 'gallery')).toBe(4);
  });
});
