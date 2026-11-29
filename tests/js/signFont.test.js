// @ts-check
import { describe, expect, it } from 'vitest';
import { DIG } from '../../src/hd2d/sprites.js';
import index from '../../data/grenoble/lines/index.json';

describe('destination sign font', () => {
  it('has a glyph for every character of the line numbers of the game', () => {
    const chars = new Set(index.lines.flatMap((/** @type {{id: string}} */ l) => [...l.id]));
    expect([...chars].filter((c) => !DIG[c])).toEqual([]);
  });

  it('draws every glyph on 3 x 5 pixels', () => {
    expect(Object.values(DIG).every((g) => /^[01]{15}$/.test(g))).toBe(true);
  });
});
