// @ts-check
/**
 * The police of a mission of the arcade mode (ADR 0027): a few cars of the traffic are police cars, and one that sees the
 * player run a red light makes it stand still for a while. The player is always told first that the police is near.
 * Pure logic: the drawing, the messages and the brakes are the caller's.
 */

/** @typedef {import('../settings/settings.js').Settings['arcade']['police']} PoliceSettings */
/** @typedef {{x: number, y: number, bike: boolean, police?: boolean, gone?: boolean}} PatrolCar a vehicle of the traffic */
/** @typedef {{x: number, y: number}} Point */

/** @param {Point} a @param {Point} b */
const between = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/**
 * Keep `cars` police cars in the traffic around the player: one left far behind becomes a car like the others, and one
 * too far to be seen changing takes over, the nearest to where the player goes.
 * @param {readonly PatrolCar[]} vehicles changed in place @param {Point} player @param {Point} ahead @param {PoliceSettings} p
 */
export function patrol(vehicles, player, ahead, p) {
  for (const car of vehicles) if (car.police && between(car, player) > p.farReach) car.police = false;
  const missing = p.cars - vehicles.filter((car) => car.police).length;
  if (missing <= 0) return;
  const unseen = vehicles.filter((car) => {
    const distance = between(car, player);
    return !car.bike && !car.gone && !car.police && distance >= p.hideReach && distance <= p.farReach;
  });
  unseen.sort((a, b) => between(a, ahead) - between(b, ahead));
  for (const car of unseen.slice(0, missing)) car.police = true;
}

/** Distance to the nearest police car, Infinity without one. @param {readonly PatrolCar[]} vehicles @param {Point} player */
export function policeDistance(vehicles, player) {
  return Math.min(Infinity, ...vehicles.filter((car) => car.police).map((car) => between(car, player)));
}

export class Police {
  /** @param {PoliceSettings} p */
  constructor(p) {
    this.p = p;
    /** fines of the mission */
    this.fines = 0;
    /** time the player still has to stand still (s) */
    this.held = 0;
    /** time since the player is told that the police is near (s), null when it is not */
    this.told = /** @type {number | null} */ (null);
  }

  /** Whether the player is told that the police is near. */
  get near() {
    return this.told !== null;
  }

  /**
   * One step at the wheel; true when the player has just been fined.
   * @param {number} dt @param {number} distance to the nearest police car (m) @param {boolean} ranRed whether the car
   *   crossed the line of a red light at this step
   */
  update(dt, distance, ranRed) {
    this.held = Math.max(0, this.held - dt);
    this.told = distance <= this.p.alertReach ? (this.told ?? 0) + dt : null;
    const warned = this.told !== null && this.told >= this.p.notice;
    if (!ranRed || !warned || this.held > 0 || distance > this.p.fineReach) return false;
    this.fines++;
    this.held = this.p.stopTime;
    return true;
  }

  /** Nobody at the wheel: nothing to tell. */
  rest() {
    this.told = null;
  }
}
