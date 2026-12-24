"""Tests of the tram tracks: running tracks, route matching and platform sides (tools/tracks.py)."""

import pytest
from roads import Edge
from shapely import LineString, MultiLineString, Point, Polygon, STRtree, box
from tracks import (
    MatchSettings,
    clear_platform,
    coverage_gaps,
    directions,
    is_running_track,
    lead_in,
    match_route,
    platform_side,
    pole_positions,
    speed_limit,
    split_line,
    stop_platform,
    track_level,
)

SETTINGS = MatchSettings(
    reach=12.0, offset_cost=0.2, wrong_side_cost=2.0, end_reach=60.0, skip_cost=10.0, gap=8.0
)
ROUTE = [(float(x), 0.0) for x in range(0, 401, 10)]  # eastwards along y = 0


def track(a: int, b: int, y: float, x0: float, x1: float, oneway: str | None = None) -> Edge:
    tags = {'railway': 'tram'} | ({'oneway': oneway} if oneway else {})
    return Edge(a, b, [(x0, y), ((x0 + x1) / 2, y), (x1, y)], a * 100 + b, tags)


def double_track(oneway: bool) -> list[Edge]:
    """Two tracks 3.5 m apart from x = -30 to 430 in two pieces each: the right one (y < 0) runs east."""
    east, west = ('yes', 'yes') if oneway else (None, None)
    return [
        track(1, 2, -1.75, -30, 200, east),
        track(2, 3, -1.75, 200, 430, east),
        track(13, 12, 1.75, 430, 200, west),
        track(12, 11, 1.75, 200, -30, west),
    ]


def test_running_tracks_and_their_directions() -> None:
    assert is_running_track({'railway': 'tram'})
    assert is_running_track({'railway': 'tram', 'service': 'crossover'})
    assert not is_running_track({'railway': 'tram', 'service': 'yard'})
    assert not is_running_track({'railway': 'rail'})
    assert directions({'oneway': 'yes'}) == (True, False)
    assert directions({'oneway': '-1'}) == (False, True)
    assert directions({}) == (True, True)


def test_a_route_runs_on_its_own_track_from_end_to_end() -> None:
    match = match_route(ROUTE, double_track(oneway=True), SETTINGS)
    assert match.edges == [(0, True), (1, True)]
    assert match.gaps == []


def test_without_oneway_tags_the_tram_keeps_right() -> None:
    match = match_route(ROUTE, double_track(oneway=False), SETTINGS)
    assert match.edges == [(0, True), (1, True)]


def test_a_route_beyond_the_tracks_is_reported_as_a_gap() -> None:
    longer = [*ROUTE, (500.0, 0.0), (600.0, 0.0)]
    match = match_route(longer, double_track(oneway=True), SETTINGS)
    assert match.edges == []  # no track reaches the last stop
    assert match.gaps == [(0.0, 600.0)]
    route = LineString(longer)
    [(start, end)] = coverage_gaps(route, double_track(oneway=True)[:2], 8.0)
    assert (round(start), end) == (438, 600.0)


def test_the_platform_side_seen_from_the_tram() -> None:
    line = LineString([(0.0, -1.75), (100.0, -1.75)])
    right = Polygon([(40, -5), (60, -5), (60, -3.5), (40, -3.5)])
    island = Polygon([(40, -0.5), (60, -0.5), (60, 0.5), (40, 0.5)])
    assert platform_side(line, 50.0, right) == 'right'
    assert platform_side(line, 50.0, island) == 'left'
    assert platform_side(line, 50.0, LineString([(40, 3), (60, 3)])) == 'left'


def test_the_platform_of_a_stop_stands_beside_its_own_track() -> None:
    # a terminus: one timetable position, on the platform of the departures (y < 0), for both tracks
    departures, arrivals = (LineString([(0.0, y), (100.0, y)]) for y in (-1.75, 1.75))
    south, north, far = box(40, -6, 80, -3), box(40, 3, 80, 6), box(40, 12, 80, 15)
    platforms = STRtree([far, south, north])
    spot = Point(60, -4)
    assert stop_platform(departures, spot, platforms, 25.0, 2.5) == 1
    assert stop_platform(arrivals, spot, platforms, 25.0, 2.5) == 2
    # no platform beside the track: the nearest one stays, and none out of reach
    assert stop_platform(arrivals, spot, STRtree([far, south]), 25.0, 2.5) == 1
    assert stop_platform(arrivals, Point(60, -40), platforms, 25.0, 2.5) is None


def test_track_levels() -> None:
    assert track_level({'railway': 'tram'}) == 0
    assert track_level({'bridge': 'yes'}) == 1
    assert track_level({'bridge': 'no'}) == 0
    assert track_level({'tunnel': 'yes'}) == 2
    assert track_level({'tunnel': 'building_passage'}) == 0  # under a building, still in the open street


def test_tracks_are_cut_into_short_pieces() -> None:
    pieces = split_line([(0.0, 0.0), (120.0, 0.0)], 50.0)
    assert [(p[0][0], p[-1][0]) for p in pieces] == [(0.0, 40.0), (40.0, 80.0), (80.0, 120.0)]


def test_overhead_line_poles_stand_right_of_the_track() -> None:
    poles = pole_positions([(0.0, 0.0), (100.0, 0.0)], 30.0, 2.0)
    assert [(round(x), round(y)) for x, y, _ in poles] == [(15, -2), (45, -2), (75, -2)]
    assert all(h == 0.0 for _, _, h in poles)


def test_speed_limits_read_numbers_and_units() -> None:
    assert speed_limit({'maxspeed': '50'}) == 50
    assert speed_limit({'maxspeed': '30 km/h'}) == 30
    assert speed_limit({'maxspeed': '20 mph'}) == 32
    assert speed_limit({'maxspeed': 'signals'}) == 0
    assert speed_limit({}) == 0


def test_a_pole_crosses_to_the_left_of_its_track_when_another_track_takes_the_right() -> None:
    right_track = LineString([(0.0, -3.5), (100.0, -3.5)])
    poles = pole_positions([(0.0, 0.0), (100.0, 0.0)], 30.0, 2.0, right_track, 1.6)
    assert [(round(x), round(y)) for x, y, _ in poles] == [(15, 2), (45, 2), (75, 2)]
    both = MultiLineString([[(0.0, -3.0), (100.0, -3.0)], [(0.0, 3.0), (100.0, 3.0)]])
    assert pole_positions([(0.0, 0.0), (100.0, 0.0)], 30.0, 2.0, both, 1.6) == []


def test_a_platform_keeps_clear_of_the_tracks() -> None:
    axis = LineString([(0.0, 0.0), (100.0, 0.0)])
    bend = LineString([(0.0, 0.0), (50.0, 0.0), (50.0, 50.0)])

    def gap(shape: Polygon, track: LineString = axis) -> float:
        return shape.distance(track)

    cleared = clear_platform(box(10, 0.8, 40, 4), axis, 1.3, 3.0)
    assert 1.3 <= gap(cleared) < 1.33
    assert cleared.bounds[3] == 4.0
    # a line along the platform edge, either way round: a 3 m band away from the track
    for edge in ([(10.0, 0.8), (40.0, 0.8)], [(40.0, 0.8), (10.0, 0.8)]):
        band = clear_platform(LineString(edge), axis, 1.3, 3.0)
        assert gap(band) >= 1.3 and round(band.bounds[3], 6) == 3.8
    below = clear_platform(LineString([(10.0, -1.5), (40.0, -1.5)]), axis, 1.3, 3.0)
    assert round(below.bounds[1], 6) == -4.5
    # around the outside of a bend, the rounded clearance stays clear too
    corner = clear_platform(box(50.2, -5, 56, -0.2), bend, 1.3, 3.0)
    assert gap(corner, bend) > 1.3 - 1e-9
    # nothing left: the shape stays
    assert clear_platform(box(10, -1, 40, 1), axis, 1.3, 3.0).area == 60.0
    with pytest.raises(TypeError):
        clear_platform(Point(0, 0), axis, 1.3, 3.0)


def test_the_track_behind_the_start_of_a_route_leads_into_it() -> None:
    # the route starts at a switch 60 m past the start of the terminus stub (x = -20): the stub runs straight
    # on behind it, the crossover from the other track joins it sideways
    edges = [
        track(1, 2, 0.0, 60, 400),
        track(0, 1, 0.0, -20, 60),
        Edge(3, 1, [(20.0, 3.5), (60.0, 0.0)], 31, {'railway': 'tram'}),
    ]
    assert lead_in([(0, True)], edges, reach=150.0, max_turn=0.8) == [(1, True)]


def test_the_lead_in_stops_at_its_reach_at_a_track_end_and_at_a_track_running_the_other_way() -> None:
    edges = [track(2, 3, 0.0, 100, 400), track(1, 2, 0.0, 50, 100), track(0, 1, 0.0, 0, 50)]
    assert lead_in([(0, True)], edges, reach=40.0, max_turn=0.8) == [(1, True)]
    assert lead_in([(0, True)], edges, reach=150.0, max_turn=0.8) == [(2, True), (1, True)]
    one_way = [track(2, 3, 0.0, 100, 400), track(1, 2, 0.0, 50, 100, '-1')]
    assert lead_in([(0, True)], one_way, reach=150.0, max_turn=0.8) == []
    assert lead_in([], edges, reach=150.0, max_turn=0.8) == []
