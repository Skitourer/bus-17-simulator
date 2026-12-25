// @ts-check
/** Frame times of two versions of the game: their summary and the budget. Pure logic. */

/** A version may take this many times the frame time of the one before it. */
export const FRAME_TIME_BUDGET = 1.25;

/** @param {number[]} values at least one */
export function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/**
 * Frame time of a version (ms): the median frame of its fastest round, since another program of the machine
 * can only slow a round down.
 * @param {number[][]} rounds frame times of each round (ms)
 */
export const frameTime = (rounds) => Math.min(...rounds.map(median));

/**
 * Compares a version with the one before it.
 * @param {number[][]} before @param {number[][]} after frame times of each round (ms)
 */
export function compareFrameTimes(before, after) {
  const ratio = frameTime(after) / frameTime(before);
  return { before: frameTime(before), after: frameTime(after), ratio, within: ratio <= FRAME_TIME_BUDGET };
}
