// @ts-check
/**
 * People walking in the streets (#50): on the sidewalks along both sides of the streets of the road graph
 * (ADR 0002), turning at random at the junctions, and sometimes crossing at a zebra crossing once no vehicle
 * comes. They appear and disappear out of sight around the bus. While on a crossing they are obstacles for
 * the traffic (ADR 0007). Pure logic, world metres (x east, y north).
 */
import { classSpeed, cumulative, nearestTo, polylinePoint } from './traffic.js';
import { SegmentCells } from './segmentCells.js';

/** @typedef {import('../settings/settings.js').Settings['pedestrians']} PedestrianSettings */
/** @typedef {import('../common/types.js').RoadsData} RoadsData */
/** @typedef {import('./traffic.js').Point} Point */

/**
 * @typedef {object} Detour a stretch where people pass behind parked cars
 * @property {number} start @property {number} end distances along the walkway (m), outside of it for the cars of
 *   the next one @property {number} beyond how far beyond the carriageway people walk there (m)
 */

/**
 * @typedef {object} Walkway a street with its two sidewalks
 * @property {number} a start node @property {number} b end node
 * @property {Float64Array} pts flat [x, y, ...] from a to b @property {Float64Array} cum distance at each point
 * @property {number} length @property {number} width width of the carriageway (m)
 * @property {number[]} crossings distances of its zebra crossings from a, sorted
 * @property {[Detour[], Detour[]]} detours around the cars parked on its right and left sidewalks (#80)
 * @property {[boolean, boolean]} onTrack whether its right and left sidewalks run along a tram track (#191)
 */

/**
 * @typedef {object} Pedestrian
 * @property {number} id @property {number} edge walkway @property {number} s distance from its start node
 * @property {1 | -1} dir walking towards b (1) or a (-1) @property {1 | -1} side right (1) or left (-1) sidewalk, seen from a to b
 * @property {number} speed m/s @property {number} look sprite variant
 * @property {'walk' | 'wait' | 'cross'} state @property {number} t progress of the crossing, 0..1
 * @property {number} waited time waiting at the kerb (s)
 * @property {number} lastCrossing distance of the last crossing passed on this walkway, NaN when none
 * @property {number} x @property {number} y
 * @property {number} h way the person faces (rad, 0 = east) @property {number} walked ground covered (m)
 * @property {boolean} moving whether it walked at the last step
 */

/** Side of the cells that index the walkways (m). */
const CELL = 200;

/** Sidewalks of the streets, and where they cross. */
export class Walkways {
  /**
   * @param {RoadsData} roads @param {import('../settings/settings.js').Settings['traffic']['speeds']} speeds the
   * streets with a speed limit for the traffic, in built-up areas when the data tells them (#94), have sidewalks
   */
  constructor(roads, speeds) {
    const tunnel = roads.flags.indexOf('tunnel');
    // nobody walks along a motorway or an expressway (ADR 0019)
    const expressway = roads.flags.indexOf('expressway');
    // people walk in towns, villages and hamlets only (#94)
    const builtUp = roads.flags.indexOf('built_up');
    /** @type {Walkway[]} */
    this.edges = [];
    /** @type {Map<number, number[]>} walkways at each node */
    this.atNode = new Map();
    /** @type {Map<number, number>} walkway of each road edge that has sidewalks */
    this.ofRoad = new Map();
    /** @type {Map<string, number[]>} */
    this.cells = new Map();
    for (const [road, edge] of roads.edges.entries()) {
      const [a, b, cls, widthDm, , mask] = edge;
      if (!classSpeed(roads.classes[cls], speeds) || (tunnel >= 0 && mask & (1 << tunnel))) continue;
      if (builtUp >= 0 && !(mask & (1 << builtUp))) continue;
      if (expressway >= 0 && mask & (1 << expressway)) continue;
      const pts = Float64Array.from(edge.slice(6), (v) => v / 10);
      const cum = cumulative(pts);
      const id = this.edges.length;
      this.ofRoad.set(road, id);
      this.edges.push({
        a,
        b,
        pts,
        cum,
        length: cum[cum.length - 1],
        width: widthDm / 10,
        crossings: [],
        detours: [[], []],
        onTrack: [false, false],
      });
      for (const node of [a, b]) push(this.atNode, node, id);
      const keys = new Set();
      for (let k = 0; k < pts.length; k += 2) keys.add(cellKey(pts[k], pts[k + 1]));
      for (const key of keys) push(this.cells, key, id);
    }
  }

  /**
   * Walkways passing near (x, y), within `radius` rounded up to whole cells.
   * @param {number} x @param {number} y @param {number} radius @returns {number[]}
   */
  near(x, y, radius) {
    const reach = Math.ceil(radius / CELL);
    const ci = Math.floor(x / CELL),
      cj = Math.floor(y / CELL);
    const out = new Set();
    for (let i = ci - reach; i <= ci + reach; i++)
      for (let j = cj - reach; j <= cj + reach; j++)
        for (const id of this.cells.get(`${i}_${j}`) ?? []) out.add(id);
    return [...out];
  }

  /**
   * Put each zebra crossing on the nearest street within `reach` metres.
   * @param {number[]} points flat [x, y, ...] centres of the crossings @param {number} reach
   */
  addCrossings(points, reach) {
    for (let k = 0; k + 1 < points.length; k += 2) {
      const x = points[k],
        y = points[k + 1];
      let best = { id: -1, s: 0, d: reach };
      for (const id of this.near(x, y, reach)) {
        const found = nearestOnPolyline(this.edges[id], x, y);
        if (found.d < best.d) best = { id, ...found };
      }
      if (best.id >= 0) this.edges[best.id].crossings.push(best.s);
    }
    for (const edge of this.edges) edge.crossings.sort((p, q) => p - q);
  }

  /**
   * People pass behind the parked cars, between them and the buildings (#80).
   * @param {number[]} walk flat [road edge, side, start, end, beyond, ...] of roadside.json (dm)
   */
  behindParkedCars(walk) {
    for (let k = 0; k + 4 < walk.length; k += 5) {
      const id = this.ofRoad.get(walk[k]);
      if (id === undefined) continue;
      const side = walk[k + 1] > 0 ? 1 : -1;
      const [start, end, beyond] = walk.slice(k + 2, k + 5).map((v) => v / 10);
      const edge = this.edges[id];
      edge.detours[side > 0 ? 0 : 1].push({ start, end, beyond });
      this.carryOn(id, edge.b, side, edge.length - end, edge.length - start, beyond);
      this.carryOn(id, edge.a, /** @type {1 | -1} */ (-side), start, end, beyond);
    }
  }

  /**
   * Where a street goes on as another edge, the detour around cars near its end goes on too: nobody jumps
   * sideways at the node.
   * @param {number} id @param {number} node end of the walkway `id` people walk to
   * @param {1 | -1} side of the cars, seen by them @param {number} from distance of the cars before the node (m)
   * @param {number} to @param {number} beyond
   */
  carryOn(id, node, side, from, to, beyond) {
    const met = this.atNode.get(node) ?? [];
    const next = met.find((other) => other !== id);
    if (from >= beyond || met.length !== 2 || next === undefined) return;
    const edge = this.edges[next];
    const forward = edge.a === node;
    const detour = forward
      ? { start: -to, end: -from, beyond }
      : { start: edge.length + from, end: edge.length + to, beyond };
    edge.detours[side > 0 === forward ? 0 : 1].push(detour);
    this.carryOn(next, forward ? edge.b : edge.a, side, from + edge.length, to + edge.length, beyond);
  }

  /**
   * Distance of a sidewalk from the centre line of its street at `s` m from its start: `offset` m beyond the
   * carriageway, or behind the parked cars, reached and left at 45 degrees.
   * @param {number} id @param {1 | -1} side @param {number} offset @param {number} s
   */
  lateral(id, side, offset, s) {
    const edge = this.edges[id];
    let beyond = offset;
    for (const d of edge.detours[side > 0 ? 0 : 1])
      beyond = Math.max(beyond, d.beyond - Math.max(d.start - s, s - d.end, 0));
    return edge.width / 2 + beyond;
  }

  /**
   * Mark the sidewalks that run along a tram track (#191): where the street data is narrower than the street
   * with its tracks, a sidewalk drawn beside the carriageway falls on the rails. A sidewalk is on a track
   * when `run` metres of it in a row lie within `clearance` of a track axis; a sidewalk crossing the tracks
   * at a junction is not.
   * @param {number[][]} trackEdges tracks.json edges [from, to, oneway, level, x, y, ...] in decimetres
   * @param {number} offset distance of the sidewalks beyond the carriageway edge (m)
   * @param {{trackClearance: number, trackRun: number, trackSample: number}} p
   */
  keepOffTracks(trackEdges, offset, p) {
    // cells as long as a run: a few of them hold every track near a sidewalk point
    const lines = trackEdges.map((e) => Float64Array.from(e.slice(4), (v) => v / 10));
    const tracks = new SegmentCells(lines, p.trackRun);
    for (let id = 0; id < this.edges.length; id++) {
      const edge = this.edges[id];
      for (const side of /** @type {const} */ ([1, -1])) {
        let run = 0;
        for (let s = 0; s <= edge.length && run < p.trackRun; s += p.trackSample) {
          const at = this.pointAt(id, s, side * this.lateral(id, side, offset, s));
          run = tracks.within(at.x, at.y, p.trackClearance) ? run + p.trackSample : 0;
        }
        edge.onTrack[side > 0 ? 0 : 1] = run >= p.trackRun;
      }
    }
  }

  /**
   * Whether a sidewalk of a walkway is clear of the tram tracks.
   * @param {number} id @param {1 | -1} side
   */
  free(id, side) {
    return !this.edges[id].onTrack[side > 0 ? 0 : 1];
  }

  /**
   * Points of the sidewalks within `reach` of (x, y), every `step` m along each side of the streets,
   * `offset` m beyond the carriageway edge: where "replace" puts a stuck pedestrian back (#205).
   * @param {number} x @param {number} y @param {number} reach @param {number} step @param {number} offset
   * @returns {{x: number, y: number}[]}
   */
  sidewalkSpots(x, y, reach, step, offset) {
    const out = [];
    for (const id of this.near(x, y, reach)) {
      const edge = this.edges[id];
      for (let s = 0; s <= edge.length; s += step)
        for (const side of /** @type {const} */ ([1, -1])) {
          const at = this.pointAt(id, s, side * this.lateral(id, side, offset, s));
          if (Math.hypot(at.x - x, at.y - y) <= reach) out.push(at);
        }
    }
    return out;
  }

  /**
   * Point of a sidewalk: `lateral` metres right of the street centre line at distance `s` from its start.
   * @param {number} id @param {number} s @param {number} lateral
   */
  pointAt(id, s, lateral) {
    const edge = this.edges[id];
    return polylinePoint(edge.pts, edge.cum, s, lateral);
  }
}

/** @param {number} x @param {number} y */
const cellKey = (x, y) => `${Math.floor(x / CELL)}_${Math.floor(y / CELL)}`;

/**
 * @template K @param {Map<K, number[]>} map @param {K} key @param {number} value
 */
function push(map, key, value) {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

/**
 * Nearest point of a polyline to (x, y): its distance along the line and from the point.
 * @param {{pts: Float64Array, cum: Float64Array}} line @param {number} x @param {number} y
 */
function nearestOnPolyline(line, x, y) {
  let best = { s: 0, d: Infinity };
  for (let k = 1; k < line.cum.length; k++) {
    const x0 = line.pts[k * 2 - 2],
      y0 = line.pts[k * 2 - 1];
    const dx = line.pts[k * 2] - x0,
      dy = line.pts[k * 2 + 1] - y0;
    const L2 = dx * dx + dy * dy || 1;
    const f = Math.min(1, Math.max(0, ((x - x0) * dx + (y - y0) * dy) / L2));
    const d = Math.hypot(x0 + dx * f - x, y0 + dy * f - y);
    if (d < best.d) best = { s: line.cum[k - 1] + f * Math.sqrt(L2), d };
  }
  return best;
}

/**
 * Centres of the zebra crossings of the tiles: their stripes grouped by distance.
 * @param {Iterable<[string, {crossings: number[][]}]>} tiles key "i_j" and data
 * @param {{x0: number, y0: number, size: number}} index tile grid (m) @param {number} gather stripes closer than this (m) form one crossing
 * @returns {number[]} flat [x, y, ...] world metres
 */
export function crossingCentres(tiles, index, gather) {
  /** @type {{x: number, y: number, n: number}[]} */
  const groups = [];
  for (const [key, tile] of tiles) {
    const [i, j] = key.split('_').map(Number);
    const ox = index.x0 + i * index.size,
      oy = index.y0 + j * index.size;
    for (const stripe of tile.crossings) {
      let x = 0,
        y = 0;
      for (let k = 0; k + 1 < stripe.length; k += 2) {
        x += stripe[k] / 10;
        y += stripe[k + 1] / 10;
      }
      x = ox + x / (stripe.length / 2);
      y = oy + y / (stripe.length / 2);
      const group = groups.find((g) => Math.hypot(g.x / g.n - x, g.y / g.n - y) < gather);
      if (group) {
        group.x += x;
        group.y += y;
        group.n++;
      } else groups.push({ x, y, n: 1 });
    }
  }
  return groups.flatMap((g) => [g.x / g.n, g.y / g.n]);
}

/**
 * Who is around: vehicles about to drive over a point, and obstacles a pedestrian must not walk into.
 * @typedef {object} Surroundings
 * @property {(x: number, y: number, impatient: boolean) => boolean} vehicleComing an impatient person only
 *   waits for the vehicles very close
 * @property {(x: number, y: number) => boolean} vehicleWaiting a stopped vehicle waits at the point
 * @property {(x: number, y: number) => boolean} blocked
 */

/** People walking around the player's bus. */
export class Pedestrians {
  /**
   * @param {Walkways} walkways @param {PedestrianSettings} settings @param {number} looks sprite variants
   * @param {() => number} random 0..1, seeded in the tests
   */
  constructor(walkways, settings, looks, random) {
    this.walkways = walkways;
    this.p = settings;
    this.looks = looks;
    this.random = random;
    /** @type {Pedestrian[]} */
    this.people = [];
    this.nextId = 1;
    this.started = false;
    /** @type {{key: string, count: number} | null} people wanted around the cell of the bus */
    this.wantedCache = null;
    this.time = 0;
    /** @type {Map<string, number>} time each crossing was last stepped on, by "walkway:distance" */
    this.lastUse = new Map();
  }

  /**
   * Distance of a sidewalk from the street centre line at `s`.
   * @param {number} edge @param {1 | -1} side @param {number} s
   */
  offset(edge, side, s) {
    return this.walkways.lateral(edge, side, this.p.sidewalkOffset, s);
  }

  /**
   * Move everybody by `dt` seconds, then remove those far from every bus of the players and add new ones
   * out of their sight (#51).
   * @param {number} dt @param {readonly Point[]} centres @param {Surroundings} around
   */
  update(dt, centres, around) {
    this.time += dt;
    for (const person of this.people) this.follow(person, dt, around);
    this.people = this.people.filter((q) => nearestTo(centres, q.x, q.y) <= this.p.despawnRadius);
    this.spawn(centres, this.started ? this.p.spawnMinDistance : this.p.startMinDistance);
    this.started = true;
  }

  /**
   * One step of a person and of its legs: it faces the way it goes.
   * @param {Pedestrian} q @param {number} dt @param {Surroundings} around
   */
  follow(q, dt, around) {
    const { x, y } = q;
    this.step(q, dt, around);
    const length = Math.hypot(q.x - x, q.y - y);
    q.moving = length > 0;
    if (!q.moving) return;
    q.h = Math.atan2(q.y - y, q.x - x);
    q.walked += length;
  }

  /**
   * One step of a person: crossing, waiting at the kerb or walking along the sidewalk.
   * @param {Pedestrian} q @param {number} dt @param {Surroundings} around
   */
  step(q, dt, around) {
    if (q.state === 'wait') {
      q.waited += dt;
      if (around.vehicleComing(q.x, q.y, q.waited > this.p.patience)) return;
      // a crossing used without a break would stop the waiting vehicles for ever: people let them go
      const key = `${q.edge}:${q.s}`;
      const used = this.lastUse.get(key) ?? -Infinity;
      const busy = this.time - used > this.p.crossingGroup && this.time - used < this.p.crossingRest;
      if (busy && around.vehicleWaiting(q.x, q.y)) return;
      if (this.time - used > this.p.crossingGroup) this.lastUse.set(key, this.time);
      q.state = 'cross';
      q.t = 0;
    }
    if (q.state === 'cross') {
      q.t += (q.speed * dt) / (this.offset(q.edge, 1, q.s) + this.offset(q.edge, -1, q.s));
      if (q.t >= 1) {
        q.side = /** @type {1 | -1} */ (-q.side);
        q.state = 'walk';
      }
      this.place(q);
      return;
    }
    const before = q.s;
    const next = q.s + q.dir * q.speed * dt;
    const seen = next + q.dir * this.p.lookAhead;
    const ahead = this.walkways.pointAt(q.edge, seen, q.side * this.offset(q.edge, q.side, seen));
    if (around.blocked(ahead.x, ahead.y)) return;
    q.s = next;
    const crossing = this.crossingPassed(q, before);
    if (crossing !== null) {
      q.lastCrossing = crossing;
      const across = /** @type {1 | -1} */ (-q.side);
      if (this.random() < this.p.crossChance && this.walkways.free(q.edge, across)) {
        q.s = crossing;
        q.state = 'wait';
        q.waited = 0;
      }
    }
    const edge = this.walkways.edges[q.edge];
    if (q.s < 0 || q.s > edge.length) this.turn(q);
    this.place(q);
  }

  /**
   * Zebra crossing of the walkway passed during the last step, if any (and not the one just used).
   * @param {Pedestrian} q @param {number} before distance before the step @returns {number | null}
   */
  crossingPassed(q, before) {
    const lo = Math.min(before, q.s),
      hi = Math.max(before, q.s);
    for (const s of this.walkways.edges[q.edge].crossings)
      if (s >= lo && s <= hi && s !== q.lastCrossing) return s;
    return null;
  }

  /**
   * At the end of a walkway: on to another street of the node (back only at a dead end), on the sidewalk
   * nearest to where the person stands.
   * @param {Pedestrian} q
   */
  turn(q) {
    const here = this.walkways.pointAt(q.edge, q.s, q.side * this.offset(q.edge, q.side, q.s));
    const edge = this.walkways.edges[q.edge];
    const node = q.dir > 0 ? edge.b : edge.a;
    const all = this.walkways.atNode.get(node) ?? [q.edge];
    const open = (/** @type {number} */ id) => this.walkways.free(id, 1) || this.walkways.free(id, -1);
    const others = all.filter((id) => id !== q.edge && open(id));
    const choices = others.length ? others : all;
    const id = choices[Math.floor(this.random() * choices.length)];
    const next = this.walkways.edges[id];
    q.edge = id;
    q.dir = next.a === node ? 1 : -1;
    q.s = q.dir > 0 ? 0 : next.length;
    q.lastCrossing = NaN;
    /** @param {1 | -1} side */
    const gap = (side) => {
      const p = this.walkways.pointAt(id, q.s, side * this.offset(id, side, q.s));
      return Math.hypot(p.x - here.x, p.y - here.y);
    };
    const right = this.walkways.free(id, 1),
      left = this.walkways.free(id, -1);
    q.side = right && (!left || gap(1) <= gap(-1)) ? 1 : left ? -1 : q.side;
  }

  /** Position of a person, on a sidewalk or on the crossing. @param {Pedestrian} q */
  place(q) {
    const near = this.offset(q.edge, q.side, q.s);
    const across = near + this.offset(q.edge, /** @type {1 | -1} */ (-q.side), q.s);
    const lateral = q.side * (q.state === 'cross' ? near - across * q.t : near);
    const at = this.walkways.pointAt(q.edge, q.s, lateral);
    q.x = at.x;
    q.y = at.y;
  }

  /**
   * Streets within spawnRadius of any of the buses, each once (#51).
   * @param {readonly Point[]} centres
   */
  streetsAround(centres) {
    return [...new Set(centres.flatMap((c) => this.walkways.near(c.x, c.y, this.p.spawnRadius)))];
  }

  /**
   * People wanted around the buses: `density` per km of the streets with sidewalks near any of them (none in
   * the countryside, #94), at most `count` in all (shared by the players, #51); computed again when a bus
   * enters another cell.
   * @param {readonly Point[]} centres
   */
  wanted(centres) {
    const key = centres.map((c) => cellKey(c.x, c.y)).join(' ');
    if (this.wantedCache?.key !== key) {
      let km = 0;
      for (const id of this.streetsAround(centres)) km += this.walkways.edges[id].length / 1000;
      this.wantedCache = { key, count: Math.min(this.p.count, Math.round(this.p.density * km)) };
    }
    return this.wantedCache.count;
  }

  /**
   * Add people up to the wanted count on sidewalks between `minDistance` from every bus and spawnRadius from
   * the nearest one.
   * @param {readonly Point[]} centres @param {number} minDistance
   */
  spawn(centres, minDistance) {
    const wanted = this.wanted(centres);
    if (this.people.length >= wanted) return;
    const near = this.streetsAround(centres);
    if (!near.length) return;
    for (let attempt = 0; attempt < this.p.spawnAttempts && this.people.length < wanted; attempt++) {
      const edge = near[Math.floor(this.random() * near.length)];
      const s = this.random() * this.walkways.edges[edge].length;
      /** @type {1 | -1} */
      let side = this.random() < 0.5 ? 1 : -1;
      if (!this.walkways.free(edge, side)) side = /** @type {1 | -1} */ (-side);
      if (!this.walkways.free(edge, side)) continue;
      /** @type {Pedestrian} */
      const q = {
        id: this.nextId++,
        edge,
        s,
        dir: this.random() < 0.5 ? 1 : -1,
        side,
        speed: this.p.speed * (1 - this.p.speedSpread / 2 + this.random() * this.p.speedSpread),
        look: Math.floor(this.random() * this.looks),
        state: 'walk',
        t: 0,
        waited: 0,
        lastCrossing: NaN,
        x: 0,
        y: 0,
        h: 0,
        // people do not walk in step
        walked: this.nextId * 0.37,
        moving: false,
      };
      this.place(q);
      const d = nearestTo(centres, q.x, q.y);
      if (d >= minDistance && d <= this.p.spawnRadius) this.people.push(q);
    }
  }

  /**
   * People on a crossing, as obstacles for the traffic.
   * @returns {import('./traffic.js').Obstacle[]}
   */
  obstacles() {
    return this.people
      .filter((q) => q.state === 'cross')
      .map((q) => ({ x: q.x, y: q.y, r: this.p.obstacleRadius, v: 0, h: 0 }));
  }
}
