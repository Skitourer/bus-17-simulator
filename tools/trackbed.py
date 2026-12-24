"""Ground under the tram tracks (#153): flat across the track bed, like the ground under the roads (#76).

A track on its own right of way (beside a road, on grass, along a hillside) lay on the natural ground, and the
two tracks of a double track each followed their own natural height, so the bed and the tram tilted sideways.
The tracks get a profile like the roads: the smoothed natural height along the track, the two tracks of a
double track at a common height, tied at the switches, and equal to the road height where a track runs on a
road. The ground of the bed takes that height, then banks back to the ground around it.

Pure logic: tools/build_streets.py reads tracks.json and applies it to the tiles.
"""

import heapq
import math
from collections import Counter
from collections.abc import Iterable, Sequence
from dataclasses import dataclass, replace

import numpy as np
from overpasses import points_of
from shapely import LineString, STRtree, union_all
from shapely import Point as ShapelyPoint
from shapely.geometry.base import BaseGeometry
from shapely.ops import substring
from shapes import BoolArray, FloatArray, coordinates, distances, interpolate, points
from streets import (
    BANK,
    Profile,
    RoadEdge,
    RoadHeights,
    TerrainGrid,
    dual_carriageways,
    facing_samples,
    flat_vertices,
    limit_grade,
    natural_profiles,
    node_heights,
    smoothstep,
)

# m: width of the flat bed of one track: a 2.65 m wide tram and a margin (Grenoble trams, Citadis 402 and
# TFS: 2.30 m to 2.65 m wide)
BED_WIDTH = 3.0
POLE_OFFSET = 2.0  # m from the track axis to its overhead-line poles
# m: half a 0.25 m pole (trams.poleWidth) and a margin, as the middle line of a double track bends less than
# its tracks
POLE_HALF_WIDTH = 0.3
# m of deck beyond the bed on each side of a bridge track: its poles stand on the deck, not beside it over
# the river (#277)
POLE_ROOM = POLE_OFFSET + POLE_HALF_WIDTH - BED_WIDTH / 2
# m along a track over which its height eases from the road it leaves back to its own profile
TIE_LENGTH = 30.0
# a track on a road takes its height where it crosses the road (more than about 30 degrees) or runs in it at
# nearly its height; a track along a road more than this far below or above it runs beside it (the outlines
# of OSM overlap), held by a wall (terraces.above_tracks)
TIE_STEP = 1.0  # m
TIE_CROSSING = 0.87  # cosine of the smallest angle between a track and a road it crosses
# m: a road crossed more than this below or above the track passes under or over it (a bridge deck stands at
# least overpasses.CLEARANCE, 5.55 m, above the road below): the track is not tied to it (#164)
TIE_CROSSING_STEP = 3.0
# m from the end of a road bridge deck that meets a ground road over which a ground-level track crossing
# the deck takes its height (end_decks): the OSM bridges begin 6 to 9 m before the track at Gieres, and a
# 45 degree crossing of a 10 m wide deck reaches 14 m farther
DECK_END_TIE = 25.0
# a track running along a road within BESIDE_GAP m of its carriageway lies at the road height, up to
# BESIDE_STEP m above or below it: the terrain model catches the foot of a slope or a cliff beside the road
# and raised the track over it on a wall (#166: line E along the N481, at the height of the expressway behind
# a low barrier). Farther or higher, the track keeps its own profile, held by a wall. The gap reaches past the
# sidewalk kept at the road height, one ground cell and half a bed (2.5 + 5 + 1.5 m, streets.SIDEWALK,
# build_streets.STEP), or the bed edge met the sidewalk in a tilted triangle (#153).
BESIDE_GAP = 10.0
BESIDE_STEP = 5.0
# m/m: steepest grade of a track (French tramways climb 6 to 8 % at most, adhesion of steel wheels); the road
# a track is tied to may change from one sample to the next (the roads of a junction differ in height), which
# made steps along the track and tilted the ground beside them (#153)
TRACK_GRADE_MAX = 0.08
TILT_HALF = 1.5  # m each side of the axis where the build check measures the tilt across a track
TILT_MAX = 0.04  # m/m: tilt across a track reported by the build check (the bed of a tramway is level)
TILT_STEP = 2.0  # m between the samples of the build check
KEEP_STEP = 0.5  # m: a terrace vertex on a track bed nearer than this to the track height takes it


def track_edges(records: Sequence[Sequence[int]]) -> list[RoadEdge]:
    """The ground-level tracks of tracks.json (level 0; bridges and tunnels left out), as edges of a bed of
    BED_WIDTH m. They are marked one-way so that the two tracks of a double track share their height, like
    two carriageways (dual_carriageways)."""
    return [
        RoadEdge(
            int(r[0]),
            int(r[1]),
            BED_WIDTH,
            frozenset({'oneway'}),
            [(r[k] / 10, r[k + 1] / 10) for k in range(4, len(r), 2)],
            # no sidewalk: a terrace of a track is as wide as its bed
            'service',
        )
        for r in records
        if r[3] == 0
    ]


def tied_to_roads(p: Profile, on_road: BoolArray, road: FloatArray) -> Profile:
    """A track profile equal to the road height where the track is on a road (`on_road`, `road`: per
    sample), the difference interpolated between two such places and fading over TIE_LENGTH m beyond."""
    if not on_road.any():
        return p
    s_on = p.s[on_road]
    delta_on = road[on_road] - p.z[on_road]
    delta = np.interp(p.s, s_on, delta_on)
    before = np.clip(1 - (s_on[0] - p.s) / TIE_LENGTH, 0.0, 1.0)
    after = np.clip(1 - (p.s - s_on[-1]) / TIE_LENGTH, 0.0, 1.0)
    fade = np.where(p.s < s_on[0], before, np.where(p.s > s_on[-1], after, 1.0))
    return Profile(p.s, p.z + delta * fade)


def track_nodes(edges: Sequence[RoadEdge], terrain: TerrainGrid) -> tuple[list[Profile], dict[int, float]]:
    """Natural profiles of the tracks, double tracks at a common height, and the height of every node."""
    natural = dual_carriageways(edges, natural_profiles(edges, terrain))
    return natural, node_heights(edges, natural)


@dataclass(frozen=True)
class EndDecks:
    """The end parts of road bridge decks that a ground-level track may cross (end_decks)."""

    lines: list[LineString]
    profiles: list[Profile]
    tree: STRtree

    def heights(self, xs: FloatArray, ys: FloatArray) -> FloatArray:
        """Height of the highest end part over every point, NaN where there is none."""
        out = np.full(len(xs), np.nan)
        i, j = self.tree.query(points(xs, ys), predicate='intersects')
        for k, d in zip(map(int, i), map(int, j), strict=True):
            z = self.profiles[d].at(self.lines[d].project(ShapelyPoint(float(xs[k]), float(ys[k]))))
            out[k] = z if np.isnan(out[k]) else max(out[k], z)
        return out


def end_decks(decks: Sequence[tuple[RoadEdge, Profile]], ground_nodes: set[int]) -> EndDecks:
    """The parts of the road bridge decks within DECK_END_TIE m of an end that meets a ground road. An OSM
    bridge begins a few metres before the ground-level track that crosses the road at grade (Gieres, line B):
    the deck end stood 1.2 m over the track, and the tram caught it, rolled and dropped off it. A track
    crossing such a part is tied to its height like to a road; a deck farther than TIE_CROSSING_STEP above
    the track passes over it."""
    lines: list[LineString] = []
    profiles: list[Profile] = []
    areas: list[BaseGeometry] = []
    for e, p in decks:
        line = LineString(e.coords)
        for node, start, end in ((e.a, 0.0, DECK_END_TIE), (e.b, line.length - DECK_END_TIE, line.length)):
            if node in ground_nodes:
                lines.append(line)
                profiles.append(p)
                areas.append(substring(line, max(start, 0.0), min(end, line.length)).buffer(e.width / 2))
    return EndDecks(lines, profiles, STRtree(areas))


def track_profiles(
    edges: Sequence[RoadEdge],
    terrain: TerrainGrid,
    roads: RoadHeights,
    on_roads: BaseGeometry,
    fixed: dict[int, float] | None = None,
    beside: BaseGeometry | None = None,
    untied: dict[int, float] | None = None,
    end_decks: EndDecks | None = None,
) -> list[Profile]:
    """Heights along the tracks: natural profiles, double tracks at a common height, tied at the switches
    and to the `fixed` node heights (the ends of the bridge decks), then to the roads they run on (`on_roads`:
    the carriageway and the flat sidewalk beside it) or along (`beside`: within BESIDE_GAP m of the
    carriageway, away from the deck ends), the two tracks of a double track alike; tied to no road within
    `untied` m of a node (raised_deck_ends); at the height of the `end_decks` over them."""
    natural, nodes = track_nodes(edges, terrain)
    lifts = {n: ((fixed or {}).get(n, nodes[n]) - nodes[n], reach) for n, reach in (untied or {}).items()}
    nodes |= {n: z for n, z in (fixed or {}).items() if n not in lifts}
    deck_ends = end_points(edges, set(fixed or {}))
    before: list[Profile] = []
    out: list[Profile] = []
    held: list[BoolArray] = []
    for e, p in zip(edges, natural, strict=True):
        t = p.s / p.s[-1] if p.s[-1] > 0 else np.zeros_like(p.s)
        za, zb = nodes.get(e.a, float(p.z[0])), nodes.get(e.b, float(p.z[-1]))
        unlifted = Profile(p.s, p.z + (za - p.z[0]) * (1 - t) + (zb - p.z[-1]) * t)
        before.append(unlifted)
        tied = Profile(p.s, unlifted.z + lifted(e, p.s, lifts))
        line = LineString(e.coords)
        xs, ys = coordinates(interpolate(line, p.s))
        on_road = distances(on_roads, points(xs, ys)) <= 0
        along = np.zeros_like(on_road)
        if beside is not None:
            along = (distances(beside, points(xs, ys)) <= 0) & ~on_road & ~near_points(xs, ys, deck_ends)
        near = on_road | along
        road = np.zeros_like(p.s)
        if near.any():
            road[near] = roads.heights(xs[near], ys[near])
            crossing = crosses(line, p.s[near], roads, xs[near], ys[near])
            step = np.abs(road[near] - tied.z[near])
            near[near] = np.where(
                on_road[near],
                (crossing & (step <= TIE_CROSSING_STEP)) | (step <= TIE_STEP),
                ~crossing & (step <= BESIDE_STEP),
            )
        if end_decks is not None:
            deck = end_decks.heights(xs, ys)
            on_deck = ~np.isnan(deck) & (np.abs(deck - tied.z) <= TIE_CROSSING_STEP)
            road = np.where(on_deck, deck, road)
            near |= on_deck
            on_road |= on_deck
        held.append(on_road)
        free = untied_share(e, p.s, untied or {})
        roads_tied = tied_to_roads(tied, near & (free == 1), road)
        out.append(Profile(p.s, tied.z + (roads_tied.z - tied.z) * free))
    return limited_grades(edges, shared_ties(edges, before, out, held), set(fixed or {}))


def limited_grades(edges: Sequence[RoadEdge], profiles: Sequence[Profile], held: set[int]) -> list[Profile]:
    """Profiles under TRACK_GRADE_MAX, the edges that follow on from each other at a node no other track
    reaches limited as one: a node in the middle of a climb kept its height on one track, while the other
    track of the double track, not cut there, was eased, and the two parted by 0.6 m (line C, #153). The
    `held` nodes (deck ends) keep their height."""
    out = list(profiles)
    for chain in chains(edges, held):
        parts = [profiles[k] for k in chain]
        starts = np.cumsum([0.0, *(float(p.s[-1]) for p in parts)])
        s = np.concatenate(
            [p.s[k > 0 :] + start for k, (p, start) in enumerate(zip(parts, starts, strict=False))]
        )
        z = np.concatenate([p.z[k > 0 :] for k, p in enumerate(parts)])
        whole = limit_grade(Profile(s, z), TRACK_GRADE_MAX)
        first = 0
        for k, p in zip(chain, parts, strict=True):
            out[k] = Profile(p.s, whole.z[first : first + len(p.s)])
            first += len(p.s) - 1
    return out


def chains(edges: Sequence[RoadEdge], cuts: set[int]) -> list[list[int]]:
    """The edges in runs that follow on from each other, start to end, at nodes where only two edges meet,
    `cuts` excepted."""
    degree = Counter(n for e in edges for n in (e.a, e.b))
    starting = {e.a: k for k, e in enumerate(edges)}
    following = {
        k: starting[e.b]
        for k, e in enumerate(edges)
        if degree[e.b] == 2 and e.b not in cuts and starting.get(e.b, k) != k
    }
    out: list[list[int]] = []
    seen: set[int] = set()
    # the edges that follow none first; those left form closed loops, cut anywhere
    followed = set(following.values())
    for first in sorted(range(len(edges)), key=lambda k: k in followed):
        if first in seen:
            continue
        chain = [first]
        seen.add(first)
        while following.get(chain[-1], first) not in seen:
            chain.append(following[chain[-1]])
            seen.add(chain[-1])
        out.append(chain)
    return out


def crosses(line: LineString, s: FloatArray, roads: RoadHeights, xs: FloatArray, ys: FloatArray) -> BoolArray:
    """Samples (`s` along `line`, at xs, ys) where the track crosses its road at over about 30 degrees."""
    rx, ry = roads.directions(xs, ys)
    ax, ay = coordinates(interpolate(line, np.maximum(s - 1.0, 0.0)))
    bx, by = coordinates(interpolate(line, s + 1.0))
    norm = np.maximum(np.hypot(bx - ax, by - ay), 1e-9)
    return np.asarray(np.abs(rx * (bx - ax) / norm + ry * (by - ay) / norm) < TIE_CROSSING)


def lifted(e: RoadEdge, s: FloatArray, lifts: dict[int, tuple[float, float]]) -> FloatArray:
    """Rise of the track towards an end node lifted with its bridge deck (`lifts`: height, distance of the
    road crossing that lifted it): the whole height at the node, nothing 2 TIE_LENGTH beyond the
    crossing, so that it and the ease of the road tie (over TIE_LENGTH) stay together under the steepest
    grade. It is part of the change the two tracks of a double track share (shared_ties): left out, a
    road tie took it back from the other track, which had not risen, and that one sank 0.3 to 0.4 m
    along 100 m."""
    rise = np.zeros_like(s)
    for node, d in ((e.a, s), (e.b, s[-1] - s)):
        if node in lifts and s[-1] > 0:
            height, reach = lifts[node]
            rise += height * np.clip(1 - d / min(reach + 2 * TIE_LENGTH, float(s[-1])), 0.0, 1.0)
    return rise


def untied_share(e: RoadEdge, s: FloatArray, reach: dict[int, float]) -> FloatArray:
    """Share of the road ties kept at every sample of `e`: none at an end node with a `reach`, all of them
    beyond it, linear in between, so that the track meets the deck end at its height."""
    share = np.ones_like(s)
    for node, d in ((e.a, s), (e.b, s[-1] - s)):
        if reach.get(node, 0.0) > 0:
            share = np.minimum(share, np.clip(d / reach[node], 0.0, 1.0))
    return share


def end_points(edges: Sequence[RoadEdge], nodes: set[int]) -> FloatArray:
    """(x, y) of the given nodes of the edges, one row each."""
    ends = {e.a: e.coords[0] for e in edges if e.a in nodes} | {
        e.b: e.coords[-1] for e in edges if e.b in nodes
    }
    return np.array(list(ends.values()), dtype=np.float64).reshape(-1, 2)


def near_points(xs: FloatArray, ys: FloatArray, ends: FloatArray) -> BoolArray:
    """Samples within TIE_LENGTH m of one of the `ends` (rows of x, y): a track meets a bridge deck there."""
    if not len(ends):
        return np.zeros(len(xs), dtype=bool)
    gap = np.hypot(xs[:, None] - ends[None, :, 0], ys[:, None] - ends[None, :, 1])
    return np.asarray(gap.min(axis=1) < TIE_LENGTH)


def shared_ties(
    edges: Sequence[RoadEdge],
    before: Sequence[Profile],
    after: Sequence[Profile],
    held: Sequence[BoolArray] | None = None,
) -> list[Profile]:
    """The two tracks of a double track tied alike: where only one of them was tied to a road (the other one
    beyond reach of it), the larger change of two facing samples applies to both, so the bed stays level
    across (#166). Between two roads, one higher and one lower than the tracks, the two changes add up, so
    that the bed lies between both instead of level with one and a step below the other (#153), except where a
    track is on a road (`held` samples), which it follows."""
    if len(edges) < 2:
        return list(after)
    i, j = facing_samples(edges, list(after))
    delta = np.concatenate([a.z - b.z for a, b in zip(after, before, strict=True)])
    opposite = np.zeros(len(i), dtype=bool)
    if held is not None:
        on_road = np.concatenate(list(held))
        opposite = (delta[i] * delta[j] < 0) & ~on_road[i] & ~on_road[j]
    between = i[opposite], delta[i[opposite]] + delta[j[opposite]]
    larger = (np.abs(delta[j]) > np.abs(delta[i])) & ~opposite
    i, j = i[larger], j[larger]
    order = np.argsort(np.abs(delta[j]))
    shared = delta.copy()
    shared[i[order]] = delta[j[order]]  # the largest change of each sample is written last
    shared[between[0]] = between[1]
    out: list[Profile] = []
    start = 0
    for b in before:
        size = len(b.s)
        out.append(Profile(b.s, b.z + shared[start : start + size]))
        start += size
    return out


def bed_zone(edges: Sequence[RoadEdge]) -> BaseGeometry:
    """The flat beds of the tracks."""
    return union_all([LineString(e.coords).buffer(e.width / 2, quad_segs=2) for e in edges])


def track_ground(
    xs: FloatArray,
    ys: FloatArray,
    ground: FloatArray,
    bed: BaseGeometry,
    tracks: RoadHeights,
    keep: BoolArray,
    terrace: BoolArray | None = None,
    driven: BoolArray | None = None,
) -> FloatArray:
    """Ground of a tile (n x n vertices from its south-west corner) with the track beds: the track height on
    every triangle touching a bed, then a bank of BANK m back to `ground`. The `keep` vertices (roads,
    terraces) keep their height: a track on a road lies on the road; but a `terrace` vertex on the bed, within
    KEEP_STEP of the track height, takes it, and so does one farther above the track that no road triangle on
    the ground uses (`driven`: those that one uses): the road lies on its terrace, held by its wall, and the
    ground hidden under it tilted the bed beside it."""
    if bed.is_empty:
        return ground
    n = round(len(xs) ** 0.5)
    step = float(xs[1] - xs[0])
    flat = flat_vertices(bed, float(xs[0]), float(ys[0]), n, step)
    dist = np.where(flat, 0.0, distances(bed, points(xs, ys)))
    near = (dist < BANK) & ~keep
    if terrace is not None and (flat & terrace).any():
        # the edge of a terrace beside the track, a little lower or higher than the bed, tilted it (#153)
        close = flat & terrace
        z = tracks.heights(xs[close], ys[close])
        hidden = np.zeros_like(close) if driven is None else ~driven
        close[close] = (np.abs(ground[close] - z) <= KEEP_STEP) | (hidden[close] & (ground[close] > z))
        near |= close
    out = ground.copy()
    if near.any():
        z = tracks.heights(xs[near], ys[near])
        blend = smoothstep(dist[near] / BANK)
        out[near] = z + (ground[near] - z) * blend
    return out


def grid_height(ground: FloatArray, ox: float, oy: float, n: int, step: float, x: float, y: float) -> float:
    """Height of an n x n ground grid at (x, y), on the two triangles of each cell like the drawn mesh
    (src/hd2d/ground.js)."""
    fx, fy = (x - ox) / step, (y - oy) / step
    ci, cj = min(n - 2, max(0, int(fx // 1))), min(n - 2, max(0, int(fy // 1)))
    tx, ty = fx - ci, fy - cj
    a, b = float(ground[cj * n + ci]), float(ground[cj * n + ci + 1])
    c, d = float(ground[(cj + 1) * n + ci]), float(ground[(cj + 1) * n + ci + 1])
    return a + (b - a) * tx + (d - b) * ty if tx >= ty else a + (c - a) * ty + (d - c) * tx


def track_tilts(
    ground: FloatArray, ox: float, oy: float, n: int, step: float, axes: Sequence[LineString]
) -> list[tuple[float, float, float]]:
    """Build check: (x, y, tilt across the track in m/m) every TILT_STEP m along the track axes, inside the
    tile."""
    size = (n - 1) * step
    out: list[tuple[float, float, float]] = []
    for axis in axes:
        s = np.arange(0.0, axis.length, TILT_STEP)
        xs, ys = coordinates(interpolate(axis, s))
        ax, ay = coordinates(interpolate(axis, np.maximum(s - 1.0, 0.0)))
        bx, by = coordinates(interpolate(axis, s + 1.0))
        norm = np.maximum(np.hypot(bx - ax, by - ay), 1e-9)
        nx, ny = -(by - ay) / norm * TILT_HALF, (bx - ax) / norm * TILT_HALF
        for x, y, dx, dy in zip(xs.tolist(), ys.tolist(), nx.tolist(), ny.tolist(), strict=True):
            ends = ((x + dx, y + dy), (x - dx, y - dy))
            if not all(ox <= px <= ox + size and oy <= py <= oy + size for px, py in ends):
                continue
            left, right = (grid_height(ground, ox, oy, n, step, px, py) for px, py in ends)
            out.append((x, y, abs(left - right) / (2 * TILT_HALF)))
    return out


def report_tilts(tilts: Sequence[tuple[float, float, float]]) -> list[str]:
    """Lines of the build log: the samples tilted across a track more than TILT_MAX, the worst first."""
    steep = sorted((t for t in tilts if t[2] > TILT_MAX), key=lambda t: -t[2])
    lines = [f'voies de tram : {len(steep)} points sur {len(tilts)} penches de plus de {TILT_MAX:.0%}']
    lines += [f'    ({x:7.0f}, {y:7.0f}) {tilt:.0%}' for x, y, tilt in steep[:10]]
    return lines


# tram bridges (#155) -------------------------------------------------------------------------------------

TRAM_NODE_OFFSET = 10_000_000  # added to the node ids of the tracks: they never meet a road node
PAIR_DISTANCE = 8.0  # m: two bridge tracks closer than this (Hausdorff) share one deck (a double track)


@dataclass(frozen=True)
class TramBridges:
    """Decks of the tram bridges as bridge edges of the road graph, and for every track node at an end of a
    deck: (deck index, True at the start of the deck)."""

    edges: list[RoadEdge]
    ends: dict[int, tuple[int, bool]]


def bridge_edges(records: Sequence[Sequence[int]]) -> TramBridges:
    """The tram bridges of tracks.json (level 1) as bridge edges, their nodes offset by TRAM_NODE_OFFSET: the
    roads below them get their headroom like under a road bridge. The two tracks of a double track share one
    deck along their middle line, as wide as both beds where they lie furthest apart; every deck holds the
    poles beside its beds (POLE_ROOM)."""
    tracks = [
        RoadEdge(
            int(r[0]) + TRAM_NODE_OFFSET,
            int(r[1]) + TRAM_NODE_OFFSET,
            BED_WIDTH,
            frozenset({'bridge', 'tram'}),
            [(r[k] / 10, r[k + 1] / 10) for k in range(4, len(r), 2)],
        )
        for r in records
        if r[3] == 1
    ]
    degree = Counter(n for r in records for n in (int(r[0]) + TRAM_NODE_OFFSET, int(r[1]) + TRAM_NODE_OFFSET))
    tracks = chained(tracks, degree)
    lines = [LineString(e.coords) for e in tracks]
    used: set[int] = set()
    edges: list[RoadEdge] = []
    ends: dict[int, tuple[int, bool]] = {}
    for k, e in enumerate(tracks):
        if k in used:
            continue
        used.add(k)
        deck = len(edges)
        ends[e.a], ends[e.b] = (deck, True), (deck, False)
        partner = next(
            (
                m
                for m in range(k + 1, len(tracks))
                if m not in used and lines[k].hausdorff_distance(lines[m]) < PAIR_DISTANCE
            ),
            None,
        )
        if partner is None:
            edges.append(replace(e, width=BED_WIDTH + 2 * POLE_ROOM))
            continue
        used.add(partner)
        other, pair = lines[partner], tracks[partner]
        feet = [other.interpolate(other.project(ShapelyPoint(x, y))) for x, y in e.coords]
        middle = [((x + f.x) / 2, (y + f.y) / 2) for (x, y), f in zip(e.coords, feet, strict=True)]
        gap = float(np.max([math.hypot(x - f.x, y - f.y) for (x, y), f in zip(e.coords, feet, strict=True)]))
        start = ShapelyPoint(e.coords[0])
        a_first = start.distance(ShapelyPoint(pair.coords[0])) <= start.distance(
            ShapelyPoint(pair.coords[-1])
        )
        ends[pair.a], ends[pair.b] = (deck, a_first), (deck, not a_first)
        edges.append(RoadEdge(e.a, e.b, gap + BED_WIDTH + 2 * POLE_ROOM, e.flags, middle))
    return TramBridges(edges, ends)


def chained(tracks: Sequence[RoadEdge], degree: Counter[int]) -> list[RoadEdge]:
    """The bridge tracks, those that follow on from each other at a node no other track reaches (`degree`:
    number of track ends at every node, all levels) joined into one: OSM splits one track of a bridge and not
    the other, and the two pieces were then paired with nothing, each on its own deck at its own height
    (#317)."""
    starting = {e.a: k for k, e in enumerate(tracks)}
    following = {
        k: starting[e.b] for k, e in enumerate(tracks) if degree[e.b] == 2 and starting.get(e.b, k) != k
    }
    followed = set(following.values())
    out: list[RoadEdge] = []
    for k, e in enumerate(tracks):
        if k in followed:
            continue
        coords, last, seen = list(e.coords), k, {k}
        while last in following and following[last] not in seen:
            last = following[last]
            seen.add(last)
            coords += tracks[last].coords[1:]
        out.append(replace(e, b=tracks[last].b, coords=coords))
    return out


def poles_off_decks(poles: Iterable[Sequence[float]], decks: Sequence[RoadEdge]) -> int:
    """How many bridge poles ([x, y, heading, level] in m, level 1) stand beyond the width of every deck:
    the game puts them at ground level, in the river (#277)."""
    lines = [LineString(e.coords) for e in decks]
    return sum(
        1
        for x, y, _, level in poles
        if level == 1
        and not any(
            line.distance(ShapelyPoint(x, y)) <= e.width / 2 for line, e in zip(lines, decks, strict=True)
        )
    )


def deck_profiles(
    bridges: TramBridges, profiles: Sequence[Profile], nodes: dict[int, float]
) -> list[Profile]:
    """Deck profiles straight between the heights of the tracks at their ends (`nodes`, by track node), each
    end the mean of the tracks that reach it; an end no track reaches keeps its height in `profiles`."""
    reach: dict[tuple[int, bool], list[float]] = {}
    for node, end in bridges.ends.items():
        if node - TRAM_NODE_OFFSET in nodes:
            reach.setdefault(end, []).append(nodes[node - TRAM_NODE_OFFSET])
    out: list[Profile] = []
    for k, p in enumerate(profiles):
        za = float(np.mean(reach[(k, True)])) if (k, True) in reach else float(p.z[0])
        zb = float(np.mean(reach[(k, False)])) if (k, False) in reach else float(p.z[-1])
        t = p.s / p.s[-1] if p.s[-1] > 0 else np.zeros_like(p.s)
        out.append(Profile(p.s, za + (zb - za) * t))
    return out


def deck_ends(bridges: TramBridges, profiles: Sequence[Profile]) -> dict[int, float]:
    """Height of every track node at an end of a deck (track node ids, without the offset)."""
    return {
        node - TRAM_NODE_OFFSET: float(profiles[deck].z[0] if at_start else profiles[deck].z[-1])
        for node, (deck, at_start) in bridges.ends.items()
    }


def raised_deck_ends(
    edges: Sequence[RoadEdge],
    natural: Sequence[Profile],
    nodes: dict[int, float],
    bridges: TramBridges,
    roads: RoadHeights,
    on_roads: BaseGeometry,
) -> tuple[dict[int, float], dict[int, float]]:
    """(node heights, reach). A deck end took the natural height of its node, on the slope of a river bank
    below the quay, and the track, held at 8 % (TRACK_GRADE_MAX), passed 1.2 m under the quay road it
    crosses at grade 15 to 20 m on: every deck end rises to at least the height of every road crossed within
    TIE_LENGTH m of it by a track leaving it, minus TRACK_GRADE_MAX x the distance along the track, all the
    tracks at one deck end alike. `reach`: for every node so raised, the distance of the crossing that
    raised it; the track is tied to no road nearer to the deck end (the roads beside a bridge abutment slope
    down to the bank and would pull the track back down)."""
    floors: dict[int, tuple[float, float]] = {}
    for e, p in zip(edges, natural, strict=True):
        for node, d in ((e.a, p.s), (e.b, p.s[-1] - p.s)):
            if node + TRAM_NODE_OFFSET not in bridges.ends:
                continue
            line = LineString(e.coords)
            near = d <= TIE_LENGTH
            xs, ys = coordinates(interpolate(line, p.s[near]))
            road = roads.heights(xs, ys)
            crossed = (distances(on_roads, points(xs, ys)) <= 0) & crosses(line, p.s[near], roads, xs, ys)
            crossed &= np.abs(road - p.z[near]) <= TIE_CROSSING_STEP
            floor = road - TRACK_GRADE_MAX * d[near]
            if crossed.any():
                k = int(np.argmax(np.where(crossed, floor, -np.inf)))
                if node not in floors or floor[k] > floors[node][0]:
                    floors[node] = (float(floor[k]), float(d[near][k]))
    by_end: dict[tuple[int, bool], list[int]] = {}
    for node, end in bridges.ends.items():
        by_end.setdefault(end, []).append(node - TRAM_NODE_OFFSET)
    heights = dict(nodes)
    reach: dict[int, float] = {}
    for group in by_end.values():
        found = [floors[n] for n in group if n in floors]
        if not found:
            continue
        floor, distance = max(found)
        if all(nodes.get(n, -np.inf) >= floor for n in group):
            continue
        for n in group:
            heights[n] = max(nodes.get(n, floor), floor)
            reach[n] = floors[n][1] if n in floors else distance
    return heights, reach


def raised_roads(
    roads: Sequence[RoadEdge],
    profiles: Sequence[Profile],
    beds: Sequence[RoadEdge],
    bed_profiles: Sequence[Profile],
    reach: dict[int, float],
) -> list[Profile]:
    """Profiles of the roads, those crossing a track between a raised deck end and the crossing that raised it
    (`reach`, see raised_deck_ends) raised to the track: a street climbing the river bank there passed 1 m
    under the track, and the trams fell to it. From the crossing the road network goes down at
    TRACK_GRADE_MAX at most until it meets its own heights; the rise of a bridge end fades along its deck."""
    crossings = raised_crossings(roads, profiles, beds, bed_profiles, reach)
    by_node: dict[int, list[int]] = {}
    for k, e in enumerate(roads):
        for node in (e.a, e.b):
            by_node.setdefault(node, []).append(k)
    # highest first: a junction takes the highest crossing that reaches it
    floors: dict[int, float] = {}
    queue: list[tuple[float, int]] = []

    def raise_node(k: int, node: int, z: float) -> None:
        own = float(profiles[k].z[0 if roads[k].a == node else -1])
        if z > max(own, floors.get(node, -np.inf)):
            floors[node] = z
            heapq.heappush(queue, (-z, node))

    for k, s, z in crossings:
        raise_node(k, roads[k].a, z - TRACK_GRADE_MAX * s)
        raise_node(k, roads[k].b, z - TRACK_GRADE_MAX * (float(profiles[k].s[-1]) - s))
    while queue:
        top, node = heapq.heappop(queue)
        if -top < floors[node]:
            continue
        for k in by_node[node]:
            other = roads[k].b if roads[k].a == node else roads[k].a
            raise_node(k, other, -top - TRACK_GRADE_MAX * float(profiles[k].s[-1]))
    out = list(profiles)
    for k in {k for node in floors for k in by_node[node]} | {k for k, _, _ in crossings}:
        p, length = profiles[k], float(profiles[k].s[-1])
        za, zb = floors.get(roads[k].a, -np.inf), floors.get(roads[k].b, -np.inf)
        if roads[k].level == 'ground':
            z = np.maximum(p.z, np.maximum(za - TRACK_GRADE_MAX * p.s, zb - TRACK_GRADE_MAX * (length - p.s)))
            for _, s, top in (c for c in crossings if c[0] == k):
                z = np.maximum(z, top - TRACK_GRADE_MAX * np.abs(p.s - s))
        else:
            t = p.s / length if length > 0 else np.zeros_like(p.s)
            rise_a, rise_b = max(0.0, za - float(p.z[0])), max(0.0, zb - float(p.z[-1]))
            z = p.z + rise_a * (1 - t) + rise_b * t
        out[k] = Profile(p.s, z)
    return straight_climbs(roads, out, floors, by_node)


def straight_climbs(
    roads: Sequence[RoadEdge],
    profiles: Sequence[Profile],
    raised: Iterable[int],
    by_node: dict[int, list[int]],
) -> list[Profile]:
    """Profiles whose streets climb straight from a raised junction to the next one, when it is higher and at
    most 2 TIE_LENGTH away: the slip road beside a raised street, leaving the same bridge end, went on from
    the bank below, 1 m under it where the two carriageways overlap."""
    out = list(profiles)
    for node in (n for n in raised if len(by_node[n]) > 2):
        for first in by_node[node]:
            chain, at, length = [first], node, 0.0
            while True:
                e = roads[chain[-1]]
                at = e.b if e.a == at else e.a
                length += float(profiles[chain[-1]].s[-1])
                onward = [k for k in by_node[at] if k != chain[-1]]
                if len(onward) != 1 or length > 2 * TIE_LENGTH or onward[0] in chain:
                    break
                chain.append(onward[0])
            start = out[first].z[0 if roads[first].a == node else -1]
            end = out[chain[-1]].z[-1 if roads[chain[-1]].b == at else 0]
            if length > 2 * TIE_LENGTH or end <= start:
                continue
            at, done = node, 0.0
            for k in chain:
                p, forward = out[k], roads[k].a == at
                along = done + (p.s if forward else p.s[-1] - p.s)
                out[k] = Profile(p.s, np.maximum(p.z, start + (end - start) * along / length))
                at, done = (roads[k].b if forward else roads[k].a), done + float(p.s[-1])
    return out


def raised_crossings(
    roads: Sequence[RoadEdge],
    profiles: Sequence[Profile],
    beds: Sequence[RoadEdge],
    bed_profiles: Sequence[Profile],
    reach: dict[int, float],
) -> list[tuple[int, float, float]]:
    """(road, distance along it, track height) of every crossing at grade of a ground-level road lower than
    a track, within `reach` of a raised deck end along the track."""
    ground = [k for k, e in enumerate(roads) if e.level == 'ground']
    lines = [LineString(roads[k].coords) for k in ground]
    tree = STRtree(lines)
    found: list[tuple[int, float, float]] = []
    for e, p in zip(beds, bed_profiles, strict=True):
        track = LineString(e.coords)
        for node, start in ((e.a, True), (e.b, False)):
            distance = min(reach.get(node, 0.0), track.length)
            if distance <= 0:
                continue
            first = 0.0 if start else track.length - distance
            part = substring(track, first, first + distance)
            if not isinstance(part, LineString):
                continue
            hits: list[int] = [int(v) for v in tree.query(part, predicate='intersects')]
            for n in hits:
                for point in points_of(part.intersection(lines[n])):
                    s, z = lines[n].project(point), p.at(track.project(point))
                    if 0 < z - profiles[ground[n]].at(s) <= TIE_CROSSING_STEP:
                        found.append((ground[n], s, z))
    return found
