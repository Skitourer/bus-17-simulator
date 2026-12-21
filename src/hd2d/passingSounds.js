// @ts-check
/**
 * Sound rules of the vehicles around a player (cars, buses, trams): which ones are heard, how loud with their
 * distance, on which side, and the Doppler shift of their pitch. Pure logic, without allocation per frame;
 * src/hd2d/passingVoices.js plays them.
 */

/** @typedef {import('../settings/settings.js').Settings['vehicleSounds']} VehicleSoundSettings */

/** Kinds of the vehicles heard, each with its own sound. */
export const Kind = Object.freeze(/** @type {const} */ ({ CAR: 0, BUS: 1, TRAM: 2 }));
/** @typedef {0 | 1 | 2} VehicleKind */

/**
 * Speed at which the distance between a vehicle and the listener shrinks (m/s): positive when they draw
 * nearer, negative when they part, 0 for a vehicle followed at the same speed.
 * @param {number} dx @param {number} dy position of the vehicle from the listener (m)
 * @param {number} vx @param {number} vy velocity of the vehicle (m/s)
 * @param {number} lx @param {number} ly velocity of the listener (m/s)
 */
export function closingSpeed(dx, dy, vx, vy, lx, ly) {
  const distance = Math.hypot(dx, dy);
  if (distance < 1e-6) return 0;
  return -(dx * (vx - lx) + dy * (vy - ly)) / distance;
}

/**
 * Pitch ratio of the Doppler effect, f' = f · c / (c − v): above 1 when the vehicle draws nearer, below when
 * it parts. The closing speed is capped so that the ratio stays finite whatever a glitch of the simulation.
 * @param {number} closing closing speed (m/s) @param {VehicleSoundSettings} p
 */
export function dopplerFactor(closing, p) {
  if (!p.doppler) return 1;
  const v = Math.max(-p.maxClosingSpeed, Math.min(p.maxClosingSpeed, closing));
  return p.soundSpeed / (p.soundSpeed - v);
}

/**
 * Level of a vehicle with its distance: full within the reference distance, then falling as 1/d (spherical
 * spreading, −6 dB per doubling), faded to nothing at the hearing radius so that a voice never pops in or out.
 * @param {number} distance m @param {VehicleSoundSettings} p
 */
export function distanceGain(distance, p) {
  if (distance >= p.radius) return 0;
  const spread = p.referenceDistance / Math.max(distance, p.referenceDistance);
  const edge = distance / p.radius;
  return spread * (1 - edge * edge);
}

/**
 * Stereo side of a vehicle seen from the listener's heading: -1 wholly on the left, 1 on the right.
 * @param {number} dx @param {number} dy position of the vehicle from the listener (m)
 * @param {number} heading of the listener (rad) @param {VehicleSoundSettings} p
 */
export function sidePan(dx, dy, heading, p) {
  const distance = Math.hypot(dx, dy);
  if (distance < 1e-6) return 0;
  // left of a heading h is (-sin h, cos h)
  const left = (-dx * Math.sin(heading) + dy * Math.cos(heading)) / distance;
  return -left * p.pan;
}

/**
 * Small pitch offset of a vehicle, the same at every frame, so that two cars side by side do not sound as one.
 * @param {number} key of the vehicle @param {VehicleSoundSettings} p @returns {number} ratio around 1
 */
export function vehicleDetune(key, p) {
  const step = (((Math.round(key) % 7) + 7) % 7) / 3 - 1;
  return 1 + step * p.detune;
}

/**
 * @typedef {object} VehicleTone sound of one vehicle before its distance and Doppler shift
 * @property {number} toneHz engine or traction motor (Hz) @property {number} toneGain
 * @property {number} filterHz of the engine tone (Hz) @property {number} noiseHz cutoff of the tyre or rail noise
 * @property {number} noiseGain
 */

/** @returns {VehicleTone} a tone to fill with `vehicleTone` */
export function newTone() {
  return { toneHz: 0, toneGain: 0, filterHz: 0, noiseHz: 0, noiseGain: 0 };
}

/**
 * Sound of a vehicle at a speed: its engine (car, diesel bus) or traction motors (tram) rising in pitch with
 * the speed, the tyres on the road or the wheels on the rails louder and brighter with it.
 * @param {VehicleKind} kind @param {number} speed m/s (either way) @param {VehicleSoundSettings} p
 * @param {VehicleTone} out filled and returned
 */
export function vehicleTone(kind, speed, p, out) {
  const car = kind === Kind.CAR,
    bus = kind === Kind.BUS;
  const top = car ? p.carTopSpeed : bus ? p.busTopSpeed : p.tramTopSpeed,
    low = car ? p.carLowHz : bus ? p.busLowHz : p.tramLowHz,
    high = car ? p.carHighHz : bus ? p.busHighHz : p.tramHighHz,
    idle = car ? p.carIdleShare : bus ? p.busIdleShare : p.tramIdleShare,
    noiseLow = car ? p.carNoiseLowHz : bus ? p.busNoiseLowHz : p.tramNoiseLowHz,
    noiseHigh = car ? p.carNoiseHighHz : bus ? p.busNoiseHighHz : p.tramNoiseHighHz;
  const pace = Math.min(1, Math.abs(speed) / top);
  out.toneHz = low + (high - low) * pace;
  out.toneGain = (car ? p.carToneGain : bus ? p.busToneGain : p.tramToneGain) * (idle + (1 - idle) * pace);
  out.filterHz = out.toneHz * (car ? p.carFilterRatio : bus ? p.busFilterRatio : p.tramFilterRatio);
  out.noiseHz = noiseLow + (noiseHigh - noiseLow) * pace;
  out.noiseGain = (car ? p.carNoiseGain : bus ? p.busNoiseGain : p.tramNoiseGain) * pace;
  return out;
}

/**
 * The vehicles heard by one listener: the nearest few within the hearing radius, each kept on the same voice
 * while it stays among them. A voice left by its vehicle fades out before it takes another one, so that its
 * pitch never jumps while it is heard. Fixed arrays, filled again at each frame.
 */
export class VoicePicker {
  /** @param {number} count voices @param {number} fadeTime s a voice left by its vehicle stays silent */
  constructor(count, fadeTime) {
    this.count = count;
    this.fadeTime = fadeTime;
    // the nearest vehicles of this frame, nearest first
    this.size = 0;
    this.key = new Float64Array(count);
    this.kind = new Uint8Array(count);
    this.dx = new Float64Array(count);
    this.dy = new Float64Array(count);
    this.vx = new Float64Array(count);
    this.vy = new Float64Array(count);
    this.distance2 = new Float64Array(count);
    this.taken = new Uint8Array(count);
    // the voices: vehicle each one plays (NaN: none), when it may take another, its vehicle in this frame
    this.voiceKey = new Float64Array(count).fill(NaN);
    this.freeAt = new Float64Array(count);
    /** index in the nearest vehicles of the vehicle of each voice, -1 when silent */
    this.voiceOf = new Int32Array(count).fill(-1);
    /** whether the voice has just taken a new vehicle (its pitch jumps to it instead of gliding) */
    this.fresh = new Uint8Array(count);
    this.lx = 0;
    this.ly = 0;
    this.radius2 = 0;
  }

  /**
   * Start a frame around the listener. @param {number} x @param {number} y position (m)
   * @param {number} radius hearing radius (m)
   */
  begin(x, y, radius) {
    this.size = 0;
    this.lx = x;
    this.ly = y;
    this.radius2 = radius * radius;
  }

  /**
   * A vehicle that may be heard, kept when it is among the nearest.
   * @param {number} key unique and the same at every frame @param {VehicleKind} kind
   * @param {number} x @param {number} y position (m) @param {number} vx @param {number} vy velocity (m/s)
   */
  offer(key, kind, x, y, vx, vy) {
    const dx = x - this.lx,
      dy = y - this.ly,
      d2 = dx * dx + dy * dy;
    if (d2 >= this.radius2) return;
    if (this.size === this.count && d2 >= this.distance2[this.size - 1]) return;
    // insertion in the short list, nearest first
    let at = this.size < this.count ? this.size++ : this.size - 1;
    for (; at > 0 && this.distance2[at - 1] > d2; at--) this.copy(at - 1, at);
    this.key[at] = key;
    this.kind[at] = kind;
    this.dx[at] = dx;
    this.dy[at] = dy;
    this.vx[at] = vx;
    this.vy[at] = vy;
    this.distance2[at] = d2;
  }

  /** @param {number} from @param {number} to */
  copy(from, to) {
    this.key[to] = this.key[from];
    this.kind[to] = this.kind[from];
    this.dx[to] = this.dx[from];
    this.dy[to] = this.dy[from];
    this.vx[to] = this.vx[from];
    this.vy[to] = this.vy[from];
    this.distance2[to] = this.distance2[from];
  }

  /**
   * Give the vehicles of this frame to the voices: each one keeps its vehicle while it is still heard; a
   * voice whose vehicle is gone falls silent, then takes the nearest vehicle without a voice.
   * @param {number} now s (audio clock)
   */
  assign(now) {
    this.taken.fill(0);
    for (let v = 0; v < this.count; v++) {
      this.fresh[v] = 0;
      this.voiceOf[v] = -1;
      if (Number.isNaN(this.voiceKey[v])) continue;
      const found = this.indexOf(this.voiceKey[v]);
      if (found >= 0) {
        this.voiceOf[v] = found;
        this.taken[found] = 1;
      } else {
        this.voiceKey[v] = NaN;
        this.freeAt[v] = now + this.fadeTime;
      }
    }
    let next = 0;
    for (let v = 0; v < this.count; v++) {
      if (!Number.isNaN(this.voiceKey[v]) || now < this.freeAt[v]) continue;
      while (next < this.size && this.taken[next]) next++;
      if (next >= this.size) break;
      this.voiceKey[v] = this.key[next];
      this.voiceOf[v] = next;
      this.fresh[v] = 1;
      this.taken[next] = 1;
    }
  }

  /** @param {number} key @returns {number} its index among the nearest vehicles, -1 when it is not there */
  indexOf(key) {
    for (let k = 0; k < this.size; k++) if (this.key[k] === key) return k;
    return -1;
  }
}
