// @ts-check
/**
 * Sound rules of the game: engine rate from the speed and the throttle, master volume from the player's
 * choice, which events ring (doors, stop request), the notes of the bus door chime and when the direction
 * is announced. Pure logic; src/hd2d/audio.js plays them.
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
 * @typedef {object} ChimeNote one struck note of the bus door chime
 * @property {number} at start, s after the chime starts
 * @property {{frequency: number, gain: number}[]} partials the fundamental and its harmonics (Hz, ratio)
 */

/**
 * Notes of the warning chime before the bus doors close (#233): pairs of a high then a low note, each with
 * its second and third harmonics, like the ding-dong of city bus doors.
 * @param {AudioSettings} p @returns {ChimeNote[]}
 */
export function doorChimeNotes(p) {
  /** @param {number} frequency @param {number} at @returns {ChimeNote} */
  const note = (frequency, at) => ({
    at,
    partials: [
      { frequency, gain: p.doorChimeGain },
      { frequency: frequency * 2, gain: p.doorChimeGain * p.doorChimeOvertone2 },
      { frequency: frequency * 3, gain: p.doorChimeGain * p.doorChimeOvertone3 },
    ].filter((partial) => partial.gain > 0),
  });
  return Array.from({ length: p.doorChimePairs }, (_, k) => [
    note(p.doorChimeHighHz, k * p.doorChimePairSpacing),
    note(p.doorChimeLowHz, k * p.doorChimePairSpacing + p.doorChimeNoteSpacing),
  ]).flat();
}

/**
 * Whether the next stop is announced now: once per stop, when the front of the vehicle passes the point
 * `share` of the way from the stop it left to the next one (halfway, owner's request 2026-12-21), as the
 * on-board announcements of Grenoble do between two stops rather than on leaving one. Nothing before the
 * first stop, where no stop has been left yet.
 * @param {{index: number, announced: number, from: number | null, to: number, front: number, share: number}} p
 *   index of the next stop, index last announced, distances along the route (m) of the stop left (null
 *   before the first stop) and of the next one, of the vehicle front, and the share of the leg
 */
export function announceDue({ index, announced, from, to, front, share }) {
  if (index <= announced || from === null) return false;
  return front >= from + share * (to - from);
}

/**
 * Whether the line and its direction are announced with the next stop (#233): on leaving the first stop,
 * then every `every` stops, as on board the buses of Grenoble.
 * @param {number} next index of the next stop of the service @param {number} every period (stops)
 */
export function announcesDirection(next, every) {
  const left = next - 1;
  return left >= 0 && left % Math.max(1, Math.round(every)) === 0;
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
