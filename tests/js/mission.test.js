// @ts-check
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ARCADE_PLACES } from '../../src/common/arcadeStart.js';
import { MISSIONS, missionOf } from '../../src/common/missions.js';
import { Mission, arrowTo, timeLeft } from '../../src/hd2d/mission.js';
import { puffsAt } from '../../src/hd2d/smoke.js';
import { SETTINGS as S } from './fixtures.js';

const P = { ...S.arcade.mission, time: 100, hurry: 30, bumps: 3 };

describe('Mission', () => {
  it('ends late when the time is over, and only once', () => {
    const mission = new Mission(P);
    expect(mission.update(69, false)).toBe(false);
    expect(mission.hurried).toBe(false);
    expect(mission.update(1, false)).toBe(false);
    expect(mission.hurried).toBe(true);
    expect(mission.update(31, false)).toBe(true);
    expect([mission.state, mission.left]).toEqual(['late', 0]);
    expect(mission.update(1, true)).toBe(false);
    expect(mission.state).toBe('late');
  });

  it('is won at the bus, even on the last step, and keeps the time left', () => {
    const early = new Mission(P);
    early.update(60, false);
    expect(early.update(0.5, true)).toBe(true);
    expect([early.state, early.left]).toEqual(['reached', 39.5]);
    const last = new Mission(P);
    last.update(200, true);
    expect(last.state).toBe('reached');
  });

  it('breaks a car after its bumps, each car with its own', () => {
    const mission = new Mission(P);
    const first = { bumps: 0 },
      second = { bumps: 0 };
    expect([mission.bump(first), mission.bump(first)]).toEqual([false, false]);
    expect([mission.health(first), mission.health(second)]).toEqual([1, 3]);
    expect(mission.bump(first)).toBe(true);
    expect([mission.health(first), mission.broken]).toEqual([0, 1]);
    // what hits a wreck changes nothing
    expect(mission.bump(first)).toBe(false);
    expect(mission.broken).toBe(1);
  });

  it('counts no bump once it has ended', () => {
    const mission = new Mission(P);
    mission.update(1, true);
    const car = { bumps: P.bumps - 1 };
    expect(mission.bump(car)).toBe(false);
    expect(car.bumps).toBe(P.bumps - 1);
  });
});

describe('timeLeft', () => {
  it('shows 0:00 at the very end only', () => {
    expect([210, 59.2, 60, 0.1, 0].map(timeLeft)).toEqual(['3:30', '1:00', '1:00', '0:01', '0:00']);
  });
});

describe('arrowTo', () => {
  it('points from the way the player looks', () => {
    expect(arrowTo(0, 10, Math.PI / 2)).toBe('↑');
    expect(arrowTo(10, 0, Math.PI / 2)).toBe('→');
    expect(arrowTo(-10, 0, Math.PI / 2)).toBe('←');
    expect(arrowTo(0, -10, Math.PI / 2 + 4 * Math.PI)).toBe('↓');
    expect(arrowTo(10, 10, 0)).toBe('↖');
  });
});

describe('the missions', () => {
  it('start at a place of the menu and end at a stop of the route', () => {
    for (const { start, broken } of MISSIONS) {
      expect(ARCADE_PLACES).toContainEqual(start);
      const file = new URL(`../../data/grenoble/lines/${broken.line}.json`, import.meta.url);
      /** @type {import('../../src/common/types.js').LineData} */
      const line = JSON.parse(readFileSync(file, 'utf8'));
      expect(line.routes[broken.route].stops.map((stop) => stop.name)).toContain(broken.stop);
    }
  });

  it('are found by the id of the address', () => {
    expect(missionOf('nap')?.broken.line).toBe('17');
    expect([missionOf(''), missionOf('moon'), missionOf(null)]).toEqual([null, null, null]);
  });
});

describe('puffsAt', () => {
  it('rises from the engine, swells and turns pale', () => {
    const from = { x: 5, y: 7, z: 200 };
    const p = { ...S.arcade.smoke, puffs: 8 };
    const puffs = puffsAt(from, 0, p);
    expect(puffs).toHaveLength(8);
    expect(puffs[0]).toMatchObject({ z: 200, size: p.startSize, stage: 0 });
    for (let k = 1; k < 8; k++) {
      expect(puffs[k].z).toBeGreaterThan(puffs[k - 1].z);
      expect(puffs[k].size).toBeGreaterThan(puffs[k - 1].size);
    }
    expect(puffs[7].stage).toBe(3);
    expect(puffs[7].z).toBeLessThan(200 + p.rise);
  });
});
