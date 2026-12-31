// @ts-check
/**
 * Ambient traffic (#49): cars and bikes driving on the road graph (ADR 0002) around the player's bus.
 * Each direction of a road edge is a lane, driven on the right. Vehicles follow the one ahead with the
 * Intelligent Driver Model (Treiber, Hennecke and Helbing, Phys. Rev. E 62, 2000), take a random way at each
 * junction, cross a junction one at a time (first come, the vehicles already on a roundabout first) and stop
 * before any obstacle on their path (the player's bus, the other buses of the line). The player's bus is a
 * priority vehicle (#95): they keep a larger gap from it and leave it the junctions it drives to; one that
 * stays stuck against it, or waits for it across its way, backs off or is removed, so that no deadlock lasts.
 * They never wait on the tram tracks where a road crosses them: they enter a crossing only with the room to
 * clear it beyond.
 * They appear and disappear out of sight around the bus. Pure logic, world metres (x east, y north), headings
 * in radians.
 */

import { carSignal, turnSide } from './indicators.js';
import { mustStop } from './signals.js';
import { clearsTracks, crossingZones, holdBeforeTracks, mergeZones } from './trackCrossings.js';

/** @typedef {import('../settings/settings.js').Settings['traffic']} TrafficSettings */
/** @typedef {import('../common/types.js').RoadsData} RoadsData */
/** @typedef {{x: number, y: number}} Point a bus of a player */

/**
 * @typedef {object} Lane one direction of a road edge
 * @property {number} edge index of the road edge @property {number} from start node @property {number} to end node
 * @property {Float64Array} pts flat [x, y, ...] in driving order @property {Float64Array} cum distance at each point
 * @property {number} length @property {number} width width of the road (m) @property {boolean} twoWay
 * @property {boolean} roundabout @property {number} speed speed limit (m/s)
 * @property {boolean} builtUp in a town, village or hamlet (#94); every lane when the data has no such flag
 * @property {boolean} bridge on a bridge deck (#75) @property {boolean} tunnel in an underpass (#86)
 */

/**
 * @typedef {object} Vehicle
 * @property {number} id @property {boolean} bike @property {number} lane @property {number} s distance along the lane
 * @property {number} v speed (m/s) @property {number} next lane taken after this one, -1 when none
 * @property {number} desired speed it wants (m/s) @property {number} length @property {number} width
 * @property {number} variant look (colour) @property {number} x @property {number} y @property {number} h
 * @property {number} reserved junction node it may cross, -1 when none
 * @property {number} [after] lane taken after the next one, once chosen, -1 when none
 * @property {number} previous lane driven before this one, -1 when none
 * @property {boolean} [gone] reached the end of a road that leaves the map, or removed to unstick the bus
 * @property {number} [stuck] time stopped against the player's bus or waiting for it (s)
 * @property {number} [backing] distance still to back off (m)
 * @property {number} [backOffs] times it backed off
 * @property {number} [pushed] time the player's bus has been pushing against it (s)
 * @property {number} [z] height of the road under it (m), when the simulation knows the heights (#75)
 * @property {'left' | 'right' | null} [signal] indicator on (#119)
 * @property {'left' | 'right' | null} [turned] side of the turn it has just taken
 * @property {number} [ridden] distance a bike has covered (m), for its pedals
 * @property {boolean} [police] a police car, during a mission of the arcade mode (ADR 0027)
 * @property {boolean} [braking] slowing down or standing: its brake lights are on (#87)
 */

/**
 * @typedef {{x: number, y: number, r: number, v: number, h: number, priority?: boolean, z?: number}} Obstacle a
 * disc, its speed and heading; `priority` for the player's bus; `z` its height, when known: a vehicle on another
 * level (on a bridge above it, on the road below) ignores it (#75)
 */

/**
 * @typedef {object} BusWait the player's bus is what a vehicle waits for
 * @property {number} gap free distance to it (m) @property {boolean} follows it drives the same way, ahead
 * @property {number} speed of the bus (m/s)
 */

/** @param {number} kmh */
const ms = (kmh) => kmh / 3.6;
/** Side of the cells that index the lanes (m): a few cells cover the spawn ring. */
const CELL = 200;

/**
 * Speed limit of a road class for the traffic, or 0 when cars do not use it (bus ways, service roads).
 * @param {string} name class name of roads.json @param {TrafficSettings['speeds']} speeds km/h
 */
export function classSpeed(name, speeds) {
  if (name === 'primary') return ms(speeds.primary);
  if (name === 'secondary') return ms(speeds.secondary);
  if (name === 'minor') return ms(speeds.minor);
  return 0;
}

/** Lanes of the road graph that cars and bikes drive on. */
export class RoadNetwork {
  /**
   * Every tunnel has a floor in the tiles (#86, #175): the cars drive through them.
   * @param {RoadsData} roads @param {TrafficSettings['speeds']} speeds
   */
  constructor(roads, speeds) {
    /** @param {string} name */
    const flag = (name) => {
      const bit = roads.flags.indexOf(name);
      return bit < 0 ? 0 : 1 << bit;
    };
    const oneway = flag('oneway'),
      reverse = flag('oneway_reverse'),
      roundabout = flag('roundabout'),
      tunnel = flag('tunnel'),
      bridge = flag('bridge'),
      builtUp = flag('built_up');
    /** @type {Lane[]} */
    this.lanes = [];
    /** @type {Map<number, number[]>} lanes leaving each node */
    this.outgoing = new Map();
    /** @type {Map<number, number[]>} lanes reaching each node */
    this.incoming = new Map();
    /** @type {Map<number, number>} road edges at each node */
    const degree = new Map();
    roads.edges.forEach((edge, index) => {
      const [a, b, cls, widthDm, , mask] = edge;
      const speed = classSpeed(roads.classes[cls], speeds);
      if (!speed) return;
      const pts = edge.slice(6).map((v) => v / 10);
      const twoWay = !(mask & (oneway | reverse));
      const common = {
        edge: index,
        width: widthDm / 10,
        twoWay,
        roundabout: Boolean(mask & roundabout),
        speed,
        builtUp: !builtUp || Boolean(mask & builtUp),
        bridge: Boolean(mask & bridge),
        tunnel: Boolean(mask & tunnel),
      };
      if (!(mask & reverse)) this.add({ ...common, from: a, to: b }, pts);
      if (!(mask & oneway)) this.add({ ...common, from: b, to: a }, reversed(pts));
      for (const node of [a, b]) degree.set(node, (degree.get(node) ?? 0) + 1);
    });
    /** @type {Set<number>} nodes where three roads or more meet */
    this.junctions = new Set([...degree].filter(([, n]) => n >= 3).map(([node]) => node));
    /** @type {Map<string, number[]>} lanes passing through each square cell */
    this.cells = new Map();
    this.lanes.forEach((lane, id) => {
      const keys = new Set();
      for (let k = 0; k < lane.pts.length; k += 2) keys.add(this.cellKey(lane.pts[k], lane.pts[k + 1]));
      for (const key of keys) {
        const list = this.cells.get(key);
        if (list) list.push(id);
        else this.cells.set(key, [id]);
      }
    });
  }

  /**
   * Side of the turn from the end of lane `a` into lane `b`, null when going about straight on.
   * @param {number} a @param {number} b @param {import('./indicators.js').IndicatorSettings} p
   */
  turn(a, b, p) {
    const from = this.lanes[a].pts,
      to = this.lanes[b].pts;
    const n = from.length;
    const before = Math.atan2(from[n - 1] - from[n - 3], from[n - 2] - from[n - 4]);
    const after = Math.atan2(to[3] - to[1], to[2] - to[0]);
    return turnSide(before, after, p);
  }

  /** @param {number} x @param {number} y */
  cellKey(x, y) {
    return `${Math.floor(x / CELL)}_${Math.floor(y / CELL)}`;
  }

  /**
   * Lanes passing near (x, y), within `radius` rounded up to whole cells.
   * @param {number} x @param {number} y @param {number} radius @returns {number[]}
   */
  lanesNear(x, y, radius) {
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
   * @param {Omit<Lane, 'pts' | 'cum' | 'length'>} lane @param {number[]} pts
   */
  add(lane, pts) {
    const cum = cumulative(pts);
    const id = this.lanes.length;
    this.lanes.push({ ...lane, pts: Float64Array.from(pts), cum, length: cum[cum.length - 1] });
    for (const [map, node] of /** @type {const} */ ([
      [this.outgoing, lane.from],
      [this.incoming, lane.to],
    ])) {
      const list = map.get(node);
      if (list) list.push(id);
      else map.set(node, [id]);
    }
  }

  /**
   * Point `offset` metres right of lane `id` at distance `s` along it, with the heading of the lane there.
   * @param {number} id @param {number} s @param {number} offset
   */
  pointAt(id, s, offset) {
    const { pts, cum } = this.lanes[id];
    return polylinePoint(pts, cum, s, offset);
  }

  /**
   * Lane taken after lane `id`: a random way out of its end node, not back on the same road unless it is a
   * dead end; -1 when the road goes nowhere. A bike stays in built-up areas: it turns back at their edge.
   * @param {number} id @param {() => number} random @param {boolean} [bike]
   */
  nextLane(id, random, bike = false) {
    const lane = this.lanes[id];
    const out = this.outgoing.get(lane.to) ?? [];
    const ahead = out.filter((other) => this.lanes[other].edge !== lane.edge);
    /** @param {number[]} list */
    const town = (list) => (bike ? list.filter((other) => this.lanes[other].builtUp) : list);
    const choices = [town(ahead), town(out), ahead, out].find((list) => list.length) ?? [];
    return choices.length ? choices[Math.floor(random() * choices.length)] : -1;
  }
}

/**
 * Point `offset` metres right of a polyline at distance `s` along it, with the heading there.
 * @param {ArrayLike<number>} pts flat [x, y, ...] @param {ArrayLike<number>} cum distance at each point
 * @param {number} s @param {number} offset
 */
export function polylinePoint(pts, cum, s, offset) {
  let k = 1;
  while (k < cum.length - 1 && cum[k] < s) k++;
  const x0 = pts[k * 2 - 2],
    y0 = pts[k * 2 - 1],
    x1 = pts[k * 2],
    y1 = pts[k * 2 + 1];
  const L = cum[k] - cum[k - 1] || 1;
  const f = Math.min(1, Math.max(0, (s - cum[k - 1]) / L));
  const dx = (x1 - x0) / L,
    dy = (y1 - y0) / L;
  return { x: x0 + (x1 - x0) * f + dy * offset, y: y0 + (y1 - y0) * f - dx * offset, h: Math.atan2(dy, dx) };
}

/**
 * Distance at each point of a polyline.
 * @param {ArrayLike<number>} pts flat [x, y, ...]
 */
export function cumulative(pts) {
  const cum = new Float64Array(pts.length / 2);
  for (let k = 1; k < cum.length; k++)
    cum[k] = cum[k - 1] + Math.hypot(pts[k * 2] - pts[k * 2 - 2], pts[k * 2 + 1] - pts[k * 2 - 1]);
  return cum;
}

/** @param {number[]} pts flat [x, y, ...] */
function reversed(pts) {
  const out = [];
  for (let k = pts.length - 2; k >= 0; k -= 2) out.push(pts[k], pts[k + 1]);
  return out;
}

/**
 * Height and tilt of a vehicle on the ground under its wheels (#93): pitch from the heights under the front
 * and rear axles, roll from those under its left and right sides (none for a bike, which rides upright).
 * @param {{x: number, y: number, h: number, width: number, bike?: boolean}} v
 * @param {number} wheelbase distance between the axles (m) @param {(x: number, y: number) => number} heightAt
 * @returns {{z: number, pitch: number, roll: number}} pitch > 0 nose up, roll > 0 left side up (radians)
 */
export function groundPose(v, wheelbase, heightAt) {
  const c = Math.cos(v.h),
    s = Math.sin(v.h);
  const half = wheelbase / 2,
    side = v.width / 2;
  const front = heightAt(v.x + c * half, v.y + s * half),
    rear = heightAt(v.x - c * half, v.y - s * half);
  const pitch = Math.atan2(front - rear, wheelbase);
  if (v.bike) return { z: (front + rear) / 2, pitch, roll: 0 };
  // left of a heading h is (-sin h, cos h)
  const left = heightAt(v.x - s * side, v.y + c * side),
    right = heightAt(v.x + s * side, v.y - c * side);
  return { z: (front + rear + left + right) / 4, pitch, roll: Math.atan2(left - right, v.width) };
}

/**
 * Acceleration of the Intelligent Driver Model.
 * @param {number} v speed @param {number} desired speed wanted on a free road @param {number} gap free distance to
 * the leader (Infinity without one) @param {number} leaderSpeed
 * @param {TrafficSettings} p acceleration, braking, minGap, headway
 */
export function idmAcceleration(v, desired, gap, leaderSpeed, p) {
  const free = 1 - Math.pow(v / Math.max(desired, 0.1), 4);
  if (gap === Infinity) return p.acceleration * free;
  const wanted =
    p.minGap +
    Math.max(0, v * p.headway + (v * (v - leaderSpeed)) / (2 * Math.sqrt(p.acceleration * p.braking)));
  return p.acceleration * (free - Math.pow(wanted / Math.max(gap, 0.1), 2));
}

/** Cars and bikes around the player's bus. */
export class Traffic {
  /**
   * @param {RoadNetwork} network @param {TrafficSettings} settings
   * @param {() => number} random 0..1, seeded in the tests
   * @param {import('./signals.js').SignalMap | null} [signals] traffic lights the vehicles obey
   */
  constructor(network, settings, random, signals = null) {
    this.network = network;
    this.p = settings;
    this.random = random;
    this.signals = signals;
    /** @type {Vehicle[]} */
    this.vehicles = [];
    /** @type {Map<number, {owner: number, since: number}>} junction node -> vehicle crossing it */
    this.reservations = new Map();
    this.time = 0;
    this.nextId = 1;
    this.started = false;
    /**
     * Height of the road at a point of a lane, on its bridge deck or underpass floor for a lane on a bridge or
     * in an underpass (#75, #86); null: no heights, every vehicle and obstacle on one level.
     * @type {((x: number, y: number, lane: Lane) => number) | null}
     */
    this.heightAt = null;
    /**
     * Turn signals of the cars (#119); null: no indicators.
     * @type {import('./indicators.js').IndicatorSettings | null}
     */
    this.indicators = null;
    /** @type {Obstacle[]} obstacles of the last step */
    this.lastObstacles = [];
    /** @type {{key: string, count: number} | null} vehicles wanted around the cell of the bus */
    this.wantedCache = null;
    /** @type {number[][]} stretches of each lane crossing the tram tracks, flat [start, end, ...] (m) */
    this.trackZones = [];
  }

  /**
   * Find where the lanes cross the tram tracks on the ground, so that no car waits on them.
   * @param {number[][]} trackEdges tracks.json edges [from, to, oneway, level, x, y, ...] in decimetres
   * @param {number} tramWidth width of a tram (m)
   */
  crossTracks(trackEdges, tramWidth) {
    const ground = trackEdges
      .filter((e) => e[3] === 0)
      .map((e) => Float64Array.from(e.slice(4), (v) => v / 10));
    const p = this.p;
    this.trackZones = crossingZones(
      this.network.lanes,
      ground,
      (lane) => (lane.twoWay ? lane.width / 4 : 0),
      {
        // a car body this close to the axis of a track overlaps a tram on it
        reach: tramWidth / 2 + p.carWidth / 2 + p.trackMargin,
        sample: p.trackSample,
        crossAngle: p.trackCrossAngle,
        merge: p.carLength + p.minGap,
      },
    );
  }

  /**
   * Stretches of tram tracks under a vehicle or ahead of it on its lane, flat [start, end, ...] from its front;
   * its rear may still be on those of the lane it comes from.
   * @param {Vehicle} v @returns {number[]}
   */
  zonesOfLane(v) {
    const front = v.s + v.length / 2;
    const before = v.previous >= 0 ? this.network.lanes[v.previous].length : 0;
    return [...this.zonesFrom(v.previous, -before - front), ...this.zonesFrom(v.lane, -front)].filter(
      (_, k, all) => all[k | 1] > -v.length,
    );
  }

  /**
   * Stretches of tram tracks of a lane that starts `offset` m from the front of a vehicle; none for lane -1.
   * @param {number} id @param {number} offset @returns {number[]}
   */
  zonesFrom(id, offset) {
    return (this.trackZones[id] ?? []).map((z) => z + offset);
  }

  /**
   * Stretches of tram tracks under a vehicle and on the path ahead of it, up to the end of the lane after the
   * next one, flat [start, end, ...] from its front, joined where it cannot wait between them: once on the
   * first ones it goes on over the others.
   * @param {Vehicle} v
   */
  zonesAhead(v) {
    const zones = this.zonesOfLane(v);
    if (v.next >= 0) {
      const lanes = this.network.lanes;
      const toNext = lanes[v.lane].length - v.s - v.length / 2;
      zones.push(...this.zonesFrom(v.next, toNext));
      zones.push(...this.zonesFrom(this.laneAfterNext(v), toNext + lanes[v.next].length));
    }
    return this.mergeStretches(zones);
  }

  /** Stretches joined where a car has no room to wait between them. @param {number[]} zones */
  mergeStretches(zones) {
    return mergeZones(zones, this.p.carLength + this.p.minGap);
  }

  /**
   * Lane a vehicle takes after its next one, chosen once it comes near its next lane; -1 before that or when
   * there is none.
   * @param {Vehicle} v
   */
  laneAfterNext(v) {
    if (v.next < 0 || this.network.lanes[v.lane].length - v.s > this.p.lookahead) return -1;
    v.after ??= this.network.nextLane(v.next, this.random, v.bike);
    return v.after;
  }

  /**
   * The last vehicle of the queue on the lane after the next one: on the short roads around the tracks it
   * leaves no room beyond them, and is only seen by `ahead` once the vehicle stands on them.
   * @param {Vehicle} v @param {Map<number, Vehicle[]>} byLane @returns {{gap: number, speed: number}}
   */
  queueAfterNext(v, byLane) {
    const after = this.laneAfterNext(v);
    const lanes = this.network.lanes;
    const other = byLane.get(after)?.find((w) => w !== v && !this.passes(v, w, lanes[after]));
    if (!other) return { gap: Infinity, speed: 0 };
    const toLane = lanes[v.lane].length - v.s + lanes[v.next].length;
    return { gap: toLane + other.s - (other.length + v.length) / 2, speed: other.v };
  }

  /**
   * Whether a vehicle passes another one of lane `on`: cars pass bikes where the half road is wide enough.
   * @param {Vehicle} v @param {Vehicle} other @param {Lane} on
   */
  passes(v, other, on) {
    return !v.bike && other.bike && (on.twoWay ? on.width / 2 : on.width) >= this.p.passWidth;
  }

  /**
   * Whether a vehicle stopping at the light `toLine` m ahead would wait on tram tracks that it is already on,
   * or too close to stop before.
   * @param {Vehicle} v @param {number} toLine
   */
  clearsTracks(v, toLine) {
    return clearsTracks(this.mergeStretches(this.zonesOfLane(v)), toLine, v.length, v.v, this.p);
  }

  /**
   * Start of the tram tracks that lie just before the end of a lane, too close to its junction for a vehicle
   * to wait between them; -1 when there are none.
   * @param {number} id lane @param {number} length of the vehicle
   */
  tracksBeforeJunction(id, length) {
    const zones = this.trackZones[id] ?? [];
    const line = this.network.lanes[id].length - this.p.stopBack;
    for (let k = 0; k < zones.length; k += 2)
      if (line - zones[k + 1] < length + this.p.minGap) return zones[k];
    return -1;
  }

  /**
   * Distance before the end of a lane where a vehicle asks for its turn at the junction: further back when
   * tram tracks lie just before the junction, so that it gets its turn before it drives on to them, or still
   * brakes gently before them at its speed.
   * @param {Vehicle} v @param {Lane} lane
   */
  junctionReach(v, lane) {
    const start = this.tracksBeforeJunction(v.lane, v.length);
    if (start < 0) return this.p.junctionApproach;
    const approach = Math.max(this.p.junctionApproach, (v.v * v.v) / (2 * this.p.braking));
    return Math.max(this.p.junctionApproach, lane.length - start + v.length / 2 + approach);
  }

  /**
   * Free distance from the front of a vehicle to the stop line of a red light at the end of its next lane,
   * Infinity without one: the vehicle only looks at the lights of its own lane, which on a short road full
   * of tram tracks is seen once it already stands on them.
   * @param {Vehicle} v
   */
  redAfterNext(v) {
    const signals = this.signals;
    const approach = v.next >= 0 ? signals?.approaches.get(v.next) : undefined;
    if (!signals || !approach) return Infinity;
    const lanes = this.network.lanes;
    const toLine = lanes[v.lane].length - v.s + lanes[v.next].length - approach.stopLine - v.length / 2;
    if (toLine > this.p.lookahead) return Infinity;
    const light = signals.light(approach.group, approach.phase);
    return mustStop(light, toLine, v.v, this.p.braking, this.p.maxBraking) ? toLine : Infinity;
  }

  /**
   * Free distance to the tram tracks ahead when the next lane runs from them straight into a junction that
   * another vehicle is crossing (short roads of a large junction, tracks in its middle): the vehicle could
   * not ask for that junction before standing on the tracks, so it waits before them while it is taken.
   * Infinity when it may go on.
   * @param {Vehicle} v @param {number[]} zones stretches ahead of its front (zonesAhead)
   */
  holdForJunction(v, zones) {
    if (v.next < 0) return Infinity;
    const next = this.network.lanes[v.next];
    if (!this.network.junctions.has(next.to)) return Infinity;
    const start = this.tracksBeforeJunction(v.next, v.length);
    if (start < 0) return Infinity;
    const held = this.reservations.get(next.to);
    if (!held || held.owner === v.id || this.time - held.since >= this.p.reservationTimeout) return Infinity;
    const at = start + this.network.lanes[v.lane].length - v.s - v.length / 2;
    // from the start of the stretch these tracks belong to
    let k = 0;
    while (k < zones.length && zones[k + 1] < at) k += 2;
    const from = k < zones.length ? Math.min(zones[k], at) : at;
    return from > 0 && from >= (v.v * v.v) / (2 * this.p.maxBraking) ? from : Infinity;
  }

  /** Offset of a vehicle right of its lane centre line. @param {Vehicle} v @param {Lane} lane */
  offset(v, lane) {
    // bikes keep to the right edge of the road; cars drive in the middle of their half
    if (v.bike) return lane.width / 2 - this.p.bikeEdge;
    return lane.twoWay ? lane.width / 4 : 0;
  }

  /**
   * Move every vehicle by `dt` seconds, then remove those far from every bus of the players and add new ones
   * out of their sight (#51).
   * @param {number} dt @param {readonly Point[]} centres the players' buses @param {Obstacle[]} obstacles
   */
  update(dt, centres, obstacles) {
    this.time += dt;
    this.lastObstacles = obstacles;
    const byLane = this.sortByLane();
    for (const v of this.vehicles) this.drive(v, dt, byLane, obstacles);
    this.despawn(centres);
    this.spawn(centres, this.started ? this.p.spawnMinDistance : this.p.startMinDistance);
    this.started = true;
  }

  /** Vehicles of each lane, nearest the start first. */
  sortByLane() {
    /** @type {Map<number, Vehicle[]>} */
    const byLane = new Map();
    for (const v of this.vehicles) {
      const list = byLane.get(v.lane);
      if (list) list.push(v);
      else byLane.set(v.lane, [v]);
    }
    for (const list of byLane.values()) list.sort((a, b) => a.s - b.s);
    return byLane;
  }

  /**
   * The nearest thing a vehicle must keep its distance to: gap (m) and speed; the tram tracks before it when
   * it would come to a halt on them.
   * @param {Vehicle} v @param {Map<number, Vehicle[]>} byLane @param {Obstacle[]} obstacles
   */
  leader(v, byLane, obstacles) {
    const ahead = this.ahead(v, byLane, obstacles);
    if (!this.trackZones.length) return ahead;
    const zones = this.zonesAhead(v);
    // a red light at the end of the next lane is seen from here when tracks lie before it
    const stops = [ahead, { gap: this.redAfterNext(v), speed: 0 }, this.queueAfterNext(v, byLane)];
    const hold = Math.min(
      ...stops.map((stop) => holdBeforeTracks(zones, stop.gap, stop.speed, v.length, v.v, this.p)),
      this.holdForJunction(v, zones),
    );
    if (hold >= ahead.gap) return ahead;
    // waiting before the tracks, it does not hold the junction beyond them
    if (v.reserved === this.network.lanes[v.lane].to) this.release(v);
    return { gap: hold, speed: 0, bus: ahead.bus };
  }

  /**
   * The nearest vehicle, stop line or obstacle ahead: gap (m) and speed.
   * @param {Vehicle} v @param {Map<number, Vehicle[]>} byLane @param {Obstacle[]} obstacles
   */
  ahead(v, byLane, obstacles) {
    const lane = this.network.lanes[v.lane];
    let gap = Infinity,
      speed = 0;
    /** @type {BusWait | null} */
    let bus = null;
    /** @param {number} g @param {number} s @param {BusWait | null} [why] */
    const keep = (g, s, why = null) => {
      if (g < gap) {
        gap = g;
        speed = s;
        bus = why;
      }
    };
    for (const other of byLane.get(v.lane) ?? [])
      if (other !== v && other.s > v.s && !this.passes(v, other, lane)) {
        keep(other.s - v.s - (other.length + v.length) / 2, other.v);
        break;
      }
    // only the first vehicle of a lane may ask for the junction: one behind it would hold it for nothing
    const first = !(byLane.get(v.lane) ?? []).some((other) => other !== v && other.s > v.s);
    const toEnd = lane.length - v.s;
    if (v.next >= 0 && toEnd < this.p.lookahead) {
      const nextLane = this.network.lanes[v.next];
      for (const other of byLane.get(v.next) ?? [])
        if (!this.passes(v, other, nextLane)) {
          keep(toEnd + other.s - (other.length + v.length) / 2, other.v);
          break;
        }
    }
    // at a red light the vehicle waits at the stop line without holding the junction
    const signal = this.signals?.approaches.get(v.lane);
    if (signal) {
      const toLine = toEnd - signal.stopLine - v.length / 2;
      const light = /** @type {import('./signals.js').SignalMap} */ (this.signals).light(
        signal.group,
        signal.phase,
      );
      // a car on the tracks when the light turns red drives on to clear them
      if (mustStop(light, toLine, v.v, this.p.braking, this.p.maxBraking) && !this.clearsTracks(v, toLine)) {
        this.release(v);
        keep(toLine, 0);
        this.probe(v, obstacles, keep);
        return { gap, speed, bus };
      }
    }
    // a junction is crossed only with its reservation: else stop before it
    if (this.network.junctions.has(lane.to) && toEnd < this.junctionReach(v, lane)) {
      const toLine = toEnd - this.p.stopBack - v.length / 2;
      // it leaves the junction to the bus while it can still stop before it
      const yields = toLine > (v.v * v.v) / (2 * this.p.maxBraking) && this.busAtJunction(lane, obstacles);
      if (!first || yields) this.release(v);
      if (!first || yields || !this.reserve(v, lane)) keep(toLine, 0);
    }
    if (v.next < 0) keep(toEnd - v.length / 2, 0);
    this.probe(v, obstacles, keep);
    return { gap, speed, bus };
  }

  /**
   * Whether the moving player's bus drives to the junction at the end of a lane, or is in it.
   * @param {Lane} lane @param {Obstacle[]} obstacles
   */
  busAtJunction(lane, obstacles) {
    const x = lane.pts[lane.pts.length - 2],
      y = lane.pts[lane.pts.length - 1];
    for (const o of obstacles) {
      if (!o.priority || o.v < this.p.yieldSpeed) continue;
      const dx = x - o.x,
        dy = y - o.y;
      const d = Math.hypot(dx, dy);
      if (d > this.p.yieldRadius) continue;
      if (d < o.r + this.p.junctionClear || dx * Math.cos(o.h) + dy * Math.sin(o.h) > 0) return true;
    }
    return false;
  }

  /**
   * Obstacles on the path ahead of a vehicle, looked at every probeStep metres up to lookahead.
   * @param {Vehicle} v @param {Obstacle[]} obstacles
   * @param {(gap: number, speed: number, bus?: BusWait | null) => void} keep
   */
  probe(v, obstacles, keep) {
    if (!obstacles.length) return;
    const lane = this.network.lanes[v.lane];
    for (let ahead = this.p.probeStep; ahead <= this.p.lookahead; ahead += this.p.probeStep) {
      let s = v.s + ahead,
        id = v.lane;
      if (s > lane.length) {
        if (v.next < 0) return;
        s -= lane.length;
        id = v.next;
      }
      const at = this.network.pointAt(id, s, this.offset(v, this.network.lanes[id]));
      for (const o of obstacles)
        if (Math.hypot(o.x - at.x, o.y - at.y) < o.r + v.width / 2) {
          // the obstacle moves away along our way as fast as its speed points that way
          const along = Math.cos(o.h - at.h);
          const free = ahead - v.length / 2;
          if (!o.priority) keep(free, Math.max(0, o.v * along));
          else
            keep(free - this.p.busGap, Math.max(0, o.v * along), {
              gap: free,
              follows: along > Math.cos((this.p.followAngle * Math.PI) / 180),
              speed: o.v,
            });
          return;
        }
    }
  }

  /**
   * Take or keep the reservation of the junction at the end of the lane; vehicles already on a roundabout
   * go first.
   * @param {Vehicle} v @param {Lane} lane
   */
  reserve(v, lane) {
    const node = lane.to;
    const held = this.reservations.get(node);
    if (held && held.owner === v.id) return true;
    if (held && this.time - held.since < this.p.reservationTimeout) return false;
    const entering = v.next >= 0 && this.network.lanes[v.next].roundabout && !lane.roundabout;
    if (entering) {
      for (const id of this.network.incoming.get(node) ?? []) {
        const other = this.network.lanes[id];
        if (!other.roundabout) continue;
        for (const w of this.vehicles)
          if (w.lane === id && other.length - w.s < this.p.junctionApproach) return false;
      }
    }
    this.release(v);
    this.reservations.set(node, { owner: v.id, since: this.time });
    v.reserved = node;
    return true;
  }

  /** Free the junction a vehicle holds. @param {Vehicle} v */
  release(v) {
    if (v.reserved >= 0 && this.reservations.get(v.reserved)?.owner === v.id)
      this.reservations.delete(v.reserved);
    v.reserved = -1;
  }

  /**
   * One step of a vehicle: speed from its leader, then along its lane and on to the next one.
   * @param {Vehicle} v @param {number} dt @param {Map<number, Vehicle[]>} byLane @param {Obstacle[]} obstacles
   */
  drive(v, dt, byLane, obstacles) {
    obstacles = obstacles.filter((o) => this.sameLevel(v, o.z));
    if (v.backing) {
      this.reverse(v, dt);
      return;
    }
    const { gap, speed, bus } = this.leader(v, byLane, obstacles);
    const acceleration = Math.max(-this.p.maxBraking, idmAcceleration(v.v, v.desired, gap, speed, this.p));
    v.v = Math.max(0, v.v + acceleration * dt);
    v.braking = acceleration < -this.p.brakeLightDeceleration || v.v < this.p.stuckSpeed;
    v.stuck = this.waitsForBus(v, bus) ? (v.stuck ?? 0) + dt : 0;
    if (v.stuck > this.p.stuckDelay) {
      this.backOff(v, byLane, obstacles);
      return;
    }
    v.s += v.v * dt;
    if (v.bike) v.ridden = (v.ridden ?? 0) + v.v * dt;
    let lane = this.network.lanes[v.lane];
    if (v.s >= lane.length && v.next >= 0) {
      v.s -= lane.length;
      v.previous = v.lane;
      v.lane = v.next;
      lane = this.network.lanes[v.lane];
      v.next = v.after ?? this.network.nextLane(v.lane, this.random, v.bike);
      v.after = undefined;
      v.desired = this.desired(v.bike, lane);
      v.turned = this.indicators ? this.network.turn(v.previous, v.lane, this.indicators) : null;
    }
    v.s = Math.min(v.s, lane.length);
    this.signal(v, lane);
    // the road leaves the map: the vehicle leaves with it, another one appears elsewhere
    if (v.next < 0 && v.s >= lane.length - v.length / 2 - this.p.minGap - 0.5) v.gone = true;
    // the junction is free once the whole vehicle has crossed it
    if (v.reserved >= 0 && v.reserved !== lane.to && v.s > v.length + this.p.junctionClear) this.release(v);
    this.place(v);
  }

  /**
   * Whether a stopped vehicle is stuck by the player's bus: against it, or waiting for it while the bus stands
   * across its way (a vehicle behind the bus waits as long as the bus does).
   * @param {Vehicle} v @param {BusWait | null} bus
   */
  waitsForBus(v, bus) {
    if (!bus || v.v >= this.p.stuckSpeed) return false;
    return bus.gap < this.p.stuckContact || (!bus.follows && bus.speed < this.p.stuckSpeed);
  }

  /**
   * Unstick a vehicle from the player's bus: it backs off where there is room behind it, else (or after
   * backOffs times) it is removed and another one appears out of sight.
   * @param {Vehicle} v @param {Map<number, Vehicle[]>} byLane @param {Obstacle[]} obstacles
   */
  backOff(v, byLane, obstacles) {
    v.stuck = 0;
    v.v = 0;
    this.release(v);
    v.backOffs = (v.backOffs ?? 0) + 1;
    const room = this.roomBehind(v, byLane, obstacles);
    if (v.backOffs > this.p.backOffs || room < this.p.backOffMin) v.gone = true;
    else v.backing = Math.min(this.p.backOffDistance, room);
  }

  /**
   * Free distance behind a vehicle on its path, up to backOffDistance: to the start of its road (or of the
   * road it came from), the vehicle behind it and the obstacles.
   * @param {Vehicle} v @param {Map<number, Vehicle[]>} byLane @param {Obstacle[]} obstacles
   */
  roomBehind(v, byLane, obstacles) {
    const lanes = this.network.lanes;
    let room = Math.min(
      this.p.backOffDistance,
      v.s - v.length / 2 + (v.previous >= 0 ? lanes[v.previous].length : 0),
    );
    for (const other of byLane.get(v.lane) ?? [])
      if (other !== v && other.s < v.s)
        room = Math.min(room, v.s - other.s - (v.length + other.length) / 2 - this.p.minGap / 2);
    for (let back = this.p.probeStep; back <= room; back += this.p.probeStep) {
      const at = this.pathPoint(v, v.s - v.length / 2 - back);
      if (obstacles.some((o) => Math.hypot(o.x - at.x, o.y - at.y) < o.r + v.width / 2))
        return back - this.p.probeStep;
    }
    return Math.max(0, room);
  }

  /** One step backwards along the path, on to the road it came from. @param {Vehicle} v @param {number} dt */
  reverse(v, dt) {
    const step = Math.min(this.p.backOffSpeed * dt, v.backing ?? 0);
    v.backing = (v.backing ?? 0) - step;
    v.s -= step;
    if (v.s < 0 && v.previous >= 0) {
      v.after = v.next;
      v.next = v.lane;
      v.lane = v.previous;
      v.previous = -1;
      v.s += this.network.lanes[v.lane].length;
    }
    if (v.s <= 0) {
      v.s = 0;
      v.backing = 0;
    }
    this.place(v);
  }

  /**
   * Vehicles the player's bus pushes against while its driver wants to move (or just before its nose while it
   * waits for them): one pushed for stuckDelay backs
   * off or is removed, unless the bus pushes it from behind (it goes on when its own way is free).
   * @param {{x: number, y: number}[]} outline points of the outline and the middle line of the bus
   * @param {number} heading of the bus
   * @param {number} dt
   * @param {number} [z] height of the bus: vehicles on another level are not pushed
   */
  pushedBy(outline, heading, dt, z = undefined) {
    const byLane = this.sortByLane();
    const follow = Math.cos((this.p.followAngle * Math.PI) / 180);
    for (const v of this.vehicles) {
      if (!this.sameLevel(v, z)) continue;
      const touching = outline.filter((p) => this.touches(v, p.x, p.y, this.p.contactMargin));
      // behind the car (not alongside it): the bus drives into its back
      const rear = (/** @type {{x: number, y: number}} */ p) => {
        const dx = p.x - v.x,
          dy = p.y - v.y;
        const along = dx * Math.cos(v.h) + dy * Math.sin(v.h),
          across = -dx * Math.sin(v.h) + dy * Math.cos(v.h);
        return along < 0 && Math.abs(across) < v.width / 2;
      };
      const behind = touching.every(rear) && Math.cos(heading - v.h) > follow;
      if (!touching.length || behind || v.backing) {
        v.pushed = 0;
        continue;
      }
      v.pushed = (v.pushed ?? 0) + dt;
      if (v.pushed > this.p.stuckDelay) {
        v.pushed = 0;
        this.backOff(v, byLane, this.lastObstacles);
      }
    }
    this.despawnGone();
  }

  /** A vehicle leaves the traffic at once: the player took it (ADR 0027). @param {Vehicle} v */
  remove(v) {
    v.gone = true;
    this.despawnGone();
  }

  /** Remove the vehicles removed to unstick the bus. */
  despawnGone() {
    for (const v of this.vehicles) if (v.gone) this.release(v);
    this.vehicles = this.vehicles.filter((v) => !v.gone);
  }

  /** Position and heading of a vehicle; the heading looks a little ahead to round the corners. @param {Vehicle} v */
  place(v) {
    // both axles on the path, the vehicle between them: the rear follows the road instead of swinging out
    const half = (v.length * this.p.wheelbaseShare) / 2;
    const front = this.pathPoint(v, v.s + half),
      rear = this.pathPoint(v, v.s - half);
    v.x = (front.x + rear.x) / 2;
    v.y = (front.y + rear.y) / 2;
    v.h =
      Math.hypot(front.x - rear.x, front.y - rear.y) > 0.1
        ? Math.atan2(front.y - rear.y, front.x - rear.x)
        : front.h;
    if (this.heightAt) v.z = this.heightAt(v.x, v.y, this.network.lanes[v.lane]);
  }

  /**
   * Indicator of a car (#119): the side of its next turn near the junction, of its last one just after.
   * @param {Vehicle} v @param {Lane} lane
   */
  signal(v, lane) {
    const p = this.indicators;
    if (!p || v.bike) {
      v.signal = null;
      return;
    }
    const next = v.next >= 0 ? this.network.turn(v.lane, v.next, p) : null;
    v.signal = carSignal(lane.length - v.s, next, v.s, v.turned ?? null, p);
  }

  /**
   * Whether something at height `z` is on the level of a vehicle: not on a bridge above it or on the road
   * below (#75). Without heights, everything is on one level.
   * @param {Vehicle} v @param {number | undefined} z
   */
  sameLevel(v, z) {
    return z === undefined || v.z === undefined || Math.abs(z - v.z) < this.p.levelGap;
  }

  /**
   * Point of a vehicle's path at distance `s` along its lane, before it on the previous lane or past it on
   * the next one.
   * @param {Vehicle} v @param {number} s
   */
  pathPoint(v, s) {
    const lanes = this.network.lanes;
    let id = v.lane;
    if (s > lanes[id].length && v.next >= 0) {
      s -= lanes[id].length;
      id = v.next;
    } else if (s < 0 && v.previous >= 0) {
      id = v.previous;
      s += lanes[id].length;
    }
    return this.network.pointAt(id, Math.min(Math.max(s, 0), lanes[id].length), this.offset(v, lanes[id]));
  }

  /** Speed a vehicle wants on a lane. @param {boolean} bike @param {Lane} lane */
  desired(bike, lane) {
    return bike
      ? ms(this.p.bikeSpeed)
      : lane.speed * (1 - this.p.speedSpread / 2 + this.random() * this.p.speedSpread);
  }

  /** Remove the vehicles too far from every bus or gone off the map. @param {readonly Point[]} centres */
  despawn(centres) {
    const keep = [];
    for (const v of this.vehicles) {
      if (!v.gone && nearestTo(centres, v.x, v.y) <= this.p.despawnRadius) keep.push(v);
      else this.release(v);
    }
    this.vehicles = keep;
  }

  /**
   * Add vehicles up to the wanted count, on lanes between `minDistance` from every bus and spawnRadius from
   * the nearest one, on a free stretch of road.
   * @param {readonly Point[]} centres @param {number} minDistance
   */
  spawn(centres, minDistance) {
    const wanted = this.wanted(centres);
    if (this.vehicles.length >= wanted) return;
    const near = this.lanesAround(centres);
    if (!near.length) return;
    for (let attempt = 0; attempt < this.p.spawnAttempts && this.vehicles.length < wanted; attempt++) {
      const id = near[Math.floor(this.random() * near.length)];
      const lane = this.network.lanes[id];
      // fewer cars in the countryside
      if (!lane.builtUp && this.random() > this.p.ruralShare) continue;
      const s = this.random() * lane.length;
      const at = this.network.pointAt(id, s, 0);
      const d = nearestTo(centres, at.x, at.y);
      if (d < minDistance || d > this.p.spawnRadius) continue;
      if (this.vehicles.some((v) => v.lane === id && Math.abs(v.s - s) < this.p.spawnClearance)) continue;
      const bike = lane.builtUp && this.random() < this.p.bikeShare;
      /** @type {Vehicle} */
      const v = {
        id: this.nextId++,
        bike,
        lane: id,
        s,
        v: 0,
        next: this.network.nextLane(id, this.random, bike),
        desired: this.desired(bike, lane),
        length: bike ? this.p.bikeLength : this.p.carLength,
        width: bike ? this.p.bikeWidth : this.p.carWidth,
        variant: Math.floor(this.random() * this.p.looks),
        x: 0,
        y: 0,
        h: 0,
        reserved: -1,
        previous: -1,
      };
      v.v = v.desired / 2;
      if (this.onTracks(v)) continue;
      this.place(v);
      this.vehicles.push(v);
    }
  }

  /**
   * Whether a vehicle about to appear would stand on tram tracks, or too close to brake gently before them.
   * @param {Vehicle} v
   */
  onTracks(v) {
    const brakingDistance = (v.v * v.v) / (2 * this.p.braking);
    return this.zonesAhead(v).some((start, k) => k % 2 === 0 && start < brakingDistance);
  }

  /**
   * Lanes within spawnRadius of any of the buses, each once (#51).
   * @param {readonly Point[]} centres
   */
  lanesAround(centres) {
    return [...new Set(centres.flatMap((c) => this.network.lanesNear(c.x, c.y, this.p.spawnRadius)))];
  }

  /**
   * Vehicles wanted around the buses: `density` per km of the lanes near any of them, `ruralShare` of it
   * outside built-up areas, at most `vehicles` in all (a budget the players share, #51); computed again when
   * a bus enters another cell.
   * @param {readonly Point[]} centres
   */
  wanted(centres) {
    const key = centres.map((c) => this.network.cellKey(c.x, c.y)).join(' ');
    if (this.wantedCache?.key !== key) {
      let km = 0;
      for (const id of this.lanesAround(centres)) {
        const lane = this.network.lanes[id];
        km += (lane.length / 1000) * (lane.builtUp ? 1 : this.p.ruralShare);
      }
      this.wantedCache = { key, count: Math.min(this.p.vehicles, Math.round(this.p.density * km)) };
    }
    return this.wantedCache.count;
  }

  /**
   * Whether a vehicle is about to drive over a point: a moving one closer than `near`, or closer than
   * `radius` and heading towards it. A stopped vehicle lets people cross in front of it.
   * @param {number} x @param {number} y @param {number} radius @param {number} near
   */
  approaching(x, y, radius, near) {
    for (const v of this.vehicles) {
      const dx = x - v.x,
        dy = y - v.y;
      const d = Math.hypot(dx, dy);
      if (v.v <= 0.5) continue;
      if (d < near) return true;
      if (d < radius && dx * Math.cos(v.h) + dy * Math.sin(v.h) > 0) return true;
    }
    return false;
  }

  /**
   * Whether a stopped vehicle stands closer than `near` to a point (waiting at a crossing).
   * @param {number} x @param {number} y @param {number} near
   */
  waiting(x, y, near) {
    return this.vehicles.some((v) => v.v <= 0.5 && Math.hypot(x - v.x, y - v.y) < near);
  }

  /**
   * Whether a point is inside a vehicle (for the collisions of the player's bus), on the level of `z` if given.
   * @param {number} x @param {number} y @param {number} [z]
   */
  hit(x, y, z = undefined) {
    return this.vehicles.some((v) => this.sameLevel(v, z) && this.touches(v, x, y, 0));
  }

  /**
   * Whether a point is inside a vehicle grown by `margin` on every side.
   * @param {Vehicle} v @param {number} x @param {number} y @param {number} margin
   */
  touches(v, x, y, margin) {
    const dx = x - v.x,
      dy = y - v.y;
    if (Math.abs(dx) > v.length + margin || Math.abs(dy) > v.length + margin) return false;
    const along = dx * Math.cos(v.h) + dy * Math.sin(v.h),
      across = -dx * Math.sin(v.h) + dy * Math.cos(v.h);
    return Math.abs(along) <= v.length / 2 + margin && Math.abs(across) <= v.width / 2 + margin;
  }
}

/**
 * Distance from (x, y) to the nearest of `centres` (Infinity without any): the bus of the nearest player.
 * @param {readonly Point[]} centres @param {number} x @param {number} y
 */
export function nearestTo(centres, x, y) {
  let best = Infinity;
  for (const c of centres) best = Math.min(best, Math.hypot(x - c.x, y - c.y));
  return best;
}
