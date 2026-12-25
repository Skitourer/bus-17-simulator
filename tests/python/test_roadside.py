"""Tests of the road signs and the parked cars (tools/roadside.py), on small made-up streets."""

import math

import pytest
from geo import Point
from roadside import (
    CAR_LENGTH,
    CAR_WIDTH,
    KERB_GAP,
    SIDEWALK,
    SIGN_SETBACK,
    Car,
    Sign,
    Spread,
    bay_cars,
    bends,
    chance,
    detour_of,
    joined,
    junction_room,
    limit_signs,
    may_park,
    oneway_signs,
    parking_side,
    points_of,
    priority_way,
    rectangle,
    sign_at,
    spaced,
    tagged_cars,
)
from shapely import box
from streets import RoadEdge


def road(
    a: int, b: int, coords: list[Point], *flags: str, cls: str = 'minor', width: float = 6.0
) -> RoadEdge:
    return RoadEdge(a, b, width, frozenset(flags), coords, cls)


EAST = road(1, 2, [(0.0, 0.0), (100.0, 0.0)])


def test_parking_tags_of_each_side() -> None:
    assert parking_side({'parking:both': 'lane'}, 'left') == 'parallel'
    tags = {'parking:right': 'street_side', 'parking:right:orientation': 'diagonal', 'parking:left': 'no'}
    assert parking_side(tags, 'right') == 'diagonal'
    assert parking_side(tags, 'left') is None
    assert parking_side({'parking:both': 'separate'}, 'right') is None
    assert parking_side({}, 'right') is None


def test_older_parking_tags_and_forbidden_parking() -> None:
    assert parking_side({'parking:lane:both': 'perpendicular'}, 'left') == 'perpendicular'
    assert parking_side({'parking:lane:right': 'no_parking'}, 'right') is None
    assert parking_side({'parking:both': 'lane', 'parking:both:restriction': 'no_parking'}, 'right') is None


def test_cars_stand_beside_the_carriageway_along_the_traffic_of_their_side() -> None:
    right = tagged_cars(EAST, 0, 1, 'parallel', {1: 10.0, 2: 10.0})
    left = tagged_cars(EAST, 0, -1, 'parallel', {})
    assert len(right) == 13
    assert all(car.y == pytest.approx(-(3 + KERB_GAP + CAR_WIDTH / 2)) for car in right)
    assert all(10 + CAR_LENGTH / 2 <= car.x <= 90 - CAR_LENGTH / 2 for car in right)
    assert right[0].heading == pytest.approx(0)
    assert left[0].y > 3
    assert abs(left[0].heading) == pytest.approx(math.pi)


def test_perpendicular_cars_face_the_kerb() -> None:
    car = tagged_cars(EAST, 0, 1, 'perpendicular', {})[0]
    assert car.heading == pytest.approx(-math.pi / 2)
    assert car.outline().bounds[3] == pytest.approx(-3 - KERB_GAP)


def test_a_mapped_bay_is_filled_and_pushed_off_a_wider_carriageway() -> None:
    cars = bay_cars(EAST, 0, box(20, -4.4, 50, -2.4), None, {})
    assert len(cars) == 5
    assert all(20 < car.x < 50 and car.y == pytest.approx(-(3 + KERB_GAP + CAR_WIDTH / 2)) for car in cars)
    # a deep bay on the left holds cars at right angles, at their real place
    deep = bay_cars(EAST, 0, box(20, 5, 40, 10), None, {})
    assert len(deep) == 8
    assert deep[0].y == pytest.approx(7.5)


def test_a_bay_under_the_carriageway_or_in_a_junction_is_left_empty() -> None:
    assert bay_cars(road(1, 2, EAST.coords, width=14.0), 0, box(20, -4, 50, -2), None, {}) == []
    assert bay_cars(EAST, 0, box(0, -5, 8, -3), None, {1: 9.0}) == []


def test_junctions_keep_more_room_than_private_accesses() -> None:
    crossing = [road(1, 2, EAST.coords), road(2, 3, EAST.coords), road(2, 4, EAST.coords)]
    access = [*crossing[:2], road(2, 4, EAST.coords, cls='service')]
    assert set(junction_room(crossing)) == {2}
    assert junction_room(crossing)[2] > junction_room(access)[2] > 3


def test_no_car_on_bridges_roundabouts_and_bus_roads() -> None:
    assert may_park(EAST)
    assert not may_park(road(1, 2, EAST.coords, 'bridge'))
    assert not may_park(road(1, 2, EAST.coords, 'roundabout'))
    assert not may_park(road(1, 2, EAST.coords, cls='busway'))


def test_a_sign_stands_on_the_right_of_its_readers() -> None:
    there, back = sign_at(EAST, 'stop', 90, 1), sign_at(EAST, 'stop', 10, -1)
    assert (there.x, there.y, there.heading) == pytest.approx((90, -3 - SIGN_SETBACK, 0))
    assert (back.x, back.y) == pytest.approx((10, 3 + SIGN_SETBACK))
    assert abs(back.heading) == pytest.approx(math.pi)


def test_limit_signs_only_where_the_limit_changes() -> None:
    edges = [EAST, road(2, 3, [(100.0, 0.0), (200.0, 0.0)]), road(3, 4, [(200.0, 0.0), (300.0, 0.0)])]
    signs = limit_signs(edges, [50, 30, 30])
    assert [(s.name, round(s.x)) for s in signs] == [('50', 92), ('30', 108)]
    # nothing is told beside a road of unknown limit
    assert limit_signs(edges, [0, 30, 30]) == []


def test_a_side_street_does_not_repeat_the_limit_of_the_main_road() -> None:
    side = road(2, 9, [(100.0, 0.0), (100.0, 80.0)])
    edges = [EAST, road(2, 3, [(100.0, 0.0), (200.0, 0.0)]), side]
    signs = limit_signs(edges, [50, 50, 30])
    assert [s.name for s in signs] == ['30']


def test_one_way_street_between_two_way_streets() -> None:
    edges = [
        road(1, 2, [(0.0, 0.0), (100.0, 0.0)]),
        road(2, 3, [(100.0, 0.0), (200.0, 0.0)], 'oneway'),
        road(3, 4, [(200.0, 0.0), (300.0, 0.0)], 'oneway'),
        road(4, 5, [(300.0, 0.0), (400.0, 0.0)]),
    ]
    signs = oneway_signs(edges, ['', 'Rue A', 'Rue A', ''])
    assert [(s.name, round(s.x)) for s in signs] == [('one_way', 108), ('no_entry', 292)]
    # the no-entry sign faces the drivers coming the other way
    assert abs(signs[1].heading) == pytest.approx(math.pi)
    reverse = oneway_signs([edges[0], road(2, 3, edges[1].coords, 'oneway_reverse'), edges[2]], ['', 'B', ''])
    assert ('no_entry', 108) in [(s.name, round(s.x)) for s in reverse]


def test_the_carriageways_of_a_divided_road_have_no_one_way_sign() -> None:
    edges = [
        road(1, 2, [(0.0, 0.0), (100.0, 0.0)]),
        road(2, 3, [(100.0, 0.0), (120.0, -5.0), (200.0, -5.0)], 'oneway'),
        road(4, 2, [(200.0, 5.0), (120.0, 5.0), (100.0, 0.0)], 'oneway'),
    ]
    assert oneway_signs(edges, ['', 'Cours', 'Cours']) == []


def test_who_a_stop_speaks_to() -> None:
    assert priority_way('forward', 10, 100, (True, True)) == 1
    assert priority_way('backward', 90, 100, (True, True)) == -1
    assert priority_way(None, 40, 100, (False, True)) == 1
    assert priority_way(None, 10, 100, (True, True)) == -1


def test_signs_keep_their_distance_the_first_one_wins() -> None:
    signs = [Sign('stop', 0, 0, 0), Sign('30', 1, 0, 0), Sign('50', 5, 0, 0)]
    assert [s.name for s in spaced(signs)] == ['stop', '50']


def test_people_walk_behind_the_cars_and_only_there() -> None:
    detour = detour_of(Car(50, -4.2, 0, 0, 1), EAST)
    assert detour
    beyond = 4.2 + CAR_WIDTH / 2 - 3 + 0.5
    assert (detour.start, detour.end) == pytest.approx((50 - CAR_LENGTH / 2, 50 + CAR_LENGTH / 2))
    assert detour.beyond == pytest.approx(beyond)
    path = detour.path(EAST)
    # from the sidewalk and back to it at 45 degrees, no farther than the car needs
    x0, y0, x1, y1 = path.bounds
    aside = beyond - SIDEWALK
    assert (x0, x1) == pytest.approx((detour.start - aside, detour.end + aside))
    assert (y0, y1) == pytest.approx((-3 - beyond, -3 - SIDEWALK))


def test_nobody_goes_around_a_car_off_the_sidewalk() -> None:
    assert detour_of(Car(50, -8.0, 0, 0, 1), EAST) is None  # in a deep bay: people pass in front of it
    service = road(0, 1, [(0, 0), (100, 0)], cls='service')
    assert detour_of(Car(50, -4.2, 0, 0, 1), service) is None  # nobody walks along a private access


def test_cars_in_a_row_are_passed_in_one_go_unless_a_wall_stands_between() -> None:
    row = [d for x in (62, 50, 56, 90) if (d := detour_of(Car(x, -4.2, 0, 0, 1), EAST))]
    first, last = joined(row, lambda _: True)
    assert (first.start, first.end) == pytest.approx((50 - CAR_LENGTH / 2, 62 + CAR_LENGTH / 2))
    assert last.start == pytest.approx(90 - CAR_LENGTH / 2)
    wall = box(52.8, -7, 53.2, -5.5)  # a corner of a building between the first two cars
    kept = joined(row, lambda d: not d.path(EAST).intersects(wall))
    assert [round(d.start + CAR_LENGTH / 2) for d in kept] == [50, 56, 90]
    assert not any(d.path(EAST).intersects(wall) for d in kept)


def test_spread_finds_what_is_near() -> None:
    spread = Spread()
    spread.add(rectangle(0, 0, 0, 4, 2))
    assert spread.near(rectangle(4.1, 0, 0, 4, 2), 0.2)
    assert not spread.near(rectangle(14, 0, 0, 4, 2), 0.2)


def test_small_helpers() -> None:
    assert chance(1.0, 2.0) == chance(1.0, 2.0) != chance(2.0, 1.0)
    assert 0 <= chance(5.0, 5.0) < 1
    assert points_of([10, 20, 30, 40], 100, 200) == [(101, 202), (103, 204)]


def test_bends_of_a_line_and_the_way_out_of_them() -> None:
    assert bends([(0.0, 0.0), (200.0, 0.0)]) == []
    assert bends([(0.0, 0.0)]) == []
    corner = bends([(0.0, 0.0), (100.0, 0.0), (100.0, 100.0)])
    assert len(corner) == 1
    x0, y0, x1, y1 = corner[0].bounds
    assert (x0, y0, x1) == pytest.approx((75, 0, 100), abs=3)
    assert y1 == pytest.approx(25, abs=3)
