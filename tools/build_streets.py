"""Builds data/grenoble/tiles/: 500 m tiles of ground shaped by the roads, carriageway outlines and bridges.

Usage:  uv run python tools/build_streets.py      (after build_terrain.py and build_roads.py)
Geometry: see tools/streets.py and ADR 0003. All coordinates in decimetres.

  tiles/index.json  { "x0", "y0", "size": 500, "step": 5, "nx", "ny", "tiles": ["i_j", ...] }   tile (i, j)
                    covers [x0 + i size, x0 + (i+1) size] x [y0 + j size, y0 + (j+1) size]; only the tiles
                    of the corridor around the lines exist (tools/lines.py, ADR 0010)
  tiles/t_i_j.json  { "ground": [z, ...]          (n x n heights, row by row from south, n = size/step + 1),
                      "road": [[ring, hole, ...], ...]   (carriageway cut along the ground triangles;
                                                         rings [x, y, ...] relative to the tile origin),
                      "bridges": [[width, x, y, z, x, y, z, ...], ...] (x, y relative to the tile origin),
                      "tunnels": [[edge, width, x, y, z, ...], ...]   (floors of the tunnels and
                                 underpasses: their edge in roads.json, then like "bridges"; see
                                 tools/overpasses.py),
                      "terraces": [[width, x, y, z, ...], ...]   (roads held up by a retaining wall above a
                                  lower road, like "bridges"; see tools/terraces.py),
                      "sidewalks": [[ring, ...], ...]   (like "road"),
                      "kerbs": [[x, y, ...], ...]   (carriageway outline along sidewalks),
                      "centre_lines": [[x, y, ...], ...]   (dashed, stopped before junctions),
                      "lane_lines": [[kind, level, x, y, ...], ...]   (dashed lines between the lanes,
                                    and the centre lines on the bridges, in the tunnels and the
                                    country; kind 0 T'1 in town, 1 T1; level 0 ground, 1 bridge deck,
                                    2 tunnel; see streets.LineKind and streets.LEVELS),
                      "barriers": [[kind, level, x, y, ...], ...]   (expressway crash barriers on the
                                  ground and the decks; kind 0 concrete wall, 1 steel rail; see
                                  streets.BarrierKind),
                      "edge_lines": [[kind, level, x, y, ...], ...]   (expressway edge lines; kind 0
                                    continuous, 1 long dashes along the hard shoulder),
                      "lane_starts", "edge_starts": [d, ...]   (for each lane and edge line, how far
                                    along its chain of edges it starts, in dm: its dashes go on from the
                                    edge before; see streets.chain_starts),
                      "crossings": [[x, y, x, y, x, y, x, y], ...]   (zebra stripes),
                      "buildings": [[height, kind, style, roof_rise, roof_shape, x, y, ...], ...]   (see
                                         build_buildings.py; clipped off the carriageway, CCW),
                      "lintels": [[height, kind, style, 0, 0, base, x, y, ...], ...]   (parts of buildings
                                  over a passage, drawn from `base` above the ground to `height`),
                      "portals": [[x, y, heading, width], ...]   (tunnel mouths; heading into the tunnel
                                                                  in milliradians),
                      "trees": [x, y, ...]   (OSM and seeded, off roads and buildings),
                      "water": [[ring, ...], ...]   (water areas cut along the ground triangles, like "road"),
                      "water_level": [z, ...]   (n x n water surface, like "ground"; [] without water),
                      "holes": [k, ...]   (ground triangles left out over the tunnel mouths,
                                     numbered like "wet"; see tools/overpasses.py),
                      "mouth_ground": [[ring, ...], ...]   (parts of the holes outside the tunnels, drawn
                                                            instead of them; only where there are some),
                      "wet": [k, ...]   (ground triangles under water, not drawn: k < (n-1)^2 is the first
                                         triangle of cell k, else the second of cell k - (n-1)^2),
                      "dry": [[ring, ...], ...]   (dry parts of the wet triangles, drawn instead of them),
                      "banks": [[x, y, ...], ...]   (water edges, where quay walls stand),
                      "rails": [[x, y, ...], ...]   (axes of the tram tracks on the ground, #79),
                      "platforms": [[x, y, ...], ...]   (tram platforms: outlines, or lines for narrow ones),
                      "bridge_rails": [[x, y, ...], ...]   (axes of the tram tracks on bridges, #155),
                      "poles": [[x, y, heading(, 1)], ...]   (overhead-line poles; heading of the track in
                                                         milliradians; 1 last on a bridge) }
Tram tracks: tools/tracks.py, data/grenoble/tracks.json (ADR 0016).
Water: see tools/water.py and ADR 0005.
"""

import argparse
import glob
import math
import os
from collections import defaultdict
from collections.abc import Callable, Iterable
from concurrent.futures import ProcessPoolExecutor
from dataclasses import dataclass, field, replace
from typing import Any

import numpy as np
from buildings import RECORD_HEAD
from geo import Point
from levels import surveyed, with_walls
from lines import TILE, corridor, tiles_in, world_routes
from overpasses import (
    covered_ground,
    dig_underpasses,
    ground_around,
    join_bridge_ends,
    opened_triangles,
    over_tunnels,
    separate_levels,
    tunnel_openings,
    uncovered_tunnels,
    under_decks,
    underpass_crossings,
)
from overpasses import crossings as bridge_crossings
from shapely import LineString, MultiLineString, MultiPoint, MultiPolygon, Polygon, box, union_all
from shapely import Point as ShapelyPoint
from shapely.geometry.base import BaseGeometry
from shapes import FloatArray, clip, coordinates, distances, interpolate, points, polygon_parts
from sources import CACHE, ROOT, progress, read_json, write_json
from streets import (
    BUILDING_CLEARANCE,
    PASSAGE_CLEARANCE,
    PROFILE_STEP,
    SIDEWALK,
    TREE_CLEARANCE,
    DashedLine,
    Marking,
    Profile,
    RoadEdge,
    RoadHeights,
    TerrainGrid,
    barriers,
    carriageway,
    centre_lines,
    clear_trees,
    clip_building,
    crossings,
    deck_area,
    deck_line,
    edge_lines,
    flat_vertices,
    grid_triangles,
    junction_radii,
    keep_out_zone,
    kerb_lines,
    lane_lines,
    lintels,
    load_edges,
    natural_profiles,
    over_tram_stop,
    passage_zone,
    rings_of,
    road_cross_slopes,
    road_pieces,
    road_profiles,
    sample_positions,
    seeded_trees,
    shaped_ground,
    sidewalk_zone,
    tunnel_portals,
)
from terraces import (
    BELOW_REACH,
    footprint,
    level_terraces,
    split_edges,
    terrace_record,
    terrace_runs,
    terraced_ground,
    track_terraces,
)
from trackbed import (
    BESIDE_GAP,
    POLE_OFFSET,
    bed_zone,
    bridge_edges,
    deck_ends,
    deck_profiles,
    end_decks,
    grid_height,
    poles_off_decks,
    raised_deck_ends,
    raised_roads,
    report_tilts,
    track_edges,
    track_ground,
    track_nodes,
    track_profiles,
    track_tilts,
)
from tracks import pole_positions, split_line
from water import shore_lines, tile_water_level, water_area, water_cut

DATA = os.path.join(ROOT, 'data', 'grenoble')
OUT = os.path.join(DATA, 'tiles')
SURVEY = os.path.join(ROOT, 'tools', 'surveyed_levels.json')
STEP = 5  # m between ground heights (#92: closer than the hairpins and stacked roads of the hillsides)
TREE_SEED = 5
# m/m: the cross slope reported by the build check; French roads have a 2.5 % cross fall, up to 7 % of
# superelevation in bends (SETRA, ARP 1994), so a steeper triangle under a road is a defect (#76)
CROSS_SLOPE_MAX = 0.07
JUNCTION_MARGIN = 10.0  # m around a junction where the slope of a side street is no cross slope
ROUTE_REACH = 6.0  # m from the route of a line: the triangle is under the bus
RAIL_PIECE = 50.0  # m: tram tracks are cut into pieces of this length, each stored in the tile of its start
# overhead-line poles: about every 30 m on French tramways (masts carry the contact wire and the feeders),
# outside the track, clear of the 2.65 m wide trams
POLE_SPACING = 30.0
POLE_CLEARANCE = 1.6  # m from any other track axis: half a 2.65 m tram and half a 0.25 m pole (#179)
TRACK_CLEARANCE = 2.0  # m from a track axis kept free of buildings and trees: half a 2.65 m tram and a margin
RAILWAY_TREE_CLEARANCE = 4.0  # m from a train track axis kept free of trees: the clearing along a railway
TERRACE_JUNCTION_MARGIN = 2.0  # m around a junction surface kept free of terraces (#108)
# --tiles: the tiles around the chosen ones whose tilted roads choose the terraces (a terrace is a road
# stretch of a few hundred metres at most)
TERRACE_TILE_MARGIN = 1
MAX_WORKERS = 12  # worker processes at most: each holds a copy of the world


def dm(v: float) -> int:
    return round(v * 10)


def bridge_record(e: RoadEdge, prof: Profile, ox: float, oy: float) -> list[int]:
    """[width, x, y, z, ...] of a deck; the heights follow the edge profile at the same share of the length,
    the deck line of an expressway being shifted sideways (deck_line)."""
    line, half = deck_line(e)
    length = LineString(e.coords).length
    s = sample_positions(length, PROFILE_STEP)
    xs, ys = coordinates(interpolate(line, s * (line.length / length)))
    rec = [dm(2 * half)]
    for x, y, si in zip(xs, ys, s, strict=True):
        rec += [dm(float(x) - ox), dm(float(y) - oy), dm(prof.at(float(si)))]
    return rec


type TileKey = tuple[int, int]


def tile_of(x: float, y: float, bx0: float, by0: float) -> TileKey:
    return int((x - bx0) // TILE), int((y - by0) // TILE)


def flat_dm(coords: list[Point], ox: float, oy: float) -> list[int]:
    return [v for x, y in coords for v in (dm(x - ox), dm(y - oy))]


def track_zone(tracks: dict[str, Any], clearance: float) -> BaseGeometry:
    """Area within `clearance` m of the tram tracks on the ground: no building or tree stands on it."""
    lines = [
        LineString([(record[k] / 10, record[k + 1] / 10) for k in range(4, len(record), 2)])
        for record in tracks['edges']
        if record[3] == 0
    ]
    return union_all([line.buffer(clearance, quad_segs=2) for line in lines])


def platform_zone(tracks: dict[str, Any]) -> BaseGeometry:
    """Area of the tram platforms: people wait there, no building stands on it (#348)."""
    return union_all(
        [
            Polygon([(flat[k] / 10, flat[k + 1] / 10) for k in range(0, len(flat), 2)]).buffer(0)
            for flat in tracks['platforms']
        ]
    )


def railway_zone(axes: list[list[float]]) -> BaseGeometry:
    """The train tracks of map.json and RAILWAY_TREE_CLEARANCE m on each side: no tree grows there."""
    return union_all(
        [
            LineString(list(zip(flat[::2], flat[1::2], strict=True))).buffer(
                RAILWAY_TREE_CLEARANCE, quad_segs=2
            )
            for flat in axes
        ]
    )


type ByTile = dict[TileKey, list[list[Point]]]


def tram_details(
    tracks: dict[str, Any], bx0: float, by0: float
) -> tuple[ByTile, ByTile, ByTile, dict[TileKey, list[list[float]]]]:
    """Tram track axes on the ground and on bridges (in pieces), platforms and overhead-line poles (with the
    level of their track), grouped by tile."""
    rails: list[tuple[list[Point], bool]] = []
    bridge_rails: list[tuple[list[Point], bool]] = []
    poles: defaultdict[TileKey, list[list[float]]] = defaultdict(list)
    axes = union_all(
        [
            LineString([(record[k] / 10, record[k + 1] / 10) for k in range(4, len(record), 2)])
            for record in tracks['edges']
        ]
    )
    for record in tracks['edges']:
        coords = [(record[k] / 10, record[k + 1] / 10) for k in range(4, len(record), 2)]
        if record[3] == 2:
            continue  # in a tunnel: not drawn
        pieces = [(piece, False) for piece in split_line(coords, RAIL_PIECE)]
        if record[3] == 0:
            rails += pieces
        else:
            bridge_rails += pieces
        for x, y, heading in pole_positions(coords, POLE_SPACING, POLE_OFFSET, axes, POLE_CLEARANCE):
            poles[tile_of(x, y, bx0, by0)].append([x, y, heading, record[3]])
    outlines = [
        ([(flat[k] / 10, flat[k + 1] / 10) for k in range(0, len(flat), 2)], True)
        for flat in tracks['platforms']
    ]
    return (
        group_by_tile(rails, bx0, by0),
        group_by_tile(bridge_rails, bx0, by0),
        group_by_tile(outlines, bx0, by0),
        poles,
    )


def group_by_tile(
    shapes: list[tuple[list[Point], bool]], bx0: float, by0: float
) -> dict[TileKey, list[list[Point]]]:
    """Shapes grouped by the tile of their first point (lines) or of their centre (polygons)."""
    out: defaultdict[TileKey, list[list[Point]]] = defaultdict(list)
    for coords, is_polygon in shapes:
        x = sum(p[0] for p in coords) / len(coords) if is_polygon else coords[0][0]
        y = sum(p[1] for p in coords) / len(coords) if is_polygon else coords[0][1]
        out[tile_of(x, y, bx0, by0)].append(coords)
    return out


def markings_by_tile(markings: list[Marking], bx0: float, by0: float) -> dict[TileKey, list[Marking]]:
    """Marking lines grouped by the tile of their first point."""
    out: defaultdict[TileKey, list[Marking]] = defaultdict(list)
    for marking in markings:
        x, y = marking[2][0]
        out[tile_of(x, y, bx0, by0)].append(marking)
    return out


def lines_by_tile(lines: list[DashedLine], bx0: float, by0: float) -> dict[TileKey, list[DashedLine]]:
    """Dashed lines cut at the tile edges, each piece in its tile with where it starts along its chain: a
    long line in the tile of its first point only was missing until that tile was loaded, maybe a kilometre
    away (#225); its dashes go on across the cuts."""
    out: defaultdict[TileKey, list[DashedLine]] = defaultdict(list)
    for kind, level, whole, start in lines:
        line = LineString(whole)
        x0, y0, x1, y1 = line.bounds
        i0, j0 = tile_of(x0, y0, bx0, by0)
        i1, j1 = tile_of(x1, y1, bx0, by0)
        if (i0, j0) == (i1, j1):
            out[(i0, j0)].append((kind, level, whole, start))
            continue
        for i in range(i0, i1 + 1):
            for j in range(j0, j1 + 1):
                ox, oy = bx0 + i * TILE, by0 + j * TILE
                inside = line.intersection(box(ox, oy, ox + TILE, oy + TILE))
                for piece in getattr(inside, 'geoms', [inside]):
                    if not isinstance(piece, LineString) or piece.length <= 0:
                        continue
                    coords = [(float(x), float(y)) for x, y in piece.coords]
                    along = float(line.project(ShapelyPoint(coords[0])))
                    out[(i, j)].append((kind, level, coords, start + along))
    return out


# record head (height, kind, style, roof rise) and ring of each building piece, by tile
type Footprints = defaultdict[TileKey, list[tuple[list[int], list[Point]]]]


def buildings_and_trees(
    data: dict[str, Any],
    polys: dict[str, list[list[float]]],
    surface: BaseGeometry,
    passages: BaseGeometry,
    origin: Point,
    tram_area: BaseGeometry,
    railway: BaseGeometry,
) -> tuple[Footprints, Footprints, dict[TileKey, list[Point]]]:
    """Buildings clipped off the carriageway (`surface`) and the tram tracks and platforms (`tram_area`),
    without the canopies and shelters of the tram stops, their parts over passages, and trees cleared of
    roads, buildings and train tracks (`railway`), grouped by tile."""
    bx0, by0 = origin
    buildings: Footprints = defaultdict(list)
    over: Footprints = defaultdict(list)
    footprints: list[Polygon] = []
    building_zone = keep_out_zone(union_all([surface, tram_area]), BUILDING_CLEARANCE)
    tram_zone = keep_out_zone(tram_area, 0.0)
    clipped = canopies = 0
    for rec in data['b']:
        values = [int(v) for v in rec]
        head, flat = values[:RECORD_HEAD], values[RECORD_HEAD:]
        ring = [(flat[k] / 10, flat[k + 1] / 10) for k in range(0, len(flat), 2)]
        # the game draws its own shelters on the platforms
        if over_tram_stop(ring, tram_zone):
            canopies += 1
            continue
        for part in lintels(ring, passages, head[0] / 10):
            c = Polygon(part).representative_point()
            # a flat top: the roof of the building does not fit the piece over the passage
            over[tile_of(c.x, c.y, bx0, by0)].append(([*head[:3], 0, 0], part))
        parts = clip_building(ring, building_zone)
        clipped += parts != [ring]
        for part in parts:
            footprints.append(Polygon(part))
            c = Polygon(part).representative_point()
            buildings[tile_of(c.x, c.y, bx0, by0)].append((head, part))
    osm = [(v[k] / 10, v[k + 1] / 10) for v in [data['trees']] for k in range(0, len(v), 2)]
    trees = clear_trees(
        osm + seeded_trees(polys, TREE_SEED),
        union_all([keep_out_zone(surface, TREE_CLEARANCE), railway]),
        footprints,
    )
    by_tile: defaultdict[TileKey, list[Point]] = defaultdict(list)
    for x, y in trees:
        by_tile[tile_of(x, y, bx0, by0)].append((x, y))
    print(
        f'  {len(footprints)} batiments ({clipped} recoupes par la chaussee, '
        f'{canopies} auvents de quai otes), {len(trees)} arbres'
    )
    print(f'  {sum(len(v) for v in over.values())} morceaux au-dessus des passages (> {PASSAGE_CLEARANCE} m)')
    return buildings, over, by_tile


def triangle_corners(ground: FloatArray, n: int) -> FloatArray:
    """Heights of the three corners of every ground triangle, in the order of grid_triangles."""
    z = ground.reshape(n, n)
    sw, se = z[:-1, :-1].ravel(), z[:-1, 1:].ravel()
    nw, ne = z[1:, :-1].ravel(), z[1:, 1:].ravel()
    first = np.stack([sw, se, ne], axis=1)
    second = np.stack([sw, ne, nw], axis=1)
    return np.concatenate([first, second])


def split_pieces(
    zone: Polygon | MultiPolygon, terraces: BaseGeometry, ox: float, oy: float, n: int
) -> list[Polygon]:
    """Pieces of a zone cut along the ground triangles and along the edges of the terraces, so that no piece
    lies both on a terrace and on the ground below it."""
    inside = MultiPolygon(polygon_parts(zone.intersection(terraces)))
    if inside.is_empty:
        return road_pieces(zone, ox, oy, n, STEP)
    outside = MultiPolygon(polygon_parts(zone.difference(terraces)))
    return road_pieces(outside, ox, oy, n, STEP) + road_pieces(inside, ox, oy, n, STEP)


def report_cross_slopes(slopes: list[tuple[float, float, float]], routes: BaseGeometry) -> None:
    """Build check (#76, #108): the road triangles steeper across the road than CROSS_SLOPE_MAX, and those on
    the routes of the lines."""
    steep = sorted((s for s in slopes if s[2] > CROSS_SLOPE_MAX), key=lambda s: -s[2])
    print(f'devers : {len(steep)} triangles de chaussee sur {len(slopes)} au-dela de {CROSS_SLOPE_MAX:.0%}')
    for x, y, slope in steep[:10]:
        print(f'    ({x:7.0f}, {y:7.0f}) {slope:.0%}')
    on_routes = [s for s in steep if routes.distance(ShapelyPoint(s[0], s[1])) < ROUTE_REACH]
    print(f'  dont {len(on_routes)} sur le trajet des lignes')
    # the full list, to look at the places one by one (tools/cache is not versioned)
    write_json(os.path.join(CACHE, 'cross_slopes.json'), {'all': steep, 'routes': on_routes})
    for x, y, slope in on_routes[:10]:
        print(f'    ({x:7.0f}, {y:7.0f}) {slope:.0%}')


def tile_grid(ox: float, oy: float, n: int) -> tuple[FloatArray, FloatArray]:
    """x and y of the n x n ground vertices of the tile at (ox, oy), row by row from the south."""
    gx, gy = np.meshgrid(ox + np.arange(n) * STEP, oy + np.arange(n) * STEP)
    return gx.ravel().astype(np.float64), gy.ravel().astype(np.float64)


def tile_box(ox: float, oy: float, margin: float) -> Polygon:
    """The tile at (ox, oy), widened by `margin` m."""
    return box(ox - margin, oy - margin, ox + TILE + margin, oy + TILE + margin)


def near_tile(ox: float, oy: float) -> Polygon:
    """The tile at (ox, oy) and 30 m around it (the roads that shape its ground)."""
    return tile_box(ox, oy, 30)


class TerracedRoads:
    """The terraces of the roads (#108) and what shapes the ground without them."""

    def __init__(
        self,
        edges: list[RoadEdge],
        profiles: list[Profile],
        surface: Polygon | MultiPolygon,
        junction_surfaces: BaseGeometry,
        defects: BaseGeometry,
        tracks: list[tuple[RoadEdge, Profile]],
    ) -> None:
        runs = terrace_runs(edges, profiles, junction_surfaces, defects, tracks)
        ground_edges, ground_profiles, self.edges, self.profiles = split_edges(edges, profiles, runs)
        free = min([0, *(n for e in [*ground_edges, *self.edges] for n in (e.a, e.b))]) - 1
        raised = track_terraces(tracks, edges, profiles, junction_surfaces, free)
        print(f'  {len(raised)} plateformes de tram tenues par un mur au-dessus des routes')
        # flat road terrace ends where the road goes on at ground level, round ones near the tracks (#150)
        axes = union_all([LineString(e.coords) for e, _ in tracks])
        roads_area = footprint(self.edges, keep_round=axes)
        self.edges += [e for e, _ in raised]
        self.profiles += [p for _, p in raised]
        self.area = union_all([roads_area, footprint([e for e, _ in raised])])
        self.ground_surface = MultiPolygon(polygon_parts(surface.difference(self.area)))
        self.ground_heights = RoadHeights(ground_edges, ground_profiles)
        self.heights = RoadHeights(self.edges, self.profiles) if self.edges else None
        print(f'  {len(self.edges)} terrasses, {sum(float(p.s[-1]) for p in self.profiles):.0f} m de murs')

    def ground(
        self, xs: FloatArray, ys: FloatArray, shaped: FloatArray, natural: FloatArray, near: Polygon
    ) -> tuple[FloatArray, Polygon | MultiPolygon]:
        """Ground of a tile with its terraces, and the carriageway that lies on the ground there."""
        area = clip(self.area, near)
        local = MultiPolygon(polygon_parts(clip(self.ground_surface, near)))
        if area.is_empty or self.heights is None:
            return shaped, local
        ox, oy = float(xs.min()), float(ys.min())
        n = round(math.sqrt(len(xs)))
        flat = flat_vertices(local, ox, oy, n, STEP)
        without = shaped_ground(xs, ys, natural, local, self.ground_heights, flat)
        pts = points(xs, ys)
        to_roads = np.where(flat, 0.0, distances(local, pts))
        to_terraces = distances(area, pts)
        close = to_terraces < BELOW_REACH
        terrace_z = np.full(len(xs), np.inf)
        terrace_z[close] = self.heights.heights(xs[close], ys[close])
        return terraced_ground(shaped, without, to_roads, to_terraces, terrace_z), local


def terrace_records(terraces: Iterable[tuple[RoadEdge, Profile]], ox: float, oy: float) -> list[list[int]]:
    """Terrace records of the tile at (ox, oy) (by the centre of each terrace)."""
    return [
        terrace_record(e, p, ox, oy)
        for e, p in terraces
        if ox <= LineString(e.coords).centroid.x < ox + TILE
        and oy <= LineString(e.coords).centroid.y < oy + TILE
    ]


@dataclass
class World:
    """Everything a tile is built from, computed once and shared by the worker processes (#151)."""

    terrain: TerrainGrid
    edges: list[RoadEdge]
    profiles: list[Profile]
    surface: Polygon | MultiPolygon
    heights: RoadHeights
    bridges: list[tuple[RoadEdge, Profile]]
    tunnels: list[int]  # every road tunnel has a floor (#175)
    openings: BaseGeometry
    sidewalks: BaseGeometry  # without the tunnel openings
    junctions: BaseGeometry
    marks: dict[TileKey, list[list[Point]]]
    lanes: dict[TileKey, list[DashedLine]]
    rims: dict[TileKey, list[DashedLine]]
    rails_beside: dict[TileKey, list[Marking]]
    zebras: dict[TileKey, list[list[Point]]]
    kerbs: dict[TileKey, list[list[Point]]]
    buildings: Footprints
    lintels: Footprints
    trees: dict[TileKey, list[Point]]
    portals: dict[TileKey, list[tuple[float, float, float, float]]]
    rails: dict[TileKey, list[list[Point]]]
    bridge_rails: dict[TileKey, list[list[Point]]]
    platforms: dict[TileKey, list[list[Point]]]
    poles: dict[TileKey, list[list[float]]]
    water: BaseGeometry
    origin: Point
    track_heights: RoadHeights | None  # heights along the ground-level tram tracks (#153)
    track_beds: list[tuple[RoadEdge, Profile]]  # their edges and profiles
    beds: BaseGeometry  # their flat beds
    axes: BaseGeometry  # their axes
    # the junctions and the bridge decks and tunnel floors (the vehicles drive over the ground there, #150):
    # no cross slope is measured there
    unmeasured: BaseGeometry
    terraces: TerracedRoads | None = None
    # terraces that only level a road in a bend, over an unchanged ground (#150), and their area
    level: list[tuple[RoadEdge, Profile]] = field(default_factory=list[tuple[RoadEdge, Profile]])
    level_area: BaseGeometry = field(default_factory=Polygon)


def prepare_world(map_data: dict[str, Any], bx0: float, by0: float) -> World:
    """Road profiles, surfaces, markings, buildings, trees and tram details of the whole map."""
    terrain = TerrainGrid(**read_json(os.path.join(DATA, 'terrain.json'))['fine'])
    roads = read_json(os.path.join(DATA, 'roads.json'))
    edges = load_edges(roads)
    flat = roads.get('crossings', [])
    mapped = [(flat[k] / 10, flat[k + 1] / 10) for k in range(0, len(flat) - 1, 2)]
    signalised = {n for group in roads.get('signals', []) for n in group}
    tracks = read_json(os.path.join(DATA, 'tracks.json'))
    # the tram bridges join the road bridges (#155): the roads below get their headroom the same way
    tram_bridges = bridge_edges(tracks['edges'])
    beds = track_edges(tracks['edges'])
    natural_beds, tram_nodes = track_nodes(beds, terrain)
    # a tunnel under a ground-level track is not open (#219)
    track_lines = [LineString(e.coords) for e in beds]
    tunnels = [k for k, e in enumerate(edges) if e.level == 'tunnel']
    natural = dict(zip(tunnels, natural_profiles([edges[k] for k in tunnels], terrain), strict=True))
    opened = uncovered_tunnels(edges, natural, track_lines)
    edges = [replace(e, flags=e.flags - {'tunnel'}) if k in opened else e for k, e in enumerate(edges)]
    print(f'  {len(opened)} tunnels sans rien au-dessus, en route ouverte')
    roads_count = len(edges)
    edges = edges + tram_bridges.edges
    print(f'{roads_count} troncons et {len(tram_bridges.edges)} ponts de tram : profils en long...')
    survey = read_json(SURVEY)
    profiles = road_profiles(edges, terrain)
    edges = with_walls(edges, survey['walled'])
    for level, spots in (
        ('ground', survey['ground'] + survey['walled']),
        ('tunnel', survey['tunnels']),
        ('bridge', survey['bridges']),
    ):
        at_level = [k for k, e in enumerate(edges[:roads_count]) if e.level == level]
        measured = surveyed([edges[k] for k in at_level], [profiles[k] for k in at_level], spots)
        for k, p in zip(at_level, measured, strict=True):
            profiles[k] = p
    print('chaussee (union des troncons)...')
    surface = carriageway(edges[:roads_count])
    axes = union_all([LineString(e.coords) for e in beds])
    near_tracks = clip(surface, axes.buffer(SIDEWALK + 1)).buffer(SIDEWALK)
    ground_heights = RoadHeights(edges[:roads_count], profiles[:roads_count])
    tram_nodes, untied = raised_deck_ends(
        beds, natural_beds, tram_nodes, tram_bridges, ground_heights, near_tracks
    )
    print(f'  {len(untied)} bouts de tablier de tram releves au niveau des routes traversees')
    raised_beds = track_profiles(
        beds, terrain, ground_heights, near_tracks, {n: tram_nodes[n] for n in untied}, None, untied
    )
    profiles[:roads_count] = raised_roads(
        edges[:roads_count], profiles[:roads_count], beds, raised_beds, untied
    )
    profiles[roads_count:] = deck_profiles(tram_bridges, profiles[roads_count:], tram_nodes)
    found = bridge_crossings(edges, profiles)
    profiles = separate_levels(edges, profiles)
    under = underpass_crossings(edges, profiles)
    # the decks meet their ramps again after the grade limits and the cuts (#182)
    profiles = join_bridge_ends(edges, dig_underpasses(edges, profiles))
    deck_heights = deck_ends(tram_bridges, profiles[roads_count:])
    bridges = [(e, p) for e, p in zip(edges, profiles, strict=True) if e.level == 'bridge']
    edges, profiles = edges[:roads_count], profiles[:roads_count]
    tunnels = [k for k, e in enumerate(edges) if e.level == 'tunnel']
    mouths = {n for e in edges if e.level != 'tunnel' for n in (e.a, e.b)}
    print(f'  {len(tunnels)} troncons en tunnel, {len(under)} sous une route')
    openings = tunnel_openings(
        [edges[k] for k in tunnels], mouths, [edges[c.bridge] for c in under], SIDEWALK
    )
    print(f'  {len(found)} croisements sous un pont, {sum(c.missing > 0 for c in found)} sans hauteur libre')
    print('trottoirs et marquage...')
    sidewalks = sidewalk_zone(edges, surface)
    radii = junction_radii(edges)
    ends = {e.a: e.coords[0] for e in edges} | {e.b: e.coords[-1] for e in edges}
    print('batiments et arbres...')
    rails_area = track_zone(tracks, TRACK_CLEARANCE)
    buildings, over, trees = buildings_and_trees(
        read_json(os.path.join(CACHE, 'buildings.json')),
        map_data['polys'],
        union_all([surface, rails_area]),
        passage_zone(edges),
        (bx0, by0),
        union_all([rails_area, platform_zone(tracks)]),
        railway_zone(map_data['lines']['rail']),
    )
    portals: defaultdict[TileKey, list[tuple[float, float, float, float]]] = defaultdict(list)
    for portal in tunnel_portals(edges):
        portals[tile_of(portal[0], portal[1], bx0, by0)].append(portal)
    print(f'  {sum(len(v) for v in portals.values())} entrees de tunnel')
    rails, bridge_rails, platforms, poles = tram_details(tracks, bx0, by0)
    stray = poles_off_decks([p for tile in poles.values() for p in tile], tram_bridges.edges)
    print(f'  {sum(len(v) for v in poles.values())} poteaux de ligne aerienne de tram, {stray} hors tablier')
    heights = RoadHeights(edges, profiles)
    print('plateformes des voies de tram...')
    bed_area = bed_zone(beds)
    # the rails lie at the height of the bed: a sidewalk over the bed hid them (#148)
    sidewalks = sidewalks.difference(bed_area)
    beside = clip(surface, axes.buffer(BESIDE_GAP + 1)).buffer(BESIDE_GAP)
    road_decks = [(e, p) for e, p in bridges if 'tram' not in e.flags]
    ground_nodes = {n for e in edges if e.level == 'ground' for n in (e.a, e.b)}
    bed_profiles = track_profiles(
        beds, terrain, heights, near_tracks, deck_heights, beside, untied, end_decks(road_decks, ground_nodes)
    )
    # last: a track in a trench is not tied to the streets beside it
    bed_profiles = surveyed(beds, bed_profiles, survey['tracks'])
    zebras = crossings(edges, radii, mapped, signalised)
    print(f'  {len(mapped)} passages pietons OSM, {len(zebras)} bandes de passage')
    junctions = union_all([ShapelyPoint(ends[k]).buffer(r + JUNCTION_MARGIN) for k, r in radii.items()])
    return World(
        terrain=terrain,
        edges=edges,
        profiles=profiles,
        surface=surface,
        heights=heights,
        bridges=bridges,
        tunnels=tunnels,
        openings=openings,
        # without the tunnel openings once here, not for each tile: the difference goes over the whole map
        sidewalks=sidewalks.difference(openings),
        junctions=junctions,
        marks=group_by_tile([(line, False) for line in centre_lines(edges, radii)], bx0, by0),
        lanes=lines_by_tile(lane_lines(edges, radii), bx0, by0),
        rims=lines_by_tile(edge_lines(edges, radii), bx0, by0),
        rails_beside=markings_by_tile(barriers(edges, radii, bed_area), bx0, by0),
        zebras=group_by_tile([(poly, True) for poly in zebras], bx0, by0),
        kerbs=group_by_tile([(line, False) for line in kerb_lines(surface, sidewalks)], bx0, by0),
        buildings=buildings,
        lintels=over,
        trees=trees,
        portals=portals,
        rails=rails,
        bridge_rails=bridge_rails,
        platforms=platforms,
        poles=poles,
        water=Polygon(),
        origin=(bx0, by0),
        track_heights=RoadHeights(beds, bed_profiles) if beds else None,
        track_beds=list(zip(beds, bed_profiles, strict=True)),
        beds=bed_area,
        axes=MultiLineString([e.coords for e in beds]),
        unmeasured=union_all([junctions, deck_area([e for e, _ in bridges] + [edges[k] for k in tunnels])]),
    )


def terrace_junctions(edges: list[RoadEdge]) -> BaseGeometry:
    """Junction surfaces with the margin kept free of terraces (#108)."""
    ends = {e.a: e.coords[0] for e in edges} | {e.b: e.coords[-1] for e in edges}
    return union_all(
        [ShapelyPoint(ends[k]).buffer(r + TERRACE_JUNCTION_MARGIN) for k, r in junction_radii(edges).items()]
    )


type Slopes = list[tuple[float, float, float]]

# the world of a worker process, set once by its initializer: sending it with every tile would copy it 2000
# times
_world: World | None = None


def _set_world(world: World) -> None:
    global _world
    _world = world


def _get_world() -> World:
    if _world is None:
        raise RuntimeError('world not set in this process')
    return _world


def shape_tile(key: TileKey) -> tuple[FloatArray, FloatArray, Slopes]:
    """Ground of a tile shaped by the roads (before the terraces), its natural ground and its road cross
    slopes."""
    w = _get_world()
    i, j = key
    ox, oy = w.origin[0] + i * TILE, w.origin[1] + j * TILE
    n = TILE // STEP + 1
    xs, ys = tile_grid(ox, oy, n)
    local = clip(w.surface, near_tile(ox, oy))
    natural = w.terrain.heights(xs, ys)
    if not isinstance(local, Polygon | MultiPolygon) or local.is_empty:
        return natural, natural, []
    flat = flat_vertices(local, ox, oy, n, STEP)
    ground = shaped_ground(xs, ys, natural, local, w.heights, flat)
    return ground, natural, road_cross_slopes(ground, ox, oy, n, STEP, local, w.heights, w.junctions)


type GroundJob = tuple[TileKey, FloatArray, FloatArray]  # tile, shaped ground, natural ground


def finished_ground(job: GroundJob) -> tuple[FloatArray, Slopes, Slopes]:
    """Final ground of a tile (terraces, tunnel covers, tram beds, bridge decks) from its shaped ground, with
    the cross slopes of its roads and the tilts across its tram tracks."""
    w = _get_world()
    (i, j), ground, natural = job
    terraces = w.terraces
    if terraces is None:
        raise RuntimeError('terraces not computed')
    ox, oy = w.origin[0] + i * TILE, w.origin[1] + j * TILE
    n = TILE // STEP + 1
    xs, ys = tile_grid(ox, oy, n)
    near = near_tile(ox, oy)
    local = clip(w.surface, near)
    slopes: Slopes = []
    on_ground: BaseGeometry | None = None
    if isinstance(local, Polygon | MultiPolygon) and not local.is_empty:
        ground, on_ground = terraces.ground(xs, ys, ground, natural, near)
        # every vertex of a triangle under the carriageway keeps the road height: the cover of a tunnel
        # beside the road tilted that triangle across the road (#150)
        on_roads = (distances(local, points(xs, ys)) <= SIDEWALK) | flat_vertices(local, ox, oy, n, STEP)
        ground = covered_ground(xs, ys, ground, [(w.edges[k], w.profiles[k]) for k in w.tunnels], on_roads)
    ground, tilts = tram_beds(w, xs, ys, ground, local, near, on_ground)
    ground = under_decks(
        xs, ys, ground, [(e, p) for e, p in w.bridges if LineString(e.coords).intersects(near)]
    )
    # measured on the final ground: the track beds may set a road vertex beside them (#153)
    if on_ground is not None:
        # a ground triangle under a deck or a tunnel floor is driven over, not on (#150); the whole zone,
        # prepared once by each worker: a clip to the tile went over the whole map for each tile
        level = clip(w.level_area, near)
        measured = MultiPolygon(polygon_parts(on_ground.difference(level)))
        slopes = road_cross_slopes(ground, ox, oy, n, STEP, measured, terraces.ground_heights, w.unmeasured)
    return ground, slopes, tilts


def tilted_roads(job: GroundJob) -> tuple[FloatArray, Slopes]:
    """Final ground of a tile and the places where a road is still tilted across it."""
    ground, slopes, _ = finished_ground(job)
    return ground, [s for s in slopes if s[2] > CROSS_SLOPE_MAX]


def write_tile(job: GroundJob) -> tuple[Slopes, Slopes]:
    """Writes the file of a tile from its shaped ground; returns the cross slopes of its roads and the tilts
    across its tram tracks."""
    w = _get_world()
    (i, j), _, _ = job
    ground, slopes, tilts = finished_ground(job)
    terraces = w.terraces
    if terraces is None:
        raise RuntimeError('terraces not computed')
    edges, profiles, origin = w.edges, w.profiles, w.origin
    ox, oy = origin[0] + i * TILE, origin[1] + j * TILE
    n = TILE // STEP + 1
    near = near_tile(ox, oy)
    local = clip(w.surface, near)
    road = local if isinstance(local, Polygon | MultiPolygon) else Polygon()
    road = MultiPolygon(polygon_parts(road.difference(w.openings)))
    level = clip(w.level_area, near)
    raised = terraces.area if level.is_empty else union_all([clip(terraces.area, near), level])
    pieces = split_pieces(road, raised, ox, oy, n)
    walk = clip(w.sidewalks, box(ox, oy, ox + TILE, oy + TILE))
    triangles, corners = grid_triangles(ox, oy, n, STEP), triangle_corners(ground, n)
    tunnels = [(edges[k], profiles[k]) for k in w.tunnels]
    holes = opened_triangles(triangles, corners, clip(w.openings, near), tunnels, clip(w.beds, near))
    walk_pieces = split_pieces(walk, raised, ox, oy, n) if isinstance(walk, Polygon | MultiPolygon) else []
    wet, wet_pieces, dry_pieces = water_cut(w.water, ox, oy, n, STEP)
    under_water = set(wet)
    around = ground_around(triangles, corners, [k for k in holes if k not in under_water], tunnels)

    def centred(e: RoadEdge) -> bool:
        c = LineString(e.coords).centroid
        return ox <= c.x < ox + TILE and oy <= c.y < oy + TILE

    write_json(
        os.path.join(OUT, f't_{i}_{j}.json'),
        {
            'ground': [dm(float(z)) for z in ground],
            'road': rings_of(MultiPolygon(pieces), ox, oy) if pieces else [],
            'bridges': [bridge_record(e, p, ox, oy) for e, p in w.bridges if centred(e)],
            'terraces': terrace_records(
                [*zip(terraces.edges, terraces.profiles, strict=True), *w.level], ox, oy
            ),
            'tunnels': [
                [k, *bridge_record(edges[k], profiles[k], ox, oy)] for k in w.tunnels if centred(edges[k])
            ],
            'sidewalks': rings_of(MultiPolygon(walk_pieces), ox, oy) if walk_pieces else [],
            'kerbs': [flat_dm(line, ox, oy) for line in w.kerbs.get((i, j), [])],
            'centre_lines': [flat_dm(line, ox, oy) for line in w.marks.get((i, j), [])],
            'lane_lines': [
                [kind, level, *flat_dm(line, ox, oy)] for kind, level, line, _ in w.lanes.get((i, j), [])
            ],
            'lane_starts': [dm(start) for *_, start in w.lanes.get((i, j), [])],
            'barriers': [
                [kind, level, *flat_dm(line, ox, oy)] for kind, level, line in w.rails_beside.get((i, j), [])
            ],
            'edge_lines': [
                [kind, level, *flat_dm(line, ox, oy)] for kind, level, line, _ in w.rims.get((i, j), [])
            ],
            'edge_starts': [dm(start) for *_, start in w.rims.get((i, j), [])],
            'crossings': [flat_dm(poly, ox, oy) for poly in w.zebras.get((i, j), [])],
            'buildings': [
                [*head, *(v for x, y in ring for v in (dm(x - ox), dm(y - oy)))]
                for head, ring in w.buildings.get((i, j), [])
            ],
            'lintels': [
                [
                    *head,
                    dm(PASSAGE_CLEARANCE),
                    *(v for x, y in ring for v in (dm(x - ox), dm(y - oy))),
                ]
                for head, ring in w.lintels.get((i, j), [])
            ],
            'portals': [
                [dm(x - ox), dm(y - oy), round(heading * 1000), dm(width)]
                for x, y, heading, width in w.portals.get((i, j), [])
            ],
            'trees': [v for x, y in w.trees.get((i, j), []) for v in (dm(x - ox), dm(y - oy))],
            'water': rings_of(MultiPolygon(wet_pieces), ox, oy) if wet_pieces else [],
            'water_level': [
                dm(float(z)) for z in tile_water_level(w.water, w.terrain.heights, ox, oy, n, STEP)
            ]
            if wet
            else [],
            'wet': wet,
            'holes': holes,
            **({'mouth_ground': rings_of(MultiPolygon(around), ox, oy)} if around else {}),
            'dry': rings_of(MultiPolygon(dry_pieces), ox, oy) if dry_pieces else [],
            'banks': [flat_dm(line, ox, oy) for line in shore_lines(w.water, ox, oy, TILE)] if wet else [],
            'rails': [flat_dm(line, ox, oy) for line in w.rails.get((i, j), [])],
            'platforms': [flat_dm(ring, ox, oy) for ring in w.platforms.get((i, j), [])],
            'bridge_rails': [flat_dm(line, ox, oy) for line in w.bridge_rails.get((i, j), [])],
            # a pole of a bridge track stands on the deck (#155): its level comes fourth
            'poles': [
                [dm(x - ox), dm(y - oy), round(h * 1000), *([1] if level == 1 else [])]
                for x, y, h, level in w.poles.get((i, j), [])
            ],
        },
    )
    return slopes, tilts


def tram_beds(
    w: World,
    xs: FloatArray,
    ys: FloatArray,
    ground: FloatArray,
    local: BaseGeometry,
    near: Polygon,
    on_ground: BaseGeometry | None,
) -> tuple[FloatArray, Slopes]:
    """Ground of a tile with the flat beds of the tram tracks (#153), and the tilts across its tracks.
    `on_ground`: the carriageway of the roads that are on no terrace."""
    beds = clip(w.beds, near)
    if w.track_heights is None or beds.is_empty:
        return ground, []
    pts = points(xs, ys)
    ox, oy = float(xs[0]), float(ys[0])
    n = round(math.sqrt(len(xs)))
    keep = distances(local, pts) <= SIDEWALK if not local.is_empty else np.zeros(len(xs), dtype=bool)
    # behind a tunnel mouth, the ramp ends below the bed: its height must not pull the track down (#219)
    keep &= ~(flat_vertices(beds, ox, oy, n, STEP) & over_tunnels(pts, [w.edges[k] for k in w.tunnels]))
    raised = clip(w.terraces.area, near) if w.terraces is not None else Polygon()
    on_terrace = distances(raised, pts) <= 0 if not raised.is_empty else np.zeros(len(xs), dtype=bool)
    driven = None if on_ground is None else flat_vertices(on_ground, ox, oy, n, STEP)
    ground = track_ground(xs, ys, ground, beds, w.track_heights, keep | on_terrace, on_terrace, driven)
    axes = clip(w.axes, box(ox, oy, ox + TILE, oy + TILE))
    lines = [g for g in getattr(axes, 'geoms', [axes]) if isinstance(g, LineString) and not g.is_empty]
    tilts = track_tilts(ground, ox, oy, n, STEP, lines)
    if tilts and not raised.is_empty:
        # a track held by a wall lies on its flat terrace, not on the ground grid
        where = np.array([t[:2] for t in tilts])
        clear = distances(raised, points(where[:, 0], where[:, 1])) > 0
        tilts = [t for t, ok in zip(tilts, clear.tolist(), strict=True) if ok]
    return ground, tilts


def run_tiles[T, R](task: Callable[[T], R], jobs: list[T], world: World, workers: int, label: str) -> list[R]:
    """Results of `task` for every job, in the order of the jobs, on `workers` processes (1: this one)."""
    if workers <= 1:
        _set_world(world)
        out: list[R] = []
        for k, job in enumerate(jobs):
            progress(label, k + 1, len(jobs))
            out.append(task(job))
        return out
    with ProcessPoolExecutor(workers, initializer=_set_world, initargs=(world,)) as pool:
        out = []
        for k, result in enumerate(pool.map(task, jobs, chunksize=4)):
            progress(label, k + 1, len(jobs))
            out.append(result)
        return out


def raise_terraces(
    world: World, before: Slopes, routes: BaseGeometry, jobs: list[GroundJob], workers: int
) -> None:
    """Sets the terraces of the world: those of the roads too close to each other, from the places tilted
    `before` them, then the stretches of the line routes still tilted with these (#150), found on the tiles
    `jobs`. Off the routes, where no bus runs, the roads stay on the ground."""
    junctions = terrace_junctions(world.edges)
    defects = MultiPoint([(x, y) for x, y, slope in before if slope > CROSS_SLOPE_MAX])
    world.terraces = TerracedRoads(
        world.edges, world.profiles, world.surface, junctions, defects, world.track_beds
    )
    if not jobs:
        return
    found = run_tiles(tilted_roads, jobs, world, min(workers, len(jobs)), 'devers des trajets')
    still_tilted = [
        (x, y)
        for _, slopes in found
        for x, y, _ in slopes
        if routes.distance(ShapelyPoint(x, y)) < ROUTE_REACH
    ]
    grounds = {key: ground for (key, *_), (ground, _) in zip(jobs, found, strict=True)}

    def ground_height(x: float, y: float) -> float:
        i, j = tile_of(x, y, *world.origin)
        # a tile off the routes: its ground is not finished, no level stretch ends there
        if (i, j) not in grounds:
            return math.inf
        ox, oy = world.origin[0] + i * TILE, world.origin[1] + j * TILE
        return grid_height(grounds[(i, j)], ox, oy, TILE // STEP + 1, STEP, x, y)

    world.level = level_terraces(
        world.edges, world.profiles, still_tilted, junctions, world.beds, ground_height
    )
    # round ends, like the terraces in the game
    world.level_area = footprint([e for e, _ in world.level])
    print(
        f'  {len(still_tilted)} triangles encore en devers sur le trajet des lignes : '
        f'{len(world.level)} portions mises a plat'
    )


def parse_tiles(spec: str) -> set[TileKey]:
    """Tiles of a --tiles option: "i_j,i_j,..." or a rectangle "i0_j0:i1_j1" (both corners included)."""
    if ':' in spec:
        (i0, j0), (i1, j1) = (tuple(int(v) for v in corner.split('_')) for corner in spec.split(':'))
        return {
            (i, j) for i in range(min(i0, i1), max(i0, i1) + 1) for j in range(min(j0, j1), max(j0, j1) + 1)
        }
    out: set[TileKey] = set()
    for item in spec.split(','):
        i, j = (int(v) for v in item.split('_'))
        out.add((i, j))
    return out


def around(chosen: set[TileKey], kept: list[TileKey], margin: int) -> list[TileKey]:
    """The kept tiles within `margin` tiles of a chosen tile, in the order of `kept`."""
    return [
        (i, j) for i, j in kept if any(abs(i - ci) <= margin and abs(j - cj) <= margin for ci, cj in chosen)
    ]


def arguments() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description='Builds the world tiles (data/grenoble/tiles/).')
    parser.add_argument(
        '--tiles',
        help='rebuild only these tiles, "i_j,i_j" or a rectangle "i0_j0:i1_j1", for quick checks: the '
        'terraces only see the tiles around them, so a full build stays the reference',
    )
    parser.add_argument(
        '--workers',
        type=int,
        default=default_workers(),
        help='worker processes (default: one per core but two, at most %(default)s here)',
    )
    return parser.parse_args()


def default_workers() -> int:
    # each worker holds a copy of the world (about 1 GB): one per physical-ish core, a little room left
    return max(1, min((os.cpu_count() or 2) - 2, MAX_WORKERS))


def main() -> None:
    args = arguments()
    map_data = read_json(os.path.join(DATA, 'map.json'))
    bx0, by0, bx1, by1 = (float(v) for v in map_data['bbox'])
    nx, ny = math.ceil((bx1 - bx0) / TILE), math.ceil((by1 - by0) / TILE)
    routes = world_routes()
    kept = tiles_in(corridor(routes), bx0, by0, nx, ny, TILE)
    chosen = kept
    shaped_keys = kept
    if args.tiles:
        wanted = parse_tiles(args.tiles)
        chosen = [key for key in kept if key in wanted]
        if not chosen:
            raise SystemExit(f'aucune tuile du couloir dans --tiles {args.tiles}')
        shaped_keys = around(set(chosen), kept, TERRACE_TILE_MARGIN)
    world = prepare_world(map_data, bx0, by0)
    print(f'{len(kept)} tuiles sur {nx * ny} dans le couloir des lignes, {len(chosen)} a construire')
    print('eau (niveau et rives)...')
    world.water = water_area(map_data['polys']['water'], (bx0, by0, bx0 + nx * TILE, by0 + ny * TILE))
    os.makedirs(OUT, exist_ok=True)
    if not args.tiles:
        for old in glob.glob(os.path.join(OUT, 't_*.json')):
            os.remove(old)
    workers = min(args.workers, len(shaped_keys))
    print(f'sol des tuiles ({workers} processus)...')
    shaped = dict(
        zip(shaped_keys, run_tiles(shape_tile, shaped_keys, world, workers, 'sol des tuiles'), strict=True)
    )
    before = [slope for key in shaped_keys for slope in shaped[key][2]]
    print('terrasses (murs de soutenement)...')
    print(f'  avant les terrasses : {sum(s[2] > CROSS_SLOPE_MAX for s in before)} triangles trop en devers')
    net = MultiLineString(routes)
    under_routes = [
        (key, shaped[key][0], shaped[key][1])
        for key in shaped_keys
        if net.intersects(tile_box(bx0 + key[0] * TILE, by0 + key[1] * TILE, ROUTE_REACH))
    ]
    raise_terraces(world, before, net, under_routes, workers)
    jobs = [(key, shaped[key][0], shaped[key][1]) for key in chosen]
    results = run_tiles(write_tile, jobs, world, min(workers, len(jobs)), 'tuiles')
    report_cross_slopes([s for slopes, _ in results for s in slopes], net)
    for line in report_tilts([t for _, tilts in results for t in tilts]):
        print(line)
    if args.tiles:
        return  # the index lists every tile of the corridor: only a full build writes it
    write_json(
        os.path.join(OUT, 'index.json'),
        {
            'x0': bx0,
            'y0': by0,
            'size': TILE,
            'step': STEP,
            'nx': nx,
            'ny': ny,
            'tiles': [f'{i}_{j}' for i, j in kept],
        },
    )


if __name__ == '__main__':
    main()
