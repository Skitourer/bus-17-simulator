// @ts-check
/**
 * Order in which the passengers on board of a tram take the seats (#278): a seeded shuffle over the seats
 * of every module, so that a few passengers sit spread over the whole tram, the same way for a service.
 * Pure logic, no DOM.
 */
import { random } from './stops.js';

/**
 * The indices 0 … count-1 in a random order drawn from `seed` (Fisher–Yates shuffle).
 * @param {number} count @param {number} seed @returns {number[]}
 */
export function shuffledOrder(count, seed) {
  const next = random(seed);
  const order = Array.from({ length: count }, (_, k) => k);
  for (let k = count - 1; k > 0; k--) {
    const j = Math.floor(next() * (k + 1));
    [order[k], order[j]] = [order[j], order[k]];
  }
  return order;
}

/**
 * The seats of every module of a tram, each with the index of its module, in the order they are taken.
 * @param {readonly (readonly number[][])[]} rooms seats [x, y, z] of each module, in its own frame
 * @param {number} seed @returns {{room: number, seat: number[]}[]}
 */
export function tramSeats(rooms, seed) {
  const all = rooms.flatMap((seats, room) => seats.map((seat) => ({ room, seat: [...seat] })));
  return shuffledOrder(all.length, seed).map((k) => all[k]);
}
