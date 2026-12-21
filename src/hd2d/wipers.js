// @ts-check
/**
 * Windscreen wipers: the stalk of the player's bus or tram (off, intermittent, fast), the blades sweeping
 * their arcs, and the rain or snow building up on the glass. The windscreen is a small grid of cells, each
 * covered 0 (clear) to 1 (blind); a blade clears only the cells it passes over, so the corners it never
 * reaches stay blurred (asked by the owner). The side windows are never wiped: one level for all of them.
 * Pure logic, no DOM.
 *
 * Glass frame: x across the windscreen from the driver's left, y up from its bottom edge, both in units of
 * the height of the glass; angles from +x, counter-clockwise.
 */

/** @typedef {import('../settings/settings.js').Settings['wipers']} WiperSettings */
/** @typedef {WiperSettings['bus']} GlassSettings */
/** @typedef {import('./weather.js').Weather} Weather */

/** Positions of the stalk, in the order a press goes through them. */
export const WIPER_MODES = /** @type {const} */ (['off', 'intermittent', 'fast']);
/** @typedef {typeof WIPER_MODES[number]} WiperMode */

/** @param {WiperMode} mode @returns {WiperMode} the position after one more press */
export function nextWiperMode(mode) {
  return WIPER_MODES[(WIPER_MODES.indexOf(mode) + 1) % WIPER_MODES.length];
}

/**
 * A blade of the glass: its pivot and its reach (glass units), and its angle parked and at the end of a
 * stroke (rad).
 * @typedef {{x: number, y: number, inner: number, length: number, park: number, end: number}} Blade
 */

/**
 * The blades of a glass from its settings: two blades side by side moving together (tandem, as on most city
 * buses), or one long blade in the middle.
 * @param {GlassSettings} g @returns {Blade[]}
 */
export function glassBlades(g) {
  const aspect = g.width / g.height;
  const pivots = g.blades === 2 ? [g.pivotLeft, g.pivotRight] : [0.5];
  return pivots.map((share) => ({
    x: share * aspect,
    y: g.pivotDrop,
    inner: g.bladeInner,
    length: g.bladeLength,
    park: g.parkAngle,
    end: g.endAngle,
  }));
}

/**
 * Angle of a blade (rad) at `travel`, 0 parked to 1 at the end of its stroke.
 * @param {Blade} blade @param {number} travel
 */
export function bladeAngle(blade, travel) {
  return blade.park + travel * (blade.end - blade.park);
}

/**
 * How far along its stroke the blade is at `phase` of a wipe cycle (0 to 1): up and back, slow at both ends
 * like the crank of a wiper motor.
 * @param {number} phase
 */
export function strokeTravel(phase) {
  return (1 - Math.cos(2 * Math.PI * phase)) / 2;
}

/**
 * Rain or snow reaching the glass per second, as a share of a blind glass: none when dry or under cover,
 * more at speed, where the vehicle drives into it. The weather has no intensity (#78): one rate for rain,
 * one for snow.
 * @param {Weather} weather @param {number} speed m/s, either way @param {boolean} covered in a tunnel
 * @param {WiperSettings} p
 */
export function buildUpRate(weather, speed, covered, p) {
  if (weather === 'dry' || covered) return 0;
  const rate = weather === 'rain' ? p.rainRate : p.snowRate;
  return rate * (1 + p.speedGain * Math.abs(speed));
}

/**
 * A number in [0, 1) that only depends on the cell, so that the glass looks the same at every game.
 * @param {number} k
 */
function cellNoise(k) {
  const x = Math.sin(k * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * Share of the build-up rate each cell gets: uneven drops of rain; snow piling up at the bottom and the
 * sides of the glass, where the wind and the frame hold it.
 * @param {number} columns @param {number} rows @param {Weather} weather @param {WiperSettings} p
 * @returns {Float32Array} by row from the top, then column from the left
 */
export function cellWeights(columns, rows, weather, p) {
  const weights = new Float32Array(columns * rows);
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < columns; i++) {
      const k = j * columns + i;
      let w = 1 - p.variation + p.variation * 2 * cellNoise(k);
      if (weather === 'snow') {
        const down = (j + 0.5) / rows,
          side = Math.abs((i + 0.5) / columns - 0.5) * 2;
        w *= 1 + p.snowBottomBias * down * down + p.snowEdgeBias * side * side;
      }
      weights[k] = w;
    }
  return weights;
}

/**
 * The stalk and the motor: a press goes to the next position; the blades run a full cycle each time,
 * at once when switched on, then without a pause when fast or after a pause when intermittent; switched
 * off, they finish their cycle and park.
 */
export class WiperStalk {
  /** @param {WiperSettings} params */
  constructor(params) {
    this.p = params;
    /** @type {WiperMode} */
    this.mode = 'off';
    /** share of the current cycle done, 0 to 1; -1 parked */
    this.phase = -1;
    /** time before the next cycle of the intermittent position (s) */
    this.wait = 0;
    /** how far along the stroke the blades are: 0 parked to 1 at the end */
    this.travel = 0;
  }

  /** One more press of the stalk: the blades start a cycle at once when switched on. */
  press() {
    this.mode = nextWiperMode(this.mode);
    if (this.mode !== 'off' && this.phase < 0) this.phase = 0;
    this.wait = 0;
  }

  /** Length of a wipe cycle in the current position (s). */
  cycle() {
    return this.mode === 'fast' ? this.p.fastCycle : this.p.intermittentCycle;
  }

  /**
   * Move the blades on by `dt` seconds.
   * @param {number} dt @returns {boolean} whether a stroke started (up or back), for the sound of the blades
   */
  step(dt) {
    if (this.phase < 0) {
      if (this.mode === 'off') return false;
      this.wait -= dt;
      if (this.wait > 0) return false;
      this.phase = 0;
    }
    const before = this.phase;
    const started = before === 0;
    this.phase += dt / this.cycle();
    const turned = before < 0.5 && this.phase >= 0.5;
    if (this.phase >= 1) {
      if (this.mode === 'fast') this.phase -= 1;
      else {
        this.phase = -1;
        this.wait = this.p.intermittentPause;
      }
    }
    this.travel = this.phase < 0 ? 0 : strokeTravel(this.phase);
    return started || turned || (this.mode === 'fast' && this.phase < before);
  }
}

/**
 * The glass of the player's vehicle: how covered each cell of the windscreen is, and the side windows.
 */
export class Glass {
  /**
   * @param {GlassSettings} glass @param {WiperSettings} params @param {Weather} weather
   */
  constructor(glass, params, weather) {
    this.p = params;
    this.weather = weather;
    this.columns = params.columns;
    this.rows = params.rows;
    this.blades = glassBlades(glass);
    /** cover of each cell, 0 clear to 1 blind, by row from the top */
    this.cover = new Float32Array(this.columns * this.rows);
    this.weights = cellWeights(this.columns, this.rows, weather, params);
    /** cover of the side windows, never wiped */
    this.side = 0;
    const aspect = glass.width / glass.height;
    // polar place of every cell around every pivot, measured once (no work per frame but the comparisons)
    const n = this.cover.length;
    this.angles = new Float32Array(n * this.blades.length);
    this.radii = new Float32Array(n * this.blades.length);
    this.blades.forEach((blade, b) => {
      for (let k = 0; k < n; k++) {
        const x = (((k % this.columns) + 0.5) / this.columns) * aspect,
          y = 1 - (Math.floor(k / this.columns) + 0.5) / this.rows;
        this.angles[b * n + k] = Math.atan2(y - blade.y, x - blade.x);
        this.radii[b * n + k] = Math.hypot(x - blade.x, y - blade.y);
      }
    });
  }

  /**
   * Rain or snow builds up for `dt` seconds, then the blades clear what they passed over between the two
   * travels of their stroke.
   * @param {number} dt s @param {number} rate share of a blind glass per second (buildUpRate)
   * @param {number} from travel of the blades before the move (0 to 1) @param {number} to after it
   */
  step(dt, rate, from, to) {
    const { cover, weights } = this;
    const gain = rate * dt;
    if (gain > 0) for (let k = 0; k < cover.length; k++) cover[k] = Math.min(1, cover[k] + gain * weights[k]);
    this.side = Math.min(1, this.side + gain);
    if (from !== to) this.wipe(from, to);
  }

  /**
   * Clear the cells the blades swept between two travels, but for a film the blade leaves behind.
   * @param {number} from @param {number} to
   */
  wipe(from, to) {
    const n = this.cover.length;
    const left = this.weather === 'snow' ? this.p.snowResidual : this.p.rainResidual;
    this.blades.forEach((blade, b) => {
      const a = bladeAngle(blade, from),
        c = bladeAngle(blade, to);
      const low = Math.min(a, c),
        high = Math.max(a, c);
      for (let k = 0; k < n; k++) {
        const r = this.radii[b * n + k],
          angle = this.angles[b * n + k];
        if (r >= blade.inner && r <= blade.length && angle >= low && angle <= high)
          this.cover[k] = Math.min(this.cover[k], left);
      }
    });
  }
}
