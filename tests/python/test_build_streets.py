"""Unit tests of the tile choice of the parallel tile build (#151)."""

from build_streets import around, lines_by_tile, parse_tiles, tram_details
from shapely import LineString, Point
from trackbed import bridge_edges


def test_parse_tiles_reads_a_list_and_a_rectangle() -> None:
    assert parse_tiles('20_30,21_30') == {(20, 30), (21, 30)}
    assert parse_tiles('22_31:21_30') == {(21, 30), (22, 30), (21, 31), (22, 31)}


def test_around_keeps_the_kept_tiles_near_the_chosen_ones_in_order() -> None:
    kept = [(0, 0), (1, 0), (2, 0), (5, 5), (1, 1)]
    assert around({(1, 0)}, kept, 1) == [(0, 0), (1, 0), (2, 0), (1, 1)]
    assert around({(5, 5)}, kept, 0) == [(5, 5)]


def test_long_lines_are_cut_at_the_tile_edges_and_keep_their_dashes_going() -> None:
    # a line 1.2 km long from x = 100 m, starting 30 m along its chain, over three 500 m tiles
    lines = lines_by_tile([(1, 0, [(100.0, 10.0), (1300.0, 10.0)], 30.0)], 0.0, 0.0)
    assert sorted(lines) == [(0, 0), (1, 0), (2, 0)]
    ((_, _, first, first_start),) = lines[(0, 0)]
    ((_, _, middle, middle_start),) = lines[(1, 0)]
    assert first[0] == (100.0, 10.0) and first_start == 30.0
    assert middle[0] == (500.0, 10.0) and middle_start == 430.0
    # a short line stays whole in its tile
    assert lines_by_tile([(0, 0, [(10.0, 10.0), (20.0, 10.0)], 5.0)], 0.0, 0.0) == {
        (0, 0): [(0, 0, [(10.0, 10.0), (20.0, 10.0)], 5.0)]
    }


def test_poles_of_a_bridge_track_stand_on_its_deck_at_level_1() -> None:
    # a single track on a bridge over a river (tram B over the Isère, #277), then on the ground
    bridge = [0, 1, 1, 1, 0, 0, 1000, 0]
    ground = [1, 2, 1, 0, 1000, 0, 2000, 0]
    tracks = {'edges': [bridge, ground], 'platforms': []}
    *_, poles = tram_details(tracks, 0.0, 0.0)
    placed = [p for tile in poles.values() for p in tile]
    on_bridge = [p for p in placed if p[0] < 100]
    assert on_bridge and all(p[3] == 1 for p in on_bridge)
    assert all(p[3] == 0 for p in placed if p[0] > 100)
    [deck] = bridge_edges([bridge]).edges
    line = LineString(deck.coords)
    assert all(line.distance(Point(p[0], p[1])) < deck.width / 2 for p in on_bridge)
