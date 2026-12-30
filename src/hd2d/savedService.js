// @ts-check
/**
 * A service of the career put in a saved game and back (ADR 0026): its stops, its passengers and its score. The
 * traffic, the lights and the people of the city are not saved. Pure logic, no DOM and no WebGL.
 */

/** @typedef {import('../common/savedGames.js').SavedGame} SavedGame */
/** @typedef {import('./stops.js').StopService} StopService */

/**
 * What a saved game needs of a player.
 * @typedef {object} Driven
 * @property {StopService} service @property {import('./score.js').ServiceRecord} record
 * @property {number} redLightsRun @property {number} collisions @property {number} overSpeeds
 * @property {boolean} jumped @property {number} busZ @property {number} progress
 * @property {{x: number, y: number, h: number, trailer: {state: import('../common/savedGames.js').Pose} | null}} drive
 * @property {{front: number} | null} rail
 */

/** The part of a saved game that comes from the player. @param {Driven} one */
export function savedService(one) {
  const { service, drive } = one;
  const { stops, next } = service;
  return {
    place: {
      x: drive.x,
      y: drive.y,
      h: drive.h,
      z: one.busZ,
      progress: one.progress,
      front: one.rail?.front ?? 0,
      trailer: drive.trailer ? { ...drive.trailer.state } : null,
    },
    stops: stops
      .slice(0, next)
      .map((stop) =>
        stop.served
          ? /** @type {const} */ ('served')
          : stop.missed
            ? /** @type {const} */ ('missed')
            : /** @type {const} */ ('passed'),
      ),
    stopCount: stops.length,
    onBoard: service.onBoard,
    request: { ...service.request },
    record: { ...one.record },
    faults: { redLights: one.redLightsRun, bumps: one.collisions, overSpeeds: one.overSpeeds },
    nextStop: stops[Math.min(next, stops.length - 1)].name,
    terminus: stops[stops.length - 1].name,
  };
}

/**
 * The passengers of a service resumed: nobody waits any more at the stops behind, and an exchange cut short
 * goes on with the people left.
 * @param {import('./stops.js').ServicePlan} plan left as it is @param {SavedGame} game
 * @returns {import('./stops.js').ServicePlan}
 */
export function resumedPlan(plan, game) {
  const next = game.stops.length;
  return {
    onBoard: game.onBoard,
    stops: plan.stops.map((request, k) =>
      k < next ? { alight: 0, board: 0 } : k === next ? { ...game.request } : request,
    ),
  };
}

/** Put the stops and the score of a saved game back. @param {Driven} one changed in place @param {SavedGame} game */
export function resumeService(one, game) {
  const { service } = one;
  service.next = game.stops.length;
  service.stops.forEach((stop, k) => {
    stop.served = game.stops[k] === 'served';
    stop.missed = game.stops[k] === 'missed';
  });
  Object.assign(one.record, game.record);
  one.redLightsRun = game.faults.redLights;
  one.collisions = game.faults.bumps;
  one.overSpeeds = game.faults.overSpeeds;
  one.jumped = !game.counted;
}
