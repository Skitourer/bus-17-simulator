"""Pure logic of the train tracks: their height along the way, above the streets and through the crossings.

The terrain of the world (a coarse grid) knows neither the embankments nor the viaducts of the railway, so the
height of the rails comes from the BD TOPO, whose railway axes carry an altitude. Where the BD TOPO and the
ground of the tiles agree within their precision, the track lies on the ground; a level crossing is flush with
its road; a bridge leaves the vehicles room to pass below. One least-squares profile over the whole network
then joins all of it, with the parallel tracks side by side at one height.

tools/build_railways.py reads the data and applies this module (ADR 0023).
"""

import heapq
import math
from collections.abc import Sequence
from dataclasses import dataclass

import numpy as np
from geo import Point
from shapely import LineString, STRtree
from shapes import BoolArray, FloatArray, IntArray, coordinates, interpolate, points

# kind of a piece of track, as written in railways.json
BALLAST, BRIDGE, CROSSING = 0, 1, 2

SAMPLE_STEP = 2.5  # m between two heights along a track: a level crossing of a narrow lane is about 4 m long
# m: ballast and sleepers above the ground of a track at grade. A real track lies about 0.7 m up; lower here,
# as the ground under it is not raised for the vehicles
BALLAST_HEIGHT = 0.25
# m: the BD TOPO altitude is known within 1.5 m (`precision_altimetrique`): under AT_GRADE above the ground a
# track lies on it, over EMBANKMENT it stands as high as the BD TOPO says, in between a mix of both
AT_GRADE, EMBANKMENT = 1.0, 2.0
# m from the road to the track on a bridge above it: a 3.1 m bus, its margin and the 0.8 m deck. Lower than
# overpasses.CLEARANCE: most of these streets really dip under the railway, which the terrain does not show
BRIDGE_RISE = 4.5
# m from a tram track to the train track above it: the contact wire at 6 m (trams.wireHeight in game.json),
# the 0.8 m deck and a margin
TRAM_RISE = 7.0
# m/m: how fast a track raised for a bridge, or lowered under one, comes back to its height; at 2 % the bridge
# over the trams would lift the tracks between the platforms of the Gare de Grenoble, 110 m away
RISE_GRADE = 0.035
DECK_ROOM = (
    1.5  # m from the ballast to the top of a road or tram deck above it: the deck, the rails, a margin
)
# m: a track over a road this close to a railway bridge is still the bridge: the road is wider than the bridge
BRIDGE_REACH = 12.0
FLOOR_GRADE = 0.045  # m/m: a track climbs to a rise of the ground no steeper than this
CROSSING_GRADE = 0.05  # m/m: nor leaves a level crossing steeper than this, where the ground lets it
PAIR_REACH = 6.0  # m: two tracks closer than this share one bed (the axes of a double track are 4 m apart)
PAIR_STEP = 1.5  # m: farther apart in height, two close tracks are not on the same bed

BEND_WEIGHT = (
    1500.0  # stiffness of the profile: it smooths over about 15 m (fourth root of it, times SAMPLE_STEP)
)
PAIR_WEIGHT = 3.0
CROSSING_WEIGHT = 100.0
FLOOR_WEIGHT = 30.0
FLOOR_ROUNDS = 6  # solutions after which the profile no longer dips under its floors
TOLERANCE = 1e-5  # m: residual at which a solution is good enough


@dataclass(frozen=True)
class Network:
    """Every track sampled each SAMPLE_STEP m: the samples of an edge in `chains`, shared at the switches."""

    x: FloatArray
    y: FloatArray
    chains: list[IntArray]


def sampled(edges: Sequence[tuple[int, int, Sequence[Point]]]) -> Network:
    """The network of edges (node, node, axis): one sample per node, and samples along every edge."""
    xs: list[float] = []
    ys: list[float] = []
    nodes: dict[int, int] = {}

    def node(key: int, at: Point) -> int:
        if key not in nodes:
            nodes[key] = len(xs)
            xs.append(at[0])
            ys.append(at[1])
        return nodes[key]

    chains: list[IntArray] = []
    for a, b, coords in edges:
        line = LineString(coords)
        count = max(1, math.ceil(line.length / SAMPLE_STEP))
        first, last = node(a, coords[0]), node(b, coords[-1])
        px, py = coordinates(interpolate(line, np.linspace(0.0, line.length, count + 1)[1:-1]))
        inner = range(len(xs), len(xs) + len(px))
        xs += px.tolist()
        ys += py.tolist()
        chains.append(np.array([first, *inner, last], dtype=np.intp))
    return Network(np.array(xs), np.array(ys), chains)


def links(net: Network) -> tuple[IntArray, IntArray]:
    """The two samples of every step along the tracks."""
    if not net.chains:
        return np.zeros(0, dtype=np.intp), np.zeros(0, dtype=np.intp)
    return np.concatenate([c[:-1] for c in net.chains]), np.concatenate([c[1:] for c in net.chains])


def spread(net: Network, start: FloatArray, loss: float) -> FloatArray:
    """The highest of `start` seen from every sample, less `loss` per metre of track to it (-inf: nothing)."""
    near = [list[tuple[int, float]]() for _ in range(len(net.x))]
    first, second = links(net)
    starts: list[int] = first.tolist()
    ends: list[int] = second.tolist()
    for a, b in zip(starts, ends, strict=True):
        d = math.hypot(net.x[a] - net.x[b], net.y[a] - net.y[b])
        near[a].append((b, d))
        near[b].append((a, d))
    best = start.copy()
    queue = [(-float(z), k) for k, z in enumerate(start) if z > -np.inf]
    heapq.heapify(queue)
    while queue:
        z, k = heapq.heappop(queue)
        if -z < best[k]:
            continue
        for other, d in near[k]:
            if -z - loss * d > best[other]:
                best[other] = -z - loss * d
                heapq.heappush(queue, (-float(best[other]), other))
    return best


def kinds(
    net: Network, bridge: BoolArray, on_road: BoolArray, on_tram: BoolArray, under_deck: BoolArray
) -> IntArray:
    """BALLAST, BRIDGE or CROSSING for every sample: a track on a road is a level crossing, unless it is the
    end of a railway bridge over that road or over tram tracks (`on_tram`), or the road ends there on a bridge
    over the railway (`under_deck`)."""
    over = spread(net, np.where(bridge, BRIDGE_REACH, -np.inf), 1.0) >= 0
    under = spread(net, np.where(under_deck, BRIDGE_REACH, -np.inf), 1.0) >= 0
    out = np.where(on_road & ~under, CROSSING, BALLAST)
    out[bridge | ((on_road | on_tram) & over)] = BRIDGE
    return out.astype(np.intp)


def highest_road(height: FloatArray, on_road: BoolArray) -> FloatArray:
    """The highest road at every sample, from rows of heights across the track; NaN away from the roads."""
    top: FloatArray = np.where(on_road, height, -np.inf).max(axis=0)
    return np.where(top > -np.inf, top, np.nan)


def conflicts(height: FloatArray, kind: IntArray, needed: FloatArray, deck: FloatArray) -> BoolArray:
    """The samples of a bridge lower than `needed` over what passes below, and those cutting through a deck
    (`deck`: height of the road or tram deck above, NaN without one)."""
    low: BoolArray = (kind == BRIDGE) & (height < needed - 0.05)
    cut: BoolArray = (kind != BRIDGE) & (height > deck - DECK_ROOM + 0.05)
    return low | cut


def raised(ground: FloatArray, mapped: FloatArray) -> FloatArray:
    """Height of a track from the ground under it and its BD TOPO altitude `mapped` (NaN: unknown)."""
    rise = np.nan_to_num(mapped - ground, nan=0.0)
    share = np.clip((rise - AT_GRADE) / (EMBANKMENT - AT_GRADE), 0.0, 1.0)
    return ground + BALLAST_HEIGHT + share * np.maximum(rise - BALLAST_HEIGHT, 0.0)


def pairs(net: Network, height: FloatArray, kind: IntArray) -> tuple[IntArray, IntArray]:
    """The samples of neighbouring tracks lying side by side: closer than PAIR_REACH, at about one height."""
    pts = points(net.x, net.y)
    i, j = STRtree(pts).query(pts, predicate='dwithin', distance=PAIR_REACH)
    chain = np.zeros(len(net.x), dtype=np.intp)
    for k, c in enumerate(net.chains):
        chain[c] = k
    keep = (i < j) & (chain[i] != chain[j]) & (np.abs(height[i] - height[j]) < PAIR_STEP)
    keep &= (kind[i] != CROSSING) & (kind[j] != CROSSING)
    return i[keep], j[keep]


def solve(
    net: Network, target: FloatArray, weight: FloatArray, tied: tuple[IntArray, IntArray], start: FloatArray
) -> FloatArray:
    """The heights nearest to `target` (by `weight`, 0: free) that bend the least along the tracks and are
    equal across the `tied` samples: the minimum of a sum of squares, by conjugate gradients from `start`."""
    longer = [c for c in net.chains if len(c) > 2]
    empty = np.zeros(0, dtype=np.intp)
    before = np.concatenate([empty, *(c[:-2] for c in longer)])
    middle = np.concatenate([empty, *(c[1:-1] for c in longer)])
    after = np.concatenate([empty, *(c[2:] for c in longer)])
    first, second = links(net)
    # the switches and the ends of the edges have no bend term: a light pull along every step holds them
    joined = (np.concatenate([first, tied[0]]), np.concatenate([second, tied[1]]))
    strength = np.concatenate([np.full(len(first), 1.0), np.full(len(tied[0]), PAIR_WEIGHT)])
    n = len(target)

    def applied(z: FloatArray) -> FloatArray:
        out = weight * z
        bend = BEND_WEIGHT * (z[before] - 2 * z[middle] + z[after])
        gap = strength * (z[joined[0]] - z[joined[1]])
        for index, value in (
            (before, bend),
            (middle, -2 * bend),
            (after, bend),
            (joined[0], gap),
            (joined[1], -gap),
        ):
            out += np.bincount(index, value, n)
        return out

    diagonal = weight + 1e-9
    for index, value in ((before, 1.0), (middle, 4.0), (after, 1.0)):
        diagonal = diagonal + BEND_WEIGHT * value * np.bincount(index, minlength=n)
    for index in joined:
        diagonal = diagonal + np.bincount(index, strength, n)
    z = start.copy()
    r = weight * target - applied(z)
    p = r / diagonal
    rho = float(r @ p)
    for _ in range(20 * int(math.sqrt(n)) + 200):
        if float(np.abs(r / diagonal).max(initial=0.0)) < TOLERANCE:
            break
        q = applied(p)
        alpha = rho / float(p @ q)
        z += alpha * p
        r -= alpha * q
        s = r / diagonal
        previous, rho = rho, float(r @ s)
        p = s + rho / previous * p
    return z


def track_heights(
    net: Network, kind: IntArray, ground: FloatArray, below: FloatArray, mapped: FloatArray
) -> FloatArray:
    """Height of the top of the ballast at every sample; at a level crossing, of the road.

    `ground`: the highest ground across the bed; `below`: the road or the ground under the middle of the
    track; `mapped`: the BD TOPO altitude, NaN where it has no track."""
    crossing, bridge = kind == CROSSING, kind == BRIDGE
    target = raised(ground, mapped)
    target[crossing] = below[crossing]
    # a bridge whose altitude is unknown hangs between its ends
    known = np.where(bridge & np.isnan(mapped), 0.0, 1.0)
    target[bridge] = np.where(np.isnan(mapped), target, mapped)[bridge]
    floor = np.where(bridge, below + BALLAST_HEIGHT, ground + BALLAST_HEIGHT / 2)
    return _above_floors(net, target, known, floor, crossing, kind)


def lowered(
    net: Network, height: FloatArray, kind: IntArray, mapped: FloatArray, deck: FloatArray
) -> FloatArray:
    """`height` taken under the decks the track would cut through, at its BD TOPO altitude when that is lower
    still, and eased back on both sides. The terrain has no cutting there: the ground hides the track."""
    cut = (kind == BALLAST) & (height > deck - DECK_ROOM)
    ceiling = np.where(cut, np.fmin(deck - DECK_ROOM, mapped), np.inf)
    under = np.minimum(height, -spread(net, -ceiling, RISE_GRADE))
    return np.where(kind == BALLAST, under, height)


def cleared(net: Network, height: FloatArray, kind: IntArray, needed: FloatArray) -> FloatArray:
    """`height` raised to `needed` on the bridges (the room of what passes below, NaN elsewhere), and eased
    back along the track on both sides."""
    wanted = np.where((kind == BRIDGE) & ~np.isnan(needed), needed, -np.inf)
    lacking = np.where(wanted > height, wanted, -np.inf)
    lifted = np.maximum(height, spread(net, lacking, RISE_GRADE))
    crossing = kind == CROSSING
    lifted[crossing] = height[crossing]
    return _above_floors(net, lifted, np.ones_like(height), lifted, crossing, kind)


def _above_floors(
    net: Network,
    target: FloatArray,
    known: FloatArray,
    floor: FloatArray,
    crossing: BoolArray,
    kind: IntArray,
) -> FloatArray:
    """A smooth profile through `target`, solved again with a pull upwards wherever it dips under `floor`."""
    # the terrain has bumps no railway has: the track starts to climb well before them, except from a crossing
    cap = -spread(net, np.where(crossing, -target, -np.inf), CROSSING_GRADE)
    climb = np.minimum(spread(net, np.where(crossing, -np.inf, floor), FLOOR_GRADE), cap)
    floor = np.maximum(floor, climb)
    target = np.where(crossing, target, np.maximum(np.minimum(target, np.maximum(cap, floor)), floor))
    tied = pairs(net, target, kind)
    weight = np.where(crossing, CROSSING_WEIGHT, known)
    held = np.zeros_like(crossing)
    z = target.copy()
    for _ in range(FLOOR_ROUNDS):
        goal = np.where(held, np.maximum(target, floor), target)
        z = solve(net, goal, np.where(held, FLOOR_WEIGHT, weight), tied, z)
        dips = ~crossing & (z < floor - 0.02)
        if not (dips & ~held).any():
            break
        held |= dips
    return np.where(crossing, target, np.maximum(z, floor))


def pieces(kind: IntArray, longest: int) -> list[tuple[int, int, int]]:
    """The samples of one track cut where its kind changes and every `longest` steps: (kind, first, last), the
    last sample of a piece being the first of the next. A step at the edge of a crossing belongs to it, one at
    the edge of a bridge to the bridge."""
    # CROSSING > BRIDGE > BALLAST: the rails of a crossing must not hide under ballast
    step = np.maximum(kind[:-1], kind[1:])
    out: list[tuple[int, int, int]] = []
    start = 0
    for k in range(1, len(step) + 1):
        if k == len(step) or step[k] != step[start] or k - start == longest:
            out.append((int(step[start]), start, k))
            start = k
    return out


def simplified(x: FloatArray, y: FloatArray, z: FloatArray, across: float, up: float) -> list[int]:
    """Indices of the points that keep a track within `across` m sideways and `up` m in height."""
    keep = {0, len(x) - 1}
    stack = [(0, len(x) - 1)]
    while stack:
        a, b = stack.pop()
        if b - a < 2:
            continue
        s = np.linspace(0.0, 1.0, b - a + 1)[1:-1]
        inner = slice(a + 1, b)
        aside = np.hypot(x[inner] - x[a] - s * (x[b] - x[a]), y[inner] - y[a] - s * (y[b] - y[a])) / across
        error = np.maximum(aside, np.abs(z[inner] - z[a] - s * (z[b] - z[a])) / up)
        worst = int(np.argmax(error))
        if error[worst] > 1:
            middle = a + 1 + worst
            keep.add(middle)
            stack += [(a, middle), (middle, b)]
    return sorted(keep)
