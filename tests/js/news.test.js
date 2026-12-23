// @ts-check
import { describe, expect, it } from 'vitest';
import {
  NEWS_SEEN_KEY,
  linePeriod,
  markVersionSeen,
  newsLines,
  newsMode,
  readSeenVersion,
  releaseNotesUrl,
} from '../../src/hd2d/news.js';

/** A storage in memory, like localStorage. @returns {Pick<Storage, 'getItem' | 'setItem'>} */
function memoryStorage() {
  /** @type {Map<string, string>} */
  const values = new Map();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => void values.set(key, value),
  };
}

const blocked = {
  getItem() {
    throw new Error('blocked');
  },
  setItem() {
    throw new Error('blocked');
  },
};

describe('newsMode', () => {
  it('shows the card for a version the player has not seen yet', () => {
    expect(newsMode(null, '0.6.0', 3)).toBe('card');
    expect(newsMode('0.5.1', '0.6.0', 3)).toBe('card');
  });

  it('shows the version alone once seen, or when the version has no news', () => {
    expect(newsMode('0.6.0', '0.6.0', 3)).toBe('version');
    expect(newsMode(null, '0.6.0', 0)).toBe('version');
  });
});

describe('newsLines', () => {
  it('puts the line that sums up the rest after the highlights', () => {
    expect(newsLines(['a', 'b'], 'Et aussi : c')).toEqual([
      { text: 'a', also: false },
      { text: 'b', also: false },
      { text: 'Et aussi : c', also: true },
    ]);
  });

  it('leaves out an empty summary line', () => {
    expect(newsLines(['a'], ' ')).toEqual([{ text: 'a', also: false }]);
  });
});

describe('releaseNotesUrl', () => {
  it('points to the release of the version on the forge', () => {
    expect(releaseNotesUrl('0.6.0')).toBe(
      'https://github.com/Skitourer/bus-17-simulator/releases/tag/v0.6.0',
    );
  });
});

describe('linePeriod', () => {
  const settings = { itemPeriod: 6, readingSpeed: 20 };

  it('keeps a short line for the shortest time', () => {
    expect(linePeriod('a'.repeat(60), settings)).toBe(6);
  });

  it('keeps a long line for the time it takes to read it', () => {
    expect(linePeriod('a'.repeat(200), settings)).toBe(10);
  });

  it('refuses a reading speed that is not above 0', () => {
    expect(() => linePeriod('a', { itemPeriod: 6, readingSpeed: 0 })).toThrow();
  });
});

describe('seen version', () => {
  it('is kept under its own key and read back', () => {
    const storage = memoryStorage();
    expect(readSeenVersion(storage)).toBeNull();
    markVersionSeen(storage, '0.6.0');
    expect(storage.getItem(NEWS_SEEN_KEY)).toBe('0.6.0');
    expect(readSeenVersion(storage)).toBe('0.6.0');
  });

  it('is never seen when the storage is missing or blocked', () => {
    expect(readSeenVersion(null)).toBeNull();
    expect(readSeenVersion(blocked)).toBeNull();
    expect(() => markVersionSeen(blocked, '0.6.0')).not.toThrow();
    expect(() => markVersionSeen(null, '0.6.0')).not.toThrow();
  });
});
