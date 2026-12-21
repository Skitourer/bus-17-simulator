// @ts-check
/**
 * Sounds of the vehicles around a player (cars, buses, trams), synthesised with the Web Audio API: a few
 * voices, each an engine or motor tone and a tyre or rail noise, given at each frame to the nearest vehicles
 * with their level by distance, their side and their Doppler shift (rules in src/hd2d/passingSounds.js). The
 * audio nodes are made once, when the audio starts; nothing is allocated per frame.
 */
import { whiteNoise } from './audio.js';
import {
  Kind,
  VoicePicker,
  closingSpeed,
  distanceGain,
  dopplerFactor,
  newTone,
  sidePan,
  vehicleDetune,
  vehicleTone,
} from './passingSounds.js';

/** @typedef {import('./passingSounds.js').VehicleSoundSettings} VehicleSoundSettings */
/**
 * @typedef {object} Voice the nodes of one voice
 * @property {OscillatorNode} engine @property {BiquadFilterNode} filter @property {GainNode} engineLevel
 * @property {AudioBufferSourceNode} noise @property {BiquadFilterNode} noiseFilter @property {GainNode} noiseLevel
 * @property {StereoPannerNode} side @property {number} kind the kind of vehicle its filter is set for, -1 none
 */

export class PassingVoices {
  /** @param {VehicleSoundSettings} params */
  constructor(params) {
    this.p = params;
    this.picker = new VoicePicker(params.voices, params.fadeTime);
    /** @type {BaseAudioContext | null} */
    this.context = null;
    /** @type {Voice[]} */
    this.voices = [];
    this.tone = newTone();
    // the listener of this frame: velocity (m/s) and heading (rad)
    this.vx = 0;
    this.vy = 0;
    this.heading = 0;
    /** vehicles heard at the last frame */
    this.heard = 0;
    /** distance (m) and Doppler pitch ratio of the nearest vehicle heard at the last frame */
    this.nearest = { distance: 0, factor: 1 };
  }

  /**
   * Make the voices, silent, once the audio runs (after a gesture of the player).
   * @param {BaseAudioContext} ctx @param {AudioNode} out
   */
  start(ctx, out) {
    this.context = ctx;
    const noise = whiteNoise(ctx, 2);
    for (let k = 0; k < this.p.voices; k++) {
      const engine = ctx.createOscillator();
      engine.type = 'sawtooth';
      const filter = ctx.createBiquadFilter();
      const engineLevel = ctx.createGain();
      engineLevel.gain.value = 0;
      const side = ctx.createStereoPanner();
      engine.connect(filter).connect(engineLevel).connect(side);
      const source = ctx.createBufferSource();
      source.buffer = noise;
      source.loop = true;
      const noiseFilter = ctx.createBiquadFilter();
      noiseFilter.type = 'lowpass';
      const noiseLevel = ctx.createGain();
      noiseLevel.gain.value = 0;
      source.connect(noiseFilter).connect(noiseLevel).connect(side);
      side.connect(out);
      engine.start();
      // each voice reads the noise from its own place, so that two vehicles do not hiss as one
      source.start(0, (k * 0.29) % 2);
      this.voices.push({
        engine,
        filter,
        engineLevel,
        noise: source,
        noiseFilter,
        noiseLevel,
        side,
        kind: -1,
      });
    }
  }

  /**
   * Start a frame around the listener, before offering the vehicles.
   * @param {number} x @param {number} y position (m) @param {number} speed m/s (negative backwards)
   * @param {number} heading rad
   */
  begin(x, y, speed, heading) {
    this.vx = speed * Math.cos(heading);
    this.vy = speed * Math.sin(heading);
    this.heading = heading;
    this.picker.begin(x, y, this.p.radius);
  }

  /**
   * A vehicle that may be heard.
   * @param {number} key unique and the same at every frame @param {import('./passingSounds.js').VehicleKind} kind
   * @param {number} x @param {number} y position (m) @param {number} speed m/s @param {number} heading rad
   */
  offer(key, kind, x, y, speed, heading) {
    this.picker.offer(key, kind, x, y, speed * Math.cos(heading), speed * Math.sin(heading));
  }

  /** Play the vehicles offered since `begin`; all fall silent while the game is paused. @param {boolean} paused */
  play(paused) {
    if (!this.context) return;
    const at = this.context.currentTime,
      p = this.p,
      picker = this.picker;
    picker.assign(at);
    this.heard = 0;
    this.nearest.distance = Infinity;
    for (let v = 0; v < this.voices.length; v++) {
      const voice = this.voices[v],
        k = picker.voiceOf[v];
      if (k < 0 || paused) {
        voice.engineLevel.gain.setTargetAtTime(0, at, p.fadeTime / 4);
        voice.noiseLevel.gain.setTargetAtTime(0, at, p.fadeTime / 4);
        continue;
      }
      const kind = picker.kind[k],
        dx = picker.dx[k],
        dy = picker.dy[k];
      const tone = vehicleTone(
        /** @type {import('./passingSounds.js').VehicleKind} */ (kind),
        Math.hypot(picker.vx[k], picker.vy[k]),
        p,
        this.tone,
      );
      const distance = Math.sqrt(picker.distance2[k]);
      const factor = dopplerFactor(closingSpeed(dx, dy, picker.vx[k], picker.vy[k], this.vx, this.vy), p);
      const pitch = factor * vehicleDetune(picker.key[k], p),
        level = distanceGain(distance, p);
      if (voice.kind !== kind) {
        // the whine of the inverters stands out in a band; engines are a muffled rumble
        voice.filter.type = kind === Kind.TRAM ? 'bandpass' : 'lowpass';
        voice.kind = kind;
      }
      // a voice that has just taken a vehicle starts at its pitch; then it glides with it
      const set = picker.fresh[v] ? jump : glide;
      set(voice.engine.frequency, tone.toneHz * pitch, at, p.glide);
      set(voice.filter.frequency, tone.filterHz * pitch, at, p.glide);
      set(voice.noise.playbackRate, factor, at, p.glide);
      set(voice.noiseFilter.frequency, tone.noiseHz * factor, at, p.glide);
      set(voice.side.pan, sidePan(dx, dy, this.heading, p), at, p.glide);
      voice.engineLevel.gain.setTargetAtTime(tone.toneGain * level, at, p.glide);
      voice.noiseLevel.gain.setTargetAtTime(tone.noiseGain * level, at, p.glide);
      this.heard++;
      if (distance < this.nearest.distance) {
        this.nearest.distance = distance;
        this.nearest.factor = factor;
      }
    }
  }
}

/** @param {AudioParam} param @param {number} value @param {number} at @param {number} glideTime */
function glide(param, value, at, glideTime) {
  param.setTargetAtTime(value, at, glideTime);
}

/** @param {AudioParam} param @param {number} value @param {number} at */
function jump(param, value, at) {
  param.cancelScheduledValues(at);
  param.setValueAtTime(value, at);
}
