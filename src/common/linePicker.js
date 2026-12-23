// @ts-check
/**
 * The line chooser of the menu: the lines by family, the search by number, terminus or commune, the lines
 * already driven, and the moves of the arrow keys in the grid. Pure logic, no DOM.
 */
import { FAMILIES, lineFamily } from './lines.js';
import { bestStarsOfLine } from './records.js';

/** @typedef {import('./types.js').LineSummary} LineSummary */
/** @typedef {import('./lines.js').LineFamily} LineFamily */

/**
 * The families that have lines, in menu order, each with its lines in the order of the index.
 * @param {readonly LineSummary[]} lines
 * @returns {{family: LineFamily, lines: LineSummary[]}[]}
 */
export function linesByFamily(lines) {
  return FAMILIES.map((family) => ({
    family,
    lines: lines.filter((line) => lineFamily(line.id) === family),
  })).filter((group) => group.lines.length > 0);
}

/** Words of a text without case, accents or punctuation. @param {string} text @returns {string[]} */
export function searchWords(text) {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

/**
 * Lines matching a search: every word typed starts a word of the line (number, termini and communes of its
 * name, extra keywords). The line of that very number comes first, then the numbers starting with it.
 * @param {readonly LineSummary[]} lines @param {string} query
 * @param {(line: LineSummary) => string} keywords extra text to search, such as the translated family name
 * @returns {LineSummary[]} every line when nothing is typed
 */
export function searchLines(lines, query, keywords) {
  const typed = searchWords(query);
  /** @type {{line: LineSummary, rank: number}[]} */
  const found = [];
  for (const line of lines) {
    // "7" also finds C7: the digits alone count as the number
    const numbers = [...searchWords(line.id), ...(line.id.match(/\d+/) ?? [])];
    const words = [...numbers, ...searchWords([line.name, ...line.termini, keywords(line)].join(' '))];
    if (!typed.every((part) => words.some((word) => word.startsWith(part)))) continue;
    const rank = typed.some((part) => numbers.includes(part))
      ? 0
      : typed.some((part) => numbers.some((number) => number.startsWith(part)))
        ? 1
        : 2;
    found.push({ line, rank });
  }
  return found.sort((a, b) => a.rank - b.rank).map(({ line }) => line);
}

/**
 * Shortcuts to the lines already driven to their terminus, most stars first (the date of a record is the one
 * of the game, not of the day it was played), without the chosen one.
 * @param {import('./records.js').Records} records @param {readonly LineSummary[]} lines
 * @param {string} chosen line id @param {number} count at most
 * @returns {LineSummary[]}
 */
export function drivenLines(records, lines, chosen, count) {
  return lines
    .map((line) => ({ line, stars: bestStarsOfLine(records, line.id) }))
    .filter(({ line, stars }) => line.id !== chosen && stars > 0)
    .sort((a, b) => b.stars - a.stars)
    .slice(0, count)
    .map(({ line }) => line);
}

/**
 * Index reached by a key in a list laid out in rows of `columns`, kept inside the list; null for a key that
 * does not move.
 * @param {string} key `KeyboardEvent.key` @param {number} index @param {number} count @param {number} columns
 */
export function gridMove(key, index, count, columns) {
  /** @type {Record<string, number>} */
  const targets = {
    ArrowLeft: index - 1,
    ArrowRight: index + 1,
    ArrowUp: index - columns,
    ArrowDown: index + columns,
    Home: 0,
    End: count - 1,
  };
  const target = targets[key];
  if (target === undefined) return null;
  return target < 0 || target >= count ? index : target;
}
