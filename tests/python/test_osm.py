"""Tests of the OpenStreetMap queries on a local extract (tools/osm.py), on small fictitious files."""

from pathlib import Path

import osm
import osmium
import pytest
from osm import Element, Selector, elements, inside_crop, read, shape_of, touching
from osmium.osm.mutable import Node, Relation, Way
from shapely import LineString, box
from shapely import Point as ShapelyPoint


def to_xy(lat: float, lon: float) -> tuple[float, float]:
    """A local frame of 1 km per 0.01 degree around (45.20, 5.70), inside osm.CROP."""
    return ((lon - 5.70) * 100_000, (lat - 45.20) * 100_000)


def write_extract(path: Path) -> None:
    """Two nodes of a road, a tree, a lake outline (way 11 of relation 20) and a far tree outside CROP."""
    node, way = Node, Way
    with osmium.SimpleWriter(str(path)) as writer:
        writer.add_node(node(id=1, location=(5.700, 45.200)))
        writer.add_node(node(id=2, location=(5.710, 45.200)))
        writer.add_node(node(id=3, location=(5.705, 45.201), tags={'natural': 'tree'}))
        writer.add_node(node(id=4, location=(5.800, 45.300)))
        writer.add_node(node(id=5, location=(7.000, 47.000), tags={'natural': 'tree'}))
        writer.add_way(way(id=10, nodes=[1, 2], tags={'highway': 'primary_link'}))
        writer.add_way(way(id=11, nodes=[2, 4, 1]))
        writer.add_relation(Relation(id=20, members=[('w', 11, 'outer')], tags={'natural': 'water'}))


def test_selector_searches_the_value_like_overpass() -> None:
    road = Selector('way', 'highway', '^(primary|secondary)(_link)?$')
    assert road.matches('way', {'highway': 'primary_link'})
    assert not road.matches('way', {'highway': 'primary_road'})
    assert not road.matches('node', {'highway': 'primary'})
    assert Selector('way', 'building').matches('way', {'building': 'yes'})
    assert not Selector('way', 'building').matches('way', {'name': 'Hôtel de ville'})


def test_shape_of_nodes_ways_and_relations() -> None:
    point = shape_of({'type': 'node', 'lat': 45.21, 'lon': 5.71}, to_xy)
    assert isinstance(point, ShapelyPoint) and (point.x, point.y) == pytest.approx((1000, 1000))
    way: Element = {'type': 'way', 'geometry': [{'lat': 45.2, 'lon': 5.7}, {'lat': 45.2, 'lon': 5.71}]}
    line = shape_of(way, to_xy)
    assert isinstance(line, LineString) and line.length == pytest.approx(1000)
    relation: Element = {
        'type': 'relation',
        'members': [{'type': 'way', 'geometry': way['geometry']}, {'type': 'node'}],
    }
    outline = shape_of(relation, to_xy)
    assert outline is not None and outline.length == pytest.approx(1000)
    assert shape_of({'type': 'relation', 'members': []}, to_xy) is None


def test_touching_keeps_the_elements_crossing_the_area() -> None:
    # a way crossing the area with no point inside it is kept, like with Overpass
    crossing: Element = {'type': 'way', 'geometry': [{'lat': 45.2, 'lon': 5.69}, {'lat': 45.2, 'lon': 5.72}]}
    away: Element = {'type': 'node', 'lat': 45.25, 'lon': 5.75}
    empty: Element = {'type': 'relation', 'members': []}
    assert touching([crossing, away, empty], box(-10, -10, 10, 10), to_xy) == [crossing]


def test_inside_crop() -> None:
    assert inside_crop(box(0, 0, 1000, 1000), to_xy)
    assert not inside_crop(box(0, 0, 100_000, 1000), to_xy)


def test_read_gives_the_overpass_shape(tmp_path: Path) -> None:
    path = tmp_path / 'extract.osm.pbf'
    write_extract(path)
    found = read(str(path), [Selector('way', 'highway'), Selector('relation', 'natural', '^water$')])
    road, lake = found
    assert road['nodes'] == [1, 2]
    assert road['geometry'] == [{'lat': 45.2, 'lon': 5.7}, {'lat': 45.2, 'lon': 5.71}]
    assert lake['members'][0]['type'] == 'way' and lake['members'][0]['role'] == 'outer'
    assert len(lake['members'][0]['geometry']) == 3
    # and the nodes of the member, which a mansion names its facades by
    assert lake['members'][0]['nodes'] == [2, 4, 1]
    trees = read(str(path), [Selector('node', 'natural', '^tree$')])
    assert [(el['id'], el['lat'], el['lon']) for el in trees] == [(3, 45.201, 5.705), (5, 47.0, 7.0)]


def test_elements_crop_the_extract_once_then_query_it(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(osm, 'CACHE', str(tmp_path))
    write_extract(tmp_path / f'{osm.OSM_EXTRACT}.osm.pbf')
    area = box(-100, -100, 1100, 300)
    trees = elements([Selector('node', 'natural', '^tree$')], area, to_xy)
    assert [el['id'] for el in trees] == [3]  # tree 5 is outside CROP, cut away
    road_and_lake = elements([Selector('way', 'highway')], box(400, -10, 600, 10), to_xy, {('relation', 20)})
    assert [(el['type'], el['id']) for el in road_and_lake] == [('way', 10), ('relation', 20)]
    with pytest.raises(SystemExit):
        elements([Selector('way', 'highway')], box(0, 0, 1e6, 10), to_xy)
