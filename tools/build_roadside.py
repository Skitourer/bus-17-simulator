"""Builds data/grenoble/roadside.json: the road signs and the parked cars beside the roads (ADR 0025).

Usage:  uv run python tools/build_roadside.py      (after build_streets.py: nothing stands on its buildings,
                                                    trees, crossings and platforms)
Data (c) OpenStreetMap contributors, ODbL (Geofabrik extract, tools/osm.py, ADR 0015).
Logic: tools/roadside.py.

Output (local frame of the lines):
  { "attribution": ...,
    "names": ["stop", "give_way", "one_way", "no_entry", "50", ...],   kinds of signs, a number: a speed limit
    "signs": { "i_j": [name, x, y, heading, ...] },     x, y in decimetres relative to the tile origin;
                                                        heading of its readers, in milliradians
    "cars": { "i_j": [x, y, heading, ...] },            middle of each parked car
    "walk": [edge, side, start, end, beyond, ...] }     where people pass behind parked cars: road (index
                                                        in roads.json), side (1 right, -1 left), stretch along
                                                        it and distance from its carriageway, in decimetres
"""

import math
import os
from collections import defaultdict
from collections.abc import Iterable, Sequence
from itertools import pairwise
from typing import Any, Literal, cast

from geo import Point, Projection, make_proj
from lines import LINES_DIR, corridor, read_lines, world_routes
from osm import Element, Selector, elements
from roads import HIGHWAY_REGEX, Way, highway_base, split_ways
from roadside import (
    OCCUPANCY,
    Car,
    Detour,
    Orientation,
    Side,
    Sign,
    Spread,
    bay_cars,
    bends,
    chance,
    detour_of,
    is_street,
    joined,
    junction_room,
    limit_signs,
    may_park,
    oneway_signs,
    orientation_of,
    parking_side,
    points_of,
    priority_way,
    roads_at,
    sign_at,
    spaced,
    tagged_cars,
)
from shapely import LineString, Polygon, STRtree
from shapely import Point as ShapelyPoint
from shapely.geometry.base import BaseGeometry
from shapes import polygon_parts
from sources import ROOT, progress, read_json, write_json
from streets import RoadEdge, load_edges

DATA = os.path.join(ROOT, 'data', 'grenoble')
TILES = os.path.join(DATA, 'tiles')
OUT = os.path.join(DATA, 'roadside.json')
SAME_ROAD = 1.0  # m between a road of roads.json, simplified to 0.3 m, and its OSM way
SAME_HEADING = 0.35  # rad between them
NODE_REACH = 1.0  # m from a stop or give-way node to its road
BAY_ROAD = 12.0  # m from a mapped bay to its road
BAYS = ('street_side', 'lane')
# m kept free around a parked car
BUILDING_ROOM = 1.0  # people pass between it and the wall
WALL_ROOM = 0.2  # between a wall and the people who pass behind a parked car
TREE_ROOM = 0.4
CROSSING_ROOM = 5.0  # Code de la route R417-11: no parking within 5 m before a crossing
STOP_ROOM = 20.0  # an 18 m bus along the kerb of its stop
RAIL_ROOM = 2.0  # half a 2.65 m tram and a margin
TRAIN_ROOM = 3.0
OTHER_ROAD_ROOM = 0.3
ROUTE_ROOM = (
    2.8  # from the axis of a bus or tram route: half a 2.55 m bus, its lane and its overhang in bends
)
BEND_ROOM = 5.0  # the same in the bends of a line, where a bus swings wide
SIGN_ROOM = 0.6
TILE_EDGE = 6.0  # m from the edge of a tile where the shapes of the next one matter


def within(tree: STRtree, shape: BaseGeometry, distance: float) -> list[int]:
    """Indices of the shapes of a tree within `distance` m of a shape."""
    return cast(list[int], tree.query(shape, predicate='dwithin', distance=distance).tolist())


def turned(a: float, b: float) -> float:
    """Angle between two headings, 0..pi."""
    return abs(math.remainder(a - b, math.tau))


def heading_at(line: LineString, s: float) -> float:
    p, q = line.interpolate(max(0.0, s - 0.5)), line.interpolate(min(line.length, s + 0.5))
    return math.atan2(q.y - p.y, q.x - p.x)


def tags_of_roads(edges: Sequence[RoadEdge], ways: Sequence[Way]) -> list[tuple[dict[str, str], bool]]:
    """The OSM tags of each road of roads.json and whether its way runs the other way: the way passing through
    its middle in its direction."""
    _, pieces = split_ways(ways)
    lines = [LineString(p.coords) for p in pieces]
    tree = STRtree(lines)
    out: list[tuple[dict[str, str], bool]] = []
    for e in edges:
        line = LineString(e.coords)
        middle = line.interpolate(line.length / 2)
        heading = heading_at(line, line.length / 2)
        best: tuple[float, dict[str, str], bool] | None = None
        for j in within(tree, middle, SAME_ROAD):
            apart = turned(heading, heading_at(lines[j], lines[j].project(middle)))
            if min(apart, math.pi - apart) > SAME_HEADING:
                continue
            d = lines[j].distance(middle)
            if best is None or d < best[0]:
                best = (d, pieces[j].tags, apart > math.pi / 2)
        out.append((best[1], best[2]) if best else ({}, False))
    return out


def priority_signs(
    edges: Sequence[RoadEdge], tree: STRtree, nodes: Iterable[Element], ways: Sequence[Way], to_xy: Projection
) -> list[Sign]:
    """The stop and give-way signs, at their OSM nodes."""
    through: dict[int, tuple[Way, int]] = {n: (w, i) for w in ways for i, n in enumerate(w.nodes)}
    junctions = {node for node, met in roads_at(edges).items() if len(met) >= 3}
    out: list[Sign] = []
    for el in nodes:
        point = ShapelyPoint(to_xy(el['lat'], el['lon']))
        found = [k for k in within(tree, point, NODE_REACH) if is_street(edges[k])]
        if len(found) != 1 or el['id'] not in through:
            continue  # on no road, or on the junction itself: no way to tell whom it stops
        k = found[0]
        e = edges[k]
        line = LineString(e.coords)
        s = line.project(point)
        way, i = through[el['id']]
        a, b = way.coords[max(0, i - 1)], way.coords[min(len(way.coords) - 1, i + 1)]
        same = turned(heading_at(line, s), math.atan2(b[1] - a[1], b[0] - a[0])) < math.pi / 2
        direction = el['tags'].get('direction')
        if direction in ('forward', 'backward') and not same:
            direction = 'backward' if direction == 'forward' else 'forward'
        to: Side = priority_way(direction, s, line.length, (e.a in junctions, e.b in junctions))
        out.append(sign_at(e, el['tags']['highway'], s, to))
    return out


def candidates(
    edges: Sequence[RoadEdge],
    tagged: Sequence[tuple[dict[str, str], bool]],
    bays: Sequence[Element],
    xy: Projection,
) -> list[Car]:
    """Every place where a car could park, the mapped bays first."""
    clear = junction_room(edges)
    lines = [LineString(e.coords) for e in edges]
    parkable = [k for k, e in enumerate(edges) if may_park(e)]
    tree = STRtree([lines[k] for k in parkable])
    out: list[Car] = []
    for el in bays:
        ring = [xy(g['lat'], g['lon']) for g in el.get('geometry', [])]
        if len(ring) < 4:
            continue
        # a ring that crosses itself is mended, maybe in several pieces: the largest is the bay
        pieces = polygon_parts(Polygon(ring).buffer(0))
        if not pieces:
            continue
        bay = max(pieces, key=lambda piece: piece.area)
        near = [parkable[k] for k in within(tree, bay, BAY_ROAD)]
        for k in near:
            for car in bay_cars(edges[k], k, bay, orientation_of(el['tags'].get('orientation')), clear):
                # beside its nearest road only
                place = ShapelyPoint(car.x, car.y)
                if min(near, key=lambda j: lines[j].distance(place) - edges[j].width / 2) == k:
                    out.append(car)
    for k in parkable:
        tags, reverse = tagged[k]
        sides: tuple[tuple[Side, Literal['left', 'right']], ...] = ((1, 'right'), (-1, 'left'))
        for side, name in sides:
            seen = name if not reverse else 'left' if name == 'right' else 'right'
            way: Orientation | None = parking_side(tags, seen)
            if way:
                out += tagged_cars(edges[k], k, side, way, clear)
    return out


class Obstacles:
    """What no parked car or sign may stand on, from the tiles."""

    def __init__(self) -> None:
        index = read_json(os.path.join(TILES, 'index.json'))
        self.x0, self.y0, self.size = float(index['x0']), float(index['y0']), float(index['size'])
        self.keys = set(index['tiles'])
        self.loaded: dict[tuple[int, int], Shapes] = {}
        self.buildings = STRtree(self.all_buildings(index['tiles']))

    def tile(self, x: float, y: float) -> tuple[int, int]:
        return int((x - self.x0) // self.size), int((y - self.y0) // self.size)

    def origin(self, i: int, j: int) -> Point:
        return self.x0 + i * self.size, self.y0 + j * self.size

    def all_buildings(self, keys: Sequence[str]) -> list[Polygon]:
        """The buildings of every tile: a large one reaches far into the tiles next to its own."""
        out: list[Polygon] = []
        for key in keys:
            i, j = map(int, key.split('_'))
            tile: dict[str, Any] = read_json(os.path.join(TILES, f't_{key}.json'))
            for _h, _kind, _style, _rise, _roof, *ring in tile['buildings']:
                out.append(Polygon(points_of(ring, *self.origin(i, j))))
        return out

    def walled(self, shape: BaseGeometry, room: float) -> bool:
        """Whether a building stands within `room` m."""
        return bool(within(self.buildings, shape, room))

    def load(self, i: int, j: int) -> 'Shapes':
        """The shapes of a tile."""
        if (i, j) in self.loaded:
            return self.loaded[(i, j)]
        found = self.loaded[(i, j)] = Shapes()
        if f'{i}_{j}' in self.keys:
            tile: dict[str, Any] = read_json(os.path.join(TILES, f't_{i}_{j}.json'))
            ox, oy = self.origin(i, j)
            for x, y in points_of(tile['trees'], ox, oy):
                found.add(ShapelyPoint(x, y), TREE_ROOM, 0.3)
            for ring in tile['crossings']:
                found.add(Polygon(points_of(ring, ox, oy)), CROSSING_ROOM, 0.0)
            for rings in tile['water']:
                found.add(Polygon(points_of(rings[0], ox, oy)), OTHER_ROAD_ROOM, 0.1)
            for flat in tile['rails']:
                found.add(LineString(points_of(flat, ox, oy)), RAIL_ROOM, RAIL_ROOM)
            for flat in tile['platforms']:
                found.add(LineString(points_of(flat, ox, oy)), OTHER_ROAD_ROOM, 0.1)
            for x, y, *_ in tile['poles']:
                found.add(ShapelyPoint(ox + x / 10, oy + y / 10), TREE_ROOM, 0.3)
        found.tree = STRtree(found.shapes)
        return found

    def forget(self, x: float) -> None:
        """Drop the tiles well to the west of `x`: the places come from west to east."""
        before = self.tile(x - 2 * TILE_EDGE, 0.0)[0]
        self.loaded = {key: shapes for key, shapes in self.loaded.items() if key[0] >= before}

    def blocks(self, shape: BaseGeometry, sign: bool = False) -> bool:
        """Whether something of the tiles is too near a car, or a sign."""
        if self.walled(shape, 0.1 if sign else BUILDING_ROOM):
            return True
        x0, y0, x1, y1 = shape.bounds
        i0, j0 = self.tile(x0 - TILE_EDGE, y0 - TILE_EDGE)
        i1, j1 = self.tile(x1 + TILE_EDGE, y1 + TILE_EDGE)
        return any(self.load(i, j).near(shape, sign) for i in range(i0, i1 + 1) for j in range(j0, j1 + 1))


class Shapes:
    """The shapes of a tile, with the room each one keeps free of cars and of signs."""

    def __init__(self) -> None:
        self.shapes: list[BaseGeometry] = []
        self.rooms: list[tuple[float, float]] = []
        self.tree = STRtree([])

    def add(self, shape: BaseGeometry, car: float, sign: float) -> None:
        self.shapes.append(shape)
        self.rooms.append((car, sign))

    def near(self, shape: BaseGeometry, sign: bool) -> bool:
        return any(
            self.shapes[k].distance(shape) < self.rooms[k][sign]
            for k in within(self.tree, shape, CROSSING_ROOM)
        )


def lines_of(data: dict[str, Any]) -> list[LineString]:
    """The train tracks of map.json."""
    return [LineString(points_of(flat)) for flat in data['lines'].get('rail', [])]


def main() -> None:
    edges = load_edges(read_json(os.path.join(DATA, 'roads.json')))
    limits: list[int] = read_json(os.path.join(DATA, 'roads.json'))['maxspeed']
    routes = world_routes()
    area = corridor(routes)
    to_xy, _ = make_proj(*read_json(os.path.join(LINES_DIR, 'index.json'))['origin'])
    print('Panneaux et stationnement OSM...')
    ways = [
        Way(el['id'], el['nodes'], [to_xy(g['lat'], g['lon']) for g in el['geometry']], el.get('tags', {}))
        for el in elements([Selector('way', 'highway', HIGHWAY_REGEX)], area, to_xy)
        if 'geometry' in el and highway_base(el.get('tags', {}))
    ]
    priority = elements([Selector('node', 'highway', '^(stop|give_way)$')], area, to_xy)
    bays = [
        el
        for el in elements([Selector('way', 'parking', f'^({"|".join(BAYS)})$')], area, to_xy)
        if el['tags'].get('amenity') == 'parking'
    ]
    tagged = tags_of_roads(edges, ways)
    print(f'{sum(1 for tags, _ in tagged if tags)} troncons sur {len(edges)} retrouves dans OSM')

    lines = [LineString(e.coords) for e in edges]
    tree = STRtree(lines)
    obstacles = Obstacles()
    train = STRtree(lines_of(read_json(os.path.join(DATA, 'map.json'))))
    names = [tags.get('name', '') for tags, _ in tagged]
    stops = priority_signs(edges, tree, priority, ways, to_xy)
    wanted = [*stops, *limit_signs(edges, limits), *oneway_signs(edges, names)]

    def on_road(shape: BaseGeometry, own: int, room: float) -> bool:
        """Whether a shape stands on a carriageway on the ground or on a bridge, its own left out."""
        for k in within(tree, shape, 20.0):
            if (
                k != own
                and edges[k].level != 'tunnel'
                and lines[k].distance(shape) < edges[k].width / 2 + room
            ):
                return True
        return False

    signs: list[Sign] = []
    for sign in sorted(spaced(wanted), key=lambda one: one.x):
        obstacles.forget(sign.x)
        post = ShapelyPoint(sign.x, sign.y)
        if not on_road(post, -1, 0.2) and not obstacles.blocks(post, sign=True):
            signs.append(sign)
    print(f'{len(signs)} panneaux ({len(wanted)} releves, dont {len(stops)} stops et cedez-le-passage)')

    halts = STRtree(
        [
            ShapelyPoint(stop['x'], stop['y'])
            for line in read_lines()
            for route in line['routes']
            for stop in route['stops']
        ]
    )
    # by segments, each once: lines share their streets, and a whole line is slow to measure from
    steps = {tuple(sorted(pair)) for route in routes for pair in pairwise(route) if pair[0] != pair[1]}
    paths = STRtree([LineString(pair) for pair in sorted(steps)])
    turns = STRtree([bend for route in routes for bend in bends(route)])
    posts = STRtree([ShapelyPoint(sign.x, sign.y) for sign in signs])
    places = candidates(edges, tagged, bays, to_xy)
    # the mapped bays come first and keep their place against the tags of their street
    taken = Spread()
    free: list[Car] = []
    for car in places:
        outline = car.outline()
        if not taken.near(outline, 0.2):
            taken.add(outline)
            free.append(car)
    cars: list[Car] = []
    detours: list[Detour] = []
    obstacles.loaded.clear()
    for n, car in enumerate(sorted(free, key=lambda one: one.x)):
        if n % 500 == 0:
            progress('voitures garees', n, len(free))
        if chance(car.x, car.y) >= OCCUPANCY:
            continue
        outline = car.outline()
        middle = ShapelyPoint(car.x, car.y)
        obstacles.forget(car.x)
        if (
            within(halts, middle, STOP_ROOM)
            or within(paths, outline, ROUTE_ROOM)
            or within(turns, outline, BEND_ROOM)
            or within(train, outline, TRAIN_ROOM)
            or within(posts, outline, SIGN_ROOM)
            or on_road(outline, car.edge, OTHER_ROAD_ROOM)
            or lines[car.edge].distance(outline) < edges[car.edge].width / 2 + OTHER_ROAD_ROOM / 2
            or obstacles.blocks(outline)
        ):
            continue
        detour = detour_of(car, edges[car.edge])
        if detour:
            if obstacles.walled(detour.path(edges[car.edge]), WALL_ROOM):
                continue  # nobody could pass behind it
            detours.append(detour)
        cars.append(car)
    progress('voitures garees', len(free), len(free))
    print(f'{len(cars)} voitures garees ({len(places)} places relevees)')

    walk = joined(detours, lambda one: not obstacles.walled(one.path(edges[one.edge]), WALL_ROOM))
    print(f'{len(walk)} contournements a pied')

    kinds = ['stop', 'give_way', 'one_way', 'no_entry']
    kinds += sorted({s.name for s in signs if s.name.isdigit()}, key=int)
    write_json(
        OUT,
        {
            'attribution': '© contributeurs OpenStreetMap (ODbL)',
            'names': kinds,
            'signs': by_tile(obstacles, [(s.x, s.y, s.heading, [kinds.index(s.name)]) for s in signs]),
            'cars': by_tile(obstacles, [(c.x, c.y, c.heading, []) for c in cars]),
            'walk': [
                v
                for d in walk
                for v in (d.edge, d.side, round(d.start * 10), round(d.end * 10), round(d.beyond * 10))
            ],
        },
    )


def by_tile(grid: Obstacles, places: Sequence[tuple[float, float, float, list[int]]]) -> dict[str, list[int]]:
    """Flat records [..., x, y, heading] of each tile, in decimetres from its origin and milliradians."""
    out: defaultdict[tuple[int, int], list[int]] = defaultdict(list)
    for x, y, heading, head in places:
        i, j = grid.tile(x, y)
        if f'{i}_{j}' not in grid.keys:
            continue
        ox, oy = grid.origin(i, j)
        out[(i, j)] += [*head, round((x - ox) * 10), round((y - oy) * 10), round(heading * 1000)]
    return {f'{i}_{j}': out[(i, j)] for i, j in sorted(out)}


if __name__ == '__main__':
    main()
