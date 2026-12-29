// @ts-check
/**
 * Free driving: bicycle model (rear axle = reference), real slope, collisions with the OSM buildings.
 * Local frame: x east, y north, heading h = math angle (0 = east, counter-clockwise).
 */

import { Trailer } from './trailer.js';

/** @typedef {import('../settings/settings.js').Settings} Settings */

export class Drive {
  /**
   * @param {Settings['drive']} params
   * @param {Settings['bus'] & {trailer?: import('./trailer.js').TrailerGeometry | null}} bus
   */
  constructor(params, bus) {
    this.bus = bus;
    /** rear body of an articulated bus, null for a standard bus */
    this.trailer = bus.trailer ? new Trailer(bus.trailer, bus.bodyWidth) : null;
    this.p = params;
    this.maxSpeed = 0;
    this.reverseMaxSpeed = 0;
    this.tune(params);
    this.x = 0;
    this.y = 0;
    this.h = 0; // rear axle
    this.v = 0;
    this.delta = 0;
    this.braking = false;
    this.brakeHeld = 0; // time the brake key has been held while moving forward (s)
    // the brake stopped the bus and its key is still held: stay stopped, reverse only on a new press
    this.stopHeld = false;
    this.bump = 0; // time since the last bump
  }

  /**
   * Change the driving parameters (debug turbo).
   * @param {Settings['drive']} params
   */
  tune(params) {
    this.p = params;
    this.maxSpeed = params.maxSpeed / 3.6;
    this.reverseMaxSpeed = params.reverseMaxSpeed / 3.6;
  }

  /** @param {number} x @param {number} y @param {number} h */
  place(x, y, h) {
    this.x = x;
    this.y = y;
    this.h = h;
    this.v = 0;
    this.delta = 0;
    this.brakeHeld = 0;
    this.stopHeld = false;
    this.trailer?.align(x, y, h);
  }

  /**
   * Deceleration of the service brake after holding the key for `held` seconds: it grows linearly from
   * `brakingStart` to `braking`, like a driver pressing the pedal harder.
   * @param {number} held
   */
  brakeDeceleration(held) {
    const { brakingStart, braking, brakeRampTime } = this.p;
    const ramp = brakeRampTime > 0 ? Math.min(1, held / brakeRampTime) : 1;
    return brakingStart + (braking - brakingStart) * ramp;
  }

  /**
   * Largest front wheel angle at the current speed (rad): the sideways acceleration v² · tan(angle) /
   * wheelbase stays below `maxLateralAcceleration`, whatever the top speed (the debug turbo raises it).
   */
  steerLimit() {
    const { maxSteer, maxLateralAcceleration } = this.p;
    const reach = this.bus.wheelbase * maxLateralAcceleration;
    return Math.atan(1 / (1 / Math.tan(maxSteer) + (this.v * this.v) / reach));
  }

  /** point of the bus `f` m ahead of the rear axle and `r` m to the right @param {number} f */
  point(f, r = 0) {
    const c = Math.cos(this.h),
      s = Math.sin(this.h);
    return { x: this.x + c * f + s * r, y: this.y + s * f - c * r };
  }
  /**
   * Points of the bus outline tested against obstacles (corners, front middle, sides at mid-wheelbase), and
   * those of the rear body of an articulated bus.
   * @param {import('./trailer.js').TrailerState} [trailerState]
   */
  probes(trailerState = this.trailer?.state) {
    const bus = this.bus;
    const F = bus.bodyLength - bus.rearOverhang,
      R = -bus.rearOverhang,
      HW = bus.bodyWidth / 2;
    return [
      [F, -HW],
      [F, HW],
      [F, 0],
      [R, -HW],
      [R, HW],
      [bus.wheelbase / 2, -HW],
      [bus.wheelbase / 2, HW],
    ]
      .map(([f, r]) => this.point(f, r))
      .concat(this.trailer && trailerState ? this.trailer.probes(trailerState) : []);
  }

  /** Stand still with the brake on (doors open). */
  hold() {
    this.v = 0;
    this.braking = true;
  }

  /**
   * Whether an obstacle touches the bus where it stands.
   * @param {{hit:(x:number,y:number)=>boolean}} walls
   */
  blocked(walls) {
    return this.probes().some((p) => walls.hit(p.x, p.y));
  }

  /**
   * Put the centre of the bus at (x, y), heading `h`, stopped.
   * @param {number} x @param {number} y @param {number} h
   */
  placeCentre(x, y, h) {
    const back = this.bus.bodyLength / 2 - this.bus.rearOverhang;
    this.place(x - Math.cos(h) * back, y - Math.sin(h) * back, h);
  }

  get center() {
    return this.point(this.bus.bodyLength / 2 - this.bus.rearOverhang);
  }

  /**
   * @param {import('../common/types.js').DriveInput} inp @param {number} dt
   * @param {{slope: (x: number, y: number, hd: number) => number}} hf surface slope along a heading @param {{hit:(x:number,y:number)=>boolean}} walls
   * @returns {'bump'|null} event, if any (translation key toast.bump)
   */
  update(inp, dt, hf, walls) {
    /** @type {'bump'|null} */
    let ev = null;
    const { p, bus } = this;
    this.accelerate(inp, dt, hf);

    // steering wheel: held to steer, it comes back to the centre by itself; less steering at high speed
    const lim = this.steerLimit();
    const target = (Number(inp.left) - Number(inp.right)) * lim;
    const rate = target === 0 ? p.steerReturnRate : p.steerRate;
    this.delta += Math.max(-rate * dt, Math.min(rate * dt, target - this.delta));
    // speeding up in a bend opens it: the limit shrinks under a wheel already turned
    this.delta = Math.max(-lim, Math.min(lim, this.delta));

    const px = this.x,
      py = this.y,
      ph = this.h;
    this.h += (this.v / bus.wheelbase) * Math.tan(this.delta) * dt;
    this.x += Math.cos(this.h) * this.v * dt;
    this.y += Math.sin(this.h) * this.v * dt;

    // collision: outline of the bus against the building footprints
    const trailerState = this.trailer?.follow(this.x, this.y, this.h);
    this.bump += dt;
    let hit = false;
    for (const probe of this.probes(trailerState)) {
      if (walls.hit(probe.x, probe.y)) {
        hit = true;
        this.x = px;
        this.y = py;
        this.h = ph;
        if (this.bump > p.bumpCooldown && Math.abs(this.v) > 1) ev = 'bump';
        this.v = -this.v * p.bumpRebound;
        this.bump = 0;
        break;
      }
    }
    if (!hit && trailerState) this.trailer?.commit(trailerState);
    return ev;
  }

  /**
   * Speed after `dt`: accelerator, service brake (stopping, then reverse on a new press), rolling resistance
   * and slope. Shared by the bus and the tram (#139). The pedals act in proportion to how far they are
   * pressed (a gamepad trigger, #51; a key presses them fully).
   * @param {Pick<import('../common/types.js').DriveInput, 'up' | 'down'>} inp @param {number} dt
   * @param {{slope: (x: number, y: number, hd: number) => number}} hf surface slope along a heading
   */
  accelerate(inp, dt, hf) {
    const p = this.p;
    const v = this.v,
      vmax = this.maxSpeed;
    let a = 0;
    this.braking = false;
    if (!inp.down) this.stopHeld = false;
    const up = Number(inp.up),
      down = Number(inp.down);
    if (inp.up) a += up * (v >= -0.05 ? p.acceleration * (1 - (v / vmax) ** 2) : p.braking);
    if (inp.down && v > 0.15) {
      this.brakeHeld += dt;
      a -= down * this.brakeDeceleration(this.brakeHeld);
      this.braking = true;
    } else {
      this.brakeHeld = 0;
      if (this.stopHeld) this.braking = true;
      else if (inp.down) a -= down * p.reverseAcceleration;
    }
    if (!inp.up && !inp.down)
      a -= Math.sign(v) * Math.min(Math.abs(v) / dt, p.rollingDeceleration + p.airDrag * v * v);
    const c = this.center;
    a -= 9.81 * hf.slope(c.x, c.y, this.h) * p.slopeFactor;
    let nv = v + a * dt;
    if (inp.down && v > 0 && nv <= 0.15) this.stopHeld = true;
    if (this.stopHeld) nv = 0;
    else if (inp.down && v > 0 && nv < 0) nv = 0;
    // the brake never lets the slope roll the vehicle forward from a standstill: a faint press (the tram lever
    // pulled gradually, #299, or a gamepad trigger) would then count as the brake that stopped it, held it
    // still and never backed up
    else if (inp.down && v <= 0 && nv > 0) nv = 0;
    if (inp.up && v < 0 && nv > 0) nv = 0;
    if (!inp.up && !inp.down && Math.abs(nv) < 0.05) nv = 0;
    this.v = Math.max(-this.reverseMaxSpeed, Math.min(vmax, nv));
  }
}

/**
 * What stops the bus: buildings, and water unless the bus is on a bridge deck above it; nothing in ghost mode
 * (debug).
 * @param {{hit: (x: number, y: number) => boolean}} buildings
 * @param {{waterBlocks: (x: number, y: number, zRef: number) => boolean}} ground
 * @param {() => number} height current height of the bus @param {boolean} ghost
 */
export function obstacles(buildings, ground, height, ghost) {
  return {
    /** @param {number} x @param {number} y */
    hit: (x, y) => !ghost && (buildings.hit(x, y) || ground.waterBlocks(x, y, height())),
  };
}
