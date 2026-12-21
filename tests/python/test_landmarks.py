"""Unit tests of the landmarks read from OpenStreetMap (fictitious elements)."""

import math
from typing import Any

import pytest
from landmarks import (
    ANNEX_REACH,
    CABLE_CAR_WAY,
    CHURCHES,
    DEFAULT_HEIGHT,
    FORT_NODE,
    GATES,
    HALLS,
    PARTS,
    ROAD_CLEARANCE,
    SITES,
    STADIUM_SECTIONS,
    STADIUMS,
    TOWER_WAY,
    WALL_REACH,
    Footprint,
    centroid,
    church_frame,
    churches,
    clear_of_road,
    four_corners,
    gates,
    hall_body,
    halls,
    landmarks,
    monuments,
    passage_facade,
    ray_exit,
    sections,
    stadiums,
)
from shapely import LineString, Polygon


def flat(lat: float, lon: float) -> tuple[float, float]:
    """A fictitious projection: 1 degree = 1000 m."""
    return lon * 1000, lat * 1000


def way(ident: int, points: list[tuple[float, float]], **tags: str) -> dict[str, Any]:
    return {'type': 'way', 'id': ident, 'tags': tags, 'geometry': [{'lat': y, 'lon': x} for x, y in points]}


def test_landmarks_read_the_cable_car_the_tower_and_the_walls_near_the_fort() -> None:
    elements = [
        way(CABLE_CAR_WAY, [(0, 0), (0, 0.01), (0, 0.4), (0, 0.6)], aerialway='cable_car'),
        way(TOWER_WAY, [(1, 1), (1.01, 1), (1.01, 1.01), (1, 1.01), (1, 1)], man_made='tower'),
        {'type': 'node', 'id': FORT_NODE, 'lat': 0.6, 'lon': 0.0, 'tags': {'historic': 'fort'}},
        way(1, [(0.1, 0.6), (0.2, 0.6)], barrier='city_wall'),
        way(2, [(0.1 + WALL_REACH / 1000 + 0.1, 0.6), (2, 0.6)], barrier='city_wall'),
        way(3, [(0.1, 0.5), (0.1, 0.55)], barrier='fence'),
    ]
    doc = landmarks(elements, flat)
    # the vertex 10 m from the lower station is no pylon
    assert doc['cable_car'] == {'name': 'Bastille', 'stations': [(0, 0), (0, 600)], 'pylons': [(0, 400)]}
    [tower] = doc['towers']
    assert (tower['x'], tower['y']) == pytest.approx((1005, 1005))
    assert tower['radius'] == pytest.approx(7.1, abs=0.1)
    assert doc['walls'] == [[(100, 600), (200, 600)]]


def test_centroid_counts_the_closing_point_once() -> None:
    assert centroid([(0, 0), (2, 0), (2, 2), (0, 2), (0, 0)]) == (1, 1)
    assert centroid([(0, 0), (4, 0)]) == (2, 0)


def square(x: float, y: float, side: float) -> Polygon:
    return Polygon([(x, y), (x + side, y), (x + side, y + side), (x, y + side)])


def test_monuments_take_their_heights_and_towers_from_the_bd_topo() -> None:
    church, cathedral, hall, site = PARTS[0], PARTS[1], PARTS[3], SITES[0]
    assert cathedral.tower and hall.tower
    elements = [
        way(church.osm[1], [(0, 0), (0.05, 0), (0.05, 0.02), (0, 0.02), (0, 0)]),
        way(cathedral.osm[1], [(1, 0), (1.05, 0), (1.05, 0.02), (1, 0.02), (1, 0)]),
        way(cathedral.tower[1], [(1, 0), (1.01, 0), (1.01, 0.01), (1, 0.01), (1, 0)]),
        {
            'type': 'relation',
            'id': hall.osm[1],
            'members': [
                {
                    'role': 'outer',
                    'geometry': [{'lat': 0, 'lon': 2}, {'lat': 0, 'lon': 2.01}, {'lat': 0.01, 'lon': 2.01}],
                },
                {'role': 'outer', 'geometry': [{'lat': 0.01, 'lon': 2.01}, {'lat': 0, 'lon': 2}]},
            ],
        },
        way(site.osm[1], [(3, 0), (3.1, 0), (3.1, 0.1), (3, 0.1), (3, 0)]),
    ]
    bd = [
        Footprint(30.0, square(2, 2, 6)),  # church tower
        Footprint(18.0, square(20, 5, 10)),  # church nave
        Footprint(27.0, square(1002, 2, 5)),  # cathedral tower
        Footprint(16.0, square(1030, 5, 10)),  # cathedral nave
        Footprint(7.0, square(3010, 10, 20)),  # in the site
        Footprint(9.0, square(4010, 10, 20)),  # elsewhere
    ]
    blocks = monuments(elements, flat, bd)
    by_style = [(b['style'], b['height'], b['roof'], b['spire']) for b in blocks]
    assert by_style[:2] == [('brick', 18.0, 'gabled', 0.0), ('brick', 30.0, 'flat', church.spire)]
    assert by_style[2:4] == [('stone', 16.0, 'gabled', 0.0), ('brick', 27.0, 'flat', cathedral.spire)]
    assert ('concrete', DEFAULT_HEIGHT, 'flat', 0.0) in by_style
    assert ('render', 7.0, 'flat', 0.0) in by_style
    assert all(b['ring'][0] != b['ring'][-1] for b in blocks)


def test_a_ray_leaves_a_ring_at_its_farthest_crossing() -> None:
    ring = [(-2.0, -1.0), (2.0, -1.0), (2.0, 1.0), (-2.0, 1.0)]
    assert ray_exit(ring, (0.0, 0.0), 0.0) == pytest.approx((2.0, 0.0))
    assert ray_exit(ring, (0.0, 0.0), math.pi / 2) == pytest.approx((0.0, 1.0))
    assert ray_exit(ring, (0.0, 0.0), math.pi / 4) == pytest.approx((1.0, 1.0))


def test_sections_pair_the_pitch_edge_and_the_outline_on_each_ray() -> None:
    pitch = [(-1.0, -1.0), (1.0, -1.0), (1.0, 1.0), (-1.0, 1.0), (-1.0, -1.0)]
    outline = [(-3.0, -3.0), (3.0, -3.0), (3.0, 3.0), (-3.0, 3.0)]
    found = sections(outline, pitch, 8)
    assert len(found) == 8
    assert found[0] == [1.0, 0.0, 3.0, 0.0]
    assert found[1] == [1.0, 1.0, 3.0, 3.0]
    assert found[2] == [0.0, 1.0, 0.0, 3.0]  # counter-clockwise
    # the closing point of the pitch does not move its centre
    assert found[4] == [-1.0, 0.0, -3.0, 0.0]


def test_stadiums_read_their_outline_and_pitch_and_skip_missing_ones() -> None:
    stadium = STADIUMS[0]
    square = [(-0.1, -0.1), (0.1, -0.1), (0.1, 0.1), (-0.1, 0.1), (-0.1, -0.1)]
    inner = [(x / 2, y / 2) for x, y in square]
    elements = [way(stadium.outline[1], square), way(stadium.pitch[1], inner)]
    bd = [
        Footprint(3.0, square_at(120, 0, 4)),  # a light structure 20 m outside
        Footprint(3.0, square_at(100 + ANNEX_REACH + 10, 0, 4)),  # too far
        Footprint(12.0, square_at(0, 130, 20)),  # a building
        Footprint(11.0, square_at(0, 0, 150)),  # the block of the stadium itself
    ]
    (found,) = stadiums(elements, flat, bd)
    assert found['name'] == stadium.name and found['height'] == stadium.height
    assert len(found['sections']) == STADIUM_SECTIONS
    assert found['sections'][0] == [50.0, 0.0, 100.0, 0.0]
    assert found['annexes'] == [
        {'ring': [[118.0, -2.0], [122.0, -2.0], [122.0, 2.0], [118.0, 2.0]], 'height': 3.0}
    ]
    assert stadiums(elements[:1], flat, bd) == []


def square_at(x: float, y: float, side: float) -> Polygon:
    h = side / 2
    return Polygon([(x - h, y - h), (x + h, y - h), (x + h, y + h), (x - h, y + h)])


def test_gates_read_their_four_corners_and_their_passage() -> None:
    gate = GATES[0]
    square = [(0.0, 0.0), (0.01, 0.0), (0.01, 0.01), (0.0, 0.01), (0.0, 0.0)]
    (found,) = gates([way(gate.osm[1], square)], flat)
    assert found['ring'] == [[0.0, 0.0], [10.0, 0.0], [10.0, 10.0], [0.0, 10.0]]
    assert found['facade'] == gate.facade and found['top'] == gate.top
    assert found['arch'] == [gate.arch_width, gate.arch_height]
    assert found['roof'] == 'pavilion' and found['great_arch'] is None
    assert gates([], flat) == []


def test_a_near_rectangle_is_squared_and_a_triangle_refused() -> None:
    jagged = [(0.0, 0.0), (5.0, 0.0), (5.0, 0.2), (10.0, 0.2), (10.0, 8.0), (0.0, 8.0)]
    corners = four_corners('Gate', jagged)
    assert len(corners) == 4
    assert Polygon(corners).area == pytest.approx(10 * 8, rel=0.05)
    with pytest.raises(ValueError, match='rectangle'):
        four_corners('Gate', [(0.0, 0.0), (5.0, 0.0), (10.0, 0.0), (0.0, 10.0), (0.0, 5.0), (0.0, 0.0)])


def test_the_passage_picks_the_arched_faces_and_the_outer_one() -> None:
    corners = [(0.0, 0.0), (8.0, 0.0), (8.0, 10.0), (0.0, 10.0)]
    # a passage south to north, ending on the faces: the north face (edge 2) is the outer one
    assert passage_facade('Gate', corners, [(4.0, 0.0), (4.0, 10.0)], 90.0) == 2
    assert passage_facade('Gate', corners, [(4.0, 0.0), (4.0, 10.0)], -90.0) == 0
    with pytest.raises(ValueError, match='opposite'):
        passage_facade('Gate', corners, [(4.0, 5.0), (12.0, 5.0)], 0.0)


def test_a_gate_with_a_passage_needs_it_among_the_elements() -> None:
    gate = next(g for g in GATES if g.passage)
    rect = [(0.0, 0.0), (0.008, 0.0), (0.008, 0.01), (0.0, 0.01), (0.0, 0.0)]
    assert [g['name'] for g in gates([way(gate.osm[1], rect)], flat)] == []
    passage = way(gate.passage[1], [(0.004, 0.0), (0.004, 0.01)])  # type: ignore[index]
    (found,) = gates([way(gate.osm[1], rect), passage], flat)
    assert found['facade'] == 2  # the outer face looks north
    assert found['features'] == list(gate.features)


def test_a_gate_over_the_carriageway_moves_clear_of_it() -> None:
    corners = [(0.0, 0.0), (8.0, 0.0), (8.0, 10.0), (0.0, 10.0)]
    # a road 6 m wide along the east face, its edge 1.4 m inside the gate
    road = LineString([(9.6, -20.0), (9.6, 30.0)]).buffer(3.0)
    moved = clear_of_road('Gate', corners, road)
    assert Polygon(moved).distance(road) >= ROAD_CLEARANCE
    assert Polygon(moved).distance(road) < ROAD_CLEARANCE + 0.1
    assert Polygon(moved).area == pytest.approx(80, rel=0.01)
    assert all(y == pytest.approx(y0, abs=0.1) for (_, y), (_, y0) in zip(moved, corners, strict=True))


def test_a_gate_clear_of_the_road_stays_and_one_too_far_over_it_is_refused() -> None:
    corners = [(0.0, 0.0), (8.0, 0.0), (8.0, 10.0), (0.0, 10.0)]
    assert clear_of_road('Gate', corners, LineString([(20.0, 0.0), (20.0, 10.0)]).buffer(3.0)) == corners
    with pytest.raises(ValueError, match='carriageway'):
        clear_of_road('Gate', corners, LineString([(4.0, -20.0), (4.0, 30.0)]).buffer(3.0))


def test_gates_keep_their_clearance_from_the_carriageway() -> None:
    gate = GATES[0]
    square = [(0.0, 0.0), (0.01, 0.0), (0.01, 0.01), (0.0, 0.01), (0.0, 0.0)]
    road = LineString([(11.0, -20.0), (11.0, 30.0)]).buffer(2.0)
    (found,) = gates([way(gate.osm[1], square)], flat, road)
    assert Polygon(found['ring']).distance(road) >= ROAD_CLEARANCE


def test_a_hall_body_leaves_out_its_annex() -> None:
    # a body 30 x 10 m with a rounded annex 4 m wide, 3 m deep, against its east gable
    outline = [(0.0, 0.0), (30.0, 0.0), (30.0, 3.0), (32.0, 3.5), (33.0, 5.0), (32.0, 6.5), (30.0, 7.0)]
    outline += [(30.0, 10.0), (0.0, 10.0)]
    body, annexes = hall_body('Hall', outline)
    assert Polygon(body).area == pytest.approx(300, rel=0.03)
    assert max(x for x, _ in body) == pytest.approx(30, abs=0.6)
    (annex,) = annexes
    assert Polygon(annex).area == pytest.approx(Polygon(outline).area - 300, rel=0.3)


def test_a_plain_rectangle_is_a_body_without_annex() -> None:
    body, annexes = hall_body('Hall', [(0.0, 0.0), (30.0, 0.0), (30.0, 10.0), (0.0, 10.0)])
    assert Polygon(body).area == pytest.approx(300, rel=0.02)
    assert annexes == []


def test_halls_start_on_a_gable_and_keep_clear_of_roads_and_tracks() -> None:
    hall = HALLS[0]
    rect = [(0.0, 0.0), (0.03, 0.0), (0.03, 0.01), (0.0, 0.01), (0.0, 0.0)]
    (found,) = halls([way(hall.osm[1], rect)], flat)
    ring = found['ring']
    assert math.dist(ring[0], ring[1]) < math.dist(ring[1], ring[2])
    assert found['lantern'] == [hall.lantern_width, hall.lantern_height] and found['annexes'] == []
    track = LineString([(-20.0, 10.5), (50.0, 10.5)]).buffer(1.0)
    with pytest.raises(ValueError, match='track'):
        halls([way(hall.osm[1], rect)], flat, track)
    far = LineString([(-20.0, 30.0), (50.0, 30.0)]).buffer(1.0)
    assert len(halls([way(hall.osm[1], rect)], flat, far)) == 1


def test_a_church_frame_runs_from_the_apse_to_the_facade() -> None:
    outline = Polygon([(0.0, 0.0), (60.0, 0.0), (60.0, 20.0), (0.0, 20.0)])
    origin, along, across = church_frame(outline, 180.0)
    # the facade looks west: t runs west, u to its right (north), from the east end and the south edge
    assert along == pytest.approx((-1.0, 0.0)) and across == pytest.approx((0.0, 1.0))
    assert origin == pytest.approx((60.0, 0.0))


def test_a_church_places_its_parts_and_keeps_off_the_roads() -> None:
    church = CHURCHES[0]
    assert church.transept_t is not None
    # a fictitious outline 62 x 35 m, its long axis along the heading of the facade
    a = math.radians(church.facade_heading)
    along, across = (math.cos(a), math.sin(a)), (math.sin(a), -math.cos(a))
    corners = [(0.0, 0.0), (62.0, 0.0), (62.0, 35.0), (0.0, 35.0)]
    rect = [(t * along[0] + u * across[0], t * along[1] + u * across[1]) for t, u in corners]
    degrees = [(x / 1000, y / 1000) for x, y in [*rect, rect[0]]]
    (found,) = churches([way(church.osm[1], degrees)], flat)
    nave = found['nave']
    assert math.dist(nave[0], nave[1]) == pytest.approx(church.nave_u[1] - church.nave_u[0], abs=0.2)
    assert math.dist(nave[1], nave[2]) == pytest.approx(church.nave_t[1] - church.nave_t[0], abs=0.2)
    assert Polygon(found['apse']['ring']).area == pytest.approx(church.transept_t[0] * 35, rel=0.02)
    assert found['tower']['spire'] == church.spire
    road = LineString([(-100.0, 0.0), (100.0, 0.0)]).buffer(1.0)
    with pytest.raises(ValueError, match='road'):
        churches([way(church.osm[1], degrees)], flat, road)


def test_a_chapel_has_no_transept_and_its_portal_stands_out_of_the_walls() -> None:
    chapel = next(c for c in CHURCHES if c.portal is not None)
    a = math.radians(chapel.facade_heading)
    along, across = (math.cos(a), math.sin(a)), (math.sin(a), -math.cos(a))
    # a fictitious nave 33.1 x 10.1 m, its two plinths 0.9 m out of the facade wall
    corners = [(0.0, 0.0), (33.1, 0.0), (33.1, 1.6), (34.0, 1.6), (34.0, 3.3), (33.1, 3.3), (33.1, 6.4)]
    corners += [(34.0, 6.4), (34.0, 8.1), (33.1, 8.1), (33.1, 10.1), (0.0, 10.1)]
    xy = [(t * along[0] + u * across[0], t * along[1] + u * across[1]) for t, u in corners]
    degrees = [(x / 1000, y / 1000) for x, y in [*xy, xy[0]]]
    (found,) = churches([way(chapel.osm[1], degrees)], flat)
    assert (found['transept'], found['apse'], found['tower']) == (None, None, None)
    assert (found['style'], found['roof']) == ('chapel', 'hipped')
    # the walls stop at the facade wall, the plinths are drawn with the portal
    assert Polygon(found['outline']).area == pytest.approx(33.1 * 10.1, rel=0.01)
    assert [Polygon(r).area for r in found['portal']['plinths']] == pytest.approx([1.7 * 0.9] * 2, rel=0.1)
    assert len(found['portal']['columns']) == 4
    front = LineString([(33.6 * along[0] + u * across[0], 33.6 * along[1] + u * across[1]) for u in (-5, 15)])
    assert front.distance(Polygon(found['outline'])) > 0.4
    with pytest.raises(ValueError, match='road'):
        churches([way(chapel.osm[1], degrees)], flat, front.buffer(0.1))


def test_a_classical_church_stops_its_walls_at_the_front_and_roofs_its_chevet_up_the_hipped_nave() -> None:
    church = next(c for c in CHURCHES if c.style == 'classical')
    assert church.front_t is not None and church.steps is not None
    a = math.radians(church.facade_heading)
    along, across = (math.cos(a), math.sin(a)), (math.sin(a), -math.cos(a))
    # a fictitious church 40.1 x 26.5 m, a chevet 4 m deep before the nave, a pilaster 0.9 m out of the front
    corners = [(4.0, 0.0), (40.1, 0.0), (40.1, 2.0), (41.0, 2.0), (41.0, 3.6), (40.1, 3.6), (40.1, 26.5)]
    corners += [(4.0, 26.5), (4.0, 19.5), (0.0, 16.0), (0.0, 10.5), (4.0, 7.0)]
    xy = [(t * along[0] + u * across[0], t * along[1] + u * across[1]) for t, u in corners]
    degrees = [(x / 1000, y / 1000) for x, y in [*xy, xy[0]]]
    (found,) = churches([way(church.osm[1], degrees)], flat)
    assert (found['style'], found['roof'], found['tower']['roof']) == ('classical', 'hipped', 'dome')
    # the pilaster is left out of the walls, drawn on the facade
    wall_area = 36.1 * 26.5 + Polygon([(4, 19.5), (0, 16), (0, 10.5), (4, 7)]).area
    assert Polygon(found['outline']).area == pytest.approx(wall_area, rel=0.01)
    # the chevet: its roof rises to the end of the ridge, half the width of the nave behind its start
    assert Polygon(found['apse']['ring']).area == pytest.approx(Polygon(corners[8:]).area, rel=0.02)
    end = 4.0 + (church.nave_u[1] - church.nave_u[0]) / 2
    middle = sum(church.nave_u) / 2
    apex = (end * along[0] + middle * across[0], end * along[1] + middle * across[1])
    assert found['apse']['apex'] == pytest.approx(apex, abs=0.15)
    assert found['apse']['top'] == church.ridge
    # the steps on the axis, in front of the facade
    steps = Polygon(found['steps'])
    assert steps.area == pytest.approx(church.steps[0] * church.steps[1], rel=0.02)
    assert steps.distance(Polygon(found['outline'])) < 0.1
    edge = (40.1 + church.steps[1] - 0.2, middle)
    point = (edge[0] * along[0] + edge[1] * across[0], edge[0] * along[1] + edge[1] * across[1])
    with pytest.raises(ValueError, match='road'):
        churches([way(church.osm[1], degrees)], flat, LineString([point, point]).buffer(0.05))
