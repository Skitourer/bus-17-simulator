"""OpenStreetMap elements read from a Geofabrik extract cropped to the Grenoble area (ADR 0015).

The elements come in the Overpass JSON shape of `out geom` (ways with `nodes` and `geometry`, relations with
their way members' `geometry`), so the builds use them as they used the Overpass answers.
Data (c) OpenStreetMap contributors, ODbL.
"""

import hashlib
import os
import re
from collections.abc import Collection, Mapping, Sequence
from dataclasses import dataclass
from typing import Any, Literal

import osmium
import osmium.filter
import osmium.osm
import shapely
from geo import Projection
from shapely import LineString, MultiLineString, box
from shapely import Point as ShapelyPoint
from shapely.geometry.base import BaseGeometry
from sources import CACHE, download

# Dated extract: every build reads the same snapshot; change the date for newer data (ADR 0015)
OSM_EXTRACT = 'rhone-alpes-261128'
OSM_URL = f'https://download.geofabrik.de/europe/france/rhone-alpes/{OSM_EXTRACT}.osm.pbf'
# (south, west, north, east): the Grenoble area, more than 5 km around every line of the game
CROP = (44.90, 5.50, 45.36, 5.98)

type Kind = Literal['node', 'way', 'relation']
type Element = dict[str, Any]
type ElementKey = tuple[str, int]

KINDS: dict[str, Kind] = {'n': 'node', 'w': 'way', 'r': 'relation'}


@dataclass(frozen=True)
class Selector:
    """Elements of one kind whose `key` tag matches `pattern`, searched like the Overpass `~` (None: any
    value)."""

    kind: Kind
    key: str
    pattern: str | None = None

    def matches(self, kind: str, tags: Mapping[str, str]) -> bool:
        """Whether an element of `kind` with `tags` is selected."""
        value = tags.get(self.key)
        if kind != self.kind or value is None:
            return False
        return self.pattern is None or re.search(self.pattern, value) is not None


def shape_of(element: Element, to_xy: Projection) -> BaseGeometry | None:
    """Geometry of an element in the local frame (a relation: its way members), None when it has none."""
    if element['type'] == 'node':
        return ShapelyPoint(to_xy(element['lat'], element['lon']))
    rings = [element['geometry']] if 'geometry' in element else []
    rings += [m['geometry'] for m in element.get('members', []) if 'geometry' in m]
    lines = [[to_xy(g['lat'], g['lon']) for g in ring] for ring in rings]
    lines = [line for line in lines if len(line) >= 2]
    if not lines:
        return None
    return LineString(lines[0]) if len(lines) == 1 else MultiLineString(lines)


def touching(elements: Sequence[Element], area: BaseGeometry, to_xy: Projection) -> list[Element]:
    """The elements whose geometry touches an area of the local frame."""
    shapes = [shape_of(el, to_xy) for el in elements]
    kept = [k for k, s in enumerate(shapes) if s is not None]
    hits = shapely.intersects(area, [shapes[k] for k in kept])
    return [elements[k] for k, hit in zip(kept, hits, strict=True) if hit]


def inside_crop(area: BaseGeometry, to_xy: Projection) -> bool:
    """Whether an area of the local frame lies inside CROP."""
    south, west, north, east = CROP
    x0, y0 = to_xy(south, west)
    x1, y1 = to_xy(north, east)
    return bool(box(x0, y0, x1, y1).contains(area))


def elements(
    selectors: Sequence[Selector],
    area: BaseGeometry,
    to_xy: Projection,
    ids: Collection[ElementKey] = (),
) -> list[Element]:
    """The elements matching a selector that touch `area` (local frame), then the elements `ids` wherever they
    are, each once, in the order of the file."""
    if not inside_crop(area, to_xy):
        raise SystemExit(f'zone hors de osm.CROP {CROP} : agrandir CROP (ADR 0015)')
    found = read(crop_file(), selectors, ids)
    selected = touching(
        [el for el in found if any(s.matches(el['type'], el['tags']) for s in selectors)], area, to_xy
    )
    keys = {(el['type'], el['id']) for el in selected}
    return selected + [
        el for el in found if (el['type'], el['id']) in ids and (el['type'], el['id']) not in keys
    ]


def read(path: str, selectors: Sequence[Selector], ids: Collection[ElementKey] = ()) -> list[Element]:
    """The tagged elements of an OSM file matching a selector or listed in `ids`, with their geometry."""
    found: list[Element] = []
    member_ways: set[int] = set()
    processor = osmium.FileProcessor(path).with_locations().with_filter(osmium.filter.EmptyTagFilter())
    for obj in processor:
        kind = KINDS[obj.type_str()]
        tags = {tag.k: tag.v for tag in obj.tags}
        if (kind, obj.id) not in ids and not any(s.matches(kind, tags) for s in selectors):
            continue
        element: Element = {'type': kind, 'id': obj.id, 'tags': tags}
        if isinstance(obj, osmium.osm.Node):
            element.update(lat=obj.location.lat, lon=obj.location.lon)
        elif isinstance(obj, osmium.osm.Way):
            nodes = [n for n in obj.nodes if n.location.valid()]
            element['nodes'] = [n.ref for n in nodes]
            element['geometry'] = [{'lat': n.lat, 'lon': n.lon} for n in nodes]
        elif isinstance(obj, osmium.osm.Relation):
            element['members'] = [{'type': KINDS[m.type], 'ref': m.ref, 'role': m.role} for m in obj.members]
            member_ways.update(m.ref for m in obj.members if m.type == 'w')
        found.append(element)
    add_member_geometry(path, found, member_ways)
    return found


def add_member_geometry(path: str, found: list[Element], way_ids: set[int]) -> None:
    """Give the way members of the relations their geometry (like Overpass `out geom`) and their nodes."""
    if not way_ids:
        return
    by_id = osmium.filter.IdFilter(way_ids)
    by_id.enable_for(osmium.osm.WAY)
    processor = (
        osmium.FileProcessor(path).with_locations().with_filter(osmium.filter.EntityFilter(osmium.osm.WAY))
    )
    geometry: dict[int, list[dict[str, float]]] = {}
    nodes: dict[int, list[int]] = {}
    for way in processor.with_filter(by_id):
        if isinstance(way, osmium.osm.Way):
            valid = [n for n in way.nodes if n.location.valid()]
            geometry[way.id] = [{'lat': n.lat, 'lon': n.lon} for n in valid]
            nodes[way.id] = [n.ref for n in valid]
    for element in found:
        for member in element.get('members', []):
            if member['type'] == 'way' and member['ref'] in geometry:
                member['geometry'] = geometry[member['ref']]
                member['nodes'] = nodes[member['ref']]


def crop_file() -> str:
    """Path of the extract cropped to CROP, downloaded and cut on first use."""
    digest = hashlib.md5(repr(CROP).encode(), usedforsecurity=False).hexdigest()[:8]
    path = os.path.join(CACHE, f'{OSM_EXTRACT}-{digest}.osm.pbf')
    if not os.path.exists(path):
        region = os.path.join(CACHE, f'{OSM_EXTRACT}.osm.pbf')
        if not os.path.exists(region):
            download(OSM_URL, region)
        crop(region, path)
    return path


def crop(region: str, path: str) -> None:
    """Write the nodes of `region` inside CROP, the ways and relations that use them, and everything those
    need to be complete (whole ways, every member of the relations)."""
    print(f'decoupage de {os.path.basename(region)} sur {CROP}...')
    south, west, north, east = CROP
    tmp = path.removesuffix('.osm.pbf') + '.tmp.osm.pbf'
    with osmium.ForwardReferenceWriter(tmp, ref_src=region, overwrite=True) as writer:
        for node in osmium.FileProcessor(region, osmium.osm.NODE):
            if not isinstance(node, osmium.osm.Node):
                continue
            location = node.location
            if south <= location.lat <= north and west <= location.lon <= east:
                writer.add_node(node)
    os.replace(tmp, path)
    print(f'  {os.path.getsize(path) / 1e6:.0f} Mo')
