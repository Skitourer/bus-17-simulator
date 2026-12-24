"""Pure tram-track logic (#138): OSM tracks -> graph, tram routes matched on it, stops matched to platforms.

No network and no files: tools/build_tracks.py reads the OSM extract and the line files and writes the result.
"""

import heapq
import itertools
import math
import re
from collections.abc import Sequence
from dataclasses import dataclass

import numpy as np
import shapely
from geo import Point
from roads import Edge
from shapely import LineString, Polygon, STRtree
from shapely import Point as ShapelyPoint
from shapely.geometry.base import BaseGeometry
from shapely.ops import nearest_points, substring
from shapes import distances, interpolate, polygon_parts

# depot and storage tracks, never on a route; crossovers and spurs stay (turning back at a terminus)
EXCLUDED_SERVICE = ('yard', 'siding')
END_SLACK = 5.0  # m: gaps this short at the first or last point of a route are ignored
RIGHT_SIDE = (
    -1
)  # trams run on the right-hand track in France: the track is right of the shape (signed offset)


def is_running_track(tags: dict[str, str]) -> bool:
    """Whether an OSM `railway=tram` way is a track that trams run on in service."""
    return tags.get('railway') == 'tram' and tags.get('service') not in EXCLUDED_SERVICE


def directions(tags: dict[str, str]) -> tuple[bool, bool]:
    """(forward allowed, backward allowed) along the OSM way: `oneway` gives the running direction."""
    oneway = tags.get('oneway')
    if oneway == 'yes':
        return True, False
    if oneway == '-1':
        return False, True
    return True, True


@dataclass(frozen=True)
class MatchSettings:
    """How a route is matched on the tracks."""

    reach: float  # m: tracks farther from the route are left out
    offset_cost: float  # extra cost per metre of mean distance between a track and the route
    wrong_side_cost: float  # extra cost per metre a track lies left of the route (trams run on the right)
    end_reach: float  # m along the route: where a matched path may start and end
    skip_cost: float  # cost per metre of route left out at its start or its end (a path that stops short)
    gap: float  # m: route points farther than this from the matched path are reported as gaps


@dataclass(frozen=True)
class Match:
    """A route matched on the tracks: edges in running order (index, forward), gaps (m along the route)."""

    edges: list[tuple[int, bool]]
    gaps: list[tuple[float, float]]


def signed_offsets(points: Sequence[Point], route: LineString) -> list[tuple[float, float]]:
    """(position along the route, signed distance) of points: positive left of the route, negative right."""
    out: list[tuple[float, float]] = []
    for x, y in points:
        s = route.project(ShapelyPoint(x, y))
        a = route.interpolate(max(s - 1.0, 0.0))
        b = route.interpolate(min(s + 1.0, route.length))
        tx, ty = b.x - a.x, b.y - a.y
        foot = route.interpolate(s)
        side = math.copysign(1.0, tx * (y - foot.y) - ty * (x - foot.x))
        out.append((s, side * math.hypot(x - foot.x, y - foot.y)))
    return out


def densified(coords: Sequence[Point], step: float = 5.0) -> list[Point]:
    """Points every `step` m along a polyline, vertices included (offsets measured along long straights)."""
    out: list[Point] = [coords[0]]
    for (ax, ay), (bx, by) in itertools.pairwise(coords):
        n = max(1, math.ceil(math.hypot(bx - ax, by - ay) / step))
        out += [(ax + (bx - ax) * i / n, ay + (by - ay) * i / n) for i in range(1, n + 1)]
    return out


def runs_along(track: LineString, route: LineString) -> bool:
    """Whether a track runs the same way as the route where they meet (direction at the track middle)."""
    middle = track.interpolate(track.length / 2)
    a = track.interpolate(max(track.length / 2 - 1.0, 0.0))
    b = track.interpolate(min(track.length / 2 + 1.0, track.length))
    s = route.project(middle)
    c = route.interpolate(max(s - 1.0, 0.0))
    d = route.interpolate(min(s + 1.0, route.length))
    return (b.x - a.x) * (d.x - c.x) + (b.y - a.y) * (d.y - c.y) >= 0


def edge_cost(edge: Edge, route: LineString, forward: bool, settings: MatchSettings) -> float | None:
    """Cost of running along an edge in one direction for a route, None when the edge runs against it."""
    coords = edge.coords if forward else edge.coords[::-1]
    if not runs_along(LineString(coords), route):
        return None  # against the route: a tram does not run backwards through a crossover
    every = signed_offsets(densified(coords), route)
    # the track beyond the first or last stop (a terminus track) is not off the route
    inside = [(s, d) for s, d in every if 0.0 < s < route.length]
    samples = inside or every
    length = LineString(coords).length
    mean = sum(abs(d) for _, d in samples) / len(samples)
    left = sum(max(0.0, d * -RIGHT_SIDE) for _, d in samples) / len(samples)
    return length * (1 + settings.offset_cost * mean + settings.wrong_side_cost * left)


def match_route(route_pts: Sequence[Point], edges: Sequence[Edge], settings: MatchSettings) -> Match:
    """The cheapest chain of tracks from the start of a route to its end (Dijkstra on the edges near it)."""
    route = LineString(route_pts)
    tree = STRtree([LineString(e.coords) for e in edges])
    near: list[int] = tree.query(route.buffer(settings.reach)).tolist()
    arcs: dict[int, list[tuple[int, int, bool, float]]] = {}
    starts: dict[int, float] = {}
    ends: dict[int, float] = {}
    start, end = ShapelyPoint(route_pts[0]), ShapelyPoint(route_pts[-1])
    # the ends are looked for on the first and last stretches only: a route that comes back near its start
    # (a loop, the other track) would otherwise project a track end far along it
    head = substring(route, 0.0, settings.end_reach)
    tail = substring(route, route.length - settings.end_reach, route.length)
    for k in sorted(near):
        e = edges[k]
        line = LineString(e.coords)
        if line.distance(route) > settings.reach:
            continue
        ahead, back = directions(e.tags)
        for forward, allowed in ((True, ahead), (False, back)):
            cost = edge_cost(e, route, forward, settings) if allowed else None
            if cost is None:
                continue
            a, b = (e.a, e.b) if forward else (e.b, e.a)
            arcs.setdefault(a, []).append((b, k, forward, cost))
            first, last = (
                ShapelyPoint(e.coords[0 if forward else -1]),
                ShapelyPoint(e.coords[-1 if forward else 0]),
            )
            # an edge running past the first stop starts the path; else a track end on the first stretch
            if line.distance(start) < settings.reach:
                starts[a] = 0.0
            elif head.distance(first) < settings.reach:
                starts[a] = min(starts.get(a, math.inf), head.project(first) * settings.skip_cost)
            if line.distance(end) < settings.reach:
                ends[b] = 0.0
            elif tail.distance(last) < settings.reach:
                ends[b] = min(ends.get(b, math.inf), (tail.length - tail.project(last)) * settings.skip_cost)
    path = cheapest_path(arcs, starts, ends)
    return Match(path, coverage_gaps(route, [edges[k] for k, _ in path], settings.gap))


def cheapest_path(
    arcs: dict[int, list[tuple[int, int, bool, float]]], starts: dict[int, float], ends: dict[int, float]
) -> list[tuple[int, bool]]:
    """Edges (index, forward) of the cheapest path from a start node to an end node, [] when none. Each start
    and end node carries the cost of the route it leaves out, so the path does not stop short."""
    sink = -1  # virtual node reached from every end node
    best: dict[int, float] = dict(starts)
    back: dict[int, tuple[int, int, bool]] = {}
    queue = [(cost, n) for n, cost in sorted(starts.items())]
    heapq.heapify(queue)
    while queue:
        cost, node = heapq.heappop(queue)
        if cost > best.get(node, math.inf):
            continue
        if node == sink:
            node = back[sink][0]
            path: list[tuple[int, bool]] = []
            while node in back:
                node, k, forward = back[node]
                path.append((k, forward))
            return path[::-1]
        steps = [*arcs.get(node, [])]
        if node in ends:
            steps.append((sink, -1, True, ends[node]))
        for nxt, k, forward, step in steps:
            if cost + step < best.get(nxt, math.inf):
                best[nxt] = cost + step
                back[nxt] = (node, k, forward)
                heapq.heappush(queue, (cost + step, nxt))
    return []


def lead_in(
    path: Sequence[tuple[int, bool]], edges: Sequence[Edge], reach: float, max_turn: float
) -> list[tuple[int, bool]]:
    """The tracks running straight into the start of a matched path, in running order, until they reach
    `reach` m: the match starts near the first stop, often past its platform, and the tram must stand behind
    it at the start of a service. Each track arrives at the next one turning less than `max_turn`
    (rad), in a direction it allows; the walk stops at a track end or a track already on the path."""
    if not path:
        return []
    used = {k for k, _ in path}
    lead: list[tuple[int, bool]] = []
    k, forward = path[0]
    length = 0.0
    while length < reach:
        coords = edges[k].coords if forward else edges[k].coords[::-1]
        node = edges[k].a if forward else edges[k].b
        leaving = math.atan2(coords[1][1] - coords[0][1], coords[1][0] - coords[0][0])
        best: tuple[int, bool] | None = None
        best_turn = max_turn
        for j, edge in enumerate(edges):
            if j in used:
                continue
            ahead, back = directions(edge.tags)
            for runs_forward, allowed, end in ((True, ahead, edge.b), (False, back, edge.a)):
                if not allowed or end != node:
                    continue
                (ax, ay), (bx, by) = (edge.coords[-2:]) if runs_forward else (edge.coords[1], edge.coords[0])
                arriving = math.atan2(by - ay, bx - ax)
                turn = abs(math.remainder(leaving - arriving, math.tau))
                if turn < best_turn:
                    best, best_turn = (j, runs_forward), turn
        if best is None:
            break
        lead.append(best)
        used.add(best[0])
        length += LineString(edges[best[0]].coords).length
        k, forward = best
    return lead[::-1]


def coverage_gaps(route: LineString, path: Sequence[Edge], gap: float) -> list[tuple[float, float]]:
    """Stretches (m along the route) farther than `gap` m from the matched tracks, sampled every metre."""
    if not path:
        return [(0.0, route.length)]
    tracks = shapely.union_all([LineString(e.coords) for e in path])
    along = np.linspace(0.0, route.length, max(2, math.ceil(route.length) + 1))
    far = distances(tracks, interpolate(route, along)) > gap
    out: list[tuple[float, float]] = []
    start: float | None = None
    for s, is_far in zip(along.tolist(), far.tolist(), strict=True):
        if is_far and start is None:
            start = s
        elif not is_far and start is not None:
            out.append((start, s))
            start = None
    if start is not None:
        out.append((start, route.length))
    # the first and last points of a GTFS shape may stand a few metres off the track (on the stop): not a gap
    return [(a, b) for a, b in out if b - a > END_SLACK or 0.0 < a < b < route.length]


def stop_platform(
    track: LineString, spot: ShapelyPoint, platforms: STRtree, reach: float, beside: float
) -> int | None:
    """Index of the platform of a stop within `reach` m of its timetable position; None without one.

    GTFS gives one position for both tracks of a terminus, on the platform of the departures: the nearest
    platform only counts within `beside` m of the track of the route, not across another track."""
    nearest = platforms.query_nearest(spot, max_distance=reach).tolist()
    if not nearest:
        return None
    first = int(nearest[0])
    shapes: list[BaseGeometry] = platforms.geometries.tolist()
    if track.distance(shapes[first]) <= beside:
        return first
    around: list[int] = platforms.query(spot, predicate='dwithin', distance=reach).tolist()
    along = [p for p in around if track.distance(shapes[p]) <= beside]
    return min(along, key=lambda p: (spot.distance(shapes[p]), p), default=first)


def platform_side(track: LineString, s: float, platform: BaseGeometry) -> str:
    """Side of a platform ('left' or 'right') seen from a tram running along `track` at `s` m."""
    a = track.interpolate(max(s - 1.0, 0.0))
    b = track.interpolate(min(s + 1.0, track.length))
    foot = track.interpolate(s)
    target = nearest_points(platform, foot)[0]
    cross = (b.x - a.x) * (target.y - foot.y) - (b.y - a.y) * (target.x - foot.x)
    return 'left' if cross > 0 else 'right'


def track_level(tags: dict[str, str]) -> int:
    """0 on the ground, 1 on a bridge, 2 in a tunnel (OSM `bridge`, `tunnel`)."""
    if tags.get('bridge', 'no') != 'no':
        return 1
    if tags.get('tunnel', 'no') not in ('no', 'building_passage'):
        return 2
    return 0


def speed_limit(tags: dict[str, str]) -> int:
    """Speed limit of a track in km/h from its OSM `maxspeed` (a number, or a number with km/h or mph), 0
    when it is missing or not a number (`signals`, `walk`...)."""
    match = re.fullmatch(r'\s*(\d+(?:\.\d+)?)\s*(km/h|kmh|mph)?\s*', tags.get('maxspeed', ''))
    if not match:
        return 0
    value = float(match.group(1)) * (1.609344 if match.group(2) == 'mph' else 1.0)
    return round(value)


def split_line(coords: Sequence[Point], longest: float) -> list[list[Point]]:
    """A polyline cut into pieces of at most `longest` m (each drawn with the tile of its first point)."""
    line = LineString(coords)
    count = max(1, math.ceil(line.length / longest))
    return [
        [
            (float(x), float(y))
            for x, y in substring(line, line.length * k / count, line.length * (k + 1) / count).coords
        ]
        for k in range(count)
    ]


def pole_positions(
    coords: Sequence[Point],
    spacing: float,
    offset: float,
    tracks: BaseGeometry | None = None,
    clearance: float = 0.0,
) -> list[tuple[float, float, float]]:
    """Overhead-line poles every `spacing` m along a track, `offset` m to its right: (x, y, heading).

    A pole closer than `clearance` to a track of `tracks` (another track of a double track, a junction)
    goes to the left of its track instead, and is left out when the left is taken too (#179)."""
    line = LineString(coords)
    out: list[tuple[float, float, float]] = []
    s = spacing / 2
    while s < line.length:
        a = line.interpolate(max(s - 1.0, 0.0))
        b = line.interpolate(min(s + 1.0, line.length))
        heading = math.atan2(b.y - a.y, b.x - a.x)
        p = line.interpolate(s)
        for side in (1.0, -1.0):
            x, y = p.x + side * offset * math.sin(heading), p.y - side * offset * math.cos(heading)
            if tracks is None or tracks.distance(ShapelyPoint(x, y)) >= clearance:
                out.append((x, y, heading))
                break
        s += spacing
    return out


def clear_platform(platform: BaseGeometry, tracks: BaseGeometry, clearance: float, width: float) -> Polygon:
    """A platform as an area kept `clearance` m from every track axis (#179).

    An OSM platform drawn as a line usually follows its edge along the track: it becomes a band `width` m
    wide on the side of the line away from the nearest track. The largest piece left is kept; a platform
    with nothing left keeps its shape."""
    if isinstance(platform, Polygon):
        area: Polygon = platform
    elif isinstance(platform, LineString) and platform.length > 0:
        middle = platform.interpolate(0.5, normalized=True)
        ahead = platform.interpolate(min(platform.project(middle) + 0.5, platform.length))
        behind = platform.interpolate(max(platform.project(middle) - 0.5, 0.0))
        near = nearest_points(tracks, middle)[0]
        # left of the line when the cross product of its direction and the way to the track is negative
        cross = (ahead.x - behind.x) * (near.y - middle.y) - (ahead.y - behind.y) * (near.x - middle.x)
        area = platform.buffer(width if cross < 0 else -width, single_sided=True)
    else:
        raise TypeError(f'unexpected platform: {platform.geom_type}')
    # a few segments per quarter circle, pushed out so that their chords stay `clearance` away
    segments = 4
    reach = clearance / math.cos(math.pi / (4 * segments))
    parts = polygon_parts(area.difference(tracks.buffer(reach, quad_segs=segments)))
    if not parts:
        return area
    return Polygon(max(parts, key=lambda q: q.area).exterior.coords)
