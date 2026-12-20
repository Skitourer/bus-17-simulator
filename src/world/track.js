// @ts-check
/**
 * Real route of one direction of the line: resampled polyline (constant step), altitude, heading, curvature.
 * The whole simulation relies on the distance along the route `s` (metres from the starting terminus).
 * Local frame: x = east, y = north (metres), z = altitude (metres). Heading `h` = math angle (0 = east,
 * counter-clockwise).
 */
export class Track {
  /** @param {import('../common/types.js').Route} dir @param {number} step */
  constructor(dir, step) {
    const n = dir.pts.length / 3;
    this.n = n;
    this.step = step;
    this.length = (n - 1) * step;
    this.x = new Float64Array(n);
    this.y = new Float64Array(n);
    this.z = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      this.x[i] = dir.pts[i * 3];
      this.y[i] = dir.pts[i * 3 + 1];
      this.z[i] = dir.pts[i * 3 + 2];
    }
    // unwrapped heading (continuous, no 2pi jump) -> easy interpolation and averages
    this.h = new Float64Array(n);
    let prev = 0;
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1),
        b = Math.min(n - 1, i + 1);
      let h = Math.atan2(this.y[b] - this.y[a], this.x[b] - this.x[a]);
      if (i > 0) {
        while (h - prev > Math.PI) h -= 2 * Math.PI;
        while (h - prev < -Math.PI) h += 2 * Math.PI;
      }
      this.h[i] = h;
      prev = h;
    }
    // smoothed curvature (1/m, > 0 = left-hand bend)
    this.k = new Float64Array(n);
    const W = 4;
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - W),
        b = Math.min(n - 1, i + W);
      this.k[i] = b > a ? (this.h[b] - this.h[a]) / ((b - a) * step) : 0;
    }
    this.stops = dir.stops;
    this.headsign = dir.headsign;
    this.services = dir.services;
  }

  /**
   * value of an array interpolated at distance s (linear extrapolation beyond the route)
   * @param {Float64Array} arr @param {number} s
   */
  _lerp(arr, s) {
    const f = s / this.step;
    const i = Math.max(0, Math.min(this.n - 2, Math.floor(f)));
    const t = f - i;
    return arr[i] + (arr[i + 1] - arr[i]) * t;
  }
  /** @param {number} s */
  heading(s) {
    return this._lerp(this.h, Math.max(0, Math.min(this.length, s)));
  }
  /** @param {number} s */
  curv(s) {
    return this._lerp(this.k, Math.max(0, Math.min(this.length, s)));
  }
  /** @param {number} s */
  alt(s) {
    return this._lerp(this.z, Math.max(0, Math.min(this.length, s)));
  }
  /** mean slope (m/m) over [s, s+span] @param {number} s */
  slope(s, span = 10) {
    return (this.alt(s + span) - this.alt(s)) / span;
  }

  /** world position of the point at distance s, shifted sideways by d (m, > 0 = to the right) @param {number} s */
  pos(s, d = 0) {
    let x, y;
    if (s < 0 || s > this.length) {
      // straight extension beyond the termini
      const e = s < 0 ? 0 : this.length,
        h = this.heading(e);
      x = this._lerp(this.x, e) + Math.cos(h) * (s - e);
      y = this._lerp(this.y, e) + Math.sin(h) * (s - e);
    } else {
      x = this._lerp(this.x, s);
      y = this._lerp(this.y, s);
    }
    const h = this.heading(s);
    return { x: x + Math.sin(h) * d, y: y - Math.cos(h) * d, z: this.alt(s), h };
  }

  /** mean heading over [s, s+span] (for a camera that does not shake) @param {number} s @param {number} span */
  meanHeading(s, span) {
    let acc = 0;
    const N = 6;
    for (let i = 0; i <= N; i++) acc += this.heading(s + (span * i) / N);
    return acc / (N + 1);
  }
}
