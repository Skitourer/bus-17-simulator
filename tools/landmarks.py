"""Landmarks drawn by hand in the game (#16): the Bastille cable car, the walls and buildings of the Bastille
fort and the stations, the Tour Perret, the Collégiale Saint-André, the cathedral and the town hall, and
the Stade des Alpes, the Porte de France, the Porte Saint-Laurent, the Halle Sainte-Claire, the churches
and the Hôtel de Lesdiguières (#298), read from OpenStreetMap
elements with wall heights from the IGN BD TOPO. Pure functions; local frame in metres."""

import math
from collections.abc import Callable, Sequence
from dataclasses import asdict, dataclass, replace
from itertools import pairwise
from typing import Any

import shapely
from geo import Point, Projection, join_rings
from shapely import LineString, MultiPolygon, Polygon, unary_union
from shapely import Point as ShapelyPoint
from shapely.geometry.base import BaseGeometry
from shapely.ops import substring

# OSM ways and node of the landmarks (stable identifiers, checked on 2026-11-28)
CABLE_CAR_WAY = 342018458  # aerialway=cable_car "Bastille", lower station first
TOWER_WAY = 28696571  # man_made=tower "Tour Perret", outline of its base
FORT_NODE = 2876574205  # historic=fort "Fort de la Bastille"
WALL_REACH = 700.0  # m around the fort where the city walls belong to the Bastille fortifications


def geometry(element: dict[str, Any], to_xy: Projection) -> list[Point]:
    """Local points of an Overpass element with `out geom` (a node gives one point)."""
    if 'geometry' in element:
        points = [(g['lat'], g['lon']) for g in element['geometry']]
    else:
        points = [(element['lat'], element['lon'])]
    return [(round(x, 1), round(y, 1)) for x, y in (to_xy(lat, lon) for lat, lon in points)]


def centroid(points: Sequence[Point]) -> Point:
    """Mean of the points of a ring (its closing point counted once)."""
    ring = list(points[:-1]) if len(points) > 1 and points[0] == points[-1] else list(points)
    return sum(p[0] for p in ring) / len(ring), sum(p[1] for p in ring) / len(ring)


def landmarks(elements: Sequence[dict[str, Any]], to_xy: Projection) -> dict[str, Any]:
    """The landmarks document: the cable car line (stations at its ends, pylons at its inner vertices more
    than 30 m from them), the tower (centre and base radius) and the walls of the fort."""
    by_key = {(e['type'], e['id']): e for e in elements}
    cable = geometry(by_key[('way', CABLE_CAR_WAY)], to_xy)
    inner = [p for p in cable[1:-1] if min(_dist(p, cable[0]), _dist(p, cable[-1])) > 30]
    base = geometry(by_key[('way', TOWER_WAY)], to_xy)
    cx, cy = centroid(base)
    radius = max(_dist(p, (cx, cy)) for p in base)
    fort = geometry(by_key[('node', FORT_NODE)], to_xy)[0]
    walls = [
        geometry(e, to_xy)
        for e in elements
        if e['type'] == 'way' and e.get('tags', {}).get('barrier') == 'city_wall'
    ]
    near = [w for w in walls if min(_dist(p, fort) for p in w) <= WALL_REACH and len(w) >= 2]
    return {
        'cable_car': {'name': 'Bastille', 'stations': [cable[0], cable[-1]], 'pylons': inner},
        'towers': [{'name': 'Tour Perret', 'x': round(cx, 1), 'y': round(cy, 1), 'radius': round(radius, 1)}],
        'walls': near,
    }


def _dist(a: Point, b: Point) -> float:
    return ((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2) ** 0.5


@dataclass(frozen=True)
class Foot:
    """The bottom of the walls of a building, up to `height` (m), in a `style` of its own."""

    style: str
    height: float


@dataclass(frozen=True)
class Part:
    """How to draw one OSM building: `style` of its walls (a key of WALLS in src/hd2d/monuments.js), on a
    `foot` of another style if any, `roof` (flat, gabled) and `rise` of a gabled roof, `cover` of the roof (a
    key of COVERS there), `height` of its walls (None: the tallest BD TOPO building inside it). A tower stands
    on it: `tower`, another OSM element, or with `has_tower` its tallest BD TOPO building, in `tower_style`,
    on a `tower_foot`, `tower_height` high (None: from the BD TOPO), under `tower_cover`, with a `spire`
    above."""

    osm: tuple[str, int]
    style: str
    roof: str = 'flat'
    rise: float = 0.0
    cover: str = 'flat'
    height: float | None = None
    foot: Foot | None = None
    tower: tuple[str, int] | None = None
    has_tower: bool = False
    tower_style: str = ''
    tower_height: float | None = None
    tower_cover: str = 'flat'
    tower_foot: Foot | None = None
    spire: float = 0.0


@dataclass(frozen=True)
class Site:
    """Every BD TOPO building inside an OSM area, drawn in one `style` with flat roofs of one `cover`, except
    the `others`: a point inside each of them (m, local frame), its style and its cover."""

    osm: tuple[str, int]
    style: str
    cover: str = 'flat'
    others: tuple[tuple[Point, str, str], ...] = ()

    def materials(self, building: Polygon) -> tuple[str, str]:
        """Style and cover of one building of the site."""
        for point, style, cover in self.others:
            if building.contains(ShapelyPoint(point)):
                return style, cover
        return self.style, self.cover


# Wall heights from the BD TOPO unless given; spires from the sources cited. Materials of the walls from the
# photographs cited in the `monuments` group of game.json, of the roofs from the IGN aerial images (#127).
PARTS: tuple[Part, ...] = (
    # Collégiale Saint-André: brick, its bell tower 56 m to the top of its stone spire (tourist office)
    Part(
        ('way', 32622734),
        'brick',
        'gabled',
        6.0,
        'slate',
        has_tower=True,
        tower_style='brick',
        tower_cover='stone',
        spire=23.0,
    ),
    # Cathédrale Notre-Dame and its porch bell tower (OSM bell_tower), brick over a stone foot up to
    # half of it (Wikimedia Commons, File:Grenoble_-_Cathédrale_Notre-Dame.jpg), and Saint-Hugues
    Part(
        ('way', 33695011),
        'brick',
        'gabled',
        5.0,
        'tile',
        tower=('way', 1460551638),
        tower_style='brick',
        tower_cover='tile',
        tower_foot=Foot('stone', 14.0),
        spire=4.0,
    ),
    Part(('way', 1227262391), 'pale_brick', 'gabled', 4.0, 'tile'),
    # town hall (Novarina, 1967): a low block and its 46.5 m tower (OSM building part), a curtain wall
    Part(
        ('relation', 80393),
        'concrete',
        cover='gravel',
        tower=('way', 236256896),
        tower_style='curtain',
        tower_height=46.5,
        tower_cover='pale',
    ),
    # cable car stations: glazed over a dark ground floor on the quay, white concrete at the fort
    Part(('way', 32502225), 'glass', height=10.0, foot=Foot('sheeting', 4.0)),
    Part(('way', 66619998), 'openings', cover='pale', height=10.0),
    # buildings of the fort (no BD TOPO there: outside the corridor of the buildings); heights estimated
    Part(('way', 66620681), 'stone', 'gabled', 4.0, 'pale', height=10.0),
    Part(('way', 66621162), 'stone', cover='turf', height=8.0),
    Part(('way', 66621465), 'stone', 'gabled', 3.0, 'pale', height=6.0),
    Part(('way', 66619276), 'stone', cover='pale', height=6.0),
    Part(('way', 66619444), 'stone', cover='pale', height=6.0),
    Part(('way', 66620290), 'shelter', height=4.0),
    Part(('way', 66621243), 'shelter', height=4.0),
    # the three towers of the Ile Verte (1967), 28 storeys and 98 m high (OSM building parts; PSS-Archi
    # FR-38185-2859) on a 5 m base (their min_height); the BD TOPO holds only the base
    *(
        Part(
            ('way', outline),
            'white_concrete',
            cover='pale',
            height=5.0,
            tower=('way', part),
            tower_style='white_concrete',
            tower_height=98.0,
            tower_cover='pale',
        )
        for outline, part in ((33756314, 233263821), (33756315, 233263819), (33756316, 233263820))
    ),
)
SITES: tuple[Site, ...] = (
    Site(
        ('way', 383545858),
        'cladding',
        'gravel',
        (
            ((-1842.0, -487.0), 'cladding', 'flat'),
            ((-1827.0, -450.0), 'cladding', 'flat'),
            ((-1808.0, -477.0), 'cladding', 'flat'),
            ((-1831.0, -528.0), 'openings', 'pale'),
        ),
    ),
)
DEFAULT_HEIGHT = 10.0  # m, walls of a part without a BD TOPO building inside


@dataclass(frozen=True)
class Footprint:
    """A BD TOPO building: wall height (m) and outline."""

    height: float
    polygon: Polygon


def rings_of(element: dict[str, Any], to_xy: Projection) -> list[list[Point]]:
    """Outer rings of a way or of a multipolygon relation (with `out geom`)."""
    if element['type'] == 'way':
        return [geometry(element, to_xy)]
    parts = [
        [(round(x, 1), round(y, 1)) for x, y in (to_xy(g['lat'], g['lon']) for g in m['geometry'])]
        for m in element.get('members', [])
        if m.get('role') == 'outer' and 'geometry' in m
    ]
    return join_rings(parts)


def inside(area: Polygon, buildings: Sequence[Footprint]) -> list[Footprint]:
    """The BD TOPO buildings standing in an area (by a point inside each of them), tallest first."""
    found = [b for b in buildings if area.contains(b.polygon.representative_point())]
    return sorted(found, key=lambda b: -b.height)


def corners_of(footprint: Footprint) -> list[Point]:
    """Outline of a BD TOPO building as points."""
    return [(float(x), float(y)) for x, y in footprint.polygon.exterior.coords]


def block(
    ring: Sequence[Point],
    style: str,
    height: float,
    roof: str = 'flat',
    rise: float = 0.0,
    spire: float = 0.0,
    cover: str = 'flat',
    foot: Foot | None = None,
) -> dict[str, Any]:
    """One drawn block, its ring without closing point; `foot` only when it has one."""
    coords = list(ring[:-1]) if ring[0] == ring[-1] else list(ring)
    record: dict[str, Any] = {
        'style': style,
        'ring': [[round(x, 1), round(y, 1)] for x, y in coords],
        'height': round(height, 1),
        'roof': roof,
        'rise': rise,
        'cover': cover,
        'spire': spire,
    }
    if foot:
        record['foot'] = {'style': foot.style, 'height': foot.height}
    return record


def tower_block(part: Part, ring: Sequence[Point], height: float) -> dict[str, Any]:
    """The drawn block of the tower of a part."""
    return block(
        ring, part.tower_style, height, spire=part.spire, cover=part.tower_cover, foot=part.tower_foot
    )


def part_blocks(part: Part, by_key: dict[tuple[str, int], Any], to_xy: Projection, bd: Sequence[Footprint]):
    """Blocks of one part: the building, and its tower."""
    out: list[dict[str, Any]] = []
    # the BD TOPO buildings of a separate tower do not set the height of the building
    towers = (
        [Polygon(r).buffer(0) for r in rings_of(by_key[part.tower], to_xy)] if part.tower in by_key else []
    )
    for ring in rings_of(by_key[part.osm], to_xy) if part.osm in by_key else []:
        found = [
            b
            for b in inside(Polygon(ring).buffer(0), bd)
            if not any(t.contains(b.polygon.representative_point()) for t in towers)
        ]
        tower = found[0] if part.has_tower and found else None
        rest = [b for b in found if b is not tower]
        out.append(
            block(
                ring,
                part.style,
                part.height or (rest[0].height if rest else DEFAULT_HEIGHT),
                part.roof,
                part.rise,
                cover=part.cover,
                foot=part.foot,
            )
        )
        if tower is not None:
            out.append(tower_block(part, corners_of(tower), tower.height))
    if part.tower and part.tower in by_key:
        for ring in rings_of(by_key[part.tower], to_xy):
            found = inside(Polygon(ring).buffer(0), bd)
            height = part.tower_height or (found[0].height if found else DEFAULT_HEIGHT)
            out.append(tower_block(part, ring, height))
    return out


def monuments(
    elements: Sequence[dict[str, Any]], to_xy: Projection, bd: Sequence[Footprint]
) -> list[dict[str, Any]]:
    """The buildings drawn by hand: one record per drawn block."""
    by_key = {(e['type'], e['id']): e for e in elements}
    out: list[dict[str, Any]] = []
    for part in PARTS:
        out += part_blocks(part, by_key, to_xy, bd)
    for site in SITES:
        for ring in rings_of(by_key[site.osm], to_xy) if site.osm in by_key else []:
            for b in inside(Polygon(ring).buffer(0), bd):
                style, cover = site.materials(b.polygon)
                out.append(block(corners_of(b), style, b.height, cover=cover))
    return out


@dataclass(frozen=True)
class Stadium:
    """A stadium drawn by hand (#298): the OSM ways of its outline and of its pitch, its `height` (m)."""

    name: str
    outline: tuple[str, int]
    pitch: tuple[str, int]
    height: float


# Stade des Alpes (Chaix & Morel, 2008): "la hauteur du stade est de 23 mètres, son emprise au sol est de
# 144 x 191 mètres" (Wikipédia FR, Stade des Alpes; OSM height=23 too); the BD TOPO holds one 11 m block over
# the whole footprint, pitch included. Outline: OSM leisure=stadium, the outer way of the building=stadium
# relation 80400; pitch: its inner way, leisure=pitch.
STADIUMS: tuple[Stadium, ...] = (Stadium('Stade des Alpes', ('way', 25532413), ('way', 25532414), 23.0),)
STADIUM_SECTIONS = 72  # rays from the centre of the pitch, every 5°: the rounded corners stay round
# A ring of about 80 light BD TOPO structures (2-4 m high, 15-25 m², every 8 m) stands 12 to 37 m around the
# Stade des Alpes, absent from OSM: drawn plain instead of as buildings with windows
ANNEX_REACH = 40.0  # m around the outline
ANNEX_AREA = 50.0  # m², the largest light structure; bigger buildings stay ordinary buildings


def ray_exit(ring: Sequence[Point], centre: Point, angle: float) -> Point:
    """The farthest point where a ray from `centre` at `angle` (radians from east) crosses a ring."""
    dx, dy = math.cos(angle), math.sin(angle)
    best = 0.0
    for (ax, ay), (bx, by) in zip(ring, [*ring[1:], ring[0]], strict=True):
        ex, ey = bx - ax, by - ay
        det = ex * dy - ey * dx
        if abs(det) < 1e-12:
            continue
        # centre + t (dx, dy) = a + s (ex, ey)
        t = (ex * (ay - centre[1]) - ey * (ax - centre[0])) / det
        s = (dx * (ay - centre[1]) - dy * (ax - centre[0])) / det
        if t > best and -1e-9 <= s <= 1 + 1e-9:
            best = t
    return centre[0] + dx * best, centre[1] + dy * best


def sections(outline: Sequence[Point], pitch: Sequence[Point], count: int) -> list[list[float]]:
    """`count` cross-sections of a stadium, counter-clockwise: [x, y] of the pitch edge then of the outline
    on each ray from the centre of the pitch, so that the stands and the roof join them index to index."""
    centre = centroid(pitch)
    out: list[list[float]] = []
    for k in range(count):
        angle = 2 * math.pi * k / count
        px, py = ray_exit(pitch, centre, angle)
        ox, oy = ray_exit(outline, centre, angle)
        out.append([round(px, 1), round(py, 1), round(ox, 1), round(oy, 1)])
    return out


def annexes(outline: Sequence[Point], bd: Sequence[Footprint]) -> list[dict[str, Any]]:
    """The light BD TOPO structures around a stadium: {ring, height}, outside its outline, within
    ANNEX_REACH of it and at most ANNEX_AREA large."""
    area = Polygon(outline).buffer(0)
    out: list[dict[str, Any]] = []
    for b in bd:
        point = b.polygon.representative_point()
        if b.polygon.area <= ANNEX_AREA and not area.contains(point) and area.distance(point) <= ANNEX_REACH:
            out.append({'ring': block(corners_of(b), '', b.height)['ring'], 'height': round(b.height, 1)})
    return out


def stadiums(
    elements: Sequence[dict[str, Any]], to_xy: Projection, bd: Sequence[Footprint]
) -> list[dict[str, Any]]:
    """The stadiums drawn by hand: {name, height, sections, annexes}, those whose ways are among the
    elements."""
    by_key = {(e['type'], e['id']): e for e in elements}
    out: list[dict[str, Any]] = []
    for s in STADIUMS:
        if s.outline not in by_key or s.pitch not in by_key:
            continue
        outline = geometry(by_key[s.outline], to_xy)
        out.append(
            {
                'name': s.name,
                'height': s.height,
                'sections': sections(outline, geometry(by_key[s.pitch], to_xy), STADIUM_SECTIONS),
                'annexes': annexes(outline, bd),
            }
        )
    return out


@dataclass(frozen=True)
class Gate:
    """A city gate drawn by hand (#298): a block on an OSM outline of four corners (a near-rectangle is
    squared), with a passage through two opposite faces. The arched faces are edge `facade` (corner k to
    k + 1) and the opposite one, or the two edges that the OSM way `passage` crosses, `facade` then the one
    facing `outer_heading` (degrees counter-clockwise from east). Walls `height` up to the cornice, the roof
    up to `top`, `roof` "pavilion" (a steep tier then a pyramid) or "hipped", covered in `cover` (slate,
    tile); the passage `arch_width` wide and `arch_height` high to the crown of its arch, a band across the
    faces at `band` of the walls, a `pediment` above both arched faces, a `great_arch` [width, crown height]
    recessed around the passage, and `features` drawn: pilasters (with a blind arch), side_doors (both
    arched faces), bretesses and dormer (on the face `facade` only). Metres."""

    name: str
    osm: tuple[str, int]
    height: float
    top: float
    arch_width: float
    arch_height: float
    facade: int | None = None
    passage: tuple[str, int] | None = None
    outer_heading: float = 0.0
    roof: str = 'pavilion'
    cover: str = 'slate'
    band: float = 0.46
    pediment: float = 0.0
    great_arch: tuple[float, float] | None = None
    features: tuple[str, ...] = ()


# Porte de France (1620, Lesdiguières; Mérimée PA00117199, "Pavillon de la Porte de France"): 21 m high
# (Wikipédia FR, Porte de France (Grenoble); OSM height=21, source:height=survey), "pierres calcaires à patine
# blanche" (same article); the BD TOPO holds a 10.9 m block. The passage of the old road to Lyon runs
# north-west to south-east, along the Place Aristide-Briand: through edges 0 (north-west) and 2 of the OSM
# outline. The proportions of the cornice, the arch, the entablature and the pediment are measured on
# Wikimedia Commons, File:Porte_de_France_-_Grenoble_-_2011.jpg (Matthieu Riegler, CC BY 3.0), scaled to the
# 21 m and to the 11.1 m of the facade: cornice at 0.66 of the height, the arch 3.4 m wide and 3.9 m high, the
# entablature at 0.46 of the walls, the pediment 3.2 m.
PORTE_DE_FRANCE = Gate(
    'Porte de France',
    ('way', 43899570),
    13.9,
    21.0,
    3.4,
    3.9,
    facade=0,
    pediment=3.2,
    features=('pilasters',),
)
# Porte Saint-Laurent (1615, Lesdiguières; Wikipédia FR, Porte Saint-Laurent: a vaulted passage, two bretèches
# that protected the pedestrian doors, machicolations above on the outer face toward La Tronche): neither OSM
# nor Wikipédia gives a height, so the walls take the 12.8 m of its BD TOPO building (to the gutter) and the
# hipped tile roof rises at 45° over the 8.1 m face. The passage is the OSM way 244275744
# (tunnel=building_passage, highway=pedestrian), north to south; the bretèches face north, to the slope of the
# Bastille, on Wikimedia Commons, File:Porte_Saint-Laurent_-_Grenoble_-_2012.jpg (Matthieu Riegler, CC BY 3.0)
# and File:Porte_Saint_Laurent_-_Grenoble.JPG (Milky, public domain), both taken from the slope. Measured on
# the first, scaled to the 8.1 m face and the 12.8 m walls: the passage 2.3 m wide and 4.6 m high, the great
# arch 3.0 m wide up to 10.9 m, the impost band at 0.68 of the walls.
PORTE_SAINT_LAURENT = Gate(
    'Porte Saint-Laurent',
    ('way', 68283896),
    12.8,
    16.9,
    2.3,
    4.6,
    passage=('way', 244275744),
    outer_heading=90.0,
    roof='hipped',
    cover='tile',
    band=0.68,
    great_arch=(3.0, 10.9),
    features=('side_doors', 'bretesses', 'dormer'),
)
GATES: tuple[Gate, ...] = (PORTE_DE_FRANCE, PORTE_SAINT_LAURENT)
SQUARE_ENOUGH = 0.9  # outline area over its smallest rectangle: a near-rectangle is squared, not a triangle
PASSAGE_REACH = 3.0  # m, a passage way ends on the outline: lengthened to cross its squared faces
# The cornice stands 0.4 m out of the walls (gates.corniceDepth of game.json), and build_streets keeps
# 0.3 m between buildings and the carriageway (BUILDING_CLEARANCE): a gate keeps both from the drawn road.
ROAD_CLEARANCE = 0.7  # m
# The road widths of OSM are estimates (lanes x 3.25 m, see roads.py): a gate whose outline reaches over the
# drawn carriageway is moved away from it by the overlap, never more than this.
MAX_ROAD_SHIFT = 3.0  # m
ROAD_SHIFT_STEP = 0.05  # m, the shift is searched by steps of this length


def four_corners(name: str, ring: Sequence[Point]) -> list[Point]:
    """The four corners of an outline: as they are, or the smallest rectangle around a near-rectangle."""
    corners = list(ring[:-1]) if ring[0] == ring[-1] else list(ring)
    if len(corners) == 4:
        return corners
    outline = Polygon(corners)
    rectangle = outline.minimum_rotated_rectangle
    if not isinstance(rectangle, Polygon) or outline.area < SQUARE_ENOUGH * rectangle.area:
        raise ValueError(f'{name}: the outline is not close to a rectangle of 4 corners')
    return [(round(x, 1), round(y, 1)) for x, y in list(rectangle.exterior.coords)[:-1]]


def passage_facade(name: str, corners: Sequence[Point], passage: Sequence[Point], heading: float) -> int:
    """The arched face that a passage crosses and that faces `heading` best (the opposite one is arched
    too)."""
    (ax, ay), (bx, by) = passage[0], passage[-1]
    length = math.hypot(bx - ax, by - ay)
    ux, uy = (bx - ax) / length * PASSAGE_REACH, (by - ay) / length * PASSAGE_REACH
    way = LineString([(ax - ux, ay - uy), *passage[1:-1], (bx + ux, by + uy)])
    crossed = [k for k in range(4) if way.intersects(LineString([corners[k], corners[(k + 1) % 4]]))]
    if len(crossed) != 2 or (crossed[1] - crossed[0]) != 2:
        raise ValueError(f'{name}: the passage does not cross two opposite faces ({crossed})')
    cx, cy = centroid(corners)
    toward = (math.cos(math.radians(heading)), math.sin(math.radians(heading)))

    def facing(k: int) -> float:
        (ax, ay), (bx, by) = corners[k], corners[(k + 1) % 4]
        mx, my = (ax + bx) / 2 - cx, (ay + by) / 2 - cy
        return (mx * toward[0] + my * toward[1]) / math.hypot(mx, my)

    return max(crossed, key=facing)


def gate_record(gate: Gate, by_key: dict[tuple[str, int], Any], to_xy: Projection) -> dict[str, Any]:
    """The gate document: {name, ring (four corners), facade, height, top, arch: [width, height], roof, cover,
    band, pediment, great_arch: [width, height] or None, features}."""
    corners = four_corners(gate.name, geometry(by_key[gate.osm], to_xy))
    if gate.passage is not None:
        facade = passage_facade(gate.name, corners, geometry(by_key[gate.passage], to_xy), gate.outer_heading)
    elif gate.facade is not None:
        facade = gate.facade
    else:
        raise ValueError(f'{gate.name}: neither a facade nor a passage')
    return {
        'name': gate.name,
        'ring': [list(c) for c in corners],
        'facade': facade,
        'height': gate.height,
        'top': gate.top,
        'arch': [gate.arch_width, gate.arch_height],
        'roof': gate.roof,
        'cover': gate.cover,
        'band': gate.band,
        'pediment': gate.pediment,
        'great_arch': list(gate.great_arch) if gate.great_arch else None,
        'features': list(gate.features),
    }


def clear_of_road(name: str, corners: Sequence[Point], carriageway: BaseGeometry) -> list[Point]:
    """The corners moved away from the carriageway until they keep ROAD_CLEARANCE from it: straight from the
    middle of the overlap towards the middle of the gate, by the shortest shift found."""
    ring = Polygon(corners)
    if ring.distance(carriageway) >= ROAD_CLEARANCE:
        return list(corners)
    inside = ring.buffer(ROAD_CLEARANCE, join_style='mitre').intersection(carriageway)
    centre, middle = ring.centroid, inside.centroid
    dx, dy = centre.x - middle.x, centre.y - middle.y
    norm = math.hypot(dx, dy)
    if norm == 0:
        raise ValueError(f'{name}: the carriageway covers the middle of the gate')
    steps = math.ceil(MAX_ROAD_SHIFT / ROAD_SHIFT_STEP)
    for k in range(1, steps + 1):
        # one shift for every corner, at the 0.1 m of the data, so that the outline keeps its shape
        sx, sy = (round(k * ROAD_SHIFT_STEP * d / norm, 1) for d in (dx, dy))
        moved = [(round(x + sx, 1), round(y + sy, 1)) for x, y in corners]
        if Polygon(moved).distance(carriageway) >= ROAD_CLEARANCE:
            return moved
    raise ValueError(f'{name}: more than {MAX_ROAD_SHIFT} m over the carriageway')


def gates(
    elements: Sequence[dict[str, Any]], to_xy: Projection, carriageway: BaseGeometry | None = None
) -> list[dict[str, Any]]:
    """The city gates drawn by hand, those whose outline (and passage) are among the elements, kept clear
    of the carriageway when it is given."""
    by_key = {(e['type'], e['id']): e for e in elements}
    out = [
        gate_record(g, by_key, to_xy)
        for g in GATES
        if g.osm in by_key and (g.passage is None or g.passage in by_key)
    ]
    if carriageway is not None:
        for record in out:
            corners = [(x, y) for x, y in record['ring']]
            record['ring'] = [list(c) for c in clear_of_road(record['name'], corners, carriageway)]
    return out


@dataclass(frozen=True)
class Hall:
    """A covered market drawn by hand: a long body under a gabled roof with a louvred lantern along the ridge,
    glazed gables and sides above a brick plinth, and low annexes against it (m)."""

    name: str
    osm: tuple[str, int]  # outline of the body and its annexes
    plinth: float  # top of the brick plinth
    eave: float  # eaves of the long sides
    ridge: float  # top of the gables
    lantern_width: float
    lantern_height: float  # louvred band of the lantern, under its own roof
    annex_height: float


# The Halle Sainte-Claire, Hector Riondel 1874, inspired by the Halles Baltard (Wikipédia FR, Halle
# Sainte-Claire): cast-iron columns carry the roof, the brick walls do not; a lantern with wooden louvres on
# its four faces. Its BD TOPO building is 10.9 m high with a 2.9 m roof rise; the gables of Wikimedia
# Commons, File:Halle_Sainte-Claire-Grenoble.jpg (Oudetb, public domain), scaled on their doors, put the top
# of the gables near 10.9 m: the ridge at 10.9 m, the eaves 2.9 m lower. The plinth (4.4 m) scaled on the
# 18.8 m gable of File:Halles_Sainte-Claire_Grenoble.JPG (Rémih 2007, CC BY-SA 3.0), the lantern on the
# first. The OSM outline also holds the low rounded brick annex against the east gable
# (File:Halle_Sainte-Claire_été2017_abc2.jpg, Patafisik 2017, CC BY-SA 4.0), about 3 m high.
HALLE_SAINTE_CLAIRE = Hall('Halle Sainte-Claire', ('way', 32500864), 4.4, 8.0, 10.9, 3.6, 0.8, 3.0)
HALLS = (HALLE_SAINTE_CLAIRE,)
HALL_SLICE = 0.5  # m between the cross-sections of an outline along its long axis
MIN_ANNEX_AREA = 2.0  # m², smaller pieces of the outline beside the body are slivers of the squaring
MIN_ANNEX_THICKNESS = 1.0  # m, thinner pieces are slivers too


def hall_body(name: str, ring: Sequence[Point]) -> tuple[list[Point], list[list[Point]]]:
    """The body of a hall, the longest stretch of its outline (along the long axis of its smallest rectangle)
    at least SQUARE_ENOUGH of its full width, as four corners; and the annexes, the rest of the outline."""
    outline = Polygon(ring)
    rectangle = outline.minimum_rotated_rectangle
    if not isinstance(rectangle, Polygon):
        raise ValueError(f'{name}: the outline has no area')
    corners: list[Point] = [(float(x), float(y)) for x, y in list(rectangle.exterior.coords)[:4]]
    sides = [math.dist(corners[k], corners[k + 1]) for k in (0, 1)]
    k = 0 if sides[0] >= sides[1] else 1
    origin, end, across = corners[k], corners[k + 1], corners[(k + 3) % 4]
    length = sides[k]
    ax, ay = (end[0] - origin[0]) / length, (end[1] - origin[1]) / length
    nx, ny = across[0] - origin[0], across[1] - origin[1]
    steps = int(length / HALL_SLICE)
    widths: list[float] = []
    for i in range(steps + 1):
        t = min(i * HALL_SLICE, length)
        x, y = origin[0] + ax * t, origin[1] + ay * t
        widths.append(LineString([(x - nx, y - ny), (x + 2 * nx, y + 2 * ny)]).intersection(outline).length)
    full = max(widths)
    best, start = (0, 0), None
    for i, w in enumerate([*widths, 0.0]):
        if w >= SQUARE_ENOUGH * full and start is None:
            start = i
        elif w < SQUARE_ENOUGH * full and start is not None:
            best, start = max(best, (start, i - 1), key=lambda r: r[1] - r[0]), None
    if best[1] - best[0] < 2:
        raise ValueError(f'{name}: no body in the outline')
    t0, t1 = best[0] * HALL_SLICE, min(best[1] * HALL_SLICE, length)
    body = [
        (origin[0] + ax * t + nx * f, origin[1] + ay * t + ny * f)
        for t, f in ((t0, 0), (t1, 0), (t1, 1), (t0, 1))
    ]
    rest = outline.difference(Polygon(body).buffer(0.3, join_style='mitre'))
    pieces: list[Polygon] = (
        [rest]
        if isinstance(rest, Polygon)
        else [g for g in getattr(rest, 'geoms', []) if isinstance(g, Polygon)]
    )
    annexes: list[list[Point]] = []
    for piece in pieces:
        # a sliver along a slightly skewed face is no annex, however long
        if piece.area >= MIN_ANNEX_AREA and not piece.buffer(-MIN_ANNEX_THICKNESS / 2).is_empty:
            simple = piece.simplify(0.2)
            if isinstance(simple, Polygon):
                annexes.append([(round(x, 1), round(y, 1)) for x, y in list(simple.exterior.coords)[:-1]])
    return [(round(x, 1), round(y, 1)) for x, y in body], annexes


def hall_record(hall: Hall, element: dict[str, Any], to_xy: Projection) -> dict[str, Any]:
    """The hall document: {name, ring (four corners, the gables from corner 0 to 1 and 2 to 3), plinth, eave,
    ridge, lantern: [width, height], annexes: [{ring, height}]}."""
    body, annexes = hall_body(hall.name, geometry(element, to_xy))
    # the gables are the short faces: start the ring on one of them
    if math.dist(body[0], body[1]) > math.dist(body[1], body[2]):
        body = body[1:] + body[:1]
    return {
        'name': hall.name,
        'ring': [list(c) for c in body],
        'plinth': hall.plinth,
        'eave': hall.eave,
        'ridge': hall.ridge,
        'lantern': [hall.lantern_width, hall.lantern_height],
        'annexes': [{'ring': [list(c) for c in ring], 'height': hall.annex_height} for ring in annexes],
    }


def halls(
    elements: Sequence[dict[str, Any]], to_xy: Projection, keep_out: BaseGeometry | None = None
) -> list[dict[str, Any]]:
    """The halls drawn by hand whose outline is among the elements; with `keep_out` (carriageway, tram
    tracks), a hall is refused if it does not keep ROAD_CLEARANCE from it."""
    by_key = {(e['type'], e['id']): e for e in elements}
    out = [hall_record(h, by_key[h.osm], to_xy) for h in HALLS if h.osm in by_key]
    if keep_out is not None:
        for record in out:
            if Polygon(record['ring']).distance(keep_out) < ROAD_CLEARANCE:
                raise ValueError(f'{record["name"]}: closer than {ROAD_CLEARANCE} m to a road or a track')
    return out


@dataclass(frozen=True)
class ShellArm:
    """One of the four vaults of a shell roof, from its tip to the centre between two supports."""

    tip: int  # OSM node of its corner
    ridge: float  # top of its level ridge above the ground
    inner: float = 0  # a vault lower than the middle stops at this distance from the centre, 0: it runs to it


@dataclass(frozen=True)
class ShellRoof:
    """A hall under four crossing concrete vaults on four supports, drawn by hand (m)."""

    name: str
    osm: tuple[str, int]
    supports: tuple[int, int, int, int]  # OSM nodes, in ring order
    arms: tuple[ShellArm, ShellArm, ShellArm, ShellArm]  # arm k between supports k and k + 1
    foot: float  # top of the shell over its supports, above the ground
    thickness: float
    wall_foot: float  # distance from the edges of the roof to the foot of the facades
    wall_top: float  # the same under the roof, where the facades lean out
    skirt: float  # glazed ground floor under the cladding
    pier: tuple[float, float]  # block under each support: width, and length along the line to the centre


# The Palais des Sports, Robert Demartini and Pierre Junillion with the engineer Nicolas Esquillan, 1967, the
# ice stadium of the 1968 Olympics (Wikipédia FR, Palais des sports de Grenoble): cylindrical shells crossing
# at right angles over supports 95 and 65 m apart, each of two skins of 61 mm, 1.3 m apart (The Structural
# Engineer 47-5, 1969, "The Olympic Ice Stadium at Grenoble"). Read on the surface and ground models of the
# IGN LiDAR HD (Licence Ouverte 2.0): ground at 214.7 m; level ridges, 241.8 m on the north-east and
# south-west arms and in the middle, 236.6 m on the two others, which stop 16 m from the centre under the
# middle one; every section across a ridge falls as the square of the distance down to 220.0 m on the
# supports, within 0.7 m. The facades from Wikimedia Commons, File:Patinoire artistique des Jeux olympiques de
# Grenoble, 2022-03-27.jpg (Alex Sirac, CC BY-SA 4.0), the west arm: cladding leaning out over a glazed ground
# floor, set back by about 10 m at the foot and 5.5 m at the top (camera solved on the LiDAR roof, within
# 2 m); no photo of the three others was found, they are drawn alike.
# The size of the piers is estimated on the LiDAR (hedges hide them on the photo).
PALAIS_DES_SPORTS = ShellRoof(
    'Palais des Sports',
    ('way', 22981584),
    (9806497145, 9806497140, 9806497137, 9806497148),
    (
        ShellArm(247743197, 21.9, 16.0),
        ShellArm(247743199, 27.1),
        ShellArm(247743201, 21.9, 16.0),
        ShellArm(247743195, 27.1),
    ),
    foot=5.3,
    thickness=1.4,
    wall_foot=10.0,
    wall_top=5.5,
    skirt=2.8,
    pier=(4.0, 5.0),
)
SHELLS = (PALAIS_DES_SPORTS,)


def shell_rim(name: str, nodes: Sequence[int], start: int, tip: int, end: int) -> list[int]:
    """The nodes of a closed outline from one support to the next one through the tip between them."""
    ring = list(nodes[:-1])
    for turn in (ring, ring[::-1]):
        k = turn.index(start)
        run = turn[k:] + turn[:k]
        run = run[: run.index(end) + 1]
        if tip in run:
            return run
    raise ValueError(f'{name}: node {tip} is not between {start} and {end}')


def shell_record(shell: ShellRoof, element: dict[str, Any], to_xy: Projection) -> dict[str, Any]:
    """The shell roof document: {name, centre, foot, ridge, thickness, walls: [foot, top], skirt,
    pier: [width, length], arms: [{tip, rim, ridge, inner}]}, the centre where the lines between the opposite
    supports cross."""

    def at(node: int) -> list[float]:
        x, y = node_point(element, node, to_xy)
        return [round(x, 1), round(y, 1)]

    supports = [node_point(element, node, to_xy) for node in shell.supports]
    crossing = LineString([supports[0], supports[2]]).intersection(LineString([supports[1], supports[3]]))
    if crossing.is_empty:
        raise ValueError(f'{shell.name}: the lines between the supports do not cross')
    arms: list[dict[str, Any]] = []
    for k, arm in enumerate(shell.arms):
        rim = shell_rim(shell.name, element['nodes'], shell.supports[k], arm.tip, shell.supports[(k + 1) % 4])
        arms.append(
            {'tip': rim.index(arm.tip), 'rim': [at(n) for n in rim], 'ridge': arm.ridge, 'inner': arm.inner}
        )
    return {
        'name': shell.name,
        'centre': [round(crossing.centroid.x, 1), round(crossing.centroid.y, 1)],
        'foot': shell.foot,
        'ridge': max(arm.ridge for arm in shell.arms),
        'thickness': shell.thickness,
        'walls': [shell.wall_foot, shell.wall_top],
        'skirt': shell.skirt,
        'pier': list(shell.pier),
        'arms': arms,
    }


def shells(
    elements: Sequence[dict[str, Any]], to_xy: Projection, keep_out: BaseGeometry | None = None
) -> list[dict[str, Any]]:
    """The shell roofs drawn by hand whose outline is among the elements; with `keep_out` (carriageway, tram
    tracks), a roof is refused if its supports do not keep ROAD_CLEARANCE from it."""
    by_key = {(e['type'], e['id']): e for e in elements}
    out = [shell_record(s, by_key[s.osm], to_xy) for s in SHELLS if s.osm in by_key]
    if keep_out is not None:
        for record in out:
            if Polygon([arm['rim'][0] for arm in record['arms']]).distance(keep_out) < ROAD_CLEARANCE:
                raise ValueError(f'{record["name"]}: closer than {ROAD_CLEARANCE} m to a road or a track')
    return out


Spot = Point | int  # a place in the frame of a composite, or an OSM node of its outline


@dataclass(frozen=True)
class Prism:
    """A volume of a composite building: walls of one skin on a ring, flat on top. Its walls may lean in by
    `taper` from its foot to its top (m, negative: out), and its top may slope, at `tops` over each corner."""

    ring: tuple[Spot, ...]
    top: float
    skin: str  # 'panel', 'glass', 'stone', 'metal', 'white', 'concrete', 'slate' or 'solar'
    foot: float | None = None  # None: it stands on the ground
    taper: float = 0.0
    tops: tuple[float, ...] = ()


@dataclass(frozen=True)
class Pane:
    """A window on a wall, from its left to its right end seen from outside, or a strip of a drawing:
    windows between coloured fins, tall doors, a stair climbing along the wall, tinted glass between light
    mullions, fluted concrete, or the white or dark letters of `text`."""

    left: Spot
    right: Spot
    foot: float
    top: float
    skin: str = 'glass'  # 'glass', 'fins', 'doors', 'stairs', 'tinted', 'flutes', 'letters' or 'dark_letters'
    text: str = ''  # what the letters read


@dataclass(frozen=True)
class Vault:
    """A flat curved roof on glazed sides, its ridge halfway between corners 0-1 and 2-3."""

    ring: tuple[Spot, Spot, Spot, Spot]
    foot: float
    eave: float
    ridge: float


@dataclass(frozen=True)
class Composite:
    """A modern building drawn by hand as volumes set in its own frame: u along a facade, v into the building
    (m); heights above the ground in front of the origin. Without an outline (`osm` None), it is set in the
    frame of the world, its heights above the ground at `level`. The buildings of the data whose centre lies
    in a volume or in `cover` are left out: the centre of a bent building may lie beside it."""

    name: str
    osm: tuple[str, int] | None
    origin: int  # OSM nodes: the frame starts here,
    along: int  # its u axis points there
    prisms: tuple[Prism, ...]
    panes: tuple[Pane, ...] = ()
    vaults: tuple[Vault, ...] = ()
    level: Point = (0.0, 0.0)
    cover: tuple[Spot, ...] = ()


def slab(u0: float, u1: float, v0: float, v1: float) -> tuple[Point, Point, Point, Point]:
    """A rectangle along the axes of the frame."""
    return ((u0, v0), (u1, v0), (u1, v1), (u0, v1))


def skylight(u0: float, u1: float, v0: float, v1: float, foot: float, top: float) -> tuple[Prism, Prism]:
    """A glazed skylight under its flat metal roof."""
    ring = slab(u0, u1, v0, v1)
    return Prism(ring, top - 0.3, 'glass', foot), Prism(ring, top, 'metal', top - 0.3)


# The Musée de Grenoble, Olivier and Antoine Félix-Faure and Philippe Macary (Groupe 6), 1994 (Wikipédia FR,
# Musée de Grenoble). Every height and every edge that is not an OSM node is read on the IGN LiDAR HD (Licence
# Ouverte 2.0), above the lawn at 213.4 m: the great hall and its ten skylights, two in each 15 m bay; the
# gallery bent along the quay behind its parapet; the long vaulted roof between the hall and the north-east
# rooms; the entrance under its overhanging roof, the low glazed restaurant before it; the wing along the
# sports ground. The skins, the windows of the quay and the dark joints between the bays from Wikimedia
# Commons: File:Musee Grenoble.JPG, File:GRENOBLE25.JPG (entrance, Simdaperce 2007, CC BY-SA 3.0),
# File:Grenoble - Musee.jpg (quay) and File:Musée de Grenoble.JPG (from above, Milky 2008, CC BY-SA 3.0).
# The windows are placed on the photos within about 2 m. The wing stops 5 m short of its real end, where the
# carriageway of the game runs.
HALL_BAY = 15.0
QUAY = (335614343, 335614337, 335614323, 34960566, 9040319177, 9040319179, 9040319178, 34960564)
QUAY_END = (12102791881, 12102791882, 34960563)
MUSEE_DE_GRENOBLE = Composite(
    'Musée de Grenoble',
    ('way', 5107373),
    335614340,
    34960568,
    prisms=(
        Prism(slab(0, 73.5, 0, 37.5), 13.9, 'panel'),
        *(
            prism
            for bay in range(5)
            for start in (1.5, 7.9)
            for prism in skylight(bay * HALL_BAY + start, bay * HALL_BAY + start + 4.0, 1.5, 35.5, 13.9, 16.7)
        ),
        Prism((*QUAY, *QUAY_END, (-8.0, 78.0), (0.0, 78.0), (0.0, -0.1)), 14.0, 'panel'),
        Prism(slab(-4, 0, 5, 75), 14.8, 'metal', 14.0),
        Prism(slab(14.7, 73.5, 52.5, 73), 15.8, 'panel'),
        Prism(slab(14.7, 73.5, 73, 79.9), 12.6, 'panel'),
        Prism(slab(0, 14.7, 52.5, 72), 5.3, 'panel'),
        Prism(((73.5, 17.9), (105.0, 17.9), (96.5, 82.0), (73.5, 73.0)), 13.8, 'panel'),
        Prism(((74.0, 18.4), (104.5, 18.4), (96.0, 81.5), (74.0, 72.5)), 16.3, 'glass', 13.8),
        Prism(((73.5, 16.2), (107.5, 16.2), (97.0, 84.0), (73.5, 75.0)), 17.0, 'metal', 16.3),
        Prism((335614351, 335614350, 34960569, 335614347, (93.3, 17.9), (75.0, 17.9)), 2.4, 'panel'),
        Prism((335614351, 335614350, 34960569, 335614347, (93.3, 17.9), (75.0, 17.9)), 7.5, 'glass', 2.4),
        Prism(((74.8, 5.3), (84.0, 6.2), (95.0, 9.3), (107.0, 16.2), (74.8, 16.2)), 8.1, 'metal', 7.5),
        Prism(((74.0, 79.9), (97.5, 79.9), (83.0, 121.0), (81.5, 133.5), (74.0, 133.5)), 11.2, 'panel'),
        *(
            Prism(slab(77.5, u1, v0, v0 + 2.6), 13.7, 'metal', 11.2)
            for v0, u1 in (
                (82.6, 90.0),
                (88.6, 87.5),
                (94.6, 86.0),
                (102.8, 84.0),
                (108.8, 82.5),
                (114.8, 82.0),
            )
        ),
    ),
    panes=(
        # the two tall windows at the river end of the lawn front
        Pane((3.0, 0.0), (6.5, 0.0), 1.5, 10.0),
        Pane((8.0, 0.0), (11.5, 0.0), 1.5, 10.0),
        # the dark base of the lawn front and the joints between its bays
        Pane((0.0, 0.0), (73.5, 0.0), 0.0, 1.0),
        *(Pane((bay * HALL_BAY - 0.6, 0.0), (bay * HALL_BAY, 0.0), 1.0, 13.9) for bay in range(1, 5)),
        # the ribbon and the bay window over the restaurant
        Pane((79.0, 17.9), (92.5, 17.9), 9.9, 11.0),
        Pane((96.0, 17.9), (104.0, 17.9), 9.2, 12.4),
        Pane((94.0, 17.9), (104.5, 17.9), 1.5, 6.5),
        # the strip under the parapet of the quay
        *(Pane(QUAY[k + 1], QUAY[k], 12.6, 13.3) for k in range(1, 7)),
        # its five tall windows
        Pane((-22.77, 16.51), (-22.15, 15.49), 4.0, 9.0),
        Pane((-28.0, 27.06), (-27.56, 25.94), 4.0, 9.0),
        Pane((-31.45, 38.08), (-31.15, 36.92), 4.0, 9.0),
        Pane((-33.42, 49.6), (-33.31, 48.4), 4.0, 9.0),
        Pane((-34.39, 60.6), (-34.29, 59.4), 4.0, 9.0),
    ),
    vaults=(Vault(((-3.0, 39.5), (93.0, 39.5), (93.0, 52.5), (-3.0, 52.5)), 13.9, 18.6, 19.4),),
)
# A modern building of grey concrete with coloured fins between its windows: a street front, a long wing with
# tall doors, a hall under a curved roof, a low glazed pavilion with eight sides and a tower with balconies.
# Every edge and height is read on the IGN LiDAR HD (Licence Ouverte 2.0), above the ground at 217.4 m; the
# windows, the doors and the colours are placed on photos, within about 1 m. The north side of the long wing
# is estimated.
FINS_WING = ((-6749.0, -3866.3), (-6644.2, -3867.4))  # the south front of the long wing, from west to east
FINS_DOORS = 18
FINS_DOOR = 5.2  # m, from one pillar to the next


def fins_wing(along: float, out: float = 0.0) -> Point:
    """A point `along` the south front of the long wing, `out` of it (m)."""
    (x0, y0), (x1, y1) = FINS_WING
    length = math.dist(*FINS_WING)
    ux, uy = (x1 - x0) / length, (y1 - y0) / length
    return x0 + ux * along + uy * out, y0 + uy * along - ux * out


def fins_pillar(number: int) -> Prism:
    """One of the pillars between the doors."""
    middle = 4.4 + number * FINS_DOOR
    ring = tuple(
        fins_wing(middle + side, out) for side, out in ((-0.4, 0.8), (0.4, 0.8), (0.4, 0.0), (-0.4, 0.0))
    )
    return Prism(ring, 4.4, 'concrete')


def fins_octagon(inset: float) -> tuple[Point, ...]:
    """The eight sides of the glazed pavilion, `inset` from its eaves (m)."""
    x0, x1, y0, y1 = -6760.3 + inset, -6749.3 - inset, -3890.9 + inset, -3882.4 - inset
    # the corners are cut at 45 degrees: moving every side in by the same width shortens the cuts
    cut = 2.6 - inset * (2 - math.sqrt(2))
    return (
        (x0 + cut, y0),
        (x1 - cut, y0),
        (x1, y0 + cut),
        (x1, y1 - cut),
        (x1 - cut, y1),
        (x0 + cut, y1),
        (x0, y1 - cut),
        (x0, y0 + cut),
    )


FINS_LEVEL = 3.2  # m, from one landing of the tower to the next
FINS_BUILDING = Composite(
    'Modern building',
    None,
    0,
    0,
    prisms=(
        # the street front, its first floor standing out over the ground floor and over a covered way
        Prism(slab(-6757.8, -6749.0, -3881.0, -3843.7), 4.2, 'concrete'),
        Prism(slab(-6757.8, -6749.0, -3838.1, -3835.0), 4.2, 'concrete'),
        Prism(slab(-6759.2, -6749.0, -3881.2, -3834.6), 9.4, 'concrete', 4.2),
        Prism(slab(-6759.0, -6749.3, -3855.5, -3836.2), 11.8, 'concrete', 9.4),
        Prism(slab(-6751.9, -6734.0, -3860.6, -3850.9), 11.8, 'concrete', 8.9),
        Prism(slab(-6750.4, -6744.4, -3853.0, -3846.2), 12.3, 'concrete'),
        Prism(slab(-6744.4, -6738.2, -3851.0, -3845.6), 9.6, 'concrete'),
        # the mast on the roof
        Prism(slab(-6743.9, -6743.5, -3854.1, -3853.7), 26.0, 'metal', 11.8),
        # the long wing and its pillars
        Prism((*FINS_WING, (-6643.7, -3852.0), (-6749.0, -3850.8)), 8.9, 'concrete'),
        *(fins_pillar(number) for number in range(FINS_DOORS + 1)),
        # the hall and the block between it and the wing
        Prism(slab(-6663.2, -6641.0, -3854.2, -3814.2), 12.2, 'concrete'),
        Prism(slab(-6658.5, -6649.2, -3859.5, -3854.2), 12.2, 'concrete', 8.9),
        # the terrace, then the pavilion with eight sides beside it: its foot, its skirt spreading out under
        # the windows, its glass all round and its broad sloping roof
        Prism(slab(-6758.4, -6751.0, -3884.3, -3881.2), 5.3, 'concrete'),
        Prism(fins_octagon(2.2), 0.9, 'concrete'),
        Prism(fins_octagon(1.9), 2.1, 'slate', 0.8, taper=-1.4),
        Prism(fins_octagon(0.6), 3.5, 'glass', 2.1),
        Prism(fins_octagon(0.0), 4.8, 'slate', 3.4, taper=1.4),
        # the tower, its roof falling to the east, its landings, the low annex behind it
        Prism(slab(-6661.2, -6655.3, -3887.0, -3881.8), 32.8, 'concrete', tops=(32.8, 28.7, 28.7, 32.8)),
        *(
            Prism(slab(-6665.1, -6658.2, -3888.6, -3880.2), k * FINS_LEVEL, 'concrete', k * FINS_LEVEL - 0.25)
            for k in range(1, 6)
        ),
        *(
            Prism(slab(-6663.4, -6661.2, -3887.0, -3881.8), k * FINS_LEVEL, 'concrete', k * FINS_LEVEL - 0.25)
            for k in range(6, 10)
        ),
        Prism(slab(-6655.3, -6652.2, -3887.0, -3880.2), 3.1, 'concrete'),
    ),
    panes=(
        # the street front: ground floor, first floor, second floor
        Pane((-6757.8, -3845.0), (-6757.8, -3874.0), 3.0, 3.9, 'fins'),
        Pane((-6759.2, -3835.6), (-6759.2, -3881.2), 5.7, 7.6, 'fins'),
        Pane((-6759.0, -3837.0), (-6759.0, -3855.5), 9.7, 11.0, 'fins'),
        # round the corner and on the back of the street front
        Pane((-6759.2, -3881.2), (-6749.8, -3881.2), 5.7, 7.6, 'fins'),
        Pane((-6749.0, -3880.6), (-6749.0, -3867.3), 5.7, 7.6, 'fins'),
        # the long wing
        Pane(fins_wing(1.0), fins_wing(103.8), 5.8, 7.5, 'fins'),
        Pane((-6664.5, -3851.77), (-6733.5, -3850.98), 5.8, 7.5, 'fins'),
        Pane(fins_wing(4.4), fins_wing(4.4 + FINS_DOORS * FINS_DOOR), 0.0, 4.2, 'doors'),
        Pane((-6661.2, -3882.4), (-6661.2, -3886.4), 0.0, 9 * FINS_LEVEL, 'stairs'),
    ),
    vaults=(
        Vault(
            ((-6663.4, -3854.4), (-6663.4, -3814.0), (-6640.8, -3814.0), (-6640.8, -3854.4)), 12.2, 12.2, 13.7
        ),
    ),
    level=(-6700.0, -3875.0),
    cover=slab(-6749.0, -6644.0, -3866.0, -3845.0),
)
# The Gare de Grenoble, rebuilt for the 1968 Winter Olympics (Wikipédia FR, Gare de Grenoble), with its canopy
# along the square, the entrance on the Europole side and the roofs of its platforms. Every height is read on
# the IGN LiDAR HD (Licence Ouverte 2.0), above the square at 211.9 m; the edges there and on OSM (ways
# 1304708472, 195340318, 195339412, 1190481601, 709189729) and BD TOPO (the platform roofs); the
# solar panels on the IGN aerial images. The skins from Wikimedia Commons: File:Gare de Grenoble 2008.jpg,
# File:Gare ferroviaire Grenoble.JPG (stone corner, fluted concrete, flagpoles), File:格勒诺布尔站.jpg (tinted
# glass, 2.3 m between mullions), File:Gare de Grenoble été2017 1.jpg (canopy) and File:Entrée ouest de la
# gare de Grenoble au niveau de la rue de la Frise (1).jpg (Europole side). No photo shows the platform side
# nor the north gable, drawn like the others; the posts of the roofs are placed at a regular distance.
# u runs along the square from north to south, v from the square towards the tracks.
STATION_END = 153.2
STATION_DEPTH = 18.2
STATION_TOP = 10.3
STATION_NAME = 'GARE DE GRENOBLE'
STATION_STONE = 9.0  # m, the stone corner along the square, without windows


def shelter(
    ring: tuple[Point, Point, Point, Point], foot: float, top: float, skin: str, row: float, spacing: float
) -> tuple[Prism, ...]:
    """A flat roof on a row of posts, `row` of the way across from side 0-1 to side 3-2."""
    half = 0.12  # m, half the width of a post
    count = max(2, round(math.dist(ring[0], ring[1]) / spacing))

    def post(number: int) -> Prism:
        along = (number + 0.5) / count
        (u0, v0), (u1, v1) = (
            (a[0] + (b[0] - a[0]) * along, a[1] + (b[1] - a[1]) * along)
            for a, b in ((ring[0], ring[1]), (ring[3], ring[2]))
        )
        u, v = u0 + (u1 - u0) * row, v0 + (v1 - v0) * row
        return Prism(slab(u - half, u + half, v - half, v + half), foot, skin)

    return Prism(ring, top, skin, foot), *(post(number) for number in range(count))


# the two rows of solar panels between the joints of the roof
STATION_SOLAR = tuple(
    Prism(slab(u0, u1, v0, v1), STATION_TOP + 0.4, 'solar', STATION_TOP + 0.1)
    for u0, u1 in ((3.0, 16.0), (22.0, 39.0), (43.0, 66.0), (69.0, 118.0))
    for v0, v1 in ((2.0, 7.0), (10.5, 15.5))
)
# the porches of the Europole side, the same towards the street and towards the platforms
STATION_PORCHES = ((71.0, 81.0), (84.5, 94.5), (98.0, 108.0))
GARE_DE_GRENOBLE = Composite(
    'Gare de Grenoble',
    ('way', 1304708472),
    30919415,
    6665236560,
    cover=slab(-151.0, 221.0, -5.8, 5.0),
    prisms=(
        Prism(slab(-1.4, STATION_END, -0.4, STATION_DEPTH), STATION_TOP, 'stone'),
        Prism(
            slab(-1.6, STATION_END + 0.2, -0.6, STATION_DEPTH + 0.2), STATION_TOP + 0.2, 'slate', STATION_TOP
        ),
        *STATION_SOLAR,
        # the machine rooms on the roof
        Prism(slab(16.7, 20.0, 9.5, 13.0), 12.7, 'concrete', STATION_TOP),
        Prism(slab(46.0, 52.0, 13.5, 17.5), 12.8, 'concrete', STATION_TOP),
        Prism(slab(142.8, 146.4, 6.0, 11.0), 12.4, 'concrete', STATION_TOP),
        # the canopy hangs from the front of the station, then stands on posts up to the bus station
        Prism(slab(-16.0, 144.6, -5.0, -0.4), 4.1, 'white', 3.6),
        *shelter(((-98.0, -5.0), (-16.0, -5.0), (-16.0, -0.4), (-98.0, -0.4)), 3.6, 4.1, 'white', 0.5, 8.0),
        *shelter(((-149.0, -5.6), (-98.0, -5.6), (-98.0, -1.4), (-149.0, -1.4)), 2.8, 3.1, 'white', 0.5, 8.0),
        *shelter(((174.5, -4.8), (219.0, -4.8), (219.0, -1.2), (174.5, -1.2)), 3.8, 4.1, 'white', 0.5, 8.0),
        # the bus station, behind the canopy
        Prism(slab(-92.0, -68.0, 1.0, 8.5), 10.2, 'panel'),
        # three flagpoles at the stone corner
        *(Prism(slab(u, u + 0.15, -2.1, -1.95), 15.0, 'white') for u in (145.0, 146.2, 147.4)),
        # the roofs of the platforms
        *shelter(((15.4, 18.8), (41.8, 18.8), (41.8, 22.4), (15.4, 22.4)), 3.3, 3.7, 'concrete', 0.6, 12.0),
        *shelter(((41.8, 18.6), (272.7, 17.5), (272.7, 24.4), (41.8, 25.8)), 3.3, 3.7, 'concrete', 0.6, 12.0),
        *shelter(((-9.5, 31.7), (275.5, 30.2), (275.3, 36.9), (-9.5, 38.6)), 3.3, 3.7, 'concrete', 0.5, 12.0),
        *shelter(
            ((-11.6, 46.1), (165.5, 45.0), (165.5, 51.0), (-11.6, 51.9)), 3.3, 3.7, 'concrete', 0.5, 12.0
        ),
        # the entrance on the Europole side
        Prism(slab(66.0, 117.0, 64.3, 75.0), 6.2, 'panel'),
        Prism(slab(62.3, 66.0, 64.3, 75.0), 4.9, 'white', 4.4),
        *(
            Prism(slab(u0, u1, v0, v1), 4.9, 'white', 4.4)
            for u0, u1 in STATION_PORCHES
            for v0, v1 in ((60.5, 64.3), (75.0, 78.3))
        ),
    ),
    panes=(
        Pane((STATION_END - STATION_STONE, -0.4), (0.0, -0.4), 4.1, STATION_TOP - 0.1, 'tinted'),
        Pane((STATION_END - STATION_STONE, -0.4), (0.0, -0.4), 0.0, 3.4),
        Pane((0.0, STATION_DEPTH), (STATION_END - 2.0, STATION_DEPTH), 4.1, STATION_TOP - 0.1, 'tinted'),
        Pane((0.0, STATION_DEPTH), (STATION_END - 2.0, STATION_DEPTH), 0.4, 3.2),
        # the south gable: stone at the corner, then fluted concrete, then tinted glass
        Pane((STATION_END, 13.0), (STATION_END, 4.4), 0.0, STATION_TOP - 0.1, 'flutes'),
        Pane((STATION_END, STATION_DEPTH - 0.6), (STATION_END, 13.6), 4.1, STATION_TOP - 0.1, 'tinted'),
        *(
            pane
            for u0, u1 in STATION_PORCHES
            for pane in (Pane((u0, 75.0), (u1, 75.0), 0.3, 4.3), Pane((u1, 64.3), (u0, 64.3), 0.3, 4.3))
        ),
        Pane((100.0, -4.9), (89.0, -4.9), 4.1, 5.1, 'letters', STATION_NAME),
        Pane((85.0, 78.1), (94.0, 78.1), 4.9, 5.7, 'dark_letters', STATION_NAME),
    ),
)
# The glazed link between the museum and the Tour de l'Isle (BD TOPO outline, height read on the LiDAR HD).
TOUR_DE_L_ISLE_LINK = Composite(
    "Tour de l'Isle, link to the museum",
    None,
    0,
    0,
    prisms=(
        Prism(((-3868.0, -2032.8), (-3869.7, -2034.3), (-3859.7, -2037.4), (-3859.2, -2035.5)), 9.0, 'glass'),
    ),
    level=(-3866.0, -2039.0),
)
COMPOSITES = (MUSEE_DE_GRENOBLE, FINS_BUILDING, GARE_DE_GRENOBLE, TOUR_DE_L_ISLE_LINK)


def leaning(ring: Sequence[Sequence[float]], taper: float) -> list[list[float]]:
    """The top of walls leaning in by `taper`, corner for corner, on a convex counterclockwise ring."""
    out: list[list[float]] = []
    for k, (x, y) in enumerate(ring):
        (px, py), (nx, ny) = ring[k - 1], ring[(k + 1) % len(ring)]
        before, after = math.dist((px, py), (x, y)), math.dist((x, y), (nx, ny))
        ax, ay = (x - px) / before, (y - py) / before
        bx, by = (nx - x) / after, (ny - y) / after
        # where the two walls, each moved to its left, meet
        reach = taper / (1 + ax * bx + ay * by)
        out.append([round(x - (ay + by) * reach, 1), round(y + (ax + bx) * reach, 1)])
    return out


def composite_record(
    composite: Composite, element: dict[str, Any] | None, to_xy: Projection
) -> dict[str, Any]:
    """The composite document: {name, level: [x, y] (where its heights start), prisms: [{ring, foot, top,
    skin, cap?, tops?}], panes: [{line, foot, top, skin, text?}],
    vaults: [{ring, foot, eave, ridge}], cover?: ring}."""
    if composite.osm is None:

        def at(spot: Spot) -> list[float]:
            if isinstance(spot, int):
                raise ValueError(f'{composite.name}: a node without an outline')
            return [round(spot[0], 1), round(spot[1], 1)]

        return composite_parts(composite, list(composite.level), at)
    if element is None:
        raise ValueError(f'{composite.name}: no outline')
    origin = node_point(element, composite.origin, to_xy)
    end = node_point(element, composite.along, to_xy)
    length = math.dist(origin, end)
    ux, uy = (end[0] - origin[0]) / length, (end[1] - origin[1]) / length

    def inwards() -> int:
        """The side of the u axis the building lies on."""
        middle = Polygon(geometry(element, to_xy)).representative_point()
        return 1 if ux * (middle.y - origin[1]) - uy * (middle.x - origin[0]) > 0 else -1

    side = inwards()

    def placed(spot: Spot) -> list[float]:
        if isinstance(spot, int):
            x, y = node_point(element, spot, to_xy)
        else:
            u, v = spot
            x, y = origin[0] + ux * u - side * uy * v, origin[1] + uy * u + side * ux * v
        return [round(x, 1), round(y, 1)]

    return composite_parts(composite, placed((0.0, -1.0)), placed)


def composite_parts(
    composite: Composite, level: list[float], at: Callable[[Spot], list[float]]
) -> dict[str, Any]:
    """The parts of a composite document, each spot placed in the world by `at`."""

    def prism(p: Prism) -> dict[str, Any]:
        ring = [at(q) for q in p.ring]
        record: dict[str, Any] = {'ring': ring, 'foot': p.foot, 'top': round(p.top, 1), 'skin': p.skin}
        if p.taper:
            record['cap'] = leaning(ring, p.taper)
        if p.tops:
            record['tops'] = p.tops
        return record

    cover = {'cover': [at(q) for q in composite.cover]} if composite.cover else {}
    return {
        'name': composite.name,
        **cover,
        'level': level,
        'prisms': [prism(p) for p in composite.prisms],
        'panes': [
            {'line': [at(p.left), at(p.right)], 'foot': p.foot, 'top': round(p.top, 1), 'skin': p.skin}
            | ({'text': p.text} if p.text else {})
            for p in composite.panes
        ],
        'vaults': [
            {'ring': [at(q) for q in v.ring], 'foot': v.foot, 'eave': v.eave, 'ridge': v.ridge}
            for v in composite.vaults
        ],
    }


def composites(
    elements: Sequence[dict[str, Any]], to_xy: Projection, keep_out: BaseGeometry | None = None
) -> list[dict[str, Any]]:
    """The composite buildings whose outline is among the elements, or that need none; with `keep_out`
    (carriageway, tram tracks), one is refused if a volume standing on the ground does not keep
    ROAD_CLEARANCE from it."""
    by_key = {(e['type'], e['id']): e for e in elements}
    out = [
        composite_record(c, by_key.get(c.osm) if c.osm else None, to_xy)
        for c in COMPOSITES
        if c.osm is None or c.osm in by_key
    ]
    if keep_out is not None:
        for record in out:
            standing = [Polygon(p['ring']) for p in record['prisms'] if p['foot'] is None]
            if min(volume.distance(keep_out) for volume in standing) < ROAD_CLEARANCE:
                raise ValueError(f'{record["name"]}: closer than {ROAD_CLEARANCE} m to a road or a track')
    return out


@dataclass(frozen=True)
class Side:
    """A wall of a castle: the middles of its columns of windows, those of its dormers with their width, and
    those of its arched doors, all along it from its first corner seen from outside (m). `openings` are single
    windows out of the columns: middle, sill, width, height, panes across, panes up; `clocks` its clock faces:
    middle, height, radius; `bays` its large glazed arches: middle, sill, width, height."""

    windows: tuple[float, ...] = ()
    dormers: tuple[tuple[float, float], ...] = ()
    arches: tuple[float, ...] = ()
    openings: tuple[tuple[float, float, float, float, int, int], ...] = ()
    clocks: tuple[tuple[float, float, float], ...] = ()
    bays: tuple[tuple[float, float, float, float], ...] = ()


BLIND = Side()


@dataclass(frozen=True)
class CastleBlock:
    """A block of a castle under a hipped roof: its corners counterclockwise, its ridge along sides 0 and 2,
    the hips at sides 1 and 3 `hips` long (m, 0: the roof runs into another block). A `dome` tops it
    instead of a roof when `ridge` is None. The drawing of its walls starts `shift` higher than the rest.
    A `flat` roof has neither slates nor tiles. `corbels` carry the top of its walls out of them: how far, the
    foot and the head of the corbels, and the distance between two of them (m)."""

    ring: tuple[Point, Point, Point, Point]
    eave: float
    ridge: float | None
    hips: tuple[float, float] = (0.0, 0.0)
    sides: tuple[Side, Side, Side, Side] = (BLIND, BLIND, BLIND, BLIND)
    shift: float = 0.0
    flat: bool = False
    corbels: tuple[float, float, float, float] | None = None


@dataclass(frozen=True)
class CastleDome:
    """The square dome over the walls of a block (its index), and the lantern on it (m)."""

    block: int
    top: float
    lantern_radius: float
    lantern_wall: float
    lantern_top: float


@dataclass(frozen=True)
class CastleTower:
    """A round tower under a cone, its foot spreading out by `batter` (m)."""

    centre: Point
    radius: float
    wall: float
    top: float
    batter: float = 0.0


@dataclass(frozen=True)
class Terrace:
    """A solid with a flat or sloping top (a terrace, a flight of steps): its corners counterclockwise, the
    height of its top at each, its sides and those that carry a balustrade. A `gallery` is a covered walk: its
    top is a roof and its first side an arcade under an open floor."""

    ring: tuple[Point, ...]
    tops: tuple[float, ...]
    rails: tuple[int, ...] = ()
    sides: tuple[tuple[int, Side], ...] = ()
    gallery: bool = False


@dataclass(frozen=True)
class Stack:
    """A chimney: its middle, its size along and across `heading` (degrees, counterclockwise from the east),
    its foot inside the roof and its top (m)."""

    at: Point
    size: tuple[float, float]
    heading: float
    foot: float
    top: float


@dataclass(frozen=True)
class Front:
    """The stone front of a church, standing alone before it: its base, side 0 the face, and its `outline`
    as points along the face and up (m). On the face, from its left: `mouldings` (from, to, foot, head, how
    far out), `pediments` (middle, foot, width, height, how far out), arched `niches` and the `doors` (middle,
    sill, width, height), `clocks` (middle, height, radius)."""

    ring: tuple[Point, Point, Point, Point]
    outline: tuple[Point, ...]
    mouldings: tuple[tuple[float, float, float, float, float], ...]
    pediments: tuple[tuple[float, float, float, float, float], ...] = ()
    niches: tuple[tuple[float, float, float, float], ...] = ()
    doors: tuple[tuple[float, float, float, float], ...] = ()
    clocks: tuple[tuple[float, float, float], ...] = ()


@dataclass(frozen=True)
class Belfry:
    """A small open belfry on a roof: its middle, the radius of its posts, their foot and their head, and the
    tip of its cap (m)."""

    centre: Point
    radius: float
    foot: float
    wall: float
    top: float


@dataclass(frozen=True)
class Castle:
    """A castle drawn by hand as blocks, towers and terraces placed in the frame of the world (m); heights
    above the ground at `level`. `storeys` gives the drawing of its walls: the string course under each
    storey, the sill and the head of its windows, and their width; `shapes` the shape of these windows
    ('plain', 'shutters', 'arch', 'bay' or 'brick'). A plainer building of the same shapes takes a `look`
    ('cream', 'ochre', 'bays', 'keep', 'striped', 'rose' or 'yellow'), and may have no outline (`osm` None).
    The buildings of the data whose centre lies in `cover` are left out too."""

    name: str
    osm: tuple[str, int] | None
    level: Point
    storeys: tuple[tuple[float, float, float, float], ...]
    blocks: tuple[CastleBlock, ...]
    domes: tuple[CastleDome, ...] = ()
    towers: tuple[CastleTower, ...] = ()
    terraces: tuple[Terrace, ...] = ()
    chimneys: tuple[Stack, ...] = ()
    belfries: tuple[Belfry, ...] = ()
    fronts: tuple[Front, ...] = ()
    shapes: tuple[str, ...] = ()
    look: str = ''
    cover: tuple[Point, ...] = ()


def oblong(corner: Point, along: Point, length: float, depth: float) -> tuple[Point, Point, Point, Point]:
    """A rectangle from a corner: `length` along the direction `along`, then `depth` to its left."""
    size = math.hypot(*along)
    ux, uy = along[0] / size, along[1] / size
    (x, y), (dx, dy) = corner, (-uy * depth, ux * depth)
    end = (x + ux * length, y + uy * length)
    return corner, end, (end[0] + dx, end[1] + dy), (x + dx, y + dy)


def flight(
    middle: Point,
    along: Point,
    span: tuple[float, float],
    depth: tuple[float, float],
    tops: tuple[float, float],
) -> Terrace:
    """A flight of steps in front of a terrace: from `span[0]` to `span[1]` along a wall from its middle,
    `depth` into it, its top rising from `tops[0]` to `tops[1]`, a balustrade on its front."""
    size = math.hypot(*along)
    ux, uy = along[0] / size, along[1] / size
    if span[0] > span[1]:
        span, tops = (span[1], span[0]), (tops[1], tops[0])

    def at(s: float, d: float) -> Point:
        return middle[0] + ux * s - uy * d, middle[1] + uy * s + ux * d

    ring = (at(span[0], depth[0]), at(span[1], depth[0]), at(span[1], depth[1]), at(span[0], depth[1]))
    return Terrace(ring, (tops[0], tops[1], tops[1], tops[0]), rails=(0,))


# The Château de Vizille, begun about 1602 for François de Bonne, duc de Lesdiguières, with the monumental
# staircase of the park; the Musée de la Révolution française since 1984 (Wikipédia FR, Château de Vizille).
# OSM way 104135294 holds the castle and its upper terrace in one outline, up to 3 m beside the walls, and the
# BD TOPO has one block for it: every edge and height is read on the IGN LiDAR HD (Licence Ouverte 2.0) in the
# frame of the world, above the garden at 281 m. The wings, the pavilions at their ends, the round towers, the
# stair tower under its dome where the wings meet, the low terraces in front of them, the flights of the
# staircase, the upper terrace behind its wall with arches, and the pavilion at its north end. The storeys are
# scaled by the 29.2 m of the eaves on Wikimedia Commons, File:Vizille-chateau-panorama.jpg (from the lake);
# the windows, the dormers and the arches are placed on it, on File:Château de Vizille et musée de la
# Révolution française, depuis l'est, Vizille, 2026.jpg, on the views of that series from the south and the
# south-east, and on File:Château de Vizille façade nord 2017-08-25.jpg (Jérôme Villafruela, CC BY-SA), within
# about 1 m. Those of the west side are estimated. Not drawn: the portal with the bronze horseman, the lions
# of the staircase.
VIZILLE_STAIRS = ((-596.9, -15348.5), (0.880, 0.475))  # the middle of the foot of the staircase, along it
VIZILLE_LOW = 15.9  # m, the low terraces
VIZILLE_HIGH = 9.1  # m, the upper terrace
VIZILLE_PAIR = Side((3.9, 6.3), ((5.1, 4.6),))  # two windows under one broad dormer


def vizille_stairs() -> tuple[Terrace, ...]:
    """The staircase towards the park: from both ends to a landing, back out to the sides, in to the top."""
    middle, along = VIZILLE_STAIRS
    niche = ((0, Side(arches=(1.8,))),)
    return (
        flight(middle, along, (-13.0, -1.8), (0.3, 3.2), (0.0, 4.7)),
        flight(middle, along, (13.0, 1.8), (0.3, 3.2), (0.0, 4.7)),
        replace(flight(middle, along, (-1.8, 1.8), (0.3, 3.2), (4.7, 4.7)), sides=niche),
        flight(middle, along, (-1.8, -10.0), (3.2, 4.9), (4.7, 6.5)),
        flight(middle, along, (1.8, 10.0), (3.2, 4.9), (4.7, 6.5)),
        flight(middle, along, (-13.0, -10.0), (3.2, 6.6), (6.5, 6.5)),
        flight(middle, along, (13.0, 10.0), (3.2, 6.6), (6.5, 6.5)),
        flight(middle, along, (-10.0, -1.8), (4.9, 6.6), (6.5, 8.4)),
        flight(middle, along, (10.0, 1.8), (4.9, 6.6), (6.5, 8.4)),
        flight(middle, along, (-1.8, 1.8), (3.2, 6.6), (8.4, 8.4)),
    )


CHATEAU_DE_VIZILLE = Castle(
    'Château de Vizille',
    ('way', 104135294),
    (-575.0, -15345.0),
    (
        (6.0, 7.3, 8.6, 1.0),
        (11.0, 12.0, 14.9, 1.5),
        (16.2, 17.8, 20.8, 1.4),
        (21.9, 23.0, 25.6, 1.4),
        (27.0, 30.4, 31.7, 0.9),
    ),
    blocks=(
        # the north wing, its first side towards the terrace, from the east
        CastleBlock(
            oblong((-580.1, -15323.5), (-0.932, 0.362), 38.0, 11.7),
            29.2,
            34.6,
            (0.0, 6.0),
            (
                Side(
                    (9.5, 14.8, 19.9, 22.3, 28.8, 33.8),
                    ((9.5, 2.2), (14.8, 2.2), (21.1, 4.6), (28.8, 2.2), (33.8, 2.2)),
                ),
                Side((3.5, 8.3)),
                Side((18.0, 23.0, 28.0), ((23.0, 2.2),)),
                BLIND,
            ),
        ),
        # the pavilion at its east end, its first side towards the garden
        CastleBlock(
            oblong((-583.9, -15341.4), (0.524, 0.852), 19.6, 10.2),
            29.2,
            35.0,
            (4.0, 4.0),
            (
                Side((3.8, 9.8, 15.8), ((3.8, 2.2), (9.8, 2.2), (15.8, 2.2)), (9.8,)),
                VIZILLE_PAIR,
                BLIND,
                VIZILLE_PAIR,
            ),
        ),
        # the west wing, its first side towards the court
        CastleBlock(
            oblong((-617.3, -15353.9), (0.31, 0.951), 31.0, 11.7),
            28.4,
            33.8,
            (0.0, 0.0),
            (
                Side((6.5, 12.5, 18.5), ((6.5, 2.2), (18.5, 2.2))),
                BLIND,
                Side((5.0, 10.5, 16.0), ((5.0, 2.2), (10.5, 2.2), (16.0, 2.2))),
                BLIND,
            ),
        ),
        # the pavilion at its south end, its first side towards the south
        CastleBlock(
            oblong((-635.0, -15348.3), (0.949, -0.312), 17.5, 10.2),
            28.4,
            34.8,
            (0.0, 4.0),
            (
                Side((3.5, 8.0, 12.5), ((3.5, 2.2), (8.0, 2.2), (12.5, 2.2))),
                BLIND,
                Side((11.0, 15.0)),
                Side((3.3, 6.9)),
            ),
        ),
        # the wall between the north-west tower and the wing
        CastleBlock(oblong((-625.8, -15322.2), (0.98, -0.2), 7.0, 2.4), 25.0, 27.6),
        # the square stair tower under the dome
        CastleBlock(
            oblong((-615.0, -15328.4), (0.932, -0.362), 8.4, 8.4),
            33.4,
            None,
            sides=(Side((4.2,)), Side((4.2,)), Side((4.2,)), Side((4.2,))),
        ),
        # the pavilion at the north end of the upper terrace
        CastleBlock(
            oblong((-591.9, -15268.6), (0.13, 0.99), 9.4, 9.6),
            20.2,
            26.5,
            (4.0, 4.0),
            (Side((2.6, 6.8)), Side((2.6, 7.0)), Side((2.6, 6.8)), Side((2.6, 7.0))),
            shift=-2.0,
        ),
    ),
    domes=(CastleDome(5, 40.8, 1.0, 43.9, 45.6),),
    towers=(
        CastleTower((-613.5, -15353.2), 3.9, 30.0, 40.0, 0.9),
        CastleTower((-627.0, -15319.1), 3.0, 23.6, 31.5),
        CastleTower((-599.4, -15258.8), 2.6, 21.0, 31.5),
    ),
    terraces=(
        # the upper terrace, from the pavilion along the garden
        Terrace(
            (
                (-573.6, -15325.0),
                (-549.2, -15282.2),
                (-590.5, -15260.5),
                (-600.5, -15268.5),
                (-609.5, -15283.0),
                (-617.0, -15298.0),
                (-624.6, -15316.2),
                (-619.3, -15318.3),
            ),
            (VIZILLE_HIGH,) * 8,
            (0, 1),
            ((0, Side(arches=(3.0, 13.0, 23.5, 30.0, 39.0))),),
        ),
        # the low terrace on the street
        Terrace(
            ((-627.6, -15322.5), (-632.0, -15338.6), (-624.8, -15340.0), (-619.3, -15322.0)),
            (VIZILLE_LOW,) * 4,
            (0,),
        ),
        # the low terrace round the court
        Terrace(
            (
                (-611.8, -15349.5),
                (-606.9, -15333.5),
                (-604.0, -15331.1),
                (-591.5, -15336.4),
                (-589.5, -15331.0),
                (-605.0, -15325.0),
                (-612.0, -15331.0),
                (-617.0, -15349.0),
            ),
            (VIZILLE_LOW,) * 8,
            (0, 1, 2),
            ((0, Side((3.6, 8.2, 13.2))), (2, Side((2.8, 6.4, 10.0)))),
        ),
        # the top of the staircase in the court
        Terrace(((-610.1, -15348.2), (-592.1, -15338.4), (-604.0, -15331.1), (-606.9, -15333.5)), (8.3,) * 4),
        # the foot of the south pavilion
        Terrace(
            ((-635.2, -15348.5), (-633.8, -15355.0), (-617.0, -15356.0), (-617.5, -15353.5)),
            (10.4,) * 4,
            (0, 1),
        ),
        *vizille_stairs(),
    ),
    chimneys=(
        Stack((-611.3, -15317.5), (1.4, 2.6), -21.0, 30.0, 38.0),
        Stack((-603.5, -15321.5), (1.4, 3.6), -21.0, 30.0, 39.5),
        Stack((-588.3, -15328.0), (1.4, 2.6), -21.0, 30.0, 37.8),
        Stack((-617.6, -15336.0), (2.4, 1.2), -18.0, 29.0, 36.8),
        Stack((-619.6, -15343.8), (2.4, 1.2), -18.0, 29.0, 36.8),
        Stack((-581.4, -15335.0), (1.2, 1.4), 58.0, 28.0, 34.5),
        Stack((-578.2, -15329.9), (1.2, 1.4), 58.0, 28.0, 34.5),
        Stack((-611.0, -15351.2), (1.3, 1.3), -18.0, 28.0, 37.0),
    ),
)

# Two buildings under tiled roofs on either side of a yard, and its two flat-roofed sheds: every
# edge and height is read on the IGN LiDAR HD (Licence Ouverte 2.0) and the BD TOPO, above the yard at 235 m;
# the storeys, the windows, the shutters and the colours on photos. The windows of the north sides are
# estimated.
YARD_LEVEL = (-3362.0, -865.0)
YARD_ALONG = (0.9895, 0.1444)  # the long upper building
YARD_WEST_ALONG = (0.969, 0.248)  # its west wing, at an angle
YARD_LOWER_ALONG = (0.988, 0.154)
YARD_BAYS = (13.6, 16.6, 19.6, 22.6, 25.6)


def yard_porch(corner: Point) -> CastleBlock:
    """A narrow bay of the upper building, out of its front and above its eaves."""
    return CastleBlock(
        oblong(corner, YARD_ALONG, 3.9, 5.2), 14.7, 16.6, (1.9, 1.9), (Side((1.95,)), BLIND, BLIND, BLIND)
    )


UPPER_TILED_BUILDING = Castle(
    'Tiled building, upper',
    None,
    YARD_LEVEL,
    ((2.6, 3.4, 5.6, 2.25), (6.5, 7.3, 9.8, 2.25), (11.0, 11.9, 13.3, 1.0)),
    blocks=(
        CastleBlock(
            oblong((-3352.5, -855.9), YARD_ALONG, 38.8, 8.4),
            14.0,
            17.1,
            (4.0, 4.0),
            (
                Side((2.3, 5.8, *YARD_BAYS, 33.3, 36.6)),
                Side((4.2,)),
                Side((4.0, 11.0, 18.0, 25.0, 32.0)),
                BLIND,
            ),
        ),
        yard_porch((-3344.4, -855.7)),
        yard_porch((-3325.5, -853.0)),
        # the flat link to the west wing
        CastleBlock(
            oblong((-3360.4, -857.0), YARD_ALONG, 8.0, 8.2),
            10.6,
            10.7,
            sides=(Side((3.4,)), BLIND, BLIND, BLIND),
            flat=True,
        ),
        # the west wing, then the crosswise roof at its end
        CastleBlock(
            oblong((-3382.0, -862.4), YARD_WEST_ALONG, 21.6, 9.0),
            11.5,
            14.3,
            (2.0, 0.0),
            (Side((2.5, 6.6, 10.7, 14.8, 18.9)), BLIND, Side((5.0, 11.0, 17.0)), BLIND),
        ),
        CastleBlock(
            oblong((-3381.9, -862.4), (-0.248, 0.969), 9.2, 7.6),
            11.5,
            14.4,
            (3.6, 3.6),
            (BLIND, Side((3.8,)), Side((4.6,)), Side((3.8,))),
        ),
        # the sheds in the yard
        CastleBlock(
            ((-3386.4, -875.1), (-3382.9, -874.5), (-3381.5, -864.0), (-3388.0, -865.5)), 2.8, 2.9, flat=True
        ),
        CastleBlock(
            ((-3375.4, -871.9), (-3364.5, -870.0), (-3365.4, -864.5), (-3374.4, -866.0)), 2.7, 2.8, flat=True
        ),
    ),
    chimneys=(
        Stack((-3345.6, -850.4), (0.7, 1.3), 8.0, 15.5, 18.3),
        Stack((-3341.8, -851.0), (0.7, 1.3), 8.0, 15.5, 18.0),
        Stack((-3327.6, -847.6), (0.7, 1.3), 8.0, 15.5, 18.3),
        Stack((-3323.8, -847.0), (0.7, 1.3), 8.0, 15.5, 18.1),
    ),
    shapes=('arch', 'plain', 'shutters'),
    look='cream',
    cover=((-3370.0, -872.0), (-3346.0, -872.0), (-3346.0, -856.0), (-3370.0, -856.0)),
)
LOWER_TILED_BUILDING = Castle(
    'Tiled building, lower',
    None,
    YARD_LEVEL,
    ((0.3, 0.9, 3.3, 1.5), (4.0, 5.0, 7.0, 1.0), (8.2, 8.9, 10.7, 1.0)),
    blocks=(
        CastleBlock(
            oblong((-3383.2, -881.9), YARD_LOWER_ALONG, 30.3, 8.2),
            8.2,
            10.9,
            (3.6, 3.6),
            (Side((2.2, 5.3, 23.4, 27.2)), Side((2.4, 5.8)), Side((3.1, 6.9, 25.0, 28.1)), Side((2.4, 5.8))),
        ),
        CastleBlock(
            oblong((-3375.8, -881.3), YARD_LOWER_ALONG, 13.4, 10.0),
            11.8,
            15.3,
            (4.2, 4.2),
            (Side((2.6, 6.7, 10.8)), BLIND, Side((2.6, 6.7, 10.8)), BLIND),
        ),
    ),
    chimneys=(
        Stack((-3375.0, -879.2), (0.8, 1.6), 9.0, 11.0, 15.2),
        Stack((-3367.4, -878.4), (0.8, 1.6), 9.0, 13.0, 16.2),
        Stack((-3365.8, -870.9), (0.8, 1.4), 9.0, 11.0, 15.6),
    ),
    shapes=('arch', 'shutters', 'shutters'),
    look='ochre',
)

# Buildings under low metal roofs: a long one with two storeys of glazed bays, a flat link, and a lower one
# with two wings. Their edges and heights are read on the IGN LiDAR HD (Licence Ouverte 2.0); the bays and the
# colours of the street front are placed on photos, and those of the other fronts follow the same pattern
# (estimated).
METAL_ORIGIN = (-2083.7, -1093.8)
METAL_NORTH = (0.2956, 0.9553)  # along the long building
METAL_EAST = (0.9553, -0.2956)
BAY_PITCH = 1.75  # m, from one bay to the next
BAY_GAP = 0.32  # m, the broader pillar after five bays


def bays(length: float) -> Side:
    """The glazed bays along a wall, by groups of five between broader pillars, in its middle."""
    count = 0
    while (count + 1) * BAY_PITCH + (count // 5) * BAY_GAP + 2 * BAY_GAP <= length:
        count += 1
    span = count * BAY_PITCH + ((count - 1) // 5) * BAY_GAP
    first = (length - span + BAY_PITCH) / 2
    return Side(tuple(round(first + k * BAY_PITCH + (k // 5) * BAY_GAP, 2) for k in range(count)))


def metal_point(east: float, north: float) -> Point:
    """A point of the metal-roofed buildings, in metres along their own axes."""
    return (
        METAL_ORIGIN[0] + METAL_EAST[0] * east + METAL_NORTH[0] * north,
        METAL_ORIGIN[1] + METAL_EAST[1] * east + METAL_NORTH[1] * north,
    )


def metal_block(
    east: tuple[float, float],
    north: tuple[float, float],
    heights: tuple[float, float],
    hips: tuple[float, float] = (0.0, 0.0),
    ends: tuple[Side, Side] = (BLIND, BLIND),
) -> CastleBlock:
    """A block with its ridge along its longer side; `hips` and `ends` at the north and the south, or at the
    east and the west."""
    width, depth = east[1] - east[0], north[1] - north[0]
    if depth > width:
        ring = oblong(metal_point(east[1], north[0]), METAL_NORTH, depth, width)
    else:
        ring = oblong(metal_point(east[0], north[0]), METAL_EAST, width, depth)
    front = bays(max(width, depth))
    return CastleBlock(ring, *heights, hips, (front, ends[0], front, ends[1]))


def metal_rectangle(
    east: tuple[float, float], north: tuple[float, float]
) -> tuple[Point, Point, Point, Point]:
    """A rectangle along their axes, counterclockwise."""
    return oblong(metal_point(east[0], north[0]), METAL_EAST, east[1] - east[0], north[1] - north[0])


METAL_ROOFED_BUILDINGS = Castle(
    'Metal-roofed buildings',
    None,
    METAL_ORIGIN,
    # heights above the ground at `level`, 219.4 m
    ((0.0, 0.4, 3.3, 1.5), (3.4, 4.2, 7.1, 1.5)),
    blocks=(
        metal_block((-0.5, 17.3), (-2.0, 52.0), (7.9, 10.1)),
        # the low building, then its south wing and its east wing
        metal_block((-4.3, 51.7), (-20.8, -11.2), (3.7, 4.85)),
        metal_block((4.0, 15.3), (-33.4, -11.2), (3.7, 4.85), (0.0, 5.5), (BLIND, bays(11.3))),
        metal_block((41.1, 51.7), (-20.8, -6.0), (3.7, 4.75), (5.5, 5.5), (bays(10.6), bays(10.6))),
        # the flat link, and the small block over it
        CastleBlock(metal_rectangle((7.0, 18.4), (-11.2, -2.0)), 3.5, 3.6, flat=True),
        CastleBlock(metal_rectangle((5.0, 7.6), (-4.6, -2.0)), 6.9, 7.0, flat=True),
    ),
    shapes=('bay', 'bay'),
    look='bays',
    cover=metal_rectangle((-4.0, 51.0), (-33.0, 52.0)),
)

# The Tour de l'Isle, the medieval keep on the quay beside the Musée de Grenoble: its outline, its eaves, its
# ridge and its chimney are read on the IGN LiDAR HD (Licence Ouverte 2.0), above the quay at 214.4 m; its
# windows and its machicolations are measured on photos of the two sides seen from the river (Wikimedia
# Commons). No photo shows the sides toward the museum: they are left blind.
KEEP_ALONG = (-0.721, -0.693)  # its side on the quay, from the north corner to the west one
TOUR_DE_L_ISLE = Castle(
    "Tour de l'Isle",
    None,
    (-3879.0, -2026.0),
    (),
    blocks=(
        CastleBlock(
            oblong((-3873.3, -2025.4), KEEP_ALONG, 11.7, 9.5),
            18.5,
            20.7,
            (6.0, 6.0),
            (
                Side(
                    openings=(
                        (2.4, 14.1, 0.6, 0.65, 1, 1),
                        (6.4, 13.2, 0.7, 1.4, 1, 1),
                        (6.4, 7.5, 1.35, 2.5, 2, 2),
                        (2.3, 6.6, 0.55, 2.0, 1, 1),
                        (5.9, 2.8, 0.2, 1.2, 1, 1),
                    )
                ),
                Side(openings=((4.75, 12.9, 1.5, 1.45, 2, 1), (5.4, 7.6, 0.8, 2.2, 1, 2))),
                BLIND,
                BLIND,
            ),
            corbels=(0.8, 15.5, 17.1, 0.95),
        ),
    ),
    chimneys=(Stack((-3878.4, -2031.6), (1.4, 0.9), 43.9, 18.0, 21.9),),
    look='keep',
)
# The Lycée Champollion (1887): two storeys along the street in the north, three in the entrance building
# and in the south wings, under tiled roofs. Its outline is that of OpenStreetMap; its eaves, ridges,
# galleries, belfries and chimneys are read on the IGN LiDAR HD (Licence Ouverte 2.0), above 213 m; its
# storeys, its frieze and its clocks are measured on photos of the entrance, of the clock tower and of the
# court (Wikimedia Commons). The number of windows of the other walls is estimated from the same spacing.
STREET = (0.9965, 0.0833)  # along the street in the north, to the east
STREET_IN = (0.0833, -0.9965)  # away from it
WINDOW_PITCH = 3.6  # m


def spread(length: float, pitch: float = WINDOW_PITCH) -> Side:
    """Columns of windows spread evenly along a wall."""
    count = max(1, round(length / pitch))
    return Side(tuple(round((k + 0.5) * length / count, 2) for k in range(count)))


def school_wing(
    start: Point,
    end: Point,
    depth: float,
    heights: tuple[float, float],
    hips: tuple[float, float] = (0.0, 0.0),
    shift: float = 0.0,
    before: float = 0.0,
    pitch: float = WINDOW_PITCH,
) -> CastleBlock:
    """A wing whose first wall runs from `start` to `end`, the building on its left; it starts `before`
    metres earlier, in the wing it joins."""
    length = math.dist(start, end)
    along = ((end[0] - start[0]) / length, (end[1] - start[1]) / length)
    corner = (start[0] - along[0] * before, start[1] - along[1] * before)
    length += before
    front, side = spread(length, pitch), spread(depth, pitch)
    return CastleBlock(
        oblong(corner, along, length, depth),
        *heights,
        hips,
        (front, side if hips[0] else BLIND, front, side if hips[1] else BLIND),
        shift,
    )


def walk(start: Point, end: Point, depth: float, low: float, high: float) -> Terrace:
    """A gallery whose arcade runs from `start` to `end`, the building on its left."""
    length = math.dist(start, end)
    along = ((end[0] - start[0]) / length, (end[1] - start[1]) / length)
    return Terrace(oblong(start, along, length, depth), (low, low, high, high), gallery=True)


def flat_walk(start: Point, end: Point) -> Terrace:
    """A covered walk under a flat roof, 3 m deep, whose outer wall runs from `start` to `end`."""
    length = math.dist(start, end)
    along = ((end[0] - start[0]) / length, (end[1] - start[1]) / length)
    return Terrace(oblong(start, along, length, 3.0), (13.8,) * 4, sides=((0, spread(length)),))


def street_point(east: float, inward: float) -> Point:
    """A point from the north-west corner of the entrance building, along the street and away from it (m)."""
    return (
        -4389.6 + STREET[0] * east + STREET_IN[0] * inward,
        -2851.0 + STREET[1] * east + STREET_IN[1] * inward,
    )


def pavilion(east: float) -> CastleBlock:
    """One of the two pavilions on either side of the entrance."""
    side = Side((3.0, 8.0))
    return CastleBlock(
        oblong(street_point(east, 0.0), STREET_IN, 10.8, 8.2),
        16.9,
        19.5,
        (4.1, 4.1),
        (side, Side((2.4, 5.8)), side, Side((2.4, 5.8))),
    )


def entrance_part(east: float, length: float, heights: tuple[float, float], front: Side) -> CastleBlock:
    """A part of the entrance building, from `east` to the west; the middle one rises to carry the clock."""
    ring = oblong(street_point(east, 2.2), (-STREET[0], -STREET[1]), length, 8.6)
    return CastleBlock(ring, *heights, sides=(front, BLIND, spread(length), BLIND))


SOUTH = (14.7, 16.9)  # m, eaves and ridge of the south wings
NORTH = (11.4, 13.5)  # and of the north ones, beside their gallery
LOW = (9.4, 11.5)  # and of those around the small court, in the east
LYCEE_CHAMPOLLION = Castle(
    'Lycée Champollion',
    None,
    (-4350.0, -2935.0),
    ((0.7, 1.1, 4.3, 1.25), (5.5, 5.9, 9.0, 1.25), (10.3, 10.9, 12.9, 1.1), (14.0, 14.4, 16.0, 1.0)),
    blocks=(
        # along the street: the west wing, the entrance between its pavilions, the east wings
        school_wing((-4389.4, -2853.7), (-4462.4, -2859.8), 8.3, NORTH, (4.1, 0.0)),
        pavilion(0.0),
        pavilion(33.7),
        entrance_part(33.7, 11.3, (14.1, 16.0), spread(11.3)),
        entrance_part(22.4, 2.9, (15.3, 16.2), Side((1.45,), arches=(1.45,), clocks=((1.45, 14.3, 0.75),))),
        entrance_part(19.5, 11.3, (14.1, 16.0), spread(11.3)),
        school_wing((-4284.3, -2844.6), (-4347.5, -2850.2), 8.3, NORTH),
        school_wing((-4255.7, -2839.7), (-4284.5, -2842.0), 8.4, LOW, shift=-0.9),
        # the tower on the corner, with its clock over its door, then the wing along the avenue
        CastleBlock(
            oblong((-4249.3, -2844.4), (-0.806, 0.592), 7.9, 6.4),
            14.2,
            15.6,
            (3.2, 3.2),
            (
                Side(
                    arches=(3.95,),
                    openings=(
                        (1.3, 11.3, 0.4, 1.9, 1, 1),
                        (6.6, 11.3, 0.4, 1.9, 1, 1),
                        (3.95, 6.2, 1.6, 2.2, 2, 1),
                    ),
                    clocks=((3.95, 12.2, 0.95),),
                ),
                Side(openings=((1.3, 11.3, 0.4, 1.9, 1, 1), (5.1, 11.3, 0.4, 1.9, 1, 1))),
                BLIND,
                Side(openings=((1.3, 11.3, 0.4, 1.9, 1, 1), (5.1, 11.3, 0.4, 1.9, 1, 1))),
            ),
        ),
        school_wing((-4195.8, -2912.8), (-4249.3, -2844.4), 8.5, LOW, (0.0, 4.2), -0.9),
        # the wings between the courts of the north
        school_wing((-4464.6, -2863.5), (-4429.2, -2938.6), 8.3, NORTH, (0.0, 4.1)),
        school_wing((-4403.3, -2866.3), (-4377.7, -2917.8), 8.2, NORTH, before=6.0),
        school_wing((-4343.7, -2861.1), (-4329.3, -2889.0), 8.0, NORTH, before=6.0),
        school_wing((-4283.4, -2855.9), (-4278.1, -2866.5), 8.4, LOW, shift=-0.9, before=8.0),
        # the two small pavilions on the west side of the first of them
        school_wing((-4399.8, -2881.0), (-4395.9, -2888.8), 5.0, (11.4, 12.9), (3.0, 3.0)),
        school_wing((-4390.1, -2900.0), (-4386.4, -2907.1), 5.0, (11.4, 12.9), (3.0, 3.0)),
        # the south wings, from the west
        school_wing((-4427.3, -2942.5), (-4395.1, -3009.8), 8.4, SOUTH, (4.2, 4.2), 0.6, 6.0),
        school_wing((-4415.6, -2947.0), (-4373.9, -2925.6), 8.8, SOUTH, shift=0.6, before=4.0),
        school_wing((-4373.9, -2925.6), (-4343.8, -2983.8), 8.6, SOUTH, (4.2, 4.2), 0.6, 13.0),
        school_wing((-4366.2, -2921.3), (-4323.9, -2899.6), 8.0, (10.6, 13.1), shift=-0.6),
        school_wing((-4357.1, -2916.6), (-4330.4, -2902.7), 11.0, (14.5, 16.7), (5.5, 5.5), 0.4),
        school_wing((-4323.9, -2899.6), (-4293.8, -2957.9), 8.4, SOUTH, (4.2, 4.2), 0.6, 13.0),
        school_wing((-4316.3, -2895.5), (-4273.9, -2874.2), 8.5, SOUTH, shift=0.6, before=4.0),
        school_wing((-4273.9, -2874.2), (-4243.9, -2932.2), 7.9, SOUTH, (4.0, 4.0), 0.6, 13.0),
    ),
    terraces=(
        # the covered walks along the courts of the north
        walk(street_point(-60.0, 15.4), street_point(105.0, 15.4), 4.3, 9.1, 11.3),
        walk((-4416.6, -2937.4), (-4448.5, -2870.2), 4.0, 9.1, 11.3),
        walk((-4366.5, -2912.6), (-4391.4, -2865.3), 4.2, 9.1, 11.3),
        walk((-4317.5, -2887.0), (-4331.5, -2860.2), 4.0, 9.1, 11.3),
        # and those of the south-west court, as high as the wings
        flat_walk((-4385.0, -3004.6), (-4414.2, -2943.0)),
        flat_walk((-4414.2, -2949.7), (-4374.4, -2929.2)),
        flat_walk((-4374.7, -2930.0), (-4346.5, -2985.2)),
    ),
    chimneys=tuple(
        Stack(at, (1.0, 0.7), heading, foot, top)
        for heading, foot, top, places in (
            (5.0, 15.0, 20.4, (street_point(0.6, 3.2), street_point(7.6, 3.2))),
            (5.0, 15.0, 20.4, (street_point(34.3, 3.2), street_point(41.3, 3.2))),
            (5.0, 13.0, 18.0, (street_point(15.3, 4.7), street_point(26.3, 4.7))),
            (5.0, 9.0, 13.6, ((-4276.0, -2843.6), (-4272.0, -2843.4), (-4265.5, -2842.8))),
            (
                27.0,
                14.0,
                18.6,
                (
                    (-4421.0, -2949.0),
                    (-4399.3, -2993.8),
                    (-4364.6, -2932.0),
                    (-4352.0, -2957.0),
                    (-4357.0, -2907.0),
                    (-4343.0, -2899.0),
                    (-4354.5, -2912.0),
                    (-4336.0, -2902.0),
                    (-4315.0, -2911.0),
                    (-4304.0, -2932.5),
                    (-4292.5, -2949.0),
                    (-4313.0, -2891.0),
                    (-4294.0, -2881.0),
                    (-4279.0, -2873.0),
                    (-4265.0, -2881.5),
                    (-4258.5, -2897.5),
                    (-4249.0, -2916.0),
                ),
            ),
        )
        for at in places
    ),
    belfries=(
        Belfry(street_point(20.95, 6.4), 1.1, 15.5, 18.0, 19.4),
        Belfry((-4254.9, -2843.9), 1.5, 14.6, 17.8, 19.4),
    ),
    shapes=('plain', 'brick', 'brick', 'brick'),
    look='striped',
    # the centre of the outline lies in a court
    cover=((-4330.0, -2925.0), (-4292.0, -2925.0), (-4292.0, -2898.0), (-4330.0, -2898.0)),
)
# The Lycée Stendhal, the Jesuit college of the 17th century: four wings around a court, the chapel under a
# higher roof with its baroque stone front on the street, and a long two-storey building in the south. Its
# outline is that of OpenStreetMap; its eaves and ridges and the steps of the front are read on the IGN LiDAR
# HD (Licence Ouverte 2.0), above 211.5 m; the storeys, the arched bays and the front are measured on photos
# of the street and of the court (Wikimedia Commons). The windows of the southern building are estimated.
COLLEGE = (0.9994, -0.0359)  # along the street, to the east
COLLEGE_PITCH = 2.45  # m, between two windows: nine over the 22 m of the court


def college(east: float, south: float) -> Point:
    """A point from the north-west corner of the college, along the street and away from it (m)."""
    return (
        round(-4001.1 + COLLEGE[0] * east + COLLEGE[1] * south, 2),
        round(-2597.1 + COLLEGE[1] * east - COLLEGE[0] * south, 2),
    )


def college_wing(
    start: Point,
    end: Point,
    depth: float,
    heights: tuple[float, float],
    hips: tuple[float, float] = (0.0, 0.0),
) -> CastleBlock:
    """A wing of the college, its first wall between two points along the street and away from it."""
    return school_wing(college(*start), college(*end), depth, heights, hips, pitch=COLLEGE_PITCH)


def mirrored(offset: float) -> tuple[float, float]:
    """Two places on the front of the chapel, as far from its middle (m)."""
    return 10.0 - offset, 10.0 + offset


def pilasters(
    foot: float, head: float, *offsets: float
) -> tuple[tuple[float, float, float, float, float], ...]:
    """Pilasters on both sides of the front, each on its base and under its capital."""
    parts = ((0.45, foot, head, 0.25), (0.65, foot, foot + 0.7, 0.35), (0.65, head - 0.9, head, 0.4))
    return tuple(
        (middle - half, middle + half, low, high, out)
        for offset in offsets
        for middle in mirrored(offset)
        for half, low, high, out in parts
    )


COLLEGE_STOREYS = (
    (1.1, 1.3, 3.6, 1.1),
    (6.5, 7.3, 9.2, 1.05),
    (10.7, 11.4, 12.9, 1.05),
    (13.7, 14.2, 15.7, 1.0),
)
CHAPEL_FRONT = Front(
    (college(66.7, -0.5), college(46.7, -0.5), college(46.7, 0.6), college(66.7, 0.6)),
    # the scrolls narrow it from the cornice up to the pediment
    outline=(
        (0.0, -1.0),
        (20.0, -1.0),
        (20.0, 13.4),
        (19.0, 14.6),
        (17.6, 15.8),
        (16.9, 17.4),
        (16.7, 20.4),
        (18.0, 21.1),
        (10.0, 24.6),
        (2.0, 21.1),
        (3.3, 20.4),
        (3.1, 17.4),
        (2.4, 15.8),
        (1.0, 14.6),
        (0.0, 13.4),
    ),
    mouldings=(
        (0.0, 20.0, -1.0, 1.2, 0.2),
        *pilasters(1.2, 11.5, 3.1, 6.3, 9.2),
        *pilasters(14.2, 19.8, 3.1, 5.7),
        (0.0, 20.0, 11.5, 12.0, 0.45),
        (-0.3, 20.3, 12.9, 13.4, 0.9),
        (2.9, 17.1, 19.8, 20.2, 0.45),
        (2.0, 18.0, 20.7, 21.1, 0.8),
    ),
    pediments=((10.0, 7.7, 5.2, 1.4, 0.5), (10.0, 18.3, 5.0, 1.2, 0.5), (10.0, 21.1, 16.0, 3.5, 0.35)),
    niches=tuple(
        (middle, sill, width, height)
        for offset, sill, width, height in ((4.7, 4.0, 1.2, 3.1), (7.8, 4.0, 1.2, 3.1), (4.4, 15.0, 1.1, 2.6))
        for middle in mirrored(offset)
    ),
    doors=((10.0, 0.0, 2.6, 5.6),),
    clocks=((10.0, 15.9, 0.9),),
)
STENDHAL_STREET = Castle(
    'Lycée Stendhal',
    None,
    (-3944.0, -2594.0),
    COLLEGE_STOREYS,
    blocks=(
        college_wing((47.0, 0.4), (6.5, 0.4), 9.4, (16.7, 19.0)),
        college_wing((7.5, 0.4), (0.0, 0.4), 16.1, (17.0, 20.5)),
        college_wing((101.3, 1.1), (66.0, 1.1), 9.0, (16.7, 19.0), (0.0, 5.5)),
        CastleBlock(oblong(college(47.0, 0.5), (COLLEGE[1], -COLLEGE[0]), 40.5, 19.5), 20.3, 23.7),
    ),
    fronts=(CHAPEL_FRONT,),
    look='rose',
    # the centre of the outline lies in the court
    cover=(college(8.0, 43.0), college(67.0, 43.0), college(67.0, 0.0), college(8.0, 0.0)),
)
STENDHAL_COURT = Castle(
    'Lycée Stendhal, court',
    None,
    (-3944.0, -2594.0),
    COLLEGE_STOREYS,
    blocks=(
        # the wing of the clock, over the way into the court
        CastleBlock(
            oblong(college(8.6, 5.1), (COLLEGE[1], -COLLEGE[0]), 31.85, 10.5),
            17.0,
            19.1,
            sides=(
                spread(31.85, COLLEGE_PITCH),
                BLIND,
                replace(spread(31.85, COLLEGE_PITCH), arches=(15.93,), clocks=((15.93, 13.55, 0.55),)),
                BLIND,
            ),
        ),
        # the painted wall of the northern wing on the court, with the four bays of the old library
        CastleBlock(
            oblong(college(19.0, 10.0), COLLEGE, 22.3, 0.3),
            16.6,
            16.7,
            sides=(
                Side(
                    openings=tuple((x, 7.3, 1.05, 1.9, 2, 3) for x in (2.4, 6.0, 9.6, 13.2, 16.8, 20.4)),
                    bays=tuple((x, 10.9, 3.9, 4.8) for x in (2.9, 8.4, 13.9, 19.4)),
                ),
                BLIND,
                BLIND,
                BLIND,
            ),
        ),
        college_wing((8.6, 43.0), (47.2, 43.0), 11.3, (17.0, 19.1)),
        college_wing((-2.2, 31.8), (-2.2, 51.4), 11.5, (17.4, 20.6), (5.0, 5.0)),
        college_wing((41.2, 6.0), (41.2, 38.0), 12.0, (16.9, 19.2)),
        school_wing(
            (-3985.0, -2686.5), (-3886.5, -2638.1), 15.8, (9.5, 11.9), (7.5, 7.5), -0.5, pitch=COLLEGE_PITCH
        ),
    ),
    chimneys=tuple(
        Stack(at, (0.8, 0.6), -2.0, 16.0, 20.6)
        for at in (
            (-3991.5, -2614.0),
            (-3991.5, -2621.0),
            (-3974.0, -2607.0),
            (-3971.5, -2607.0),
            (-3984.5, -2637.2),
            (-3967.0, -2638.6),
            (-3995.0, -2645.5),
        )
    ),
    look='yellow',
)
CASTLES = (
    CHATEAU_DE_VIZILLE,
    UPPER_TILED_BUILDING,
    LOWER_TILED_BUILDING,
    METAL_ROOFED_BUILDINGS,
    TOUR_DE_L_ISLE,
    LYCEE_CHAMPOLLION,
    STENDHAL_STREET,
    STENDHAL_COURT,
)


def castle_record(castle: Castle) -> dict[str, Any]:
    """The castle document: {name, level: [x, y] (where its heights start), storeys, blocks: [{ring, eave,
    ridge, hips, sides, shift, flat?, corbels?}], domes, towers, terraces: [{ring, tops, rails, sides}],
    chimneys: [{ring, foot, top}], belfries?, shapes?, look?, cover?}."""

    def place(point: Point) -> list[float]:
        return [round(point[0], 1), round(point[1], 1)]

    def ring(points: Sequence[Point]) -> list[list[float]]:
        if not Polygon(points).exterior.is_ccw:
            raise ValueError(f'{castle.name}: a ring runs clockwise, its walls would face inwards')
        return [place(p) for p in points]

    def side(s: Side) -> dict[str, Any]:
        more = {'openings': s.openings, 'clocks': s.clocks, 'bays': s.bays}
        return {
            'windows': s.windows,
            'dormers': s.dormers,
            'arches': s.arches,
            **{key: places for key, places in more.items() if places},
        }

    def stack_ring(stack: Stack) -> list[list[float]]:
        a = math.radians(stack.heading)
        (length, width), (x, y) = stack.size, stack.at
        corner = (
            x - (math.cos(a) * length - math.sin(a) * width) / 2,
            y - (math.sin(a) * length + math.cos(a) * width) / 2,
        )
        return ring(oblong(corner, (math.cos(a), math.sin(a)), length, width))

    return {
        'name': castle.name,
        'level': place(castle.level),
        'storeys': castle.storeys,
        'blocks': [
            {
                'ring': ring(b.ring),
                'eave': b.eave,
                'ridge': b.ridge,
                'hips': b.hips,
                'sides': [side(s) for s in b.sides],
                'shift': b.shift,
                **({'flat': True} if b.flat else {}),
                **({'corbels': b.corbels} if b.corbels else {}),
            }
            for b in castle.blocks
        ],
        'domes': [asdict(d) for d in castle.domes],
        'towers': [asdict(t) for t in castle.towers],
        'terraces': [
            {
                'ring': ring(t.ring),
                'tops': [round(z, 1) for z in t.tops],
                'rails': t.rails,
                'sides': [[k, side(s)] for k, s in t.sides],
                **({'gallery': True} if t.gallery else {}),
            }
            for t in castle.terraces
        ],
        'chimneys': [{'ring': stack_ring(c), 'foot': c.foot, 'top': c.top} for c in castle.chimneys],
        **({'belfries': [asdict(b) for b in castle.belfries]} if castle.belfries else {}),
        **({'fronts': [asdict(f) | {'ring': ring(f.ring)} for f in castle.fronts]} if castle.fronts else {}),
        **({'shapes': castle.shapes} if castle.shapes else {}),
        **({'look': castle.look} if castle.look else {}),
        **({'cover': ring(castle.cover)} if castle.cover else {}),
    }


def castles(elements: Sequence[dict[str, Any]], keep_out: BaseGeometry | None = None) -> list[dict[str, Any]]:
    """The castles whose outline is among the elements, or that need none; with `keep_out`
    (carriageway, tram tracks), one is refused if a block, a tower, a terrace or a front does not keep
    ROAD_CLEARANCE from it."""
    known = {(e['type'], e['id']) for e in elements}
    chosen = [c for c in CASTLES if c.osm is None or c.osm in known]
    if keep_out is not None:
        for c in chosen:
            solids: list[BaseGeometry] = [Polygon(part.ring) for part in (*c.blocks, *c.terraces, *c.fronts)]
            solids += [ShapelyPoint(t.centre).buffer(t.radius + t.batter) for t in c.towers]
            if min(solid.distance(keep_out) for solid in solids) < ROAD_CLEARANCE:
                raise ValueError(f'{c.name}: closer than {ROAD_CLEARANCE} m to a road or a track')
    return [castle_record(c) for c in chosen]


@dataclass(frozen=True)
class Portal:
    """A portal standing out of the facade wall: its pairs of columns on the plinths of the OSM outline, `u`
    ranges in the frame of the church, `depth` out of the wall (m); the entablature spans `entablature_u`."""

    depth: float
    entablature_u: tuple[float, float]
    pairs: tuple[tuple[float, float], ...]


@dataclass(frozen=True)
class Aisle:
    """A low part of a church along its nave, on the outline over `t`, from its low wall at u `low_u` to the
    wall it leans on at `high_u`: its lean-to roof rises from `eave` to `top` between them (m)."""

    t: tuple[float, float]
    low_u: float
    high_u: float
    eave: float
    top: float


@dataclass(frozen=True)
class Church:
    """A church drawn by hand, its parts placed in the frame of its outline: `t` along the long axis from the
    apse to the facade, `u` across to the right, from the left edge seen from the apse (m). The walls rise
    from the whole outline; the nave carries a gabled roof (its facade a gable) or a hipped one (its facade
    flat under the eaves), the transept a gabled roof, the apse a roof fanning up to its apex, the tower a
    pyramid or a dome; a church has a transept, an apse and a tower only when it gives their measures. The
    apse roof rises to `apse_top`: at the start of the transept, or up a hipped nave to the height it reaches
    there. `style` names the drawings of the walls and the facade: "basilica" (rubble stone, a rose window),
    "chapel" (render over an ashlar base, a portal with columns and a clock) or "classical" (an order of
    pilasters across the whole front, an upper storey with a clock and a pediment between two scrolls) or
    "aisled" (aisledChurch.js: the nave and its apse rise to the eaves over the low `aisles`).
    With `front_t`, the walls stop at that t: the OSM outline ends on pilasters drawn on the facade; `steps`
    (width, depth) stand in front of the facade on its axis."""

    name: str
    osm: tuple[str, int]
    facade_heading: float  # degrees counter-clockwise from east, the way the facade looks
    eave: float  # top of the walls
    ridge: float  # ridge of the nave
    nave_t: tuple[float, float]
    nave_u: tuple[float, float]
    transept_t: tuple[float, float] | None = None  # across the whole outline
    apse_top: float = 0.0  # apex of the roof of the apse, at the start of the transept
    tower_t: tuple[float, float] | None = None
    tower_u: tuple[float, float] | None = None
    shaft: float = 0.0  # top of the stone shaft of the tower
    belfry: float = 0.0  # top of its belfry
    spire: float = 0.0  # tip of its pyramid
    style: str = 'basilica'
    roof: str = 'gabled'
    portal: Portal | None = None
    tower_roof: str = 'pyramid'  # or "dome"
    front_t: float | None = None
    steps: tuple[float, float] | None = None
    aisles: tuple[Aisle, ...] = ()


# The Basilique Saint-Joseph, consecrated in 1924 (Wikipédia FR, Basilique Saint-Joseph de Grenoble): 55 m
# long, 34 m wide at the chapels, the spire up to 38 m; the facade looks onto the place de Metz, the tower at
# its north corner. The parts are measured in the frame of the OSM outline (way 33233635): the nave 20.6 m
# wide, the transept over t 12.3 to 32.1 m, the apse before it, the tower on its BD TOPO block (8.3 m square,
# 28.4 m to the top of the belfry). The walls (12 m), the ridge (20.4 m) and the top of the shaft (23.2 m)
# are scaled on the facade of Wikimedia Commons, File:Place_de_Metz_à_Grenoble.jpg (Jean-Paul Corlin 2026,
# CC0) by the 38 m of the spire; the main BD TOPO block (16.2 m, flat) lies between the walls and the ridge.
BASILIQUE_SAINT_JOSEPH = Church(
    'Basilique Saint-Joseph',
    ('way', 33233635),
    60.0,
    12.0,
    20.4,
    (12.3, 60.6),
    (6.9, 27.5),
    (12.3, 32.1),
    16.0,
    (50.8, 59.1),
    (0.9, 9.4),
    23.2,
    28.4,
    38.0,
)
# The Chapelle Sainte-Marie-d'en-Bas, chapel of the Visitation convent built from 1647 (Wikipédia FR,
# Chapelle Sainte-Marie-d'en-Bas), its Doric portal a gift of Louis XV in the mid-18th century; a theatre
# since 1988 (OSM way 35074213, rue Très-Cloîtres). One nave 33.1 x 10.1 m in the frame of the OSM outline,
# no transept, apse or tower; the facade looks north-north-east onto the square with its steps, its two
# pairs of columns mapped as plinths 0.9 m out of the wall (u 1.6 to 3.3 and 6.4 to 8.1 m), the portal
# cut off the outline of the walls and drawn on its own. The eaves (12.7 m) and the entablature (7.1 m
# wide) are scaled on Wikimedia Commons, File:Sainte_Marie_d'en_bas_-_Grenoble.JPG (Milky 2009, public
# domain) by the 10.1 m of the facade; the hipped roof is seen from below there, its ridge taken at the
# BD TOPO block (17.2 m, flat), a pitch of 42 degrees.
SAINTE_MARIE_D_EN_BAS = Church(
    "Chapelle Sainte-Marie-d'en-Bas",
    ('way', 35074213),
    68.5,
    12.7,
    17.2,
    (0.0, 33.1),
    (0.0, 10.1),
    style='chapel',
    roof='hipped',
    portal=Portal(0.9, (1.3, 8.4), ((1.6, 3.3), (6.4, 8.1))),
)
# The Église Saint-Louis, built 1689-1699 by Claude Mollard de Dieulamant for bishop Le Camus, its portal on
# the rue Félix-Poulat (Wikipédia FR, Église Saint-Louis de Grenoble: a Latin cross that its OSM outline,
# way 23100587, does not show). In the frame of the outline: 40.1 x 26.5 m from the round chevet (t 0 to 4)
# to the front wall, the pilasters of the outline standing up to 0.9 m out of it; the facade looks north-east
# onto the street and its tram. The tower stands on its BD TOPO block at the rear corner beside the chevet
# (t 5.6 to 13.7, u 0.2 to 6.8; drawn from u 0.6, inside the side wall), its belfry up to the 34.3 m of that
# block, the walls up to the 21.1 m of the main block (BD TOPO heights, taken at the gutters). The facade,
# its steps and the belfry are scaled on Wikimedia Commons, File:Eglise_Saint_Louis_in_Grenoble.jpg
# (AnonymousGuyFawkes 2022, CC BY-SA 4.0) by the 26.5 m of the front; the slate roof, hipped behind the
# pediment, rises 3 m over its apex (30 m) on the postcard
# File:Grenoble.Église_Saint-Louis.Rue_Félix-Poulat.jpg (1903, public domain).
SAINT_LOUIS = Church(
    'Église Saint-Louis',
    ('way', 23100587),
    45.0,
    21.1,
    33.0,
    (4.0, 40.1),
    (0.2, 26.7),
    apse_top=33.0,
    tower_t=(5.6, 13.7),
    tower_u=(0.6, 6.8),
    shaft=28.2,
    belfry=34.3,
    spire=38.5,
    style='classical',
    roof='hipped',
    tower_roof='dome',
    front_t=40.1,
    steps=(8.0, 3.0),
)
# The Église Saint-Ferjus of La Tronche, of 1845 (Wikimedia Commons,
# File:Eglise_Saint_Ferjus_-_La_Tronche.JPG, Milky 2011, CC0). In the frame of its OSM outline (way
# 150136786): the front of the nave 0.8 m out of those of the aisles, the round apse at the other end (t 3
# to 7.9), a chapel and the sacristies along both aisles. The heights are measured on that photo, its camera
# (26 mm lens) solved by least squares on the corners of the OSM outline, 21 m from the facade: the eaves of
# the nave 13 m, its pediment 15.9 m, the foot of the belfry 15.6 m, the eaves of the tower 20.4 m, within
# about 0.4 m. The one BD TOPO block says 10.4 m, between the aisles and the nave. The tower stands beside
# the start of the apse, seen on the IGN aerial view with the lean-to roofs of the aisles and of the
# annexes; their heights, and those of the side windows, are estimated. The plan-relief of Grenoble of 1848
# shows the same volumes (File:Eglise_St_Ferjus_sur_plan-relief_de_Grenoble_(1848).JPG).
SAINT_FERJUS = Church(
    'Église Saint-Ferjus',
    ('way', 150136786),
    157.0,
    13.0,
    15.8,
    (7.9, 34.7),
    (9.6, 18.5),
    apse_top=15.8,
    tower_t=(7.7, 12.4),
    tower_u=(18.1, 22.7),
    shaft=15.6,
    belfry=20.4,
    spire=22.2,
    style='aisled',
    steps=(6.3, 1.6),
    aisles=(
        Aisle((19.7, 33.9), 5.6, 9.6, 6.0, 8.0),
        Aisle((2.9, 19.7), 0.0, 9.6, 3.6, 8.0),
        Aisle((19.6, 33.9), 22.0, 18.5, 6.0, 8.0),
        Aisle((12.4, 19.6), 22.3, 18.5, 6.0, 8.0),
        Aisle((0.0, 19.6), 27.7, 22.3, 3.3, 5.5),
    ),
)
CHURCHES = (BASILIQUE_SAINT_JOSEPH, SAINTE_MARIE_D_EN_BAS, SAINT_LOUIS, SAINT_FERJUS)


def church_frame(outline: Polygon, heading: float) -> tuple[Point, Point, Point]:
    """Origin, unit long axis (towards `heading`) and unit axis across (to its right) of an outline: the long
    side of its smallest rectangle, the origin at its smallest t and u."""
    rectangle = outline.minimum_rotated_rectangle
    if not isinstance(rectangle, Polygon):
        raise ValueError('the outline has no area')
    c = list(rectangle.exterior.coords)
    sides = [(c[k + 1][0] - c[k][0], c[k + 1][1] - c[k][1]) for k in (0, 1)]
    dx, dy = max(sides, key=lambda d: math.hypot(*d))
    norm = math.hypot(dx, dy)
    a = math.radians(heading)
    if dx * math.cos(a) + dy * math.sin(a) < 0:
        dx, dy = -dx, -dy
    along = (dx / norm, dy / norm)
    across = (along[1], -along[0])
    points = list(outline.exterior.coords)
    t0 = min(x * along[0] + y * along[1] for x, y in points)
    u0 = min(x * across[0] + y * across[1] for x, y in points)
    origin = (along[0] * t0 + across[0] * u0, along[1] * t0 + across[1] * u0)
    return origin, along, across


def ring_of(polygon: BaseGeometry, what: str) -> list[list[float]]:
    """The corners of a polygon, rounded to the decimetre, its closing corner and the corners that the
    rounding merges left out."""
    if not isinstance(polygon, Polygon) or polygon.is_empty:
        raise ValueError(f'{what} is not one outline')
    out: list[list[float]] = []
    for x, y in list(polygon.exterior.coords)[:-1]:
        corner = [round(x, 1), round(y, 1)]
        if not out or corner != out[-1]:
            out.append(corner)
    return out[:-1] if len(out) > 1 and out[-1] == out[0] else out


def apse_of(
    church: Church, outline: Polygon, at: Callable[[float, float], list[float]], width: float
) -> dict[str, Any]:
    """The apse: the outline before the transept, or before the nave without one, its roof fanning up to
    `apse_top` on the axis; after a transept at its start, up a hipped nave where its back slope reaches
    that height."""
    start = church.transept_t[0] if church.transept_t is not None else church.nave_t[0]
    before = Polygon([at(-1, -1), at(start, -1), at(start, width + 1), at(-1, width + 1)])
    if church.aisles:
        # between the annexes that stand beside it
        u0, u1 = church.nave_u
        before = Polygon([at(-1, u0), at(start, u0), at(start, u1), at(-1, u1)])
    piece = outline.intersection(before)
    # a wall running along the cut leaves slivers beside the apse
    pieces = list(piece.geoms) if isinstance(piece, MultiPolygon) else [piece]
    largest = max(pieces, key=lambda g: g.area)
    ring = ring_of(largest.simplify(0.2), f'{church.name}: the apse before the nave')
    middle = sum(church.nave_u) / 2
    apex_t = start
    if church.transept_t is None and church.roof == 'hipped':
        half = (church.nave_u[1] - church.nave_u[0]) / 2
        apex_t += half * (church.apse_top - church.eave) / (church.ridge - church.eave)
    return {'ring': ring, 'apex': at(apex_t, middle), 'top': church.apse_top}


def aisle_ring(
    aisle: Aisle, outline: Polygon, frame: tuple[Point, Point, Point], name: str
) -> list[list[float]]:
    """The top of the walls of a low part of a church, [x, y, z] each, up its lean-to roof."""
    (ox, oy), along, across = frame
    corners = [(t, u) for t in aisle.t for u in (aisle.low_u, aisle.high_u)]
    a, b, c, d = [(ox + along[0] * t + across[0] * u, oy + along[1] * t + across[1] * u) for t, u in corners]
    ring = ring_of(outline.intersection(Polygon([a, b, d, c])).simplify(0.2), f'{name}: an aisle')

    def height(x: float, y: float) -> float:
        u = (x - ox) * across[0] + (y - oy) * across[1]
        share = (u - aisle.low_u) / (aisle.high_u - aisle.low_u)
        return round(aisle.eave + (aisle.top - aisle.eave) * min(1.0, max(0.0, share)), 2)

    return [[x, y, height(x, y)] for x, y in ring]


def church_record(church: Church, element: dict[str, Any], to_xy: Projection) -> dict[str, Any]:
    """The church document: {name, style, roof, outline, eave, ridge, nave (four corners, the facade from
    corner 0 to 1), transept (its gables from corner 0 to 1 and 2 to 3), apse: {ring, apex, top}, tower:
    {ring, shaft, belfry, spire, roof}, portal: {ring, plinths, columns}, steps (four corners, the front
    from corner 0 to 1), aisles: [{ring}] of an aisled church}; another part the church lacks is None."""
    outline = Polygon(geometry(element, to_xy))
    origin, along, across = church_frame(outline, church.facade_heading)

    def at(t: float, u: float) -> list[float]:
        return [
            round(origin[0] + along[0] * t + across[0] * u, 1),
            round(origin[1] + along[1] * t + across[1] * u, 1),
        ]

    def rect(ts: tuple[float, float], us: tuple[float, float]) -> list[list[float]]:
        return [at(ts[1], us[0]), at(ts[1], us[1]), at(ts[0], us[1]), at(ts[0], us[0])]

    width = max(x * across[0] + y * across[1] for x, y in outline.exterior.coords) - min(
        x * across[0] + y * across[1] for x, y in outline.exterior.coords
    )
    length = max(x * along[0] + y * along[1] for x, y in outline.exterior.coords) - min(
        x * along[0] + y * along[1] for x, y in outline.exterior.coords
    )
    middle = sum(church.nave_u) / 2
    record: dict[str, Any] = {
        'name': church.name,
        'style': church.style,
        'roof': church.roof,
        'outline': [list(c) for c in geometry(element, to_xy)[:-1]],
        'eave': church.eave,
        'ridge': church.ridge,
        'nave': rect(church.nave_t, church.nave_u),
        'transept': None,
        'apse': None,
        'tower': None,
        'portal': None,
        'steps': None,
    }
    if church.transept_t is not None:
        transept = rect(church.transept_t, (0.0, width))
        record['transept'] = transept[1:] + transept[:1]
    if church.apse_top > 0:
        record['apse'] = apse_of(church, outline, at, width)
    if church.tower_t is not None and church.tower_u is not None:
        record['tower'] = {
            'ring': rect(church.tower_t, church.tower_u),
            'shaft': church.shaft,
            'belfry': church.belfry,
            'spire': church.spire,
            'roof': church.tower_roof,
        }
    # the walls stop at the facade wall; what stands out of it is drawn with the facade or the portal
    wall = length - church.portal.depth if church.portal is not None else church.front_t
    if wall is not None:
        behind = Polygon([at(-1, -1), at(wall, -1), at(wall, width + 1), at(-1, width + 1)])
        record['outline'] = ring_of(outline.intersection(behind).simplify(0.05), f'{church.name}: the walls')
    if church.aisles:
        frame = (origin, along, across)
        record['aisles'] = [{'ring': aisle_ring(a, outline, frame, church.name)} for a in church.aisles]
    if church.steps is not None:
        steps_width, depth = church.steps
        front = church.nave_t[1]
        record['steps'] = rect((front, front + depth), (middle - steps_width / 2, middle + steps_width / 2))
    if church.portal is not None:
        portal = church.portal
        wall = length - portal.depth
        front = (wall, length)
        record['portal'] = {
            'ring': rect(front, portal.entablature_u),
            'plinths': [rect(front, pair) for pair in portal.pairs],
            # two columns on each plinth, at its quarters
            'columns': [
                at((wall + length) / 2, u0 + (u1 - u0) * k / 4) for u0, u1 in portal.pairs for k in (1, 3)
            ],
        }
    return record


def churches(
    elements: Sequence[dict[str, Any]], to_xy: Projection, keep_out: BaseGeometry | None = None
) -> list[dict[str, Any]]:
    """The churches drawn by hand whose outline is among the elements; with `keep_out` (carriageway, tram
    tracks), a church is refused if its outline, its portal or its steps overlap it."""
    by_key = {(e['type'], e['id']): e for e in elements}
    out = [church_record(c, by_key[c.osm], to_xy) for c in CHURCHES if c.osm in by_key]
    if keep_out is not None:
        for record in out:
            parts = [record['outline'], *([record['portal']['ring']] if record['portal'] else [])]
            parts += [record['steps']] if record['steps'] else []
            if any(Polygon(ring).intersects(keep_out) for ring in parts):
                raise ValueError(f'{record["name"]}: over a road or a track')
    return out


@dataclass(frozen=True)
class Wing:
    """A wing of a mansion under a hipped roof of one pitch on its four sides: a rectangle on the facade line
    from the OSM node `face[0]` to `face[1]` of the outline, `depth` into the outline. Its `span` (m along
    the face from the first node; None: the whole face) bounds its dormers; its roof `reach`es past the span
    at both ends (m), to run into the roof of a neighbouring wing. The roof rises from its `eave` (None: the
    eaves of the mansion) to `ridge`, over walls of `storeys` rows of windows (1 to 3, 4 on rusticated walls:
    FACADE_STOREYS), and `dormers` stand evenly along the span on its facade slope, where the facade is a
    wall of the outline (m). On a hillside its storeys start from its `floor`, the terrace it stands on over
    the lowest ground of the outline (m): its walls go on down to that ground as a plinth. A wing
    behind another starts `inset` from the facade line (m)."""

    face: tuple[int, int]
    depth: float
    ridge: float
    span: tuple[float, float] | None = None
    reach: tuple[float, float] = (0.0, 0.0)
    dormers: int = 0
    eave: float | None = None
    storeys: int = 3
    floor: float = 0.0
    inset: float = 0.0


@dataclass(frozen=True)
class RoundTower:
    """A round tower against a mansion, the outline curving around it from the OSM node `arc[0]` to `arc[1]`:
    its circle passes through both, its centre outside the outline; a base of other stone up to `base`, its
    walls up to `wall`, a cone up to `top` (m)."""

    arc: tuple[int, int]
    radius: float
    base: float
    wall: float
    top: float


@dataclass(frozen=True)
class Frontispiece:
    """A bay of dressed stone standing `depth` out of the facade from the OSM node `face[0]` to `face[1]`,
    over `span` (m along it from the first node), up to the eaves, under a dormer with a clock."""

    face: tuple[int, int]
    span: tuple[float, float]
    depth: float


@dataclass(frozen=True)
class Lantern:
    """A bell-cote on the ridge of the wing `wing` (its index in the mansion), `along` its face from the first
    node (m): `sides` faces of `radius`, open walls up to `wall` over the ridge, a slate spire up to `top`
    over it (m)."""

    wing: int
    along: float
    sides: int
    radius: float
    wall: float
    top: float


@dataclass(frozen=True)
class Section:
    """A stretch of a composed facade: its `kind` (a drawing of tuscan.js, parliament.js or villa.js), its
    `length` (m, stretched with its neighbours to the length of the face), its `bays` of one window on each
    storey, and the height of its `attic`, a low wall over the cornice (0: none). It rises to the eaves of
    the wing `wing` (its index in the mansion) from its floor."""

    kind: str
    length: float
    bays: int
    attic: float = 0.0
    wing: int = 0


@dataclass(frozen=True)
class Porch:
    """A balcony on `pillars` square pillars of `pillar` (m) in front of the facade from the OSM node
    `face[0]` to `face[1]`: its middle `along` it, its `width` and its `depth` out of it (m)."""

    face: tuple[int, int]
    along: float
    width: float
    depth: float
    pillars: int
    pillar: float


@dataclass(frozen=True)
class Apse:
    """A tower of `sides` faces standing out of the facade from the OSM node `face[0]` to `face[1]`, one face
    along it: its centre `along` the face and `inset` into the outline, its `radius` to the corners, its walls
    up to `wall` and its roof up to `top` (m)."""

    face: tuple[int, int]
    along: float
    inset: float
    sides: int
    radius: float
    wall: float
    top: float


@dataclass(frozen=True)
class Chimney:
    """A stack of brick on the ridge of the wing `wing` (its index in the mansion), `along` its face from the
    first node (m): `width` along the ridge, `depth` across it, up to `rise` over it, its foot
    `sunk` deeper where it stands on a hip (m)."""

    wing: int
    along: float
    width: float
    depth: float
    rise: float
    sunk: float = 0.0


@dataclass(frozen=True)
class Mansion:
    """A mansion drawn by hand: walls on the whole OSM outline, each part up to the eaves of its wing (`eave`
    by default), its wings under hipped roofs that stay inside the outline (out to the eaves, never over a
    neighbouring building), round towers, a frontispiece (m), and the `facade` its walls are drawn with. Its
    OSM outline is a way, or a multipolygon of one outer way whose inner ways are courts. With `sections` its
    walls are composed facades instead: the sections along each face, from one OSM node to another, the faces
    following each other round the outline in its order; the walls of its courts are drawn as `court`."""

    name: str
    osm: tuple[str, int]
    eave: float
    wings: tuple[Wing, ...]
    towers: tuple[RoundTower, ...] = ()
    frontispiece: Frontispiece | None = None
    facade: str = 'render'  # the drawing of its walls and roofs: a key of FACADE_STOREYS
    lanterns: tuple[Lantern, ...] = ()
    sections: tuple[tuple[tuple[int, int], tuple[Section, ...]], ...] = ()
    court: str = ''
    apses: tuple[Apse, ...] = ()
    chimneys: tuple[Chimney, ...] = ()
    porches: tuple[Porch, ...] = ()


# The Hôtel de Lesdiguières, begun in 1602 by Pierre La Cuisse for François de Bonne, duc de Lesdiguières,
# the town hall of Grenoble from 1719 to 1967; its slate roofs, the Créqui wing with its balcony and the
# clock on its roof, and the Tour de la Trésorerie at its corner (Wikipédia FR, Hôtel de Lesdiguières;
# Mérimée PA38000042). OSM way 32521582: the garden block faces the Jardin de Ville from node 365715037
# (south) to node 713845657, the north-west wing the garden from node 365715422 to node 365715415, the
# street range the rue Hector-Berlioz from the tower (node 365715352) to node 365715345. One BD TOPO block
# covers it, 16.8 m to the gutters: the eaves. The rest is scaled on Wikimedia Commons,
# File:Hôtel_de_Lesdiguières_-_Juin_2012.jpg (Matthieu Riegler, CC BY 3.0) by those 16.8 m, with the bays
# of the postcard File:Grenoble_hotel_ville_Hôtel_de_Lesdiguières_(23349719929).jpg (Léo Mabmacien,
# CC BY-SA 2.0): the garden block is twelve bays of 3.9 m, a pavilion of three at each end under a roof
# 2 m higher, and the white frontispiece of three bays beside the north pavilion. The tower, round in its
# notch of the outline (nodes 365715352 to 10015781521), is scaled on its windows on
# File:Tour_de_la_trésorerie_--_Grenoble.jpg (Milky 2008, CC BY-SA 3.0): 6.6 m across, its walls 2.5
# times that, its cone once, white limestone up to 10 m under the yellow molasse. The north-west wing and the
# street range are lower, two storeys under 13 m eaves: on the front view from the garden
# File:At_Grenoble_2025_288.jpg (Mike Peel, CC BY-SA 4.0), where the doors of the north-west wing and of
# the garden block beside it are of one size, its cornice stands at 0.78 of the 16.8 m eaves (13.0 m; 12.9 m
# on File:Hôtel_de_Lesdiguières_-_Juin_2012.jpg), and the street range carries the same cornice round the
# tower, at the band of its base (File:Grenoble_-_Hotel_de_Lesdiguiere_2.jpg, Christophe Finot,
# CC BY-SA 2.5). The BD TOPO has no block of their own, and no view shows the small wing: it keeps 16.8 m.
LESDIGUIERES_GARDEN = (365715037, 713845657)
HOTEL_DE_LESDIGUIERES = Mansion(
    'Hôtel de Lesdiguières',
    ('way', 32521582),
    16.8,
    (
        Wing(LESDIGUIERES_GARDEN, 16.2, 27.5, (0.0, 11.8), dormers=1),
        Wing(LESDIGUIERES_GARDEN, 16.2, 25.5, (11.8, 35.4), (8.0, 8.0), dormers=4),
        Wing(LESDIGUIERES_GARDEN, 16.2, 27.5, (35.4, 47.3), dormers=1),
        Wing((365715422, 365715415), 20.0, 26.0, (0.0, 40.0), (6.0, 0.0), dormers=6, eave=13.0, storeys=2),
        Wing((365715352, 365715345), 9.0, 21.5, (0.0, 19.0), (0.0, 6.0), dormers=4, eave=13.0, storeys=2),
        Wing((365715239, 365715330), 7.0, 21.0),
    ),
    (RoundTower((365715352, 10015781521), 3.3, 10.0, 17.0, 23.6),),
    # on the wall from node 713845659, which the straight garden facade misses by 0.7 m
    Frontispiece((713845659, 713845657), (-2.3, 9.5), 0.3),
)
# The Hôtel de préfecture de l'Isère, built from 1862 to 1866 by Charles-Auguste Questel on the place de
# Verdun (Wikipédia FR, Hôtel de préfecture de l'Isère; Mérimée PA00135711). OSM relation 53331, one outer
# way and its inner court: the palace on the square, a pavilion at each end of its facade (nodes 313872776
# to 313872774, 313872766 to 373418922) and its avant-corps in the middle (313872770 to 313872769); its
# east range on the rue Général Marchand (373418922 to 313872764) and the ranges round the court; at the
# west, the low range with the portal (313872781 to 313872778) and the end building (313872785 to
# 313872752). Heights scaled on Wikimedia Commons, File:Préfecture_de_l'Isère_-_2011.JPG (Matthieu Riegler,
# CC BY 3.0), a front view of the palace, by the width of its west pavilion in OSM (13.4 m): its cornice at
# 13.2 m over two storeys (the BD TOPO block of the palace says 16.5 m: it is no gutter height there). The
# roofs seen from the square stand back from the facade, about 50 m away: their tops are raised by the
# ratio of the distances (the pavilions 18.1 m seen, 20.5 m; the ranges 16.7 m seen, 19 m). The portal
# range and the end building are scaled by that cornice on File:Préfecture_de_l'Isère_2.JPG (Milky, FAL):
# 8.0 m to 10.5 m, and 13.2 m over three storeys to 18 m (their BD TOPO blocks: 9.1 m and 16.0 m).
PREFECTURE_DE_L_ISERE = Mansion(
    "Hôtel de préfecture de l'Isère",
    ('relation', 53331),
    13.2,
    (
        Wing((313872773, 313872767), 17.0, 19.0, dormers=11, storeys=2),
        Wing((313872770, 313872769), 12.0, 20.5, dormers=1, storeys=2),
        Wing((313872776, 313872774), 14.0, 20.5, dormers=3, storeys=2),
        Wing((313872766, 373418922), 14.0, 20.5, dormers=3, storeys=2),
        Wing((373418922, 313872764), 16.0, 19.0, dormers=10, storeys=2),
        Wing((313872761, 313872762), 15.0, 18.5, storeys=2),
        Wing((313872760, 313872761), 8.0, 17.5, storeys=2),
        Wing((313872757, 313872758), 13.0, 18.5, storeys=2),
        Wing((313872781, 313872778), 8.0, 10.5, dormers=3, eave=8.0, storeys=1),
        Wing((313872785, 313872752), 13.0, 18.0, dormers=5, storeys=3),
    ),
    facade='ashlar',
)
# The former bishop's palace of Grenoble, the Musée de l'Ancien Évêché since 1998, against the north side of
# the cathedral Notre-Dame: its oldest walls of the 12th century, its facades on the square and on the court
# of the 17th (Wikipédia FR, Musée de l'Ancien Évêché). OSM way 33695010: the main range along the court
# from node 385226937 (its corner on the place Notre-Dame) to node 385226935, about 10 m deep; its west end on
# the square (385226937 to 385226941) 16.8 m wide, deeper by a block standing south of the range; the lower
# east block on the garden (385226934 to 385226928). One BD TOPO block covers it, 14.6 m to the gutters: the
# eaves. Four storeys on Wikimedia Commons, File:At_Musée_de_l'Ancien_Évêché,_Grenoble_2025_003.jpg (Mike
# Peel, CC BY-SA 4.0), the court facade seen from the front, scaled by those 14.6 m: a banded ground floor up
# to 4.5 m, the second storey the tallest, a low one under the cornice; canal tiles at the eaves, no dormer.
# On File:Musée_de_l'Ancien_Évêché.jpg (Isere-culture, CC BY-SA 4.0), from over the square, four bays on the
# west end and a low hipped roof; the east block, with its great arch on the court
# (File:At_Musée_de_l'Ancien_Évêché,_Grenoble_2025_005.jpg, Mike Peel, CC BY-SA 4.0), has its eaves over
# its tall windows, at the height of the second-storey windows of the range: about 12 m. The roofs rise at
# about 0.45 (24 degrees), the pitch of the hip seen from the square.
ANCIEN_EVECHE = Mansion(
    "Musée de l'Ancien Évêché",
    ('way', 33695010),
    14.6,
    (
        Wing((385226937, 385226935), 10.0, 16.9, storeys=4),
        Wing((385226937, 385226941), 7.9, 16.4, storeys=4),
        Wing((385226934, 385226933), 15.9, 14.8, (0.0, 12.7), eave=12.0, storeys=3),
    ),
    facade='rusticated',
)
# The museum-library of Grenoble on the place de Verdun, built by Charles-Auguste Questel, the architect of
# the Préfecture on the same square, and opened in 1870; the library until 1970, the museum until 1992, now
# the "Ancien musée de peinture" (Wikipédia FR, Musée-bibliothèque de Grenoble). OSM way 28710703: its front
# on the square from node 315608256 to node 315608262 (47.9 m), a pavilion at each end of it (11.4 m to node
# 315608257, 11.3 m from node 315608261) standing 2.5 m out of the central body (315608259 to 315608260),
# 13.3 m deep; behind them the long galleries, 47.9 m wide, back to the rue Dominique-Villars (from the
# corner 315608264 along the north side), as on the plan by Questel, File:Plan_musée-bibliothèque_-_Grenoble
# .jpg (Milky, CC BY-SA 3.0). One BD TOPO block covers it, 17.2 m: the cornice of the pavilions on
# Wikimedia Commons, File:Grenoble_-_Ancien_musée-bibliothèque_-_2017-09-29.jpg (Jvillafruela, CC BY-SA 4.0),
# the front seen from the square, scaled by the 11.4 m of the north pavilion (17.5 m): two storeys over a
# white plinth, their hipped slate roofs up to 19.6 m; the cornice of the central body at 16.6 m, its roof
# up to 19 m. The galleries are lower, their cornice at two thirds of the pavilions' on
# File:Ancien_musée-bibliothèque_de_Grenoble_abc2.jpg (Patafisik, CC BY-SA 4.0) and on
# File:Ancien_musée-bibliothèque_-_Grenoble.JPG (Milky, CC BY-SA 3.0): 11.5 m, one row of tall windows;
# their glazed roofs rise to about the cornice of the pavilions (16.5 m).
MUSEE_BIBLIOTHEQUE = Mansion(
    'Musée-bibliothèque',
    ('way', 28710703),
    17.2,
    (
        Wing((315608256, 315608262), 13.3, 19.6, (0.0, 11.4), storeys=2),
        Wing((315608256, 315608262), 13.3, 19.6, (36.6, 47.9), storeys=2),
        Wing((315608259, 315608260), 10.8, 19.0, eave=16.6, storeys=2),
        Wing((315608264, 315608256), 47.5, 16.5, (0.0, 71.9), eave=11.5, storeys=1),
    ),
    facade='museum',
)
# The convent of the Visitation founded in 1619 up the hillside of the Bastille, over the quai Perrière and
# the Isère; the Musée dauphinois since 1968 (Wikipédia FR, Musée dauphinois). OSM relation 1102624: one outer
# way round its court, its wings on terraces up to 22.1 m over the montée Chalemont (the lowest ground of the
# outline, 239.9 m in the RGE ALTI of the game). BD TOPO covers it with one block of 2451 m2, 18.5 m high from
# 246.7 m, its lowest roof at 265.2 m. The south range over the montée (from node 822175759 to node 822175720,
# 12 m deep) has its eaves at 24.1 m over the lowest ground (264.0 m, just under that roof), five rows of
# windows from its terrace at 4.6 m, and the hexagonal bell-cote on its ridge, hung with slate, open arches
# under a slate spire, as on Wikimedia Commons, File:Musée_Dauphinois_-_Grenoble.JPG (Milky, FAL) and
# File:Extérieur_du_Musée_dauphinois.jpg (Jack Trebor Prod, GFDL). The west end (822175821 to 822175869) steps
# down the montée to 17.8 m, the low east wing along it (822175777 to 822175792) to 13 m. The ranges up the
# slope (the west range from 822175864, the north range from 822175851, the east range from 12818799341) stand
# on terraces at 14.4 to 22.1 m; their eaves at 32.1 m (272.0 m) are estimated two storeys over the south
# range's, as they rise over it seen from the quai on File:Musée_dauphinois.jpg and
# File:Musée_dauphinois02.jpg (simdaperce, CC BY-SA 3.0). Render walls with dark shutters on
# File:Musée_dauphinois_2.jpg (Exilexi, CC BY 4.0); tiles, flat in the court, from above on
# File:Musée_Dauphinois_(Grenoble).jpg (Jean-Paul Corlin, CC BY-SA 4.0). The dormers of the court are not
# drawn.
SAINTE_MARIE_D_EN_HAUT = Mansion(
    "Monastère de Sainte-Marie-d'en-Haut",
    ('relation', 1102624),
    24.1,
    (
        Wing((822175759, 822175720), 12.0, 26.8, storeys=5, floor=4.6),
        Wing((822175821, 822175869), 10.0, 20.0, eave=17.8, storeys=3, floor=5.8),
        Wing((822175864, 822175746), 9.5, 34.2, eave=32.1, storeys=4, floor=14.4),
        Wing((822175851, 822175864), 7.6, 33.8, eave=32.1, storeys=2, floor=22.1),
        Wing((12818799341, 822175802), 11.5, 34.7, eave=32.1, storeys=4, floor=15.0),
        Wing((822175777, 822175792), 9.0, 15.0, eave=13.0, storeys=3, floor=0.5),
    ),
    facade='convent',
    lanterns=(Lantern(0, 34.0, 6, 1.3, 3.0, 7.0),),
)
# The Muséum d'histoire naturelle on the rue Dolomieu, along the Jardin des Plantes, built from 1849 to 1855
# by the municipal architect Paul Benoît Barillon in the Tuscan order, a colonnade of stone of the Échaillon
# on its garden front (Wikipédia FR, Muséum d'histoire naturelle de Grenoble; Mérimée PA00117196). OSM way
# 35095625: 71.6 m along the garden (from node 315583552 to node 315583457) and 12.9 m deep. One BD TOPO
# block covers it, its gutters at 225.6 m, 13.6 m over the ground, its roof up to 228.7 m: hipped, of slate,
# on the IGN aerial view. On Wikimedia Commons, File:Museum_d'histoire_naturelle_--_Grenoble.JPG (Milky, CC
# BY-SA 3.0), the garden front: a pavilion of three bays at each end and an avant-corps of three arches,
# white, five bays of render between them over a gallery of ten columns; on
# File:Museum_d'histoire_naturelle_-_Grenoble.JPG (Milky), the avant-corps on the street seen from the
# front, scaled by the 13.6 m of its cornice: 11.7 m wide, its windows 3.4 m apart, the wings beside it on a
# banded ground floor. The pavilions take the 11.3 m left at each end by five bays of 3.7 m; the short
# sides, on no view, are drawn as the pavilions. The attic over each avant-corps is 1.2 m high, estimated on
# the garden view.
MUSEUM_PAVILION = Section('pavilion', 11.3, 3)
MUSEUM_AVANT_CORPS = Section('arcade', 11.7, 3, attic=1.2)
MUSEUM_GARDEN_WING = Section('portico', 18.6, 5)
MUSEUM_STREET_WING = Section('wing', 18.6, 5)
MUSEUM_D_HISTOIRE_NATURELLE = Mansion(
    "Muséum d'histoire naturelle",
    ('way', 35095625),
    13.6,
    (Wing((315583552, 315583457), 12.9, 16.7),),
    facade='tuscan',
    sections=(
        (
            (315583552, 315583457),
            (MUSEUM_PAVILION, MUSEUM_GARDEN_WING, MUSEUM_AVANT_CORPS, MUSEUM_GARDEN_WING, MUSEUM_PAVILION),
        ),
        ((315583457, 411722057), (Section('pavilion', 12.9, 3),)),
        (
            (411722057, 411722058),
            (MUSEUM_PAVILION, MUSEUM_STREET_WING, MUSEUM_AVANT_CORPS, MUSEUM_STREET_WING, MUSEUM_PAVILION),
        ),
        ((411722058, 315583552), (Section('pavilion', 12.9, 3),)),
    ),
)
# The Palais du Parlement du Dauphiné on the place Saint-André, the court of justice until 2002: its part of
# Louis XII, from about 1500, in white stone of the Échaillon, with the apse of its chapel standing out of
# the facade; its Renaissance part, from 1539 and 1562, in blue-grey limestone of the Fontanil; its
# extension of 1897 by Daumas and Riondel, on the quay and at both ends of the facade, white too (Wikipédia
# FR, Palais du parlement du Dauphiné; Mérimée PA00117198). OSM relation 105588, one outer way and two
# courts. Along the square from the west: a pavilion of the extension (node 366889896 to 2435592253), the
# white part, the apse, the grey part (to 366889976) and a pavilion again (to 366889984). The bays, the four
# dormers of each part and the chimneys are placed on the IGN aerial view, 2.9 m a bay, shifted by the 4.3 m
# its roofs lean. The eaves stand at 12.5 m, between the 11.6 m and 12.9 m measured on Wikimedia Commons,
# File:Palais_du_parlement_du_Dauphiné_-_2012.jpg (Matthieu Riegler, CC BY 3.0) from those bays and its 21
# mm lens; the one BD TOPO block says 16.5 m, too high for this facade. Its highest roof, 232 m, is 20 m
# over the ground: the ridges. The quay front, seen from the Bastille on
# File:Palais_de_justice_bastille.JPG, steps out at both ends under the same roof with dormers; it, the
# sides and the courts are drawn with the windows of the extension, their number estimated from the 4 m bays
# of the pavilions. The turret and the glazed roofs of the courts are not drawn.
PARLEMENT_SQUARE = (2435592253, 366889976)
PARLEMENT_WEST_PART = (2435592253, 366889950)
PARLEMENT_EAST_PART = (366889955, 366889976)
PALAIS_DU_PARLEMENT = Mansion(
    'Palais du Parlement du Dauphiné',
    ('relation', 105588),
    12.5,
    (
        Wing(PARLEMENT_WEST_PART, 12.0, 20.0, (1.4, 24.2), (3.0, 5.5), dormers=4, storeys=2),
        Wing(PARLEMENT_EAST_PART, 11.4, 20.0, (-4.0, 19.7), (5.0, 2.0), dormers=4, storeys=2, inset=0.6),
        # the west, quay and east ranges, and the wing between the courts
        Wing((366889869, 366889896), 15.0, 20.0, dormers=3, storeys=2),
        Wing((366890046, 366890049), 13.0, 20.0, (-22.0, 48.0), dormers=7, storeys=2),
        Wing((366889997, 366890024), 14.0, 20.0, dormers=5, storeys=2),
        Wing(PARLEMENT_WEST_PART, 32.0, 19.5, (22.5, 36.0), storeys=2, inset=10.0),
    ),
    facade='parliament',
    sections=(
        ((366889896, 2435592253), (Section('extension', 8.0, 2),)),
        (
            PARLEMENT_SQUARE,
            (
                Section('whitePlain', 3.1, 1),
                Section('white', 17.4, 6),
                Section('whiteDoor', 3.6, 1),
                Section('whitePlain', 7.0, 1),
                Section('grey', 2.9, 1),
                Section('greyDoor', 4.4, 1),
                Section('grey', 11.6, 4),
                Section('greyPlain', 4.0, 1),
            ),
        ),
        ((366889976, 366889984), (Section('extension', 8.0, 2),)),
        ((366889984, 366889989), (Section('extensionPlain', 1.5, 1),)),
        ((366889989, 366889997), (Section('extension', 5.4, 1),)),
        ((366889997, 366890024), (Section('extension', 56.0, 14),)),
        ((366890024, 366889869), (Section('extension', 84.0, 21),)),
        ((366889869, 366889896), (Section('extension', 36.0, 9),)),
    ),
    court='extension',
    apses=(Apse(PARLEMENT_WEST_PART, 27.6, 1.5, 8, 3.5, 13.4, 19.6),),
    chimneys=(
        Chimney(0, 8.7, 1.1, 3.5, 1.5),
        Chimney(0, 23.9, 1.1, 3.5, 1.5),
        Chimney(1, 4.2, 1.1, 3.5, 1.5),
        Chimney(1, 8.2, 1.1, 3.5, 1.5),
    ),
)
# The Musée Hébert of La Tronche, the house where the painter Ernest Hébert died in 1908, bought by his
# mother in 1821, a museum since 1934 (Wikipédia FR, Musée Hébert (La Tronche); Mérimée PA00117298). In its
# OSM outline (way 150134291): the house and its garden front to the south-east; the low gallery beside it
# under a terrace; two annexes round a yard, down to the chemin Hébert. The ground falls 1.3 m from the
# house to the road (IGN RGE ALTI): the heights count from the road. Along the garden front, the four bays
# are 4.3 m apart, fitted on Wikimedia Commons, File:Musée_Hébert.JPG by the 20.5 m of the front; they scale
# File:Musée_Hébert_-_La_Tronche.JPG, seen face on: the balcony 5.4 m over the garden, the eaves about 10 m,
# the porch 7.2 m wide on four pillars. The highest roof of BD TOPO, 247.4 m, gives the ridge of the house,
# its lowest eaves, 244.3 m, those of the annex on the road; those of the north annex are estimated between
# them. The chimneys and the canopy of the terrace stand where the IGN aerial view shows them; the six bays
# of the gallery are counted on File:Musée_Hébert,_La_Tronche_abc1.JPG (Patafisik, CC BY-SA 3.0). The back
# and the yard are on no photo found; the slate turret of the north annex, out of the outline, is not drawn.
HEBERT_GARDEN = (1630523153, 1630523319)
MUSEE_HEBERT = Mansion(
    'Musée Hébert',
    ('way', 150134291),
    11.4,
    (
        Wing(HEBERT_GARDEN, 9.4, 13.1, storeys=2, floor=1.2),
        Wing((1630523374, 1630523606), 7.4, 6.6, eave=6.6, storeys=2, floor=1.2),
        Wing((1630523690, 1630523821), 8.8, 12.6, eave=10.8, storeys=2, floor=1.2),
        Wing((1630523606, 1630523202), 12.3, 12.3, reach=(4.0, 0.0), eave=10.0, storeys=2, floor=0.2),
    ),
    facade='villa',
    sections=(
        ((1630523693, 1630523737), (Section('annex', 7.0, 2, wing=2),)),
        ((1630523737, 1630523821), (Section('annex', 8.8, 2, wing=2),)),
        ((1630523821, 1630523690), (Section('annex', 21.5, 5, wing=2),)),
        ((1630523690, 1630523542), (Section('terracePlain', 22.0, 6, wing=1),)),
        ((1630523542, 1630523270), (Section('house', 20.5, 5),)),
        ((1630523270, 1630523153), (Section('housePlain', 9.4, 2),)),
        (
            HEBERT_GARDEN,
            (
                Section('housePlain', 1.65, 1),
                Section('house', 4.3, 1),
                Section('houseDoor', 8.6, 2),
                Section('house', 4.3, 1),
                Section('housePlain', 1.65, 1),
            ),
        ),
        ((1630523319, 1630523374), (Section('housePlain', 1.8, 1),)),
        ((1630523374, 1630523606), (Section('terrace', 22.3, 6, wing=1),)),
        ((1630523606, 1630523202), (Section('annex', 22.7, 5, wing=3),)),
        ((1630523202, 1630523320), (Section('annex', 12.3, 3, wing=3),)),
        ((1630523320, 1630523693), (Section('annex', 31.2, 7, wing=3),)),
    ),
    chimneys=(
        Chimney(0, 2.4, 0.8, 1.4, 0.8, 0.9),
        Chimney(0, 6.9, 0.8, 1.4, 1.2),
        Chimney(0, 15.6, 0.8, 1.4, 1.2),
    ),
    porches=(Porch(HEBERT_GARDEN, 10.28, 7.2, 1.8, 4, 0.5),),
)
MANSIONS = (
    HOTEL_DE_LESDIGUIERES,
    PREFECTURE_DE_L_ISERE,
    ANCIEN_EVECHE,
    MUSEE_BIBLIOTHEQUE,
    SAINTE_MARIE_D_EN_HAUT,
    MUSEUM_D_HISTOIRE_NATURELLE,
    PALAIS_DU_PARLEMENT,
    MUSEE_HEBERT,
)
# the rows of windows each drawing of the walls has (mansion.js: storeyRows, rusticatedRows, museumRows and
# conventRows; tuscan.js, parliament.js and villa.js for the composed facades)
FACADE_STOREYS = {
    'render': (1, 2, 3),
    'ashlar': (1, 2, 3),
    'rusticated': (1, 2, 3, 4),
    'museum': (1, 2),
    'convent': (1, 2, 3, 4, 5),
    'tuscan': (3,),
    'parliament': (2,),
    'villa': (2,),
}
COURT_BAY = 4.0  # m, the length of a bay of the walls of a court of composed facades
MANSION_OVERHANG = 0.4  # m, the eaves out of the walls (churches.eaveOverhang of game.json)
# m, a dormer stands on the facade where the outline runs this close to it: the walls of the cadastre bend
# by up to 0.7 m off the straight facade of a wing (Hôtel de Lesdiguières, node 713845659)
ON_WALL = 1.0
# m up the slope from the facade: a dormer runs back to here (mansions.dormerHeight + dormerGable of
# game.json over a pitch of 1), its own roof the highest all the way
DORMER_REACH = 3.0
DORMER_HALF = 1.0  # m, half the width of a dormer (mansions.dormerWidth) and its little overhang
NEIGHBOUR_GAP = 0.3  # m, a BD TOPO building this close to an outline stands against it
FACE_PROBE = 3.0  # m, the depth on each side of a facade where the build looks for the outline
# m, a driveway ending at a door reaches into the outline by the round end of its carriageway: half the
# 4 m of a service road (the courtyard drive of the Préfecture de l'Isère, roads.json)
DOOR_REACH = 2.1
SLIVER = 0.5  # m, half the width of the narrowest part of the walls left to a wing
PRECISION = 0.01  # m, the grid the parts of the walls are cut on, so that they meet edge to edge


def as_way(element: dict[str, Any]) -> dict[str, Any]:
    """A way as it is; a multipolygon of one outer way as that way (its nodes and geometry), its inner ways
    as its `courts` (their geometry)."""
    if element['type'] == 'way':
        return element
    outer = [m for m in element.get('members', []) if m.get('role') == 'outer']
    if len(outer) != 1 or 'nodes' not in outer[0]:
        raise ValueError(f'relation {element["id"]}: a mansion needs one outer way with its nodes')
    courts = [m['geometry'] for m in element['members'] if m.get('role') == 'inner' and 'geometry' in m]
    return {**element, 'nodes': outer[0]['nodes'], 'geometry': outer[0]['geometry'], 'courts': courts}


def outline_of(element: dict[str, Any], to_xy: Projection) -> Polygon:
    """The outline of a mansion (see as_way), its courts as holes."""
    courts = [geometry({'geometry': court}, to_xy) for court in element.get('courts', [])]
    return Polygon(geometry(element, to_xy), courts)


def node_point(element: dict[str, Any], node: int, to_xy: Projection) -> Point:
    """The local point of one node of an OSM way."""
    nodes: list[int] = element['nodes']
    if node not in nodes:
        raise ValueError(f'node {node} is not on way {element["id"]}')
    return geometry(element, to_xy)[nodes.index(node)]


def face_frame(
    element: dict[str, Any], face: tuple[int, int], to_xy: Projection
) -> tuple[Point, Point, Point, float]:
    """The facade from the first node to the second: its start, unit direction, unit normal into the outline
    and length."""
    a, b = (node_point(element, n, to_xy) for n in face)
    length = math.dist(a, b)
    d = ((b[0] - a[0]) / length, (b[1] - a[1]) / length)
    n = (d[1], -d[0])
    # the side the outline lies on along the facade, which may step in and out by a metre or two
    outline = outline_of(element, to_xy)

    def strip(k: float) -> float:
        side = [a, b, (b[0] + k * n[0], b[1] + k * n[1]), (a[0] + k * n[0], a[1] + k * n[1])]
        return Polygon(side).intersection(outline).area

    if strip(-FACE_PROBE) > strip(FACE_PROBE):
        n = (-n[0], -n[1])
    return a, d, n, length


def hipped_faces(
    corners: Sequence[Point], eave: float, ridge: float
) -> list[tuple[list[Point], Callable[[float, float], float]]]:
    """The four slopes of a hipped roof of one pitch over a rectangle (corner 0 to 1 a long or short side):
    each its outline in plan and its height, the eaves at `eave` on the sides, up to `ridge`; out of the
    rectangle the slopes go on down."""
    o = corners[0]
    sa, sb = math.dist(corners[0], corners[1]), math.dist(corners[0], corners[3])
    a = ((corners[1][0] - o[0]) / sa, (corners[1][1] - o[1]) / sa)
    b = ((corners[3][0] - o[0]) / sb, (corners[3][1] - o[1]) / sb)
    half = min(sa, sb) / 2
    pitch = (ridge - eave) / half
    centre = ((corners[0][0] + corners[2][0]) / 2, (corners[0][1] + corners[2][1]) / 2)

    def at(s: float, w: float) -> Point:
        return (o[0] + a[0] * s + b[0] * w, o[1] + a[1] * s + b[1] * w)

    # the ridge, from one end to the other along the long side (a point over a square)
    if sa >= sb:
        r0, r1 = at(half, half), at(sa - half, half)
        ends = (r0, r1, r1, r0)  # the end of the ridge nearest each corner
    else:
        r0, r1 = at(half, half), at(half, sb - half)
        ends = (r0, r0, r1, r1)
    out: list[tuple[list[Point], Callable[[float, float], float]]] = []
    for k in range(4):
        p, q = corners[k], corners[(k + 1) % 4]
        # the slope rising from the side p-q: the height grows with the distance from that side
        ex, ey = q[0] - p[0], q[1] - p[1]
        side = math.hypot(ex, ey)
        nx, ny = -ey / side, ex / side
        if (centre[0] - p[0]) * nx + (centre[1] - p[1]) * ny < 0:
            nx, ny = -nx, -ny
        top = [ends[(k + 1) % 4], ends[k]] if ends[k] != ends[(k + 1) % 4] else [ends[k]]
        ring = [p, q, *top]
        out.append(
            (
                ring,
                lambda x, y, p=p, nx=nx, ny=ny: eave + pitch * ((x - p[0]) * nx + (y - p[1]) * ny),
            )
        )
    return out


def neighbours_of(outline: Polygon, bd: Sequence[Footprint]) -> BaseGeometry:
    """The BD TOPO buildings against an outline but not inside it (most of their area out of it, as the
    block round a court is): its roofs never reach over them."""
    near = [b.polygon for b in bd if b.polygon.distance(outline) < NEIGHBOUR_GAP]
    return unary_union([p for p in near if p.intersection(outline).area < p.area / 2])


Storeys = tuple[float, int, float]  # the eaves of a part of the walls (m), its rows of windows, its floor (m)


def wing_frame(wing: Wing, element: dict[str, Any], to_xy: Projection) -> tuple[Point, Point, Point, float]:
    """The frame of the facade of a wing (`face_frame`), set back by its `inset`."""
    a, d, n, length = face_frame(element, wing.face, to_xy)
    return (a[0] + n[0] * wing.inset, a[1] + n[1] * wing.inset), d, n, length


def wing_area(wing: Wing, element: dict[str, Any], to_xy: Projection) -> Polygon:
    """The rectangle of a wing in plan: its span along the facade, its depth into the outline."""
    a, d, n, length = wing_frame(wing, element, to_xy)
    s0, s1 = wing.span if wing.span is not None else (0.0, length)
    corners = [(s0, 0.0), (s1, 0.0), (s1, wing.depth), (s0, wing.depth)]
    return Polygon([(a[0] + d[0] * s + n[0] * w, a[1] + d[1] * s + n[1] * w) for s, w in corners])


def wing_parts(mansion: Mansion, element: dict[str, Any], to_xy: Projection) -> dict[Storeys, BaseGeometry]:
    """The outline shared out between the eaves of the wings: where wings overlap the highest stands, and
    what no wing covers, and the bits thinner than 2 SLIVER, go to the part they share the longest border
    with (else to the nearest wing)."""
    outline = snapped(outline_of(element, to_xy))
    wings = [
        ((w.eave or mansion.eave, w.storeys, w.floor), wing_area(w, element, to_xy)) for w in mansion.wings
    ]
    rows = FACADE_STOREYS.get(mansion.facade)
    if rows is None:
        raise ValueError(f'{mansion.name}: no drawing of the walls "{mansion.facade}"')
    for w in mansion.wings:
        if w.storeys not in rows:
            raise ValueError(f'{mansion.name}: {w.storeys} storeys, its walls are drawn with {rows}')
    parts: dict[Storeys, BaseGeometry] = {key: Polygon() for key, _ in wings}
    taken: BaseGeometry = Polygon()
    for key, area in sorted(wings, key=lambda kw: -kw[0][0]):
        piece = outline.intersection(snapped(area)).difference(taken)
        # a wing whose side runs along a wall of the outline leaves a strip of a few centimetres
        opened = piece.buffer(-SLIVER, join_style='mitre').buffer(SLIVER, join_style='mitre')
        piece = snapped(opened).intersection(outline)
        parts[key] = unary_union([parts[key], piece])
        taken = taken.union(piece)
    rest = polygons_of(outline.difference(taken))
    for key in parts:
        kept = [p for p in polygons_of(parts[key]) if p.area >= 1.0]
        rest += [p for p in polygons_of(parts[key]) if p.area < 1.0]
        parts[key] = unary_union(kept)
    for piece in sorted(rest, key=lambda p: -p.area):

        def border(key: Storeys, piece: Polygon = piece) -> float:
            return piece.boundary.intersection(parts[key].buffer(0.05)).length

        key = max(parts, key=border)
        if border(key) == 0:
            key, _ = min(wings, key=lambda kw: kw[1].distance(piece))
        parts[key] = unary_union([parts[key], piece])
    return {key: part for key, part in parts.items() if not part.is_empty}


def snapped(shape: BaseGeometry) -> BaseGeometry:
    """A shape on the PRECISION grid."""
    return shapely.set_precision(shape, PRECISION)  # pyright: ignore[reportUnknownMemberType]


def top_of(piece: Polygon, eave: float, name: str) -> dict[str, Any] | None:
    """The flat top of a part of the walls at its eaves: {eave, ring, holes: [ring, ...]} (the courts)."""
    if piece.area <= 0.01:
        return None
    holes = [ring_of(Polygon(hole), f'{name}: a court') for hole in piece.interiors]
    return {'eave': eave, 'ring': ring_of(piece, f'{name}: the top at {eave} m'), 'holes': holes}


def polygons_of(shape: BaseGeometry) -> list[Polygon]:
    """The polygons of a shape, of a collection of them."""
    return [p for p in getattr(shape, 'geoms', [shape]) if isinstance(p, Polygon) and not p.is_empty]


def part_of(parts: dict[Storeys, BaseGeometry], point: Point) -> Storeys:
    """The part of the walls nearest a point."""
    return min(parts, key=lambda key: parts[key].distance(ShapelyPoint(point)))


def walls_of(ring: Sequence[Point], parts: dict[Storeys, BaseGeometry]) -> list[dict[str, Any]]:
    """The walls along a closed outline from its first corner, split where it passes from one part to another:
    {eave, storeys, along: the length of the outline before the wall (the windows run on from wall to wall),
    line: [[x, y], ...]}, and the floor of its storeys when it stands on a terrace."""
    cuts = unary_union([part.boundary for part in parts.values()])
    pieces: list[tuple[Storeys, Point, Point, float]] = []
    run = 0.0  # the length of the outline up to the end of the edge
    for p, q in pairwise([*ring, ring[0]]):
        run += math.dist(p, q)
        edge = LineString([p, q])
        crossing = edge.intersection(cuts)
        steps = sorted(
            {0.0, 1.0, *(edge.project(ShapelyPoint(c), normalized=True) for c in coords_of(crossing))}
        )
        for t0, t1 in pairwise(steps):
            a, b = edge.interpolate(t0, normalized=True), edge.interpolate(t1, normalized=True)
            key = part_of(parts, ((a.x + b.x) / 2, (a.y + b.y) / 2))
            # a few centimetres where two cuts nearly meet stay with the wall before them
            if pieces and (t1 - t0) * edge.length < 0.05:
                key = pieces[-1][0]
            pieces.append((key, (a.x, a.y), (b.x, b.y), run - math.dist((round(a.x, 1), round(a.y, 1)), q)))
    out: list[dict[str, Any]] = []
    for key, a, b, along in pieces:
        if not out or (out[-1]['eave'], out[-1]['storeys'], out[-1].get('floor', 0.0)) != key:
            start = [round(a[0], 1), round(a[1], 1)]
            wall: dict[str, Any] = {
                'eave': key[0],
                'storeys': key[1],
                'along': round(along, 3),
                'line': [start],
            }
            # walls on the ground keep the record of the mansions on flat ground
            if key[2]:
                wall['floor'] = key[2]
            out.append(wall)
        corner = [round(b[0], 1), round(b[1], 1)]
        if corner != out[-1]['line'][-1]:
            out[-1]['line'].append(corner)
    return out


def section_walls(
    mansion: Mansion, element: dict[str, Any], pitch: float, to_xy: Projection
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """The walls of composed facades, one for each section: {eave, storeys, along: 0, line: [[x, y], ...],
    section, bays}; and their attics, {ring: four corners, foot, top}, back to where the slope behind them
    (`pitch`) reaches their top."""
    walls: list[dict[str, Any]] = []
    attics: list[dict[str, Any]] = []
    nodes: list[int] = element['nodes'][:-1]
    points = geometry(element, to_xy)[: len(nodes)]
    ends = [face for face, _ in mansion.sections]
    if any(a[1] != b[0] for a, b in pairwise([*ends, ends[0]])):
        raise ValueError(f'{mansion.name}: the faces of its sections do not go round the outline')
    for (first, last), sections in mansion.sections:
        i, j = nodes.index(first), nodes.index(last)
        path = LineString([points[(i + k) % len(nodes)] for k in range((j - i) % len(nodes) + 1)])
        _, _, inward, _ = face_frame(element, (first, last), to_xy)
        stretch = path.length / sum(s.length for s in sections)
        start = 0.0
        for section in sections:
            end = start + section.length * stretch
            line = [[round(x, 1), round(y, 1)] for x, y in coords_of(substring(path, start, end))]
            wing = mansion.wings[section.wing]
            wall = {
                'eave': wing.eave or mansion.eave,
                'storeys': wing.storeys,
                'along': 0.0,
                'line': line,
                'section': section.kind,
                'bays': section.bays,
            }
            # as for the other mansions, only the walls of a terrace carry its height
            walls.append(wall | {'floor': wing.floor} if wing.floor else wall)
            if section.attic:
                back = [inward[k] * section.attic / pitch for k in (0, 1)]
                ring = [line[0], line[-1]]
                ring += [[round(x + back[0], 1), round(y + back[1], 1)] for x, y in reversed(ring)]
                attics.append(
                    {'ring': ring, 'foot': mansion.eave, 'top': round(mansion.eave + section.attic, 1)}
                )
            start = end
    for court in outline_of(element, to_xy).interiors if mansion.court else ():
        corners = [[round(x, 1), round(y, 1)] for x, y in coords_of(court)]
        for p, q in pairwise(corners):
            walls.append(
                {
                    'eave': mansion.eave,
                    'storeys': mansion.wings[0].storeys,
                    'along': 0.0,
                    'line': [p, q],
                    'section': mansion.court,
                    'bays': max(1, round(math.dist(p, q) / COURT_BAY)),
                }
            )
    return walls, attics


def apse_tower(apse: Apse, element: dict[str, Any], to_xy: Projection) -> dict[str, Any]:
    """An apse: {centre: [x, y], sides, turn: the angle of its first corner (rad), radius, wall, top}."""
    a, d, n, _ = face_frame(element, apse.face, to_xy)
    centre = [round(a[k] + d[k] * apse.along + n[k] * apse.inset, 1) for k in (0, 1)]
    # the middle of a face looks out of the facade
    turn = math.atan2(-n[1], -n[0]) + math.pi / apse.sides
    return {
        'centre': centre,
        'sides': apse.sides,
        'turn': round(turn, 3),
        'radius': apse.radius,
        'wall': apse.wall,
        'top': apse.top,
    }


def porch_of(porch: Porch, floor: float, element: dict[str, Any], to_xy: Projection) -> dict[str, Any]:
    """A porch: {ring: the slab, its front from corner 0 to 1, pillars: four corners each under its front
    edge, floor: the ground they stand on}."""
    a, d, n, _ = face_frame(element, porch.face, to_xy)

    def rect(s0: float, s1: float, w0: float, w1: float) -> list[list[float]]:
        corners = ((s0, w1), (s1, w1), (s1, w0), (s0, w0))
        return [[round(a[k] + d[k] * s - n[k] * w, 2) for k in (0, 1)] for s, w in corners]

    first, last = porch.along - porch.width / 2, porch.along + porch.width / 2
    step = (porch.width - porch.pillar) / (porch.pillars - 1)
    return {
        'ring': rect(first, last, 0.0, porch.depth),
        'pillars': [
            rect(first + k * step, first + k * step + porch.pillar, porch.depth - porch.pillar, porch.depth)
            for k in range(porch.pillars)
        ],
        'floor': floor,
    }


def chimney_of(
    chimney: Chimney, mansion: Mansion, element: dict[str, Any], pitch: float, to_xy: Projection
) -> dict[str, Any]:
    """A chimney across a ridge: {ring: four corners, foot: under the slopes at its ends, top}."""
    wing = mansion.wings[chimney.wing]
    a, d, n, _ = wing_frame(wing, element, to_xy)
    half, reach, middle = chimney.width / 2, chimney.depth / 2, wing.depth / 2
    ring = [
        [round(a[k] + d[k] * (chimney.along + s) + n[k] * (middle + w), 1) for k in (0, 1)]
        for s, w in ((-half, -reach), (half, -reach), (half, reach), (-half, reach))
    ]
    foot = round(wing.ridge - pitch * reach - chimney.sunk, 2)
    return {'ring': ring, 'foot': foot, 'top': wing.ridge + chimney.rise}


def coords_of(shape: BaseGeometry) -> list[tuple[float, float]]:
    """Every corner of a point, a line or a collection of them."""
    corners: list[list[float]] = shapely.get_coordinates(shape).tolist()  # pyright: ignore[reportUnknownMemberType]
    return [(x, y) for x, y in corners]


def steps_of(outline: Polygon, parts: dict[Storeys, BaseGeometry]) -> list[list[list[float]]]:
    """The walls inside the outline where a part meets a lower one, from the lower eaves up to its own
    (four corners [x, y, z], the foot first)."""
    out: list[list[list[float]]] = []
    edge = outline.boundary.buffer(0.001)
    for (high, _, _), upper in parts.items():
        for (low, _, _), lower in parts.items():
            if low >= high:
                continue
            shared = upper.boundary.intersection(lower.buffer(0.05)).difference(edge)
            for line in getattr(shared, 'geoms', [shared]):
                corners = coords_of(line)
                for p, q in pairwise(corners):
                    if math.dist(p, q) < 0.1:
                        continue
                    p1, q1 = [round(p[0], 1), round(p[1], 1)], [round(q[0], 1), round(q[1], 1)]
                    out.append([[*p1, low], [*q1, low], [*q1, high], [*p1, high]])
    return out


def roof_of(
    wing: Wing, element: dict[str, Any], eave: float, clip: BaseGeometry, to_xy: Projection
) -> tuple[list[list[list[float]]], list[list[list[float]]], float]:
    """The slopes of one wing out to its eaves, cut by `clip` ([[x, y, z], ...] each, planar); the walls
    closing them where a cut leaves them above the eaves (four corners up from the eaves); and their pitch."""
    a, d, n, length = wing_frame(wing, element, to_xy)
    s0, s1 = wing.span if wing.span is not None else (0.0, length)
    s0, s1 = s0 - wing.reach[0], s1 + wing.reach[1]
    pitch = (wing.ridge - eave) / (min(s1 - s0, wing.depth) / 2)
    o = MANSION_OVERHANG

    def at(s: float, w: float) -> Point:
        return (a[0] + d[0] * s + n[0] * w, a[1] + d[1] * s + n[1] * w)

    corners = [at(s0 - o, -o), at(s1 + o, -o), at(s1 + o, wing.depth + o), at(s0 - o, wing.depth + o)]
    low = eave - pitch * o
    slopes: list[list[list[float]]] = []
    closing: list[list[list[float]]] = []
    boundary = clip.boundary
    for ring, height in hipped_faces(corners, low, wing.ridge):
        cut = Polygon(ring).intersection(clip)
        for part in getattr(cut, 'geoms', [cut]):
            if not isinstance(part, Polygon) or part.area < 0.01:
                continue
            points = [(round(x, 1), round(y, 1)) for x, y in list(part.exterior.coords)[:-1]]
            face = [[x, y, round(height(x, y), 2)] for x, y in points]
            slopes.append(face)
            for k, p in enumerate(face):
                q = face[(k + 1) % len(face)]
                middle = ShapelyPoint((p[0] + q[0]) / 2, (p[1] + q[1]) / 2)
                if max(p[2], q[2]) > low + 0.05 and boundary.distance(middle) < 0.05:
                    closing.append([[p[0], p[1], low], [q[0], q[1], low], q, p])
    return slopes, closing, pitch


def roof_top(slopes: Sequence[Sequence[Sequence[float]]], point: Point) -> float | None:
    """The height of the highest of the planar slopes over a point, None when none is over it."""
    top: float | None = None
    for face in slopes:
        if not Polygon([(x, y) for x, y, _ in face]).contains(ShapelyPoint(point)):
            continue
        # the plane through the first corner, the one farthest from it and the one farthest off their line
        x0, y0, z0 = face[0]
        x1, y1, z1 = max(face, key=lambda c: math.dist(c[:2], (x0, y0)))
        x2, y2, z2 = max(face, key=lambda c: abs((x1 - x0) * (c[1] - y0) - (y1 - y0) * (c[0] - x0)))
        det = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0)
        gx = ((z1 - z0) * (y2 - y0) - (z2 - z0) * (y1 - y0)) / det
        gy = ((x1 - x0) * (z2 - z0) - (x2 - x0) * (z1 - z0)) / det
        z = z0 + gx * (point[0] - x0) + gy * (point[1] - y0)
        top = z if top is None else max(top, z)
    return top


def on_wall(outline: Polygon, point: Point, direction: Point) -> bool:
    """Whether a point lies within ON_WALL of an edge of the outline running along `direction` (a unit
    vector), within 15 degrees."""
    edges = [pair for ring in (outline.exterior, *outline.interiors) for pair in pairwise(ring.coords)]
    for p, q in edges:
        length = math.dist(p, q)
        if length == 0:
            continue
        along = abs((q[0] - p[0]) * direction[0] + (q[1] - p[1]) * direction[1]) / length
        if along > math.cos(math.radians(15)) and LineString([p, q]).distance(ShapelyPoint(point)) < ON_WALL:
            return True
    return False


def dormers_of(
    wing: Wing,
    element: dict[str, Any],
    pitch: float,
    walls: tuple[Polygon, Polygon | None],
    roofs: tuple[float, Callable[[Point], tuple[float | None, float | None]]],
    to_xy: Projection,
) -> list[dict[str, Any]]:
    """The dormers of a wing, evenly along its span on the facade: {at: [x, y] the foot of the front on the
    facade, out: [x, y] the unit normal out of it, pitch of the slope, eave of the wing}; none where the
    facade is no wall of the outline, nor on the frontispiece, which carries its clock (`walls`: the outline
    and the frontispiece), nor where the slope behind it is cut, turns into a hip or lies under the roof of
    another wing (`roofs`: the eaves, and the heights of the roof of the wing and of the others over a
    point)."""
    a, d, n, length = wing_frame(wing, element, to_xy)
    s0, s1 = wing.span if wing.span is not None else (0.0, length)
    outline, front = walls
    eave, heights = roofs

    def on_slope(x: float, y: float, w: float) -> bool:
        mine, over = heights((x, y))
        if mine is None or mine < eave + pitch * w - 0.05:
            return False
        return over is None or over <= mine + 0.05

    out: list[dict[str, Any]] = []
    for k in range(wing.dormers):
        s = s0 + (k + 0.5) * (s1 - s0) / wing.dormers
        foot = (a[0] + d[0] * s, a[1] + d[1] * s)
        if not on_wall(outline, foot, d):
            continue
        if front is not None and front.distance(ShapelyPoint(foot)) < ON_WALL:
            continue
        probes = [(s + side, w) for side in (-DORMER_HALF, DORMER_HALF) for w in (1.0, DORMER_REACH)]
        if not all(on_slope(a[0] + d[0] * u + n[0] * w, a[1] + d[1] * u + n[1] * w, w) for u, w in probes):
            continue
        out.append(
            {
                'at': [round(foot[0], 1), round(foot[1], 1)],
                'out': [round(-n[0], 3), round(-n[1], 3)],
                'pitch': round(pitch, 3),
                'eave': eave,
            }
        )
    return out


def round_tower(
    tower: RoundTower, element: dict[str, Any], outline: Polygon, to_xy: Projection
) -> dict[str, Any]:
    """A round tower: {centre: [x, y], radius, base, wall, top}, its circle through both ends of its arc of
    the outline, its centre on the side away from the outline."""
    p, q = (node_point(element, n, to_xy) for n in tower.arc)
    half = math.dist(p, q) / 2
    if half > tower.radius:
        raise ValueError(f'{tower.radius} m is too small a radius for the arc of {2 * half:.1f} m')
    middle = ((p[0] + q[0]) / 2, (p[1] + q[1]) / 2)
    nx, ny = (q[1] - p[1]) / (2 * half), -(q[0] - p[0]) / (2 * half)
    rise = math.sqrt(tower.radius**2 - half**2)
    centres = [(middle[0] + nx * rise * k, middle[1] + ny * rise * k) for k in (1, -1)]
    centre = max(centres, key=lambda c: outline.distance(ShapelyPoint(c)))
    return {
        'centre': [round(centre[0], 1), round(centre[1], 1)],
        'radius': tower.radius,
        'base': tower.base,
        'wall': tower.wall,
        'top': tower.top,
    }


def frontispiece_of(
    front: Frontispiece, element: dict[str, Any], to_xy: Projection, parts: dict[Storeys, BaseGeometry]
) -> dict[str, Any]:
    """The frontispiece: {ring: four corners, its front from corner 0 to 1 and its back on the facade, eave
    of the walls behind it, clock: {at: [x, y] on the facade, out: [x, y] unit normal out of it}}."""
    a, d, n, _ = face_frame(element, front.face, to_xy)

    def at(s: float, w: float) -> list[float]:
        return [round(a[0] + d[0] * s + n[0] * w, 1), round(a[1] + d[1] * s + n[1] * w, 1)]

    s0, s1 = front.span
    middle = at((s0 + s1) / 2, 0)
    return {
        'ring': [at(s0, -front.depth), at(s1, -front.depth), at(s1, 0), at(s0, 0)],
        'eave': part_of(parts, (middle[0], middle[1]))[0],
        'clock': {'at': at((s0 + s1) / 2, 0), 'out': [round(-n[0], 3), round(-n[1], 3)]},
    }


def lantern_of(
    lantern: Lantern, mansion: Mansion, element: dict[str, Any], pitch: float, to_xy: Projection
) -> dict[str, Any]:
    """A bell-cote on a ridge: {centre: [x, y], sides, radius, foot, wall, top}, its walls from `foot`, where
    the slopes on both sides of the ridge pass under them, its spire up to `top` (m)."""
    wing = mansion.wings[lantern.wing]
    a, d, n, _ = face_frame(element, wing.face, to_xy)
    w = wing.depth / 2
    centre = (a[0] + d[0] * lantern.along + n[0] * w, a[1] + d[1] * lantern.along + n[1] * w)
    return {
        'centre': [round(centre[0], 1), round(centre[1], 1)],
        'sides': lantern.sides,
        'radius': lantern.radius,
        'foot': round(wing.ridge - pitch * lantern.radius, 2),
        'wall': wing.ridge + lantern.wall,
        'top': wing.ridge + lantern.top,
    }


def mansion_record(
    mansion: Mansion, element: dict[str, Any], to_xy: Projection, bd: Sequence[Footprint]
) -> dict[str, Any]:
    """The mansion document: {name, facade, outline, walls: [{eave, storeys, along, line}] each part of the
    outline and of its courts up to the eaves of its wing, tops: [{eave, ring, holes}] the flat tops of those
    parts, roofs: [[[x, y, z], ...]] planar
    slopes, closing: walls over the eaves where a slope is cut, or where a part rises over a lower one,
    [[x, y, z] x 4], dormers, front (the frontispiece) or None, towers}."""
    outline = outline_of(element, to_xy)
    # the eaves reach out over the street, not into the courts
    reach = Polygon(outline.exterior).buffer(MANSION_OVERHANG, join_style='mitre')
    reach = reach.difference(unary_union([Polygon(court) for court in outline.interiors]))
    clip = reach.difference(neighbours_of(outline, bd))
    parts = wing_parts(mansion, element, to_xy)
    (walls_plan,) = polygons_of(outline.simplify(0.05))
    ring = ring_of(walls_plan, f'{mansion.name}: the walls')
    courts = [ring_of(Polygon(court), f'{mansion.name}: a court') for court in walls_plan.interiors]
    tops = [
        top_of(piece, eave, mansion.name)
        for (eave, _, _), part in parts.items()
        for piece in polygons_of(part)
    ]
    record: dict[str, Any] = {
        'name': mansion.name,
        'facade': mansion.facade,
        'outline': ring,
        'walls': [wall for r in (ring, *courts) for wall in walls_of([(x, y) for x, y in r], parts)],
        'tops': [top for top in tops if top is not None],
        'roofs': [],
        'closing': steps_of(outline, parts),
        'dormers': [],
        'front': None,
        'towers': [round_tower(t, element, outline, to_xy) for t in mansion.towers],
    }
    if mansion.frontispiece is not None:
        record['front'] = frontispiece_of(mansion.frontispiece, element, to_xy, parts)
    front = Polygon(record['front']['ring']) if record['front'] else None
    eaves = [wing.eave or mansion.eave for wing in mansion.wings]
    roofs = [
        roof_of(wing, element, eave, clip, to_xy) for wing, eave in zip(mansion.wings, eaves, strict=True)
    ]
    for k, (wing, eave, (slopes, closing, pitch)) in enumerate(zip(mansion.wings, eaves, roofs, strict=True)):
        record['roofs'] += slopes
        record['closing'] += closing
        others = [face for j, (faces, _, _) in enumerate(roofs) if j != k for face in faces]

        def heights(
            point: Point, own: list[list[list[float]]] = slopes, others: list[Any] = others
        ) -> tuple[float | None, float | None]:
            return roof_top(own, point), roof_top(others, point)

        walls = (outline, front)
        record['dormers'] += dormers_of(wing, element, pitch, walls, (eave, heights), to_xy)
    # only a mansion with bell-cotes has the key: the others keep their record
    if mansion.lanterns:
        record['lanterns'] = [
            lantern_of(c, mansion, element, roofs[c.wing][2], to_xy) for c in mansion.lanterns
        ]
    # only composed facades have sections and attics, along the wing that covers them
    if mansion.sections:
        record['walls'], record['attics'] = section_walls(mansion, element, roofs[0][2], to_xy)
    if mansion.apses:
        record['apses'] = [apse_tower(a, element, to_xy) for a in mansion.apses]
    if mansion.porches:
        floor = mansion.wings[0].floor
        record['porches'] = [porch_of(o, floor, element, to_xy) for o in mansion.porches]
    if mansion.chimneys:
        record['chimneys'] = [
            chimney_of(c, mansion, element, roofs[c.wing][2], to_xy) for c in mansion.chimneys
        ]
    return record


def mansions(
    elements: Sequence[dict[str, Any]],
    to_xy: Projection,
    bd: Sequence[Footprint],
    keep_out: BaseGeometry | None = None,
) -> list[dict[str, Any]]:
    """The mansions drawn by hand whose outline is among the elements; with `keep_out` (carriageway, tram
    tracks), a mansion is refused if its towers or its frontispiece overlap it, or if it reaches more than
    DOOR_REACH into its outline."""
    by_key = {(e['type'], e['id']): e for e in elements}
    out = [mansion_record(m, as_way(by_key[m.osm]), to_xy, bd) for m in MANSIONS if m.osm in by_key]
    if keep_out is not None:
        for record in out:
            parts = [Polygon(record['outline']).buffer(-DOOR_REACH)]
            parts += [ShapelyPoint(t['centre']).buffer(t['radius']) for t in record['towers']]
            parts += [Polygon(record['front']['ring'])] if record['front'] else []
            if any(part.intersects(keep_out) for part in parts):
                raise ValueError(f'{record["name"]}: over a road or a track')
    return out
