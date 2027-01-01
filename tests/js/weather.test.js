// @ts-check
import { describe, expect, it } from 'vitest';
import {
  WEATHERS,
  cabinBoxes,
  insideCabin,
  dateDraws,
  drawWeather,
  gameWeather,
  cloudySky,
  overcast,
  snowySeason,
  surfaceLook,
  weatherCar,
  weatherDrive,
  weatherParam,
} from '../../src/hd2d/weather.js';
import { seasonLook } from '../../src/hd2d/season.js';
import { SETTINGS } from './fixtures.js';

const W = SETTINGS.weather;
const DRIVE = SETTINGS.drive;

/** Every date of a year, "YYYYMMDD". @param {number} year */
const datesOf = (year) =>
  Array.from({ length: 365 }, (_, k) =>
    new Date(Date.UTC(year, 0, k + 1)).toISOString().slice(0, 10).replaceAll('-', ''),
  );

/** @param {number} speed (m/s) @param {number} deceleration (m/s²) */
const stopping = (speed, deceleration) => (speed * speed) / (2 * deceleration);

describe('weatherParam', () => {
  it('reads a weather of the address, nothing else', () => {
    for (const w of WEATHERS) expect(weatherParam(w)).toBe(w);
    expect(weatherParam(null)).toBe('');
    expect(weatherParam('hail')).toBe('');
  });
});

describe('drawWeather', () => {
  it('gives a date always the same weather', () => {
    expect(dateDraws('20260115')).toEqual(dateDraws('20260115'));
    expect(dateDraws('20260115')).not.toEqual(dateDraws('20260116'));
    expect(drawWeather('20260115', W)).toBe(drawWeather('20260115', W));
  });

  it('draws about the wet days of the climate, snow only in winter', () => {
    const days = datesOf(2026).map((ymd) => ({ ymd, weather: drawWeather(ymd, W) }));
    const wet = days.filter((d) => d.weather !== 'dry').length;
    const expected = Object.values(W.months).reduce((sum, m) => sum + m.wetChance, 0) * (365 / 12);
    expect(Math.abs(wet - expected)).toBeLessThan(25);
    const snowMonths = new Set(days.filter((d) => d.weather === 'snow').map((d) => d.ymd.slice(4, 6)));
    expect(snowMonths.size).toBeGreaterThan(0);
    for (const month of snowMonths) expect(['01', '02', '03', '04', '11', '12']).toContain(month);
  });

  it('follows the chances of the month', () => {
    const months = structuredClone(W.months);
    for (const m of Object.values(months)) m.wetChance = 0;
    expect(drawWeather('20260115', { ...W, months })).toBe('dry');
    for (const m of Object.values(months)) {
      m.wetChance = 1;
      m.snowShare = 1;
    }
    expect(drawWeather('20260715', { ...W, months })).toBe('snow');
  });

  it('keeps the weather chosen in the menu', () => {
    expect(gameWeather('rain', '20260715', W)).toBe('rain');
    expect(gameWeather('', '20260715', W)).toBe(drawWeather('20260715', W));
  });
});

describe('weatherCar', () => {
  it('only slides in the bends on the snow', () => {
    const limit = DRIVE.maxLateralAcceleration;
    expect(weatherCar(DRIVE, 'rain', W, 2).maxLateralAcceleration).toBe(limit);
    expect(weatherCar(DRIVE, 'snow', W, 2).maxLateralAcceleration).toBe(2);
    expect(weatherCar(DRIVE, 'snow', W, 2).braking).toBe(weatherDrive(DRIVE, 'snow', W).braking);
  });
});

describe('weatherDrive', () => {
  it('changes nothing on a dry road', () => {
    expect(weatherDrive(DRIVE, 'dry', W)).toBe(DRIVE);
  });

  it('caps the braking at the grip of the wet road: a longer stop from 50 km/h', () => {
    const wet = weatherDrive(DRIVE, 'rain', W);
    expect(wet.braking).toBeCloseTo(W.wetFriction * 9.81);
    expect(wet.braking).toBeLessThan(DRIVE.braking);
    const speed = 50 / 3.6;
    expect(stopping(speed, wet.braking) / stopping(speed, DRIVE.braking)).toBeGreaterThan(1.3);
    // the bus still pulls away as on a dry road: the driven axle holds more than its acceleration
    expect(wet.acceleration).toBe(DRIVE.acceleration);
    expect(wet.maxSpeed).toBe(DRIVE.maxSpeed);
  });

  it('makes the snowy road slippery for the braking and the pull-away', () => {
    const snow = weatherDrive(DRIVE, 'snow', W);
    expect(snow.braking).toBeCloseTo(W.snowFriction * 9.81);
    expect(snow.brakingStart).toBeLessThanOrEqual(snow.braking);
    expect(snow.acceleration).toBeCloseTo(W.snowFriction * 9.81 * W.drivenShare);
    expect(snow.acceleration).toBeLessThan(DRIVE.acceleration);
    expect(stopping(50 / 3.6, snow.braking)).toBeGreaterThan(3 * stopping(50 / 3.6, DRIVE.braking));
  });
});

describe('overcast', () => {
  it('dims the sun and the sky under the clouds only', () => {
    expect(overcast('dry', W)).toEqual({ sun: 1, sky: 1 });
    expect(overcast('snow', W)).toEqual({ sun: W.overcastLight, sky: W.overcastAmbient });
  });
});

describe('surfaceLook', () => {
  it('wets the streets in rain and covers them in snow, nothing when dry', () => {
    expect(surfaceLook('dry', W)).toMatchObject({ snow: 0, wet: 0 });
    expect(surfaceLook('rain', W)).toMatchObject({ snow: 0, wet: 1, wetDarken: W.surfaces.wetDarken });
    expect(surfaceLook('snow', W)).toMatchObject({ snow: 1, wet: 0, roadSnow: W.surfaces.roadSnow });
  });
});

describe('snowySeason', () => {
  const july = seasonLook(196, SETTINGS.seasons);
  it('lowers the snow line to the valley on a snowy day only', () => {
    expect(snowySeason(july, 'rain', W)).toBe(july);
    const snowy = snowySeason(july, 'snow', W);
    expect(snowy.snowLine).toBe(W.surfaces.valleySnowLine);
    expect(snowy.leafDark).toEqual(july.leafDark);
  });
});

describe('cloudySky', () => {
  /** @type {any} */
  const look = { skyTop: [0.2, 0.4, 0.9], skyMiddle: [0.5, 0.6, 0.9], horizon: [0.7, 0.8, 0.9], night: 0 };
  it('greys the sky and the fog under the clouds, keeping their brightness', () => {
    expect(cloudySky(look, 'dry', W)).toBe(look);
    const cloudy = cloudySky(look, 'snow', W);
    const spread = (/** @type {number[]} */ c) => Math.max(...c) - Math.min(...c);
    expect(spread(cloudy.skyTop)).toBeCloseTo(spread(look.skyTop) * (1 - W.cloudGrey));
    const sum = (/** @type {number[]} */ c) => c.reduce((a, b) => a + b, 0);
    expect(sum(cloudy.horizon)).toBeCloseTo(sum(look.horizon));
    expect(cloudy.night).toBe(0);
  });
});

describe('cabinBoxes', () => {
  const size = { halfWidth: 1.25, ground: 200, height: 3, margin: 0.3 };
  it('keeps the whole length of a tram dry inside, not only round the cab (#250 review)', () => {
    // three modules heading north, back ends 0, 12 and 24 m up the line
    const tram = cabinBoxes(
      [0, 12, 24].map((y) => ({ x: 10, y, h: Math.PI / 2, length: 12 })),
      size,
    );
    expect(insideCabin(tram, 10, 1, 201)).toBe(true);
    expect(insideCabin(tram, 10.8, 30, 202)).toBe(true);
    expect(insideCabin(tram, 10, 36.2, 202)).toBe(true);
    expect(insideCabin(tram, 10, 37, 202)).toBe(false);
    expect(insideCabin(tram, 12, 20, 201)).toBe(false);
    expect(insideCabin(tram, 10, 20, 203.5)).toBe(false);
  });

  it('follows each body of an articulated bus in a bend', () => {
    const bus = cabinBoxes(
      [
        { x: 0, y: 0, h: 0, length: 12 },
        { x: -6, y: -5, h: Math.PI / 4, length: 7 },
      ],
      size,
    );
    expect(insideCabin(bus, 11, 0, 201)).toBe(true);
    expect(insideCabin(bus, -3, -2, 201)).toBe(true);
    expect(insideCabin(bus, -6, 0, 201)).toBe(false);
    expect(insideCabin([], 0, 0, 0)).toBe(false);
  });
});
