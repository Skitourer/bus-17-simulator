// @ts-check
import { describe, expect, it } from 'vitest';
import { SETTINGS } from './fixtures.js';
import {
  GAMES_KEY,
  gameOf,
  readGames,
  saveGames,
  withGame,
  withoutGame,
} from '../../src/common/savedGames.js';
import { resumeService, resumedPlan, savedService } from '../../src/hd2d/savedService.js';
import { StopService } from '../../src/hd2d/stops.js';
import { newRecord } from '../../src/hd2d/score.js';

const { gameplay, passengers } = SETTINGS;

/** @returns {import('../../src/hd2d/stops.js').ServicePlan} */
const plan = () => ({
  onBoard: 5,
  stops: [
    { alight: 0, board: 2 },
    { alight: 0, board: 0 },
    { alight: 3, board: 1 },
    { alight: 0, board: 0 },
  ],
});
/** A player at the start of a service of four stops. @param {import('../../src/hd2d/stops.js').ServicePlan} passengersOf */
function player(passengersOf) {
  const stops = ['A', 'B', 'C', 'D'].map((name, k) => ({ name, s: k * 500 }));
  return {
    service: new StopService(stops, passengersOf, gameplay, passengers),
    record: newRecord(),
    redLightsRun: 0,
    collisions: 0,
    overSpeeds: 0,
    jumped: false,
    busZ: 212.5,
    progress: 900,
    drive: { x: 10, y: -20, h: 1.5, trailer: { state: { x: 4, y: -21, h: 1.2 } } },
    rail: null,
  };
}
/** The player two stops further: the first one served, the second one passed, the third one being served. */
function halfway() {
  const one = player(plan());
  Object.assign(one.service.stops[0], { served: true, missed: false });
  Object.assign(one.service.stops[1], { served: false, missed: false });
  one.service.next = 2;
  one.service.onBoard = 7;
  Object.assign(one.record, { served: 1, late: 40 });
  one.redLightsRun = 2;
  const at = { progress: 1000, doorDistance: 0, doorsOpen: true, onRoute: true };
  one.service.update(passengers.interval * 1.5, at);
  return one;
}
/** @returns {import('../../src/common/savedGames.js').SavedGame} */
const saved = (driver = 'a', line = '17') => ({
  driver,
  line,
  route: 0,
  dep: '09:16',
  bus: 'art',
  day: '20261218',
  date: '',
  weather: '',
  time: 34000,
  counted: true,
  ...savedService(halfway()),
});
/** @param {string | null} value */
const storage = (value) => ({ getItem: (/** @type {string} */ key) => (key === GAMES_KEY ? value : null) });

describe('a service saved half-way (ADR 0026)', () => {
  it('goes on with the same stops, passengers and score', () => {
    const before = halfway();
    const game = saved();
    expect(game).toMatchObject({ stops: ['served', 'passed'], nextStop: 'C', terminus: 'D', onBoard: 6 });
    expect(game.place).toEqual({
      x: 10,
      y: -20,
      h: 1.5,
      z: 212.5,
      progress: 900,
      front: 0,
      trailer: { x: 4, y: -21, h: 1.2 },
    });
    const after = player(resumedPlan(plan(), game));
    resumeService(after, game);
    expect(after.service.stops).toEqual(
      before.service.stops.map((stop, k) => ({
        ...stop,
        missed: k > 1 ? false : stop.missed,
        served: k === 0,
      })),
    );
    expect(after.service.request).toEqual({ alight: 2, board: 1 });
    expect(after.service.onBoard).toBe(6);
    expect(after).toMatchObject({ record: before.record, redLightsRun: 2, jumped: false });
    // the people of the stops behind are gone
    expect(resumedPlan(plan(), game).stops.slice(0, 2)).toEqual([
      { alight: 0, board: 0 },
      { alight: 0, board: 0 },
    ]);
  });

  it('keeps a stop missed, and a service that does not count', () => {
    const one = halfway();
    one.service.stops[1].missed = true;
    const game = { ...saved(), ...savedService(one), counted: false };
    const after = player(resumedPlan(plan(), game));
    resumeService(after, game);
    expect(after.service.stops[1].missed).toBe(true);
    expect(after.jumped).toBe(true);
  });

  it('can be saved after the last stop, and on a tram without trailer', () => {
    const one = { ...halfway(), rail: { front: 812 } };
    one.service.advance();
    one.service.advance();
    const game = savedService({ ...one, drive: { ...one.drive, trailer: null } });
    expect(game).toMatchObject({ nextStop: 'D', request: { alight: 0, board: 0 } });
    expect(game.place).toMatchObject({ front: 812, trailer: null });
  });
});

describe('the saved games of a browser', () => {
  it('are one per driver and line, the last one first', () => {
    const games = [saved('a', '17'), saved('b', '17'), saved('a', 'C1')];
    const newer = { ...saved('a', 'C1'), time: 40000 };
    expect(withGame(games, newer)).toEqual([newer, games[0], games[1]]);
    expect(withoutGame(games, { driver: 'a', line: '17' })).toEqual(games.slice(1));
    expect(gameOf(games, { driver: 'b', line: '17' })).toBe(games[1]);
    expect(gameOf(games, { driver: 'b', line: 'C1' })).toBeNull();
  });

  it('are read back, the broken ones dropped', () => {
    const game = saved();
    const { place: _, ...lost } = game;
    const broken = [
      null,
      3,
      lost,
      { ...game, time: -1 },
      { ...game, stops: ['gone'] },
      { ...game, counted: 1 },
    ];
    expect(readGames(storage(JSON.stringify([...broken, game])))).toEqual([game]);
    for (const value of [null, '{', '{}']) expect(readGames(storage(value))).toEqual([]);
    expect(readGames(null)).toEqual([]);
  });

  it('tell when the browser refuses to keep them', () => {
    /** @type {Record<string, string>} */
    const kept = {};
    expect(saveGames({ setItem: (key, value) => void (kept[key] = value) }, [saved()])).toBe(true);
    expect(JSON.parse(kept[GAMES_KEY])).toEqual([saved()]);
    const full = () => {
      throw new Error('full');
    };
    expect(saveGames({ setItem: full }, [])).toBe(false);
    expect(saveGames(null, [])).toBe(false);
  });
});
