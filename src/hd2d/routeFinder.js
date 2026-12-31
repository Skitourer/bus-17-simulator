// @ts-check
/**
 * The way to a place of the city by the streets (arcade mode, ADR 0027). The quickest way from every crossing to the
 * place is worked out once, backwards from it, over the lanes of the traffic: the way from anywhere is then read at
 * once, whichever street the player takes. Pure logic, world metres (x east, y north), headings in radians.
 */
import { laneCentre, nearestAlong } from './guidance.js';
import { polylinePoint } from './traffic.js';

/** @typedef {import('./traffic.js').RoadNetwork} RoadNetwork */
/** @typedef {import('../settings/settings.js').Settings['arcade']['route']} RouteSettings */
/** @typedef {{laneWidth: number, bodyWidth: number, kerbMargin: number}} LaneSizes */
/** @typedef {{lane: number, along: number}} LanePlace a lane and the distance along it (m) */
/** @typedef {{x: number[], y: number[], left: number[]}} WayAhead points, and the distance from each one to the place (m) */

/** Nodes waiting for their turn, the cheapest one out first (binary heap). */
class NodeQueue {
  constructor() {
    /** @type {{cost: number, node: number}[]} */
    this.items = [];
  }

  /** @param {number} cost @param {number} node */
  push(cost, node) {
    const { items } = this;
    let k = items.length;
    items.push({ cost, node });
    while (k > 0) {
      const parent = (k - 1) >> 1;
      if (items[parent].cost <= items[k].cost) break;
      [items[parent], items[k]] = [items[k], items[parent]];
      k = parent;
    }
  }

  pop() {
    const { items } = this;
    const first = items[0],
      last = items.pop();
    if (!last || !items.length) return first;
    items[0] = last;
    for (let k = 0; ;) {
      let least = k;
      for (const child of [2 * k + 1, 2 * k + 2])
        if (child < items.length && items[child].cost < items[least].cost) least = child;
      if (least === k) return first;
      [items[least], items[k]] = [items[k], items[least]];
      k = least;
    }
  }
}

export class RouteFinder {
  /**
   * @param {RoadNetwork} network @param {{x: number, y: number, h: number}} place where to go, and the way a vehicle
   *   that comes there drives
   * @param {RouteSettings} p @param {LaneSizes} sizes where a vehicle drives across a road
   */
  constructor(network, place, p, sizes) {
    this.network = network;
    this.p = p;
    this.sizes = sizes;
    /** @type {Map<number, {time: number, distance: number, lane: number}>} from each node: time (s), distance (m), lane to take */
    this.ways = new Map();
    this.end = this.laneOf(place);
    if (this.end) this.workOut(this.end);
  }

  /** The lane that a vehicle at a place drives on, null off the roads. @param {{x: number, y: number, h: number}} place */
  laneOf({ x, y, h }) {
    /** @type {LanePlace | null} */
    let best = null;
    let least = Infinity;
    for (const { lane, along, distance, turn } of this.lanesAt(x, y, h)) {
      const cost = distance + this.turnCost(turn) / this.p.offRoadCost;
      if (cost < least) {
        least = cost;
        best = { lane, along };
      }
    }
    return best;
  }

  /**
   * The lanes in reach of (x, y), and how far each one turns away from the heading `h` (rad).
   * @param {number} x @param {number} y @param {number | null} h null when any way will do, on foot
   */
  *lanesAt(x, y, h) {
    for (const id of this.network.lanesNear(x, y, this.p.reach)) {
      const lane = this.network.lanes[id];
      const along = nearestAlong(lane, x, y, this.p.reach);
      if (along === null) continue;
      const at = polylinePoint(lane.pts, lane.cum, along, 0);
      const turn = h === null ? 0 : Math.abs(Math.atan2(Math.sin(at.h - h), Math.cos(at.h - h)));
      yield { lane: id, along, distance: Math.hypot(at.x - x, at.y - y), turn };
    }
  }

  /** Time to turn round, in proportion to the turn (s). @param {number} turn rad */
  turnCost(turn) {
    return (this.p.uTurnCost * (1 - Math.cos(turn))) / 2;
  }

  /** Dijkstra backwards from the end, over the whole city. @param {LanePlace} end */
  workOut(end) {
    const { lanes, incoming } = this.network;
    const last = lanes[end.lane];
    const queue = new NodeQueue();
    const time = end.along / last.speed;
    this.ways.set(last.from, { time, distance: end.along, lane: end.lane });
    queue.push(time, last.from);
    const done = new Set();
    for (let item = queue.pop(); item; item = queue.pop()) {
      const { node } = item;
      if (done.has(node)) continue;
      done.add(node);
      const way = /** @type {{time: number, distance: number}} */ (this.ways.get(node));
      for (const id of incoming.get(node) ?? []) {
        const lane = lanes[id];
        const longer = way.time + lane.length / lane.speed;
        if (longer >= (this.ways.get(lane.from)?.time ?? Infinity)) continue;
        this.ways.set(lane.from, { time: longer, distance: way.distance + lane.length, lane: id });
        queue.push(longer, lane.from);
      }
    }
  }

  /** Time and distance left along the streets from a place on a lane, null when no way leads there. @param {LanePlace} at */
  leftFrom({ lane: id, along }) {
    const lane = this.network.lanes[id];
    if (this.end && id === this.end.lane && along <= this.end.along) {
      const distance = this.end.along - along;
      return { time: distance / lane.speed, distance };
    }
    const way = this.ways.get(lane.to);
    if (!way) return null;
    const ahead = lane.length - along;
    // the way that comes back along the same road asks for a turn on the spot at its end
    const back = this.network.lanes[way.lane].edge === lane.edge && way.lane !== id;
    return {
      time: way.time + ahead / lane.speed + (back ? this.p.uTurnCost : 0),
      distance: way.distance + ahead,
    };
  }

  /**
   * The best lane to join from (x, y): the quickest way there, the join and the turn round included. Null when no
   * street that leads there is in reach.
   * @param {number} x @param {number} y @param {number | null} h heading of the car, null on foot
   * @returns {(LanePlace & {distance: number}) | null} with the distance left (m)
   */
  join(x, y, h) {
    let best = null;
    let least = Infinity;
    for (const { lane, along, distance, turn } of this.lanesAt(x, y, h)) {
      const left = this.leftFrom({ lane, along });
      if (!left) continue;
      const cost = left.time + distance * this.p.offRoadCost + this.turnCost(turn);
      if (cost >= least) continue;
      least = cost;
      best = { lane, along, distance: left.distance + distance };
    }
    return best;
  }

  /**
   * The way ahead from a place on a lane, in the middle of the right-hand lane of each street: a point every `step` m
   * counted from the end, so that the points stay where they are while the player drives along them.
   * @param {LanePlace} from @returns {WayAhead}
   */
  wayAhead(from) {
    /** @type {WayAhead} */
    const way = { x: [], y: [], left: [] };
    const start = this.leftFrom(from);
    if (!start || !this.end) return way;
    const { step, ahead } = this.p;
    let { lane: id, along } = from;
    let left = start.distance;
    for (
      let next = Math.floor(left / step) * step;
      next >= 0 && start.distance - next <= ahead;
      next -= step
    ) {
      // on to the lane that holds the point
      let lane = this.network.lanes[id];
      while (!this.endsOn(id, along) && along + left - next > lane.length) {
        const onward = this.ways.get(lane.to);
        if (!onward) break;
        left -= lane.length - along;
        id = onward.lane;
        along = 0;
        lane = this.network.lanes[id];
      }
      along += left - next;
      left = next;
      const side = laneCentre(lane.width, !lane.twoWay, this.sizes);
      const at = polylinePoint(lane.pts, lane.cum, along, side);
      way.x.push(at.x);
      way.y.push(at.y);
      way.left.push(next);
    }
    return { ...way, x: smooth(way.x, this.p.smoothing), y: smooth(way.y, this.p.smoothing) };
  }

  /** Whether the way ends on this lane. @param {number} id @param {number} along */
  endsOn(id, along) {
    return this.end !== null && id === this.end.lane && along <= this.end.along;
  }
}

/**
 * Heading from (x, y) to the first point of the way at least `reach` m away, or to its last point: the way may start
 * beside the player and turn at once. Null without a way.
 * @param {WayAhead} way @param {number} x @param {number} y @param {number} reach
 */
export function headingAlong(way, x, y, reach) {
  if (!way.x.length) return null;
  const far = way.x.findIndex((px, k) => Math.hypot(px - x, way.y[k] - y) >= reach);
  const k = far < 0 ? way.x.length - 1 : far;
  return Math.atan2(way.y[k] - y, way.x[k] - x);
}

/** Moving average over `reach` values on each side, fewer near the ends. @param {number[]} values @param {number} reach */
function smooth(values, reach) {
  return values.map((_, k) => {
    const n = Math.min(reach, k, values.length - 1 - k);
    const around = values.slice(k - n, k + n + 1);
    return around.reduce((sum, value) => sum + value, 0) / around.length;
  });
}
