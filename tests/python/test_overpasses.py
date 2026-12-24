"""Unit tests of the headroom under the bridges (fictitious roads only)."""

import numpy as np
import pytest
from overpasses import (
    CLEARANCE,
    CUT_GRADE,
    DECK_GAP,
    HUMP_GRADE,
    ROOF_TOP,
    approach_edges,
    bridge_groups,
    covered_ground,
    crossings,
    dig_underpasses,
    ground_around,
    join_bridge_ends,
    opened_triangles,
    over_tunnels,
    plateau,
    separate_levels,
    tunnel_openings,
    uncovered_tunnels,
    under_decks,
    underpass_crossings,
)
from shapely import LineString, Polygon
from shapes import points, polygons
from streets import Profile, RoadEdge


def flat(e: RoadEdge, z: float) -> Profile:
    length = float(np.hypot(e.coords[-1][0] - e.coords[0][0], e.coords[-1][1] - e.coords[0][1]))
    s = np.linspace(0.0, length, max(2, round(length / 5) + 1))
    return Profile(s, np.full(len(s), z))


def overpass(deck_length: float = 200.0) -> tuple[list[RoadEdge], list[Profile]]:
    """A bridge along x (length L) at 101 m, its two approaches, and a road along y below it at 100 m."""
    half = deck_length / 2
    edges = [
        RoadEdge(1, 2, 8.0, frozenset({'bridge'}), [(-half, 0.0), (half, 0.0)]),
        RoadEdge(3, 1, 8.0, frozenset(), [(-half - 100, 0.0), (-half, 0.0)]),
        RoadEdge(2, 4, 8.0, frozenset(), [(half, 0.0), (half + 100, 0.0)]),
        RoadEdge(5, 6, 8.0, frozenset(), [(0.0, -150.0), (0.0, 150.0)]),
    ]
    return edges, [flat(edges[0], 101.0), flat(edges[1], 101.0), flat(edges[2], 101.0), flat(edges[3], 100.0)]


def test_bridge_groups_join_bridges_end_to_end() -> None:
    edges = [
        RoadEdge(1, 2, 8.0, frozenset({'bridge'}), [(0.0, 0.0), (10.0, 0.0)]),
        RoadEdge(2, 3, 8.0, frozenset({'bridge'}), [(10.0, 0.0), (20.0, 0.0)]),
        RoadEdge(3, 4, 8.0, frozenset(), [(20.0, 0.0), (30.0, 0.0)]),
        RoadEdge(7, 8, 8.0, frozenset({'bridge'}), [(0.0, 50.0), (10.0, 50.0)]),
    ]
    assert sorted(sorted(g) for g in bridge_groups(edges)) == [[0, 1], [3]]
    assert approach_edges(edges) == {2}


def test_crossings_find_the_missing_headroom_under_a_bridge() -> None:
    edges, profiles = overpass()
    [c] = crossings(edges, profiles)
    assert (c.bridge, c.road) == (0, 3)
    assert (c.x, c.y, c.s_bridge, c.s_road) == pytest.approx((0.0, 0.0, 100.0, 150.0))
    assert c.missing == pytest.approx(CLEARANCE - 1.0)


def test_a_long_bridge_rises_over_the_road_and_keeps_its_ends() -> None:
    edges, profiles = overpass(400.0)
    deck, before, after, below = separate_levels(edges, profiles)
    assert deck.at(200.0) - below.at(150.0) == pytest.approx(CLEARANCE)
    assert (deck.z[0], deck.z[-1]) == (101.0, 101.0)
    assert np.max(np.abs(np.diff(deck.z) / np.diff(deck.s))) <= HUMP_GRADE + 1e-9
    assert below.at(150.0) == pytest.approx(100.0)
    assert before is profiles[1] and after is profiles[2]


def test_a_short_bridge_rises_what_it_can_and_the_road_below_dips_by_the_rest() -> None:
    edges, profiles = overpass(40.0)
    deck, _, _, below = separate_levels(edges, profiles)
    lift = (20.0 - 4.0 - 1.0) * HUMP_GRADE
    assert deck.at(20.0) == pytest.approx(101.0 + lift)
    assert below.at(150.0) == pytest.approx(100.0 - (CLEARANCE - 1.0 - lift))
    assert deck.at(20.0) - below.at(150.0) == pytest.approx(CLEARANCE)
    assert np.max(np.abs(np.diff(below.z) / np.diff(below.s))) <= CUT_GRADE + 1e-9
    assert (below.z[0], below.z[-1]) == (100.0, 100.0)


def test_high_bridges_and_bridges_over_nothing_stay_as_they_are() -> None:
    edges, profiles = overpass()
    high = [Profile(profiles[0].s, profiles[0].z + 10), *profiles[1:]]
    assert crossings(edges, high)[0].missing == 0.0
    assert separate_levels(edges, high) == high
    assert separate_levels(edges[:3], profiles[:3]) == profiles[:3]


def test_plateau() -> None:
    d = np.array([0.0, 5.0, 10.0, 30.0])
    assert plateau(d, 5.0, 2.0, 0.1).tolist() == pytest.approx([2.0, 2.0, 1.5, 0.0])
    assert plateau(d, 5.0, 0.0, 0.1).tolist() == [0.0] * 4


def underpass() -> tuple[list[RoadEdge], list[Profile]]:
    """A street along x at 100 m over a 30 m tunnel along y, its two ramps, and a street beyond a ramp."""
    edges = [
        RoadEdge(1, 2, 10.0, frozenset(), [(-200.0, 0.0), (200.0, 0.0)]),
        RoadEdge(3, 4, 8.0, frozenset({'tunnel'}), [(0.0, -15.0), (0.0, 15.0)]),
        RoadEdge(5, 3, 8.0, frozenset(), [(0.0, -100.0), (0.0, -15.0)]),
        RoadEdge(4, 6, 8.0, frozenset(), [(0.0, 15.0), (0.0, 100.0)]),
        RoadEdge(6, 7, 8.0, frozenset(), [(0.0, 100.0), (0.0, 300.0)]),
    ]
    return edges, [flat(e, 100.0) for e in edges]


def test_underpasses_dig_the_tunnel_and_its_ramps_and_keep_the_road_above() -> None:
    edges, profiles = underpass()
    [c] = underpass_crossings(edges, profiles)
    assert (c.bridge, c.road, c.missing) == (0, 1, pytest.approx(CLEARANCE))
    above, tunnel, ramp_in, ramp_out, beyond = dig_underpasses(edges, profiles)
    assert above is profiles[0]
    assert above.at(200.0) - tunnel.at(15.0) == pytest.approx(CLEARANCE)
    assert ramp_in.z[0] == pytest.approx(100.0)
    assert ramp_out.at(0.0) == pytest.approx(tunnel.z[-1])
    assert np.max(np.abs(np.diff(ramp_in.z) / np.diff(ramp_in.s))) <= CUT_GRADE + 1e-9
    assert beyond is profiles[4]


def test_a_tunnel_end_left_at_its_height_keeps_its_ramp_as_it_is() -> None:
    # a long tunnel crossed near one end: the dip is over before the far end, whose ramp needs no climb
    edges = [
        RoadEdge(1, 2, 10.0, frozenset(), [(-200.0, 0.0), (200.0, 0.0)]),
        RoadEdge(3, 4, 8.0, frozenset({'tunnel'}), [(0.0, -15.0), (0.0, 400.0)]),
        RoadEdge(4, 6, 8.0, frozenset(), [(0.0, 400.0), (0.0, 500.0)]),
    ]
    profiles = [flat(e, 100.0) for e in edges]
    dug = dig_underpasses(edges, profiles)
    assert all(np.isfinite(p.z).all() for p in dug)
    assert dug[2].z.tolist() == profiles[2].z.tolist()


def test_deep_enough_underpasses_stay_as_they_are() -> None:
    edges, profiles = underpass()
    deep = [profiles[0], Profile(profiles[1].s, profiles[1].z - 10), *profiles[2:]]
    assert underpass_crossings(edges, deep)[0].missing == 0.0
    assert dig_underpasses(edges, deep) == deep


def test_the_ground_covers_the_underpass_between_its_mouths() -> None:
    edges, profiles = underpass()
    dug = dig_underpasses(edges, profiles)
    xs = np.array([0.0, 0.0, 0.0, 30.0])
    ys = np.array([5.0, -14.0, -20.0, 5.0])
    ground = np.full(4, 97.0)
    out = covered_ground(xs, ys, ground, [(edges[1], dug[1])], np.zeros(4, dtype=bool))
    assert covered_ground(xs, ys, ground, [(edges[1], dug[1])], np.ones(4, dtype=bool)).tolist() == [97.0] * 4
    # over the tunnel: floor + CLEARANCE; in the trench before the mouth and away from it: unchanged
    assert out[0] == pytest.approx(dug[1].at(20.0) + CLEARANCE)
    assert out[1] == pytest.approx(dug[1].at(1.0) + CLEARANCE)
    assert out[2:].tolist() == [97.0, 97.0]


def test_the_ground_opens_over_the_tunnel_mouths_but_not_under_the_road_above() -> None:
    edges, profiles = underpass()
    dug = dig_underpasses(edges, profiles)
    openings = tunnel_openings([edges[1]], {3, 4}, [edges[0]], 2.5)
    assert openings.contains(Polygon([(-1, -12), (1, -12), (1, -10), (-1, -10)]))
    assert not openings.intersects(Polygon([(-1, -1), (1, -1), (1, 1), (-1, 1)]))
    tris = polygons(
        np.array(
            [
                [[-2.0, -14.0], [2.0, -14.0], [0.0, -11.0], [-2.0, -14.0]],
                [[-2.0, -12.0], [2.0, -12.0], [0.0, -9.0], [-2.0, -12.0]],
                [[50.0, 50.0], [52.0, 50.0], [51.0, 52.0], [50.0, 50.0]],
            ]
        )
    )
    cover = dug[1].at(3.0) + CLEARANCE
    corners = np.array([[95.0, 95.0, cover], [cover, cover, cover], [95.0, 95.0, 95.0]])
    assert opened_triangles(tris, corners, openings, [(edges[1], dug[1])]) == [0]
    assert opened_triangles(tris, corners, Polygon(), [(edges[1], dug[1])]) == []


def test_the_streets_joined_to_the_road_below_dip_with_it_and_a_street_only_nearby_does_not() -> None:
    # #164: a quay beside a bridge end, not joined to the road that passes under the bridge, keeps its height
    edges, profiles = overpass(40.0)
    edges = [
        *edges[:3],
        RoadEdge(5, 7, 8.0, frozenset(), [(0.0, 150.0), (0.0, -20.0)]),
        RoadEdge(7, 6, 8.0, frozenset(), [(0.0, -20.0), (0.0, -150.0)]),
        RoadEdge(7, 8, 8.0, frozenset(), [(0.0, -20.0), (100.0, -20.0)]),
        RoadEdge(9, 10, 8.0, frozenset(), [(10.0, -25.0), (100.0, -25.0)]),
    ]
    profiles = [*profiles[:3], *(flat(e, 100.0) for e in edges[3:])]
    out = separate_levels(edges, profiles)
    below, side, quay = out[3], out[5], out[6]
    assert below.at(170.0) < 100.0
    assert side.z[0] == pytest.approx(below.z[-1])
    assert np.max(np.abs(np.diff(side.z) / np.diff(side.s))) <= CUT_GRADE + 1e-9
    assert side.z[-1] == pytest.approx(100.0)
    assert quay is profiles[6]


def test_a_road_below_that_leads_to_another_bridge_dips_away_from_that_bridge_end() -> None:
    # #182: the road below is the approach of another bridge, 60 m from the crossing
    edges, profiles = overpass(40.0)
    edges = [
        *edges[:3],
        RoadEdge(5, 6, 8.0, frozenset(), [(0.0, -150.0), (0.0, 60.0)]),
        RoadEdge(6, 9, 8.0, frozenset({'bridge'}), [(0.0, 60.0), (0.0, 110.0)]),
    ]
    profiles = [*profiles[:3], flat(edges[3], 100.0), flat(edges[4], 100.0)]
    deck, _, _, below, other = separate_levels(edges, profiles)
    assert deck.at(20.0) - below.at(150.0) == pytest.approx(CLEARANCE)
    assert below.z[-1] == pytest.approx(100.0)
    assert np.max(np.abs(np.diff(below.z) / np.diff(below.s))) <= CUT_GRADE + 1e-9
    assert other is profiles[4]


def test_the_deck_ends_move_to_the_height_of_their_ramps() -> None:
    edges, profiles = overpass(40.0)
    profiles[1] = Profile(profiles[1].s, profiles[1].z - 1.0)  # the west ramp ends 1 m lower
    deck, west, east, below = join_bridge_ends(edges, profiles)
    assert deck.z[0] == pytest.approx(100.0)
    assert deck.z[-1] == pytest.approx(101.0)
    assert deck.at(20.0) == pytest.approx(100.5)
    assert (west, east, below) == (profiles[1], profiles[2], profiles[3])


def test_the_ground_stays_under_the_decks() -> None:
    edges, profiles = overpass(40.0)
    xs = np.array([0.0, 0.0, 0.0, -30.0])
    ys = np.array([0.0, 3.0, 10.0, 0.0])
    ground = np.array([102.0, 100.0, 105.0, 105.0])
    out = under_decks(xs, ys, ground, [(edges[0], profiles[0])])
    assert out.tolist() == [101.0 - DECK_GAP, 100.0, 105.0, 105.0]
    assert (
        under_decks(xs, ys, ground, [(edges[0], Profile(profiles[0].s, profiles[0].z + 50))]).tolist()
        == ground.tolist()
    )


def test_the_ground_over_a_long_tunnel_opens_only_near_its_mouths() -> None:
    tunnel = RoadEdge(3, 4, 8.0, frozenset({'tunnel'}), [(0.0, 0.0), (0.0, 400.0)])
    openings = tunnel_openings([tunnel], {3}, [], 2.5)
    assert openings.contains(Polygon([(-1, 5), (1, 5), (1, 7), (-1, 7)]))
    assert not openings.intersects(Polygon([(-1, 200), (1, 200), (1, 202), (-1, 202)]))
    # the end at node 4 goes on into another tunnel edge: no mouth there
    assert not openings.intersects(Polygon([(-1, 395), (1, 395), (1, 397), (-1, 397)]))


def test_the_ground_stays_whole_under_a_tram_track_close_over_a_tunnel() -> None:
    # #219: at Champ Roman the tram runs 4.9 m over the road, less than the cover elsewhere
    tunnel = RoadEdge(3, 4, 6.5, frozenset({'tunnel'}), [(0.0, 0.0), (0.0, 60.0)])
    openings = tunnel_openings([tunnel], {3, 4}, [], 2.5)
    tris = polygons(np.array([[[-2.0, 14.0], [2.0, 14.0], [0.0, 17.0], [-2.0, 14.0]]] * 2))
    corners = np.array([[104.9, 104.9, 104.9], [104.9, 104.9, 101.0]])
    bed = LineString([(-50, 15), (50, 15)]).buffer(1.5)
    floor = [(tunnel, flat(tunnel, 100.0))]
    assert opened_triangles(tris, corners, openings, floor) == [0, 1]
    assert opened_triangles(tris, corners, openings, floor, bed) == [1]


def test_the_points_over_a_tunnel_lie_between_its_mouths() -> None:
    tunnel = RoadEdge(3, 4, 6.0, frozenset({'tunnel'}), [(0.0, 0.0), (0.0, 60.0)])
    pts = points(np.array([0.0, 2.9, 0.0, 5.0]), np.array([1.0, 30.0, 61.0, 30.0]))
    assert over_tunnels(pts, [tunnel]).tolist() == [True, True, False, False]


def test_short_tunnels_with_nothing_over_them_become_open_roads() -> None:
    def tunnel(a: int, b: int, y: float, length: float = 20.0) -> RoadEdge:
        return RoadEdge(a, b, 6.0, frozenset({'tunnel'}), [(0.0, y), (length, y)])

    def road(a: int, b: int, y: float, length: float = 20.0) -> RoadEdge:
        return RoadEdge(a, b, 6.0, frozenset(), [(-50.0, y), (0.0, y)] if a < b else [(length, y), (70.0, y)])

    edges = [
        # tunnel 1: nothing over it, at grade
        road(1, 2, 0.0),
        tunnel(2, 3, 0.0),
        road(4, 3, 0.0),
        # 3: a ground road crosses its tunnel 4
        road(11, 12, 100.0),
        tunnel(12, 13, 100.0),
        road(14, 13, 100.0),
        RoadEdge(15, 16, 6.0, frozenset(), [(10.0, 90.0), (10.0, 110.0)]),
        # 7: a tram track crosses its tunnel 8
        road(21, 22, 200.0),
        tunnel(22, 23, 200.0),
        road(24, 23, 200.0),
        # 10: its tunnel 11 under a hill
        road(31, 32, 300.0),
        tunnel(32, 33, 300.0),
        road(34, 33, 300.0),
        # 13: its tunnel 14 too long
        road(41, 42, 400.0),
        tunnel(42, 43, 400.0, 40.0),
        road(44, 43, 400.0, 40.0),
        # 16: its tunnel 17 under a bridge only
        road(51, 52, 500.0),
        tunnel(52, 53, 500.0),
        road(54, 53, 500.0),
        RoadEdge(55, 56, 6.0, frozenset({'bridge'}), [(10.0, 490.0), (10.0, 510.0)]),
    ]
    level = {k: flat(edges[k], 200.0) for k in (1, 4, 8, 14, 17)}
    s = np.linspace(0.0, 20.0, 5)
    level[11] = Profile(s, np.array([200.0, 204.0, 208.0, 204.0, 200.0]))
    track = LineString([(10.0, 190.0), (10.0, 210.0)])
    assert uncovered_tunnels(edges, level, [track]) == {1, 17}


def test_the_ground_stays_around_the_walls_and_above_the_roof_of_a_tunnel_mouth() -> None:
    # #219: at the A51 the whole triangles were left out, and the sky showed through the hill
    tunnel = RoadEdge(3, 4, 6.0, frozenset({'tunnel'}), [(0.0, 0.0), (0.0, 60.0)])
    floor = [(tunnel, flat(tunnel, 100.0))]
    triangle = [[0.0, 10.0], [10.0, 10.0], [0.0, 20.0], [0.0, 10.0]]
    tris = polygons(np.array([triangle] * 3))
    level, high = 100.0, 100.0 + ROOF_TOP + 1
    corners = np.array([[level] * 3, [high] * 3, [level, level, high]])

    # low ground: only what lies beyond the wall, 3.5 m from the axis
    beside = ground_around(tris, corners, [0], floor)
    assert sum(p.area for p in beside) == pytest.approx(6.5 * 6.5 / 2, abs=0.05)
    assert min(p.bounds[0] for p in beside) == pytest.approx(3.5, abs=0.01)
    # ground above the roof: all of it
    assert sum(p.area for p in ground_around(tris, corners, [1], floor)) == pytest.approx(50, abs=0.05)
    # ground climbing over the roof: the part beside, and the tip above the roof
    climbing = ground_around(tris, corners, [2], floor)
    assert sum(p.area for p in climbing) > sum(p.area for p in beside)
    # no hairline left along the edges of the triangle
    assert [len(p.exterior.coords) for p in beside] == [4]
    assert ground_around(tris, corners, [], floor) == []


def test_the_ground_climbing_before_a_tunnel_mouth_stays_out_of_the_road() -> None:
    tunnel = RoadEdge(3, 4, 6.0, frozenset({'tunnel'}), [(0.0, 0.0), (0.0, 60.0)])
    tris = polygons(np.array([[[-2.0, -4.0], [2.0, -4.0], [0.0, -1.0], [-2.0, -4.0]]] * 2))
    corners = np.array([[102.0] * 3, [100.2] * 3])
    floor = [(tunnel, flat(tunnel, 100.0))]
    assert ground_around(tris, corners, [0], floor) == []
    assert sum(p.area for p in ground_around(tris, corners, [1], floor)) == pytest.approx(6, abs=0.05)
