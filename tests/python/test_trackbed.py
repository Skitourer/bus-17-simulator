"""Unit tests of the ground under the tram tracks (#153), on fictitious terrain and tracks only."""

import numpy as np
import pytest
from shapely import LineString, Polygon, union_all
from streets import Profile, RoadEdge, RoadHeights, TerrainGrid, road_profiles
from trackbed import (
    BED_WIDTH,
    BESIDE_GAP,
    BESIDE_STEP,
    POLE_OFFSET,
    POLE_ROOM,
    TILT_MAX,
    TRACK_GRADE_MAX,
    TRAM_NODE_OFFSET,
    bed_zone,
    bridge_edges,
    deck_ends,
    deck_profiles,
    end_decks,
    grid_height,
    limited_grades,
    poles_off_decks,
    raised_deck_ends,
    raised_roads,
    report_tilts,
    tied_to_roads,
    track_edges,
    track_ground,
    track_nodes,
    track_profiles,
    track_tilts,
)


def side_slope(slope_y: float) -> TerrainGrid:
    """200 m + slope_y * y on a 40 m grid covering [-400, 400]^2: a hillside across tracks running east."""
    n = 21
    xs = -400 + np.arange(n) * 40.0
    z = [round((200 + slope_y * y) * 10) for y in xs for _ in xs]
    return TerrainGrid(-400, -400, n, n, 40, z)


def record(a: int, b: int, level: int, coords: list[tuple[float, float]]) -> list[int]:
    """A tracks.json edge: nodes, oneway, level, then x, y in decimetres."""
    return [a, b, 1, level, *(round(v * 10) for p in coords for v in p)]


def tile_grid(ox: float, oy: float, n: int, step: float) -> tuple[np.ndarray, np.ndarray]:
    gx, gy = np.meshgrid(ox + np.arange(n) * step, oy + np.arange(n) * step)
    return gx.ravel().astype(np.float64), gy.ravel().astype(np.float64)


DOUBLE_TRACK = [
    record(0, 1, 0, [(-200, 0), (200, 0)]),
    record(2, 3, 0, [(200, 3.5), (-200, 3.5)]),
]


def road(coords: list[tuple[float, float]]) -> RoadEdge:
    return RoadEdge(10, 11, 6.0, frozenset(), coords, 'primary')


def test_track_edges_keep_the_ground_level_tracks_as_beds() -> None:
    edges = track_edges([*DOUBLE_TRACK, record(4, 5, 1, [(0, 50), (10, 50)])])
    assert len(edges) == 2
    assert edges[0].width == BED_WIDTH
    assert edges[0].coords[0] == (-200.0, 0.0)
    assert 'oneway' in edges[0].flags


def test_double_track_shares_one_height_on_a_hillside() -> None:
    terrain = side_slope(0.2)
    edges = track_edges(DOUBLE_TRACK)
    far = road([(-200, 300), (200, 300)])
    roads = RoadHeights([far], road_profiles([far], terrain))
    profiles = track_profiles(edges, terrain, roads, Polygon())
    # 3.5 m apart on a 20 % slope: 0.7 m apart naturally, the same height once shared
    middle = [p.at(p.s[-1] / 2) for p in profiles]
    assert abs(middle[0] - middle[1]) < 0.05


def test_track_takes_the_road_height_where_it_runs_on_a_road() -> None:
    p = Profile(np.array([0.0, 10, 20, 30, 40, 80]), np.zeros(6))
    on = np.array([False, True, True, False, False, False])
    road_z = np.array([0.0, 1.0, 1.0, 0.0, 0.0, 0.0])
    tied = tied_to_roads(p, on, road_z)
    assert tied.z[1] == 1.0 and tied.z[2] == 1.0
    assert 0 < tied.z[3] < 1  # eases back over TIE_LENGTH
    assert tied.z[-1] == 0.0  # beyond it, its own profile
    assert tied.z[0] > 0  # before the road too
    assert tied_to_roads(p, np.zeros(6, dtype=bool), road_z) is p


def test_track_profiles_tie_a_track_to_the_road_it_crosses() -> None:
    terrain = side_slope(0.1)
    crossing = road([(0, -200), (0, 200)])
    roads = RoadHeights([crossing], road_profiles([crossing], terrain))
    edges = track_edges([record(0, 1, 0, [(-200, 20), (200, 20)])])
    zone = LineString(crossing.coords).buffer(5.5)
    p = track_profiles(edges, terrain, roads, zone)[0]
    assert abs(p.at(200) - float(roads.heights(np.array([0.0]), np.array([20.0]))[0])) < 1e-6


def test_track_ground_is_flat_across_the_bed_and_keeps_the_roads() -> None:
    terrain = side_slope(0.2)
    edges = track_edges(DOUBLE_TRACK)
    far = road([(-200, 300), (200, 300)])
    roads = RoadHeights([far], road_profiles([far], terrain))
    profiles = track_profiles(edges, terrain, roads, Polygon())
    tracks = RoadHeights(edges, profiles)
    n, step, ox, oy = 21, 5.0, -50.0, -50.0
    xs, ys = tile_grid(ox, oy, n, step)
    natural = terrain.heights(xs, ys)
    keep = ys > 40  # say, a road there
    ground = track_ground(xs, ys, natural, bed_zone(edges), tracks, keep)
    assert np.array_equal(ground[keep], natural[keep])
    tilts = track_tilts(ground, ox, oy, n, step, [LineString(e.coords) for e in edges])
    assert tilts and max(t[2] for t in tilts) < 0.01
    before = track_tilts(natural, ox, oy, n, step, [LineString(e.coords) for e in edges])
    assert min(t[2] for t in before) > TILT_MAX
    assert track_ground(xs, ys, natural, Polygon(), tracks, keep) is natural


def test_grid_height_follows_the_two_triangles_of_a_cell() -> None:
    # one cell: corners sw 0, se 1, nw 2, ne 4
    ground = np.array([0.0, 1.0, 2.0, 4.0])
    assert grid_height(ground, 0, 0, 2, 5, 0, 0) == 0
    assert grid_height(ground, 0, 0, 2, 5, 5, 5) == 4
    assert grid_height(ground, 0, 0, 2, 5, 5, 0) == 1  # south-east of the diagonal
    assert grid_height(ground, 0, 0, 2, 5, 0, 5) == 2


def test_report_tilts_lists_the_worst_first() -> None:
    lines = report_tilts([(0, 0, 0.01), (1, 1, 0.2), (2, 2, 0.1)])
    assert lines[0].startswith('voies de tram : 2 points sur 3')
    assert '20%' in lines[1] and '10%' in lines[2]


def test_double_track_bridge_shares_one_deck_between_the_track_heights() -> None:
    records = [
        record(0, 1, 1, [(0, 0), (100, 0)]),
        record(3, 2, 1, [(100, 3.5), (0, 3.5)]),
        record(4, 5, 1, [(0, 50), (100, 50)]),
    ]
    bridges = bridge_edges(records)
    assert len(bridges.edges) == 2
    deck = bridges.edges[0]
    assert deck.level == 'bridge' and 'tram' in deck.flags
    assert deck.width == pytest.approx(3.5 + BED_WIDTH + 2 * POLE_ROOM)
    assert deck.coords[0] == pytest.approx((0, 1.75))
    assert deck.a == TRAM_NODE_OFFSET
    # the other track runs the other way: its node 3 is at the end of the deck, its node 2 at the start
    assert bridges.ends[3 + TRAM_NODE_OFFSET] == (0, False)
    assert bridges.ends[2 + TRAM_NODE_OFFSET] == (0, True)
    flat = [Profile(np.array([0.0, 50, 100]), np.zeros(3)) for _ in bridges.edges]
    decks = deck_profiles(bridges, flat, {0: 10.0, 2: 12.0, 1: 20.0, 3: 20.0})
    assert decks[0].z.tolist() == pytest.approx([11.0, 15.5, 20.0])
    assert decks[1].z.tolist() == [0.0, 0.0, 0.0]  # no track reaches its ends
    ends = deck_ends(bridges, decks)
    assert ends[0] == pytest.approx(11.0) and ends[3] == pytest.approx(20.0)


def test_track_profiles_meet_the_fixed_heights_of_the_deck_ends() -> None:
    terrain = side_slope(0.0)
    far = road([(-200, 300), (200, 300)])
    roads = RoadHeights([far], road_profiles([far], terrain))
    edges = track_edges([record(0, 1, 0, [(-200, 0), (0, 0)])])
    p = track_profiles(edges, terrain, roads, Polygon(), {1: 205.0})[0]
    assert p.z[-1] == pytest.approx(205.0)
    assert p.z[0] == pytest.approx(200.0)


def test_track_at_a_deck_end_is_not_tied_to_the_road_passing_under_the_deck() -> None:
    # #164: a quay road runs under the bridge, 6 m below the deck end where the track starts
    terrain = side_slope(0.0)
    quay = road([(0, -200), (0, 200)])
    roads = RoadHeights([quay], [Profile(np.array([0.0, 400.0]), np.array([200.0, 200.0]))])
    edges = track_edges([record(0, 1, 0, [(0, 20), (200, 20)])])
    zone = LineString(quay.coords).buffer(5.5)
    p = track_profiles(edges, terrain, roads, zone, {0: 206.0})[0]
    assert p.z[0] == pytest.approx(206.0)


def test_a_track_along_a_road_lies_at_its_height_unless_far_above_or_at_a_deck_end() -> None:
    # #166: the terrain raised a track 4 m over the road it runs along; much higher, it keeps a wall
    terrain = side_slope(0.0)
    street = road([(-200, 0), (200, 0)])
    edges = track_edges([record(0, 1, 0, [(-200, 8), (200, 8)])])
    zone = LineString(street.coords).buffer(3.0)
    beside = zone.buffer(BESIDE_GAP)

    def track_over(drop: float, fixed: dict[int, float] | None = None) -> Profile:
        flat_road = [Profile(np.array([0.0, 400.0]), np.array([200.0 - drop, 200.0 - drop]))]
        roads = RoadHeights([street], flat_road)
        return track_profiles(edges, terrain, roads, zone, fixed, beside)[0]

    assert track_over(4.0).at(200) == pytest.approx(196.0)
    assert track_over(BESIDE_STEP + 3).at(200) == pytest.approx(200.0)
    assert track_over(4.0, {0: 200.0}).z[0] == pytest.approx(200.0)


def test_both_tracks_of_a_double_track_follow_the_road_when_only_one_is_near_it() -> None:
    terrain = side_slope(0.0)
    street = road([(-200, -8), (200, -8)])
    zone = LineString(street.coords).buffer(3.0)
    beside = zone.buffer(6.0)  # the track at y = 0 is inside, the one at y = 3.5 is not
    roads = RoadHeights([street], [Profile(np.array([0.0, 400.0]), np.array([197.0, 197.0]))])
    profiles = track_profiles(track_edges(DOUBLE_TRACK), terrain, roads, zone, None, beside)
    assert [p.at(200) for p in profiles] == pytest.approx([197.0, 197.0])


def test_a_terrace_vertex_on_the_bed_near_the_track_height_takes_it() -> None:
    # #153: the edge of a terrace beside a track, a little off its height, tilted the bed across
    terrain = side_slope(0.0)
    edges = track_edges([record(0, 1, 0, [(-200, 0), (200, 0)])])
    far = road([(-200, 300), (200, 300)])
    roads = RoadHeights([far], road_profiles([far], terrain))
    tracks = RoadHeights(edges, track_profiles(edges, terrain, roads, Polygon()))
    xs, ys = tile_grid(-50.0, -50.0, 21, 5.0)
    raised = terrain.heights(xs, ys) + np.where(xs < 0, 0.3, 2.0)  # 0.3 m up to the west, 2 m to the east
    terrace = np.abs(ys) <= 5
    ground = track_ground(xs, ys, raised, bed_zone(edges), tracks, terrace, terrace)
    on_bed = np.abs(ys) < 1
    assert np.allclose(ground[on_bed & (xs < 0)], 200.0)
    assert np.allclose(ground[on_bed & (xs > 0)], 202.0)


def test_the_ground_hidden_under_a_terrace_beside_a_track_takes_the_track_height() -> None:
    # #153: a road held 2 m above the track by a wall; the ground under it, not driven on, tilted the bed
    terrain = side_slope(0.0)
    edges = track_edges([record(0, 1, 0, [(-200, 0), (200, 0)])])
    far = road([(-200, 300), (200, 300)])
    roads = RoadHeights([far], road_profiles([far], terrain))
    tracks = RoadHeights(edges, track_profiles(edges, terrain, roads, Polygon()))
    xs, ys = tile_grid(-50.0, -50.0, 21, 5.0)
    terrace = ys >= 5
    raised = terrain.heights(xs, ys) + np.where(terrace, 2.0, 0.0)
    driven = terrace & (xs > 0)  # to the east, a road on the ground shares the triangles
    ground = track_ground(xs, ys, raised, bed_zone(edges), tracks, terrace, terrace, driven)
    beside = ys == 5
    assert np.allclose(ground[beside & (xs < 0)], 200.0)
    assert np.allclose(ground[beside & (xs > 0)], 202.0)
    assert np.allclose(ground[ys == 10], 202.0)  # beyond the bed, the road keeps its ground


def test_a_double_track_between_two_roads_lies_between_their_heights() -> None:
    # #153: level with the lower road, it lay a step below the other one
    terrain = side_slope(0.0)
    south, north = road([(-200, -8), (200, -8)]), road([(-200, 11.5), (200, 11.5)])
    zone = union_all([LineString(e.coords).buffer(3.0) for e in (south, north)])
    beside = zone.buffer(6.0)  # each track is beside the nearer road only
    s = np.array([0.0, 400.0])
    roads = RoadHeights(
        [south, north], [Profile(s, np.array([199.7, 199.7])), Profile(s, np.array([200.3, 200.3]))]
    )
    profiles = track_profiles(track_edges(DOUBLE_TRACK), terrain, roads, zone, None, beside)
    assert [p.at(200) for p in profiles] == pytest.approx([200.0, 200.0])


def test_a_track_cut_in_two_is_eased_like_the_other_track() -> None:
    # #153: the node in the middle of a steep climb kept its height on one track only
    whole = track_edges([record(0, 1, 0, [(0, 0), (100, 0)])])
    cut = track_edges([record(3, 4, 0, [(60, 3.5), (100, 3.5)]), record(2, 3, 0, [(0, 3.5), (60, 3.5)])])
    s = np.arange(0.0, 101.0, 5.0)
    z = np.interp(s, [0, 50, 65, 100], [0, 0, 3, 3])  # 20 % over 15 m
    [eased] = limited_grades(whole, [Profile(s, z)], set())
    parts = [Profile(s[12:] - 60, z[12:]), Profile(s[:13], z[:13])]
    second, first = limited_grades(cut, parts, set())
    assert np.allclose(np.concatenate([first.z, second.z[1:]]), eased.z)
    assert np.max(np.diff(eased.z) / 5) <= TRACK_GRADE_MAX + 1e-9
    second, first = limited_grades(cut, parts, {3})  # a deck end keeps its height
    assert first.z[-1] == second.z[0] == z[12]


def test_a_track_tied_to_a_road_climbs_gently() -> None:
    # #153: a tie to a road crossed 3 m higher made a step along the track
    terrain = side_slope(0.0)
    crossing = road([(0, -200), (0, 200)])
    roads = RoadHeights([crossing], [Profile(np.array([0.0, 400.0]), np.array([203.0, 203.0]))])
    edges = track_edges([record(0, 1, 0, [(-200, 0), (200, 0)])])
    p = track_profiles(edges, terrain, roads, LineString(crossing.coords).buffer(3.0))[0]
    assert np.max(np.abs(np.diff(p.z) / np.diff(p.s))) <= TRACK_GRADE_MAX + 1e-9


def test_poles_off_decks_counts_the_bridge_poles_beyond_every_deck() -> None:
    [deck] = bridge_edges([record(0, 1, 1, [(0, 0), (100, 0)])]).edges
    poles = [
        [50.0, -POLE_OFFSET, 0.0, 1],  # beside the bed, on the deck
        [50.0, -6.0, 0.0, 1],  # beyond the deck: in the river
        [50.0, -6.0, 0.0, 0],  # a ground pole is not counted
    ]
    assert poles_off_decks(poles, [deck]) == 1


def test_a_bridge_track_split_in_two_shares_the_deck_of_the_other_track() -> None:
    # OSM splits one track of the bridge at a node no other track reaches, not the other (#317)
    records = [
        record(0, 1, 1, [(0, 0), (100, 0)]),
        record(3, 4, 1, [(100, 3.5), (60, 3.5)]),
        record(4, 2, 1, [(60, 3.5), (0, 3.5)]),
    ]
    bridges = bridge_edges(records)
    [deck] = bridges.edges
    assert deck.width == pytest.approx(3.5 + BED_WIDTH + 2 * POLE_ROOM)
    assert bridges.ends[2 + TRAM_NODE_OFFSET] == (0, True)
    assert bridges.ends[3 + TRAM_NODE_OFFSET] == (0, False)
    assert 4 + TRAM_NODE_OFFSET not in bridges.ends


def test_bridge_tracks_stay_apart_at_a_switch() -> None:
    # a third track leaves at node 1: the two pieces of the track meet there at a switch, not a split
    records = [
        record(0, 1, 1, [(0, 0), (50, 0)]),
        record(1, 2, 1, [(50, 0), (100, 0)]),
        record(1, 5, 0, [(50, 0), (100, 20)]),
    ]
    assert len(bridge_edges(records).edges) == 2


def bank_end(quay_z: float) -> tuple[list[float], list[float], float, float]:
    """A tram bridge ending at x = 0 on the flat 200 m bank, its track crossing a quay road at quay_z 15 m
    on; the street beside the abutment slopes down from the quay to the bank height at the deck end. Returns
    the track heights, the deck heights, the track height at the quay and the quay height there."""
    terrain = side_slope(0.0)
    records = [record(0, 1, 1, [(-100, 0), (0, 0)]), record(1, 2, 0, [(0, 0), (200, 0)])]
    bridges = bridge_edges(records)
    beds = track_edges(records)
    quay = road([(15, -200), (15, 200)])
    street = RoadEdge(20, 21, 6.0, frozenset(), [(-12, 0), (12, 0)], 'residential')
    roads = RoadHeights(
        [quay, street],
        [
            Profile(np.array([0.0, 400.0]), np.array([quay_z, quay_z])),
            Profile(np.array([0.0, 24.0]), np.array([200.0, quay_z])),
        ],
    )
    zone = union_all([LineString(e.coords).buffer(3.0) for e in (quay, street)])
    flat = [Profile(np.array([0.0, 100.0]), np.array([200.0, 200.0]))]
    nodes, untied = raised_deck_ends(
        beds, track_nodes(beds, terrain)[0], {1: 200.0, 2: 200.0}, bridges, roads, zone
    )
    decks = deck_profiles(bridges, flat, nodes)
    p = track_profiles(beds, terrain, roads, zone, deck_ends(bridges, decks), None, untied)[0]
    at_quay = float(roads.heights(np.array([15.0]), np.array([0.0]))[0])
    return p.z.tolist(), decks[0].z.tolist(), p.at(15.0), at_quay


def test_a_deck_end_on_a_bank_rises_to_the_quay_road_its_track_crosses() -> None:
    # Isere, line B: the deck end took the bank height, 3 m under the quay; the track held at 8 % passed 1.2 m
    # under the quay road, pulled down too by the street sloping down beside the abutment
    bed, deck, at_quay, quay = bank_end(203.0)
    assert 203.0 - TRACK_GRADE_MAX * 15 <= deck[-1] < 203.0
    assert bed[0] == pytest.approx(deck[-1])
    assert np.max(np.abs(np.diff(bed))) <= TRACK_GRADE_MAX * 5.0 + 1e-6  # samples about 5 m apart
    assert at_quay == pytest.approx(quay, abs=0.05)


def test_a_street_under_a_raised_track_rises_to_it_and_eases_down() -> None:
    # Isere, line B: a street climbing the river bank from a road bridge crossed the raised track 1 m below
    # it, and the trams fell to the street
    beds = track_edges([record(1, 2, 0, [(0, 0), (100, 0)])])
    track = [Profile(np.array([0.0, 20.0, 100.0]), np.array([204.0, 205.0, 205.0]))]
    street = RoadEdge(20, 21, 7.0, frozenset(), [(10, -10), (10, 0), (10, 10)], 'secondary')
    beyond = RoadEdge(21, 22, 7.0, frozenset(), [(10, 10), (10, 60)], 'secondary')
    deck = RoadEdge(19, 20, 7.0, frozenset({'bridge'}), [(10, -110), (10, -10)], 'secondary')
    far = RoadEdge(30, 31, 7.0, frozenset(), [(60, -10), (60, 10)], 'secondary')
    profiles = [
        Profile(np.array([0.0, 10.0, 20.0]), np.array([202.0, 203.5, 205.0])),
        Profile(np.array([0.0, 50.0]), np.array([205.0, 205.0])),
        Profile(np.array([0.0, 50.0, 100.0]), np.array([202.0, 202.0, 202.0])),
        Profile(np.array([0.0, 20.0]), np.array([203.0, 203.0])),
    ]
    out = raised_roads([street, beyond, deck, far], profiles, beds, track, {1: 20.0})
    assert out[0].z.tolist() == pytest.approx([204.5 - 0.8, 204.5, 205.0])
    assert out[1].z.tolist() == [205.0, 205.0]  # already above the track
    assert out[2].z.tolist() == pytest.approx([202.0, 202.85, 203.7])  # the rise fades along the deck
    assert out[3].z.tolist() == [203.0, 203.0]  # beyond the reach of the deck end
    # without a raised deck end nothing moves
    assert raised_roads([street], profiles[:1], beds, track, {})[0].z.tolist() == [202.0, 203.5, 205.0]


def test_a_slip_road_beside_a_raised_street_climbs_straight_to_its_junction() -> None:
    # Isere: raised at the bridge end only, the slip road fell back to the bank, 1 m below the street
    beds = track_edges([record(1, 2, 0, [(0, 0), (100, 0)])])
    track = [Profile(np.array([0.0, 100.0]), np.array([204.0, 204.0]))]
    street = RoadEdge(20, 21, 7.0, frozenset(), [(10, -10), (10, 10)], 'secondary')
    slip = RoadEdge(20, 22, 7.0, frozenset(), [(10, -10), (20, -10)], 'secondary')
    deck = RoadEdge(19, 20, 7.0, frozenset({'bridge'}), [(10, -110), (10, -10)], 'secondary')
    onward = RoadEdge(23, 22, 7.0, frozenset(), [(30, -10), (20, -10)], 'secondary')
    profiles = [
        Profile(np.array([0.0, 10.0, 20.0]), np.array([201.0, 203.0, 205.0])),
        Profile(np.array([0.0, 10.0]), np.array([201.0, 202.0])),
        Profile(np.array([0.0, 10.0]), np.array([204.2, 202.0])),
        Profile(np.array([0.0, 100.0]), np.array([201.0, 201.0])),
    ]
    out = raised_roads([street, slip, onward, deck], profiles, beds, track, {1: 20.0})
    assert out[1].z.tolist() == pytest.approx([203.2, 203.7])
    assert out[2].z.tolist() == pytest.approx([204.2, 203.7])


def test_both_tracks_stay_level_beyond_a_raised_deck_end() -> None:
    # the second track is cut into two edges: the rise of the deck end, spread over the whole edge of the
    # first one, was taken back from it 0.3 to 0.4 m too low (the tracks north of the Isere)
    terrain = side_slope(0.0)
    beds = track_edges(
        [
            record(1, 2, 0, [(0, 0), (130, 0)]),
            record(4, 3, 0, [(65, 3.5), (0, 3.5)]),
            record(5, 4, 0, [(200, 3.5), (65, 3.5)]),
        ]
    )
    street = road([(20, -6), (200, -6)])
    roads = RoadHeights([street], [Profile(np.array([0.0, 180.0]), np.array([200.0, 200.0]))])
    beside = LineString(street.coords).buffer(20.0, cap_style='flat')
    raised = {1: 201.0, 3: 201.0}
    p = track_profiles(beds, terrain, roads, Polygon(), raised, beside, {1: 15.0, 3: 15.0})
    assert p[0].at(0.0) == pytest.approx(201.0)
    assert p[1].at(65.0) == pytest.approx(201.0)
    assert [p[0].at(60.0), p[1].at(5.0), p[2].at(130.0)] == pytest.approx([200.0] * 3, abs=0.05)


def test_a_deck_end_above_the_roads_near_it_keeps_its_height() -> None:
    _, deck, _, _ = bank_end(200.5)
    assert deck[-1] == pytest.approx(200.0)


def test_a_track_crossing_the_end_of_a_road_bridge_takes_the_deck_height() -> None:
    # Gieres, line B: the OSM bridge begins 8 m before the track crossing the road at grade, 1.2 m over it
    terrain = side_slope(0.0)
    edges = track_edges([record(0, 1, 0, [(-200, 0), (200, 0)])])
    far = road([(-200, 300), (200, 300)])
    roads = RoadHeights([far], road_profiles([far], terrain))

    def bed_under(deck_z: float, ground_end: bool) -> float:
        deck = RoadEdge(30, 31, 8.0, frozenset({'bridge'}), [(0, -50), (0, 8)], 'primary')
        profile = Profile(np.array([0.0, 58.0]), np.array([deck_z + 3.0, deck_z]))
        decks = end_decks([(deck, profile)], {31} if ground_end else set())
        return track_profiles(edges, terrain, roads, Polygon(), None, None, None, decks)[0].at(200.0)

    assert bed_under(201.2, True) == pytest.approx(201.2 + 3.0 * 8 / 58, abs=0.05)
    assert bed_under(201.2, False) == pytest.approx(200.0)  # the middle of a bridge: not its end
    assert bed_under(206.0, True) == pytest.approx(200.0)  # high over the track: it passes over it
