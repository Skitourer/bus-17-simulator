"""Streets v2 geometry (ADR 0003): road height profiles, carriageway polygons, terrain shaped by the roads.

Pure functions on in-memory data (no network, no files). Coordinates in metres, local frame (x east, y north).
"""

import math
from collections import defaultdict
from collections.abc import Sequence
from dataclasses import dataclass
from typing import Any

import numpy as np
import numpy.typing as npt
import shapely
from geo import Point, gauss_smooth
from roads import LANE_WIDTH  # the carriageway width was lanes x LANE_WIDTH
from shapely import (
    LineString,
    MultiLineString,
    MultiPolygon,
    Polygon,
    STRtree,
    box,
    prepare,
)
from shapely.geometry.base import BaseGeometry
from shapely.geometry.polygon import orient
from shapely.ops import substring
from shapes import (
    BoolArray,
    FloatArray,
    GeometryArray,
    IntArray,
    clip,
    contains,
    coordinates,
    distances,
    interpolate,
    intersections,
    intersects,
    locate,
    pair_distances,
    points,
    polygon_parts,
    polygons,
)

PROFILE_STEP = 5.0  # m between height samples along a road
PROFILE_SMOOTH = 2.0  # gaussian sigma in samples (10 m): removes the 40 m terrain grid facets
SIDEWALK = 2.5  # m of flat ground kept beside the carriageway (future sidewalks)
MIN_PIECE_AREA = 0.05  # m², smallest carriageway or sidewalk piece kept in a ground triangle
BANK = 8.0  # m over which the ground blends from the road height back to the natural terrain
# two one-way carriageways of the same road (#92): at most this gap between their edges (central reserve,
# tram tracks), heading the same way or opposite within about 37 degrees
DUAL_MEDIAN = 8.0  # m
DUAL_PARALLEL = 0.8  # cosine of the angle between the two carriageways
# m from each end of a carriageway over which the final pairing eases in: the ends keep the height of their
# nodes, where the junctions and the bridge ends tie them
PAIR_TAPER = 30.0
PAIR_PASSES = 2
# at a junction the road of the higher class keeps its surface and the others start on it (#92), then ease
# into their own profile over this length
APPROACH = 15.0  # m
CLASS_RANK = {'service': 0, 'busway': 1, 'minor': 1, 'secondary': 2, 'primary': 3}
STRAIGHT_ON = (
    0.85  # cosine: a road leaving a node within about 30 degrees of straight on carries on through it
)
BEYOND_END = 1.0  # m past the end of a road where a point no longer lies beside it
# hairpins (#150): the road turns by more than about 115 degrees between 20 m before and 20 m after a place
# (a street corner turns by 90 degrees; a hairpin of 15 m radius by about 150 degrees)
HAIRPIN_TURN = 2.0  # rad
HAIRPIN_REACH = 20.0  # m
# m before and after a hairpin over which the road takes back the climb of the level bend: at 10 % over a
# 30 m bend, 1.5 m over 40 m, about 4 % more on the approaches (mountain roads climb up to 12 to 15 %)
HAIRPIN_EASE = 40.0
# steepest grade of a road profile (#150): the mountain roads around Grenoble climb by 10 to 12 %, up to
# 15 % in places; steeper stretches of a natural profile come from the terrain grid cutting across the
# hillside where the road winds along it (the legs of a hairpin climbed by 50 % and more)
GRADE_MAX = 0.15  # m/m


@dataclass(frozen=True)
class RoadEdge:
    """A road piece of roads.json in metres."""

    a: int
    b: int
    width: float
    flags: frozenset[str]
    coords: list[Point]
    cls: str = 'minor'
    # ends where another edge carries on straight from it, when known from a longer road this edge is a part
    # of (terraces, #108); else counted from the graph (straight_ends)
    through: int | None = None
    # held by walls on its whole length and without sidewalks (tools/levels.py)
    walled: bool = False

    @property
    def level(self) -> str:
        """'bridge', 'tunnel' or 'ground'."""
        if 'bridge' in self.flags:
            return 'bridge'
        if 'tunnel' in self.flags:
            return 'tunnel'
        return 'ground'


def load_edges(data: dict[str, Any]) -> list[RoadEdge]:
    """Edges of a roads.json document (see build_roads.py), converted to metres."""
    flags_table: list[str] = data['flags']
    classes: list[str] = data['classes']
    edges: list[RoadEdge] = []
    for rec in data['edges']:
        a, b, cls, width_dm, _layer, mask, *flat = (int(v) for v in rec)
        flags = frozenset(str(f) for i, f in enumerate(flags_table) if mask & (1 << i))
        coords = [(flat[i] / 10, flat[i + 1] / 10) for i in range(0, len(flat), 2)]
        edges.append(RoadEdge(a, b, width_dm / 10, flags, coords, classes[cls]))
    return edges


class TerrainGrid:
    """Bilinear interpolation of a terrain.json grid (decimetres), vectorised."""

    def __init__(self, x0: float, y0: float, nx: int, ny: int, step: float, dm: Sequence[int]) -> None:
        self.x0, self.y0, self.nx, self.ny, self.step = x0, y0, nx, ny, step
        self.z = np.asarray(dm, dtype=np.float64).reshape(ny, nx) / 10

    def heights(self, xs: FloatArray, ys: FloatArray) -> FloatArray:
        fx = (xs - self.x0) / self.step
        fy = (ys - self.y0) / self.step
        i = np.clip(np.floor(fx).astype(np.int64), 0, self.nx - 2)
        j = np.clip(np.floor(fy).astype(np.int64), 0, self.ny - 2)
        tx = np.clip(fx - i, 0, 1)
        ty = np.clip(fy - j, 0, 1)
        z = self.z
        a = z[j, i] * (1 - tx) + z[j, i + 1] * tx
        b = z[j + 1, i] * (1 - tx) + z[j + 1, i + 1] * tx
        result: FloatArray = a * (1 - ty) + b * ty
        return result


@dataclass
class Profile:
    """Road height along an edge: z(s) by linear interpolation of samples at distances s."""

    s: FloatArray
    z: FloatArray

    def at(self, s: float) -> float:
        return float(np.interp(s, self.s, self.z))


def sample_positions(length: float, step: float) -> FloatArray:
    """Distances 0, step, 2 step, ..., length (always including both ends)."""
    n = max(1, math.ceil(length / step))
    return np.linspace(0.0, length, n + 1)


def natural_profiles(edges: Sequence[RoadEdge], terrain: TerrainGrid) -> list[Profile]:
    """Smoothed natural terrain height along every edge."""
    profiles: list[Profile] = []
    for e in edges:
        line = LineString(e.coords)
        s = sample_positions(line.length, PROFILE_STEP)
        z = terrain.heights(*coordinates(interpolate(line, s)))
        profiles.append(Profile(s, np.asarray(gauss_smooth(z.tolist(), PROFILE_SMOOTH))))
    return profiles


def node_heights(edges: Sequence[RoadEdge], profiles: Sequence[Profile]) -> dict[int, float]:
    """Height of each graph node: mean of the profile ends of its non-tunnel edges."""
    ends: defaultdict[int, list[float]] = defaultdict(list)
    for e, p in zip(edges, profiles, strict=True):
        if e.level != 'tunnel':
            ends[e.a].append(float(p.z[0]))
            ends[e.b].append(float(p.z[-1]))
    return {n: sum(v) / len(v) for n, v in ends.items()}


def tunnel_node_heights(
    edges: Sequence[RoadEdge], profiles: Sequence[Profile], fixed: dict[int, float]
) -> dict[int, float]:
    """Height of every node inside the tunnels (#175): the tunnel floor runs straight from mouth to mouth
    under the hill, whatever the ground above it. A node without a known height (`fixed`: the nodes of the
    open roads) takes the mean of its neighbours along the tunnels weighted by 1 / length: along a chain of
    tunnel edges the heights then change at a steady grade between the two mouths. A group of tunnel edges
    that reaches no known node keeps the natural heights of its ends."""
    links: defaultdict[int, list[tuple[int, float]]] = defaultdict(list)
    natural: defaultdict[int, list[float]] = defaultdict(list)
    for e, p in zip(edges, profiles, strict=True):
        if e.level != 'tunnel' or e.a == e.b:
            continue
        weight = 1.0 / max(float(p.s[-1]), 1.0)
        links[e.a].append((e.b, weight))
        links[e.b].append((e.a, weight))
        natural[e.a].append(float(p.z[0]))
        natural[e.b].append(float(p.z[-1]))
    free = sorted(n for n in links if n not in fixed)
    if not free:
        return {}
    number = {n: k for k, n in enumerate(free)}
    matrix = np.zeros((len(free), len(free)))
    known = np.zeros(len(free))
    for n in free:
        row = number[n]
        for m, weight in links[n]:
            matrix[row, row] += weight
            if m in number:
                matrix[row, number[m]] -= weight
            else:
                known[row] += weight * fixed[m]
    reached = reaches_known(free, links, fixed)
    for n in free:
        if not reached[n]:
            # no mouth: the node keeps its natural height
            row = number[n]
            matrix[row, :] = 0.0
            matrix[row, row] = 1.0
            known[row] = sum(natural[n]) / len(natural[n])
    solved = np.linalg.solve(matrix, known)
    return {n: float(solved[number[n]]) for n in free}


def reaches_known(
    free: Sequence[int], links: dict[int, list[tuple[int, float]]], fixed: dict[int, float]
) -> dict[int, bool]:
    """Whether each free node is linked through the tunnels to a node of known height."""
    reached = {n: False for n in free}
    stack = [n for n in free if any(m in fixed for m, _ in links[n])]
    for n in stack:
        reached[n] = True
    while stack:
        n = stack.pop()
        for m, _ in links[n]:
            if m in reached and not reached[m]:
                reached[m] = True
                stack.append(m)
    return reached


def sample_frames(
    edges: Sequence[RoadEdge], profiles: Sequence[Profile]
) -> tuple[FloatArray, FloatArray, FloatArray, FloatArray]:
    """Position (x, y) and unit direction (tx, ty) of every profile sample, edge after edge."""
    xs: list[FloatArray] = []
    ys: list[FloatArray] = []
    txs: list[FloatArray] = []
    tys: list[FloatArray] = []
    for e, p in zip(edges, profiles, strict=True):
        line = LineString(e.coords)
        x, y = coordinates(interpolate(line, p.s))
        ax, ay = coordinates(interpolate(line, np.maximum(p.s - 1.0, 0.0)))
        bx, by = coordinates(interpolate(line, p.s + 1.0))
        norm = np.maximum(np.hypot(bx - ax, by - ay), 1e-9)
        xs.append(x)
        ys.append(y)
        txs.append((bx - ax) / norm)
        tys.append((by - ay) / norm)
    return np.concatenate(xs), np.concatenate(ys), np.concatenate(txs), np.concatenate(tys)


def dual_carriageways(edges: Sequence[RoadEdge], profiles: Sequence[Profile]) -> list[Profile]:
    """Profiles where the two one-way carriageways of a road run side by side (#92) take the mean height of
    both, facing sample by facing sample: each was the natural ground under its own centre line, so on a side
    slope the ground triangles between them were tilted across the road. The correction is smoothed along
    each edge so that the road eases into it."""
    kept = [k for k, e in enumerate(edges) if e.level == 'ground' and 'oneway' in e.flags]
    out = list(profiles)
    if len(kept) < 2:
        return out
    i, j = facing_samples([edges[k] for k in kept], [profiles[k] for k in kept])
    z = np.concatenate([profiles[k].z for k in kept])
    total = np.bincount(i, weights=z[j], minlength=len(z))
    count = np.bincount(i, minlength=len(z))
    correction = np.where(count > 0, (total / np.maximum(count, 1) - z) / 2, 0.0)
    start = 0
    for k in kept:
        size = len(profiles[k].s)
        smooth = np.asarray(gauss_smooth(correction[start : start + size].tolist(), PROFILE_SMOOTH))
        out[k] = Profile(profiles[k].s, profiles[k].z + smooth)
        start += size
    return out


def paired_carriageways(edges: Sequence[RoadEdge], profiles: Sequence[Profile]) -> list[Profile]:
    """Profiles where the two carriageways of a road, made level with each other on the natural ground
    (dual_carriageways), take their mean height again after the node ties and the grade limits, which shift
    each carriageway on its own (#150: 0.3 to 0.5 m apart along the A41 at Venon, a step across the median).
    The correction eases in over PAIR_TAPER from each end, so the nodes keep their heights."""
    kept = [k for k, e in enumerate(edges) if e.level == 'ground' and 'oneway' in e.flags]
    out = list(profiles)
    if len(kept) < 2:
        return out
    i, j = facing_samples([edges[k] for k in kept], [profiles[k] for k in kept])
    z = np.concatenate([profiles[k].z for k in kept])
    total = np.bincount(i, weights=z[j], minlength=len(z))
    count = np.bincount(i, minlength=len(z))
    correction = np.where(count > 0, (total / np.maximum(count, 1) - z) / 2, 0.0)
    start = 0
    for k in kept:
        s = profiles[k].s
        size = len(s)
        smooth = np.asarray(gauss_smooth(correction[start : start + size].tolist(), PROFILE_SMOOTH))
        taper = np.clip(np.minimum(s, s[-1] - s) / PAIR_TAPER, 0.0, 1.0)
        if np.any(smooth):
            out[k] = Profile(s, profiles[k].z + smooth * taper)
        start += size
    return out


def facing_samples(edges: Sequence[RoadEdge], profiles: Sequence[Profile]) -> tuple[IntArray, IntArray]:
    """Pairs (i, j) of profile samples, numbered across the edges in order, that face each other on two
    parallel edges side by side (the two carriageways of a road, the two tracks of a double track)."""
    xs, ys, tx, ty = sample_frames(edges, profiles)
    owner = np.concatenate([np.full(len(p.s), n) for n, p in enumerate(profiles)])
    half = np.array([e.width / 2 for e in edges])[owner]
    tree = STRtree(points(xs, ys))
    reach = 2 * float(half.max()) + DUAL_MEDIAN
    i, j = tree.query(points(xs, ys), predicate='dwithin', distance=reach)
    dx, dy = xs[j] - xs[i], ys[j] - ys[i]
    facing = (
        (owner[i] != owner[j])
        & (np.abs(dx * tx[i] + dy * ty[i]) <= PROFILE_STEP / 2)
        & (np.abs(dx * -ty[i] + dy * tx[i]) <= half[i] + half[j] + DUAL_MEDIAN)
        & (np.abs(tx[i] * tx[j] + ty[i] * ty[j]) >= DUAL_PARALLEL)
    )
    return i[facing], j[facing]


def turn_samples(line: LineString, s: FloatArray) -> BoolArray:
    """Profile samples in a hairpin: the direction of the road HAIRPIN_REACH m after them differs from its
    direction HAIRPIN_REACH m before by more than HAIRPIN_TURN."""
    if line.length < 2 * HAIRPIN_REACH:
        return np.zeros(len(s), dtype=bool)

    def heading(at: FloatArray) -> FloatArray:
        ax, ay = coordinates(interpolate(line, np.clip(at - 1.0, 0.0, line.length)))
        bx, by = coordinates(interpolate(line, np.clip(at + 1.0, 0.0, line.length)))
        return np.arctan2(by - ay, bx - ax)

    before, after = heading(s - HAIRPIN_REACH), heading(s + HAIRPIN_REACH)
    turn = np.abs(np.angle(np.exp(1j * (after - before))))
    inside = (s >= HAIRPIN_REACH) & (s <= line.length - HAIRPIN_REACH)
    result: BoolArray = (turn > HAIRPIN_TURN) & inside
    return result


def level_hairpins(p: Profile, turns: BoolArray) -> Profile:
    """A profile level through its hairpins (#150): on a hillside the two sides of a tight bend lie at the
    heights of different parts of the climb, so the ground under the bend tilted across the road. The height
    of the middle of each bend holds over it; the climb it loses is taken back over HAIRPIN_EASE m before and
    after, inside the edge (its ends keep their height)."""
    if not turns.any():
        return p
    z = p.z.copy()
    for start, end in runs_of_true(turns):
        s0, s1 = float(p.s[start]), float(p.s[end])
        middle = float(np.interp((s0 + s1) / 2, p.s, p.z))
        inside = (p.s >= s0) & (p.s <= s1)
        z[inside] = middle
        for edge_s, sign in ((s0, -1.0), (s1, 1.0)):
            room = edge_s if sign < 0 else float(p.s[-1]) - edge_s
            ease = min(HAIRPIN_EASE, room)
            if ease <= 0:
                continue
            gap = middle - float(np.interp(edge_s, p.s, p.z))
            away = (p.s - edge_s) * sign
            near = (away > 0) & (away < ease)
            z[near] += gap * (1 - away[near] / ease)
    return Profile(p.s, z)


def limit_grade(p: Profile, grade: float) -> Profile:
    """The profile closest to `p` that climbs or falls by at most `grade` (or the mean grade of the edge
    when it is steeper), with the same end heights: the mean of the highest and lowest profiles under that
    grade that stay below and above `p`, kept between the grade lines from both ends."""
    if len(p.s) < 2:
        return p
    z, s = p.z, p.s
    length = float(s[-1])
    za, zb = float(z[0]), float(z[-1])
    g = max(grade, abs(zb - za) / length) if length > 0 else grade
    gaps = np.diff(s) * g
    below, above = z.copy(), z.copy()
    for k in range(1, len(z)):
        below[k] = min(below[k], below[k - 1] + gaps[k - 1])
        above[k] = max(above[k], above[k - 1] - gaps[k - 1])
    for k in range(len(z) - 2, -1, -1):
        below[k] = min(below[k], below[k + 1] + gaps[k])
        above[k] = max(above[k], above[k + 1] - gaps[k])
    low = np.maximum(za - g * s, zb - g * (length - s))
    high = np.minimum(za + g * s, zb + g * (length - s))
    return Profile(s, np.clip((below + above) / 2, low, high))


def runs_of_true(flags: BoolArray) -> list[tuple[int, int]]:
    """(first, last) indices of every run of True values."""
    out: list[tuple[int, int]] = []
    start: int | None = None
    for k, flag in enumerate(flags.tolist()):
        if flag and start is None:
            start = k
        if not flag and start is not None:
            out.append((start, k - 1))
            start = None
    if start is not None:
        out.append((start, len(flags) - 1))
    return out


def road_profiles(edges: Sequence[RoadEdge], terrain: TerrainGrid) -> list[Profile]:
    """Road heights: natural profiles, dual carriageways at a common height, tied to shared node heights,
    level through the hairpins and no steeper than GRADE_MAX; bridges and tunnels straight between their
    ends."""
    natural = dual_carriageways(edges, natural_profiles(edges, terrain))
    nodes = node_heights(edges, natural)
    nodes |= tunnel_node_heights(edges, natural, nodes)
    out: list[Profile] = []
    for e, p in zip(edges, natural, strict=True):
        za = nodes.get(e.a, float(p.z[0]))
        zb = nodes.get(e.b, float(p.z[-1]))
        t = p.s / p.s[-1] if p.s[-1] > 0 else np.zeros_like(p.s)
        straight = za + (zb - za) * t
        tied = p.z + (za - p.z[0]) * (1 - t) + (zb - p.z[-1]) * t
        # a tunnel floor runs straight under the hill (#175): the natural profile climbed over it
        if e.level in ('bridge', 'tunnel'):
            out.append(Profile(p.s, straight))
        else:
            level = level_hairpins(Profile(p.s, tied), turn_samples(LineString(e.coords), p.s))
            out.append(limit_grade(level, GRADE_MAX))
    paired = junction_approaches(edges, out)
    # the facing samples of a carriageway may lie on several edges of the other one: twice comes close
    for _ in range(PAIR_PASSES):
        paired = paired_carriageways(edges, paired)
    return paired


def carriageway(edges: Sequence[RoadEdge]) -> Polygon | MultiPolygon:
    """Union of the ground-level road surfaces (round ends close junctions and roundabouts), with the hard
    shoulders of the expressways."""
    shapes = [LineString(e.coords).buffer(e.width / 2, quad_segs=4) for e in edges if e.level == 'ground']
    shapes += [hard_shoulder(e) for e in edges if e.level == 'ground' and has_shoulder(e)]
    union = shapely.union_all(shapes)
    if not isinstance(union, Polygon | MultiPolygon):
        raise ValueError(f'unexpected carriageway geometry: {union.geom_type}')
    return union


def straight_ends(edges: Sequence[RoadEdge]) -> list[int]:
    """Number of ends (0 to 2) of every edge where another edge carries on straight from it."""
    leaving: defaultdict[int, list[tuple[int, float, float]]] = defaultdict(list)
    for k, e in enumerate(edges):
        for node, (x0, y0), (x1, y1) in ((e.a, e.coords[0], e.coords[1]), (e.b, e.coords[-1], e.coords[-2])):
            norm = max(math.hypot(x1 - x0, y1 - y0), 1e-9)
            leaving[node].append((k, (x1 - x0) / norm, (y1 - y0) / norm))
    count = [0] * len(edges)
    for out in leaving.values():
        for k, dx, dy in out:
            if any(m != k and dx * ex + dy * ey <= -STRAIGHT_ON for m, ex, ey in out):
                count[k] += 1
    return count


class RoadChooser:
    """The ground-level edge that gives its height to a point: among the edges whose carriageway and
    sidewalk hold the point, the one of the highest rank (the nearest of them on a tie), so that a side
    street meets a main road on the main road's surface (#92); elsewhere the nearest edge. Rank: class,
    then roads that carry on straight through their junctions, then width."""

    def __init__(self, edges: Sequence[RoadEdge]) -> None:
        self.indices = [k for k, e in enumerate(edges) if e.level == 'ground']
        self.lines = [LineString(edges[k].coords) for k in self.indices]
        self.line_array = np.asarray(self.lines, dtype=object)
        self.tree = STRtree(self.lines)
        self.reach = np.array([edges[k].width / 2 + SIDEWALK for k in self.indices])
        ground = [edges[k] for k in self.indices]
        through = [
            t if e.through is None else e.through for e, t in zip(ground, straight_ends(ground), strict=True)
        ]
        self.rank = np.array(
            [
                CLASS_RANK.get(e.cls, 1) * 1000 + t * 100 + round(e.width * 2)
                for e, t in zip(ground, through, strict=True)
            ]
        )
        self.length = np.array([line.length for line in self.lines])

    def choose(self, pts: GeometryArray) -> tuple[npt.NDArray[np.int64], FloatArray]:
        """Chosen edge (index among the ground-level edges) and distance along it for every point."""
        chosen = np.asarray(self.tree.query_nearest(pts, all_matches=False)[1], dtype=np.int64)
        if len(self.lines) and len(pts):
            i, j = self.tree.query(pts, predicate='dwithin', distance=float(self.reach.max()))
            lines = self.line_array[j]
            beside = pair_distances(lines, pts[i]) <= self.reach[j]
            beside &= self.beyond_end(lines, j, pts[i]) < BEYOND_END
            i, j = i[beside], j[beside]
            if not len(i):
                return chosen, locate(self.line_array[chosen], pts)
            distance = pair_distances(self.line_array[j], pts[i])
            # best last: highest class, then nearest
            order = np.lexsort((-distance, self.rank[j], i))
            last = np.r_[i[order][1:] != i[order][:-1], True]
            chosen[i[order][last]] = j[order][last]
        return chosen, locate(self.line_array[chosen], pts)

    def beyond_end(self, lines: GeometryArray, j: npt.NDArray[np.int64], pts: GeometryArray) -> FloatArray:
        """How far each point lies past the end of its line, along the line (0 beside it): a road that
        carries on from another one is not beside it."""
        s = locate(lines, pts)
        at_start = s <= 1e-6
        at_end = s >= self.length[j] - 1e-6
        px, py = coordinates(pts)
        ex, ey = coordinates(interpolate(lines, s))
        ix, iy = coordinates(interpolate(lines, np.where(at_start, 1.0, s - 1.0)))
        dx, dy = np.where(at_start, ix - ex, ex - ix), np.where(at_start, iy - ey, ey - iy)
        norm = np.maximum(np.hypot(dx, dy), 1e-9)
        past = ((px - ex) * dx + (py - ey) * dy) / norm
        result: FloatArray = np.where(at_start, -past, np.where(at_end, past, 0.0))
        return result


def junction_approaches(edges: Sequence[RoadEdge], profiles: Sequence[Profile]) -> list[Profile]:
    """Profiles where a road enters the carriageway of a road of a higher class: there it takes the height
    of that road, then eases back into its own profile over APPROACH metres (#92). Without it, the corner of a
    junction on a slope was tilted between the two profiles."""
    chooser = RoadChooser(edges)
    out = list(profiles)
    for n, k in enumerate(chooser.indices):
        p = profiles[k]
        x, y = coordinates(interpolate(chooser.lines[n], p.s))
        chosen, along = chooser.choose(points(x, y))
        inside = np.flatnonzero((chosen != n) & (chooser.rank[chosen] > chooser.rank[n]))
        if not len(inside):
            continue
        target = np.array(
            [
                profiles[chooser.indices[int(c)]].at(float(a))
                for c, a in zip(chosen[inside].tolist(), along[inside].tolist(), strict=True)
            ],
            dtype=np.float64,
        )
        gap = np.abs(p.s[:, None] - p.s[inside][None, :])
        weight = np.clip(1 - gap / APPROACH, 0.0, 1.0)
        nearest = np.argmax(weight, axis=1)
        correction = (target - p.z[inside])[nearest] * weight[np.arange(len(p.s)), nearest]
        out[k] = Profile(p.s, p.z + correction)
    return out


class RoadHeights:
    """Road height at any point: height of the edge chosen by RoadChooser at the projected distance."""

    def __init__(self, edges: Sequence[RoadEdge], profiles: Sequence[Profile]) -> None:
        self.chooser = RoadChooser(edges)
        self.lines = self.chooser.lines
        self.profiles = [profiles[k] for k in self.chooser.indices]
        self.tree = self.chooser.tree
        self.line_array = self.chooser.line_array

    def heights(self, xs: FloatArray, ys: FloatArray) -> FloatArray:
        chosen, s = self.chooser.choose(points(xs, ys))
        return np.array([self.profiles[int(k)].at(float(si)) for k, si in zip(chosen, s, strict=True)])

    def directions(self, xs: FloatArray, ys: FloatArray) -> tuple[FloatArray, FloatArray]:
        """Unit direction (tx, ty) of the chosen ground-level edge at each point."""
        chosen, s = self.chooser.choose(points(xs, ys))
        lines = self.line_array[chosen]
        ax, ay = coordinates(interpolate(lines, np.maximum(s - 1.0, 0.0)))
        bx, by = coordinates(interpolate(lines, s + 1.0))
        dx, dy = bx - ax, by - ay
        norm = np.maximum(np.hypot(dx, dy), 1e-9)
        return dx / norm, dy / norm


def smoothstep(t: FloatArray) -> FloatArray:
    t = np.clip(t, 0.0, 1.0)
    result: FloatArray = t * t * (3 - 2 * t)
    return result


def flat_vertices(zone: BaseGeometry, ox: float, oy: float, n: int, step: float) -> BoolArray:
    """Vertices of an n x n ground grid (row by row from the south) that belong to a triangle touching
    `zone`, the triangles of the cells around the grid included: set to the road height, they make every
    triangle under the carriageway flat across the road (#76), the same on both sides of a tile edge."""
    m = n + 2  # the grid with one more cell all around
    tris = grid_triangles(ox - step, oy - step, m, step)
    prepare(zone)
    hit = intersects(zone, tris)
    cells = (m - 1) * (m - 1)
    flags = np.zeros((m, m), dtype=bool)
    for k in np.flatnonzero(hit):
        cell = int(k) % cells
        j, i = divmod(cell, m - 1)
        # corners (row, column): first triangle south-west, south-east, north-east; second south-west,
        # north-east, north-west
        corners = ((0, 0), (0, 1), (1, 1)) if k < cells else ((0, 0), (1, 1), (1, 0))
        for dj, di in corners:
            flags[j + dj, i + di] = True
    inner: BoolArray = flags[1:-1, 1:-1].ravel()
    return inner


def shaped_ground(
    xs: FloatArray,
    ys: FloatArray,
    natural: FloatArray,
    surface: Polygon | MultiPolygon,
    roads: RoadHeights,
    flat: BoolArray | None = None,
) -> FloatArray:
    """Ground heights: road height on the carriageway and SIDEWALK beside it (and on the `flat` vertices),
    then a BANK back to nature."""
    dist = distances(surface, points(xs, ys))
    if flat is not None:
        dist = np.where(flat, 0.0, dist)
    near = dist < SIDEWALK + BANK
    out = natural.copy()
    if near.any():
        road = roads.heights(xs[near], ys[near])
        blend = smoothstep((dist[near] - SIDEWALK) / BANK)
        out[near] = road + (natural[near] - road) * blend
    return out


def triangle_gradients(ground: FloatArray, n: int, step: float) -> tuple[FloatArray, FloatArray]:
    """Slope (dz/dx, dz/dy) of every ground triangle of an n x n grid, in the order of grid_triangles."""
    z = ground.reshape(n, n)
    sw, se = z[:-1, :-1].ravel(), z[:-1, 1:].ravel()
    nw, ne = z[1:, :-1].ravel(), z[1:, 1:].ravel()
    # first triangle (sw, se, ne), second (sw, ne, nw)
    gx = np.concatenate([(se - sw) / step, (ne - nw) / step])
    gy = np.concatenate([(ne - se) / step, (nw - sw) / step])
    return gx, gy


def road_cross_slopes(
    ground: FloatArray,
    ox: float,
    oy: float,
    n: int,
    step: float,
    surface: Polygon | MultiPolygon,
    roads: RoadHeights,
    junctions: BaseGeometry,
) -> list[tuple[float, float, float]]:
    """(x, y, cross slope) of the ground triangles centred on the carriageway, away from the junctions (where
    the slope of a side street is no cross slope): the slope across the nearest road, in m/m."""
    centres = shapely.centroid(grid_triangles(ox, oy, n, step))
    prepare(surface)
    prepare(junctions)
    hit = np.flatnonzero(contains(surface, centres) & ~contains(junctions, centres))
    if not len(hit):
        return []
    gx, gy = triangle_gradients(ground, n, step)
    cx, cy = coordinates(centres[hit])
    tx, ty = roads.directions(cx, cy)
    cross = np.abs(gx[hit] * -ty + gy[hit] * tx)
    return [(float(x), float(y), float(c)) for x, y, c in zip(cx, cy, cross, strict=True)]


def grid_triangles(ox: float, oy: float, n: int, step: float) -> GeometryArray:
    """The ground mesh triangles of a tile: each cell split along its south-west to north-east diagonal."""
    xs = ox + np.arange(n - 1) * step
    ys = oy + np.arange(n - 1) * step
    gx, gy = (a.ravel() for a in np.meshgrid(xs, ys))
    a = np.stack([gx, gy], axis=1)
    b, c, d = a + np.array([step, 0]), a + np.array([0, step]), a + np.array([step, step])
    first = np.stack([a, b, d, a], axis=1)
    second = np.stack([a, d, c, a], axis=1)
    rings = np.concatenate([first, second])
    return polygons(rings.astype(np.float64))


def road_pieces(surface: Polygon | MultiPolygon, ox: float, oy: float, n: int, step: float) -> list[Polygon]:
    """Carriageway cut along the ground mesh triangles: each piece lies in one plane of the ground."""
    tris = grid_triangles(ox, oy, n, step)
    shapely.prepare(surface)
    hit = tris[intersects(surface, tris)]
    pieces: list[Polygon] = []
    for geom in intersections(hit, surface):
        parts = list(geom.geoms) if isinstance(geom, MultiPolygon) else [geom]
        pieces += [g for g in parts if isinstance(g, Polygon) and g.area > MIN_PIECE_AREA]
    return pieces


def rings_of(geom: Polygon | MultiPolygon, ox: float, oy: float) -> list[list[list[int]]]:
    """Polygons as lists of rings [x, y, ...] in decimetres relative to (ox, oy), without closing point.
    Pieces down to MIN_PIECE_AREA are kept: on the 5 m grid many carriageway and sidewalk pieces are smaller
    than 1 m², and dropping them left holes where the ground showed through (#92). A ring that rounding to
    decimetres flattens to fewer than 3 points is dropped."""
    polys = [geom] if isinstance(geom, Polygon) else list(geom.geoms)
    out: list[list[list[int]]] = []
    for p in polys:
        if p.is_empty or p.area <= MIN_PIECE_AREA:
            continue
        rings: list[list[int]] = []
        for k, ring in enumerate([p.exterior, *p.interiors]):
            corners: list[tuple[int, int]] = []
            for x, y in list(ring.coords)[:-1]:
                corner = (round((x - ox) * 10), round((y - oy) * 10))
                if not corners or corners[-1] != corner:
                    corners.append(corner)
            if len(corners) > 1 and corners[0] == corners[-1]:
                corners.pop()
            if len(set(corners)) >= 3:
                rings.append([v for corner in corners for v in corner])
            elif k == 0:
                break
        else:
            out.append(rings)
    return out


MIN_BUILDING_AREA = 12.0  # m2, same threshold as build_buildings.py
BUILDING_CLEARANCE = 0.3  # m kept between a clipped building and the carriageway
TREE_CLEARANCE = 1.0  # m: no tree trunk closer than this to the carriageway
# The part of a building above a passage is drawn from this height: room for a bus (3.2 m tall, plus the
# roof equipment) with a margin
PASSAGE_CLEARANCE = 4.5  # m
TREE_DENSITY = {'park': 1 / 700, 'forest': 1 / 160}  # trees per m2 seeded in OSM parks and woods
MAX_SEEDED_TREES = 800  # per OSM area, keeps big forests cheap to draw
# Share of a footprint on the tram tracks and platforms from which it is the canopy or a shelter of a stop
# that BD TOPO lists as a building (a light construction): on the data, the canopies and shelters lie 58 to
# 100 % on them, the buildings beside a stop 22 % at most (#348)
CANOPY_SHARE = 0.4


def keep_out_zone(surface: BaseGeometry, clearance: float) -> BaseGeometry:
    """Carriageway grown by `clearance`, prepared for many intersection tests."""
    zone = surface.buffer(clearance, quad_segs=2)
    prepare(zone)
    return zone


def over_tram_stop(ring: Sequence[Point], tram_area: BaseGeometry) -> bool:
    """Whether a footprint lies mostly on the tram tracks and platforms (`tram_area`, see keep_out_zone): a
    canopy or a shelter, drawn by the game as a solid block where people wait for the tram (#348)."""
    footprint = Polygon(ring)
    if not footprint.is_valid:
        footprint = footprint.buffer(0)
    if footprint.area <= 0 or not tram_area.intersects(footprint):
        return False
    local = clip(tram_area, box(*footprint.bounds))
    return footprint.intersection(local).area >= CANOPY_SHARE * footprint.area


def clip_building(ring: Sequence[Point], keep_out: BaseGeometry) -> list[list[Point]]:
    """Footprint minus `keep_out` (see keep_out_zone): CCW rings of the parts big enough to keep."""
    footprint = Polygon(ring)
    if not footprint.is_valid:
        footprint = footprint.buffer(0)
    # the prepared zone first: shapely only uses its index when it is the first operand
    if not keep_out.intersects(footprint):
        return [list(ring)]
    local = clip(keep_out, box(*footprint.buffer(1.0).bounds))
    rest = footprint.difference(local)
    parts = list(rest.geoms) if isinstance(rest, MultiPolygon) else [rest]
    out: list[list[Point]] = []
    for part in parts:
        if isinstance(part, Polygon) and part.area >= MIN_BUILDING_AREA:
            exterior = orient(part).exterior
            out.append([(float(x), float(y)) for x, y in list(exterior.coords)[:-1]])
    return out


def passage_zone(edges: Sequence[RoadEdge]) -> BaseGeometry:
    """Ground under the building passages: their carriageway grown by the building clearance."""
    shapes = [
        LineString(e.coords).buffer(e.width / 2 + BUILDING_CLEARANCE, quad_segs=2)
        for e in edges
        if 'passage' in e.flags
    ]
    zone = shapely.union_all(shapes)
    prepare(zone)
    return zone


def lintels(ring: Sequence[Point], zone: BaseGeometry, height: float) -> list[list[Point]]:
    """Parts of a footprint over a passage (CCW rings), drawn above it when the building is tall enough."""
    if height < PASSAGE_CLEARANCE + 1.0:
        return []
    footprint = Polygon(ring)
    if not footprint.is_valid:
        footprint = footprint.buffer(0)
    if not zone.intersects(footprint):  # prepared zone first, see clip_building
        return []
    return [
        [(float(x), float(y)) for x, y in list(orient(part).exterior.coords)[:-1]]
        for part in polygon_parts(footprint.intersection(zone))
        if part.area >= 1.0
    ]


def tunnel_portals(edges: Sequence[RoadEdge]) -> list[tuple[float, float, float, float]]:
    """Mouths of the tunnels (x, y, heading into the tunnel, width): tunnel ends joining an open road, except
    the ends whose road overlaps the carriageway of another ground-level road: an OSM underpass shorter than
    the road it passes under (Venon slip road, #219) put its headwall on top of that road."""
    open_nodes = {n for e in edges if e.level != 'tunnel' for n in (e.a, e.b)}
    grounds = [e for e in edges if e.level == 'ground']
    tree = STRtree([LineString(e.coords) for e in grounds])
    widest = max((g.width for g in grounds), default=0.0)
    out: list[tuple[float, float, float, float]] = []
    for e in edges:
        if e.level != 'tunnel' or len(e.coords) < 2:
            continue
        for node, (x0, y0), (x1, y1) in ((e.a, e.coords[0], e.coords[1]), (e.b, e.coords[-1], e.coords[-2])):
            if node not in open_nodes:
                continue
            mouth = shapely.Point(x0, y0)
            near = (
                grounds[int(k)]
                for k in tree.query(mouth, predicate='dwithin', distance=(e.width + widest) / 2)
            )
            if any(
                node not in (g.a, g.b) and LineString(g.coords).distance(mouth) < (g.width + e.width) / 2
                for g in near
            ):
                continue
            out.append((x0, y0, math.atan2(y1 - y0, x1 - x0), e.width))
    return out


def seeded_trees(polys: dict[str, list[list[float]]], seed: int) -> list[Point]:
    """Random trees inside OSM parks and woods, deterministic for a given seed."""
    rnd = np.random.default_rng(seed)
    out: list[Point] = []
    for kind, density in TREE_DENSITY.items():
        for flat in polys.get(kind, []):
            ring = [(flat[i], flat[i + 1]) for i in range(0, len(flat) - 1, 2)]
            if len(ring) < 3:
                continue
            area = Polygon(ring)
            x0, y0, x1, y1 = area.bounds
            count = min(MAX_SEEDED_TREES, round((x1 - x0) * (y1 - y0) * density))
            xs = rnd.uniform(x0, x1, count)
            ys = rnd.uniform(y0, y1, count)
            if count:
                inside = contains(area, points(xs, ys))
                out += [(float(x), float(y)) for x, y in zip(xs[inside], ys[inside], strict=True)]
    return out


def clear_trees(trees: Sequence[Point], keep_out: BaseGeometry, footprints: Sequence[Polygon]) -> list[Point]:
    """Trees outside `keep_out` (carriageway + TREE_CLEARANCE, see keep_out_zone) and every building."""
    if not trees:
        return []
    xs = np.array([t[0] for t in trees])
    ys = np.array([t[1] for t in trees])
    pts = points(xs, ys)
    keep = ~intersects(keep_out, pts)
    if footprints:
        hit, _ = STRtree(list(footprints)).query(pts, predicate='within')
        keep[np.asarray(hit, dtype=np.int64)] = False
    return [(float(x), float(y)) for x, y in zip(xs[keep], ys[keep], strict=True)]


NO_SIDEWALK = ('service', 'busway')  # classes without sidewalks (yards, bus-only links)
CENTRE_LINE_MIN_WIDTH = 5.5  # m: narrower two-way streets have no centre line (French practice)
CROSSING_DEPTH = 2.5  # m along the road (zebra stripes of French crossings: 0.5 m wide, 0.5 m apart)
STRIPE, STRIPE_GAP = 0.5, 0.5
# a crossing of roads.json (on an OSM road way) belongs to the nearest road this close to it (#212)
CROSSING_REACH = 3.0  # m
# a signalised junction with no mapped crossing this close gets crossings on its approaches (OSM often maps
# the lights and not the zebra stripes that go with them)
SIGNAL_CROSSING_REACH = 30.0  # m


def sidewalk_zone(edges: Sequence[RoadEdge], surface: BaseGeometry) -> BaseGeometry:
    """SIDEWALK-wide strips beside the carriageway of the streets that have sidewalks (not the
    expressways), off the ends of the bridge decks."""
    shapes = [
        LineString(e.coords).buffer(e.width / 2 + SIDEWALK, quad_segs=4)
        for e in edges
        if e.level == 'ground' and e.cls not in NO_SIDEWALK and 'expressway' not in e.flags
    ]
    return shapely.union_all(shapes).difference(surface).difference(bridge_heads(edges))


def bridge_heads(edges: Sequence[RoadEdge]) -> BaseGeometry:
    """The decks of the bridges near their ends on a ground road, within the round end of the sidewalks of
    the roads there: those sidewalks reached over the deck, a strip across its carriageway at the height of
    the ground road (#311). Further along the deck, a road under the bridge keeps its sidewalks."""
    reach: defaultdict[int, float] = defaultdict(float)
    for e in edges:
        if e.level == 'ground':
            for node in (e.a, e.b):
                reach[node] = max(reach[node], e.width / 2 + SIDEWALK)
    heads: list[BaseGeometry] = []
    for e in edges:
        if e.level != 'bridge':
            continue
        line, half = deck_line(e)
        deck = line.buffer(half, cap_style='flat')
        for node, end in ((e.a, e.coords[0]), (e.b, e.coords[-1])):
            if node in reach:
                heads.append(deck.intersection(shapely.Point(end).buffer(reach[node])))
    return shapely.union_all(heads)


def kerb_lines(surface: BaseGeometry, sidewalks: BaseGeometry) -> list[list[Point]]:
    """Parts of the carriageway outline that border a sidewalk (where a kerb is drawn)."""
    edge = surface.boundary.intersection(sidewalks.buffer(0.05))
    lines = list(edge.geoms) if isinstance(edge, MultiLineString) else [edge]
    return [
        [(float(x), float(y)) for x, y in line.coords]
        for line in lines
        if isinstance(line, LineString) and line.length > 0.5
    ]


def junction_radii(edges: Sequence[RoadEdge]) -> dict[int, float]:
    """Nodes joining three ground roads or more, with their junction radius (half the widest road + 1 m)."""
    widths: defaultdict[int, list[float]] = defaultdict(list)
    for e in edges:
        if e.level == 'ground':
            widths[e.a].append(e.width)
            widths[e.b].append(e.width)
    return {n: max(w) / 2 + 1.0 for n, w in widths.items() if len(w) >= 3}


def trimmed(e: RoadEdge, radii: dict[int, float], extra: float = 0.0) -> LineString | None:
    """Centreline without its ends inside junction areas (plus `extra` metres), or None if nothing is left."""
    line = LineString(e.coords)
    start = radii.get(e.a, 0.0) + (extra if e.a in radii else 0.0)
    end = line.length - radii.get(e.b, 0.0) - (extra if e.b in radii else 0.0)
    if end - start < 1.0:
        return None
    piece = substring(line, start, end)
    return piece if isinstance(piece, LineString) else None


def centre_lines(edges: Sequence[RoadEdge], radii: dict[int, float]) -> list[list[Point]]:
    """Dashed centre lines of the two-way streets of the built-up areas on the ground, stopped before
    junctions (the country roads, the bridges and the tunnels get theirs from lane_lines)."""
    out: list[list[Point]] = []
    for e in edges:
        if (
            e.level != 'ground'
            or rural(e)
            or one_way(e)
            or e.cls in NO_SIDEWALK
            or e.width < CENTRE_LINE_MIN_WIDTH
        ):
            continue
        line = trimmed(e, radii)
        if line is not None:
            out.append([(float(x), float(y)) for x, y in line.coords])
    return out


# road markings (ADR 0019), after the IISR 7th part (VC20250404), art. 113 and 114: centre lines and lines
# between the lanes are T'1 dashes (1.5 m every 6.5 m) in built-up areas and T1 dashes (3 m every 13 m) in
# the country and on the expressways (art. 113-2 A.2); on an expressway the line by the central reserve is
# continuous (art. 114-4), the one along the hard shoulder is a T4 (39 m dashes, 13 m gaps) and the edge of
# a link a T'3 (20 m, 6 m)
EDGE_INSET = 0.3  # m between the carriageway edge and the axis of an edge line


class LineKind:
    """Kinds of the marking lines in the tiles (`lane_lines`, `edge_lines`)."""

    TOWN_DASH = 0  # T'1: centre lines and lane separators in built-up areas
    RURAL_DASH = 1  # T1: the same in the country and on the expressways
    CONTINUOUS = 0  # edge lines: continuous (left side of an expressway carriageway)
    SHOULDER_DASH = 1  # edge lines: T4 along the hard shoulder
    LINK_DASH = 2  # edge lines: T'3 on the links


type Marking = tuple[int, int, list[Point]]  # kind, level (0 ground, 1 bridge deck, 2 tunnel), points
# a marking line and how far along its chain of edges it starts (m), for its dashes to carry on (#225)
type DashedLine = tuple[int, int, list[Point], float]

LEVELS = {'ground': 0, 'bridge': 1, 'tunnel': 2}  # level codes of the markings and barriers in the tiles


def one_way(e: RoadEdge) -> bool:
    return 'oneway' in e.flags or 'oneway_reverse' in e.flags


def lane_count(e: RoadEdge) -> int:
    """Number of traffic lanes of an edge: its width counted in LANE_WIDTH."""
    return max(1, round(e.width / LANE_WIDTH))


def offset_line(line: LineString, distance: float) -> list[Point] | None:
    """The line moved `distance` m to its left (negative: to its right), or None when it breaks up."""
    moved = line.offset_curve(distance)
    if not isinstance(moved, LineString) or moved.length < 1.0:
        return None
    return [(float(x), float(y)) for x, y in moved.coords]


def rural(e: RoadEdge) -> bool:
    """Whether an edge takes the markings of the open road: an expressway, or out of the built-up areas."""
    return 'expressway' in e.flags or 'built_up' not in e.flags


def marked(e: RoadEdge) -> bool:
    """Whether an edge carries painted lines: streets on the ground, on bridges and in tunnels, no yard or
    bus way."""
    return e.cls not in NO_SIDEWALK


def chain_starts(edges: Sequence[RoadEdge]) -> list[float]:
    """How far along its chain each edge starts (m): OSM splits a road into many ways (bridges, speed limits,
    names), and the edges joined end to end at a node of no other edge, in the same direction, make one
    chain, along which the dash pattern of the lines goes on. A ring of such edges starts at one of them."""
    at_node: defaultdict[int, list[int]] = defaultdict(list)
    for k, e in enumerate(edges):
        at_node[e.a].append(k)
        at_node[e.b].append(k)
    previous: dict[int, int] = {}
    for node, members in at_node.items():
        if len(members) != 2:
            continue
        i, j = members
        if edges[i].b == node and edges[j].a == node and i != j:
            previous[j] = i
        elif edges[j].b == node and edges[i].a == node and i != j:
            previous[i] = j
    lengths = [LineString(e.coords).length for e in edges]
    starts: list[float | None] = [None] * len(edges)
    for k in range(len(edges)):
        back = [k]
        while back[-1] in previous and starts[back[-1]] is None and previous[back[-1]] not in back:
            back.append(previous[back[-1]])
        first = back.pop()
        known = starts[first]
        distance = 0.0 if known is None else known
        starts[first] = distance
        for later in reversed(back):
            distance += lengths[previous[later]]
            starts[later] = distance
    return [0.0 if start is None else start for start in starts]


def dashed(
    kind: int, level: int, points: list[Point], parts: list[list[Point]], start: float
) -> list[DashedLine]:
    """The pieces `parts` of a line `points` that starts `start` m along its chain, each with where it
    starts along the chain."""
    line = LineString(points)
    return [(kind, level, part, start + float(line.project(shapely.Point(part[0])))) for part in parts]


def line_start(e: RoadEdge, radii: dict[int, float], chain_start: float) -> float:
    """How far along its chain the trimmed line of an edge starts (m)."""
    return chain_start + radii.get(e.a, 0.0)


def lane_lines(edges: Sequence[RoadEdge], radii: dict[int, float]) -> list[DashedLine]:
    """Dashed lines between the lanes going the same way, stopped before junctions; also the centre lines of
    the two-way roads on the bridges (#221), in the tunnels and in the country: centre_lines, which has no
    level, only draws those of the built-up areas on the ground."""
    out: list[DashedLine] = []
    roads = Carriageways(edges, flat_ends=True)
    starts = chain_starts(edges)
    for index, e in enumerate(edges):
        if not marked(e):
            continue
        line = trimmed(e, radii)
        if line is None:
            continue
        kind = LineKind.RURAL_DASH if rural(e) else LineKind.TOWN_DASH
        level = LEVELS[e.level]
        lanes = lane_count(e)
        if one_way(e):
            offsets = [-e.width / 2 + k * e.width / lanes for k in range(1, lanes)]
        else:
            side = lanes // 2 if lanes % 2 == 0 else 0
            offsets = [sign * k * e.width / lanes for k in range(1, side) for sign in (-1, 1)]
            if (e.level != 'ground' or rural(e)) and e.width >= CENTRE_LINE_MIN_WIDTH:
                offsets.append(0.0)
        start = line_start(e, radii, starts[index])
        for offset in offsets:
            points = offset_line(line, offset)
            if points is not None:
                out.extend(dashed(kind, level, points, roads.expressway_lines(points, index), start))
    return out


def edge_lines(edges: Sequence[RoadEdge], radii: dict[int, float]) -> list[DashedLine]:
    """Edge lines of the expressways, stopped before junctions: long dashes on the right of each
    carriageway (the hard shoulder; shorter ones on a link), continuous on its left (the central reserve);
    both sides of a two-way expressway are right sides."""
    out: list[DashedLine] = []
    roads = Carriageways(edges, flat_ends=True)
    starts = chain_starts(edges)
    for index, e in enumerate(edges):
        if not marked(e) or 'expressway' not in e.flags:
            continue
        line = trimmed(e, radii)
        if line is None:
            continue
        level = LEVELS[e.level]
        right = right_sign(e)
        outer = LineKind.LINK_DASH if 'link' in e.flags else LineKind.SHOULDER_DASH
        sides = [(right, outer), (-right, LineKind.CONTINUOUS if one_way(e) else outer)]
        start = line_start(e, radii, starts[index])
        for sign, kind in sides:
            points = offset_line(line, sign * (e.width / 2 - EDGE_INSET))
            if points is not None:
                out.extend(dashed(kind, level, points, roads.expressway_lines(points, index), start))
    return out


# hard shoulder of the expressways: 2.5 m wide on the right of each carriageway (French motorways, ICTAAL;
# urban expressways often narrower, not told apart by OSM), none on the links
SHOULDER = 2.5  # m
# crash barriers (ADR 0019): a concrete wall in the central reserve, this far from the carriageway edge, and
# a steel rail on posts this far beyond the hard shoulder or the edge of a link
RESERVE_BARRIER_GAP = 0.6  # m
RAIL_GAP = 0.5  # m
# a barrier, or a marking of an expressway, stops where it would cross another carriageway (the gore of an
# exit or an entry slip road); what is left shorter than this is dropped
SHORTEST_PIECE = 4.0  # m
# room between the carriageway (and hard shoulder) and the parapet of an expressway deck: the crash barriers
# go on across the bridge in front of the parapet (RAIL_GAP, RESERVE_BARRIER_GAP plus the foot of the wall)
DECK_BARRIER_ROOM = 1.0  # m


class BarrierKind:
    """Kinds of the crash barriers in the tiles (`barriers`)."""

    CONCRETE = 0
    STEEL = 1


def has_shoulder(e: RoadEdge) -> bool:
    """Whether an edge has a hard shoulder: a one-way expressway carriageway, not a link."""
    return 'expressway' in e.flags and one_way(e) and 'link' not in e.flags


def right_sign(e: RoadEdge) -> float:
    """-1 when the right of the traffic is the right of the line (shapely offsets are positive to the left),
    1 on a reversed one-way edge, whose traffic runs from b to a."""
    return 1.0 if 'oneway_reverse' in e.flags else -1.0


def hard_shoulder(e: RoadEdge) -> BaseGeometry:
    """The strip of a carriageway and its hard shoulder on the right of the traffic."""
    return LineString(e.coords).buffer(right_sign(e) * (e.width / 2 + SHOULDER), single_sided=True)


def deck_area(decks: Sequence[RoadEdge]) -> BaseGeometry:
    """Footprint of bridge decks and tunnel floors: their carriageway, cut square at their ends."""
    parts: list[BaseGeometry] = []
    for e in decks:
        line, half = deck_line(e)
        parts.append(line.buffer(half, cap_style='flat'))
    return shapely.union_all(parts)


def deck_line(e: RoadEdge) -> tuple[LineString, float]:
    """Centre line and half-width of the deck of a bridge edge (#222): the carriageway, with its hard
    shoulder on the right of the traffic on an expressway, as on the ground; a tunnel floor keeps the
    carriageway only, like the tunnel roads beside its mouths."""
    line = LineString(e.coords)
    room = DECK_BARRIER_ROOM if e.level == 'bridge' and 'expressway' in e.flags else 0.0
    if e.level != 'bridge' or not has_shoulder(e):
        return line, e.width / 2 + room
    shifted = line.offset_curve(right_sign(e) * SHOULDER / 2)
    if not isinstance(shifted, LineString) or shifted.is_empty:
        return line, e.width / 2 + room
    return shifted, (e.width + SHOULDER) / 2 + room


def road_shape(e: RoadEdge, flat_ends: bool = False) -> BaseGeometry:
    """Ground taken by the carriageway of an edge, with its hard shoulder; with `flat_ends`, cut square at
    its ends, so that it does not reach over the next edge of the same road."""
    shape = LineString(e.coords).buffer(e.width / 2, quad_segs=4, cap_style='flat' if flat_ends else 'round')
    return shape.union(hard_shoulder(e)) if has_shoulder(e) else shape


def outranks(a: RoadEdge, b: RoadEdge, ia: int, ib: int) -> bool:
    """Whether the markings of edge `a` go on over edge `b` where they overlap: an expressway before its
    links, then the wider, then the later edge."""
    return ('link' not in a.flags, a.width, ia) > ('link' not in b.flags, b.width, ib)


class Carriageways:
    """The carriageways of the edges, level by level, to cut a barrier or a marking line where it crosses
    another carriageway."""

    def __init__(self, edges: Sequence[RoadEdge], flat_ends: bool = False) -> None:
        self.edges = edges
        self.shapes = [road_shape(e, flat_ends) for e in edges]
        self.trees = {
            level: STRtree([self.shapes[k] for k in members])
            for level in LEVELS
            if (members := [k for k, e in enumerate(edges) if e.level == level])
        }
        self.members = {level: [k for k, e in enumerate(edges) if e.level == level] for level in LEVELS}

    def clear_parts(
        self, points: list[Point], own: int, outranked_only: bool = False, past_links: bool = False
    ) -> list[list[Point]]:
        """The parts of a line of edge `own` that cross no carriageway of another edge at its level (with
        `outranked_only`, of an edge that outranks it; with `past_links`, of an edge that is no link), at
        least SHORTEST_PIECE long."""
        e = self.edges[own]
        line = LineString(points)
        members = self.members[e.level]
        near: list[int] = [members[int(k)] for k in self.trees[e.level].query(line)]
        others: list[BaseGeometry] = [
            self.shapes[k]
            for k in near
            if k != own
            and (not outranked_only or outranks(self.edges[k], e, k, own))
            and not (past_links and 'link' in self.edges[k].flags)
            and bool(shapely.intersects(self.shapes[k], line))
        ]
        if not others:
            return [points]
        return clear_of(points, shapely.union_all(others))

    def expressway_lines(self, points: list[Point], own: int) -> list[list[Point]]:
        """A marking line of edge `own`; on an expressway, cut where it crosses a carriageway that
        outranks it (a link's lines stop at the main carriageway, whose lines go on)."""
        if 'expressway' not in self.edges[own].flags:
            return [points]
        return self.clear_parts(points, own, outranked_only=True)


def clear_of(points: list[Point], area: BaseGeometry) -> list[list[Point]]:
    """The parts of a line outside `area`, at least SHORTEST_PIECE long."""
    line = LineString(points)
    if not line.intersects(area):
        return [points]
    rest = line.difference(area)
    return [
        [(float(x), float(y)) for x, y in part.coords]
        for part in getattr(rest, 'geoms', [rest])
        if isinstance(part, LineString) and part.length >= SHORTEST_PIECE
    ]


class StreetJunctions:
    """Where streets (roads that are no expressway) meet the expressways, and on which side: a barrier stops
    before a junction only when a street leaves on its side; where only expressway carriageways and their
    links meet (an exit or an entry), or where the street leaves on the other side (a service road beyond
    the hard shoulder), nothing crosses it."""

    def __init__(self, edges: Sequence[RoadEdge], radii: dict[int, float]) -> None:
        self.radii = radii
        # for each junction, the direction of every street leaving it
        self.leaving: defaultdict[int, list[Point]] = defaultdict(list)
        for e in edges:
            if e.level != 'ground' or 'expressway' in e.flags or len(e.coords) < 2:
                continue
            for node, (x0, y0), (x1, y1) in (
                (e.a, e.coords[0], e.coords[1]),
                (e.b, e.coords[-1], e.coords[-2]),
            ):
                if node in radii:
                    self.leaving[node].append((x1 - x0, y1 - y0))

    def on_side(self, e: RoadEdge, sign: float) -> dict[int, float]:
        """The junction radii at the ends of `e` where a street leaves on the side of the offset `sign`
        (shapely offsets: positive on the left of the line from a to b)."""
        out: dict[int, float] = {}
        ends = ((e.a, e.coords[0], e.coords[1]), (e.b, e.coords[-2], e.coords[-1]))
        for node, (x0, y0), (x1, y1) in ends:
            tx, ty = x1 - x0, y1 - y0
            if any((tx * vy - ty * vx) * sign > 0 for vx, vy in self.leaving.get(node, [])):
                out[node] = self.radii[node]
        return out


def barriers(
    edges: Sequence[RoadEdge], radii: dict[int, float], beds: BaseGeometry | None = None
) -> list[Marking]:
    """Crash barriers of the expressways on the ground and across their bridges, stopped before the
    junctions with streets on their side: a concrete wall on the left of each one-way carriageway (the
    central reserve) and a steel rail on its right beyond the hard shoulder; a steel rail on both sides of
    the links and of the two-way expressways. A barrier stops where it would cross another carriageway at
    its level, where a slip road leaves or joins the expressway; the wall of the reserve goes on past the
    slip roads, which leave and join on the right (OSM often draws them over the carriageway near the
    gore). A barrier on the ground also stops where it would stand on the bed of a tram track (`beds`, the
    beds of the ground-level tracks): OSM draws a track beside an expressway against its carriageway, and the
    trams ran through the rail (#307)."""
    out: list[Marking] = []
    roads = Carriageways(edges)
    junctions = StreetJunctions(edges, radii)
    for index, e in enumerate(edges):
        if e.level == 'tunnel' or 'expressway' not in e.flags:
            continue
        right = right_sign(e)
        outer = e.width / 2 + (SHOULDER if has_shoulder(e) else 0.0) + RAIL_GAP
        sides = [(right * outer, BarrierKind.STEEL)]
        if one_way(e) and 'link' not in e.flags:
            sides.append((-right * (e.width / 2 + RESERVE_BARRIER_GAP), BarrierKind.CONCRETE))
        else:
            sides.append((-right * (e.width / 2 + RAIL_GAP), BarrierKind.STEEL))
        for offset, kind in sides:
            line = trimmed(e, junctions.on_side(e, offset))
            points = None if line is None else offset_line(line, offset)
            if points is not None:
                parts = roads.clear_parts(points, index, past_links=kind == BarrierKind.CONCRETE)
                if beds is not None and e.level == 'ground':
                    parts = [piece for part in parts for piece in clear_of(part, beds)]
                out.extend((kind, LEVELS[e.level], part) for part in parts)
    return out


def zebra(e: RoadEdge, line: LineString, s0: float) -> list[list[Point]]:
    """Zebra stripes (4-corner polygons) across edge `e` from `s0` to `s0 + CROSSING_DEPTH` m along it,
    square to the road."""
    p0, p1 = line.interpolate(s0), line.interpolate(s0 + CROSSING_DEPTH)
    dx, dy = p1.x - p0.x, p1.y - p0.y
    length = math.hypot(dx, dy) or 1.0
    ux, uy = dx / length, dy / length  # along the road
    nx, ny = uy, -ux  # across
    half = e.width / 2 - 0.5
    out: list[list[Point]] = []
    offset = -half
    while offset + STRIPE <= half:
        corners = [
            (offset, 0.0),
            (offset + STRIPE, 0.0),
            (offset + STRIPE, CROSSING_DEPTH),
            (offset, CROSSING_DEPTH),
        ]
        out.append([(p0.x + nx * a + ux * b, p0.y + ny * a + uy * b) for a, b in corners])
        offset += STRIPE + STRIPE_GAP
    return out


def crossable(e: RoadEdge) -> bool:
    """Whether an edge may carry a zebra crossing: a road on the ground, no expressway or bus way."""
    return e.level == 'ground' and 'expressway' not in e.flags and e.cls != 'busway'


def crossings(
    edges: Sequence[RoadEdge], radii: dict[int, float], mapped: Sequence[Point], signalised: set[int]
) -> list[list[Point]]:
    """Zebra stripes where OSM maps a pedestrian crossing (#212), across the nearest road within
    CROSSING_REACH, centred on the crossing; and, at a signalised junction with no mapped crossing near it,
    across each approach just outside the junction."""
    out: list[list[Point]] = []
    candidates = [k for k, e in enumerate(edges) if crossable(e)]
    lines = {k: LineString(edges[k].coords) for k in candidates}
    tree = STRtree([lines[k] for k in candidates])
    for x, y in mapped:
        point = shapely.Point(x, y)
        near = [candidates[int(i)] for i in tree.query(point, predicate='dwithin', distance=CROSSING_REACH)]
        if not near:
            continue
        k = min(near, key=lambda n: (lines[n].distance(point), n))
        line = lines[k]
        if line.length < CROSSING_DEPTH:
            continue
        s0 = min(max(line.project(point) - CROSSING_DEPTH / 2, 0.0), line.length - CROSSING_DEPTH)
        out.extend(zebra(edges[k], line, s0))
    ends = {e.a: e.coords[0] for e in edges} | {e.b: e.coords[-1] for e in edges}
    bare = {
        n
        for n in signalised
        if n in radii and n in ends and all(math.dist(ends[n], p) > SIGNAL_CROSSING_REACH for p in mapped)
    }
    for k in candidates:
        e, line = edges[k], lines[k]
        if e.cls in NO_SIDEWALK:
            continue
        for node, at_start in ((e.a, True), (e.b, False)):
            if node not in bare or line.length < radii[node] + CROSSING_DEPTH + 2:
                continue
            s0 = radii[node] + 1.0 if at_start else line.length - radii[node] - 1.0 - CROSSING_DEPTH
            out.extend(zebra(e, line, s0))
    return out
