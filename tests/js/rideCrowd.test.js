// @ts-check
import { describe, expect, it } from 'vitest';
import { RideCrowd, onBoardAfter } from '../../src/hd2d/rideCrowd.js';
import { busPlan, tramPlan } from '../../src/hd2d/ridePlan.js';
import { tramGeometry } from '../../src/hd2d/tram.js';
import { SETTINGS } from './fixtures.js';

const p = SETTINGS.ride.inside;
const people = { looks: 12, walkSpeed: 1.3, interval: 1 };
const bus = busPlan(SETTINGS.bus),
  tram = tramPlan(SETTINGS.tramCar, tramGeometry(SETTINGS.tramCar, SETTINGS.bus).tram);

/** @param {RideCrowd} crowd @param {number} seconds @param {{u: number, r: number} | null} player @param {boolean} open */
function pass(crowd, seconds, player, open) {
  for (let t = 0; t < seconds; t += 0.05) crowd.update(0.05, player, open);
}
/** @param {RideCrowd} crowd */
const looks = (crowd) => crowd.riders.map(({ look, u, r }) => ({ look, u, r }));

describe('onBoardAfter', () => {
  it('counts the exchanges up to a stop', () => {
    const service = {
      onBoard: 5,
      stops: [
        { alight: 0, board: 3 },
        { alight: 2, board: 1 },
        { alight: 7, board: 0 },
      ],
    };
    expect([-1, 0, 1, 2].map((stop) => onBoardAfter(service, stop))).toEqual([5, 8, 7, 0]);
  });
});

describe('RideCrowd', () => {
  it('is the same for a service, seated and standing, each at its own place, and stays put between stops', () => {
    const [one, two] = [0, 1].map(() => new RideCrowd(tram, p, people, 42));
    one.fill(30, null);
    two.fill(30, null);
    expect(looks(one)).toEqual(looks(two));
    expect(new Set(one.riders.map((rider) => rider.place)).size).toBe(30);
    expect(one.riders.some((rider) => rider.place.seated)).toBe(true);
    expect(one.standing().length).toBeGreaterThan(0);
    pass(one, 60, { u: 10, r: 0 }, false);
    expect(looks(one)).toEqual(looks(two));
  });

  it('never shows more people than places, nor anyone standing where the player is', () => {
    const player = bus.places.filter((place) => !place.seated)[0];
    const crowd = new RideCrowd(bus, p, people, 7);
    crowd.fill(500, player);
    expect(crowd.riders.length).toBeLessThan(500);
    for (const at of crowd.standing())
      expect(Math.hypot(at.u - player.u, at.r - player.r)).toBeGreaterThan(p.radius + p.passengerRadius);
  });

  it('exchanges people at a stop, by the doors', () => {
    const crowd = new RideCrowd(tram, p, people, 3);
    crowd.fill(20, null);
    const before = new Set(crowd.riders);
    crowd.exchange(6, 4, 1, null);
    expect(crowd.visible().length).toBe(20);
    pass(crowd, 25, null, true);
    expect(crowd.riders.length).toBe(18);
    expect(crowd.riders.filter((rider) => !before.has(rider)).length).toBe(4);
    for (const rider of crowd.riders) expect(rider).toMatchObject({ u: rider.place.u, r: rider.place.r });
  });

  it('nobody goes through a door that has shut', () => {
    const crowd = new RideCrowd(bus, p, people, 3);
    crowd.fill(10, null);
    crowd.exchange(3, 3, 1, null);
    crowd.update(0.05, null, false);
    expect(crowd.riders.length).toBe(7);
    pass(crowd, 25, null, false);
    expect(crowd.riders.every((rider) => rider.way.length === 0)).toBe(true);
  });

  it('waits a little behind the player, then squeezes past', () => {
    const crowd = new RideCrowd(bus, p, people, 5);
    crowd.fill(1, null);
    const [rider] = crowd.riders;
    crowd.exchange(1, 0, 1, null);
    const door = rider.way[1].u;
    const player = { u: (rider.u + door) / 2, r: 0 };
    pass(crowd, 0.5 + p.patience, player, true);
    expect(crowd.riders.length).toBe(1);
    pass(crowd, 30, player, true);
    expect(crowd.riders.length).toBe(0);
  });

  it('never settles on the player: a standing place is taken once it has left', () => {
    const crowd = new RideCrowd(bus, { ...p, standingShare: 1 }, people, 5);
    crowd.exchange(0, 1, 1, null);
    const [rider] = crowd.riders;
    pass(crowd, 30, rider.place, true);
    expect(crowd.standing()).toEqual([]);
    pass(crowd, 10, { u: 0, r: 0 }, true);
    expect(crowd.standing().length).toBe(1);
  });

  it('walks facing its way, and stands still at its place', () => {
    const crowd = new RideCrowd(bus, p, people, 3);
    crowd.fill(20, null);
    crowd.exchange(1, 0, 1, null);
    const rider = /** @type {import('../../src/hd2d/rideCrowd.js').Rider} */ (
      crowd.riders.find((q) => q.leaving)
    );
    const { u, r } = rider;
    crowd.update(0.1, null, true);
    expect(rider.moving).toBe(true);
    expect(rider.walked).toBeCloseTo(people.walkSpeed * 0.1);
    expect(Math.atan2(r - rider.r, rider.u - u)).toBeCloseTo(rider.h);
    expect(crowd.riders.filter((q) => !q.leaving).some((q) => q.moving)).toBe(false);
  });
});
