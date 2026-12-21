// @ts-check
/**
 * The headlight switch of the player's bus or tram: automatic at the start (lit in the dark, as before the
 * switch), then forced on or off by the player. Pure logic, no DOM.
 */

/** @typedef {import('../settings/settings.js').Settings['headlights']} HeadlightSettings */
/** @typedef {'auto' | 'on' | 'off'} HeadlightMode */

/**
 * The switch: the first press forces the headlights to the opposite of what they show, so that it always
 * changes what the player sees; the next presses toggle them on and off.
 */
export class HeadlightSwitch {
  /** @param {HeadlightSettings} params */
  constructor(params) {
    this.p = params;
    /** @type {HeadlightMode} */
    this.mode = 'auto';
  }

  /**
   * Whether the headlights show lit, `night` being the darkness of the sky (0 day to 1 night).
   * @param {number} night
   */
  lit(night) {
    if (this.mode === 'auto') return night >= this.p.autoNight;
    return this.mode === 'on';
  }

  /**
   * One press of the switch. @param {number} night darkness of the sky, 0 to 1
   * @returns {boolean} whether the headlights are now on
   */
  press(night) {
    this.mode = this.lit(night) ? 'off' : 'on';
    return this.mode === 'on';
  }

  /**
   * Share of the full night beam the headlights cast (0 to 1): the darkness when automatic, at least a weak
   * beam by day when forced on (it barely shows in the sun), none when off.
   * @param {number} night
   */
  beam(night) {
    if (this.mode === 'off') return 0;
    if (this.mode === 'on') return Math.max(night, this.p.dayBeam);
    return night;
  }

  /**
   * How the lamps of the vehicle look: following the night glow of every vehicle when automatic, else lit
   * or unlit whatever the hour.
   * @returns {'auto' | 'lit' | 'unlit'}
   */
  lamps() {
    if (this.mode === 'auto') return 'auto';
    return this.mode === 'on' ? 'lit' : 'unlit';
  }
}
