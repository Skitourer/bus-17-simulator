"""Unit tests of the terraces held up by retaining walls (fictitious roads only)."""

from dataclasses import replace

import numpy as np
import pytest
from shapely import LineString, MultiPoint, MultiPolygon, Point, Polygon, box
from streets import SIDEWALK, Profile, RoadEdge
from terraces import (
    GUTTER,
    LEVEL_NEAR,
    TERRACE_PAD,
    Terrace,
    above_tracks,
    folds,
    footprint,
    footprint_half_width,
    level_terraces,
    runs_of,
    split_edges,
    terrace_record,
    terrace_runs,
    terraced_ground,
    track_terraces,
)


def straight(a: int, b: int, y: float, z0: float, z1: float, cls: str = 'minor') -> tuple[RoadEdge, Profile]:
    """A 6 m wide road from x = -100 to x = 100 at height y, climbing from z0 to z1."""
    e = RoadEdge(a, b, 6.0, frozenset(), [(-100.0, y), (100.0, y)], cls)
    s = np.linspace(0.0, 200.0, 41)
    return e, Profile(s, z0 + (z1 - z0) * s / 200)


def two_roads(gap: float, rise: float) -> tuple[list[RoadEdge], list[Profile]]:
    """A lower road along y = 0 and a road `rise` m higher with `gap` m between their carriageways."""
    low, high = straight(1, 2, 0.0, 100.0, 100.0), straight(3, 4, 6.0 + gap, 100 + rise, 100 + rise)
    return [low[0], high[0]], [low[1], high[1]]


def test_the_upper_of_two_close_roads_becomes_a_terrace() -> None:
    edges, profiles = two_roads(4.0, 2.0)
    runs = terrace_runs(edges, profiles, Polygon())
    assert [r.edge for r in runs] == [1]
    assert runs[0].start == pytest.approx(0.0)
    assert runs[0].end == pytest.approx(200.0)


def test_a_road_two_cell_diagonals_away_still_becomes_a_terrace() -> None:
    # the far corner of a ground triangle on the edge of one road takes the height of the other (#150)
    edges, profiles = two_roads(12.0, 1.8)
    assert [r.edge for r in terrace_runs(edges, profiles, Polygon())] == [1]


@pytest.mark.parametrize(('gap', 'rise'), [(20.0, 2.0), (4.0, 0.2)])
def test_distant_or_level_roads_get_no_terrace(gap: float, rise: float) -> None:
    edges, profiles = two_roads(gap, rise)
    assert terrace_runs(edges, profiles, Polygon()) == []


def test_terraces_stop_before_junctions_and_stay_where_the_roads_are_close() -> None:
    low, high = straight(1, 2, 0.0, 100.0, 100.0), straight(3, 4, 10.0, 102.0, 102.0)
    # the lower road only runs beside the middle of the upper one: samples less than 17.9 m beyond its ends
    # (20.5 m between centre lines) are too close
    low = (
        RoadEdge(1, 2, 6.0, frozenset(), [(-20.0, 0.0), (20.0, 0.0)]),
        Profile(np.linspace(0, 40, 9), np.full(9, 100.0)),
    )
    junction = Polygon([(-5, 0), (5, 0), (5, 20), (-5, 20)])
    runs = terrace_runs([low[0], high[0]], [low[1], high[1]], junction)
    assert [(r.start, r.end) for r in runs] == [
        pytest.approx((65 - TERRACE_PAD, 95.0), abs=1.0),
        pytest.approx((105.0, 135 + TERRACE_PAD), abs=1.0),
    ]


def test_junctions_far_from_a_road_change_none_of_its_terraces() -> None:
    # outside only measures the junctions around each stretch: the others must not count
    low, high = straight(1, 2, 0.0, 100.0, 100.0), straight(3, 4, 10.0, 102.0, 102.0)
    near = Polygon([(-5, 0), (5, 0), (5, 20), (-5, 20)])
    far = Polygon([(5000, 0), (5010, 0), (5010, 20), (5000, 20)])
    alone = terrace_runs([low[0], high[0]], [low[1], high[1]], near)
    assert len(alone) == 2
    assert terrace_runs([low[0], high[0]], [low[1], high[1]], MultiPolygon([far, near])) == alone


def test_runs_merge_and_stay_on_the_road() -> None:
    s = np.array([0.0, 5.0, 10.0, 50.0, 95.0, 100.0])
    flags = np.array([True, False, True, False, False, True])
    assert runs_of(flags, s, 10.0, 100.0) == [(0.0, 20.0), (90.0, 100.0)]


def test_the_road_is_level_from_where_the_ground_meets_it_out_of_the_junctions() -> None:
    edges = [straight(1, 2, 0.0, 100.0, 100.0)[0], straight(3, 4, 46.0, 100.0, 120.0)[0]]
    profiles = [straight(1, 2, 0.0, 100.0, 100.0)[1], straight(3, 4, 46.0, 100.0, 120.0)[1]]
    junction = Polygon([(0, 30), (10, 30), (10, 50), (0, 50)])

    def ground(x: float, y: float) -> float:
        """The road climbs by 10 % eastwards; its ground is tilted across it from x = -40 to x = 72."""
        return 110 + x / 10 + (0.1 * (y - 46) if -40 < x < 72 else 0)

    tilted = [(-15.0, 47.0), (-5.0, 45.0), (60.0, 46.0)]
    level = level_terraces(edges, profiles, tilted, junction, Polygon(), ground)
    # nowhere better than next to the tilted place on the west of the second stretch
    assert [e.coords[0][0] for e, _ in level] == pytest.approx([-40.0, 60 - LEVEL_NEAR], abs=1.0)
    assert [e.coords[-1][0] for e, _ in level] == pytest.approx([0.0, 72.0], abs=1.0)
    # each keeps the heights of its road
    for e, p in level:
        assert p.z[[0, -1]] == pytest.approx([110 + e.coords[0][0] / 10, 110 + e.coords[-1][0] / 10])
    assert level_terraces(edges, profiles, [], junction, Polygon(), ground) == []


def test_a_level_road_leaves_the_tram_beds_beside_it_alone() -> None:
    road, profile = straight(1, 2, 0.0, 100.0, 120.0)

    def half_widths(gap: float) -> list[float]:
        """Half widths of the level stretches with a tram bed `gap` m from the axis of the road."""
        bed = box(-50, gap, 50, gap + 3)
        return [
            footprint_half_width(e)
            for e, _ in level_terraces(
                [road], [profile], [(0.0, 0.0)], Polygon(), bed, lambda x, _: 110 + x / 10
            )
        ]

    assert half_widths(3.0 + SIDEWALK + 0.1) == [3.0 + SIDEWALK]
    assert half_widths(3.0 + SIDEWALK - 0.1) == [3.0 + GUTTER]
    assert half_widths(3.0 + GUTTER - 0.1) == []


def test_a_road_at_the_foot_of_a_cliff_stays_on_the_ground() -> None:
    road, profile = straight(1, 2, 0.0, 100.0, 100.0)

    def stretches(cliff: float) -> int:
        """Level stretches of a road whose left edge lies under a ground `cliff` m higher around x = 0."""
        return len(
            level_terraces(
                [road],
                [profile],
                [(0.0, 0.0)],
                Polygon(),
                Polygon(),
                lambda x, y: 100.0 + (cliff if abs(x) < 8 and y > 2 else 0.0),
            )
        )

    assert stretches(0.5) == 1
    assert stretches(2.0) == 0


def test_a_strip_folds_inside_a_hairpin_only() -> None:
    angles = np.linspace(0, np.pi, 13)

    def turn(radius: float) -> LineString:
        return LineString(np.column_stack([radius * np.cos(angles), radius * np.sin(angles)]))

    assert folds(turn(5.0), 5.75)
    assert not folds(turn(5.0), 3.75)
    assert not folds(turn(20.0), 5.75)


def test_split_edges_cut_the_terraces_out_with_their_heights() -> None:
    e, p = straight(1, 2, 0.0, 100.0, 110.0)
    ground_edges, ground_profiles, terrace_edges, terrace_profiles = split_edges(
        [e], [p], [Terrace(0, 50.0, 120.0)]
    )
    assert [LineString(g.coords).length for g in ground_edges] == pytest.approx([50.0, 80.0])
    assert ground_edges[0].a == 1 and ground_edges[1].b == 2
    # cut ends join nothing of the graph, but each piece meets the terrace at the same new node
    assert ground_edges[0].b == terrace_edges[0].a < 0
    assert terrace_edges[0].b == ground_edges[1].a < 0
    assert terrace_profiles[0].z[0] == pytest.approx(102.5)
    assert terrace_profiles[0].at(70.0) == pytest.approx(106.0)
    assert ground_profiles[1].s[0] == 0.0 and ground_profiles[1].z[0] == pytest.approx(106.0)


def test_footprint_and_record_cover_the_road_and_its_sidewalks() -> None:
    street, p = straight(1, 2, 0.0, 100.0, 100.0)
    service = RoadEdge(1, 2, 6.0, frozenset(), street.coords, 'service')
    assert footprint_half_width(street) == 3.0 + SIDEWALK
    assert footprint_half_width(service) == 3.0
    assert footprint([street]).area == pytest.approx(200 * 11 + np.pi * 5.5**2, rel=0.01)
    # flat ends where the road goes on at ground level, a round one near a track (#150)
    assert footprint([street], keep_round=Point(500, 500)).area == pytest.approx(200 * 11, rel=0.01)
    near_track = footprint([street], keep_round=Point(-110, 0)).area
    assert near_track == pytest.approx(200 * 11 + np.pi * 5.5**2 / 2, rel=0.01)
    rec = terrace_record(street, p, -100.0, 0.0)
    assert rec[:4] == [110, 0, 0, 1000]
    assert len(rec) == 1 + 3 * len(p.s)


def test_terraced_ground_follows_the_lower_road_and_stays_below_the_terrace() -> None:
    shaped = np.array([104.0, 104.0, 104.0, 99.0, 120.0])
    without = np.array([100.0, 100.0, 120.0, 98.0, 120.0])
    to_roads = np.array([0.0, 2.0, 20.0, 1.0, 20.0])
    to_terraces = np.array([3.0, 0.0, 0.0, 1.5, 4.0])
    terrace_z = np.array([104.0, 104.0, 104.0, 104.0, 104.0])
    out = terraced_ground(shaped, without, to_roads, to_terraces, terrace_z)
    # between the roads and under the terrace: the lower road; far from the lower road under the terrace:
    # the shaped ground; a lower ground is kept; a high bank next to the terrace is cut down to it
    assert out.tolist() == [100.0, 100.0, 104.0, 98.0, 104.0]


def test_only_the_stretches_that_tilt_a_road_become_terraces() -> None:
    edges, profiles = two_roads(4.0, 2.0)
    assert terrace_runs(edges, profiles, Polygon(), MultiPoint([(0.0, 12.0)])) == [Terrace(1, 0.0, 200.0)]
    assert terrace_runs(edges, profiles, Polygon(), MultiPoint([(0.0, 300.0)])) == []
    assert terrace_runs(edges, profiles, Polygon(), MultiPoint()) == []


def test_a_road_above_a_tram_track_beside_it_is_a_terrace() -> None:
    road = RoadEdge(0, 1, 6.0, frozenset(), [(0, 0), (100, 0)])
    other = RoadEdge(2, 3, 6.0, frozenset(), [(0, 200), (100, 200)])
    s = np.linspace(0, 100, 21)
    profiles = [Profile(s, np.full(21, 104.0)), Profile(s, np.full(21, 100.0))]
    # a short track with fewer samples than the roads
    track = RoadEdge(10, 11, 3.0, frozenset({'oneway'}), [(0, 6), (40, 6)])
    low = (track, Profile(np.linspace(0, 40, 9), np.full(9, 100.0)))
    above = above_tracks([road, other], profiles, [0, 1], [low])
    assert above[:5].all() and not above[15:].any()
    assert not above_tracks([road, other], profiles, [0, 1], [])[:21].any()
    runs = terrace_runs([road, other], profiles, Polygon(), MultiPoint(), [low])
    assert [t.edge for t in runs] == [0]
    level = (track, Profile(np.linspace(0, 40, 9), np.full(9, 104.0)))
    assert terrace_runs([road, other], profiles, Polygon(), MultiPoint(), [level]) == []


def test_a_track_above_a_road_beside_it_is_held_by_a_wall() -> None:
    road = RoadEdge(0, 1, 6.0, frozenset(), [(0, 0), (100, 0)])
    s = np.linspace(0, 100, 21)
    track = RoadEdge(10, 11, 3.0, frozenset({'oneway'}), [(0, 6), (100, 6)], 'service')
    high = [(track, Profile(s, np.full(21, 104.0)))]
    raised = track_terraces(high, [road], [Profile(s, np.full(21, 100.0))], Polygon(), -5)
    assert len(raised) == 1
    edge, profile = raised[0]
    assert (edge.a, edge.b) == (-5, -6)
    assert profile.z.tolist() == pytest.approx([104.0] * len(profile.s))
    assert track_terraces(high, [road], [Profile(s, np.full(21, 104.0))], Polygon(), -5) == []
    assert track_terraces([], [road], [Profile(s, np.full(21, 100.0))], Polygon(), -5) == []


def test_a_walled_street_is_a_terrace_on_its_whole_length_without_a_sidewalk() -> None:
    edges, profiles = two_roads(4.0, 2.0)
    walled = replace(edges[1], walled=True)
    assert terrace_runs([edges[0], walled], profiles, Polygon(), MultiPoint()) == [Terrace(1, 0.0, 200.0)]
    assert walled.width / 2 < footprint_half_width(walled) < footprint_half_width(edges[1])
