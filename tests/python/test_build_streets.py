"""Unit tests of the tile choice of the parallel tile build (#151)."""

from build_streets import around, parse_tiles


def test_parse_tiles_reads_a_list_and_a_rectangle() -> None:
    assert parse_tiles('20_30,21_30') == {(20, 30), (21, 30)}
    assert parse_tiles('22_31:21_30') == {(21, 30), (22, 30), (21, 31), (22, 31)}


def test_around_keeps_the_kept_tiles_near_the_chosen_ones_in_order() -> None:
    kept = [(0, 0), (1, 0), (2, 0), (5, 5), (1, 1)]
    assert around({(1, 0)}, kept, 1) == [(0, 0), (1, 0), (2, 0), (1, 1)]
    assert around({(5, 5)}, kept, 0) == [(5, 5)]
