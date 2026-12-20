"""Unit tests of the world audit (#176), on fictitious tiles, decks and roads only."""

import numpy as np
from audit import (
    BUS_HEADROOM,
    COARSE_MARGIN,
    COARSE_SINK,
    DECOR_CLEARANCE,
    TUNNEL_VAULT,
    Deck,
    Finding,
    Grid,
    HeightLookup,
    Place,
    buried_decks,
    coarse_above,
    deck_ends,
    decor_on_roads,
    decor_on_tracks,
    invalid_heights,
    low_clearances,
    narrow_decks,
    open_tunnels,
    places,
    rails_off_decks,
    reports_found,
    seam_gaps,
    steep_roads,
    sunk_coarse,
    track_slopes,
    uncovered_water,
)
from shapely import LineString, MultiPolygon, Polygon, box

N = 21  # 100 m tiles on a 5 m grid


def flat(z: float = 200.0, ox: float = 0.0, oy: float = 0.0) -> Grid:
    """A flat 100 m tile."""
    return Grid(ox, oy, 5.0, np.full((N, N), z))


def tilted(slope_y: float, ox: float = 0.0, oy: float = 0.0) -> Grid:
    """A 100 m tile rising northwards by `slope_y` m/m."""
    ys = oy + np.arange(N, dtype=np.float64) * 5.0
    return Grid(ox, oy, 5.0, np.repeat((200.0 + slope_y * ys)[:, None], N, axis=1))


def kinds(found: list[Finding]) -> set[str]:
    return {f.kind for f in found}


def deck(z0: float, z1: float, x0: float = 0.0, x1: float = 100.0, y: float = 50.0) -> Deck:
    """A 7 m wide deck from x0 to x1 along y, its height linear from z0 to z1."""
    xs = np.linspace(x0, x1, 11)
    return Deck(3.5, np.stack([xs, np.full(11, y), np.linspace(z0, z1, 11)], axis=1))


def lookup(*grids: Grid, terraces: list[Deck] | None = None) -> HeightLookup:
    return HeightLookup(
        {(round(g.ox / 100), round(g.oy / 100)): g for g in grids}, 100.0, 0.0, 0.0, terraces or []
    )


def test_grid_heights_follow_the_drawn_triangles() -> None:
    h = np.zeros((N, N))
    h[1, 1] = 5.0  # north-east corner of the first cell
    g = Grid(0.0, 0.0, 5.0, h)
    # on the diagonal both triangles agree; below it only the south-east triangle sees the corner
    assert g.at(np.array([2.5, 4.0]), np.array([2.5, 1.0])).tolist() == [2.5, 1.0]
    assert g.at(np.array([1.0]), np.array([4.0]))[0] == 1.0


def test_invalid_heights_are_counted_once_per_tile() -> None:
    g = flat()
    g.heights[3, 4] = np.nan
    g.heights[5, 5] = 9000.0
    [found] = invalid_heights(g)
    assert (found.kind, found.x, found.y, found.value) == ('invalid_height', 20.0, 15.0, 2.0)
    assert invalid_heights(flat()) == []


def test_seams_report_the_steps_between_neighbours_only() -> None:
    west, east = flat(), flat(ox=100.0)
    east.heights[4, 0] = 201.0
    found = seam_gaps(west, east, west, flat(200.02, oy=100.0))
    assert [(f.x, f.y, f.value) for f in found] == [(100.0, 20.0, 1.0)]
    assert seam_gaps(west, None, west, None) == []


def test_steep_ground_counts_only_under_the_carriageway() -> None:
    g = flat()
    g.heights[10, 10] = 210.0  # a 10 m spike
    road = box(40, 40, 60, 60)
    found = steep_roads(g, road)
    assert found and kinds(found) == {'steep_road'}
    assert all(40 <= f.x <= 60 for f in found)
    assert steep_roads(g, box(0, 0, 20, 20)) == []
    assert steep_roads(tilted(0.2), road) == []
    assert steep_roads(g, Polygon()) == []


def test_tracks_tilted_across_or_too_steep_along() -> None:
    east = [LineString([(10, 50), (90, 50)])]
    assert kinds(track_slopes(tilted(0.05), east)) == {'track_tilt'}
    north = [LineString([(50, 10), (50, 90)])]
    assert kinds(track_slopes(tilted(0.12), north)) == {'track_grade'}
    assert track_slopes(tilted(0.06), north) == []
    assert track_slopes(tilted(0.05), [LineString([(10, 50), (15, 50)])]) == []


def test_decor_inside_the_clearance_of_a_track() -> None:
    rails = [LineString([(0, 0), (100, 0)])]
    near = box(10, 0.5, 20, 10)
    far = box(10, 3, 20, 10)
    trees = np.array([[30.0, 1.0], [30.0, 4.0]])
    poles = np.array([[40.0, -0.5]])
    platforms = [box(50, 1.0, 60, 4), box(70, 1.5, 80, 4)]
    found = decor_on_tracks(rails, [near, far], trees, poles, platforms)
    assert sorted((f.kind, round(f.value, 2)) for f in found) == [
        ('building_on_track', round(DECOR_CLEARANCE - 0.5, 2)),
        ('platform_on_track', 0.2),
        ('pole_on_track', round(DECOR_CLEARANCE - 0.5, 2)),
        ('tree_on_track', round(DECOR_CLEARANCE - 1.0, 2)),
    ]
    [crossed] = decor_on_tracks(rails, [box(10, -5, 20, 5)], np.empty((0, 2)), np.empty((0, 2)), [])
    assert (crossed.x, crossed.y) == (15.0, 0.0)
    assert decor_on_tracks([], [near], trees, poles, platforms) == []


def test_trees_and_buildings_on_the_carriageway() -> None:
    road = box(0, 0, 100, 10)
    trees = np.array([[50.0, 5.0], [50.0, 9.8], [50.0, 20.0]])
    found = decor_on_roads(road, [box(10, 8, 20, 20), box(30, 9.9, 40, 20)], trees)
    assert sorted((f.kind, round(f.value, 1)) for f in found) == [
        ('building_on_road', 20.0),
        ('tree_on_road', 5.0),
    ]
    assert decor_on_roads(Polygon(), [], trees) == []


def test_wet_triangles_must_be_covered_by_water_or_dry_land() -> None:
    g = flat()
    m = N - 1
    cell = 2 * m + 3  # the cell at (15, 10)
    wet = [cell, m * m + cell]  # its two triangles
    assert uncovered_water(g, wet, box(15, 10, 20, 15)) == []
    found = uncovered_water(g, wet, box(15, 10, 20, 12.5))
    assert [round(f.value, 2) for f in found] == [3.12, 9.38]
    assert uncovered_water(g, [], MultiPolygon()) == []


def test_the_coarse_terrain_is_sunk_under_the_tiles_and_may_still_show() -> None:
    coarse = Grid(-600.0, -600.0, 300.0, np.full((5, 5), 220.0))
    heights = lookup(flat(200.0))
    sunk = sunk_coarse(coarse, heights.lowest)
    assert sunk.heights[2, 2] == 220.0 - COARSE_SINK
    assert sunk.heights[0, 0] == 220.0
    assert coarse_above(flat(200.0), sunk) == []
    high = sunk_coarse(Grid(-600.0, -600.0, 300.0, np.full((5, 5), 400.0)), heights.lowest)
    assert high.heights[2, 2] == 200.0 - COARSE_MARGIN
    [found] = coarse_above(flat(200.0), coarse)
    assert found.kind == 'coarse_above' and found.value == 20.0


def test_lowest_ground_of_the_tiles_in_a_rectangle() -> None:
    ground = flat(200.0)
    ground.heights[4, 6] = 150.0  # (30, 20)
    heights = lookup(ground, flat(180.0, ox=100.0))
    assert heights.lowest(0, 0, 50, 50) == 150.0
    assert heights.lowest(31, 21, 34, 24) == 150.0
    assert heights.lowest(50, 50, 150, 90) == 180.0
    assert heights.lowest(500, 500, 600, 600) is None


def test_deck_ends_meet_the_ground_another_deck_or_a_terrace() -> None:
    ground = flat(200.0)
    ramp = deck(200.0, 206.0, 0.0, 50.0)
    span = deck(206.0, 206.0, 50.0, 90.0)
    terrace = Deck(3.0, np.array([[90.0, 50.0, 206.2], [99.0, 50.0, 206.2]]))
    assert deck_ends([ramp, span], lookup(ground, terraces=[terrace])) == []
    [hanging] = deck_ends([ramp, span], lookup(ground))
    assert (hanging.x, hanging.y, hanging.value) == (90.0, 50.0, 6.0)
    # going on into a tunnel, out of sight
    assert deck_ends([ramp, span], lookup(ground), [(90.0, 50.5)]) == []


def test_decks_under_the_ground() -> None:
    found = buried_decks([deck(199.0, 201.0)], lookup(flat(200.0)))
    assert [(f.kind, f.x, round(f.value, 1)) for f in found] == [
        ('deck_buried', 10.0, 0.8),
        ('deck_buried', 20.0, 0.6),
    ]
    assert buried_decks([deck(205.0, 205.0)], lookup(flat(200.0))) == []


def floor_under(ground: list[float]) -> tuple[list[Deck], HeightLookup]:
    """A tunnel floor at 200 m along y = 52.5, one point every 5 m, and a ground grid rising to `ground`
    (one height per point, in m over the floor) along that row of the grid."""
    xs = np.arange(len(ground), dtype=np.float64) * 5.0
    tunnel = Deck(3.0, np.stack([xs, np.full(len(xs), 52.5), np.full(len(xs), 200.0)], axis=1))
    heights = np.full((N, N), 200.0)
    heights[10, : len(ground)] = heights[11, : len(ground)] = 200.0 + np.asarray(ground)
    return [tunnel], lookup(Grid(0.0, 0.0, 5.0, heights))


def test_tunnel_vaults_above_the_ground() -> None:
    cover = TUNNEL_VAULT + 1.0
    # under the hill from mouth to mouth, the ramp of the ground behind each mouth included
    assert open_tunnels(*floor_under([0.0, 0.5, cover, cover, cover, 1.0, 0.0])) == []
    # under a road, then 15 m at grade to the far mouth (Champ Roman, edge 7593)
    found = open_tunnels(*floor_under([0.0, cover, cover, 0.1, 0.1, 0.1, 0.0]))
    assert [(f.kind, f.x) for f in found] == [
        ('tunnel_open', 17.5),
        ('tunnel_open', 22.5),
        ('tunnel_open', 27.5),
    ]
    assert round(found[0].value, 2) == round(TUNNEL_VAULT - 0.1, 2)
    # 10 m at grade behind a mouth: two cells, longer than the ground grid needs to climb over a headwall
    found = open_tunnels(*floor_under([0.0, 0.1, 0.2, cover, cover, cover, 0.0]))
    assert [f.x for f in found] == [2.5, 7.5]
    # a floor at grade from end to end
    assert len(open_tunnels(*floor_under([0.0, 0.1, 0.0]))) == 2


def test_roads_under_a_bridge_need_room_for_a_bus() -> None:
    heights = lookup(flat(200.0))
    road = LineString([(50, 0), (50, 100)])
    [found] = low_clearances([deck(202.0, 202.0)], [road], heights)
    assert (found.x, found.y) == (50.0, 50.0)
    assert found.value == BUS_HEADROOM - 2.0
    assert low_clearances([deck(206.0, 206.0)], [road], heights) == []
    # a road crossing next to the end joins the ramp
    assert low_clearances([deck(202.0, 202.0)], [LineString([(5, 0), (5, 100)])], heights) == []
    # a road along the deck, and off the tiles
    along = LineString([(30, 50), (60, 50)])
    assert all(30 <= f.x <= 60 for f in low_clearances([deck(202.0, 202.0)], [along], heights))
    assert low_clearances([deck(202.0, 202.0, 200, 300)], [LineString([(250, 0), (250, 100)])], heights) == []


def test_bridge_tracks_stay_on_their_deck() -> None:
    bridges = [deck(206.0, 206.0)]
    assert rails_off_decks([LineString([(10, 51), (90, 51)])], bridges) == []
    found = rails_off_decks([LineString([(10, 55), (90, 55)])], bridges)
    assert found and all(abs(f.value - 1.5) < 1e-9 for f in found)
    assert rails_off_decks([], bridges) == []


def test_places_merge_close_findings_of_one_kind_around_the_worst() -> None:
    found = [
        Finding('seam', 0, 0, 1.0),
        Finding('seam', 10, 0, 3.0),
        Finding('seam', 100, 0, 2.0),
        Finding('hole', 5, 0, 4.0),
    ]
    assert [(p.kind, p.x, p.value, p.count) for p in places(found)] == [
        ('seam', 10, 3.0, 2),
        ('seam', 100, 2.0, 1),
        ('hole', 5, 4.0, 1),
    ]


def test_height_lookup() -> None:
    terrace = Deck(2.0, np.array([[10.0, 10.0, 210.0], [30.0, 10.0, 210.0]]))
    heights = lookup(flat(200.0), terraces=[terrace])
    assert heights.at(20, 10) == 200.0
    assert heights.at(500, 500) is None
    assert heights.on_terrace(np.array([20.0, 20.0]), np.array([10.0, 50.0])).tolist() == [True, False]


def test_player_reports_are_matched_with_the_audit_places() -> None:
    found = [audit_place('seam', 0, 0), audit_place('deck_end', 20, 0), audit_place('seam', 500, 0)]
    assert reports_found([(5.0, 0.0), (300.0, 0.0)], found) == [['deck_end', 'seam'], []]


def audit_place(kind: str, x: float, y: float) -> Place:
    return Place(kind, x, y, 1.0, 1)


def test_decks_narrower_than_their_road() -> None:
    bridge = deck(210.0, 210.0)  # half width 3.5, from x 0 to 100 at y 50
    same = box(-20.0, 46.5, 120.0, 53.5)
    wider = box(-20.0, 45.0, 120.0, 55.0)
    junction = box(-20.0, 20.0, 120.0, 80.0)
    assert narrow_decks([bridge], same) == []
    found = narrow_decks([bridge], wider)
    assert [(f.kind, round(f.x), round(f.value, 1)) for f in found] == [
        ('deck_narrow', 0, 3.0),
        ('deck_narrow', 100, 3.0),
    ]
    assert narrow_decks([bridge], junction) == []
