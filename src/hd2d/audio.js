// @ts-check
/**
 * Sounds of the game with the Web Audio API: the engine and the doors from recordings of a MAN SG 220 city
 * bus (Work With Sounds, Wikimedia Commons, CC BY 4.0, see assets/audio/CREDITS.md), the door warning chime (#233) and
 * the stop request bell and the reversing alarm synthesised, and the spoken announcement of the next stop (Web Speech API, the voice
 * of the browser). The tram (#139) is synthesised: whine of the traction motors, rolling on the rails, brake
 * squeal, door beeps and the warning gong; the bus horn too. Browsers start audio only after a key press or
 * a click on the page: `wake()` is called on each of them. In a split-screen game (#51) each player has its own
 * sounds, panned towards its view, all through one `Mixer`.
 */
import { doorChimeNotes, engineTone, tramTone } from './sounds.js';

/** @typedef {import('../settings/settings.js').Settings['audio']} AudioSettings */

const ENGINE_URL = 'assets/audio/bus-engine.ogg',
  DOORS_URL = 'assets/audio/bus-doors.ogg';

/** The audio output shared by the sounds of every player: one context, its master gain and compressor. */
export class Mixer {
  /** @param {number} gain master gain (0 mutes everything) */
  constructor(gain) {
    this.gain = gain;
    /** @type {AudioContext | null} */
    this.context = null;
    /** @type {GainNode | null} */
    this.master = null;
    /** @type {SoundPlayer[]} the sounds of each player, started with the context */
    this.voices = [];
    /** @type {Map<string, Promise<AudioBuffer>>} recordings decoded once for every player */
    this.recordings = new Map();
  }

  /** Start the audio after a gesture of the player (once), or resume it after a pause of the browser. */
  wake() {
    if (this.gain <= 0) return;
    if (!this.context) this.start();
    else if (this.context.state === 'suspended') void this.context.resume();
  }

  start() {
    const ctx = new AudioContext();
    this.context = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.gain;
    // a compressor softens the peaks when several sounds play together
    this.master.connect(ctx.createDynamicsCompressor()).connect(ctx.destination);
    for (const voice of this.voices) void voice.start();
  }

  /** A recording, decoded once. @param {string} url */
  recording(url) {
    if (!this.context) throw new Error('the audio has not started');
    let decoded = this.recordings.get(url);
    if (!decoded) this.recordings.set(url, (decoded = load(this.context, url)));
    return decoded;
  }
}

export class SoundPlayer {
  /**
   * @param {AudioSettings} params @param {Mixer} mixer the shared output, which starts these sounds
   * @param {{announce: boolean, language: string, queue?: boolean}} speech spoken announcements, their
   * language, and whether they wait for those of the other players instead of cutting them
   * @param {'bus' | 'tram'} vehicle what the player drives
   */
  constructor(params, mixer, speech, vehicle = 'bus') {
    this.p = params;
    this.mixer = mixer;
    mixer.voices.push(this);
    /** left (-1) to right (1): towards the player's view on a split screen */
    this.pan = 0;
    /** @type {StereoPannerNode | null} */
    this.panner = null;
    this.vehicle = vehicle;
    /** @type {{whine: OscillatorNode, band: BiquadFilterNode, whineLevel: GainNode, roll: BiquadFilterNode, rollLevel: GainNode, squeal: OscillatorNode, squealLevel: GainNode} | null} */
    this.tram = null;
    /** @type {{oscillators: OscillatorNode[], level: GainNode} | null} */
    this.hornNotes = null;
    this.gain = mixer.gain;
    this.speech = speech;
    /** @type {AudioContext | null} */
    this.context = null;
    /** @type {AudioNode | null} where every sound of this player goes */
    this.master = null;
    /** @type {{source: AudioBufferSourceNode, filter: BiquadFilterNode, level: GainNode} | null} */
    this.engine = null;
    /** @type {AudioBuffer | null} */
    this.doorRecording = null;
    /** @type {AudioBuffer | null} noise of the wiper blades */
    this.noise = null;
  }

  /** Pan the sounds towards the player's view. @param {number} pan -1 (left) to 1 (right) */
  setPan(pan) {
    this.pan = pan;
    if (this.panner) this.panner.pan.value = pan;
  }

  /** Called by the mixer once the audio context runs. */
  async start() {
    const ctx = /** @type {AudioContext} */ (this.mixer.context);
    this.context = ctx;
    this.panner = ctx.createStereoPanner();
    this.panner.pan.value = this.pan;
    this.panner.connect(/** @type {GainNode} */ (this.mixer.master));
    this.master = this.panner;
    if (this.vehicle === 'tram') {
      this.tram = tramVoices(ctx, this.master);
      return;
    }
    const [engine, doors] = await Promise.all(
      [ENGINE_URL, DOORS_URL].map((url) => this.mixer.recording(url)),
    );
    this.doorRecording = doors;
    // the engine: the idling part of the recording in a loop, its rate and filter following the drive
    const source = ctx.createBufferSource();
    source.buffer = engine;
    source.loop = true;
    source.loopStart = this.p.engineLoopStart;
    source.loopEnd = this.p.engineLoopEnd;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = this.p.engineCutoffHz;
    const level = ctx.createGain();
    level.gain.value = 0;
    source.connect(filter).connect(level).connect(this.master);
    source.start(0, this.p.engineLoopStart);
    this.engine = { source, filter, level };
  }

  /**
   * Engine sound of this frame, or the tram sounds; silent while the game is paused.
   * @param {number} speed m/s @param {number} throttle 0 to 1 @param {boolean} paused
   * @param {boolean} [braking] the brakes are on (tram squeal)
   */
  setEngine(speed, throttle, paused, braking = false) {
    if (this.tram) return this.setTram(speed, throttle, braking, paused);
    if (!this.context || !this.engine) return;
    const tone = engineTone(speed, throttle, this.p);
    const at = this.context.currentTime,
      glide = this.p.engineGlide;
    this.engine.source.playbackRate.setTargetAtTime(tone.rate, at, glide);
    this.engine.filter.frequency.setTargetAtTime(tone.cutoff, at, glide);
    this.engine.level.gain.setTargetAtTime(paused ? 0 : tone.gain, at, glide);
  }

  /**
   * @param {number} speed m/s @param {number} throttle 0 to 1 @param {boolean} braking
   * @param {boolean} paused
   */
  setTram(speed, throttle, braking, paused) {
    if (!this.context || !this.tram) return;
    const tone = tramTone(speed, throttle, braking, this.p);
    const at = this.context.currentTime,
      glide = this.p.engineGlide,
      v = this.tram;
    v.whine.frequency.setTargetAtTime(tone.whineHz, at, glide);
    v.band.frequency.setTargetAtTime(tone.whineHz * 2, at, glide);
    v.whineLevel.gain.setTargetAtTime(paused ? 0 : tone.whineGain, at, glide);
    v.roll.frequency.setTargetAtTime(tone.rollCutoff, at, glide);
    v.rollLevel.gain.setTargetAtTime(paused ? 0 : tone.rollGain, at, glide);
    // the squeal wavers a little, like wheels slipping on the rail
    v.squeal.frequency.setTargetAtTime(this.p.tramSquealHz * (1 + 0.02 * Math.sin(at * 9)), at, 0.05);
    v.squealLevel.gain.setTargetAtTime(paused ? 0 : tone.squealGain, at, glide);
  }

  /**
   * The tram warning gong: two strokes of a bell, its overtones fading faster than its note. Also the greeting
   * of an oncoming tram, quieter with its distance.
   * @param {number} [gain] of the stroke, the player's own gong by default
   */
  gong(gain = this.p.gongGain) {
    if (!this.context) return;
    const at = this.context.currentTime;
    // partials of a struck bell (ratios of a circular plate): [ratio, share of the gain, length in s]
    const partials = [
      [1, 1, 1.6],
      [2.76, 0.45, 0.9],
      [5.4, 0.2, 0.45],
      [8.93, 0.1, 0.25],
    ];
    for (const start of [at, at + 0.32])
      for (const [ratio, share, length] of partials)
        this.tone(this.p.gongHz * ratio, start, length, gain * share);
  }

  /** Start the two-tone bus horn; it sounds until `hornStop`. */
  hornStart() {
    if (!this.context || !this.master || this.hornNotes) return;
    const ctx = this.context;
    const level = ctx.createGain();
    level.gain.setValueAtTime(0, ctx.currentTime);
    level.gain.linearRampToValueAtTime(this.p.hornGain, ctx.currentTime + 0.03);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 2200;
    filter.connect(level).connect(this.master);
    const oscillators = [this.p.hornLowHz, this.p.hornHighHz].map((frequency) => {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = frequency;
      o.connect(filter);
      o.start();
      return o;
    });
    this.hornNotes = { oscillators, level };
  }

  /** The two notes of a French police siren by turns. @param {number} seconds */
  siren(seconds) {
    if (!this.context || !this.master) return;
    const { sirenLowHz, sirenHighHz, sirenNote, sirenGain } = this.p;
    const notes = Math.max(2, Math.round(seconds / sirenNote));
    for (let k = 0; k < notes; k++)
      this.tone(
        k % 2 ? sirenHighHz : sirenLowHz,
        this.context.currentTime + k * sirenNote,
        sirenNote,
        sirenGain,
      );
  }

  /** Stop the bus horn. */
  hornStop() {
    if (!this.context || !this.hornNotes) return;
    const end = this.context.currentTime + 0.06;
    this.hornNotes.level.gain.linearRampToValueAtTime(0, end);
    for (const o of this.hornNotes.oscillators) o.stop(end + 0.01);
    this.hornNotes = null;
  }

  /** @param {'open' | 'close'} kind */
  doors(kind) {
    if (this.vehicle === 'tram') return this.tramDoors(kind);
    if (!this.context || !this.master || !this.doorRecording) return;
    const ctx = this.context,
      p = this.p,
      at = ctx.currentTime;
    const chime = kind === 'close' ? doorChimeNotes(p) : null;
    for (const note of chime ?? []) this.strike(note, at, p.doorChimeAttack, p.doorChimeDecay);
    // the air of the doors, a little after the chime starts when they close
    const [from, to] = kind === 'open' ? [p.doorOpenFrom, p.doorOpenTo] : [p.doorCloseFrom, p.doorCloseTo];
    const air = ctx.createBufferSource();
    air.buffer = this.doorRecording;
    const level = ctx.createGain();
    level.gain.value = p.doorGain;
    air.connect(level).connect(this.master);
    air.start(chime ? at + p.doorCloseAirDelay : at, from, to - from);
  }

  /**
   * Electric doors of the tram: a rising two-note chime when they open, fast beeps before they close.
   * @param {'open' | 'close'} kind
   */
  tramDoors(kind) {
    if (!this.context) return;
    const at = this.context.currentTime,
      p = this.p;
    if (kind === 'open') {
      this.tone(p.tramDoorBeepHz * 0.75, at, 0.25, p.doorBeepGain);
      this.tone(p.tramDoorBeepHz, at + 0.2, 0.35, p.doorBeepGain);
    } else for (let k = 0; k < 6; k++) this.tone(p.tramDoorBeepHz, at + k * 0.18, 0.09, p.doorBeepGain);
  }

  /**
   * Tick of the turn signal relay (#119).
   * @param {number} frequency Hz @param {number} gain
   */
  tick(frequency, gain) {
    if (!this.context) return;
    this.tone(frequency, this.context.currentTime, 0.03, gain);
  }

  /**
   * The swish of the wiper blades over one stroke: a band of noise that swells and fades.
   * @param {number} length s, the stroke @param {number} frequency Hz, centre of the band @param {number} gain
   */
  swish(length, frequency, gain) {
    if (!this.context || !this.master) return;
    const ctx = this.context,
      at = ctx.currentTime;
    // one second of noise, made once, is enough for every stroke
    this.noise ??= whiteNoise(ctx, 1);
    const source = ctx.createBufferSource();
    source.buffer = this.noise;
    source.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = frequency;
    band.Q.value = 1.5;
    const level = ctx.createGain();
    level.gain.setValueAtTime(0, at);
    level.gain.linearRampToValueAtTime(gain, at + length / 2);
    level.gain.linearRampToValueAtTime(0, at + length);
    source.connect(band).connect(level).connect(this.master);
    source.start(at);
    source.stop(at + length);
  }

  /** One beep of the reversing alarm of the bus: a square wave, harsher than the door beeps. */
  reverseBeep() {
    if (!this.context || !this.master) return;
    const ctx = this.context,
      at = ctx.currentTime,
      length = this.p.reverseBeepLength;
    const o = ctx.createOscillator();
    o.type = 'square';
    o.frequency.value = this.p.reverseBeepHz;
    const level = ctx.createGain();
    // flat beep with short ramps, so that it does not click
    level.gain.setValueAtTime(0, at);
    level.gain.linearRampToValueAtTime(this.p.reverseBeepGain, at + 0.01);
    level.gain.setValueAtTime(this.p.reverseBeepGain, at + length - 0.02);
    level.gain.linearRampToValueAtTime(0, at + length);
    o.connect(level).connect(this.master);
    o.start(at);
    o.stop(at + length);
  }

  /** The stop request bell: two notes, the second a fifth higher. */
  bell() {
    if (!this.context) return;
    const at = this.context.currentTime;
    this.tone(this.p.bellHz, at, 0.6, this.p.bellGain);
    this.tone(this.p.bellHz * 1.5, at + 0.25, 0.8, this.p.bellGain);
  }

  /**
   * One struck note of a chime: its partials rise fast, then fade out exponentially.
   * @param {import('./sounds.js').ChimeNote} note @param {number} start s (audio clock) when the chime starts
   * @param {number} attack s @param {number} decay s
   */
  strike(note, start, attack, decay) {
    if (!this.context || !this.master) return;
    const at = start + note.at;
    for (const { frequency, gain } of note.partials) {
      const o = this.context.createOscillator();
      o.frequency.value = frequency;
      const level = this.context.createGain();
      level.gain.setValueAtTime(0, at);
      level.gain.linearRampToValueAtTime(gain, at + attack);
      level.gain.exponentialRampToValueAtTime(gain * 0.001, at + attack + decay);
      o.connect(level).connect(this.master);
      o.start(at);
      o.stop(at + attack + decay);
    }
  }

  /**
   * A short sine note that fades out.
   * @param {number} frequency Hz @param {number} at s (audio clock) @param {number} length s @param {number} gain
   */
  tone(frequency, at, length, gain) {
    if (!this.context || !this.master) return;
    const o = this.context.createOscillator();
    o.frequency.value = frequency;
    const level = this.context.createGain();
    level.gain.setValueAtTime(gain, at);
    level.gain.exponentialRampToValueAtTime(0.001, at + length);
    o.connect(level).connect(this.master);
    o.start(at);
    o.stop(at + length);
  }

  /**
   * Say a sentence with the voice of the browser, when announcements are on and the sound is not muted.
   * @param {string} text
   */
  say(text) {
    if (!this.speech.announce || this.gain <= 0 || !('speechSynthesis' in window)) return;
    const line = new SpeechSynthesisUtterance(text);
    line.lang = this.speech.language;
    line.rate = this.p.announceRate;
    line.volume = Math.min(1, this.gain / this.p.volumeHigh);
    // alone, a new announcement cuts the last one; with several players, it waits for the others' (#51)
    if (!this.speech.queue) speechSynthesis.cancel();
    speechSynthesis.speak(line);
  }
}

/**
 * The tram voices, silent until `setTram`: a sawtooth whine through a band-pass, white noise through a
 * low-pass for the rolling, a sine for the squeal.
 * @param {AudioContext} ctx @param {AudioNode} out
 */
function tramVoices(ctx, out) {
  const whine = ctx.createOscillator();
  whine.type = 'sawtooth';
  const band = ctx.createBiquadFilter();
  band.type = 'bandpass';
  band.Q.value = 2;
  const whineLevel = ctx.createGain();
  whineLevel.gain.value = 0;
  whine.connect(band).connect(whineLevel).connect(out);
  const noise = ctx.createBufferSource();
  noise.buffer = whiteNoise(ctx, 2);
  noise.loop = true;
  const roll = ctx.createBiquadFilter();
  roll.type = 'lowpass';
  const rollLevel = ctx.createGain();
  rollLevel.gain.value = 0;
  noise.connect(roll).connect(rollLevel).connect(out);
  const squeal = ctx.createOscillator();
  const squealLevel = ctx.createGain();
  squealLevel.gain.value = 0;
  squeal.connect(squealLevel).connect(out);
  for (const source of [whine, noise, squeal]) source.start();
  return { whine, band, whineLevel, roll, rollLevel, squeal, squealLevel };
}

/**
 * A buffer of white noise.
 * @param {BaseAudioContext} ctx @param {number} seconds
 */
export function whiteNoise(ctx, seconds) {
  const buffer = ctx.createBuffer(1, Math.round(ctx.sampleRate * seconds), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let k = 0; k < data.length; k++) data[k] = Math.random() * 2 - 1;
  return buffer;
}

/**
 * A recording, decoded.
 * @param {AudioContext} ctx @param {string} url
 */
async function load(ctx, url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  return ctx.decodeAudioData(await response.arrayBuffer());
}
