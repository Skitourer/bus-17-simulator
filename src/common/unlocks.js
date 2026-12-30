// @ts-check
/**
 * What each rank of the career opens (ADR 0026): line 17 and the standard bus first, then the other lines by
 * family and the articulated bus. Pure logic.
 */
import { RANKS } from './career.js';
import { lineFamily } from './lines.js';

/** @typedef {import('./career.js').Rank} Rank */

/** The line every driver starts with. */
export const FIRST_LINE = '17';

/** @type {Record<import('./lines.js').LineFamily, Rank>} */
const FAMILY_RANKS = {
  proximo: 'trainee',
  chrono: 'qualified',
  tram: 'experienced',
  flexo: 'expert',
  other: 'expert',
};

/** The rank that opens a line. @param {string} id @returns {Rank} */
export function rankOfLine(id) {
  if (id === FIRST_LINE) return 'apprentice';
  // the shuttles that replace the trams come with them
  return /^NAV/.test(id) ? 'experienced' : FAMILY_RANKS[lineFamily(id)];
}

/** The rank that opens a vehicle. @param {string} bus as in the address of the game @returns {Rank} */
export const rankOfBus = (bus) => (bus === 'art' ? 'qualified' : 'apprentice');

/** Whether a driver of a rank has what another rank opens. @param {Rank} rank @param {Rank} needed */
export const reaches = (rank, needed) => RANKS.indexOf(rank) >= RANKS.indexOf(needed);

/**
 * The lines a promotion opens, in their order.
 * @template {{id: string}} L
 * @param {readonly L[]} lines @param {Rank} before @param {Rank} after @returns {L[]}
 */
export function openedLines(lines, before, after) {
  return lines.filter((line) => !reaches(before, rankOfLine(line.id)) && reaches(after, rankOfLine(line.id)));
}
