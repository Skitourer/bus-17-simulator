// @ts-check
import { describe, expect, it } from 'vitest';
import { ParkedCars, parkedCars, placeNumber, roadSigns } from '../../src/hd2d/roadside.js';
import { SETTINGS } from './fixtures.js';

const GRID = { x0: -500, y0: 0, size: 500 };
/** One car heading east at (10, 20) and one heading north on the edge of the next tile. */
const DATA = {
  attribution: '',
  names: ['stop', '30'],
  signs: { '1_0': [1, 100, 200, 1571, 0, 300, 400, 0] },
  cars: { '1_0': [100, 200, 0], '2_0': [0, 1000, 1571] },
  walk: [],
};

describe('roadside places', () => {
  it('puts the cars and signs of a tile in the world', () => {
    expect(parkedCars(DATA, GRID, '1_0')).toEqual([{ x: 10, y: 20, h: 0 }]);
    expect(roadSigns(DATA, GRID, '1_0')).toEqual([
      { name: '30', x: 10, y: 20, h: 1.571 },
      { name: 'stop', x: 30, y: 40, h: 0 },
    ]);
    expect(parkedCars(DATA, GRID, '0_0')).toEqual([]);
    expect(roadSigns(DATA, GRID, '0_0')).toEqual([]);
  });

  it('draws the same number from the same place', () => {
    expect(placeNumber(-12.3, 45.6)).toBe(placeNumber(-12.3, 45.6));
    expect(placeNumber(-12.3, 45.6)).toBeGreaterThanOrEqual(0);
  });
});

describe('ParkedCars', () => {
  const cars = new ParkedCars(DATA, GRID, SETTINGS.traffic);
  const { carLength: L, carWidth: W } = SETTINGS.traffic;

  it('stops a point inside a car and a disc against it', () => {
    expect(cars.hit(10, 20, 0)).toBe(true);
    expect(cars.hit(10, 20 + W / 2 + 0.2, 0)).toBe(false);
    expect(cars.hit(10, 20 + W / 2 + 0.2, 0.3)).toBe(true);
    // beyond the corner, the disc is farther than along a side
    expect(cars.hit(10 + L / 2 + 0.25, 20 + W / 2 + 0.25, 0.3)).toBe(false);
  });

  it('lets a vehicle graze a car', () => {
    expect(cars.hit(10, 20 + W / 2 - 0.1, -0.25)).toBe(false);
    expect(cars.hit(10, 20 + W / 2 - 0.4, -0.25)).toBe(true);
  });

  it('finds the car of the next tile across the edge', () => {
    expect(cars.hit(499.5, 100, 0)).toBe(true);
    expect(cars.hit(499.5, 100 + L / 2 + 0.1, 0)).toBe(false);
  });

  it('stops nothing without the data', () => {
    expect(new ParkedCars(null, GRID, SETTINGS.traffic).hit(10, 20, 1)).toBe(false);
  });
});
