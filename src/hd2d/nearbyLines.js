// @ts-check
/**
 * The bus lines simulated around the pedestrian (#205, ADR 0022): it may board any bus that passes, so every
 * line that comes near it runs as a real fleet. A line is fetched and its routes are built a little at each
 * frame, well before its buses are in sight; it is put to sleep once far away, and wakes at the place of its
 * timetable. The line ridden never sleeps. Pure logic: the caller fetches, builds and starts the lines.
 */

/** @typedef {import('../settings/settings.js').Settings['walk']['lines']} NearbySettings */
/** @typedef {{id: string, routes: readonly {xy: readonly number[]}[]}} LineShape a line of network.json */
/** @typedef {{departures: number[]}} LineDirection a direction of the fleet: without departures, it is asleep */

/**
 * Distance from (x, y) to the nearest route point of a line (m); the points of network.json are 20 m apart.
 * @param {LineShape} line @param {number} x @param {number} y
 */
export function lineDistance(line, x, y) {
  let best = Infinity;
  for (const { xy } of line.routes)
    for (let k = 0; k + 1 < xy.length; k += 2) best = Math.min(best, (xy[k] - x) ** 2 + (xy[k + 1] - y) ** 2);
  return Math.sqrt(best);
}

/**
 * The lines within `radius` of (x, y), nearest first.
 * @param {readonly LineShape[]} lines @param {number} x @param {number} y @param {number} radius m
 */
export function linesNear(lines, x, y, radius) {
  return lines
    .map((line) => ({ id: line.id, distance: lineDistance(line, x, y) }))
    .filter((line) => line.distance <= radius)
    .sort((a, b) => a.distance - b.distance);
}

/**
 * @template Data
 * @template {LineDirection} Direction
 * @typedef {object} NearbyHost what the caller does for a line
 * @property {(id: string) => Promise<Data>} fetch reads the line file
 * @property {(id: string, data: Data) => Iterator<void, Direction[]>} build builds its directions step by step
 * @property {(id: string, directions: Direction[]) => void} start adds them to the fleet
 * @property {() => number} clock real time (ms)
 */

/**
 * @template Data
 * @template {LineDirection} Direction
 */
export class NearbyLines {
  /**
   * @param {readonly LineShape[]} lines the bus lines of the network @param {NearbySettings} params
   * @param {NearbyHost<Data, Direction>} host
   */
  constructor(lines, params, host) {
    this.lines = lines;
    this.p = params;
    this.host = host;
    /** the lines in the fleet, awake or asleep, with their departures @type {Map<string, {direction: Direction, departures: number[]}[]>} */
    this.started = new Map();
    /** @type {Set<string>} */
    this.awake = new Set();
    /** being fetched or built @type {Set<string>} */
    this.pending = new Set();
    /** not readable: not asked again before the pedestrian has gone away @type {Set<string>} */
    this.failed = new Set();
    /** @type {{id: string, steps: Iterator<void, Direction[]>}[]} */
    this.building = [];
    this.nextCheck = -Infinity;
  }

  /**
   * A line whose directions are in the fleet, running.
   * @param {string} id @param {readonly Direction[]} directions
   */
  add(id, directions) {
    this.started.set(
      id,
      directions.map((direction) => ({ direction, departures: direction.departures })),
    );
    this.awake.add(id);
  }

  /**
   * Once per frame: which lines are near, every `checkInterval`, and a slice of the building.
   * @param {{x: number, y: number}} at the pedestrian (m) @param {string | null} ridden line it rides
   * @returns {boolean} whether the lines awake have changed
   */
  update(at, ridden) {
    const start = this.host.clock();
    let changed = false;
    if (start >= this.nextCheck) {
      this.nextCheck = start + this.p.checkInterval * 1000;
      changed = this.check(at, ridden);
    }
    while (this.building.length && this.host.clock() - start < this.p.buildBudget) {
      const { id, steps } = this.building[0];
      const step = steps.next();
      if (!step.done) continue;
      this.building.shift();
      this.pending.delete(id);
      this.host.start(id, step.value);
      this.add(id, step.value);
      changed = true;
    }
    return changed;
  }

  /**
   * Put the far lines to sleep, wake the near ones, and ask for those never met.
   * @param {{x: number, y: number}} at @param {string | null} ridden @returns {boolean}
   */
  check(at, ridden) {
    let changed = false;
    const near = linesNear(this.lines, at.x, at.y, this.p.dropRadius);
    const kept = new Set(near.map((line) => line.id));
    if (ridden) kept.add(ridden);
    for (const id of this.awake)
      if (!kept.has(id)) {
        this.sleep(id);
        changed = true;
      }
    for (const id of this.failed) if (!kept.has(id)) this.failed.delete(id);
    for (const { id, distance } of near) {
      if (distance > this.p.loadRadius || this.awake.has(id)) continue;
      if (this.started.has(id)) {
        this.wake(id);
        changed = true;
      } else if (!this.pending.has(id) && !this.failed.has(id)) this.ask(id);
    }
    return changed;
  }

  /** @param {string} id */
  sleep(id) {
    this.awake.delete(id);
    for (const { direction } of this.started.get(id) ?? []) direction.departures = [];
  }

  /** @param {string} id */
  wake(id) {
    this.awake.add(id);
    for (const { direction, departures } of this.started.get(id) ?? []) direction.departures = departures;
  }

  /** Fetch a line, then queue its building. @param {string} id */
  ask(id) {
    this.pending.add(id);
    this.host.fetch(id).then(
      (data) => void this.building.push({ id, steps: this.host.build(id, data) }),
      (error) => {
        this.pending.delete(id);
        this.failed.add(id);
        console.warn('line not loaded', id, error);
      },
    );
  }
}
