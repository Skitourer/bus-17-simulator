"""Surveyed levels (ADR 0012): fictitious streets measured at a few spots."""

import numpy as np
from levels import surveyed, with_walls
from streets import Profile, RoadEdge


def street(a: int, b: int, coords: list[tuple[float, float]]) -> tuple[RoadEdge, Profile]:
    """A straight street at 100 m, with a sample every 10 m."""
    s = np.arange(0.0, abs(coords[-1][0] - coords[0][0]) + abs(coords[-1][1] - coords[0][1]) + 1, 10.0)
    return RoadEdge(a, b, 6.0, frozenset(), coords), Profile(s, np.full_like(s, 100.0))


def test_a_street_passes_through_its_spots_and_keeps_its_free_ends() -> None:
    edge, profile = street(1, 2, [(0, 0), (100, 0)])
    (out,) = surveyed([edge], [profile], [[40, 0.4, 96], [60, 0, 96]])
    assert out.at(0) == 100
    assert out.at(20) == 98
    assert out.at(50) == 96
    assert out.at(100) == 100


def test_the_streets_of_a_measured_node_still_meet() -> None:
    (a, pa), (b, pb) = street(1, 2, [(0, 0), (50, 0)]), street(2, 3, [(50, 0), (50, 40)])
    first, second = surveyed([a, b], [pa, pb], [[50, 0, 103]])
    assert first.at(50) == second.at(0) == 103
    assert first.at(0) == second.at(40) == 100


def test_the_track_beside_a_measured_one_does_not_move() -> None:
    edge, profile = street(1, 2, [(0, 3), (100, 3)])
    assert surveyed([edge], [profile], [[50, 0, 90]])[0] is profile
    assert surveyed([edge], [profile], [])[0] is profile


def test_only_a_street_measured_along_its_length_is_walled() -> None:
    ramp, _ = street(1, 2, [(0, 0), (50, 0)])
    joined, _ = street(2, 3, [(50, 0), (50, 40)])
    marked = with_walls([ramp, joined], [[10, 0, 101], [50, 0, 103]])
    assert [e.walled for e in marked] == [True, False]
    assert not any(e.walled for e in with_walls([ramp], []))
