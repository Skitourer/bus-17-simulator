import { describe, expect, it } from 'vitest';
import { messagesCorner } from '../../src/hd2d/messages.js';

const header = { left: 0, right: 844, top: 0, bottom: 26 };
const nextStop = { left: 10, right: 193, top: 31, bottom: 67 };
const offRoute = { left: 10, right: 120, top: 77, bottom: 100 };
const mirror = { left: 13, right: 72, top: 70, bottom: 130 };

describe('messagesCorner', () => {
  it('sits under the panel of the next stop, on its left edge', () => {
    expect(messagesCorner([nextStop, header], null, 10)).toEqual({ x: 10, y: 77 });
  });

  it('goes down under the off-route warning', () => {
    expect(messagesCorner([nextStop, offRoute], null, 10)).toEqual({ x: 10, y: 110 });
  });

  it('leaves the left mirror of a cab view free', () => {
    expect(messagesCorner([nextStop], mirror, 10)).toEqual({ x: 82, y: 77 });
  });

  it('stays under the header, off the edge of the screen, when no other panel shows', () => {
    expect(messagesCorner([header], null, 10)).toEqual({ x: 10, y: 36 });
  });

  it('keeps the gap from the corner of the screen when no panel shows', () => {
    expect(messagesCorner([], null, 10)).toEqual({ x: 10, y: 10 });
  });
});
