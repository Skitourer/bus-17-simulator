// @ts-check
/**
 * Sound of the vehicle a pedestrian rides: the engine and the doors as when a player drives it (audio.js),
 * from the pedals a driver would press to move as the vehicle does. Pure logic, no Web Audio.
 */
import { accelerationAt, motionOf } from './fleetMotion.js';

/**
 * @typedef {{acceleration: number, maxSpeed: number, braking: number, rollingDeceleration: number,
 * airDrag: number}} DriveSettings of a vehicle in the hands of a player (`maxSpeed` in km/h)
 */
/** @typedef {Pick<import('./fleet.js').FleetBus, 'v' | 'acceleration' | 'dwelling'>} RiddenVehicle */
/** @typedef {Pick<import('./audio.js').SoundPlayer, 'setEngine' | 'doors'>} VehicleSounds */

/** Rounding error left in an acceleration taken from two speeds (m/s²). */
const ROUNDING = 1e-6;

/**
 * The pedals that move a vehicle at the speed `v` with this acceleration on the flat, by the law of
 * Drive.accelerate: the accelerator pressed this share of the time, coasting the rest of it.
 * @param {number} v m/s @param {number} acceleration m/s² @param {DriveSettings} drive
 * @returns {{throttle: number, braking: boolean}} throttle 0 to 1
 */
export function pedalsOf(v, acceleration, drive) {
  const coasting = v > 0 ? drive.rollingDeceleration + drive.airDrag * v * v : 0;
  if (acceleration < -coasting - ROUNDING) return { throttle: 0, braking: true };
  const full = accelerationAt(v, motionOf(drive, drive.braking));
  const share = (acceleration + coasting) / (full + coasting || 1);
  return { throttle: Math.max(0, Math.min(1, share)), braking: false };
}

/** Plays the vehicle ridden, a bus or a tram, on the sounds a player drives it with. */
export class RideSound {
  /**
   * @param {{bus: VehicleSounds, tram: VehicleSounds}} sounds
   * @param {{bus: DriveSettings, tram: DriveSettings}} drives
   */
  constructor(sounds, drives) {
    this.sounds = sounds;
    this.drives = drives;
    /** @type {{kind: 'bus' | 'tram', dwelling: boolean} | null} the vehicle at the last frame */
    this.last = null;
  }

  /**
   * One frame: the engine of the vehicle ridden, and its doors when it reaches a stop or leaves it; silence
   * without one.
   * @param {{kind: 'bus' | 'tram', vehicle: RiddenVehicle} | null} ridden @param {boolean} paused
   */
  update(ridden, paused) {
    const last = this.last;
    for (const kind of /** @type {const} */ (['bus', 'tram'])) {
      if (ridden?.kind !== kind) this.sounds[kind].setEngine(0, 0, true);
      else {
        const { v, acceleration } = ridden.vehicle;
        const { throttle, braking } = pedalsOf(v, acceleration, this.drives[kind]);
        this.sounds[kind].setEngine(v, throttle, paused, braking);
      }
    }
    // a passenger gets off as the vehicle comes to a stand: the doors open for them
    const open = ridden ? ridden.vehicle.dwelling : true;
    if (last && last.dwelling !== open) this.sounds[last.kind].doors(open ? 'open' : 'close');
    this.last = ridden && { kind: ridden.kind, dwelling: open };
  }
}
