// @ts-check
import { describe, expect, it } from 'vitest';
import { BlockSystem, buildBlocks, waitRings } from '../../src/hd2d/tramBlocks.js';
import { railChain, resample } from '../../src/hd2d/tram.js';
import { Track } from '../../src/world/track.js';

const P = { blockLength: 400, zoneReach: 20, reserveMargin: 30, deadlockTimeout: 180 };
const LENGTH = 40;
const TRAM = { length: LENGTH, setback: 2, tolerance: 1 };

/**
 * Fictitious tracks.json from edges between nodes (m): every edge a straight line.
 * @param {number[][]} nodes [x, y] @param {number[][]} edges [from, to] @param {Record<string, number[][]>} routes
 * @returns {import('../../src/hd2d/tram.js').TracksData}
 */
function network(nodes, edges, routes) {
  return {
    nodes: nodes.flat().map((v) => v * 10),
    edges: edges.map(([a, b]) => [
      a,
      b,
      1,
      0,
      ...nodes[a].map((v) => v * 10),
      ...nodes[b].map((v) => v * 10),
    ]),
    platforms: [],
    routes: Object.fromEntries(
      Object.entries(routes).map(([id, list]) => [id, list.map((edges) => ({ edges, stops: [] }))]),
    ),
  };
}

/** The routes of a network with their rail tracks, as the game builds them. @param {any} tracks */
function routesOf(tracks) {
  return Object.keys(tracks.routes).flatMap((id) =>
    tracks.routes[id].map((/** @type {{edges: number[]}} */ route, /** @type {number} */ i) => {
      const chain = /** @type {NonNullable<ReturnType<typeof railChain>>} */ (railChain(tracks, id, i));
      const { points } = resample(chain.points, chain.levels, 2);
      const pts = points.flatMap(([x, y]) => [x, y, 0]);
      const length = (pts.length / 3 - 1) * 2;
      const rail = new Track(
        /** @type {any} */ ({ direction: 0, headsign: '', trips: 1, length, pts, stops: [], services: {} }),
        2,
      );
      return { edges: route.edges, rail };
    }),
  );
}

// a trunk from (0, 0) to a switch at (1000, 0), then two branches: on to (2000, 0), or up to (1500, 400)
const Y_NODES = [
  [0, 0],
  [1000, 0],
  [2000, 0],
  [1500, 400],
];
const Y_EDGES = [
  [0, 1],
  [1, 2],
  [1, 3],
];

describe('block sections (#237)', () => {
  const tracks = network(Y_NODES, Y_EDGES, { B: [[0, 1]], C: [[0, 2]] });
  const routes = routesOf(tracks);

  it('cut the tracks evenly into blocks of at most the block length, the switch a block of its own', () => {
    const layout = buildBlocks(tracks, routes, [], P, TRAM);
    expect(layout.zones).toBe(1);
    const spans = layout.routes[0].spans;
    // 980 m of trunk before the junction area: three blocks of 326.7 m
    expect(spans.slice(0, 3).map((s) => Math.round(s.s1 - s.s0))).toEqual([327, 327, 327]);
    expect(spans[3].block).toBe(0);
    expect(Math.round(spans[3].s1 - spans[3].s0)).toBe(40);
    for (const span of spans) expect(span.s1 - span.s0).toBeLessThanOrEqual(P.blockLength + 1e-6);
  });

  it('cut at the platforms', () => {
    const layout = buildBlocks(tracks, routes, [{ x: 500, y: 0.3 }], P, TRAM);
    const cuts = layout.routes[0].entries.map((e) => Math.round(e.s));
    expect(cuts).toContain(500);
    expect(cuts.filter((s) => s < 500)).toEqual([250]);
  });

  it('give the routes of a shared trunk the same blocks and the same signal before the switch', () => {
    const layout = buildBlocks(tracks, routes, [], P, TRAM);
    const [b, c] = layout.routes;
    expect(b.spans.slice(0, 4).map((s) => s.block)).toEqual(c.spans.slice(0, 4).map((s) => s.block));
    const before = (/** @type {typeof b} */ r) => r.entries.find((e) => e.block === 0);
    expect(before(b)?.signal).toBe(before(c)?.signal);
    expect(before(b)?.s).toBeCloseTo(980, 0);
    // after the switch, each branch its own blocks and signals
    expect(b.spans[4].block).not.toBe(c.spans[4].block);
    expect(new Set(layout.signals.map((s) => `${Math.round(s.x)},${Math.round(s.y)}`)).size).toBe(
      layout.signals.length,
    );
  });

  it('make one junction area of two switches too close for a tram between them', () => {
    const close = network(
      [...Y_NODES, [1030, 0], [1500, -400]],
      [
        [0, 1],
        [1, 4],
        [4, 2],
        [1, 3],
        [4, 5],
      ],
      { A: [[0, 1, 2]], B: [[0, 3]], C: [[0, 1, 4]] },
    );
    const layout = buildBlocks(close, routesOf(close), [], P, TRAM);
    expect(layout.zones).toBe(1);
    const zone = layout.routes[0].spans.find((s) => s.block === 0);
    expect(Math.round((zone?.s1 ?? 0) - (zone?.s0 ?? 0))).toBe(70);
  });
});

describe('BlockSystem (#237)', () => {
  // two branches joining into the trunk: from (2000, 0) and from (1500, 400) towards (0, 0)
  const tracks = network(Y_NODES, Y_EDGES, { B: [[-2, -1]], C: [[-3, -1]] });
  const layout = buildBlocks(tracks, routesOf(tracks), [], P, TRAM);
  const zoneEntry = (/** @type {number} */ route) =>
    /** @type {import('../../src/hd2d/tramBlocks.js').BlockEntry} */ (
      layout.routes[route].entries.find((e) => e.block === 0)
    );

  it('occupy every block under a tram', () => {
    const system = new BlockSystem(layout, P, 2.8);
    const entry = zoneEntry(0);
    system.update([{ key: 'b', route: 0, front: entry.s + 10, length: LENGTH, v: 0 }]);
    const under = system.blocksUnder(0, entry.s + 10, LENGTH);
    expect(under).toHaveLength(2);
    for (const block of under) expect(system.occupied.get(block)).toEqual(new Set(['b']));
  });

  it('reserve a junction area for one of two trams coming to the join, the nearest', () => {
    const system = new BlockSystem(layout, P, 2.8);
    const b = zoneEntry(0),
      c = zoneEntry(1);
    system.update([
      { key: 'b', route: 0, front: b.s - 20, length: LENGTH, v: 5 },
      { key: 'c', route: 1, front: c.s - 10, length: LENGTH, v: 5 },
    ]);
    expect(system.light(c.signal)).toBe('go');
    expect(system.light(b.signal)).toBe('stop');
    expect(system.gap(1, 'c', c.s - 10)).toBeNull();
    expect(system.gap(0, 'b', b.s - 20)).toBeCloseTo(20);
  });

  it('keep the reservation until the tram has left the block, then free it', () => {
    const system = new BlockSystem(layout, P, 2.8);
    const b = zoneEntry(0),
      c = zoneEntry(1);
    const zoneEnd = /** @type {{s1: number}} */ (layout.routes[1].spans.find((s) => s.block === 0)).s1;
    const waiting = { key: 'b', route: 0, front: b.s, length: LENGTH, v: 0 };
    // c reserved it first, then b comes to its signal
    system.update([{ key: 'c', route: 1, front: c.s - 5, length: LENGTH, v: 2 }]);
    system.update([{ key: 'c', route: 1, front: c.s - 1, length: LENGTH, v: 2 }, waiting]);
    expect(system.gap(0, 'b', b.s)).toBe(0);
    // c on the junction area: still closed to b
    system.update([{ key: 'c', route: 1, front: c.s + 30, length: LENGTH, v: 2 }, waiting]);
    expect(system.gap(0, 'b', b.s)).toBe(0);
    expect(system.light(c.signal)).toBe('stop');
    // but not to c itself, which is on it
    expect(system.light(c.signal, 'c')).toBe('go');
    // the back of c has left it: b gets it
    system.update([{ key: 'c', route: 1, front: zoneEnd + LENGTH + 1, length: LENGTH, v: 2 }, waiting]);
    expect(system.gap(0, 'b', b.s)).toBeNull();
    expect(system.light(b.signal)).toBe('go');
  });

  it('let no new service appear on a block taken by another tram', () => {
    const system = new BlockSystem(layout, P, 2.8);
    system.update([{ key: 'b', route: 0, front: 30, length: LENGTH, v: 0 }]);
    expect(system.appear(0, 'x', 0, LENGTH)).toBe(false);
    const empty = new BlockSystem(layout, P, 2.8);
    empty.update([]);
    expect(empty.appear(0, 'x', 0, LENGTH)).toBe(true);
    // the first that appears takes the block
    expect(empty.appear(0, 'y', 0, LENGTH)).toBe(false);
  });
});

describe('gridlock safeguard (#237)', () => {
  /**
   * Routes of two blocks each: route k from block k (0 to 100 m) into block (k + 1) % n, its signal at 100 m.
   * @param {number} n @returns {import('../../src/hd2d/tramBlocks.js').BlockLayout}
   */
  function ring(n) {
    return {
      count: n,
      zones: 0,
      signals: Array.from({ length: n }, (_, k) => ({ block: (k + 1) % n, x: 0, y: 0, h: 0, z: 0 })),
      routes: Array.from({ length: n }, (_, k) => ({
        spans: [
          { s0: 0, s1: 100, block: k },
          { s0: 100, s1: 200, block: (k + 1) % n },
        ],
        entries: [{ s: 100, block: (k + 1) % n, signal: k }],
      })),
    };
  }
  /** Tram k waiting at its signal. @param {number} k @param {boolean} fleet */
  const waiting = (k, fleet = true) => ({ key: 't' + k, route: k, front: 100, length: LENGTH, v: 0, fleet });

  it('finds the rings of trams waiting for each other', () => {
    const waitFor = new Map([
      ['a', ['b']],
      ['b', ['c']],
      ['c', ['a']],
      ['d', ['a']],
    ]);
    expect(waitRings(waitFor).map((r) => [...r].sort())).toEqual([['a', 'b', 'c']]);
  });

  it('lets one tram of a ring of four go through its closed signal', () => {
    const system = new BlockSystem(ring(4), P, 2.8);
    const trams = [0, 1, 2, 3].map((k) => waiting(k));
    system.update(trams, 1);
    expect(system.releases).toBe(1);
    const free = trams.filter((t) => system.gap(t.route, t.key, t.front) === null);
    expect(free).toHaveLength(1);
    // the ring is broken: no more releases while the released tram moves on
    system.update(trams, 1);
    expect(system.releases).toBe(1);
  });

  it('lets a fleet tram go after the timeout behind a tram that never leaves', () => {
    const system = new BlockSystem(ring(2), P, 2.8);
    // t1 parks on block 1 for good, without waiting for anything (past its signal)
    const parked = { key: 't1', route: 1, front: 50, length: LENGTH, v: 0, fleet: true };
    for (let t = 10; t <= P.deadlockTimeout; t += 10) system.update([waiting(0), parked], 10);
    expect(system.gap(0, 't0', 100)).toBe(0);
    system.update([waiting(0), parked], 10);
    expect(system.gap(0, 't0', 100)).toBeNull();
  });

  it('never lets the player through a closed signal', () => {
    const behind = new BlockSystem(ring(2), P, 2.8);
    const parked = { key: 't1', route: 1, front: 50, length: LENGTH, v: 0, fleet: true };
    for (let t = 0; t < 2 * P.deadlockTimeout; t += 10) behind.update([waiting(0, false), parked], 10);
    expect(behind.gap(0, 't0', 100)).toBe(0);
    expect(behind.light(0, 't0')).toBe('stop');
    // in a ring with a fleet tram, the fleet tram goes
    const both = new BlockSystem(ring(2), P, 2.8);
    both.update([waiting(0, false), waiting(1)], 1);
    expect(both.released.has('t1')).toBe(true);
    expect(both.released.has('t0')).toBe(false);
  });
});
