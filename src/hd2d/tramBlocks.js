// @ts-check
/**
 * Block sections of the tram network (#237, ADR 0020): the tracks cut into blocks that one tram at a time
 * may occupy, and the block signals at their entries. Built on the track graph of tracks.json, shared by
 * every line: the junction areas (switches and crossings, where routes split, join or cross) are blocks of
 * their own, guarded by the signals before the switches; the tracks between them are cut at the platforms
 * and into blocks of at most `blockLength` m. A tram reserves the next block as it comes within braking
 * distance of its signal; the signal shows go to it alone. Pure logic, no DOM and no WebGL.
 * Frame: x east, y north (m).
 */
import { projectOnTrack } from './fleet.js';

/** @typedef {import('../world/track.js').Track} Track */
/** @typedef {import('./tram.js').TracksData} TracksData */

/**
 * @typedef {object} BlockSettings
 * @property {number} blockLength longest block between two junction areas (m)
 * @property {number} zoneReach a junction area reaches this far from its switch along each track (m)
 * @property {number} reserveMargin a tram reserves the next block this far beyond its braking distance (m)
 * @property {number} deadlockTimeout a fleet tram held this long at a closed block signal goes on (s)
 */

/** @typedef {{s0: number, s1: number, block: number}} BlockSpan a block along a route (m) */
/** @typedef {{s: number, block: number, signal: number}} BlockEntry a block signal along a route (m) */
/** @typedef {{block: number, x: number, y: number, h: number, z: number}} BlockSignal pole of a block signal, at the height of its rail */

/**
 * @typedef {object} BlockLayout
 * @property {number} count number of blocks @property {number} zones of them, junction areas
 * @property {{spans: BlockSpan[], entries: BlockEntry[]}[]} routes by route, in running order
 * @property {BlockSignal[]} signals
 */

/** A piece of track between two junction areas: its edges in running order. */
/** @typedef {{edges: {index: number, forward: number, at: number, length: number}[], from: number, to: number, pts: number[][], cum: number[]}} Piece */

/**
 * The blocks of the tram network and of each route (#237).
 * @param {TracksData} tracks
 * @param {readonly {edges: readonly number[], rail: Track}[]} routes edges (`-e - 1` backwards) and rail
 * track of each route
 * @param {readonly {x: number, y: number}[]} cuts where the trams stop at the platforms (their fronts)
 * @param {BlockSettings} p
 * @param {{length: number, setback: number, tolerance: number}} tram cuts closer than its length keep one;
 * signal poles stand `setback` m right of the track; a cut lies on a track within `tolerance` m (m)
 * @returns {BlockLayout}
 */
export function buildBlocks(tracks, routes, cuts, p, tram) {
  const merge = tram.length;
  const used = new Set(routes.flatMap((r) => r.edges.map((code) => (code >= 0 ? code : -code - 1))));
  /** @type {Map<number, number[]>} used edges at each node */
  const at = new Map();
  for (const index of used)
    for (const node of tracks.edges[index].slice(0, 2)) at.set(node, [...(at.get(node) ?? []), index]);
  const junction = (/** @type {number} */ node) => (at.get(node)?.length ?? 0) >= 3;
  const pieces = trackPieces(tracks, used, at);
  // junction areas: a junction node and the ones a short piece links to it form one block
  const root = new Map([...at.keys()].filter(junction).map((n) => [n, n]));
  /** @param {number} n @returns {number} */
  const find = (n) => (root.get(n) === n ? n : find(/** @type {number} */ (root.get(n))));
  // between them, no room for a tram: the piece belongs to the junction area of its ends
  const short = (/** @type {Piece} */ piece) =>
    junction(piece.from) && junction(piece.to) && length(piece) < 2 * p.zoneReach + merge;
  for (const piece of pieces) if (short(piece)) root.set(find(piece.from), find(piece.to));
  /** @type {Map<number, number>} block of each junction area, by root node */
  const zoneBlock = new Map();
  let count = 0;
  for (const node of root.keys()) if (!zoneBlock.has(find(node))) zoneBlock.set(find(node), count++);
  const zones = count;
  /** @type {Map<number, {t0: number, t1: number, block: number}[]>} blocks along each piece */
  const along = new Map();
  pieces.forEach((piece, k) => {
    const total = length(piece);
    if (short(piece))
      return void along.set(k, [{ t0: 0, t1: total, block: zoneBlock.get(find(piece.from)) ?? 0 }]);
    const a = junction(piece.from) ? Math.min(p.zoneReach, total / 2) : 0;
    const b = junction(piece.to) ? Math.min(p.zoneReach, total / 2) : 0;
    const parts = [];
    if (a > 0) parts.push({ t0: 0, t1: a, block: zoneBlock.get(find(piece.from)) ?? 0 });
    let last = a;
    for (const t of [...cutsOn(piece, cuts, a + merge, total - b - merge, tram.tolerance), total - b]) {
      if (t - last < merge && t !== total - b) continue;
      const n = Math.max(1, Math.ceil((t - last) / p.blockLength - 1e-9));
      for (let i = 0; i < n; i++)
        parts.push({
          t0: last + ((t - last) * i) / n,
          t1: last + ((t - last) * (i + 1)) / n,
          block: count++,
        });
      last = t;
    }
    if (b > 0) parts.push({ t0: total - b, t1: total, block: zoneBlock.get(find(piece.to)) ?? 0 });
    along.set(k, parts);
  });
  /** @type {Map<number, {piece: number, at: number, length: number, forward: number}>} */
  const edgeOf = new Map();
  pieces.forEach((piece, k) => {
    for (const e of piece.edges)
      edgeOf.set(e.index, { piece: k, at: e.at, length: e.length, forward: e.forward });
  });
  /** @type {Map<string, number>} signal of each entry "previous block>block" */
  const signalIds = new Map();
  /** @type {BlockSignal[]} */
  const signals = [];
  const layout = routes.map(({ edges, rail }) => {
    /** @type {BlockSpan[]} */
    const spans = [];
    /** @type {BlockEntry[]} */
    const entries = [];
    let hint = 0,
      walked = 0;
    for (const code of edges) {
      const index = code >= 0 ? code : -code - 1;
      const e = /** @type {{piece: number, at: number, length: number, forward: number}} */ (
        edgeOf.get(index)
      );
      const piece = pieces[e.piece];
      // the edge runs the piece's way when both or neither are backwards
      const sameWay = code >= 0 === (e.forward === 1);
      const parts = /** @type {{t0: number, t1: number, block: number}[]} */ (along.get(e.piece))
        .map((part) => ({
          t0: Math.max(part.t0, e.at),
          t1: Math.min(part.t1, e.at + e.length),
          block: part.block,
        }))
        .filter((part) => part.t1 > part.t0);
      if (!sameWay) parts.reverse();
      for (const part of parts) {
        const start = pointAt(piece, sameWay ? part.t0 : part.t1);
        // searched around where the previous part ends: the rail track is a little shorter than the polyline
        const s = spans.length
          ? projectOnTrack(rail, start[0], start[1], hint + walked, 4 * rail.step + walked / 10).s
          : 0;
        hint = s;
        walked = part.t1 - part.t0;
        const previous = spans[spans.length - 1];
        if (previous?.block === part.block) continue;
        if (previous) {
          previous.s1 = s;
          const key = previous.block + '>' + part.block;
          let signal = signalIds.get(key);
          if (signal === undefined) {
            const pole = rail.pos(s, tram.setback);
            signal = signals.push({ block: part.block, x: pole.x, y: pole.y, h: pole.h, z: pole.z }) - 1;
            signalIds.set(key, signal);
          }
          entries.push({ s, block: part.block, signal });
        }
        spans.push({ s0: s, s1: rail.length, block: part.block });
      }
    }
    return { spans, entries };
  });
  return { count, zones, routes: layout, signals };
}

/**
 * The pieces of track between junction nodes and track ends: chains of the used edges through the nodes
 * where only two of them meet.
 * @param {TracksData} tracks @param {Set<number>} used @param {Map<number, number[]>} at
 * @returns {Piece[]}
 */
function trackPieces(tracks, used, at) {
  const done = new Set();
  /** @type {Piece[]} */
  const out = [];
  /** @param {number} start @param {number} first */
  const walk = (start, first) => {
    /** @type {Piece} */
    const piece = { edges: [], from: start, to: start, pts: [], cum: [] };
    let node = start,
      index = first;
    for (;;) {
      done.add(index);
      const edge = tracks.edges[index];
      const forward = edge[0] === node ? 1 : 0;
      const pts = [];
      for (let k = 4; k + 1 < edge.length; k += 2) pts.push([edge[k] / 10, edge[k + 1] / 10]);
      if (!forward) pts.reverse();
      const startAt = piece.cum.length ? piece.cum[piece.cum.length - 1] : 0;
      for (const pt of pts) {
        const last = piece.pts[piece.pts.length - 1];
        const step = last ? Math.hypot(pt[0] - last[0], pt[1] - last[1]) : 0;
        if (last && step < 1e-6) continue;
        piece.pts.push(pt);
        piece.cum.push((piece.cum[piece.cum.length - 1] ?? 0) + step);
      }
      const end = piece.cum[piece.cum.length - 1];
      piece.edges.push({ index, forward, at: startAt, length: end - startAt });
      node = forward ? edge[1] : edge[0];
      const next = (at.get(node) ?? []).filter((e) => !done.has(e));
      if ((at.get(node)?.length ?? 0) !== 2 || next.length !== 1) break;
      index = next[0];
    }
    piece.to = node;
    out.push(piece);
  };
  for (const [node, edges] of at)
    if (edges.length !== 2) for (const index of edges) if (!done.has(index)) walk(node, index);
  // loops without a junction: from any of their nodes
  for (const index of used) if (!done.has(index)) walk(tracks.edges[index][0], index);
  return out;
}

/** @param {Piece} piece */
function length(piece) {
  return piece.cum[piece.cum.length - 1];
}

/** Point `t` m along a piece. @param {Piece} piece @param {number} t @returns {number[]} */
function pointAt(piece, t) {
  let i = 1;
  while (i < piece.cum.length - 1 && piece.cum[i] < t) i++;
  const a = piece.pts[i - 1],
    b = piece.pts[i];
  const f = Math.max(0, Math.min(1, (t - piece.cum[i - 1]) / (piece.cum[i] - piece.cum[i - 1] || 1)));
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
}

/**
 * Distances along a piece of the cuts lying on it, between `from` and `to` m, in order.
 * @param {Piece} piece @param {readonly {x: number, y: number}[]} cuts @param {number} from @param {number} to
 * @param {number} tolerance m
 */
function cutsOn(piece, cuts, from, to, tolerance) {
  const out = [];
  for (const cut of cuts) {
    let best = tolerance,
      t = -1;
    for (let i = 1; i < piece.pts.length; i++) {
      const [ax, ay] = piece.pts[i - 1],
        [bx, by] = piece.pts[i];
      const dx = bx - ax,
        dy = by - ay;
      const f = Math.max(0, Math.min(1, ((cut.x - ax) * dx + (cut.y - ay) * dy) / (dx * dx + dy * dy || 1)));
      const d = Math.hypot(ax + dx * f - cut.x, ay + dy * f - cut.y);
      if (d < best) {
        best = d;
        t = piece.cum[i - 1] + f * (piece.cum[i] - piece.cum[i - 1]);
      }
    }
    if (t >= from && t <= to) out.push(t);
  }
  return out.sort((a, b) => a - b);
}

/**
 * @typedef {{key: string, route: number, front: number, length: number, v: number, fleet?: boolean}} BlockTram
 * a tram on the block sections; only a tram of the fleet is ever let through a closed signal
 */

/**
 * Who occupies and who reserved each block, and the lights of the block signals (#237).
 */
export class BlockSystem {
  /**
   * @param {BlockLayout} layout @param {BlockSettings} p @param {number} braking service deceleration of
   * the trams (m/s²)
   */
  constructor(layout, p, braking) {
    this.layout = layout;
    this.p = p;
    this.braking = braking;
    /** @type {Map<number, Set<string>>} the trams on each block */
    this.occupied = new Map();
    /** @type {Map<number, {key: string, signal: number}>} the tram that reserved a block, and its way in */
    this.holds = new Map();
    /** @type {Map<string, number>} how long each tram has been held at a closed block signal (s) */
    this.waits = new Map();
    /** @type {Map<string, number>} fleet trams let through the closed signal of a block, against gridlock */
    this.released = new Map();
    /** number of fleet trams let through so far */
    this.releases = 0;
  }

  /**
   * The blocks under a tram, from its back to its front.
   * @param {number} route @param {number} front @param {number} length @returns {number[]}
   */
  blocksUnder(route, front, length) {
    return (
      this.layout.routes[route].spans
        // a front waiting at a signal is not on the block beyond it; at the very start, on the first block
        .filter((span) => span.s1 > front - length && (span.s0 < front || span.s0 === 0))
        .map((span) => span.block)
    );
  }

  /** The next block signal ahead of the front of a tram. @param {number} route @param {number} front */
  nextEntry(route, front) {
    return this.layout.routes[route].entries.find((entry) => entry.s >= front) ?? null;
  }

  /**
   * The trams where they stand now: their blocks, then the next block of each, reserved by the nearest
   * tram within its braking distance (plus the margin) of the signal, if no other tram is on it; then the
   * safeguard against gridlock.
   * @param {readonly BlockTram[]} trams @param {number} [dt] time since the last update (s)
   */
  update(trams, dt = 0) {
    this.occupied = new Map();
    for (const tram of trams)
      for (const block of this.blocksUnder(tram.route, tram.front, tram.length)) this.occupy(block, tram.key);
    const byKey = new Map(trams.map((tram) => [tram.key, tram]));
    // a reservation ends once its tram is on the block, gone, or headed elsewhere
    for (const [block, hold] of this.holds) {
      const tram = byKey.get(hold.key);
      if (
        !tram ||
        this.occupied.get(block)?.has(hold.key) ||
        this.nextEntry(tram.route, tram.front)?.block !== block
      )
        this.holds.delete(block);
    }
    const requests = [];
    for (const tram of trams) {
      const entry = this.nextEntry(tram.route, tram.front);
      if (!entry) continue;
      const gap = entry.s - tram.front;
      if (gap <= (tram.v * tram.v) / (2 * this.braking) + this.p.reserveMargin)
        requests.push({ tram, entry, gap });
    }
    requests.sort((a, b) => a.gap - b.gap);
    for (const { tram, entry } of requests)
      if (!this.holds.has(entry.block) && !this.takenBy(entry.block, tram.key))
        this.holds.set(entry.block, { key: tram.key, signal: entry.signal });
    this.unlock(requests, byKey, dt);
  }

  /**
   * One tram per block can lock the trams for good: a ring of trams standing still, each waiting for the
   * block of the next one, or one held behind a tram that never leaves. A fleet tram in such a ring (the one held longest),
   * or held longer than `deadlockTimeout`, goes through its closed signal like a ghost; the player's tram
   * never does.
   * @param {readonly {tram: BlockTram, entry: BlockEntry}[]} requests @param {Map<string, BlockTram>} byKey
   * @param {number} dt
   */
  unlock(requests, byKey, dt) {
    for (const [key, block] of this.released) {
      const tram = byKey.get(key);
      if (!tram || this.nextEntry(tram.route, tram.front)?.block !== block) this.released.delete(key);
    }
    /** @type {Map<string, string[]>} the trams each held tram waits for */
    const waitFor = new Map();
    const waits = new Map();
    for (const { tram, entry } of requests) {
      // a tram still moving is not locked: the tail of the one ahead may clear before it reaches the signal
      if (tram.v !== 0) continue;
      if (this.holds.get(entry.block)?.key === tram.key || this.released.get(tram.key) === entry.block)
        continue;
      const holder = this.holds.get(entry.block)?.key;
      const on = [...(this.occupied.get(entry.block) ?? [])];
      waitFor.set(
        tram.key,
        [...new Set([...(holder ? [holder] : []), ...on])].filter((other) => other !== tram.key),
      );
      waits.set(tram.key, (this.waits.get(tram.key) ?? 0) + dt);
    }
    this.waits = waits;
    /** @param {string} key @param {number} block */
    const release = (key, block) => {
      this.released.set(key, block);
      this.waits.delete(key);
      this.releases++;
    };
    const blockOf = (/** @type {string} */ key) => {
      const tram = /** @type {BlockTram} */ (byKey.get(key));
      return /** @type {BlockEntry} */ (this.nextEntry(tram.route, tram.front)).block;
    };
    for (const ring of waitRings(waitFor)) {
      const fleet = ring.filter((key) => byKey.get(key)?.fleet);
      if (!fleet.length) continue;
      const longest = fleet.reduce((a, b) => ((waits.get(b) ?? 0) > (waits.get(a) ?? 0) ? b : a));
      release(longest, blockOf(longest));
    }
    for (const [key, wait] of waits)
      if (wait > this.p.deadlockTimeout && byKey.get(key)?.fleet && !this.released.has(key))
        release(key, blockOf(key));
  }

  /** Whether another tram than `key` is on a block. @param {number} block @param {string} key */
  takenBy(block, key) {
    const on = this.occupied.get(block);
    return on !== undefined && [...on].some((other) => other !== key);
  }

  /** @param {number} block @param {string} key */
  occupy(block, key) {
    const on = this.occupied.get(block);
    if (on) on.add(key);
    else this.occupied.set(block, new Set([key]));
  }

  /**
   * Light of a block signal: go for the tram that reserved its block, or while no other tram than `key`
   * is on it and it is not reserved; stop otherwise. Without a key, as drawn: stop behind a tram on it.
   * @param {number} signal @param {string} [key] @returns {import('./tramSignals.js').TramLight}
   */
  light(signal, key = '') {
    const block = this.layout.signals[signal].block;
    const hold = this.holds.get(block);
    if (hold) return hold.signal === signal || hold.key === key ? 'go' : 'stop';
    return this.takenBy(block, key) ? 'stop' : 'go';
  }

  /**
   * Distance from the front of a tram to the block signal where it must stop, or null: the next block is
   * reserved by itself, or free and still beyond its reach.
   * @param {number} route @param {string} key @param {number} front @returns {number | null}
   */
  gap(route, key, front) {
    const entry = this.nextEntry(route, front);
    if (!entry) return null;
    const hold = this.holds.get(entry.block);
    if (this.released.get(key) === entry.block) return null;
    if (hold?.key === key || (!hold && !this.takenBy(entry.block, key))) return null;
    return entry.s - front;
  }

  /**
   * Whether a tram may appear with its front at `front` (a new service): none of its blocks is taken or
   * reserved by another tram; it then occupies them.
   * @param {number} route @param {string} key @param {number} front @param {number} length
   */
  appear(route, key, front, length) {
    const blocks = this.blocksUnder(route, front, length);
    const free = blocks.every(
      (block) => !this.takenBy(block, key) && (this.holds.get(block)?.key ?? key) === key,
    );
    if (free) for (const block of blocks) this.occupy(block, key);
    return free;
  }
}

/**
 * The rings of the wait-for graph: trams that each wait for the next one, the last for the first.
 * @param {Map<string, readonly string[]>} waitFor @returns {string[][]}
 */
export function waitRings(waitFor) {
  /** @type {string[][]} */
  const rings = [];
  const done = new Set();
  for (const start of waitFor.keys()) {
    if (done.has(start)) continue;
    /** @type {string[]} */
    const path = [];
    /** @param {string} key */
    const walk = (key) => {
      const at = path.indexOf(key);
      if (at >= 0) return void rings.push(path.slice(at));
      if (done.has(key) || !waitFor.has(key)) return;
      path.push(key);
      for (const next of waitFor.get(key) ?? []) walk(next);
      path.pop();
      done.add(key);
    };
    walk(start);
  }
  return rings;
}
