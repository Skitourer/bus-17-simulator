// @ts-check
/**
 * Oncoming trams greet the player (asked by the owner): a tram of the traffic that meets the player's vehicle
 * head-on flashes its headlights twice and sounds its gong, once per encounter: every tram, standing or
 * running, of any line (owner's request, 2026-12-21). The buses of the player's own line greet a bus driver
 * the same way, with the headlights only, when running and not right after another greeting (owner's
 * decision, 2026-12-21). Pure logic.
 */

/** @typedef {import('../settings/settings.js').Settings['tramGreeting']} GreetingSettings */
/** @typedef {{x: number, y: number, h: number}} Pose a centre (m) and a heading (rad, 0 = east) */
/**
 * @typedef {object} GreetingState what a player remembers of its encounters
 * @property {Set<string>} meeting trams met head-on at the last check, greeted or not
 * @property {Map<string, number>} greeted when each tram last greeted this player (s, game time)
 * @property {number} last when any tram last greeted this player (s), -Infinity before
 */

/** @returns {GreetingState} */
export function newGreetingState() {
  return { meeting: new Set(), greeted: new Map(), last: -Infinity };
}

/**
 * Whether a tram comes head-on at the player: near, ahead of the player and with the player ahead of it,
 * close to the line of the player's heading (a margin that grows with the distance, for the curves of the
 * track), heading the other way and at least as fast as `minSpeed`.
 * @param {Pose} me @param {Pose & {v: number}} tram @param {GreetingSettings} p
 * @param {number} minSpeed m/s, slowest the vehicle greets at: 0 for a tram, which greets standing too
 */
export function headOn(me, tram, p, minSpeed) {
  const dx = tram.x - me.x,
    dy = tram.y - me.y;
  const distance = Math.hypot(dx, dy);
  if (distance > p.distance || tram.v < minSpeed) return false;
  const ahead = dx * Math.cos(me.h) + dy * Math.sin(me.h),
    across = -dx * Math.sin(me.h) + dy * Math.cos(me.h);
  // the player must also be ahead of the tram: a tram that has passed does not greet any more
  const behindTram = -(dx * Math.cos(tram.h) + dy * Math.sin(tram.h));
  const facing = Math.cos(tram.h - me.h) <= -Math.cos(p.headingTolerance);
  return (
    ahead > 0 && behindTram > 0 && Math.abs(across) <= p.lateralReach + ahead * p.lateralSpread && facing
  );
}

/**
 * The vehicles that greet the player now, among those met head-on now: an encounter greets when it starts
 * (the vehicle was not met head-on at the last check), unless that vehicle greeted this player less than
 * `tramCooldown` ago or any vehicle less than its own player cooldown ago (0 for a tram: every tram met
 * greets, one after the other; a convoy of buses greets once). Updates the state.
 * @param {GreetingState} state
 * @param {ReadonlyMap<string, number>} meetingNow the player cooldown (s) of each vehicle met head-on now, by key
 * @param {number} now game time (s) @param {GreetingSettings} p @returns {string[]}
 */
export function newGreetings(state, meetingNow, now, p) {
  /** @type {string[]} */
  const greet = [];
  for (const [key, playerCooldown] of meetingNow) {
    if (state.meeting.has(key)) continue;
    if (now - (state.greeted.get(key) ?? -Infinity) < p.tramCooldown) continue;
    if (now - state.last < playerCooldown) continue;
    state.greeted.set(key, now);
    state.last = now;
    greet.push(key);
  }
  state.meeting = new Set(meetingNow.keys());
  return greet;
}

/**
 * Whether a vehicle of the traffic greets a player at all, each kind with its own switch: a tram greets every
 * player (#273), a bus of the fleet only a player driving a bus of the same line (owner's decision,
 * 2026-12-21: colleagues of the same line greet each other).
 * @param {{tram: boolean, line: string}} vehicle @param {{tram: boolean, line: string}} player
 * @param {{trams: number, buses: number}} enabled switches, 1 on and 0 off
 */
export function mayGreet(vehicle, player, enabled) {
  if (vehicle.tram) return enabled.trams === 1;
  return enabled.buses === 1 && !player.tram && vehicle.line === player.line;
}

/**
 * Brightness of the headlight flash (0 or 1) `elapsed` seconds after the greeting: `blinks` blinks of
 * `blinkOn` seconds, `blinkOff` seconds apart.
 * @param {number} elapsed (s) @param {GreetingSettings} p
 */
export function flashLevel(elapsed, p) {
  if (elapsed < 0 || elapsed >= flashLength(p)) return 0;
  return elapsed % (p.blinkOn + p.blinkOff) < p.blinkOn ? 1 : 0;
}

/** Length of a whole headlight flash, from the first blink to the end of the last (s). @param {GreetingSettings} p */
export function flashLength(p) {
  return p.blinks * (p.blinkOn + p.blinkOff) - p.blinkOff;
}

/**
 * Gain of the greeting gong heard by the player: full up to `fullVolumeDistance`, then falling with the
 * distance (inverse law of a point source).
 * @param {number} distance (m) @param {GreetingSettings} p
 */
export function greetingGain(distance, p) {
  return p.gongGain * Math.min(1, p.fullVolumeDistance / Math.max(distance, 1e-3));
}
