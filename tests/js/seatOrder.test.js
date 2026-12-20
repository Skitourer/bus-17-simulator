// @ts-check
import { describe, expect, it } from 'vitest';
import { shuffledOrder, tramSeats } from '../../src/hd2d/seatOrder.js';

describe('shuffledOrder (#278)', () => {
  it('gives every index once, in an order fixed by the seed', () => {
    const order = shuffledOrder(40, 7);
    expect([...order].sort((a, b) => a - b)).toEqual(Array.from({ length: 40 }, (_, k) => k));
    expect(shuffledOrder(40, 7)).toEqual(order);
    expect(shuffledOrder(40, 8)).not.toEqual(order);
    expect(order).not.toEqual(Array.from({ length: 40 }, (_, k) => k));
  });

  it('copes with no seat and a single one', () => {
    expect(shuffledOrder(0, 1)).toEqual([]);
    expect(shuffledOrder(1, 1)).toEqual([0]);
  });
});

describe('tramSeats (#278)', () => {
  // five modules of 8 seats each, the seat x giving its row
  const rooms = Array.from({ length: 5 }, () => Array.from({ length: 8 }, (_, k) => [k, 0.5, 0]));

  it('spreads the first passengers over several modules, not all at the front', () => {
    const first = tramSeats(rooms, 42).slice(0, 6);
    expect(new Set(first.map((s) => s.room)).size).toBeGreaterThanOrEqual(3);
  });

  it('fills every seat of every module once, the same way for a service', () => {
    const all = tramSeats(rooms, 42);
    expect(all).toHaveLength(40);
    for (let room = 0; room < 5; room++) expect(all.filter((s) => s.room === room)).toHaveLength(8);
    expect(tramSeats(rooms, 42)).toEqual(all);
  });
});
