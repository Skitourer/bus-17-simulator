"""Unit tests of the streets v2 geometry (fictitious terrain and roads only)."""

import numpy as np
import pytest
from shapely import LineString, MultiPolygon, Point, Polygon
from shapes import FloatArray, coordinates, interpolate
from streets import (
    BANK,
    BUILDING_CLEARANCE,
    CROSSING_DEPTH,
    DECK_BARRIER_ROOM,
    LEVELS,
    PASSAGE_CLEARANCE,
    SHOULDER,
    SIDEWALK,
    STRIPE,
    TREE_CLEARANCE,
    TREE_DENSITY,
    BarrierKind,
    LineKind,
    Profile,
    RoadEdge,
    RoadHeights,
    TerrainGrid,
    barriers,
    carriageway,
    centre_lines,
    chain_starts,
    clear_trees,
    clip_building,
    crossings,
    deck_area,
    deck_line,
    edge_lines,
    flat_vertices,
    junction_radii,
    keep_out_zone,
    kerb_lines,
    lane_lines,
    level_hairpins,
    limit_grade,
    lintels,
    load_edges,
    natural_profiles,
    node_heights,
    over_tram_stop,
    paired_carriageways,
    passage_zone,
    rings_of,
    road_cross_slopes,
    road_pieces,
    road_profiles,
    sample_positions,
    seeded_trees,
    shaped_ground,
    sidewalk_zone,
    smoothstep,
    straight_ends,
    triangle_gradients,
    trimmed,
    tunnel_node_heights,
    tunnel_portals,
    turn_samples,
)


def tilted(slope_x: float, slope_y: float = 0.0) -> TerrainGrid:
    """200 m + slope_x * x + slope_y * y on a 40 m grid covering [-400, 400]^2."""
    n = 21
    xs = -400 + np.arange(n) * 40.0
    z = [round((200 + slope_x * x + slope_y * y) * 10) for y in xs for x in xs]
    return TerrainGrid(-400, -400, n, n, 40, z)


def edge(
    a: int, b: int, coords: list[tuple[float, float]], flags: frozenset[str] = frozenset(), width: float = 6.0
) -> RoadEdge:
    return RoadEdge(a, b, width, flags, coords)


def test_load_edges_decodes_the_compact_format() -> None:
    data = {
        'flags': ['oneway', 'roundabout', 'bridge'],
        'classes': ['busway', 'minor', 'primary'],
        'edges': [[0, 1, 2, 65, 1, 0b101, 0, 0, 100, 50]],
    }
    (e,) = load_edges(data)
    assert (e.a, e.b, e.width) == (0, 1, 6.5)
    assert e.flags == {'oneway', 'bridge'}
    assert e.level == 'bridge'
    assert e.coords == [(0.0, 0.0), (10.0, 5.0)]
    assert e.cls == 'primary'
    assert edge(0, 1, [(0, 0), (1, 0)], frozenset({'tunnel'})).level == 'tunnel'


def test_terrain_grid_interpolates_and_clamps() -> None:
    grid = tilted(0.1)
    z = grid.heights(np.array([0.0, 20.0, 5000.0]), np.array([0.0, 0.0, 0.0]))
    assert z[0] == pytest.approx(200)
    assert z[1] == pytest.approx(202)
    assert z[2] == pytest.approx(240)  # clamped at the grid edge (x = 400)


def test_sample_positions_include_both_ends() -> None:
    assert list(sample_positions(12.0, 5.0)) == pytest.approx([0, 4, 8, 12])
    assert list(sample_positions(0.0, 5.0)) == [0.0, 0.0]


def test_dual_carriageways_share_their_height_across() -> None:
    # two one-way carriageways 10 m apart on a 15 % side slope: 1.5 m apart in height on the natural
    # ground, they meet at the same height so the ground between them is flat across (#92)
    terrain = tilted(0.0, 0.15)
    oneway = frozenset({'oneway'})
    east = edge(1, 2, [(-100.0, 0.0), (100.0, 0.0)], oneway, 7.0)
    west = edge(3, 4, [(100.0, 10.0), (-100.0, 10.0)], oneway, 7.0)
    pe, pw = road_profiles([east, west], terrain)
    assert pe.at(100) == pytest.approx(pw.at(100), abs=0.05)
    assert pe.at(100) == pytest.approx(200.75, abs=0.05)


def test_paired_carriageways_meet_again_after_their_node_ties_but_keep_their_ends() -> None:
    # the two carriageways were shifted on their own by their nodes: 0.4 m apart along the road (#150)
    oneway = frozenset({'oneway'})
    east = edge(1, 2, [(-100.0, 0.0), (100.0, 0.0)], oneway, 7.0)
    west = edge(3, 4, [(100.0, 10.0), (-100.0, 10.0)], oneway, 7.0)
    s = np.linspace(0.0, 200.0, 41)
    low, high = Profile(s, np.full(41, 200.0)), Profile(s, np.full(41, 200.4))
    pe, pw = paired_carriageways([east, west], [low, high])
    assert pe.at(100.0) == pytest.approx(pw.at(100.0), abs=0.01)
    assert pe.at(100.0) == pytest.approx(200.2, abs=0.01)
    # the ends keep the heights of their nodes
    assert (pe.z[0], pe.z[-1], pw.z[0], pw.z[-1]) == pytest.approx((200.0, 200.0, 200.4, 200.4))


def test_deck_area_is_the_carriageway_of_the_decks_cut_square() -> None:
    deck = RoadEdge(1, 2, 8.0, frozenset({'bridge'}), [(0.0, 0.0), (100.0, 0.0)])
    area = deck_area([deck])
    assert area.area == pytest.approx(800.0)
    assert area.bounds == pytest.approx((0.0, -4.0, 100.0, 4.0))


def test_hairpin_legs_and_distant_roads_keep_their_heights() -> None:
    terrain = tilted(0.0, 0.15)
    # two-way roads side by side (legs of a hairpin), and one-way roads with a wide median
    legs = [edge(1, 2, [(-100.0, 0.0), (100.0, 0.0)]), edge(3, 4, [(100.0, 10.0), (-100.0, 10.0)])]
    oneway = frozenset({'oneway'})
    apart = [
        edge(1, 2, [(-100.0, 0.0), (100.0, 0.0)], oneway, 7.0),
        edge(3, 4, [(100.0, 30.0), (-100.0, 30.0)], oneway, 7.0),
    ]
    for roads, gap in ((legs, 10.0), (apart, 30.0)):
        low, high = road_profiles(roads, terrain)
        assert high.at(100) - low.at(100) == pytest.approx(0.15 * gap, abs=0.05)


def side_street() -> tuple[list[RoadEdge], list[Profile]]:
    """A main road along x and a side street towards +y from (0, 0), both climbing at 10 %."""
    terrain = tilted(0.1, 0.1)
    roads = [
        RoadEdge(1, 2, 10.0, frozenset(), [(-100.0, 0.0), (0.0, 0.0)], 'primary'),
        RoadEdge(2, 3, 10.0, frozenset(), [(0.0, 0.0), (100.0, 0.0)], 'primary'),
        RoadEdge(2, 4, 6.0, frozenset(), [(0.0, 0.0), (0.0, 100.0)], 'minor'),
    ]
    return roads, road_profiles(roads, terrain)


def test_a_side_street_meets_the_main_road_on_its_surface() -> None:
    roads, profiles = side_street()
    west, east, side = profiles
    # the main road keeps its slope; the side street starts on the main road surface, then climbs on its own
    assert east.at(50) - west.at(50) == pytest.approx(10, abs=0.5)
    assert side.at(5) == pytest.approx(side.at(0), abs=0.05)
    assert side.at(60) == pytest.approx(206, abs=0.2)
    # beside the side street but on the main road, the ground follows the main road
    heights = RoadHeights(roads, profiles)
    z = heights.heights(np.array([4.0, 4.0]), np.array([6.0, 30.0]))
    assert z[0] == pytest.approx(east.at(4), abs=0.05)
    assert z[1] == pytest.approx(side.at(30), abs=0.05)


def test_a_side_street_of_the_same_class_meets_the_through_road_on_its_surface() -> None:
    terrain = tilted(0.1, 0.1)
    roads = [
        edge(1, 2, [(-100.0, 0.0), (0.0, 0.0)]),
        edge(2, 3, [(0.0, 0.0), (100.0, 0.0)]),
        edge(2, 4, [(0.0, 0.0), (0.0, 100.0)]),
    ]
    assert straight_ends(roads) == [1, 1, 0]
    side = road_profiles(roads, terrain)[2]
    assert side.at(4) == pytest.approx(side.at(0), abs=0.05)


def test_profiles_follow_the_slope_and_share_node_heights() -> None:
    terrain = tilted(0.05)
    a = edge(1, 2, [(-100.0, 0.0), (0.0, 0.0)])
    b = edge(2, 3, [(0.0, 0.0), (0.0, 100.0)])
    natural = natural_profiles([a, b], terrain)
    nodes = node_heights([a, b], natural)
    assert nodes[2] == pytest.approx(200, abs=0.1)
    pa, pb = road_profiles([a, b], terrain)
    assert pa.at(0) == pytest.approx(nodes[1])
    assert pa.at(100) == pytest.approx(nodes[2])
    assert pb.at(0) == pytest.approx(nodes[2])  # both edges meet at the same height
    assert pa.at(50) == pytest.approx(197.5, abs=0.3)


def test_bridges_are_straight_between_their_ends() -> None:
    # a river valley 6 m deep under the bridge
    n = 21
    xs = -400 + np.arange(n) * 40.0
    z = [((200 - (6 if abs(x) < 50 else 0)) * 10) for _y in xs for x in xs]
    terrain = TerrainGrid(-400, -400, n, n, 40, z)
    left = edge(1, 2, [(-200.0, 0.0), (-80.0, 0.0)])
    deck = edge(2, 3, [(-80.0, 0.0), (80.0, 0.0)], frozenset({'bridge'}))
    right = edge(3, 4, [(80.0, 0.0), (200.0, 0.0)])
    profiles = road_profiles([left, deck, right], terrain)
    mid = profiles[1].at(80)
    assert mid == pytest.approx((profiles[1].at(0) + profiles[1].at(160)) / 2)
    assert mid > 198  # not down in the valley
    tunnel = edge(5, 6, [(0.0, -100.0), (0.0, 100.0)], frozenset({'tunnel'}))
    assert 5 not in node_heights([tunnel], natural_profiles([tunnel], terrain))


def test_tunnels_run_straight_under_the_hill_between_their_mouths() -> None:
    # a hill 60 m high over the middle of a tunnel in two edges, with an open road at each end
    n = 21
    xs = -400 + np.arange(n) * 40.0
    z = [round((200 + max(0.0, 60 - abs(x) * 0.5)) * 10) for _y in xs for x in xs]
    terrain = TerrainGrid(-400, -400, n, n, 40, z)
    roads = [
        edge(1, 2, [(-300.0, 0.0), (-150.0, 0.0)]),
        edge(2, 3, [(-150.0, 0.0), (50.0, 0.0)], frozenset({'tunnel'})),
        edge(3, 4, [(50.0, 0.0), (150.0, 0.0)], frozenset({'tunnel'})),
        edge(4, 5, [(150.0, 0.0), (300.0, 0.0)]),
    ]
    profiles = road_profiles(roads, terrain)
    start, end = profiles[1].z[0], profiles[2].z[-1]
    # a steady grade from mouth to mouth, through the node inside the hill
    assert profiles[1].z[-1] == pytest.approx(start + (end - start) * 200 / 300)
    assert profiles[1].at(100) == pytest.approx((profiles[1].z[0] + profiles[1].z[-1]) / 2)
    assert max(profiles[1].z.max(), profiles[2].z.max()) < 210


def test_tunnel_nodes_out_of_reach_of_a_mouth_keep_their_natural_height() -> None:
    lone = edge(7, 8, [(0.0, 0.0), (100.0, 0.0)], frozenset({'tunnel'}))
    profile = Profile(np.array([0.0, 100.0]), np.array([120.0, 140.0]))
    assert tunnel_node_heights([lone], [profile], {}) == {7: 120.0, 8: 140.0}
    assert tunnel_node_heights([lone], [profile], {7: 100.0, 8: 110.0}) == {}


def test_carriageway_merges_edges_and_skips_bridges_and_tunnels() -> None:
    a = edge(1, 2, [(0.0, 0.0), (50.0, 0.0)])
    b = edge(2, 3, [(50.0, 0.0), (50.0, 50.0)])
    over = edge(4, 5, [(0.0, 30.0), (40.0, 30.0)], frozenset({'bridge'}))
    surface = carriageway([a, b, over])
    assert isinstance(surface, Polygon)
    assert surface.contains(Polygon([(49, -2), (51, -2), (51, 2), (49, 2)]))  # the junction is filled
    assert not surface.intersects(Polygon([(10, 29), (20, 29), (20, 31), (10, 31)]))


def test_shaped_ground_flattens_the_road_corridor_and_blends_back() -> None:
    terrain = tilted(0.0, 0.2)  # steep cross slope: 20 %
    road = edge(1, 2, [(-300.0, 0.0), (300.0, 0.0)], width=8.0)
    profiles = road_profiles([road], terrain)
    surface = carriageway([road])
    heights = RoadHeights([road], profiles)
    ys = np.array([0.0, 3.9, 4 + SIDEWALK, 4 + SIDEWALK + BANK / 2, 30.0])
    xs = np.zeros_like(ys)
    natural = terrain.heights(xs, ys)
    shaped = shaped_ground(xs, ys, natural, surface, heights)
    road_z = profiles[0].at(300)
    assert shaped[0] == pytest.approx(road_z, abs=0.05)
    assert shaped[1] == pytest.approx(road_z, abs=0.05)  # flat across the carriageway
    assert shaped[2] == pytest.approx(road_z, abs=0.05)  # and the sidewalk
    assert road_z < shaped[3] < natural[3]  # bank
    assert shaped[4] == pytest.approx(natural[4])  # untouched farther away
    assert list(smoothstep(np.array([-1.0, 0.5, 2.0]))) == [0.0, 0.5, 1.0]


def test_road_pieces_follow_the_ground_triangles() -> None:
    surface = Polygon([(2, 2), (18, 2), (18, 6), (2, 6)])
    pieces = road_pieces(surface, 0.0, 0.0, 3, 10.0)
    assert sum(p.area for p in pieces) == pytest.approx(surface.area)
    for p in pieces:
        # every piece lies in one cell, on one side of the cell diagonal
        minx, miny, maxx, maxy = p.bounds
        cell_x, cell_y = minx // 10 * 10, miny // 10 * 10
        assert maxx <= cell_x + 10 + 1e-9 and maxy <= cell_y + 10 + 1e-9
        sides = {np.sign(round((x - cell_x) - (y - cell_y), 9)) for x, y in p.exterior.coords}
        assert not ({1.0, -1.0} <= sides)
    assert road_pieces(MultiPolygon(), 0.0, 0.0, 3, 10.0) == []


def test_clip_building_removes_the_part_on_the_carriageway() -> None:
    road = carriageway([edge(1, 2, [(-50.0, 0.0), (50.0, 0.0)], width=8.0)])  # y in [-4, 4]
    zone = keep_out_zone(road, BUILDING_CLEARANCE)
    overlapping = [(0.0, 2.0), (10.0, 2.0), (10.0, 12.0), (0.0, 12.0)]
    (part,) = clip_building(overlapping, zone)
    assert min(y for _, y in part) == pytest.approx(4 + BUILDING_CLEARANCE, abs=0.05)
    assert Polygon(part).exterior.is_ccw
    away = [(0.0, 20.0), (10.0, 20.0), (10.0, 30.0), (0.0, 30.0)]
    assert clip_building(away, zone) == [away]
    sliver = [(0.0, 3.0), (10.0, 3.0), (10.0, 5.0), (0.0, 5.0)]  # what is left is under 12 m2
    assert clip_building(sliver, zone) == []
    bowtie = [(20.0, 2.0), (40.0, 22.0), (40.0, 2.0), (20.0, 22.0)]  # invalid ring on the road: repaired
    assert sum(Polygon(p).area for p in clip_building(bowtie, zone)) > 0


def test_a_canopy_over_a_tram_stop_is_no_building_but_a_house_beside_it_is() -> None:
    # Grand'place (#348): one BD TOPO "building" 94 x 24 m roofs both platforms and the tracks between them
    tracks = LineString([(-60.0, 0.0), (60.0, 0.0)]).buffer(2.0)
    platforms = [Polygon([(-50.0, y), (50.0, y), (50.0, y + 4.5), (-50.0, y + 4.5)]) for y in (2.5, -7.0)]
    area = keep_out_zone(MultiPolygon([tracks, *platforms]).buffer(0), 0.0)
    canopy = [(-47.0, -10.0), (47.0, -10.0), (47.0, 14.0), (-47.0, 14.0)]
    assert over_tram_stop(canopy, area)
    shelter = [(0.0, 3.0), (4.0, 3.0), (4.0, 6.0), (0.0, 6.0)]
    assert over_tram_stop(shelter, area)
    house = [(0.0, 5.0), (20.0, 5.0), (20.0, 30.0), (0.0, 30.0)]  # its front over the back of a platform
    assert not over_tram_stop(house, area)
    away = [(0.0, 50.0), (20.0, 50.0), (20.0, 70.0), (0.0, 70.0)]
    assert not over_tram_stop(away, area)


def test_trees_are_seeded_in_parks_and_kept_off_roads_and_buildings() -> None:
    park = [0.0, 0.0, 100.0, 0.0, 100.0, 100.0, 0.0, 100.0]
    trees = seeded_trees({'park': [park], 'forest': [[0.0, 0.0, 1.0, 1.0]]}, seed=5)
    assert len(trees) == round(100 * 100 * TREE_DENSITY['park'])
    assert all(0 <= x <= 100 and 0 <= y <= 100 for x, y in trees)
    assert seeded_trees({'park': [park]}, seed=5) == trees  # deterministic
    road = carriageway([edge(1, 2, [(-50.0, 50.0), (150.0, 50.0)], width=8.0)])
    house = Polygon([(10, 10), (30, 10), (30, 30), (10, 30)])
    kept = clear_trees(trees, keep_out_zone(road, TREE_CLEARANCE), [house])
    assert 0 < len(kept) < len(trees)
    assert all(abs(y - 50) > 4 + TREE_CLEARANCE - 1e-6 for _, y in kept)
    assert not any(house.contains(Point(x, y)) for x, y in kept)
    assert clear_trees([], road, []) == []


def cross_junction() -> list[RoadEdge]:
    """Four 8 m roads meeting at node 0 (origin): west, east, south (primary) and north (service)."""
    return [
        edge(1, 0, [(-100.0, 0.0), (0.0, 0.0)], width=8.0),
        edge(0, 2, [(0.0, 0.0), (100.0, 0.0)], width=8.0),
        RoadEdge(3, 0, 8.0, frozenset(), [(0.0, -100.0), (0.0, 0.0)], 'primary'),
        RoadEdge(0, 4, 4.0, frozenset(), [(0.0, 0.0), (0.0, 100.0)], 'service'),
    ]


def test_sidewalks_and_kerbs_follow_streets_with_sidewalks() -> None:
    edges = cross_junction()
    surface = carriageway(edges)
    walks = sidewalk_zone(edges, surface)
    assert not walks.intersects(surface.buffer(-0.01))
    assert walks.contains(Point(-50, 5.5))  # beside the west road
    assert not walks.contains(Point(3.5, 60))  # the service road has none
    kerbs = kerb_lines(surface, walks)
    assert kerbs and all(len(k) >= 2 for k in kerbs)
    assert sum(LineString(k).length for k in kerbs) > 300


def test_junction_radii_and_trimmed_lines() -> None:
    edges = cross_junction()
    radii = junction_radii(edges)
    assert radii == {0: 5.0}
    west = trimmed(edges[0], radii)
    assert west is not None and west.length == pytest.approx(95.0)
    assert trimmed(edge(0, 0, [(0.0, 0.0), (6.0, 0.0)]), radii) is None


def test_centre_lines_skip_one_way_narrow_and_service_roads() -> None:
    edges = [
        *cross_junction(),
        edge(5, 6, [(0.0, 200.0), (100.0, 200.0)], frozenset({'oneway'})),
        edge(7, 8, [(0.0, 300.0), (100.0, 300.0)], width=4.0),
        edge(9, 10, [(0.0, 400.0), (100.0, 400.0)], frozenset({'tunnel'})),
        edge(11, 12, [(0.0, 500.0), (100.0, 500.0)], frozenset({'built_up'})),
    ]
    edges[:4] = [RoadEdge(e.a, e.b, e.width, e.flags | {'built_up'}, e.coords, e.cls) for e in edges[:4]]
    lines = centre_lines(edges, junction_radii(edges))
    # west, east and south (primary) of the junction, and the street in town; the country road without the
    # built_up flag gets its centre line from lane_lines
    assert len(lines) == 4
    assert [round(LineString(line).length) for line in lines] == [95, 95, 95, 100]


def test_crossings_stand_where_osm_maps_them_square_to_the_road() -> None:
    roads = cross_junction()
    # a mapped crossing 40 m east of the junction, 1 m off the centre line of the 8 m road
    stripes = crossings(roads, junction_radii(roads), [(40.0, 1.0)], set())
    assert len(stripes) == 7  # 0.5 m stripes every metre across the 7 m painted width
    for s in stripes:
        poly = Polygon(s)
        assert poly.area == pytest.approx(STRIPE * CROSSING_DEPTH)
        assert poly.centroid.x == pytest.approx(40.0)
    # an unmapped junction without lights has none; nor a point far from any road
    assert crossings(roads, junction_radii(roads), [(40.0, 30.0)], set()) == []


def test_signalised_junctions_without_a_mapped_crossing_get_them_on_their_approaches() -> None:
    roads = cross_junction()
    radii = junction_radii(roads)
    stripes = crossings(roads, radii, [], {0})
    # west, east and south approaches (8 m: 7 stripes each), not the service road
    assert len(stripes) == 21
    assert all(abs(Polygon(s).centroid.x) < 10 and abs(Polygon(s).centroid.y) < 10 for s in stripes)
    # a mapped crossing near the junction stands for its crossings
    assert len(crossings(roads, radii, [(20.0, 0.0)], {0})) == 7


def test_lintels_keep_the_part_of_a_tall_building_over_a_passage() -> None:
    passage = RoadEdge(1, 2, 4.0, frozenset({'passage'}), [(0.0, -20.0), (0.0, 20.0)])
    street = RoadEdge(2, 3, 6.0, frozenset(), [(0.0, 20.0), (0.0, 60.0)])
    zone = passage_zone([passage, street])
    block = [(-10.0, -5.0), (10.0, -5.0), (10.0, 5.0), (-10.0, 5.0)]
    parts = lintels(block, zone, PASSAGE_CLEARANCE + 10)
    assert len(parts) == 1
    assert Polygon(parts[0]).area == pytest.approx((4.0 + 2 * BUILDING_CLEARANCE) * 10, rel=0.02)
    assert Polygon(parts[0]).exterior.is_ccw
    # too low to span the passage, or away from it
    assert lintels(block, zone, PASSAGE_CLEARANCE) == []
    assert lintels([(x + 50, y) for x, y in block], zone, 20) == []


def test_tunnel_portals_stand_where_a_tunnel_meets_an_open_road() -> None:
    road = RoadEdge(1, 2, 6.0, frozenset(), [(-50.0, 0.0), (0.0, 0.0)])
    tunnel = RoadEdge(2, 3, 7.0, frozenset({'tunnel'}), [(0.0, 0.0), (0.0, 100.0)])
    blind = RoadEdge(4, 5, 7.0, frozenset({'tunnel'}), [(300.0, 0.0), (300.0, 100.0)])
    portals = tunnel_portals([road, tunnel, blind])
    assert portals == [(0.0, 0.0, pytest.approx(np.pi / 2), 7.0)]
    out = RoadEdge(3, 6, 6.0, frozenset(), [(0.0, 100.0), (0.0, 150.0)])
    ends = tunnel_portals([road, tunnel, out])
    assert [round(h, 3) for _, _, h, _ in ends] == [round(np.pi / 2, 3), round(-np.pi / 2, 3)]


def test_no_portal_on_the_carriageway_of_the_road_the_tunnel_passes_under() -> None:
    # a short underpass (Venon slip road, #219): its mouths are within the expressway it passes under
    ramp_in = RoadEdge(1, 2, 4.0, frozenset(), [(-50.0, -4.0), (0.0, -4.0)])
    tunnel = RoadEdge(2, 3, 4.0, frozenset({'tunnel'}), [(0.0, -4.0), (0.0, 4.0)])
    ramp_out = RoadEdge(3, 4, 4.0, frozenset(), [(0.0, 4.0), (50.0, 4.0)])
    expressway = RoadEdge(5, 6, 10.0, frozenset(), [(-100.0, 0.0), (100.0, 0.0)])
    assert tunnel_portals([ramp_in, tunnel, ramp_out, expressway]) == []
    narrow = RoadEdge(5, 6, 2.0, frozenset(), [(-100.0, 0.0), (100.0, 0.0)])
    assert len(tunnel_portals([ramp_in, tunnel, ramp_out, narrow])) == 2


def test_triangle_gradients_follow_the_grid_triangles() -> None:
    # z = 0.1 x + 0.3 y on a 3 x 3 grid with 10 m cells: every triangle has the same slope
    xs, ys = np.meshgrid(np.arange(3) * 10.0, np.arange(3) * 10.0)
    ground = (0.1 * xs + 0.3 * ys).ravel()
    gx, gy = triangle_gradients(ground, 3, 10.0)
    assert len(gx) == 8
    assert gx == pytest.approx([0.1] * 8)
    assert gy == pytest.approx([0.3] * 8)


def test_flat_vertices_are_the_corners_of_the_triangles_touching_the_zone() -> None:
    # a small square in the first triangle (south-east half) of the south-west cell of a 3 x 3 grid
    zone = Polygon([(6, 1), (8, 1), (8, 3), (6, 3)])
    flat = flat_vertices(zone, 0.0, 0.0, 3, 10.0).reshape(3, 3)
    assert flat.tolist() == [[True, True, False], [False, True, False], [False, False, False]]
    # a zone in the next tile to the west still flags the shared column of vertices
    west = flat_vertices(Polygon([(-4, 1), (-2, 1), (-2, 3), (-4, 3)]), 0.0, 0.0, 3, 10.0).reshape(3, 3)
    assert west[:, 0].tolist() == [True, True, False]
    assert not west[:, 1:].any()


def mountain_road() -> tuple[FloatArray, FloatArray, FloatArray, Polygon | MultiPolygon, RoadHeights]:
    """A 6 m road along y = 2 across a 50 % slope, on a 100 m tile with a 10 m grid: the triangles of the
    row between y = 0 and y = 10 have their centre on the road."""
    terrain = tilted(0.0, 0.5)
    road = edge(1, 2, [(-300.0, 2.0), (300.0, 2.0)])
    heights = RoadHeights([road], road_profiles([road], terrain))
    gx, gy = np.meshgrid(-50 + np.arange(11) * 10.0, -50 + np.arange(11) * 10.0)
    xs: FloatArray = gx.ravel().astype(np.float64)
    ys: FloatArray = gy.ravel().astype(np.float64)
    return xs, ys, terrain.heights(xs, ys), carriageway([road]), heights


def test_flat_vertices_make_the_road_triangles_flat_across_the_road() -> None:
    xs, ys, natural, surface, heights = mountain_road()
    nowhere = Point(1000, 1000).buffer(1)
    tilted_ground = shaped_ground(xs, ys, natural, surface, heights)
    before = [
        c for _, _, c in road_cross_slopes(tilted_ground, -50, -50, 11, 10.0, surface, heights, nowhere)
    ]
    flat = flat_vertices(surface, -50.0, -50.0, 11, 10.0)
    ground = shaped_ground(xs, ys, natural, surface, heights, flat)
    after = road_cross_slopes(ground, -50, -50, 11, 10.0, surface, heights, nowhere)
    assert max(before) > 0.07  # the vertices 5 m from the road were on their way back to the slope
    assert len(after) == len(before) == 10  # one row of ten triangles centred on the road
    assert max(c for _, _, c in after) == pytest.approx(0.0, abs=1e-9)
    assert all(abs(y) < 5 for _, y, _ in after)


def test_cross_slopes_skip_the_junctions() -> None:
    xs, ys, natural, surface, heights = mountain_road()
    ground = shaped_ground(xs, ys, natural, surface, heights)
    junction = Point(0, 0).buffer(15)
    slopes = road_cross_slopes(ground, -50, -50, 11, 10.0, surface, heights, junction)
    assert len(slopes) < 10
    assert all(abs(x) > 10 for x, _, _ in slopes)


def test_rings_of_keeps_small_pieces_and_drops_flattened_ones() -> None:
    small = Polygon([(10.0, 10.0), (11.0, 10.0), (10.0, 10.6)])  # 0.3 m², kept (#92)
    flat = Polygon([(20.0, 20.0), (20.04, 20.0), (20.0, 23.0)])  # 0.06 m², flattened by the decimetres
    holed = Polygon(
        [(0.0, 0.0), (4.0, 0.0), (4.0, 4.0), (0.0, 4.0)], [[(1.0, 1.0), (1.02, 1.0), (1.0, 1.02)]]
    )
    assert rings_of(MultiPolygon([small, flat]), 0.0, 0.0) == [[[100, 100, 110, 100, 100, 106]]]
    assert rings_of(holed, 0.0, 0.0) == [[[0, 0, 40, 0, 40, 40, 0, 40]]]


def hairpin_line() -> LineString:
    """Up 100 m east, a half turn of 8 m radius, back 100 m west."""
    arc = [(100 + 8 * np.sin(a), 8 - 8 * np.cos(a)) for a in np.linspace(0, np.pi, 13)]
    return LineString([(0, 0), *arc, (0, 16)])


def test_turn_samples_find_the_hairpin_only() -> None:
    line = hairpin_line()
    s = np.arange(0.0, line.length, 5.0)
    turns = turn_samples(line, s)
    x, _ = coordinates(interpolate(line, s[turns]))
    assert turns.any() and (x > 85).all()
    assert not turn_samples(LineString([(0, 0), (200, 0)]), np.arange(0.0, 200, 5.0)).any()
    assert not turn_samples(LineString([(0, 0), (20, 0)]), np.arange(0.0, 20, 5.0)).any()


def test_level_hairpins_holds_the_bend_level_and_keeps_the_ends() -> None:
    line = hairpin_line()
    s = np.arange(0.0, line.length + 0.1, 5.0)
    s[-1] = line.length
    p = Profile(s, 0.1 * s)  # climbing at 10 %
    level = level_hairpins(p, turn_samples(line, s))
    turns = turn_samples(line, s)
    assert np.ptp(level.z[turns]) == pytest.approx(0.0)
    assert level.z[0] == p.z[0] and level.z[-1] == p.z[-1]
    assert np.all(np.diff(level.z) >= -1e-9)  # still climbing, never down
    assert level_hairpins(p, np.zeros(len(s), dtype=bool)) is p


def test_limit_grade_smooths_steep_stretches_and_keeps_the_ends() -> None:
    s = np.arange(0.0, 101.0, 5.0)
    z = np.where(s < 50, 0.0, 10.0)  # a 10 m step in the middle of a flat road
    limited = limit_grade(Profile(s, z), 0.15)
    assert limited.z[0] == 0.0 and limited.z[-1] == 10.0
    assert np.all(np.abs(np.diff(limited.z)) <= 0.15 * 5.0 + 1e-9)
    gentle = Profile(s, 0.05 * s)
    assert np.allclose(limit_grade(gentle, 0.15).z, gentle.z)


def test_limit_grade_allows_the_mean_grade_of_a_steep_edge() -> None:
    s = np.arange(0.0, 21.0, 5.0)
    limited = limit_grade(Profile(s, np.array([0.0, 0.0, 0.0, 0.0, 6.0])), 0.15)
    assert limited.z[0] == 0.0 and limited.z[-1] == 6.0
    assert np.all(np.abs(np.diff(limited.z)) <= 0.3 * 5.0 + 1e-9)


def test_lane_lines_split_the_lanes_going_the_same_way() -> None:
    one_way = edge(1, 2, [(0.0, 0.0), (100.0, 0.0)], frozenset({'oneway', 'expressway'}), width=9.75)
    town = edge(3, 4, [(0.0, 50.0), (100.0, 50.0)], frozenset({'built_up'}), width=13.0)
    narrow = edge(5, 6, [(0.0, 90.0), (100.0, 90.0)], frozenset({'built_up'}), width=6.5)
    country = edge(7, 8, [(0.0, 130.0), (100.0, 130.0)], width=6.5)
    lines = lane_lines([one_way, town, narrow, country], {})
    rural = sorted(round(pts[0][1], 2) for kind, _, pts, _ in lines if kind == LineKind.RURAL_DASH)
    # three lanes of 3.25 m: two lines; four lanes both ways: one line on each side of the centre line (drawn
    # by centre_lines in town); a country road: its centre line
    assert rural == [-1.62, 1.62, 130.0]
    assert sorted(round(pts[0][1], 2) for kind, _, pts, _ in lines if kind == LineKind.TOWN_DASH) == [
        46.75,
        53.25,
    ]
    assert all(level == 0 for _, level, *_ in lines)


def test_lane_lines_draw_the_centre_line_in_the_tunnels() -> None:
    bore = edge(1, 2, [(0.0, 0.0), (100.0, 0.0)], frozenset({'tunnel', 'built_up'}), width=6.5)
    [(kind, level, pts, _)] = lane_lines([bore], {})
    assert (kind, level, pts[0][1]) == (LineKind.TOWN_DASH, 2, 0.0)


def test_the_centre_line_of_a_town_bridge_is_on_its_deck() -> None:
    """Without a level, it was painted on the ground under the bridge (#221)."""
    bridge = edge(1, 2, [(0.0, 0.0), (100.0, 0.0)], frozenset({'bridge', 'built_up'}), width=6.5)
    assert centre_lines([bridge], {}) == []
    [(kind, level, pts, _)] = lane_lines([bridge], {})
    assert (kind, level, pts[0][1]) == (LineKind.TOWN_DASH, LEVELS['bridge'], 0.0)


def test_expressway_edge_lines_dash_along_the_shoulder_and_run_on_by_the_reserve() -> None:
    carriageway = edge(1, 2, [(0.0, 0.0), (100.0, 0.0)], frozenset({'oneway', 'expressway'}), width=6.5)
    reversed_one = edge(
        3, 4, [(0.0, 20.0), (100.0, 20.0)], frozenset({'oneway_reverse', 'expressway'}), width=6.5
    )
    street = edge(5, 6, [(0.0, 40.0), (100.0, 40.0)], frozenset({'oneway'}), width=6.5)
    link = edge(7, 8, [(0.0, 60.0), (100.0, 60.0)], frozenset({'oneway', 'expressway', 'link'}), width=3.5)
    lines = {
        (kind, round(pts[0][1], 2))
        for kind, _, pts, _ in edge_lines([carriageway, reversed_one, street, link], {})
    }
    assert lines == {
        (LineKind.SHOULDER_DASH, -2.95),
        (LineKind.CONTINUOUS, 2.95),
        (LineKind.SHOULDER_DASH, 22.95),
        (LineKind.CONTINUOUS, 17.05),
        (LineKind.LINK_DASH, 58.55),
        (LineKind.CONTINUOUS, 61.45),
    }


def test_expressways_have_hard_shoulders_and_no_sidewalk_or_crossing() -> None:
    carriageway_east = RoadEdge(
        1, 2, 7.0, frozenset({'oneway', 'expressway'}), [(-100.0, 0.0), (100.0, 0.0)], 'primary'
    )
    surface = carriageway([carriageway_east])
    # the shoulder on the right of the traffic going east (south of the line), none on the left
    assert surface.contains(Point(0.0, -(3.5 + SHOULDER - 0.1)))
    assert not surface.contains(Point(0.0, 3.6))
    assert sidewalk_zone([carriageway_east], surface).is_empty
    assert crossings([carriageway_east], {1: 5.0, 2: 5.0}, [(0.0, 0.0)], {1, 2}) == []


def test_expressway_barriers_stand_in_the_reserve_and_beyond_the_shoulder() -> None:
    east = RoadEdge(1, 2, 7.0, frozenset({'oneway', 'expressway'}), [(0.0, 0.0), (100.0, 0.0)], 'primary')
    link = RoadEdge(3, 4, 4.0, frozenset({'oneway', 'expressway', 'link'}), [(0.0, 50.0), (100.0, 50.0)])
    street = RoadEdge(5, 6, 7.0, frozenset({'oneway'}), [(0.0, 90.0), (100.0, 90.0)])
    found = {(kind, round(pts[0][1], 2)) for kind, _, pts in barriers([east, link, street], {})}
    assert found == {
        (BarrierKind.STEEL, -(3.5 + SHOULDER + 0.5)),
        (BarrierKind.CONCRETE, 4.1),
        (BarrierKind.STEEL, 47.5),
        (BarrierKind.STEEL, 52.5),
    }


def test_expressway_barriers_stop_where_a_slip_road_leaves() -> None:
    east = RoadEdge(1, 2, 7.0, frozenset({'oneway', 'expressway'}), [(0.0, 0.0), (200.0, 0.0)], 'primary')
    # an exit leaving on the right of the traffic going east, through the rail beyond the hard shoulder
    exit_ = RoadEdge(
        3, 4, 4.0, frozenset({'oneway', 'expressway', 'link'}), [(100.0, -3.0), (160.0, -30.0)], 'primary'
    )
    rails = [pts for kind, _, pts in barriers([east, exit_], {}) if kind == BarrierKind.STEEL]
    outer = [pts for pts in rails if abs(pts[0][1] + (3.5 + SHOULDER + 0.5)) < 0.01]
    # the outer rail of the expressway is cut where the exit crosses it, in two parts
    assert len(outer) == 2
    assert max(x for x, _ in outer[0]) < 104
    assert min(x for x, _ in outer[1]) > 105
    # the rails of the exit start once clear of the expressway
    exit_rails = [pts for pts in rails if pts not in outer]
    assert exit_rails
    for pts in exit_rails:
        assert all(y < -3.5 - SHOULDER + 0.01 or x > 100 for x, y in pts)


def test_expressway_decks_carry_the_hard_shoulder() -> None:
    east = RoadEdge(1, 2, 7.0, frozenset({'oneway', 'expressway', 'bridge'}), [(0.0, 0.0), (100.0, 0.0)])
    street = RoadEdge(3, 4, 7.0, frozenset({'bridge'}), [(0.0, 50.0), (100.0, 50.0)])
    line, half = deck_line(east)
    # the shoulder lies on the right of the traffic going east: the deck centre moves south
    assert half == (7.0 + SHOULDER) / 2 + DECK_BARRIER_ROOM
    assert line.coords[0][1] == -SHOULDER / 2
    assert deck_line(street)[1] == 3.5


def test_expressway_decks_carry_their_barriers_and_markings() -> None:
    deck = RoadEdge(1, 2, 7.0, frozenset({'oneway', 'expressway', 'bridge'}), [(0.0, 0.0), (100.0, 0.0)])
    walls = barriers([deck], {})
    # the same barriers as on the ground, on the deck level, in front of the parapet
    assert {(kind, level) for kind, level, _ in walls} == {
        (BarrierKind.STEEL, LEVELS['bridge']),
        (BarrierKind.CONCRETE, LEVELS['bridge']),
    }
    _, half = deck_line(deck)
    assert all(abs(pts[0][1] + SHOULDER / 2) < half for _, _, pts in walls)
    assert {level for _, level, *_ in lane_lines([deck], {})} == {LEVELS['bridge']}
    assert {level for _, level, *_ in edge_lines([deck], {})} == {LEVELS['bridge']}


def test_link_markings_stop_at_the_main_carriageway() -> None:
    east = RoadEdge(1, 2, 7.0, frozenset({'oneway', 'expressway'}), [(0.0, 0.0), (200.0, 0.0)], 'primary')
    # an entry joining from the right of the traffic going east, over the hard shoulder and the lanes
    entry = RoadEdge(
        3, 4, 7.0, frozenset({'oneway', 'expressway', 'link'}), [(40.0, -30.0), (100.0, -1.0)], 'primary'
    )
    lines = edge_lines([east, entry], {})
    main = [pts for _, _, pts, _ in lines if all(abs(y) < 4 for _, y in pts) and len(pts) == 2]
    # the lines of the expressway go on whole
    assert any(pts[0][0] == 0.0 and pts[-1][0] == 200.0 for pts in main)
    # the link's lines end before they cross the carriageway and its hard shoulder
    link = [pts for _, _, pts, _ in lines if pts not in main]
    assert link
    for pts in link:
        assert all(y < -3.5 - SHOULDER + 0.01 for _, y in pts)


def wall_cover(walls: list[list[tuple[float, float]]], x0: float, x1: float) -> float:
    """Length of the stretch from x0 to x1 (along an eastward expressway) left without a wall."""
    covered = sorted((min(x for x, _ in pts), max(x for x, _ in pts)) for pts in walls)
    gap, reach = 0.0, x0
    for start, end in covered:
        if start > reach:
            gap += min(start, x1) - reach
        reach = max(reach, end)
    return gap + max(0.0, x1 - reach)


def test_the_reserve_wall_goes_on_where_a_slip_road_leaves() -> None:
    flags = frozenset({'oneway', 'expressway'})
    before = RoadEdge(1, 2, 7.0, flags, [(0.0, 0.0), (100.0, 0.0)], 'primary')
    after = RoadEdge(2, 3, 7.0, flags, [(100.0, 0.0), (200.0, 0.0)], 'primary')
    # an exit drawn on top of the carriageway at first, as OSM often does, then leaving on the right
    exit_ = RoadEdge(2, 4, 4.0, flags | {'link'}, [(100.0, 0.0), (150.0, -2.0), (200.0, -30.0)], 'primary')
    edges = [before, after, exit_]
    found = barriers(edges, junction_radii(edges))
    walls = [pts for kind, _, pts in found if kind == BarrierKind.CONCRETE]
    # the diverge is no junction with a street: no gap in the wall of the central reserve
    assert wall_cover(walls, 0.0, 200.0) < 0.01


def test_a_wide_entry_does_not_cut_the_reserve_wall() -> None:
    flags = frozenset({'oneway', 'expressway'})
    before = RoadEdge(1, 2, 6.5, flags, [(0.0, 0.0), (100.0, 0.0)], 'primary')
    after = RoadEdge(2, 3, 6.5, flags, [(100.0, 0.0), (200.0, 0.0)], 'primary')
    # an entry wider than the carriageway, drawn over it up to the merge: it reaches over the wall line
    entry = RoadEdge(4, 2, 8.4, flags | {'link'}, [(0.0, -30.0), (60.0, -1.0), (100.0, 0.0)], 'primary')
    edges = [before, after, entry]
    found = barriers(edges, junction_radii(edges))
    walls = [pts for kind, _, pts in found if kind == BarrierKind.CONCRETE]
    assert wall_cover(walls, 0.0, 200.0) < 0.01
    # the outer rail still stops where the entry joins
    rails = [pts for kind, _, pts in found if kind == BarrierKind.STEEL and abs(pts[0][1] + 6.25) < 0.01]
    assert wall_cover(rails, 0.0, 200.0) > 10


def test_barriers_stop_at_a_junction_with_a_street() -> None:
    flags = frozenset({'oneway', 'expressway'})
    before = RoadEdge(1, 2, 7.0, flags, [(0.0, 0.0), (100.0, 0.0)], 'primary')
    after = RoadEdge(2, 3, 7.0, flags, [(100.0, 0.0), (200.0, 0.0)], 'primary')
    street = RoadEdge(2, 4, 7.0, frozenset(), [(100.0, 0.0), (100.0, 100.0)], 'primary')
    edges = [before, after, street]
    walls = [pts for kind, _, pts in barriers(edges, junction_radii(edges)) if kind == BarrierKind.CONCRETE]
    assert wall_cover(walls, 0.0, 200.0) > 2 * junction_radii(edges)[2] - 0.01


def test_the_reserve_wall_goes_on_past_a_service_road_on_the_right() -> None:
    flags = frozenset({'oneway', 'expressway'})
    before = RoadEdge(1, 2, 7.0, flags, [(0.0, 0.0), (100.0, 0.0)], 'primary')
    after = RoadEdge(2, 3, 7.0, flags, [(100.0, 0.0), (200.0, 0.0)], 'primary')
    # a service road leaving beyond the hard shoulder, on the right of the traffic going east
    service = RoadEdge(2, 4, 4.0, frozenset(), [(100.0, 0.0), (120.0, -30.0)], 'service')
    edges = [before, after, service]
    found = barriers(edges, junction_radii(edges))
    walls = [pts for kind, _, pts in found if kind == BarrierKind.CONCRETE]
    assert wall_cover(walls, 0.0, 200.0) < 0.01
    rails = [pts for kind, _, pts in found if kind == BarrierKind.STEEL]
    assert wall_cover(rails, 0.0, 200.0) > 2 * junction_radii(edges)[2] - 0.01


def test_marking_lines_carry_their_dash_pattern_on_from_edge_to_edge() -> None:
    flags = frozenset({'oneway', 'expressway'})
    # one carriageway split by OSM into three ways in a row, the last one on a bridge
    first = RoadEdge(1, 2, 7.0, flags, [(0.0, 0.0), (130.0, 0.0)], 'primary')
    second = RoadEdge(2, 3, 7.0, flags, [(130.0, 0.0), (200.0, 0.0)], 'primary')
    deck = RoadEdge(3, 4, 7.0, flags | {'bridge'}, [(200.0, 0.0), (260.0, 0.0)], 'primary')
    assert chain_starts([first, second, deck]) == [0.0, 130.0, 200.0]
    starts = {
        (round(pts[0][0]), level): start for _, level, pts, start in edge_lines([first, second, deck], {})
    }
    assert starts[(0, LEVELS['ground'])] == 0.0
    assert starts[(130, LEVELS['ground'])] == pytest.approx(130.0)
    assert starts[(200, LEVELS['bridge'])] == pytest.approx(200.0)
    assert sorted(round(start, 6) for *_, start in lane_lines([first, second], {})) == [0.0, 130.0]


def test_marking_lines_start_their_pattern_again_after_a_junction() -> None:
    flags = frozenset({'oneway', 'expressway'})
    before = RoadEdge(1, 2, 7.0, flags, [(0.0, 0.0), (100.0, 0.0)], 'primary')
    after = RoadEdge(2, 3, 7.0, flags, [(100.0, 0.0), (200.0, 0.0)], 'primary')
    exit_ = RoadEdge(2, 4, 4.0, flags | {'link'}, [(100.0, 0.0), (150.0, -30.0)], 'primary')
    # against the flow (a ring of one-way edges is cut somewhere too)
    back = RoadEdge(5, 6, 7.0, flags, [(0.0, 50.0), (100.0, 50.0)], 'primary')
    ahead = RoadEdge(7, 6, 7.0, flags, [(200.0, 50.0), (100.0, 50.0)], 'primary')
    assert chain_starts([before, after, exit_, back, ahead]) == [0.0, 0.0, 0.0, 0.0, 0.0]
    ring = [RoadEdge(k, (k + 1) % 3, 7.0, flags, [(0.0, 0.0), (10.0, 0.0)], 'primary') for k in range(3)]
    assert sorted(chain_starts(ring)) == [0.0, 10.0, 20.0]


def test_barriers_stop_before_the_tram_tracks() -> None:
    east = RoadEdge(1, 2, 7.0, frozenset({'oneway', 'expressway'}), [(0.0, 0.0), (200.0, 0.0)], 'primary')
    rail_line = -(3.5 + SHOULDER + 0.5)
    # a track bed drawn along the rail beyond the hard shoulder from x = 120 on (the beds of OSM touch the
    # carriageway, #307), and a track crossing the expressway at x = 50
    along = LineString([(120.0, rail_line), (200.0, rail_line)]).buffer(1.5)
    across = LineString([(50.0, -20.0), (50.0, 20.0)]).buffer(1.5)
    found = barriers([east], {}, along.union(across))
    rails = [pts for kind, _, pts in found if kind == BarrierKind.STEEL]
    walls = [pts for kind, _, pts in found if kind == BarrierKind.CONCRETE]
    # the rail stops where the track runs along it, and both barriers leave the crossing open
    assert wall_cover(rails, 120.0, 200.0) > 80.0 - 0.01
    assert wall_cover(rails, 48.5, 51.5) > 3.0 - 0.01
    assert wall_cover(walls, 48.5, 51.5) > 3.0 - 0.01
    assert wall_cover(walls, 60.0, 200.0) < 0.01


def test_sidewalks_stop_where_a_bridge_starts() -> None:
    street = RoadEdge(1, 2, 7.0, frozenset(), [(-100.0, 0.0), (0.0, 0.0)], 'secondary')
    deck = RoadEdge(2, 3, 7.0, frozenset({'bridge'}), [(0.0, 0.0), (100.0, 0.0)], 'secondary')
    # a road passing under the middle of the bridge keeps its sidewalks
    under = RoadEdge(4, 5, 7.0, frozenset(), [(50.0, -50.0), (50.0, 50.0)], 'secondary')
    edges = [street, deck, under]
    walks = sidewalk_zone(edges, carriageway(edges))
    # the round end of the street's sidewalks reached over the deck, across its carriageway (#311)
    for x in (3.6, 4.5, 5.5):
        for y in (-3.0, 0.0, 3.0):
            assert not walks.contains(Point(x, y))
    # beside the street, and beside the road under the bridge, the sidewalks stay
    assert walks.contains(Point(-10.0, 4.5))
    assert walks.contains(Point(-1.0, -4.5))
    assert walks.contains(Point(54.5, 0.0))
