// @ts-check
import { describe, expect, it } from 'vitest';
import { departuresNear, gameQuery, keptDeparture, parseMenuState } from '../../src/common/seats.js';
import { seatsParam } from '../../src/common/service.js';

const deps = [
  { time: '07:00', route: 0 },
  { time: '07:20', route: 0 },
  { time: '07:20', route: 1 },
  { time: '07:40', route: 0 },
  { time: '08:30', route: 0 },
];

describe('departuresNear (#51)', () => {
  it('keeps the departures within the window of the first player', () => {
    expect(departuresNear(deps, '07:30', 20 * 60, []).map((d) => d.time)).toEqual([
      '07:20',
      '07:20',
      '07:40',
    ]);
  });

  it('leaves out the departures the other players have', () => {
    const offered = departuresNear(deps, '07:30', 20 * 60, [{ time: '07:20', route: 1 }]);
    expect(offered).toEqual([
      { time: '07:20', route: 0 },
      { time: '07:40', route: 0 },
    ]);
  });
});

describe('keptDeparture (#51)', () => {
  it('keeps the own departure while it is offered, else takes the nearest one', () => {
    expect(keptDeparture(deps, { time: '07:40', route: 0 }, '07:00')).toEqual({ time: '07:40', route: 0 });
    expect(keptDeparture(deps, { time: '09:00', route: 0 }, '07:35')).toEqual({ time: '07:40', route: 0 });
    expect(keptDeparture([], { time: '07:40', route: 0 }, '07:35')).toBeNull();
  });
});

describe('gameQuery (#51)', () => {
  it('gives every player its seat, read back by the game', () => {
    const seats = [
      { line: '17', route: 1, dep: '07:32', bus: 'art' },
      { line: 'A', route: 0, dep: '07:40', bus: 'std' },
    ];
    const query = gameQuery({ day: '20261218', date: '20260704' }, seats, (line) => line === 'A');
    const q = new URLSearchParams(query);
    expect(seatsParam(q)).toEqual([
      { line: '17', route: 1, dep: '07:32', bus: 'art' },
      { line: 'A', route: 0, dep: '07:40', bus: 'tram' },
    ]);
    expect(q.get('day')).toBe('20261218');
    expect(q.get('date')).toBe('20260704');
    expect(q.getAll('day')).toHaveLength(1);
  });

  it('keeps the address of a solo game', () => {
    const query = gameQuery(
      { day: '20261218', date: '' },
      [{ line: '17', route: 0, dep: '07:32', bus: 'std' }],
      () => false,
    );
    expect(query).toBe('line=17&route=0&day=20261218&date=&dep=07%3A32&bus=std');
  });

  it('passes the weather chosen in the menu, none when drawn for the date (#78)', () => {
    const seat = [{ line: '17', route: 0, dep: '07:32', bus: 'std' }];
    const q = new URLSearchParams(
      gameQuery({ day: '20261218', date: '', weather: 'snow' }, seat, () => false),
    );
    expect(q.get('weather')).toBe('snow');
    expect(gameQuery({ day: '20261218', date: '', weather: '' }, seat, () => false)).not.toContain('weather');
  });
});

describe('gameQuery, pedestrian mode (#205)', () => {
  const seat = [{ line: 'A', route: 0, dep: '07:32', bus: 'std' }];
  it('writes the pedestrian mode, read back by the game', () => {
    const query = gameQuery({ day: '20261218', date: '', mode: 'walk' }, seat, () => true);
    const q = new URLSearchParams(query);
    expect(q.get('mode')).toBe('walk');
    expect(seatsParam(q)).toEqual([{ line: 'A', route: 0, dep: '07:32', bus: 'tram' }]);
  });

  it('writes the arcade mode, which starts on foot too (ADR 0027)', () => {
    const start = { mode: 'arcade', stop: 'Gares', time: '07:51:00' };
    const q = new URLSearchParams(gameQuery({ day: '20261218', date: '', ...start }, seat, () => false));
    expect([q.get('mode'), q.get('stop'), q.get('time')]).toEqual(['arcade', 'Gares', '07:51:00']);
    expect(q.has('mission')).toBe(false);
    const mission = gameQuery({ day: '20261218', date: '', ...start, mission: 'nap' }, seat, () => false);
    expect(new URLSearchParams(mission).get('mission')).toBe('nap');
  });

  it('writes the start stop and the game clock on foot only', () => {
    const start = { stop: "Grand'place", time: '07:51:00' };
    const q = new URLSearchParams(
      gameQuery({ day: '20261218', date: '', mode: 'walk', ...start }, seat, () => true),
    );
    expect([q.get('stop'), q.get('time')]).toEqual(["Grand'place", '07:51:00']);
    expect(gameQuery({ day: '20261218', date: '', mode: 'drive', ...start }, seat, () => false)).toBe(
      gameQuery({ day: '20261218', date: '' }, seat, () => false),
    );
  });

  it('leaves the address of a driven game as it was', () => {
    expect(gameQuery({ day: '20261218', date: '', mode: 'drive' }, seat, () => false)).toBe(
      gameQuery({ day: '20261218', date: '' }, seat, () => false),
    );
  });
});

describe('parseMenuState (#51)', () => {
  it('keeps the mode chosen in the menu, driving by default (#205)', () => {
    expect(parseMenuState({ mode: 'walk' }).mode).toBe('walk');
    expect(parseMenuState({ mode: 'arcade' }).mode).toBe('arcade');
    expect(parseMenuState({ mode: 'swim' }).mode).toBe('drive');
    expect(parseMenuState(null).mode).toBe('drive');
  });

  it('keeps the start stop of each line and direction on foot (#205)', () => {
    expect(parseMenuState({ startStops: { '17:0': 'Les Mûriers', 'A:1': 3 } }).startStops).toEqual({
      '17:0': 'Les Mûriers',
    });
    expect(parseMenuState({ startStops: ['x'] }).startStops).toEqual({});
    expect(parseMenuState(null).startStops).toEqual({});
  });

  it('reads an entry of a solo menu as the first player', () => {
    const state = parseMenuState({ line: 'C1', direction: 0, bus: 'art', season: 'winter' });
    expect(state.count).toBe(1);
    expect(state.seats[0]).toEqual({ line: 'C1', direction: 0, bus: 'art', dep: '', route: -1 });
    expect(state.seats[3].line).toBe('C1');
    expect(state.season).toBe('winter');
    expect(parseMenuState({ weather: 'rain' }).weather).toBe('rain');
    expect(parseMenuState({ weather: 3 }).weather).toBe('');
  });

  it('reads the players of a split-screen menu and clamps their number', () => {
    const state = parseMenuState({
      count: 9,
      seats: [{ line: '17' }, { line: 'A', direction: 1, bus: 'x' }],
    });
    expect(state.count).toBe(4);
    expect(state.seats.map((s) => s.line)).toEqual(['17', 'A', '17', '17']);
    expect(state.seats[1].bus).toBe('std');
  });

  it('falls back on defaults for broken data', () => {
    const state = parseMenuState('nope');
    expect(state).toMatchObject({ count: 1, season: '', customDate: '' });
    expect(state.seats[0].line).toBe('17');
    expect(parseMenuState({ customDate: '2026-01-01', count: 0 })).toMatchObject({
      count: 1,
      customDate: '',
    });
  });
});
