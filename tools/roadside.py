"""Pure logic of the street furniture: which road signs and parked cars stand beside the roads (ADR 0025).

Signs come from the stop and give-way nodes, the speed limits and the one-way streets of OpenStreetMap; the
parked cars from its `parking:*` tags and its mapped bays (no network, no files).
"""

import hashlib
import math
from collections import defaultdict
from collections.abc import Callable, Iterable, Mapping, Sequence
from dataclasses import dataclass, replace
from typing import Literal

import numpy as np
from geo import Point
from shapely import LineString, Polygon
from shapely import Point as ShapelyPoint
from shapely.geometry.base import BaseGeometry
from streets import RoadEdge

type Side = Literal[1, -1]  # right or left of the road, seen from its start to its end
type Orientation = Literal['parallel', 'diagonal', 'perpendicular']

# m: the cars of the traffic (traffic.carLength and carWidth in src/settings/game.json)
CAR_LENGTH, CAR_WIDTH = 4.3, 1.8
# m along the kerb for one car: bays of NF P91-100 are 2.3 to 2.5 m wide, and about 5 m long plus the room to
# leave along a street; a 45 degree bay takes 2.5 m / sin(45 degrees)
SLOT: dict[Orientation, float] = {'parallel': 5.8, 'diagonal': 3.5, 'perpendicular': 2.5}
ANGLE: dict[Orientation, float] = {'parallel': 0.0, 'diagonal': math.pi / 4, 'perpendicular': math.pi / 2}
KERB_GAP = 0.3  # m between the carriageway and a parked car: the street lights stand on the kerb
PERPENDICULAR_BAY = 3.8  # m: an untagged bay at least this deep holds cars at right angles to the road
BAY_REACH = 15.0  # m from the axis of a road to the far side of a bay
BAY_SHIFT = 2.5  # m a car may be moved off a carriageway drawn wider than the real one
BAY_SHARE = 0.7  # share of a car that must stand in the mapped bay
OCCUPANCY = 0.8  # share of the bays with a car in them (assumption: a busy town street)
JUNCTION_GAP = 6.0  # m kept free beyond a junction: 5 m before a crossing (Code de la route R417-11)
SERVICE_GAP = 3.0  # m kept free beyond a private access (R417-10: no parking before an entrance)
BEND_REACH = 25.0  # m: a bend and the length of two buses that straighten after it
BEND_TURN = 0.4  # rad over twice BEND_REACH: a radius under 125 m
BEND_STEP = 2.5  # m between two headings of a line

SIDEWALK = 1.6  # m from the carriageway to where people walk (pedestrians.sidewalkOffset in game.json)
WALK_ROOM = 0.5  # m between a parked car and the people who pass it
DETOUR_STEP = 1.0  # m between two points of the way around a car
DETOUR_GAP = 8.0  # m between two cars passed in one go: a free bay and its margins
ROW_TOLERANCE = 0.5  # m: cars of a row stand as far from the road as one another

SIGN_SETBACK = 0.7  # m from the carriageway to a sign: IISR 1st part, art. 8 (0.7 m to the edge of the panel)
SIGN_AFTER = 8.0  # m after a junction where a sign for the street begins
SIGN_ROOM = 2.5  # m between two signs
DIVIDED_ANGLE = math.pi / 3  # rad between the two carriageways of a road where it divides
NOT_STREETS = ('service', 'busway')
STANDARD_LIMITS = (20, 30, 40, 50, 60, 70, 80, 90, 100, 110, 130)

PARKED = ('lane', 'street_side', 'on_kerb', 'half_on_kerb', 'yes', 'on_street')
FORBIDDEN = ('no_parking', 'no_stopping', 'no_standing')


@dataclass(frozen=True)
class Car:
    """A parked car: its centre (m), its heading (rad) and the road it stands beside."""

    x: float
    y: float
    heading: float
    edge: int
    side: Side

    def outline(self) -> Polygon:
        """The rectangle it covers."""
        return rectangle(self.x, self.y, self.heading, CAR_LENGTH, CAR_WIDTH)


@dataclass(frozen=True)
class Sign:
    """A sign: its name, its place (m) and the heading of the drivers who read it (rad)."""

    name: str
    x: float
    y: float
    heading: float


def rectangle(x: float, y: float, heading: float, length: float, width: float) -> Polygon:
    """Rectangle around (x, y), its length along `heading`."""
    c, s = math.cos(heading), math.sin(heading)
    return Polygon(
        [
            (x + c * a - s * b, y + s * a + c * b)
            for a, b in (
                (-length / 2, -width / 2),
                (length / 2, -width / 2),
                (length / 2, width / 2),
                (-length / 2, width / 2),
            )
        ]
    )


def chance(x: float, y: float) -> float:
    """A share 0..1 drawn from a place: the same at every build."""
    digest = hashlib.sha256(f'{x:.1f},{y:.1f}'.encode()).digest()
    return int.from_bytes(digest[:4], 'big') / 2**32


def parking_side(tags: Mapping[str, str], side: Literal['left', 'right']) -> Orientation | None:
    """How cars park on one side of a street from its tags: `parking:<side>` (OSM wiki "Street parking"), else
    the older `parking:lane:<side>`; None without parking, or when it is mapped apart (`separate`)."""

    def value(key: str) -> str | None:
        return tags.get(key.replace('*', side), tags.get(key.replace('*', 'both')))

    if value('parking:*:restriction') in FORBIDDEN or value('parking:condition:*') in FORBIDDEN:
        return None
    kind = value('parking:*')
    if kind is not None:
        return orientation_of(value('parking:*:orientation')) or 'parallel' if kind in PARKED else None
    return orientation_of(value('parking:lane:*'))


def orientation_of(value: str | None) -> Orientation | None:
    """A tagged orientation, None when it is not one."""
    if value == 'parallel' or value == 'diagonal' or value == 'perpendicular':
        return value
    return None


def at(line: LineString, s: float, lateral: float = 0.0) -> tuple[float, float, float]:
    """Point at `s` m along a line and `lateral` m to its right, with the heading of the line there."""
    a, b = line.interpolate(max(0.0, s - 0.5)), line.interpolate(min(line.length, s + 0.5))
    heading = math.atan2(b.y - a.y, b.x - a.x)
    p = line.interpolate(s)
    return p.x + math.sin(heading) * lateral, p.y - math.cos(heading) * lateral, heading


def car_depth(orientation: Orientation) -> float:
    """Room a car takes across the street."""
    angle = ANGLE[orientation]
    return CAR_LENGTH * math.sin(angle) + CAR_WIDTH * math.cos(angle)


def slots(start: float, end: float, orientation: Orientation) -> list[float]:
    """Middles of the bays that fit between two distances along a road, centred between them."""
    count = int((end - start) // SLOT[orientation])
    first = (start + end - (count - 1) * SLOT[orientation]) / 2
    return [first + k * SLOT[orientation] for k in range(count)]


def parked(line: LineString, k: int, s: float, side: Side, lateral: float, way: Orientation) -> Car:
    """The car at `s` along road `k`: along the traffic of its side, or nose to the kerb."""
    x, y, heading = at(line, s, side * lateral)
    if side < 0:
        heading += math.pi
    # seen from its own side, the kerb is on the right
    return Car(x, y, math.remainder(heading - ANGLE[way], math.tau), k, side)


def free_range(edge: RoadEdge, length: float, clear: Mapping[int, float]) -> tuple[float, float]:
    """Distances along a road between which cars may park, `clear` giving the room kept at each junction."""
    return clear.get(edge.a, 0.0), length - clear.get(edge.b, 0.0)


def junction_room(edges: Sequence[RoadEdge]) -> dict[int, float]:
    """Room (m) kept free of cars around each junction, from its middle: half its widest road and a margin."""
    around: defaultdict[int, list[RoadEdge]] = defaultdict(list)
    for e in edges:
        around[e.a].append(e)
        around[e.b].append(e)
    out: dict[int, float] = {}
    for node, met in around.items():
        if len(met) < 3:
            continue
        streets = [e for e in met if e.cls != 'service']
        gap = JUNCTION_GAP if len(streets) >= 3 else SERVICE_GAP
        out[node] = max(e.width for e in met) / 2 + gap
    return out


def may_park(edge: RoadEdge) -> bool:
    """Whether cars may stand beside a road: a street on the ground, no expressway, slip road, roundabout or
    bus road."""
    return (
        edge.level == 'ground'
        and edge.cls != 'busway'
        and not edge.flags & {'expressway', 'link', 'roundabout', 'passage'}
    )


def tagged_cars(
    edge: RoadEdge, k: int, side: Side, way: Orientation, clear: Mapping[int, float]
) -> list[Car]:
    """The cars along one side of a street whose tags tell that they park there."""
    line = LineString(edge.coords)
    lateral = edge.width / 2 + KERB_GAP + car_depth(way) / 2
    start, end = free_range(edge, line.length, clear)
    return [parked(line, k, s, side, lateral, way) for s in slots(start, end, way)]


def bay_cars(
    edge: RoadEdge, k: int, bay: Polygon, tagged: Orientation | None, clear: Mapping[int, float]
) -> list[Car]:
    """The cars of a mapped bay beside a road, pushed off the carriageway where the game draws it wider."""
    line = LineString(edge.coords)
    along = [line.project(p) for p in map(ShapelyPoint, bay.exterior.coords)]
    first, last = free_range(edge, line.length, clear)
    start, end = max(min(along), first), min(max(along), last)
    if end <= start:
        return []
    middle = (start + end) / 2
    side: Side = 1 if _across(line, middle, 1, bay) else -1
    span = _across(line, middle, side, bay)
    if span is None:
        return []
    way = tagged or ('perpendicular' if span[1] - span[0] >= PERPENDICULAR_BAY else 'parallel')
    nearest = edge.width / 2 + KERB_GAP + car_depth(way) / 2
    out: list[Car] = []
    for s in slots(start, end, way):
        span = _across(line, s, side, bay)
        if span is None:
            continue
        real = (span[0] + span[1]) / 2
        there = parked(line, k, s, side, real, way).outline()
        if there.intersection(bay).area < BAY_SHARE * there.area or nearest - real > BAY_SHIFT:
            continue
        out.append(parked(line, k, s, side, max(real, nearest), way))
    return out


def _across(line: LineString, s: float, side: Side, bay: Polygon) -> tuple[float, float] | None:
    """Distances from the axis of a road to the near and far sides of a bay, straight across it at `s`."""
    x, y, _ = at(line, s)
    fx, fy, _ = at(line, s, side * BAY_REACH)
    cut = LineString([(x, y), (fx, fy)]).intersection(bay)
    if cut.is_empty:
        return None
    near = cut.distance(ShapelyPoint(x, y))
    far = BAY_REACH - cut.distance(ShapelyPoint(fx, fy))
    return (near, far) if far > near else None


class Spread:
    """Shapes already placed, found by square cells, to keep the next ones off them."""

    def __init__(self, cell: float = 10.0) -> None:
        self.cell = cell
        self.cells: defaultdict[tuple[int, int], list[BaseGeometry]] = defaultdict(list)

    def _keys(self, shape: BaseGeometry, margin: float) -> list[tuple[int, int]]:
        x0, y0, x1, y1 = (v / self.cell for v in shape.buffer(margin).bounds)
        return [
            (i, j)
            for i in range(math.floor(x0), math.floor(x1) + 1)
            for j in range(math.floor(y0), math.floor(y1) + 1)
        ]

    def near(self, shape: BaseGeometry, margin: float) -> bool:
        """Whether a shape already placed lies within `margin` m."""
        return any(
            other.distance(shape) < margin for key in self._keys(shape, margin) for other in self.cells[key]
        )

    def add(self, shape: BaseGeometry) -> None:
        for key in self._keys(shape, 0.0):
            self.cells[key].append(shape)


# ------------------------------------------------------------------ signs


def sign_at(edge: RoadEdge, name: str, s: float, way: Side) -> Sign:
    """A sign at `s` m along a road, on the right of the drivers going to its end (1) or its start (-1)."""
    x, y, heading = at(LineString(edge.coords), s, way * (edge.width / 2 + SIGN_SETBACK))
    return Sign(name, x, y, math.remainder(heading if way > 0 else heading + math.pi, math.tau))


def drives(edge: RoadEdge, way: Side) -> bool:
    """Whether the traffic of a road goes to its end (1) or its start (-1)."""
    if 'oneway_reverse' in edge.flags:
        return way < 0
    return way > 0 or not edge.flags & {'oneway', 'roundabout'}


def entered_from(edge: RoadEdge, way: Side) -> int:
    """The node where the drivers going `way` enter a road."""
    return edge.a if way > 0 else edge.b


def left_by(edge: RoadEdge, way: Side) -> int:
    """The node where the drivers going `way` leave a road."""
    return edge.b if way > 0 else edge.a


WAYS: tuple[Side, Side] = (1, -1)


def roads_at(edges: Sequence[RoadEdge]) -> dict[int, list[int]]:
    """Indices of the roads at each node."""
    out: defaultdict[int, list[int]] = defaultdict(list)
    for k, e in enumerate(edges):
        out[e.a].append(k)
        if e.b != e.a:
            out[e.b].append(k)
    return out


def is_street(edge: RoadEdge) -> bool:
    """A public road on the ground, where signs are drawn."""
    return edge.level == 'ground' and edge.cls not in NOT_STREETS


def after_junction(length: float) -> float:
    """Distance from its start of the sign that opens a road: near the middle of a short one."""
    return min(SIGN_AFTER, length / 2)


def limit_signs(edges: Sequence[RoadEdge], limits: Sequence[int]) -> list[Sign]:
    """Speed limit signs where the drivers enter a road from others that all have another known limit."""
    out: list[Sign] = []
    met = roads_at(edges)
    for k, e in enumerate(edges):
        if not is_street(e) or limits[k] not in STANDARD_LIMITS or 'roundabout' in e.flags:
            continue
        for way in WAYS:
            if not drives(e, way):
                continue
            node = entered_from(e, way)
            before = [
                limits[j]
                for j in met[node]
                if j != k
                and edges[j].cls not in NOT_STREETS
                and any(drives(edges[j], w) and left_by(edges[j], w) == node for w in WAYS)
            ]
            if not before or 0 in before or limits[k] in before:
                continue
            s = after_junction(LineString(e.coords).length)
            out.append(sign_at(e, str(limits[k]), s if way > 0 else LineString(e.coords).length - s, way))
    return out


def is_one_way(edge: RoadEdge) -> bool:
    """A road with traffic in one direction, roundabouts left out."""
    return bool(edge.flags & {'oneway', 'oneway_reverse'}) and 'roundabout' not in edge.flags


def heading_from(edge: RoadEdge, node: int) -> float:
    """Heading of a road as it leaves one of its end nodes."""
    a, b = (edge.coords[0], edge.coords[1]) if node == edge.a else (edge.coords[-1], edge.coords[-2])
    return math.atan2(b[1] - a[1], b[0] - a[0])


def divided(edge: RoadEdge, other: RoadEdge, node: int) -> bool:
    """Whether two one-way roads leaving `node` side by side, with opposite traffic, are the two
    carriageways of one road."""
    apart = abs(math.remainder(heading_from(edge, node) - heading_from(other, node), math.tau))
    way: Side = 1 if drives(edge, 1) else -1
    back: Side = 1 if drives(other, 1) else -1
    return apart < DIVIDED_ANGLE and (entered_from(edge, way) == node) == (left_by(other, back) == node)


def oneway_signs(edges: Sequence[RoadEdge], names: Sequence[str]) -> list[Sign]:
    """One-way signs where a one-way street begins, and no-entry signs where it ends, facing the drivers who
    would enter it. The carriageways of a divided road get none."""
    out: list[Sign] = []
    met = roads_at(edges)
    for k, e in enumerate(edges):
        if not is_street(e) or not is_one_way(e) or e.flags & {'link', 'expressway'}:
            continue
        way: Side = 1 if drives(e, 1) else -1
        against: Side = -1 if way > 0 else 1
        length = LineString(e.coords).length
        room = after_junction(length)
        ends: tuple[tuple[int, str, float, Side], ...] = (
            (entered_from(e, way), 'one_way', room, way),
            (left_by(e, way), 'no_entry', length - room, against),
        )
        for node, name, s, reader in ends:
            others = [j for j in met[node] if j != k]
            same = [j for j in others if is_one_way(edges[j]) and names[j] == names[k]]
            # carried on by the next piece of the same street, or one half of a divided road
            if not others or any(not divided(e, edges[j], node) for j in same):
                continue
            if any(is_one_way(edges[j]) and divided(e, edges[j], node) for j in others):
                continue
            out.append(sign_at(e, name, s if way > 0 else length - s, reader))
    return out


def priority_way(direction: str | None, s: float, length: float, junctions: tuple[bool, bool]) -> Side:
    """Drivers a stop or give-way node speaks to: `direction` from OSM, else those going to the nearest end
    that is a junction."""
    if direction == 'forward':
        return 1
    if direction == 'backward':
        return -1
    to_start, to_end = junctions
    if to_start != to_end:
        return 1 if to_end else -1
    return 1 if s > length / 2 else -1


def spaced(signs: Sequence[Sign], room: float = SIGN_ROOM) -> list[Sign]:
    """The signs in their order of importance, without those that would stand against an earlier one."""
    kept: defaultdict[tuple[int, int], list[Sign]] = defaultdict(list)
    out: list[Sign] = []
    for sign in signs:
        i, j = math.floor(sign.x / room), math.floor(sign.y / room)
        around = [o for di in (-1, 0, 1) for dj in (-1, 0, 1) for o in kept.get((i + di, j + dj), [])]
        if any(math.hypot(o.x - sign.x, o.y - sign.y) < room for o in around):
            continue
        kept[(i, j)].append(sign)
        out.append(sign)
    return out


def bends(route: Sequence[Point], reach: float = BEND_REACH) -> list[LineString]:
    """The stretches of a line where it turns by more than BEND_TURN between `reach` m before and after: a bus
    swings wide there, and straightens only once past the bend."""
    if len(route) < 2:
        return []
    line = LineString(route)
    count = int(line.length // BEND_STEP)
    # all at once: long lines take minutes point by point
    xs, ys = np.array([p[0] for p in route]), np.array([p[1] for p in route])
    lengths = np.concatenate(([0.0], np.cumsum(np.hypot(np.diff(xs), np.diff(ys)))))
    along = np.arange(count + 1) * BEND_STEP
    ahead_x, ahead_y = np.interp(along + 0.5, lengths, xs), np.interp(along + 0.5, lengths, ys)
    back_x, back_y = np.interp(along - 0.5, lengths, xs), np.interp(along - 0.5, lengths, ys)
    headings: list[float] = np.arctan2(ahead_y - back_y, ahead_x - back_x).tolist()
    span = round(reach / BEND_STEP)
    out: list[LineString] = []
    run: list[Point] = []
    for k in range(count + 1):
        before, after = headings[max(0, k - span)], headings[min(count, k + span)]
        if abs(math.remainder(after - before, math.tau)) > BEND_TURN:
            p = line.interpolate(k * BEND_STEP)
            run.append((p.x, p.y))
        else:
            out += [LineString(run)] if len(run) >= 2 else []
            run = []
    return out + ([LineString(run)] if len(run) >= 2 else [])


@dataclass(frozen=True)
class Detour:
    """Where people leave the sidewalk of a street to pass behind parked cars: from `start` to `end` along the
    road they walk `beyond` m from the carriageway, and they come back to the sidewalk at 45 degrees."""

    edge: int
    side: Side
    start: float
    end: float
    beyond: float

    def path(self, edge: RoadEdge) -> LineString:
        """The way people walk, from the sidewalk back to the sidewalk."""
        line = LineString(edge.coords)
        aside = max(0.0, self.beyond - SIDEWALK)
        first, last = max(0.0, self.start - aside), min(line.length, self.end + aside)
        steps = max(1, math.ceil((last - first) / DETOUR_STEP))
        stops = {first + (last - first) * k / steps for k in range(steps + 1)}
        stops |= {s for s in (self.start, self.end) if first < s < last}
        points: list[Point] = []
        for s in sorted(stops):
            away = max(self.start - s, s - self.end, 0.0)
            x, y, _ = at(line, s, self.side * (edge.width / 2 + self.beyond - min(away, aside)))
            points.append((x, y))
        return LineString(points)


def detour_of(car: Car, edge: RoadEdge) -> Detour | None:
    """The way around a car standing on the sidewalk; None when people pass in front of it, or do not walk
    along that road."""
    if not is_street(edge):
        return None
    line = LineString(edge.coords)
    corners = [ShapelyPoint(corner) for corner in car.outline().exterior.coords]
    across = [line.distance(corner) - edge.width / 2 for corner in corners]
    if min(across) >= SIDEWALK + WALK_ROOM or max(across) + WALK_ROOM <= SIDEWALK:
        return None
    along = [line.project(corner) for corner in corners]
    return Detour(car.edge, car.side, min(along), max(along), max(across) + WALK_ROOM)


def joined(detours: Iterable[Detour], clear: Callable[[Detour], bool]) -> list[Detour]:
    """The detours of cars in a row made one, so that nobody weaves between them, where `clear` accepts it."""
    out: list[Detour] = []
    for one in sorted(detours, key=lambda d: (d.edge, d.side, d.start)):
        last = out[-1] if out else None
        if (
            last
            and (last.edge, last.side) == (one.edge, one.side)
            and one.start - last.end <= DETOUR_GAP
            and abs(one.beyond - last.beyond) <= ROW_TOLERANCE
        ):
            both = replace(last, end=max(last.end, one.end), beyond=max(last.beyond, one.beyond))
            if clear(both):
                out[-1] = both
                continue
        out.append(one)
    return out


def points_of(flat: Sequence[float], ox: float = 0.0, oy: float = 0.0) -> list[Point]:
    """Points in metres of a flat list in decimetres relative to (ox, oy)."""
    return [(ox + flat[k] / 10, oy + flat[k + 1] / 10) for k in range(0, len(flat) - 1, 2)]
