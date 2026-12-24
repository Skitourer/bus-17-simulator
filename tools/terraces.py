"""Terraces (#108): stretches of road held up by a retaining wall above a lower road too close to them.

Where two roads closer than the ground grid lie at different heights (the legs of a hairpin, a road above
another one on a hillside), one ground triangle held both and the road was tilted across. The upper road
there becomes a terrace: it keeps its own heights (flat across), the ground under it follows the lower road,
and a retaining wall stands along its edge. Pure functions; coordinates in metres.
"""

import math
from collections.abc import Callable, Sequence
from dataclasses import dataclass, replace

import numpy as np
from shapely import LineString, MultiPolygon, Point, STRtree, union_all
from shapely.geometry.base import BaseGeometry
from shapely.ops import substring
from shapes import FloatArray, coordinates, distances, interpolate, points, polygon_parts
from streets import BANK, NO_SIDEWALK, SIDEWALK, Profile, RoadChooser, RoadEdge, sample_frames, straight_ends

# a road this much higher than a road beside it gets a wall: a step of 0.5 m over a 5 m ground triangle tilts
# it by about 10 %, beyond the 7 % of superelevation of French roads (SETRA, ARP 1994)
TERRACE_RISE = 0.5  # m
# gap between the two carriageway edges under which a ground triangle can hold both roads: every corner of a
# triangle touching a carriageway takes a road height, so a triangle on the edge of one road reaches one cell
# diagonal (7 m) beyond it, and the nearer road gives its far corner its height up to two diagonals (#150)
TERRACE_GAP = 14.5  # m
# a terrace starts and ends this far beyond the last place where the roads are too close, so that the ground
# eases from one road to the other under it
TERRACE_PAD = 10.0  # m
# two places of the same road this far apart along it can be the two legs of one hairpin
SAME_ROAD_APART = 30.0  # m
# ground vertices this close to a terrace stay below it: the ground triangles across its edge would otherwise
# rise above the road (one cell diagonal of the 5 m grid)
BELOW_REACH = 7.5  # m
# a terrace end this close to a tram track keeps its round end: the bed beside it follows that ground (#153)
ROUND_END_REACH = 15.0  # m
# a road sample this close to a tilted ground triangle (its centre) is the cause of the tilt: as far as
# TERRACE_GAP, since the tilted triangle may lie on the far edge of the lower road (#150; 10 m missed the
# service roads beside the routes, 20 m adds walls without fewer tilts)
DEFECT_REACH = 15.0  # m
# a road still tilted with the terraces is held level from this far on each side of the tilted place,
# one ground cell, to where the ground meets it, this far at most (#150)
LEVEL_NEAR = 5.0  # m
LEVEL_FAR = 30.0  # m
LEVEL_STEP = 0.05  # m between the road and the ground at the end of a level stretch: not felt in the bus
LEVEL_CUT = 1.0  # m of ground above the road: cutting it away would need a wall on that side
FOLD = 1.3  # length of an arc over its chord from which a road turns back on itself: a turn of 126 degrees
GUTTER = 0.5  # m between the carriageway of a walled street and its wall


@dataclass(frozen=True)
class Terrace:
    """Part [start, end] (m along the edge) of the ground-level edge `edge`, on a terrace."""

    edge: int
    start: float
    end: float


def footprint_half_width(e: RoadEdge) -> float:
    """Half width of the terrace of an edge: the carriageway and its sidewalks. A walled street has only a
    gutter: its sidewalk would cover the street beside its wall."""
    if e.walled:
        return e.width / 2 + GUTTER
    return e.width / 2 + (0.0 if e.cls in NO_SIDEWALK else SIDEWALK)


def upper_samples(edges: Sequence[RoadEdge], profiles: Sequence[Profile], kept: Sequence[int]) -> np.ndarray:
    """Whether each profile sample of the edges `kept` (edge after edge) lies higher than TERRACE_RISE above
    a sample of another road (or of a far part of the same road) less than TERRACE_GAP beside it."""
    xs, ys, _, _ = sample_frames([edges[k] for k in kept], [profiles[k] for k in kept])
    z = np.concatenate([profiles[k].z for k in kept])
    s = np.concatenate([profiles[k].s for k in kept])
    owner = np.concatenate([np.full(len(profiles[k].s), n) for n, k in enumerate(kept)])
    half = np.array([edges[k].width / 2 for k in kept])[owner]
    reach = 2 * float(half.max()) + TERRACE_GAP
    i, j = STRtree(points(xs, ys)).query(points(xs, ys), predicate='dwithin', distance=reach)
    gap = np.hypot(xs[j] - xs[i], ys[j] - ys[i]) - half[i] - half[j]
    other = (owner[i] != owner[j]) | (np.abs(s[i] - s[j]) > SAME_ROAD_APART)
    above = other & (gap < TERRACE_GAP) & (z[i] - z[j] > TERRACE_RISE)
    upper = np.zeros(len(z), dtype=bool)
    upper[i[above]] = True
    return upper


def above(upper: Sequence[tuple[RoadEdge, Profile]], lower: Sequence[tuple[RoadEdge, Profile]]) -> np.ndarray:
    """Whether each profile sample of the `upper` edges (edge after edge) lies higher than TERRACE_RISE above
    a sample of a `lower` edge less than TERRACE_GAP beside it."""
    xs, ys, _, _ = sample_frames([e for e, _ in upper], [p for _, p in upper])
    z = np.concatenate([p.z for _, p in upper])
    out = np.zeros(len(z), dtype=bool)
    if not lower:
        return out
    half = np.concatenate([np.full(len(p.s), e.width / 2) for e, p in upper])
    lx, ly, _, _ = sample_frames([e for e, _ in lower], [p for _, p in lower])
    lz = np.concatenate([p.z for _, p in lower])
    l_half = np.concatenate([np.full(len(p.s), e.width / 2) for e, p in lower])
    reach = float(half.max()) + float(l_half.max()) + TERRACE_GAP
    i, j = STRtree(points(lx, ly)).query(points(xs, ys), predicate='dwithin', distance=reach)
    gap = np.hypot(xs[i] - lx[j], ys[i] - ly[j]) - half[i] - l_half[j]
    hit = (gap < TERRACE_GAP) & (z[i] - lz[j] > TERRACE_RISE)
    out[i[hit]] = True
    return out


def above_tracks(
    edges: Sequence[RoadEdge],
    profiles: Sequence[Profile],
    kept: Sequence[int],
    tracks: Sequence[tuple[RoadEdge, Profile]],
) -> np.ndarray:
    """Whether each profile sample of the edges `kept` lies higher than TERRACE_RISE above a sample of a tram
    track (bed and profile) less than TERRACE_GAP beside it (#153): a wall then holds the road above the
    flat bed of the track, which keeps its own height."""
    return above([(edges[k], profiles[k]) for k in kept], tracks)


def track_terraces(
    tracks: Sequence[tuple[RoadEdge, Profile]],
    edges: Sequence[RoadEdge],
    profiles: Sequence[Profile],
    junctions: BaseGeometry,
    first_node: int,
) -> list[tuple[RoadEdge, Profile]]:
    """Stretches of tram track higher than TERRACE_RISE above a ground-level road beside them (#153): a wall
    holds the flat bed above the road (a road in a cutting, or dipping under a bridge, beside the track).
    Cut ends get new node numbers from `first_node` downwards."""
    kept = [(e, p) for e, p in zip(edges, profiles, strict=True) if e.level == 'ground']
    if not tracks or not kept:
        return []
    flags = above(tracks, kept)
    zone = parts_index(junctions)
    out: list[tuple[RoadEdge, Profile]] = []
    start, node = 0, first_node
    for e, p in tracks:
        line = LineString(e.coords)
        own = flags[start : start + len(p.s)]
        start += len(p.s)
        for s0, s1 in runs_of(own, p.s, TERRACE_PAD, line.length):
            for a, b in outside(line, s0, s1, zone):
                out.append(sub_edge(e, p, a, b, node, node - 1))
                node -= 2
    return out


def runs_of(flags: np.ndarray, s: np.ndarray, pad: float, length: float) -> list[tuple[float, float]]:
    """Intervals [start, end] around the flagged positions s, widened by `pad` and merged."""
    runs: list[tuple[float, float]] = []
    for si in s[flags].tolist():
        start, end = max(0.0, si - pad), min(length, si + pad)
        if runs and start <= runs[-1][1]:
            runs[-1] = (runs[-1][0], max(runs[-1][1], end))
        else:
            runs.append((start, end))
    return runs


def terrace_runs(
    edges: Sequence[RoadEdge],
    profiles: Sequence[Profile],
    junctions: BaseGeometry,
    defects: BaseGeometry | None = None,
    tracks: Sequence[tuple[RoadEdge, Profile]] = (),
) -> list[Terrace]:
    """The terraces of the ground-level roads, kept out of the `junctions` areas (a wall there would cut
    the junction surface); with `defects` (the places where the ground under a road is tilted across it),
    only where the road is tilted: elsewhere the close roads already share a fitting ground. A road above a
    tram track beside it (`tracks`: ground-level beds and their profiles) is always a terrace, and so is the
    whole of a walled street, up to its junctions: its heights were measured there."""
    kept = [k for k, e in enumerate(edges) if e.level == 'ground']
    if len(kept) < 2:
        return []
    upper = upper_samples(edges, profiles, kept)
    tilted = upper.copy()
    if defects is not None:
        xs, ys, _, _ = sample_frames([edges[k] for k in kept], [profiles[k] for k in kept])
        tilted[:] = False
        if not defects.is_empty:
            tilted[upper] = distances(defects, points(xs[upper], ys[upper])) < DEFECT_REACH
    over_tracks = above_tracks(edges, profiles, kept, tracks)
    upper |= over_tracks
    tilted |= over_tracks
    zone = parts_index(junctions)
    out: list[Terrace] = []
    start = 0
    for k in kept:
        p, line = profiles[k], LineString(edges[k].coords)
        flags, causes = upper[start : start + len(p.s)], p.s[tilted[start : start + len(p.s)]]
        start += len(p.s)
        if edges[k].walled:
            out.append(Terrace(k, 0.0, line.length))
            continue
        # the whole stretch above the lower road, wherever part of it tilts the ground: a shorter terrace
        # would move the tilt to its ends
        for s0, s1 in runs_of(flags, p.s, TERRACE_PAD, line.length):
            if not np.any((causes >= s0) & (causes <= s1)):
                continue
            for a, b in outside(line, s0, s1, zone):
                out.append(Terrace(k, a, b))
    return out


type GroundHeights = Callable[[float, float], float]  # final height of the ground grid at (x, y)


def level_terraces(
    edges: Sequence[RoadEdge],
    profiles: Sequence[Profile],
    tilted: Sequence[tuple[float, float]],
    junctions: BaseGeometry,
    beds: BaseGeometry,
    ground: GroundHeights,
) -> list[tuple[RoadEdge, Profile]]:
    """The stretches of ground-level road around the places `tilted` (#150): a road that climbs through a bend
    changes height inside one ground triangle, which no height of its corners makes level across. Held as a
    terrace, the road keeps its own profile, flat across, over a `ground` that does not change. Beside a tram
    track (`beds`) it leaves out its sidewalks, and a road that touches the bed stays on the ground: the track
    would step down to the terrace; so does a road under a ground more than LEVEL_CUT above it, a cliff."""
    chooser = RoadChooser(edges)
    if not tilted or not chooser.lines:
        return []
    xs, ys = np.array(tilted, dtype=np.float64).T
    chosen, along = chooser.choose(points(xs, ys))
    zone = parts_index(junctions)
    out: list[tuple[RoadEdge, Profile]] = []
    for n in sorted({int(k) for k in chosen}):
        s = np.sort(along[chosen == n])
        line, edge, profile = chooser.lines[n], edges[chooser.indices[n]], profiles[chooser.indices[n]]
        runs: list[tuple[float, float]] = []
        for first, last in runs_of(np.ones(len(s), dtype=bool), s, LEVEL_NEAR, line.length):
            start, end = max(0.0, first - LEVEL_FAR), min(line.length, last + LEVEL_FAR)
            for a, b in outside(line, start, end, zone):
                if b <= first or a >= last:
                    continue
                a = level_end(line, edge, profile, ground, max(a, min(first, b)), a)
                b = level_end(line, edge, profile, ground, min(b, max(last, a)), b)
                if runs and a <= runs[-1][1]:
                    runs[-1] = (runs[-1][0], max(runs[-1][1], b))
                elif b - a >= 1.0:
                    runs.append((a, b))
        for a, b in runs:
            # no distance to an empty zone
            room = math.inf if beds.is_empty else substring(line, a, b).distance(beds)
            if room <= edge.width / 2 + GUTTER:
                continue
            along_run = np.linspace(a, b, max(2, round(b - a))).tolist()
            half = footprint_half_width(edge)
            if max(max(ground_above(line, profile, ground, s, half)) for s in along_run) > LEVEL_CUT:
                continue
            e, p = sub_edge(edge, profile, a, b, edge.a, edge.b)
            # like a walled street, a gutter in place of the sidewalks; inside a hairpin, the sidewalk would
            # climb far more steeply than the road, or fold over itself
            narrow = edge.walled or room <= half or folds(LineString(e.coords), half + SIDEWALK)
            out.append((replace(e, walled=narrow), p))
    return out


def folds(line: LineString, half: float) -> bool:
    """Whether a road turns so sharply that the strip `half` m wide on its inner side lies over itself: two of
    its points closer than the strip is wide, much farther apart along it."""
    s = np.linspace(0.0, line.length, max(2, round(line.length)))
    xs, ys = coordinates(interpolate(line, s))
    chord = np.hypot(xs[:, None] - xs, ys[:, None] - ys)
    return bool(np.any((chord < 2 * half) & (np.abs(s[:, None] - s) > FOLD * np.maximum(chord, 1.0))))


def level_end(
    line: LineString, edge: RoadEdge, profile: Profile, ground: GroundHeights, near: float, far: float
) -> float:
    """Where a level stretch of road ends, between `near` and `far` (m along the edge): the first place where
    the ground meets the road on its whole width (LEVEL_STEP), else the place where it comes closest."""
    best, least = near, math.inf
    for s in np.linspace(near, far, max(1, round(abs(far - near))) + 1).tolist():
        step = max(abs(gap) for gap in ground_above(line, profile, ground, s, edge.width / 2))
        if step < least:
            best, least = s, step
        if step <= LEVEL_STEP:
            break
    return best


def ground_above(
    line: LineString, profile: Profile, ground: GroundHeights, s: float, half: float
) -> list[float]:
    """Height of the ground above the road on its axis and `half` m on each side, `s` m along the edge."""
    here, ahead = line.interpolate(max(0.0, s - 0.5)), line.interpolate(s + 0.5)
    length = max(math.hypot(ahead.x - here.x, ahead.y - here.y), 1e-9)
    nx, ny = -(ahead.y - here.y) / length, (ahead.x - here.x) / length
    centre, z = line.interpolate(s), profile.at(s)
    return [ground(centre.x + nx * d, centre.y + ny * d) - z for d in (-half, 0.0, half)]


def parts_index(zone: BaseGeometry) -> STRtree:
    """Index of the polygons of a zone, for `outside`."""
    return STRtree(polygon_parts(zone))


def outside(line: LineString, s0: float, s1: float, zone: STRtree) -> list[tuple[float, float]]:
    """Parts [a, b] of the interval [s0, s1] of a line that stay out of `zone` (see parts_index), at least 1 m
    long."""
    s = np.linspace(s0, s1, max(2, int((s1 - s0) / 1.0) + 1))
    along = interpolate(line, s)
    # only a polygon whose box holds a point can be at zero distance from it: measured to the whole zone, each
    # interval went over every junction of the map (the terraces took minutes)
    near = np.unique(zone.query(along)[1])
    clear = (
        distances(MultiPolygon(list(zone.geometries.take(near))), along) > 0
        if len(near)
        else np.ones(len(s), dtype=bool)
    )
    out: list[tuple[float, float]] = []
    begin: float | None = None
    for si, ok in zip(s.tolist(), clear.tolist(), strict=True):
        if ok and begin is None:
            begin = si
        if not ok and begin is not None:
            out.append((begin, si))
            begin = None
    if begin is not None:
        out.append((begin, s1))
    return [(a, b) for a, b in out if b - a >= 1.0]


def sub_edge(e: RoadEdge, p: Profile, s0: float, s1: float, a: int, b: int) -> tuple[RoadEdge, Profile]:
    """The part [s0, s1] of an edge, as an edge between nodes a and b, with its profile."""
    line = substring(LineString(e.coords), s0, s1)
    coords = [(float(x), float(y)) for x, y in line.coords]
    inner = p.s[(p.s > s0) & (p.s < s1)]
    s = np.concatenate([[s0], inner, [s1]])
    z = np.interp(s, p.s, p.z)
    return replace(e, a=a, b=b, coords=coords), Profile(s - s0, z)


def split_edges(
    edges: Sequence[RoadEdge], profiles: Sequence[Profile], terraces: Sequence[Terrace]
) -> tuple[list[RoadEdge], list[Profile], list[RoadEdge], list[Profile]]:
    """The edges without their terraces (which shape the ground), then the terraces as edges. Cut ends get
    new node numbers, below every node of the graph, so that they join nothing."""
    by_edge: dict[int, list[Terrace]] = {}
    for t in terraces:
        by_edge.setdefault(t.edge, []).append(t)
    free = min([0, *(n for e in edges for n in (e.a, e.b))]) - 1
    # the pieces keep the rank of their road among the roads that give the ground its height
    on_ground = [k for k, e in enumerate(edges) if e.level == 'ground']
    through = dict(zip(on_ground, straight_ends([edges[k] for k in on_ground]), strict=True))
    ground_edges: list[RoadEdge] = []
    ground_profiles: list[Profile] = []
    terrace_edges: list[RoadEdge] = []
    terrace_profiles: list[Profile] = []
    for k, (e, p) in enumerate(zip(edges, profiles, strict=True)):
        runs = sorted(by_edge.get(k, []), key=lambda t: t.start)
        e = replace(e, through=through.get(k))
        if not runs:
            ground_edges.append(e)
            ground_profiles.append(p)
            continue
        length = float(p.s[-1])
        cursor, node = 0.0, e.a
        for t in runs:
            cut_a, cut_b = free, free - 1
            free -= 2
            if t.start - cursor >= 1.0:
                piece = sub_edge(e, p, cursor, t.start, node, cut_a)
                ground_edges.append(piece[0])
                ground_profiles.append(piece[1])
            piece = sub_edge(e, p, t.start, t.end, cut_a, cut_b)
            terrace_edges.append(piece[0])
            terrace_profiles.append(piece[1])
            cursor, node = t.end, cut_b
        if length - cursor >= 1.0:
            piece = sub_edge(e, p, cursor, length, node, e.b)
            ground_edges.append(piece[0])
            ground_profiles.append(piece[1])
    return ground_edges, ground_profiles, terrace_edges, terrace_profiles


def footprint(terrace_edges: Sequence[RoadEdge], keep_round: BaseGeometry | None = None) -> BaseGeometry:
    """Area of the terraces (carriageway and sidewalks), with round ends like the carriageway. With
    `keep_round`, the ends farther than ROUND_END_REACH from it are flat: there the road goes on at ground
    level, and a round end would hold the ground of that road down to the terrace for half a road width,
    tilting it (#150); near the tram tracks the round ends keep the beds beside them level (#153)."""
    shapes: list[BaseGeometry] = []
    for e in terrace_edges:
        line, half = LineString(e.coords), footprint_half_width(e)
        if keep_round is None:
            shapes.append(line.buffer(half, quad_segs=4))
            continue
        shapes.append(line.buffer(half, quad_segs=4, cap_style='flat'))
        for end in (Point(line.coords[0]), Point(line.coords[-1])):
            if not e.walled and end.distance(keep_round) < ROUND_END_REACH:
                shapes.append(end.buffer(half, quad_segs=4))
    return union_all(shapes)


def terrace_record(e: RoadEdge, p: Profile, ox: float, oy: float) -> list[int]:
    """[width, x, y, z, ...] in decimetres (x, y relative to (ox, oy)), like the bridge records."""
    xs, ys = coordinates(interpolate(LineString(e.coords), p.s))
    rec = [round(2 * footprint_half_width(e) * 10)]
    for x, y, z in zip(xs.tolist(), ys.tolist(), p.z.tolist(), strict=True):
        rec += [round((x - ox) * 10), round((y - oy) * 10), round(z * 10)]
    return rec


def terraced_ground(
    shaped: FloatArray,
    shaped_without: FloatArray,
    to_roads: FloatArray,
    to_terraces: FloatArray,
    terrace_z: FloatArray,
) -> FloatArray:
    """Ground heights around the terraces. `shaped` is the ground shaped by every road, `shaped_without` the
    ground shaped by the roads without their terraces, `to_roads` the distance to those roads (0 on their
    flat vertices), `to_terraces` the distance to the terraces, `terrace_z` the terrace height. Within
    BELOW_REACH of a terrace (and nowhere else), under it and between it and a lower road, the ground follows
    the lower road, and it never rises above the terrace except on another road beside it."""
    close = to_terraces < BELOW_REACH
    inside = to_terraces <= 0
    nearer_road = to_roads <= to_terraces
    lower = close & (to_roads < SIDEWALK + BANK) & (inside | nearer_road)
    out = np.where(lower, np.minimum(shaped, shaped_without), shaped)
    # the ground of another road beside the terrace keeps its height, even above the terrace
    on_road = nearer_road & ~inside & (to_roads <= SIDEWALK)
    below = close & ~on_road
    result: FloatArray = np.where(below, np.minimum(out, np.where(below, terrace_z, np.inf)), out)
    return result
