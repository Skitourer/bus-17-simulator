"""Tests of the train tracks: their kinds, their heights and their pieces (tools/railways.py)."""

import numpy as np
from railways import (
    AT_GRADE,
    BALLAST,
    BALLAST_HEIGHT,
    BRIDGE,
    BRIDGE_RISE,
    CROSSING,
    CROSSING_GRADE,
    EMBANKMENT,
    SAMPLE_STEP,
    TRAM_RISE,
    Network,
    cleared,
    conflicts,
    highest_road,
    kinds,
    links,
    lowered,
    pieces,
    raised,
    sampled,
    simplified,
    spread,
    track_heights,
)
from shapes import BoolArray, FloatArray

LENGTH = 400.0


def straight(*offsets: float) -> Network:
    """Parallel tracks along x, at the given y."""
    return sampled([(2 * k, 2 * k + 1, [(0.0, y), (LENGTH, y)]) for k, y in enumerate(offsets)])


def between(net: Network, x0: float, x1: float) -> BoolArray:
    return np.asarray((net.x >= x0) & (net.x <= x1))


def flat(net: Network, z: float = 200.0) -> FloatArray:
    return np.full(len(net.x), z)


def nowhere(net: Network) -> BoolArray:
    return np.zeros(len(net.x), dtype=bool)


def grades(net: Network, z: FloatArray) -> FloatArray:
    a, b = links(net)
    return np.asarray(np.abs(z[a] - z[b]) / np.hypot(net.x[a] - net.x[b], net.y[a] - net.y[b]))


def test_tracks_share_the_sample_of_their_switch() -> None:
    net = sampled([(1, 2, [(0, 0), (10, 0)]), (2, 3, [(10, 0), (20, 0)]), (2, 4, [(10, 0), (20, 3)])])
    assert net.chains[0][-1] == net.chains[1][0] == net.chains[2][0]
    assert np.hypot(np.diff(net.x[net.chains[0]]), 0).max() <= SAMPLE_STEP
    assert all(len(side) == 0 for side in links(sampled([])))


def test_spread_loses_height_along_the_tracks() -> None:
    net = straight(0)
    start = np.where(net.x == 0, 10.0, -np.inf)
    seen = spread(net, start, 0.02)
    assert np.allclose(seen, 10 - 0.02 * net.x)


def test_a_track_on_a_road_is_a_crossing_except_at_the_end_of_a_bridge() -> None:
    net = straight(0)
    kind = kinds(
        net,
        between(net, 100, 110),
        between(net, 95, 115) | between(net, 200, 210),
        nowhere(net),
        nowhere(net),
    )
    assert set(kind[between(net, 95, 115)]) == {BRIDGE}
    assert set(kind[between(net, 200, 210)]) == {CROSSING}
    assert set(kind[between(net, 0, 90)]) == {BALLAST}


def test_only_a_rise_above_the_precision_of_the_bd_topo_makes_an_embankment() -> None:
    ground = np.full(4, 200.0)
    z = raised(ground, np.array([np.nan, 200 + AT_GRADE, 200 + EMBANKMENT, 190.0]))
    assert np.allclose(
        z, [200 + BALLAST_HEIGHT, 200 + BALLAST_HEIGHT, 200 + EMBANKMENT, 200 + BALLAST_HEIGHT]
    )


def test_a_crossing_is_flush_with_its_road_and_the_track_leaves_it_gently() -> None:
    net = straight(0)
    kind = np.where(between(net, 200, 210), CROSSING, BALLAST)
    mapped = np.where(between(net, 190, 220), 200.0, 203.0)
    z = track_heights(net, kind, flat(net), flat(net), mapped)
    assert np.allclose(z[kind == CROSSING], 200)
    assert z[0] > 202.5
    assert grades(net, z).max() < 2 * CROSSING_GRADE


def test_a_bridge_of_unknown_height_hangs_between_its_ends() -> None:
    net = straight(0)
    bridge = between(net, 100, 300)
    ground = np.where(bridge, 190.0, 200.0)
    z = track_heights(net, np.where(bridge, BRIDGE, BALLAST), ground, ground, np.full(len(net.x), np.nan))
    assert np.allclose(z, 200 + BALLAST_HEIGHT, atol=0.1)


def test_the_track_climbs_a_bump_of_the_ground_without_a_step() -> None:
    net = straight(0)
    ground = np.where(between(net, 195, 205), 203.0, 200.0)
    z = track_heights(net, np.full(len(net.x), BALLAST), ground, ground, np.full(len(net.x), np.nan))
    assert (z >= ground).all()
    assert grades(net, z).max() < 0.06


def test_two_tracks_side_by_side_lie_at_one_height() -> None:
    net = straight(0, 4)
    ground = np.where(net.y > 2, 200.6, 200.0)
    z = track_heights(net, np.full(len(net.x), BALLAST), ground, ground, np.full(len(net.x), np.nan))
    first, second = (z[c] for c in net.chains)
    assert np.abs(first - second).max() < 0.4


def test_a_low_bridge_rises_over_the_road_and_the_track_comes_back_down() -> None:
    net = straight(0)
    bridge = between(net, 195, 205)
    kind = np.where(bridge, BRIDGE, BALLAST)
    z = cleared(net, flat(net, 202), kind, np.where(bridge, 200 + BRIDGE_RISE, np.nan))
    assert (z[bridge] >= 200 + BRIDGE_RISE).all()
    assert z[0] < 202.2
    high = flat(net, 210)
    assert np.allclose(cleared(net, high, kind, np.where(bridge, 200 + BRIDGE_RISE, np.nan)), high, atol=0.01)


def test_pieces_are_cut_where_the_kind_changes_and_when_too_long() -> None:
    kind = np.array([BALLAST] * 6 + [CROSSING] * 2 + [BALLAST] * 2)
    assert pieces(kind, 3) == [(BALLAST, 0, 3), (BALLAST, 3, 5), (CROSSING, 5, 8), (BALLAST, 8, 9)]


def test_simplified_keeps_the_points_that_matter() -> None:
    x = np.arange(5.0)
    y = np.zeros(5)
    assert simplified(x, y, y, 0.05, 0.02) == [0, 4]
    assert simplified(x, y, np.array([0, 0, 0.1, 0, 0]), 0.05, 0.02) == [0, 1, 2, 3, 4]
    assert simplified(x, np.array([0, 0, 1.0, 2, 3]), y, 0.05, 0.02) == [0, 1, 4]


def test_a_train_bridge_leaves_room_for_the_trams_and_their_wire() -> None:
    # south of the Gare de Grenoble: the tracks 1.9 m above the trams of lines A and B
    net = straight(0)
    bridge, on_tram = between(net, 195, 205), between(net, 192, 208)
    kind = kinds(net, bridge, nowhere(net), on_tram, nowhere(net))
    assert set(kind[on_tram]) == {BRIDGE}
    needed = np.where(on_tram, 200 + TRAM_RISE, np.nan)
    none = np.full(len(net.x), np.nan)
    low = flat(net, 201.9)
    assert conflicts(low, kind, needed, none).sum() == on_tram.sum()
    z = cleared(net, low, kind, needed)
    assert not conflicts(z, kind, needed, none).any()
    assert z[0] < 202.3


def test_a_track_passes_under_a_tram_deck_the_terrain_reaches() -> None:
    # line A over the railway: the terrain fills the cutting up to the deck
    net = straight(0)
    ground = 200 + 6 * np.clip(1 - np.abs(net.x - 200) / 80, 0, 1)
    deck = np.where(between(net, 195, 205), 206.5, np.nan)
    kind = np.full(len(net.x), BALLAST)
    nothing = np.full(len(net.x), np.nan)
    over = track_heights(net, kind, ground, ground, flat(net))
    assert conflicts(over, kind, nothing, deck).any()
    z = lowered(net, over, kind, flat(net), deck)
    assert not conflicts(z, kind, nothing, deck).any()
    assert np.allclose(z[~np.isnan(deck)], 200)
    assert np.allclose(z[[0, 1]], over[[0, 1]])


def test_the_end_of_a_road_bridge_over_the_railway_is_no_level_crossing() -> None:
    net = straight(0)
    kind = kinds(net, nowhere(net), between(net, 100, 110), nowhere(net), between(net, 104, 106))
    assert set(kind) == {BALLAST}


def test_a_bridge_clears_the_highest_side_of_a_road_on_a_hillside() -> None:
    # three rows across the deck: the road climbs to the left, and is missing under the last sample
    height = np.array([[10.0, 12.0, 9.0], [10.0, 11.0, 9.0], [10.0, 10.0, 9.0]])
    on_road = np.array([[False, True, False], [True, True, False], [True, True, False]])
    top = highest_road(height, on_road)
    assert top[:2].tolist() == [10.0, 12.0]
    assert np.isnan(top[2])
