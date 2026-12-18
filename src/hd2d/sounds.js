// @ts-check
/**
 * Sound rules of the game: engine rate from the speed and the throttle, master volume from the player's
 * choice, and which events ring (doors, stop request). Pure logic; src/hd2d/audio.js plays them.
 */

/** @typedef {import('../settings/settings.js').Settings['audio']} AudioSettings */

/**
 * Engine sound: the idling recording played faster with the speed (the engine turns faster), louder and
 * brighter when the driver accelerates.
 * @param {number} speed m/s (either way) @param {number} throttle 0 (idle) to 1 (accelerating)
 * @param {AudioSettings} p
 * @returns {{rate: number, gain: number, cutoff: number}} playback rate, ratio, Hz
 */
export function engineTone(speed, throttle, p) {
  const pace = Math.min(1, Math.abs(speed) / p.engineTopSpeed);
  const push = Math.min(1, Math.max(0, throttle));
  return {
    rate: 1 + (p.engineTopRate - 1) * pace + p.engineLoadRate * push,
    gain: p.engineIdleGain + (p.engineLoadGain - p.engineIdleGain) * Math.max(push, pace * 0.5),
    cutoff: p.engineCutoffHz * (1 + push),
  };
}

/**
 * Master gain of a volume choice of the settings screen.
 * @param {'off' | 'low' | 'medium' | 'high'} volume @param {AudioSettings} p
 */
export function masterGain(volume, p) {
  if (volume === 'off') return 0;
  return volume === 'low' ? p.volumeLow : volume === 'high' ? p.volumeHigh : p.volumeMedium;
}

/**
 * Gain of the menu music: the master volume of the settings, lowered to stay in the background.
 * @param {'off' | 'low' | 'medium' | 'high'} volume @param {AudioSettings} p
 */
export function menuMusicGain(volume, p) {
  return masterGain(volume, p) * p.menuMusicGain;
}

/**
 * Where the music goes on when a page opens: the position stored by the previous page, in seconds, or the
 * start when there is none or it is not a valid position.
 * @param {string | null} stored
 */
export function musicResumeTime(stored) {
  const seconds = Number(stored);
  return stored !== null && Number.isFinite(seconds) && seconds >= 0 ? seconds : 0;
}

/**
 * Sound of the doors on a change of their state: the hiss of the air when they start to open, the warning
 * beeps when they start to close; null otherwise.
 * @param {string} before state at the last frame @param {string} now
 * @returns {'open' | 'close' | null}
 */
export function doorSound(before, now) {
  if (before === now) return null;
  if (now === 'opening') return 'open';
  if (now === 'closing') return 'close';
  return null;
}

/**
 * Whether the stop request bell rings: someone on board has just asked for the next stop.
 * @param {number} before people getting off at the next stop, at the last frame @param {number} now
 */
export function stopBell(before, now) {
  return before <= 0 && now > 0;
}

/**
 * Tram sounds of this frame (#139): the whine of the traction motors rising with the speed, louder under
 * power; the rolling of the wheels on the rails, louder and brighter with the speed; the squeal of the
 * brakes at low speed.
 * @param {number} speed m/s @param {number} throttle 0 to 1 @param {boolean} braking @param {AudioSettings} p
 * @returns {{whineHz: number, whineGain: number, rollGain: number, rollCutoff: number, squealGain: number}}
 */
export function tramTone(speed, throttle, braking, p) {
  const pace = Math.min(1, Math.abs(speed) / p.tramTopSpeed);
  const push = Math.min(1, Math.max(0, throttle));
  // the motors also sing when they brake (electric braking), more softly
  const load = Math.max(push, braking ? 0.5 : 0);
  const moving = Math.abs(speed) > 0.1;
  return {
    whineHz: p.tramWhineLowHz + (p.tramWhineHighHz - p.tramWhineLowHz) * pace,
    whineGain: moving || push > 0 ? p.tramWhineGain * (0.25 + 0.75 * load) * Math.min(1, 0.3 + pace * 3) : 0,
    rollGain: p.tramRollGain * pace,
    rollCutoff: p.tramRollCutoffHz * (0.3 + 0.7 * pace),
    squealGain:
      braking && moving && Math.abs(speed) < p.tramSquealSpeed
        ? p.tramSquealGain * (1 - Math.abs(speed) / p.tramSquealSpeed)
        : 0,
  };
}

/**
 * Reversing alarm of the bus: a beep at once when it starts moving backwards, then one every period while it
 * goes on; quiet otherwise.
 * @param {number} timer s left before the next beep (0 when the bus does not reverse)
 * @param {number} dt s @param {number} speed m/s, negative backwards
 * @param {{reverseSpeed: number, reverseBeepPeriod: number}} p
 * @returns {{timer: number, beep: boolean}}
 */
export function reverseAlarm(timer, dt, speed, p) {
  if (speed > -p.reverseSpeed) return { timer: 0, beep: false };
  if (timer > 0) return { timer: Math.max(0, timer - dt), beep: false };
  return { timer: p.reverseBeepPeriod, beep: true };
}

/**
 * Stereo pan of a player's sounds on a split screen (#51): towards the centre of its view, `spread` at the
 * edge of the screen; views one above the other share the middle.
 * @param {{x: number, w: number}} view @param {number} width of the screen @param {number} spread 0 to 1
 */
export function viewPan(view, width, spread) {
  if (width <= 0) return 0;
  return ((view.x + view.w / 2) / width) * 2 * spread - spread;
}
