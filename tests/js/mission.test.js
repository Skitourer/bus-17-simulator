// @ts-check
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MISSIONS, missionAfter, missionBefore, missionOf } from '../../src/common/missions.js';
import { Mission, arrowTo, timeLeft } from '../../src/hd2d/mission.js';
import { Circuit } from '../../src/hd2d/circuit.js';
import { Repair } from '../../src/hd2d/repair.js';
import { puffsAt } from '../../src/hd2d/smoke.js';
import { SETTINGS as S } from './fixtures.js';

const P = { ...S.arcade.mission, time: 100, hurry: 30, bumps: 3 };

const REPAIR = {
  ...S.arcade.repair,
  cables: 2,
  sweepTime: 2,
  faster: 1,
  green: 0.2,
  amber: 0.1,
  missPenalty: 5,
};
/** A mission whose call is heard. @param {Partial<typeof P>} [changes] */
function started(changes) {
  const mission = new Mission({ ...P, ...changes }, [new Repair(REPAIR, () => 0.5)]);
  mission.answer();
  return mission;
}
/** Every cable plugged in, a second each. @param {Mission} mission */
function repairAll(mission) {
  for (let k = 0; k < REPAIR.cables; k++) {
    mission.update(1, true);
    expect(mission.act()).toBe('done');
  }
}

describe('Mission', () => {
  it('starts the time once the call is heard', () => {
    const mission = new Mission(P, [new Repair(REPAIR, () => 0.5)]);
    expect([mission.update(10, false), mission.left, mission.holding]).toEqual([false, 100, true]);
    mission.answer();
    mission.update(10, false);
    expect([mission.left, mission.holding, mission.running]).toEqual([90, false, true]);
  });

  it('ends late when the time is over, and only once', () => {
    const mission = started();
    expect(mission.update(69, false)).toBe(false);
    expect(mission.hurried).toBe(false);
    expect(mission.update(1, false)).toBe(false);
    expect(mission.hurried).toBe(true);
    expect(mission.update(31, false)).toBe(true);
    expect([mission.state, mission.left, mission.stars]).toEqual(['late', 0, 0]);
    expect(mission.update(1, true)).toBe(false);
    expect(mission.state).toBe('late');
  });

  it('is won once every cable is plugged in, and keeps the time left', () => {
    const mission = started();
    mission.update(60, false);
    expect(mission.act()).toBe('nothing');
    repairAll(mission);
    expect([mission.state, mission.left, mission.holding]).toEqual(['won', 38, false]);
    expect([mission.update(50, true), mission.left]).toEqual([false, 38]);
  });

  it('loses time at each miss, and may be late for that', () => {
    const mission = started();
    mission.update(94.5, false);
    mission.update(0.1, true);
    expect([mission.act(), mission.state]).toEqual(['miss', 'working']);
    expect(mission.left).toBeCloseTo(0.4);
    expect([mission.act(), mission.state, mission.left]).toEqual(['miss', 'late', 0]);
  });

  it('gives a star for the repair, one for the time, one for more time without bumps', () => {
    const stars = { secondStarTime: 20, thirdStarTime: 45, thirdStarBumps: 1 };
    /** @param {number} left when the repair is over @param {number} bumps */
    const won = (left, bumps) => {
      const mission = started(stars);
      for (let k = 0; k < bumps; k++) mission.bump({ bumps: 0 });
      mission.update(100 - left - REPAIR.cables, false);
      repairAll(mission);
      return mission.stars;
    };
    expect([won(19, 0), won(20, 5), won(44, 0), won(45, 1), won(45, 2)]).toEqual([1, 2, 2, 3, 2]);
  });

  it('breaks a car after its bumps, each car with its own', () => {
    const mission = started();
    const first = { bumps: 0 },
      second = { bumps: 0 };
    expect([mission.bump(first), mission.bump(first)]).toEqual([false, false]);
    expect([mission.health(first), mission.health(second)]).toEqual([1, 3]);
    expect(mission.bump(first)).toBe(true);
    expect([mission.health(first), mission.broken]).toEqual([0, 1]);
    // what hits a wreck changes nothing
    expect(mission.bump(first)).toBe(false);
    mission.bump(second);
    expect([mission.broken, mission.bumps]).toEqual([1, 4]);
  });

  it('counts no bump once the player is at the bus', () => {
    const mission = started();
    mission.update(1, true);
    const car = { bumps: P.bumps - 1 };
    expect(mission.bump(car)).toBe(false);
    expect(car.bumps).toBe(P.bumps - 1);
  });
});

describe('a mission with several places', () => {
  it('goes on to the next place, and is won at the last one', () => {
    const mission = new Mission(P, [new Repair({ ...REPAIR, cables: 1 }, () => 0.5), null, null]);
    mission.answer();
    mission.update(1, true);
    expect([mission.act(), mission.state, mission.step]).toEqual(['done', 'running', 1]);
    mission.update(1, false);
    mission.update(1, true);
    expect([mission.state, mission.step, mission.holding]).toEqual(['running', 2, false]);
    mission.update(1, true);
    expect([mission.state, mission.stars]).toEqual(['won', 3]);
  });

  it('keeps its third star for a clean job', () => {
    const mission = new Mission(P, [null]);
    mission.answer();
    mission.knock();
    mission.spoiled = true;
    mission.update(1, true);
    expect([mission.bumps, mission.stars]).toEqual([1, 2]);
    mission.knock();
    expect(mission.bumps).toBe(1);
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
  /** The stops of a route, in order. @param {string} id of the line @param {number} [route] */
  function stopsOf(id, route = 0) {
    const file = new URL(`../../data/grenoble/lines/${id}.json`, import.meta.url);
    /** @type {import('../../src/common/types.js').LineData} */
    const line = JSON.parse(readFileSync(file, 'utf8'));
    return line.routes[route].stops.map((stop) => stop.name);
  }

  it('start and take place at stops of their lines', () => {
    for (const { start, broken, visits = [], chase } of MISSIONS) {
      for (const { stop, line } of [start, ...visits]) expect(stopsOf(line)).toContain(stop);
      if (broken) expect(stopsOf(broken.line, broken.route)).toContain(broken.stop);
      if (!chase) continue;
      const [from, before] = [chase.from, chase.before].map((stop) =>
        stopsOf(chase.line, chase.route).indexOf(stop),
      );
      expect(from).toBeGreaterThanOrEqual(0);
      // there are stops between them to board it
      expect(before).toBeGreaterThan(from + 1);
    }
  });

  it('are found by the id of the address', () => {
    expect(missionOf('nap')?.broken?.line).toBe('17');
    expect([missionOf(''), missionOf('moon'), missionOf(null)]).toEqual([null, null, null]);
  });

  it('open one after the other', () => {
    const [first, second] = MISSIONS;
    const won = { left: 10, stars: 1 };
    expect([missionBefore(first, {}), missionBefore(second, {})]).toEqual([null, first]);
    expect([missionAfter(first.id), missionAfter(MISSIONS[MISSIONS.length - 1].id)]).toEqual([second, null]);
    expect(missionBefore(second, { [first.id]: won })).toBeNull();
    expect(missionBefore(second, { [second.id]: won })).toBeNull();
  });
});

describe('a mission with a circuit to mend', () => {
  /** @param {number} stuck share of pieces already in place */
  const withCircuit = (stuck) => {
    const p = { ...S.arcade.circuit, stuck, firstWait: 3, pieceTime: 1, missPenalty: 5 };
    const mission = new Mission(P, [new Circuit(p, () => 0.5)]);
    mission.answer();
    mission.update(1, true);
    return mission;
  };

  it('is won when the current gets to the motor', () => {
    const mission = withCircuit(1);
    for (let k = 0; k < 100 && mission.holding; k++) expect(mission.update(0.1, true)).toBe(false);
    expect([mission.state, mission.stars]).toEqual(['won', 3]);
  });

  it('loses time at each fuse blown, and none for a piece that turns', () => {
    const mission = withCircuit(0);
    expect([mission.act(), mission.left]).toEqual(['done', 99]);
    while (!mission.mistakes) mission.update(1, true);
    const seconds = Math.round(100 - 5 - mission.left);
    expect(seconds).toBeGreaterThan(1);
    expect(mission.left).toBe(100 - 5 - seconds);
    expect(mission.state).toBe('working');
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
