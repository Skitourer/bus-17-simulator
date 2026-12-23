// @ts-check
/**
 * Driving a tram (#139): the track the tram follows (its matched chain of tracks, ADR 0016), the place of
 * each stop at its platform, the poses of the modules along the track, and the driving itself: traction and
 * brake only, the track steers. Pure logic, no DOM and no WebGL.
 * Frame: x east, y north (m), heading h = math angle (0 = east, counter-clockwise).
 */
import { Drive } from './drive.js';
import { projectOnTrack } from './fleet.js';

/** @typedef {import('../settings/settings.js').Settings} Settings */
/** @typedef {import('../world/track.js').Track} Track */

/**
 * @typedef {object} TracksData tracks.json (tools/build_tracks.py)
 * @property {number[]} nodes
 * @property {number[][]} edges [from node, to node, oneway, level, x, y, ...] coordinates in decimetres
 * @property {number[][]} platforms flat decimetre outlines
 * @property {number[]} [maxspeed] speed limit of each edge (km/h, OSM `maxspeed`), 0 when unknown
 * @property {Record<string, {edges: number[], stops: [number, string][]}[]>} routes matched routes by line;
 * an edge `e` run backwards is written `-e - 1`; each stop is [platform index or -1, "left" | "right" | ""]
 */

/**
 * @typedef {object} TramGeometry
 * @property {number[]} modules length of each module from the front (m)
 * @property {number} gap gap between two modules (m)
 * @property {number} length overall length (m)
 */

/**
 * The modules of the tram, front to back, and the bus-like geometry of its front module that the game
 * drives: its reference point is the back of the front module (rear overhang 0).
 * @param {Settings['tramCar']} car @param {Settings['bus']} bus
 */
export function tramGeometry(car, bus) {
  const modules = [
    car.endModuleLength,
    ...Array.from({ length: car.middleModules }, () => car.middleModuleLength),
    car.endModuleLength,
  ];
  const length = modules.reduce((a, b) => a + b, 0) + car.jointGap * (modules.length - 1);
  return {
    ...bus,
    bodyLength: car.endModuleLength,
    bodyWidth: car.bodyWidth,
    bodyHeight: car.bodyHeight,
    rearOverhang: 0,
    // between the two bogies of the module; only used for the body roll
    wheelbase: car.endModuleLength * 0.7,
    frontDoorSetback: car.frontDoorSetback,
    texturePixelsPerMetre: car.texturePixelsPerMetre,
    trailer: null,
    /** @type {TramGeometry} */
    tram: { modules, gap: car.jointGap, length },
  };
}

/**
 * The matched tracks of a tram route as one polyline in running order (m), with the level of each point
 * (0 ground, 1 bridge, 2 tunnel) and the speed limit of its track (km/h, 0 unknown); null when the route
 * has no matched track.
 * @param {TracksData} tracks @param {string} lineId @param {number} routeIndex
 * @returns {{points: number[][], levels: number[], limits: number[]} | null}
 */
export function railChain(tracks, lineId, routeIndex) {
  const route = tracks.routes[lineId]?.[routeIndex];
  if (!route || !route.edges.length) return null;
  /** @type {number[][]} */
  const points = [];
  /** @type {number[]} */
  const levels = [];
  /** @type {number[]} */
  const limits = [];
  for (const code of route.edges) {
    const forward = code >= 0;
    const index = forward ? code : -code - 1;
    const edge = tracks.edges[index];
    /** @type {number[][]} */
    const pts = [];
    for (let k = 4; k + 1 < edge.length; k += 2) pts.push([edge[k] / 10, edge[k + 1] / 10]);
    if (!forward) pts.reverse();
    for (const p of pts) {
      const last = points[points.length - 1];
      if (last && Math.hypot(p[0] - last[0], p[1] - last[1]) < 0.05) continue;
      points.push(p);
      levels.push(edge[3]);
      limits.push(tracks.maxspeed?.[index] ?? 0);
    }
  }
  return points.length >= 2 ? { points, levels, limits } : null;
}

/**
 * @typedef {object} TrackEnd where a track ends at a terminus, for its buffer stop
 * @property {number} x @property {number} y the end of the track (m)
 * @property {number} h heading of a tram running into the end
 */

/**
 * The track ends at the start and at the end of the tram routes: where a route starts or ends, or where its
 * track runs straight on to an end within `reach` m (a stub beyond the terminus platform). Each track
 * arrives at the next one turning less than `maxTurn` (rad); the ends of the other tracks are left out, as
 * the tracks read from OSM stop at the edge of the area around the routes, or where a depot track begins.
 * @param {TracksData} tracks @param {number} reach m @param {number} maxTurn rad @returns {TrackEnd[]}
 */
export function trackEnds(tracks, reach, maxTurn) {
  const edges = tracks.edges;
  /** @type {Map<number, number[]>} the edges at each node */
  const at = new Map();
  edges.forEach((edge, index) => {
    for (const node of edge.slice(0, 2)) at.set(node, [...(at.get(node) ?? []), index]);
  });
  /** @param {number} code @returns {number[][]} points of an edge in running order (m) */
  const pointsOf = (code) => {
    const edge = edges[code >= 0 ? code : -code - 1];
    const pts = [];
    for (let k = 4; k + 1 < edge.length; k += 2) pts.push([edge[k] / 10, edge[k + 1] / 10]);
    return code >= 0 ? pts : pts.reverse();
  };
  /** @param {number} code */
  const endNode = (code) => (code >= 0 ? edges[code][1] : edges[-code - 1][0]);
  /** @param {number[]} a @param {number[]} b */
  const heading = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0]);
  /** @type {Map<number, TrackEnd>} */
  const ends = new Map();
  /** Walk on beyond the end of `code` (any direction of the tracks), keeping the end found. @param {number} code */
  const walk = (code) => {
    let length = 0;
    for (;;) {
      const pts = pointsOf(code);
      const node = endNode(code);
      const arriving = heading(pts[pts.length - 2], pts[pts.length - 1]);
      const index = code >= 0 ? code : -code - 1;
      const others = (at.get(node) ?? []).filter((k) => k !== index);
      if (!others.length) {
        const [x, y] = pts[pts.length - 1];
        ends.set(node, { x, y, h: arriving });
        return;
      }
      let best = null,
        bestTurn = maxTurn;
      for (const k of others) {
        const next = edges[k][0] === node ? k : -k - 1;
        const q = pointsOf(next);
        const turn = Math.abs(
          Math.atan2(Math.sin(heading(q[0], q[1]) - arriving), Math.cos(heading(q[0], q[1]) - arriving)),
        );
        if (turn < bestTurn) {
          best = next;
          bestTurn = turn;
        }
      }
      if (best === null) return;
      const q = pointsOf(best);
      for (let k = 0; k + 1 < q.length; k++)
        length += Math.hypot(q[k + 1][0] - q[k][0], q[k + 1][1] - q[k][1]);
      if (length > reach) return;
      code = best;
    }
  };
  for (const routes of Object.values(tracks.routes))
    for (const { edges: codes } of routes) {
      if (!codes.length) continue;
      walk(-codes[0] - 1);
      walk(codes[codes.length - 1]);
    }
  return [...ends.values()];
}

/**
 * Progress along the route (m) of a tram whose front stands behind its place at the first stop, where the
 * route has not begun: measured back along the track, never before the start of the route; null once the
 * tram is at or past that place, where the nearest point of the route gives it. A loop terminus brings the
 * route back beside the track behind the first stop: its nearest point would put the tram at its end.
 * @param {number} front of the tram along its track (m) @param {number} firstFront its place at the first stop
 * @param {number} firstS the first stop along the route (m)
 */
export function progressBehindStart(front, firstFront, firstS) {
  return front < firstFront ? Math.max(0, firstS - (firstFront - front)) : null;
}

/**
 * Heights along a track, `step` m apart, no steeper than `grade`: the mean of the highest profile under them
 * and the lowest one over them that keep to it. The drawn ground can step where a walled bed begins or roads
 * cross the track; the tram passes over it on an even slope. Heights already within the grade do not change.
 * @param {readonly number[]} heights m @param {number} step m @param {number} grade m/m
 */
export function evenGrade(heights, step, grade) {
  const rise = step * grade;
  const under = [...heights],
    over = [...heights];
  const pass = (/** @type {number} */ k, /** @type {number} */ from) => {
    under[k] = Math.min(under[k], under[from] + rise);
    over[k] = Math.max(over[k], over[from] - rise);
  };
  for (let k = 1; k < heights.length; k++) pass(k, k - 1);
  for (let k = heights.length - 2; k >= 0; k--) pass(k, k + 1);
  return heights.map((_, k) => (under[k] + over[k]) / 2);
}

/**
 * A polyline resampled every `step` m from its start (the last point closes it), with the level (and the
 * speed limit) of the segment under each sample: that of the point ending the segment, as railChain gives
 * the level of its track to the points it adds (a joint keeps the track before it, #164).
 * @param {number[][]} points @param {number[]} levels @param {number} step
 * @param {number[]} [limits] one per point
 * @returns {{points: number[][], levels: number[], limits: number[]}}
 */
export function resample(points, levels, step, limits = levels.map(() => 0)) {
  const out = [points[0]];
  const outLevels = [levels[0]];
  const outLimits = [limits[0]];
  let carried = 0;
  for (let k = 0; k + 1 < points.length; k++) {
    const [ax, ay] = points[k],
      [bx, by] = points[k + 1];
    const length = Math.hypot(bx - ax, by - ay);
    let at = step - carried;
    while (at <= length) {
      const f = at / length;
      out.push([ax + (bx - ax) * f, ay + (by - ay) * f]);
      outLevels.push(levels[k + 1]);
      outLimits.push(limits[k + 1]);
      at += step;
    }
    carried = length - (at - step);
  }
  // the last piece, shorter than a step, is dropped to keep the constant spacing
  if (out.length < 2) {
    out.push(points[points.length - 1]);
    outLevels.push(levels[levels.length - 1]);
    outLimits.push(limits[limits.length - 1]);
  }
  return { points: out, levels: outLevels, limits: outLimits };
}

/**
 * Distance along a track of the point nearest to (x, y), searched between `from` and `to` m.
 * @param {Track} track @param {number} x @param {number} y @param {number} from @param {number} to
 */
export function nearestAlong(track, x, y, from, to) {
  const i0 = Math.max(0, Math.floor(from / track.step));
  const i1 = Math.min(track.n - 1, Math.ceil(to / track.step));
  let best = Infinity,
    bi = i0;
  for (let i = i0; i <= i1; i++) {
    const d = (track.x[i] - x) ** 2 + (track.y[i] - y) ** 2;
    if (d < best) {
      best = d;
      bi = i;
    }
  }
  return { s: bi * track.step, d: Math.sqrt(best) };
}

/**
 * Distance from the front of the tram to the middle of each of its doors, front to back: one double door
 * behind the cab of each end module, one in the middle of each middle module (as drawn by tram3d.js).
 * @param {TramGeometry} tram @param {number} setback front of the tram to its first door (m)
 */
export function doorOffsets(tram, setback) {
  const last = tram.modules.length - 1;
  let start = 0;
  return tram.modules.map((length, k) => {
    const offset = start + (k === 0 ? setback : k === last ? length - setback : length / 2);
    start += length + tram.gap;
    return offset;
  });
}

/**
 * @typedef {object} TramStop
 * @property {number} front where the front of the tram stops, along the rail track (m)
 * @property {number} side 1 when the platform is on the right, -1 on the left
 * @property {{x: number, y: number}} door where the first door must stand (m)
 * @property {{x: number, y: number, h: number}} wait where the people wait on the platform, h turned so that
 * the platform lies on the right of it (the frame of the crowd at a bus stop)
 * @property {{x: number, y: number, h: number}[]} waits the same place in front of every door
 */

/**
 * The place of each stop of a tram route along its rail track: the front of the tram a little before the
 * far end of the platform, the door on the platform side. A stop without a platform keeps its GTFS
 * position in the middle of the tram, the platform on the right.
 * @param {Track} rail the rail track @param {{x: number, y: number}[]} stops GTFS stop positions, in order
 * @param {[number, string][]} matched platform and side of each stop (tracks.json)
 * @param {number[][]} platforms flat decimetre outlines
 * @param {{length: number, halfWidth: number, frontDoorSetback: number, stopMargin: number, waitOffset: number, doors?: number[]}} p
 * `doors`: distance from the front of the tram to each door (m), the first door only when not given
 * @returns {TramStop[]}
 */
export function tramStops(rail, stops, matched, platforms, p) {
  let from = 0;
  return stops.map((stop, i) => {
    const [platform, sideName] = matched[i] ?? [-1, ''];
    const side = sideName === 'left' ? -1 : 1;
    const at = nearestAlong(rail, stop.x, stop.y, from, rail.length).s;
    let front = Math.min(rail.length, at + p.length / 2);
    if (platform >= 0 && platforms[platform]) {
      const outline = platforms[platform];
      let far = -Infinity;
      for (let k = 0; k + 1 < outline.length; k += 2) {
        const s = nearestAlong(rail, outline[k] / 10, outline[k + 1] / 10, at - 80, at + 80).s;
        far = Math.max(far, s);
      }
      // the timetable stop often lies at the far end of the platform, or just past it: the front still
      // stops at that end, never half a tram beyond it (#192)
      if (far > -Infinity) front = Math.min(rail.length, far - p.stopMargin);
    }
    from = at;
    const doorAt = front - p.frontDoorSetback;
    const door = rail.pos(doorAt, side * p.halfWidth);
    /** @param {number} at m along the track */
    const waitAt = (at) => {
      const wait = rail.pos(at, side * p.waitOffset);
      return { x: wait.x, y: wait.y, h: side > 0 ? wait.h : wait.h + Math.PI };
    };
    return {
      front,
      side,
      door: { x: door.x, y: door.y },
      wait: waitAt(doorAt),
      waits: (p.doors ?? [p.frontDoorSetback]).map((offset) => waitAt(Math.max(0, front - offset))),
    };
  });
}

/**
 * @typedef {object} ModulePose
 * @property {number} x @property {number} y back of the module, on its axis (m)
 * @property {number} z height of its back (m) @property {number} pitch of the module, front up positive (rad)
 * @property {number} h heading of the module, from its back to its front
 */

/**
 * Whether (x, y) lies inside one of the modules of a tram (#140).
 * @param {readonly Pick<ModulePose, 'x' | 'y' | 'h'>[]} poses @param {readonly number[]} lengths of the modules
 * @param {number} halfWidth @param {number} x @param {number} y
 */
export function tramHit(poses, lengths, halfWidth, x, y) {
  return poses.some((pose, k) => {
    const dx = x - pose.x,
      dy = y - pose.y;
    const along = dx * Math.cos(pose.h) + dy * Math.sin(pose.h),
      across = -dx * Math.sin(pose.h) + dy * Math.cos(pose.h);
    return along >= 0 && along <= lengths[k] && Math.abs(across) <= halfWidth;
  });
}

/**
 * Pose of each module with its front `front` m along the rail track: each module is the chord between its
 * two ends on the track, like a body on two bogies.
 * @param {Track} rail @param {number} front @param {TramGeometry} tram @returns {ModulePose[]}
 */
export function modulePoses(rail, front, tram) {
  /** @type {ModulePose[]} */
  const poses = [];
  let at = front;
  for (const length of tram.modules) {
    const a = rail.pos(at),
      b = rail.pos(at - length);
    const pitch = Math.atan2(a.z - b.z, length);
    poses.push({ x: b.x, y: b.y, z: b.z, pitch, h: Math.atan2(a.y - b.y, a.x - b.x) });
    at -= length + tram.gap;
  }
  return poses;
}

/**
 * The tram the player drives: the speed rule of the bus (Drive.accelerate), the position along the rail
 * track. `x, y, h` are those of the front module (its back, rear overhang 0), so the rest of the game sees
 * a bus; `front` is the distance of the front of the tram along the track.
 */
export class RailDrive extends Drive {
  /**
   * @param {Settings['tramDrive']} params
   * @param {ReturnType<typeof tramGeometry>} geometry
   */
  constructor(params, geometry) {
    super(/** @type {Settings['drive']} */ (/** @type {unknown} */ (params)), geometry);
    this.tram = geometry.tram;
    /** @type {Track | null} */
    this.rail = null;
    this.front = 0;
    this.contact = params;
    // time since the last collision (s), as for the bus: assigned here too for the type checker
    this.bump = 0;
    /** farthest and nearest place of the front, clear of the other trams on the track (#236) */
    this.limits = NO_LIMITS;
  }

  /** @param {Track} rail */
  setTrack(rail) {
    this.rail = rail;
  }

  /** The front of the tram `front` m along the track, stopped. @param {number} front */
  placeAt(front) {
    const rail = /** @type {Track} */ (this.rail);
    super.place(0, 0, 0);
    this.moveTo(Math.max(this.tram.length, Math.min(rail.length, front)));
  }

  /** Move the front of the tram to `front` m along the track, keeping its speed and brake. @param {number} front */
  moveTo(front) {
    this.front = front;
    const [pose] = modulePoses(/** @type {Track} */ (this.rail), front, this.tram);
    this.x = pose.x;
    this.y = pose.y;
    this.h = pose.h;
  }

  /**
   * Put the back of the front module at the track point nearest (x, y), whatever the heading: the track
   * decides it.
   * @param {number} x @param {number} y @param {number} _h
   */
  place(x, y, _h) {
    if (!this.rail) return super.place(x, y, _h);
    const rail = this.rail;
    this.placeAt(nearestAlong(rail, x, y, 0, rail.length).s + this.bus.bodyLength);
  }

  /** @param {number} x @param {number} y @param {number} h */
  placeCentre(x, y, h) {
    this.place(x, y, h);
  }

  /** The tram never touches a building: the track keeps it clear. */
  blocked() {
    return false;
  }

  /** Poses of all the modules. */
  modules() {
    return modulePoses(/** @type {Track} */ (this.rail), this.front, this.tram);
  }

  /**
   * Traction and brake only, backing up slowly on a new press of the brake (#165); the tram stops at either
   * end of its track, its whole length on it, and against another tram on it: a collision when fast (#236).
   * @param {import('../common/types.js').DriveInput} inp @param {number} dt
   * @param {{slope: (x: number, y: number, hd: number) => number}} hf
   * @returns {'bump' | null}
   */
  update(inp, dt, hf) {
    this.accelerate(inp, dt, hf);
    const rail = /** @type {Track} */ (this.rail);
    /** @type {'bump' | null} */
    let ev = null;
    this.bump += dt;
    let front = this.front + this.v * dt;
    // another tram on the track: the tram stops against it, never pushed back by it (#236)
    const clear =
      this.v > 0 ? Math.max(this.front, this.limits.ahead) : Math.min(this.front, this.limits.behind);
    if (this.v > 0 ? front > clear : front < clear) {
      if (this.bump > this.contact.bumpCooldown && Math.abs(this.v) > this.contact.bumpSpeed) ev = 'bump';
      this.bump = 0;
      front = clear;
      this.hold();
    }
    if (front >= rail.length) {
      front = rail.length;
      this.hold();
    } else if (front <= this.tram.length) {
      front = this.tram.length;
      this.hold();
    }
    this.moveTo(front);
    return ev;
  }
}

/** No other tram in the way. */
export const NO_LIMITS = Object.freeze({ ahead: Infinity, behind: -Infinity });

/**
 * Points along the body of a tram whose front is `front` m along its track, every `step` m from its front
 * to its back.
 * @param {Track} track @param {number} front @param {number} length (m) @param {number} step (m)
 * @returns {{x: number, y: number}[]}
 */
export function tramBody(track, front, length, step) {
  const out = [];
  for (let s = front; s > front - length; s -= step) out.push(track.pos(s));
  out.push(track.pos(front - length));
  return out;
}

/**
 * The stretches of `rail` covered by other trams (#236): the points of each body within `tolerance` m of
 * the track, searched within `window` m of `hint`, as [from, to] m along it. A tram on the other track of a
 * double track covers nothing, a tram crossing it a short stretch.
 * @param {Track} rail @param {readonly {x: number, y: number}[][]} bodies @param {number} hint
 * @param {number} window @param {number} tolerance @returns {{from: number, to: number}[]}
 */
export function railSpans(rail, bodies, hint, window, tolerance) {
  const out = [];
  for (const body of bodies) {
    let from = Infinity,
      to = -Infinity;
    for (const point of body) {
      const p = projectOnTrack(rail, point.x, point.y, hint, window);
      if (p.d >= tolerance) continue;
      from = Math.min(from, p.s);
      to = Math.max(to, p.s);
    }
    if (from <= to) out.push({ from, to });
  }
  return out;
}

/**
 * Room left to the front of a tram before the tram ahead, keeping `gap` m (#236): what the autopilot brakes
 * for, so that it stops behind it instead of running into it.
 * @param {{ahead: number}} limits from railLimits @param {number} front @param {number} gap m
 */
export function roomAhead(limits, front, gap) {
  return Math.max(0, limits.ahead - gap - front);
}

/**
 * Where the front of a tram `length` m long may go among the stretches covered by other trams (#236):
 * `gap` m before the nearest one ahead of its middle, and with its back `gap` m after the nearest one
 * behind. Judged by the middles, a tram that crept into the other one still knows which way is free.
 * @param {readonly {from: number, to: number}[]} spans @param {number} front @param {number} length
 * @param {number} gap @returns {{ahead: number, behind: number}}
 */
export function railLimits(spans, front, length, gap) {
  let ahead = Infinity,
    behind = -Infinity;
  for (const { from, to } of spans)
    if ((from + to) / 2 >= front - length / 2) ahead = Math.min(ahead, from - gap);
    else behind = Math.max(behind, to + length + gap);
  return { ahead, behind };
}

/**
 * The guidance line of a tram (#139): each point of the GTFS route moved onto the rail track, searched
 * forward from the previous one so that a track running back on itself is not picked up.
 * @param {Track} route GTFS route @param {Track} rail
 * @returns {import('./guidance.js').GuidanceLine}
 */
export function railGuide(route, rail) {
  const n = route.n;
  const x = new Float64Array(n),
    y = new Float64Array(n);
  let at = nearestAlong(rail, route.x[0], route.y[0], 0, rail.length).s;
  for (let i = 0; i < n; i++) {
    at = nearestAlong(rail, route.x[i], route.y[i], at - 10, at + 10 + 4 * route.step).s;
    const p = rail.pos(at);
    x[i] = p.x;
    y[i] = p.y;
  }
  return {
    x,
    y,
    onRoad: new Uint8Array(n).fill(1),
    lane: new Int32Array(n).fill(-1),
    along: new Float64Array(n),
    ground: new Uint8Array(n).fill(1),
  };
}
