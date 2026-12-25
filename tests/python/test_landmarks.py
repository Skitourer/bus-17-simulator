"""Unit tests of the landmarks read from OpenStreetMap (fictitious elements)."""

import math
from dataclasses import replace
from itertools import pairwise
from typing import Any

import pytest
from build_landmarks import tram_zone
from landmarks import (
    ANNEX_REACH,
    BAY_GAP,
    BAY_PITCH,
    CABLE_CAR_WAY,
    CASTLES,
    CHURCHES,
    COMPOSITES,
    DEFAULT_HEIGHT,
    FORT_NODE,
    GATES,
    HALLS,
    MANSIONS,
    PARTS,
    ROAD_CLEARANCE,
    SHELLS,
    SITES,
    STADIUM_SECTIONS,
    STADIUMS,
    TOWER_WAY,
    WALL_REACH,
    Aisle,
    Apse,
    Belfry,
    Castle,
    CastleBlock,
    Chimney,
    Footprint,
    Front,
    Frontispiece,
    Lantern,
    Mansion,
    Porch,
    RoundTower,
    Section,
    Side,
    Site,
    Terrace,
    Wing,
    as_way,
    bays,
    castle_record,
    castles,
    centroid,
    church_frame,
    church_record,
    churches,
    clear_of_road,
    composites,
    fins_octagon,
    flight,
    four_corners,
    gates,
    hall_body,
    halls,
    hipped_faces,
    landmarks,
    leaning,
    mansion_record,
    mansions,
    monuments,
    passage_facade,
    ray_exit,
    roof_top,
    sections,
    shell_rim,
    shells,
    shelter,
    stadiums,
)
from shapely import LineString, Polygon, unary_union
from shapely import Point as ShapelyPoint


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
    assert by_style[2:4] == [('brick', 16.0, 'gabled', 0.0), ('brick', 27.0, 'flat', cathedral.spire)]
    assert ('concrete', DEFAULT_HEIGHT, 'flat', 0.0) in by_style
    assert ('cladding', 7.0, 'flat', 0.0) in by_style
    assert all(b['ring'][0] != b['ring'][-1] for b in blocks)
    # each building keeps the materials of its own walls, foot, roof and spire (#127)
    assert [b['cover'] for b in blocks[:4]] == ['slate', 'stone', 'tile', 'tile']
    assert [b.get('foot') for b in blocks[:4]] == [None, None, None, {'style': 'stone', 'height': 14.0}]
    assert blocks[-1]['cover'] == site.cover


def test_a_site_gives_some_of_its_buildings_other_materials() -> None:
    site = Site(('way', 1), 'cladding', 'gravel', (((5.0, 5.0), 'openings', 'pale'),))
    assert site.materials(square(0, 0, 10)) == ('openings', 'pale')
    assert site.materials(square(20, 0, 10)) == ('cladding', 'gravel')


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


def test_a_shell_rim_runs_through_its_tip_whatever_the_turn_of_the_outline() -> None:
    nodes = [1, 2, 3, 4, 5, 6, 1]
    assert shell_rim('Shell', nodes, 1, 2, 4) == [1, 2, 3, 4]
    assert shell_rim('Shell', nodes, 1, 5, 4) == [1, 6, 5, 4]
    with pytest.raises(ValueError, match='not between'):
        shell_rim('Shell', nodes, 1, 9, 4)


def test_a_shell_roof_has_its_arms_between_its_supports_and_keeps_off_the_roads() -> None:
    shell = SHELLS[0]
    # a fictitious square, a tip at each corner, a support in the middle of each side
    points = [(-50, 0), (-50, 50), (0, 50), (50, 50), (50, 0), (50, -50), (0, -50), (-50, -50), (-50, 0)]
    around = [n for k in range(4) for n in (shell.supports[k], shell.arms[k].tip)]
    outline = way(shell.osm[1], [(x / 1000, y / 1000) for x, y in points])
    outline['nodes'] = [*around, around[0]]
    (found,) = shells([outline], flat)
    assert found['centre'] == [0, 0] and found['ridge'] == max(a.ridge for a in shell.arms)
    first = found['arms'][0]
    assert first['tip'] == 1 and first['rim'] == [[-50, 0], [-50, 50], [0, 50]]
    assert [a['ridge'] for a in found['arms']] == [a.ridge for a in shell.arms]
    street = LineString([(-60.0, -51.0), (60.0, -51.0)]).buffer(1.0)
    with pytest.raises(ValueError, match='track'):
        shells([outline], flat, street)
    assert len(shells([outline], flat, LineString([(-90.0, -90.0), (90.0, -90.0)]))) == 1


def test_a_composite_stands_in_its_frame_and_keeps_off_the_roads() -> None:
    composite = COMPOSITES[0]
    assert composite.osm is not None
    nodes = {n for prism in composite.prisms for n in prism.ring if isinstance(n, int)}
    nodes |= {n for pane in composite.panes for n in (pane.left, pane.right) if isinstance(n, int)}
    others = sorted(nodes - {composite.origin, composite.along})
    # a fictitious outline whose u axis runs south and v axis east, the other nodes on an arc to the north
    arc = [
        (100 + 40 * math.cos(a), 40 * math.sin(a)) for a in (3 * k / len(others) for k in range(len(others)))
    ]
    points = [(100.0, 0.0), (100.0, -74.0), (200.0, -74.0), *arc]
    outline = way(composite.osm[1], [(x / 1000, y / 1000) for x, y in points])
    outline['nodes'] = [composite.origin, composite.along, 1, *others]
    found = composites([outline], flat)[0]
    hall = found['prisms'][0]
    assert hall['foot'] is None and hall['skin'] == 'panel'
    assert hall['ring'] == [[100, 0], [100, -73.5], [137.5, -73.5], [137.5, 0]]
    # the heights start on the ground in front of the origin, outside
    assert found['level'] == [99, 0]
    assert len(found['prisms']) == len(composite.prisms) and len(found['panes']) == len(composite.panes)
    assert len(found['vaults'][0]['ring']) == 4
    street = LineString([(99.0, 0.0), (99.0, -74.0)]).buffer(0.8)
    with pytest.raises(ValueError, match='track'):
        composites([outline], flat, street)
    far = LineString([(-300.0, 0.0), (-300.0, -74.0)])
    drawn_anyway = sum(c.osm is None for c in COMPOSITES)
    assert len(composites([outline], flat, far)) == 1 + drawn_anyway


def test_a_shelter_stands_on_posts_under_its_roof() -> None:
    ring = ((0.0, 0.0), (20.0, 0.0), (20.0, 4.0), (0.0, 4.0))
    roof, *posts = shelter(ring, 3.0, 3.5, 'white', 0.5, 10.0)
    assert roof.foot == 3.0 and roof.top == 3.5
    assert [(p.foot, p.top) for p in posts] == [(None, 3.0)] * 2
    middles = [Polygon(p.ring).centroid for p in posts]  # type: ignore[arg-type]
    assert [(round(m.x, 2), round(m.y, 2)) for m in middles] == [(5, 2), (15, 2)]


def test_a_volume_may_stand_on_a_train_platform_but_not_on_a_tram_platform() -> None:
    tram, train = [0, 10, 300, 10, 300, 40, 0, 40, 0, 10], [0, 900, 300, 900, 300, 940, 0, 940, 0, 900]
    zone = unary_union(tram_zone({'edges': [[0, 1, 1, 0, 0, 0, 300, 0]], 'platforms': [tram, train]}))
    assert zone.contains(ShapelyPoint(15.0, 3.5))
    assert not zone.intersects(ShapelyPoint(15.0, 92.0))


def test_leaning_walls_keep_their_corners_and_lean_by_the_same_width() -> None:
    square = [[0.0, 0.0], [10.0, 0.0], [10.0, 10.0], [0.0, 10.0]]
    assert leaning(square, 1.0) == [[1, 1], [9, 1], [9, 9], [1, 9]]
    assert leaning(square, -1.0) == [[-1, -1], [11, -1], [11, 11], [-1, 11]]


def test_a_composite_without_outline_stands_in_the_frame_of_the_world() -> None:
    composite = next(c for c in COMPOSITES if c.osm is None)
    drawn_anyway = sum(c.osm is None for c in COMPOSITES)
    found, *_ = composites([], flat)
    assert found['name'] == composite.name and found['level'] == list(composite.level)
    assert found['cover'] == [[round(x, 1), round(y, 1)] for x, y in composite.cover]  # type: ignore[misc]
    for prism in found['prisms']:
        assert Polygon(prism['ring']).exterior.is_ccw
        assert all(len(prism[key]) == len(prism['ring']) for key in ('cap', 'tops') if key in prism)
    x, y = composite.level
    with pytest.raises(ValueError, match='road'):
        composites([], flat, Polygon(composite.prisms[0].ring))  # type: ignore[arg-type]
    assert len(composites([], flat, LineString([(x, y), (x + 1, y)]))) == drawn_anyway


def test_a_castle_keeps_its_rings_counterclockwise_and_off_the_roads() -> None:
    castle = CASTLES[0]
    assert castle.osm
    drawn_anyway = sum(c.osm is None for c in CASTLES)
    assert len(castles([way(1, [(0, 0), (1, 0), (1, 1)])])) == drawn_anyway
    outline = way(castle.osm[1], [(0, 0), (1, 0), (1, 1)])
    found, *_ = castles([outline])
    assert len(found['blocks']) == len(castle.blocks) and len(found['terraces']) == len(castle.terraces)
    for part in (*found['blocks'], *found['terraces'], *found['chimneys']):
        assert Polygon(part['ring']).exterior.is_ccw
    for terrace in found['terraces']:
        assert len(terrace['tops']) == len(terrace['ring'])
    # the columns of windows and the dormers stay on their side
    for block in found['blocks']:
        corners = [*block['ring'], block['ring'][0]]
        for side, a, b in zip(block['sides'], corners, corners[1:], strict=False):
            assert list(side['windows']) == sorted(side['windows'])
            assert all(0 < at < math.dist(a, b) for at in side['windows'])
            assert all(width / 2 < at < math.dist(a, b) - width / 2 for at, width in side['dormers'])
    tower = castle.towers[0]
    x, y = tower.centre
    street = LineString([(x - 50, y - tower.radius - 1), (x + 50, y - tower.radius - 1)])
    with pytest.raises(ValueError, match='road'):
        castles([outline], street)
    assert len(castles([outline], LineString([(0.0, 0.0), (10.0, 0.0)]))) == 1 + drawn_anyway


def test_the_columns_of_windows_of_every_castle_stay_on_their_side() -> None:
    for castle in CASTLES:
        for block in castle.blocks:
            corners = [*block.ring, block.ring[0]]
            for side, a, b in zip(block.sides, corners, corners[1:], strict=False):
                assert all(0 < at < math.dist(a, b) for at in side.windows), castle.name
                for middle, sill, width, height, *_ in side.openings:
                    assert width / 2 < middle < math.dist(a, b) - width / 2, castle.name
                    assert sill + height < block.eave, castle.name


def test_a_plainer_building_carries_its_look_and_its_windows() -> None:
    square_ring = ((0.0, 0.0), (10.0, 0.0), (10.0, 10.0), (0.0, 10.0))
    building = Castle(
        'Building',
        None,
        (0.0, 0.0),
        ((1.0, 2.0, 3.0, 1.0),),
        (CastleBlock(square_ring, 5.0, 5.1, flat=True), CastleBlock(square_ring, 5.0, 8.0)),
        shapes=('arch',),
        look='cream',
        cover=square_ring,
    )
    found = castle_record(building)
    assert found['shapes'] == ('arch',) and found['look'] == 'cream' and len(found['cover']) == 4
    assert found['blocks'][0]['flat'] and 'flat' not in found['blocks'][1]
    side = Side(openings=((5.0, 1.0, 1.0, 1.0, 2, 1),))
    keep = CastleBlock(
        square_ring, 5.0, 8.0, sides=(side, Side(), Side(), Side()), corbels=(0.8, 3.0, 4.0, 1.0)
    )
    (block,) = castle_record(replace(building, blocks=(keep,)))['blocks']
    assert block['corbels'] == (0.8, 3.0, 4.0, 1.0)
    assert block['sides'][0]['openings'] == side.openings and 'openings' not in block['sides'][1]
    assert 'corbels' not in found['blocks'][0]
    clock = CastleBlock(square_ring, 5.0, 8.0, sides=(Side(clocks=((5.0, 4.0, 0.5),)), side, side, side))
    school = castle_record(
        replace(
            building,
            blocks=(clock,),
            terraces=(Terrace(square_ring, (3.0,) * 4, gallery=True), Terrace(square_ring, (3.0,) * 4)),
            belfries=(Belfry((1.0, 1.0), 1.0, 8.0, 10.0, 11.0),),
        )
    )
    assert school['blocks'][0]['sides'][0]['clocks'] == ((5.0, 4.0, 0.5),)
    assert school['terraces'][0]['gallery'] and 'gallery' not in school['terraces'][1]
    front = Front(square_ring, ((0.0, 0.0), (10.0, 0.0), (5.0, 9.0)), ((0.0, 10.0, 4.0, 5.0, 0.5),))
    chapel = castle_record(replace(building, fronts=(front,)))
    assert chapel['fronts'][0]['outline'] == front.outline and 'fronts' not in found
    assert school['belfries'][0]['wall'] == 10.0 and 'belfries' not in found
    bare = castle_record(replace(building, shapes=(), look='', cover=()))
    assert not {'shapes', 'look', 'cover'} & set(bare)


def test_a_castle_refuses_a_clockwise_ring() -> None:
    block = CastleBlock(((0.0, 0.0), (0.0, 10.0), (10.0, 10.0), (10.0, 0.0)), 5.0, 8.0)
    with pytest.raises(ValueError, match='clockwise'):
        castle_record(Castle('Castle', ('way', 1), (0.0, 0.0), ((1.0, 2.0, 3.0, 1.0),), (block,)))


def test_a_flight_of_steps_rises_along_a_wall_either_way() -> None:
    right = flight((0.0, 0.0), (1.0, 0.0), (10.0, 2.0), (0.0, 3.0), (0.0, 4.0))
    assert right.ring == ((2, 0), (10, 0), (10, 3), (2, 3)) and right.tops == (4, 0, 0, 4)
    left = flight((0.0, 0.0), (1.0, 0.0), (-10.0, -2.0), (0.0, 3.0), (0.0, 4.0))
    assert left.ring == ((-10, 0), (-2, 0), (-2, 3), (-10, 3)) and left.tops == (0, 4, 4, 0)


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


def test_a_hipped_roof_has_one_pitch_its_ridge_along_the_long_side_or_a_point_over_a_square() -> None:
    faces = hipped_faces([(0, 0), (20, 0), (20, 10), (0, 10)], 10.0, 15.0)
    assert len(faces) == 4
    for ring, height in faces:
        assert {round(height(x, y), 6) for x, y in ring[:2]} == {10.0}
        assert {round(height(x, y), 6) for x, y in ring[2:]} == {15.0}
    assert sorted(len(ring) for ring, _ in faces) == [3, 3, 4, 4]
    # over a square every slope is a triangle up to the apex
    square = hipped_faces([(0, 0), (8, 0), (8, 8), (0, 8)], 10.0, 14.0)
    assert {len(ring) for ring, _ in square} == {3}
    assert {tuple(ring[2]) for ring, _ in square} == {(4.0, 4.0)}
    # out of the rectangle the slopes go on down: the eaves of an overhang
    _, height = faces[0]
    assert height(5, -0.5) == pytest.approx(9.5)


def l_shaped_way(ident: int) -> dict[str, Any]:
    """A fictitious mansion: a block 40 x 16 m facing south, its south-east corner cut off for a round
    tower (nodes 7 to 8), and a wing 14 m wide going 20 m north from its west end."""
    corners = {1: (0, 0), 7: (37, 0), 8: (40, 3), 3: (40, 16), 4: (14, 16), 5: (14, 36), 6: (0, 36)}
    nodes = [1, 7, 8, 3, 4, 5, 6, 1]
    element = way(ident, [(corners[n][0] / 1000, corners[n][1] / 1000) for n in nodes])
    element['nodes'] = nodes
    return element


L_SHAPED = Mansion(
    'Hôtel fictif',
    ('way', 9),
    16.0,
    (
        Wing((1, 7), 16.0, 24.0, reach=(0.0, 3.0), dormers=4),
        Wing((6, 1), 14.0, 22.0, (0.0, 20.0), (0.0, 8.0), dormers=2),
    ),
    (RoundTower((7, 8), 3.0, 8.0, 17.0, 22.0),),
    Frontispiece((1, 7), (12.0, 26.0), 0.3),
)


def test_a_mansion_roofs_its_wings_inside_its_outline_and_never_over_a_neighbour() -> None:
    neighbour = Footprint(20.0, Polygon([(14, 16), (20, 16), (20, 30), (14, 30)]))
    found = mansion_record(L_SHAPED, l_shaped_way(9), flat, [neighbour])
    outline = Polygon(found['outline'])
    assert outline.area == pytest.approx(40 * 16 - 4.5 + 14 * 20)
    # out to the eaves, the corners rounded to the decimetre
    reach = outline.buffer(0.5, join_style='mitre')
    for face in found['roofs']:
        plan = Polygon([(x, y) for x, y, _ in face])
        assert reach.contains(plan)
        assert plan.intersection(neighbour.polygon).area < 0.01
    tops = [(x, y) for face in found['roofs'] for x, y, z in face if z == 24.0]
    assert tops and all(y == pytest.approx(8.0) for _, y in tops)
    # the block reaches past the cut corner: walls close its slopes over the eaves there
    assert any(
        LineString([(37, 0), (40, 3)]).buffer(0.5).contains(LineString([q[0][:2], q[1][:2]]))
        for q in found['closing']
    )
    # the dormers stand on the walls along the facades, none on the frontispiece
    feet = [tuple(d['at']) for d in found['dormers']]
    assert len(feet) == 4
    assert sum(1 for _, y in feet if y == 0) == 2 and sum(1 for x, _ in feet if x == 0) == 2
    assert all(not 12 <= x <= 26 for x, y in feet if y == 0)
    front = Polygon(found['front']['ring'])
    assert front.area == pytest.approx(14 * 0.3)
    assert front.bounds == pytest.approx((12.0, -0.3, 26.0, 0.0))
    assert found['front']['clock']['out'] == pytest.approx([0.0, -1.0])
    # the tower: its circle through both ends of the cut, its centre outside the outline
    (tower,) = found['towers']
    centre = tuple(tower['centre'])
    assert math.dist(centre, (37, 0)) == pytest.approx(3.0, abs=0.1)
    assert math.dist(centre, (40, 3)) == pytest.approx(3.0, abs=0.1)
    assert not outline.contains(ShapelyPoint(centre))


def test_each_wing_of_a_mansion_rises_to_its_own_eaves() -> None:
    block, wing = L_SHAPED.wings
    lower = replace(L_SHAPED, wings=(block, replace(wing, eave=12.0, storeys=2)))
    found = mansion_record(lower, l_shaped_way(9), flat, [])
    # the walls of the north wing (west, north and east sides, 20 + 14 + 20 m) stop at its eaves
    lengths: dict[tuple[float, int], float] = {}
    for wall in found['walls']:
        key = (wall['eave'], wall['storeys'])
        lengths[key] = lengths.get(key, 0.0) + LineString(wall['line']).length
    assert lengths == pytest.approx({(12.0, 2): 54.0, (16.0, 3): 150.24 - 54.0}, abs=0.1)
    tops = {top['eave']: Polygon(top['ring']).area for top in found['tops']}
    assert tops == pytest.approx({12.0: 14 * 20, 16.0: 40 * 16 - 4.5}, abs=0.5)
    # the north face of the block rises out of the wing's roof: a wall from 12 to 16 m closes it
    steps = [q for q in found['closing'] if {q[0][2], q[2][2]} == {12.0, 16.0}]
    assert sum(math.dist(q[0][:2], q[1][:2]) for q in steps) == pytest.approx(14.0, abs=0.1)
    assert all(q[0][1] == pytest.approx(16.0) for q in steps)
    # the dormers and the frontispiece stand on the eaves of their own wing
    assert sorted({(d['at'][0] == 0, d['eave']) for d in found['dormers']}) == [(False, 16.0), (True, 12.0)]
    assert found['front']['eave'] == 16.0
    # a lower wing reaching into the block leaves it its eaves; walls are drawn with two or three rows
    longer = replace(lower, wings=(block, replace(wing, span=(0.0, 26.0), eave=12.0, storeys=2)))
    tops = {
        top['eave']: Polygon(top['ring']).area
        for top in mansion_record(longer, l_shaped_way(9), flat, [])['tops']
    }
    assert tops == pytest.approx({12.0: 14 * 20, 16.0: 40 * 16 - 4.5}, abs=0.5)
    with pytest.raises(ValueError, match='4 storeys'):
        mansion_record(replace(lower, wings=(block, replace(wing, storeys=4))), l_shaped_way(9), flat, [])


def test_a_mansion_over_a_road_is_refused_and_its_faces_name_nodes_of_its_way(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr('landmarks.MANSIONS', (L_SHAPED,))
    element = l_shaped_way(9)
    (found,) = mansions([element], flat, [], LineString([(50, 50), (60, 50)]))
    assert found['name'] == 'Hôtel fictif'
    # a road along the front of the frontispiece only
    with pytest.raises(ValueError, match='road'):
        mansions([element], flat, [], LineString([(14, -0.2), (20, -0.2)]))
    lost = Mansion('Hôtel fictif', ('way', 9), 16.0, (Wing((1, 99), 10.0, 20.0),))
    with pytest.raises(ValueError, match='node 99'):
        mansion_record(lost, element, flat, [])


def test_the_hotel_de_lesdiguieres_has_its_garden_block_its_wings_and_its_tower() -> None:
    hotel = MANSIONS[0]
    assert hotel.osm == ('way', 32521582)
    assert hotel.eave == 16.8
    # the pavilions at both ends of the garden block rise over the roof between them
    garden = [w for w in hotel.wings if w.face == hotel.wings[0].face]
    assert [w.ridge for w in garden] == [27.5, 25.5, 27.5]
    assert all(w.ridge > (w.eave or hotel.eave) for w in hotel.wings)
    # the north-west wing and the street range are two storeys under lower eaves
    lower = [w for w in hotel.wings if w.eave is not None]
    assert [w.face for w in lower] == [(365715422, 365715415), (365715352, 365715345)]
    assert {(w.eave, w.storeys) for w in lower} == {(13.0, 2)}
    (tower,) = hotel.towers
    assert tower.base < tower.wall < tower.top


def test_the_highest_slope_over_a_point_sets_the_roof_there() -> None:
    low = [[0.0, 0.0, 10.0], [10.0, 0.0, 10.0], [10.0, 10.0, 20.0], [0.0, 10.0, 20.0]]
    high = [[0.0, 0.0, 15.0], [5.0, 0.0, 15.0], [5.0, 5.0, 15.0], [0.0, 5.0, 15.0]]
    assert roof_top([low], (5.0, 5.0)) == pytest.approx(15.0)
    assert roof_top([low, high], (2.0, 2.0)) == pytest.approx(15.0)
    assert roof_top([low, high], (2.0, 8.0)) == pytest.approx(18.0)
    assert roof_top([low], (20.0, 5.0)) is None


def test_no_dormer_stands_where_the_roof_of_another_wing_rises_over_its_slope() -> None:
    # the wing runs its dormers down its whole west face, along the west end of the block too
    block, wing = L_SHAPED.wings
    long_wing = replace(wing, span=(0.0, 36.0), dormers=4)
    found = mansion_record(replace(L_SHAPED, wings=(block, long_wing)), l_shaped_way(9), flat, [])
    west = sorted(d['at'][1] for d in found['dormers'] if d['at'][0] == 0)
    assert west == pytest.approx([22.5, 31.5])


def test_no_dormer_stands_on_a_hip() -> None:
    block, wing = L_SHAPED.wings
    plain = replace(L_SHAPED, wings=(replace(block, dormers=6), wing), frontispiece=None)
    found = mansion_record(plain, l_shaped_way(9), flat, [])
    south = sorted(d['at'][0] for d in found['dormers'] if d['at'][1] == 0)
    # the first one, 3.1 m from the west end, would reach over the hip rising from it
    assert south == pytest.approx([9.2, 15.4, 21.6, 27.8, 33.9], abs=0.06)


def courtyard_relation(ident: int) -> dict[str, Any]:
    """A fictitious multipolygon: a block 40 x 30 m (nodes 1 to 4 counter-clockwise from the south-west)
    round a court 10 x 10 m in its middle."""
    corners = {1: (0, 0), 2: (40, 0), 3: (40, 30), 4: (0, 30)}
    outer = [corners[n] for n in (1, 2, 3, 4, 1)]
    court = [(15, 10), (25, 10), (25, 20), (15, 20), (15, 10)]

    def member(points: list[tuple[int, int]]) -> list[dict[str, float]]:
        return [{'lat': y / 1000, 'lon': x / 1000} for x, y in points]

    return {
        'type': 'relation',
        'id': ident,
        'tags': {'type': 'multipolygon', 'building': 'public'},
        'members': [
            {'type': 'way', 'ref': 11, 'role': 'outer', 'geometry': member(outer), 'nodes': [1, 2, 3, 4, 1]},
            {'type': 'way', 'ref': 12, 'role': 'inner', 'geometry': member(court), 'nodes': [5, 6, 7, 8, 5]},
        ],
    }


COURTYARD = Mansion(
    'Préfecture fictive',
    ('relation', 20),
    12.0,
    (Wing((1, 2), 10.0, 17.0, dormers=3, storeys=2), Wing((3, 4), 10.0, 17.0, storeys=2)),
    facade='ashlar',
)


def test_a_mansion_round_a_court_leaves_it_open() -> None:
    element = as_way(courtyard_relation(20))
    # the BD TOPO block round the court is the mansion itself, not a neighbour its roofs keep off
    block = Footprint(
        16.0, Polygon([(0, 0), (40, 0), (40, 30), (0, 30)], [[(15, 10), (25, 10), (25, 20), (15, 20)]])
    )
    found = mansion_record(COURTYARD, element, flat, [block])
    assert found['facade'] == 'ashlar'
    court = Polygon([(15, 10), (25, 10), (25, 20), (15, 20)])
    # walls round the outline and round the court, the court left out of the flat tops and of the roofs
    lengths = sorted(round(LineString(w['line']).length) for w in found['walls'])
    assert sum(lengths) == 140 + 40
    assert all(len(top['holes']) <= 1 for top in found['tops'])
    assert sum(Polygon(top['ring'], top['holes']).area for top in found['tops']) == pytest.approx(1200 - 100)
    assert all(
        Polygon([(x, y) for x, y, _ in face]).intersection(court).area < 0.01 for face in found['roofs']
    )
    assert found['roofs'] and len(found['dormers']) == 3
    # the slopes cut at the court rise over the eaves: walls close them
    assert any(court.exterior.distance(ShapelyPoint(q[0][:2])) < 0.1 for q in found['closing'])
    with pytest.raises(ValueError, match='one outer way'):
        relation = courtyard_relation(20)
        relation['members'][1]['role'] = 'outer'
        as_way(relation)


def test_a_driveway_may_end_at_a_door_of_a_mansion_but_not_run_into_it(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr('landmarks.MANSIONS', (COURTYARD,))
    elements = [courtyard_relation(20)]
    # a 4 m service road ending on the north facade, its round end 2 m into the outline
    door = LineString([(20, 40), (20, 30)]).buffer(2.0)
    (found,) = mansions(elements, flat, [], door)
    assert found['name'] == 'Préfecture fictive'
    with pytest.raises(ValueError, match='road'):
        mansions(elements, flat, [], LineString([(20, 40), (20, 27)]).buffer(2.0))


def test_the_prefecture_has_its_palace_its_portal_range_and_its_end_building() -> None:
    prefecture = MANSIONS[1]
    assert prefecture.osm == ('relation', 53331)
    assert prefecture.facade == 'ashlar'
    # the pavilions and the avant-corps rise over the ranges of the palace
    palace, middle, west, east = prefecture.wings[:4]
    assert palace.ridge < min(middle.ridge, west.ridge, east.ridge)
    # the portal range is the one low wing, of one storey
    low = [w for w in prefecture.wings if w.eave is not None]
    assert [(w.eave, w.storeys) for w in low] == [(8.0, 1)]
    assert all(w.ridge > (w.eave or prefecture.eave) for w in prefecture.wings)


def test_rusticated_walls_have_four_storeys_and_an_unknown_drawing_is_refused() -> None:
    block, wing = L_SHAPED.wings
    tall = replace(L_SHAPED, wings=(replace(block, storeys=4), wing), facade='rusticated')
    found = mansion_record(tall, l_shaped_way(9), flat, [])
    assert found['facade'] == 'rusticated'
    assert {(w['eave'], w['storeys']) for w in found['walls']} == {(16.0, 4), (16.0, 3)}
    with pytest.raises(ValueError, match='no drawing'):
        mansion_record(replace(L_SHAPED, facade='marble'), l_shaped_way(9), flat, [])


def test_the_ancien_eveche_has_its_range_its_west_end_and_its_lower_east_block() -> None:
    eveche = MANSIONS[2]
    assert eveche.osm == ('way', 33695010)
    assert (eveche.facade, eveche.eave) == ('rusticated', 14.6)
    range_, west, east = eveche.wings
    # four storeys under the BD TOPO gutters, the east block lower, three storeys
    assert {(w.eave, w.storeys) for w in (range_, west)} == {(None, 4)}
    assert (east.eave, east.storeys) == (12.0, 3)
    # one pitch for every roof, about 0.45, and no dormer
    for w, half in ((range_, 5.0), (west, 7.9 / 2), (east, 12.7 / 2)):
        assert (w.ridge - (w.eave or eveche.eave)) / half == pytest.approx(0.45, abs=0.04)
    assert all(w.dormers == 0 for w in eveche.wings)


def test_museum_walls_have_one_or_two_storeys() -> None:
    block, wing = L_SHAPED.wings
    museum = replace(L_SHAPED, wings=(replace(block, storeys=2), replace(wing, storeys=1)), facade='museum')
    found = mansion_record(museum, l_shaped_way(9), flat, [])
    assert found['facade'] == 'museum'
    assert {(w['eave'], w['storeys']) for w in found['walls']} == {(16.0, 2), (16.0, 1)}
    with pytest.raises(ValueError, match='3 storeys'):
        mansion_record(replace(L_SHAPED, facade='museum'), l_shaped_way(9), flat, [])


def test_the_musee_bibliotheque_has_its_pavilions_its_central_body_and_its_lower_galleries() -> None:
    museum = MANSIONS[3]
    assert museum.osm == ('way', 28710703)
    assert (museum.facade, museum.eave) == ('museum', 17.2)
    north, south, central, galleries = museum.wings
    # the pavilions at both ends of the front rise over the central body, the galleries far lower
    assert north.face == south.face and (north.ridge, north.eave) == (south.ridge, south.eave) == (19.6, None)
    assert north.ridge > central.ridge and museum.eave > (central.eave or 0) > (galleries.eave or 0)
    assert (central.storeys, galleries.storeys) == (2, 1)
    # the galleries run from the back of the pavilions (13.3 m deep) along the 85.2 m of the north side
    assert galleries.span is not None and galleries.span[1] + north.depth == pytest.approx(85.2)
    assert all(w.dormers == 0 for w in museum.wings)


def test_a_wing_on_a_terrace_starts_its_storeys_from_it_and_a_bell_cote_stands_on_its_ridge() -> None:
    block, wing = L_SHAPED.wings
    terraced = replace(
        L_SHAPED,
        wings=(block, replace(wing, eave=20.0, floor=4.0)),
        lanterns=(Lantern(0, 10.0, 6, 1.3, 3.0, 7.0),),
    )
    found = mansion_record(terraced, l_shaped_way(9), flat, [])
    # the walls of the wing carry the floor of its terrace, those on the lowest ground keep the plain record
    floors = {(wall['eave'], wall.get('floor')) for wall in found['walls']}
    assert floors == {(16.0, None), (20.0, 4.0)}
    # the bell-cote in the middle of the block's depth, 10 m along its south face; its walls from where the
    # slopes (8 m up over 8 m) pass under them, 3 m over the ridge, its spire 7 m over it
    (lantern,) = found['lanterns']
    assert lantern == {
        'centre': [10.0, 8.0],
        'sides': 6,
        'radius': 1.3,
        'foot': pytest.approx(24.0 - 1.3),
        'wall': 27.0,
        'top': 31.0,
    }
    # a mansion without bell-cotes or terraces keeps its record
    plain = mansion_record(L_SHAPED, l_shaped_way(9), flat, [])
    assert 'lanterns' not in plain and all('floor' not in wall for wall in plain['walls'])


def test_the_monastere_de_sainte_marie_d_en_haut_climbs_the_hillside_on_its_terraces() -> None:
    convent = MANSIONS[4]
    assert convent.osm == ('relation', 1102624)
    assert (convent.facade, convent.eave) == ('convent', 24.1)
    south, west_end, west, north, east, east_wing = convent.wings
    # the ranges up the slope stand on higher terraces, under higher eaves, than the south range on the montée
    assert east_wing.floor < south.floor < west.floor < north.floor
    assert all((w.eave or convent.eave) - w.floor >= 10.0 for w in convent.wings)
    assert south.eave is None and west.eave == north.eave == east.eave == 32.1
    assert (west_end.eave, east_wing.eave) == (17.8, 13.0)
    # one hexagonal bell-cote on the ridge of the south range
    (lantern,) = convent.lanterns
    assert (lantern.wing, lantern.sides) == (0, 6)


def test_composed_facades_go_round_the_outline_in_sections_and_carry_their_attics() -> None:
    # a rectangle 20 m by 10 m, a node in the middle of its south face
    corners = ((0, 0), (10, 0), (20, 0), (20, 10), (0, 10), (0, 0))
    element = {
        'type': 'way',
        'id': 9,
        'nodes': [1, 2, 3, 4, 5, 1],
        'geometry': [{'lat': y / 1000, 'lon': x / 1000} for x, y in corners],
    }
    end, middle = Section('pavilion', 2.0, 1), Section('arcade', 6.0, 3, attic=1.0)
    side = (Section('wing', 1.0, 2),)
    # 10 m of sections stretch over the 20 m of the face
    front = (end, middle, end)
    faces = (((1, 3), front), ((3, 4), side), ((4, 5), side), ((5, 1), side))
    museum = Mansion('Musée fictif', ('way', 9), 8.0, (Wing((1, 3), 10.0, 13.0),), facade='tuscan')
    found = mansion_record(replace(museum, sections=faces), element, flat, [])
    assert [(w['section'], w['bays'], w['line']) for w in found['walls'][:3]] == [
        ('pavilion', 1, [[0.0, 0.0], [4.0, 0.0]]),
        ('arcade', 3, [[4.0, 0.0], [10.0, 0.0], [16.0, 0.0]]),
        ('pavilion', 1, [[16.0, 0.0], [20.0, 0.0]]),
    ]
    assert len(found['walls']) == 6 and found['walls'][-1]['line'] == [[0.0, 10.0], [0.0, 0.0]]
    # the roof rises 5 m over 5 m: it reaches the top of the attic 1 m behind the facade
    (attic,) = found['attics']
    assert attic == {'ring': [[4.0, 0.0], [16.0, 0.0], [16.0, 1.0], [4.0, 1.0]], 'foot': 8.0, 'top': 9.0}
    with pytest.raises(ValueError, match='go round'):
        mansion_record(replace(museum, sections=faces[:3]), element, flat, [])


def test_the_museum_d_histoire_naturelle_has_its_galleries_on_the_garden() -> None:
    museum = MANSIONS[5]
    assert museum.osm == ('way', 35095625)
    garden, _, street, _ = (sections for _, sections in museum.sections)
    assert [s.kind for s in garden] == ['pavilion', 'portico', 'arcade', 'portico', 'pavilion']
    assert [s.kind for s in street] == ['pavilion', 'wing', 'arcade', 'wing', 'pavilion']
    # its two long faces have the same bays, and fill the 71.6 m of the outline
    assert [s.bays for s in garden] == [s.bays for s in street] == [3, 5, 3, 5, 3]
    assert sum(s.length for s in garden) == pytest.approx(71.6, abs=0.2)


def test_a_mansion_carries_the_walls_of_its_courts_its_apse_and_its_chimneys() -> None:
    # a square of 40 m round a court of 12 m by 4 m
    def ring(*corners: tuple[float, float]) -> list[dict[str, float]]:
        return [{'lat': y / 1000, 'lon': x / 1000} for x, y in corners]

    element = {
        'type': 'way',
        'id': 9,
        'nodes': [1, 2, 3, 4, 1],
        'geometry': ring((0, 0), (40, 0), (40, 40), (0, 40), (0, 0)),
        'courts': [ring((14, 18), (26, 18), (26, 22), (14, 22), (14, 18))],
    }
    side = (Section('extension', 40.0, 10),)
    palace = Mansion(
        'Palais fictif',
        ('way', 9),
        10.0,
        (Wing((1, 2), 12.0, 16.0, storeys=2), Wing((1, 2), 20.0, 15.0, (10.0, 20.0), storeys=2, inset=8.0)),
        facade='parliament',
        sections=tuple((face, side) for face in ((1, 2), (2, 3), (3, 4), (4, 1))),
        court='extension',
        apses=(Apse((1, 2), 10.0, 1.0, 8, 3.0, 11.0, 17.0),),
        chimneys=(Chimney(0, 20.0, 1.0, 3.0, 1.5),),
    )
    found = mansion_record(palace, element, flat, [])
    courts = found['walls'][4:]
    assert sorted(w['bays'] for w in courts) == [1, 1, 3, 3]
    assert {(w['section'], w['storeys']) for w in found['walls']} == {('extension', 2)}
    # the apse shows a flat side to the south: its corners stand half a side off that direction
    (apse,) = found['apses']
    assert apse['centre'] == [10.0, 1.0]
    assert apse['turn'] == pytest.approx(-math.pi / 2 + math.pi / 8, abs=0.001)
    # the chimney stands across the ridge, its foot under the slopes: 1 m down for each metre off the ridge
    (chimney,) = found['chimneys']
    assert chimney == {
        'ring': [[19.5, 4.5], [20.5, 4.5], [20.5, 7.5], [19.5, 7.5]],
        'foot': 14.5,
        'top': 17.5,
    }


def test_the_palais_du_parlement_joins_its_white_and_its_grey_facades_on_the_square() -> None:
    palace = next(m for m in MANSIONS if m.facade == 'parliament')
    assert palace.osm == ('relation', 105588)
    square = palace.sections[1][1]
    assert [s.kind for s in square] == [
        'whitePlain',
        'white',
        'whiteDoor',
        'whitePlain',
        'grey',
        'greyDoor',
        'grey',
        'greyPlain',
    ]
    # the length of the outline between the two pavilions of the extension
    assert sum(s.length for s in square) == pytest.approx(54.0, abs=0.5)
    assert {w.storeys for w in palace.wings} == {2}


def test_an_aisled_church_keeps_its_apse_apart_from_the_annexes_and_leans_their_roofs_on_the_nave() -> None:
    church = next(c for c in CHURCHES if c.style == 'aisled')
    a = math.radians(church.facade_heading)
    along, across = (math.cos(a), math.sin(a)), (math.sin(a), -math.cos(a))
    # a fictitious church 34 x 16 m: a nave between two aisles, an apse 6 m deep, an annex longer than it
    corners = [
        *((0, 6), (0, 10), (6, 11), (6, 16), (34, 16), (34, 0)),
        *((2, 0), (2, 4), (6, 4), (6, 5), (0, 6)),
    ]
    points = [(t * along[0] + u * across[0], t * along[1] + u * across[1]) for t, u in corners]
    fictitious = replace(
        church,
        name='Église fictive',
        nave_t=(6.0, 34.0),
        nave_u=(5.0, 11.0),
        tower_t=None,
        steps=None,
        aisles=(Aisle((2.0, 34.0), 0.0, 5.0, 4.0, 8.0), Aisle((6.0, 34.0), 16.0, 11.0, 4.0, 8.0)),
    )
    element = way(1, [(x / 1000, y / 1000) for x, y in points])
    found = church_record(fictitious, element, flat)
    # the apse, without the annex beside it
    assert Polygon(found['apse']['ring']).area == pytest.approx(30.0, abs=1.0)
    for aisle in found['aisles']:
        for x, y, z in aisle['ring']:
            u = x * across[0] + y * across[1]
            low = u if u < 8 else 16 - u
            assert z == pytest.approx(4.0 + 4.0 * min(1.0, low / 5.0), abs=0.15)
    assert 'aisles' not in church_record(replace(fictitious, aisles=()), element, flat)


def test_composed_facades_rise_to_the_eaves_of_their_wing_and_carry_a_porch() -> None:
    # a rectangle 30 m by 10 m: a house 10 m long, then a low wing on a terrace 1 m up
    corners = ((0, 0), (10, 0), (30, 0), (30, 10), (10, 10), (0, 10), (0, 0))
    element = {
        'type': 'way',
        'id': 9,
        'nodes': [1, 2, 3, 4, 5, 6, 1],
        'geometry': [{'lat': y / 1000, 'lon': x / 1000} for x, y in corners],
    }
    low = (Section('terrace', 20.0, 5, wing=1),)
    villa = Mansion(
        'Villa fictive',
        ('way', 9),
        9.0,
        (Wing((1, 2), 10.0, 11.0, storeys=2), Wing((2, 3), 10.0, 5.0, eave=5.0, storeys=2, floor=1.0)),
        facade='villa',
        sections=(
            ((1, 2), (Section('houseDoor', 10.0, 2),)),
            ((2, 3), low),
            ((3, 4), low),
            ((4, 5), low),
            ((5, 6), (Section('house', 10.0, 2),)),
            ((6, 1), (Section('house', 10.0, 2),)),
        ),
        porches=(Porch((1, 2), 5.0, 6.0, 2.0, 3, 0.5),),
    )
    found = mansion_record(villa, element, flat, [])
    assert [(w['eave'], w.get('floor')) for w in found['walls']] == [
        *((9.0, None), (5.0, 1.0), (5.0, 1.0), (5.0, 1.0), (9.0, None), (9.0, None))
    ]
    (porch,) = found['porches']
    assert porch['ring'] == [[2.0, -2.0], [8.0, -2.0], [8.0, 0.0], [2.0, 0.0]]
    assert [p[0] for p in porch['pillars']] == [[2.0, -2.0], [4.75, -2.0], [7.5, -2.0]]
    # the wall of the house over the terrace
    assert any({p[0] for p in q} == {10.0} and {p[2] for p in q} == {5.0, 9.0} for q in found['closing'])


def test_the_glazed_pavilion_keeps_eight_sides_at_every_level():
    eaves = Polygon(fins_octagon(0.0))
    for inset in (0.6, 1.9, 2.2):
        ring = fins_octagon(inset)
        assert len(set(ring)) == 8
        assert Polygon(ring).is_valid
        # every side moves in by the same width, so the levels stay parallel
        assert Polygon(ring).exterior.distance(eaves.exterior) == pytest.approx(inset, abs=0.01)
        assert Polygon(ring).symmetric_difference(eaves.buffer(-inset, join_style='mitre')).area < 0.01


def test_glazed_bays_fill_a_wall_by_groups_of_five() -> None:
    places = bays(20.0).windows
    steps = [b - a for a, b in pairwise(places)]
    assert steps[:5] == pytest.approx([BAY_PITCH] * 4 + [BAY_PITCH + BAY_GAP], abs=0.011)
    # centred in the wall, and none past its ends
    assert places[0] == pytest.approx(20.0 - places[-1], abs=0.02)
    assert places[0] >= BAY_PITCH / 2
    assert bays(1.0).windows == ()
