// @ts-check
import { describe, expect, it } from 'vitest';
import {
  drivenLines,
  gridMove,
  linesByFamily,
  searchLines,
  searchWords,
} from '../../src/common/linePicker.js';

/** Fictitious line. @param {string} id @param {string} from @param {string} to @param {string} [name] */
const line = (id, from, to, name = `${from} / ${to}`) => ({
  id,
  name,
  color: '#000000',
  text_color: '#ffffff',
  termini: [from, to],
});
const LINES = [
  line('C7', 'Place Haute', 'Moulin'),
  line('17', 'Lycée du Lac', 'Préfecture'),
  line('70', "L'Étoile", 'Gare', "Bourg-Neuf L'Étoile / Ville Gare"),
  line('71', 'Mairie', 'Gare'),
  line('A', 'Parc', 'Stade'),
];
const ids = (/** @type {{id: string}[]} */ lines) => lines.map((l) => l.id);
const search = (/** @type {string} */ query) =>
  ids(searchLines(LINES, query, (l) => (l.id === 'A' ? 'Ligne Tram' : 'Ligne Bus')));

describe('linesByFamily', () => {
  it('keeps the menu order and leaves out the empty families', () => {
    expect(linesByFamily(LINES).map((g) => [g.family, ids(g.lines)])).toEqual([
      ['tram', ['A']],
      ['chrono', ['C7']],
      ['proximo', ['17']],
      ['flexo', ['70', '71']],
    ]);
  });
});

describe('searchLines', () => {
  it('splits a text into words without accents, case or punctuation', () => {
    expect(searchWords("  L'Étoile – Gare ")).toEqual(['l', 'etoile', 'gare']);
  });

  it('finds every line when nothing is typed', () => {
    expect(search('  ')).toEqual(ids(LINES));
  });

  it.each([
    ['prefecture', ['17']],
    ['LYCEE lac', ['17']],
    ['étoile', ['70']],
    // the commune is only in the name of the line
    ['bourg', ['70']],
    ['gare', ['70', '71']],
    ['nowhere', []],
    ['gare parc', []],
  ])('finds %s', (query, expected) => {
    expect(search(query)).toEqual(expected);
  });

  it('puts the very number first, then the numbers starting with it', () => {
    expect(search('7')).toEqual(['C7', '70', '71']);
    expect(search('71')).toEqual(['71']);
    expect(search('c7')).toEqual(['C7']);
  });

  it('searches the keywords too', () => {
    expect(search('tram a')).toEqual(['A']);
    expect(search('ligne 17')).toEqual(['17']);
  });
});

describe('drivenLines', () => {
  const record = (/** @type {number} */ stars) => ({ points: 10, stars, date: '2026-01-02' });
  const records = {
    '17|0': record(1),
    '17|1': record(3),
    'C7|0': record(2),
    '70|1': record(3),
    'gone|0': record(3),
  };

  it('lists the best first, without the chosen line nor a line that left the network', () => {
    expect(ids(drivenLines(records, LINES, '70', 4))).toEqual(['17', 'C7']);
  });

  it('stops at the count', () => {
    expect(ids(drivenLines(records, LINES, 'A', 2))).toEqual(['17', '70']);
  });
});

describe('gridMove', () => {
  it.each([
    ['ArrowRight', 0, 1],
    ['ArrowLeft', 0, 0],
    ['ArrowDown', 1, 4],
    ['ArrowDown', 5, 5],
    ['ArrowUp', 4, 1],
    ['ArrowUp', 1, 1],
    ['Home', 5, 0],
    ['End', 0, 6],
    ['Enter', 0, null],
  ])('%s from %i goes to %s', (key, from, to) => {
    expect(gridMove(key, from, 7, 3)).toBe(to);
  });
});
