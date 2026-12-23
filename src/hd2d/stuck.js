// @ts-check
/**
 * Whether the bus of a player is stuck or off the road (#281): a phone then shows the button that puts it back
 * on its route, which a keyboard has on R at any time (asked by the owner, 2026-12-23). Pure logic.
 */

/** @typedef {import('../settings/settings.js').Settings['stuck']} StuckSettings */
/**
 * @typedef {object} BusState what the check needs of the bus at one step
 * @property {number} x m @property {number} y m
 * @property {boolean} pushing the driver asks the bus to move, forward or back
 * @property {boolean} doorsClosed
 * @property {boolean} onRoad on a carriageway, a bridge or in a tunnel
 * @property {number} routeDistance m, to the nearest point of the route
 */

export class StuckWatch {
  /** @param {StuckSettings} p */
  constructor(p) {
    this.p = p;
    /** where the bus last moved from @type {{x: number, y: number} | null} */
    this.from = null;
    /** time spent pushing without leaving that place (s) */
    this.pushed = 0;
    /** time spent off the road (s) */
    this.offRoad = 0;
  }

  /** The bus is fine: as at the start, or once put back on its route. */
  reset() {
    this.from = null;
    this.pushed = 0;
    this.offRoad = 0;
  }

  /**
   * One step of the game. The time spent pushing stays when the driver lets the pedal go, to reach the
   * button or to try backwards; moving away or opening the doors clears it.
   * @param {number} dt @param {BusState} bus @returns {boolean} whether the bus needs putting back
   */
  update(dt, bus) {
    if (!bus.doorsClosed) {
      this.reset();
      return false;
    }
    if (!this.from || Math.hypot(bus.x - this.from.x, bus.y - this.from.y) > this.p.radius) {
      this.from = { x: bus.x, y: bus.y };
      this.pushed = 0;
    }
    if (bus.pushing) this.pushed += dt;
    // bus stations and forecourts on the route have no road drawn: near the route is as good as on a road
    const lost = !bus.onRoad && bus.routeDistance > this.p.routeReach;
    this.offRoad = lost ? this.offRoad + dt : 0;
    return this.pushed >= this.p.pushDelay || this.offRoad >= this.p.offRoadDelay;
  }
}
