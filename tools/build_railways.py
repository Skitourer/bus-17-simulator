"""Builds data/grenoble/railways.json: the train tracks of the world, with their heights.

Usage:  uv run python tools/build_railways.py      (after build_streets.py: the tracks lie on its ground)
Data (c) OpenStreetMap contributors, ODbL (Geofabrik extract, tools/osm.py, ADR 0015): the axes of the tracks.
Data IGN BD TOPO, Licence Ouverte 2.0: their altitudes. Logic: tools/railways.py, ADR 0023.

Output (local frame of the lines):
  { "attribution": ...,
    "tiles": { "i_j": [[kind, x, y, z, x, y, z, ...], ...] } }   the pieces of track of each tile
                     kind: 0 on ballast, 1 on a bridge, 2 on a road (level crossing); x, y in decimetres
                     relative to the tile origin; z in centimetres: top of the ballast, or the road surface
"""

import os
from collections import defaultdict
from typing import Any, Literal

import numpy as np
from geo import Projection, make_proj
from lines import ORIGIN, corridor, world_routes
from osm import Selector, elements
from railways import (
    BALLAST,
    BALLAST_HEIGHT,
    BRIDGE,
    BRIDGE_RISE,
    CROSSING,
    DECK_ROOM,
    SAMPLE_STEP,
    TRAM_RISE,
    Network,
    cleared,
    conflicts,
    highest_road,
    kinds,
    lowered,
    pieces,
    sampled,
    simplified,
    track_heights,
)
from roads import Way, split_ways
from shapely import LineString, Polygon, STRtree
from shapely import Point as ShapelyPoint
from shapes import BoolArray, FloatArray, GeometryArray, IntArray, interpolate, locate, points
from sources import ROOT, read_json, wfs_features, write_json
from tracks import track_level

DATA = os.path.join(ROOT, 'data', 'grenoble')
TILES = os.path.join(DATA, 'tiles')
OUT = os.path.join(DATA, 'railways.json')
BDTOPO_LAYER = 'BDTOPO_V3:troncon_de_voie_ferree'
BDTOPO_REACH = 6.0  # m: the BD TOPO draws a double track as one axis, 2 m from each track, within 2.5 m
TUNNEL_WALL = 1.0  # m beside the road of a tunnel: its walls (world.js tunnelMouths)
# m from the floor of a road tunnel to the track above it: the 4.5 m vault (tunnels.clearance in game.json)
# and the 0.8 m deck (railway.deckDepth), with a margin
TUNNEL_RISE = 5.4
ROAD_MARGIN = 1.0  # m of road on each side of a crossing without ballast
# m from a tram axis to the axis of a train track above it: half a tram bed and half a deck
TRAM_REACH = 3.7
BED_HALF = 1.7  # m: half the width of the ballast (railway.bedWidth in game.json)
DECK_HALF = 2.2  # m: half the width of a bridge deck (BED_HALF and railway.deckMargin in game.json)
PIECE_STEPS = 24  # a piece of at most 60 m, drawn with the tile of its middle
SIMPLIFY_ACROSS, SIMPLIFY_UP = 0.05, 0.02  # m


class Ground:
    """Heights and carriageways of the world tiles."""

    def __init__(self) -> None:
        index = read_json(os.path.join(TILES, 'index.json'))
        self.x0, self.y0, self.size = float(index['x0']), float(index['y0']), float(index['size'])
        self.step = float(index['step'])
        self.keys = set(index['tiles'])
        self.grids: dict[str, FloatArray] = {}
        self.roads: list[Polygon] = []
        self.decks: list[tuple[float, LineString]] = []  # half width, axis with its heights
        self.terraces: list[tuple[float, LineString]] = []  # the same for the roads held up by a wall (#108)
        self.tunnels: list[tuple[float, LineString]] = []  # the same for the floors of the road tunnels

    def key(self, x: float, y: float) -> str:
        """The tile holding a point."""
        return f'{int((x - self.x0) // self.size)}_{int((y - self.y0) // self.size)}'

    def origin(self, key: str) -> tuple[float, float]:
        i, j = (int(v) for v in key.split('_'))
        return self.x0 + i * self.size, self.y0 + j * self.size

    def load(self, keys: set[str]) -> None:
        """Read the heights and the carriageway of tiles."""
        n = round(self.size / self.step) + 1
        for key in sorted(keys & self.keys):
            tile = read_json(os.path.join(TILES, f't_{key}.json'))
            ox, oy = self.origin(key)
            self.grids[key] = np.array(tile['ground'], dtype=np.float64).reshape(n, n) / 10
            for records, strips in (
                (tile['bridges'], self.decks),
                (tile.get('terraces', []), self.terraces),
                ([record for _, *record in tile.get('tunnels', [])], self.tunnels),
            ):
                for width, *flat in records:
                    axis = [
                        (ox + flat[k] / 10, oy + flat[k + 1] / 10, flat[k + 2] / 10)
                        for k in range(0, len(flat), 3)
                    ]
                    strips.append((width / 20, LineString(axis)))
            for rings in tile['road']:
                shell, *holes = [
                    [(ox + ring[k] / 10, oy + ring[k + 1] / 10) for k in range(0, len(ring), 2)]
                    for ring in rings
                ]
                self.roads.append(Polygon(shell, holes))

    def heights(self, xs: FloatArray, ys: FloatArray) -> FloatArray:
        """Ground heights as in the game (src/hd2d/ground.js), terraces included, NaN outside the tiles."""
        out = np.full(len(xs), np.nan)
        for k, (x, y) in enumerate(zip(xs.tolist(), ys.tolist(), strict=True)):
            key = self.key(x, y)
            grid = self.grids.get(key)
            if grid is None:
                continue
            ox, oy = self.origin(key)
            fx, fy = (x - ox) / self.step, (y - oy) / self.step
            i, j = min(int(fx), len(grid) - 2), min(int(fy), len(grid) - 2)
            tx, ty = fx - i, fy - j
            a, b, c, d = grid[j, i], grid[j, i + 1], grid[j + 1, i], grid[j + 1, i + 1]
            out[k] = a + (b - a) * tx + (d - b) * ty if tx >= ty else a + (c - a) * ty + (d - c) * tx
        held = _strip_heights(self.terraces, 'round', xs, ys)
        return np.where(np.isnan(held) | np.isnan(out), out, held)

    def on_road(self, xs: FloatArray, ys: FloatArray, margin: float) -> BoolArray:
        """Whether points lie on a carriageway of the tiles, or within `margin` m of one."""
        hit = np.zeros(len(xs), dtype=bool)
        found, _ = STRtree(self.roads).query(points(xs, ys), predicate='dwithin', distance=margin)
        hit[found] = True
        return hit

    def deck_above(self, xs: FloatArray, ys: FloatArray) -> FloatArray:
        """Height of the lowest road or tram deck over points, NaN without one."""
        return _strip_heights(self.decks, 'flat', xs, ys)

    def tunnel_below(self, xs: FloatArray, ys: FloatArray) -> FloatArray:
        """Height of the floor of the road tunnel under points, its walls included, NaN without one."""
        wider = [(half + TUNNEL_WALL, axis) for half, axis in self.tunnels]
        return _strip_heights(wider, 'flat', xs, ys)


def _strip_heights(
    strips: list[tuple[float, LineString]], ends: Literal['flat', 'round'], xs: FloatArray, ys: FloatArray
) -> FloatArray:
    """Height of the lowest strip (half width, axis with its heights) over points, NaN without one."""
    out = np.full(len(xs), np.nan)
    pts = points(xs, ys)
    found, strip = STRtree([axis.buffer(half, cap_style=ends) for half, axis in strips]).query(
        pts, predicate='within'
    )
    lines: GeometryArray = np.array([axis for _, axis in strips], dtype=np.object_)[strip]
    spots: list[ShapelyPoint] = interpolate(lines, locate(lines, pts[found])).tolist()
    np.fmin.at(out, found, [spot.z for spot in spots])
    return out


def on_trams(net: Network) -> BoolArray:
    """The samples over or beside a tram track on the ground (tracks.json)."""
    axes = [
        LineString([(e[k] / 10, e[k + 1] / 10) for k in range(4, len(e), 2)])
        for e in read_json(os.path.join(DATA, 'tracks.json'))['edges']
        if e[3] == 0
    ]
    out = np.zeros(len(net.x), dtype=bool)
    found, _ = STRtree(axes).query(points(net.x, net.y), predicate='dwithin', distance=TRAM_REACH)
    out[found] = True
    return out


def bdtopo_heights(net: Network, bbox: tuple[float, float, float, float], to_xy: Projection) -> FloatArray:
    """BD TOPO altitude of the nearest railway axis at every sample, NaN beyond BDTOPO_REACH."""
    axes: list[LineString] = []
    for feature in wfs_features(BDTOPO_LAYER, bbox):
        coords = feature['geometry']['coordinates']
        if feature['properties']['nature'] != 'Tramway' and all(z > 0 for _, _, z in coords):
            axes.append(LineString([(*to_xy(lat, lon), z) for lon, lat, z in coords]))
    pts = points(net.x, net.y)
    out = np.full(len(pts), np.nan)
    found, axis = STRtree(axes).query_nearest(pts, max_distance=BDTOPO_REACH, all_matches=False)
    lines: GeometryArray = np.array(axes, dtype=np.object_)[axis]
    spots: list[ShapelyPoint] = interpolate(lines, locate(lines, pts[found])).tolist()
    out[found] = [spot.z for spot in spots]
    return out


def beside(net: Network, aside: float) -> tuple[FloatArray, FloatArray]:
    """The points `aside` m to the left of every sample, across its track."""
    dx, dy = np.zeros(len(net.x)), np.zeros(len(net.x))
    for c in net.chains:
        dx[c], dy[c] = np.gradient(net.x[c]), np.gradient(net.y[c])
    norm = np.maximum(np.hypot(dx, dy), 1e-9)
    return net.x - dy / norm * aside, net.y + dx / norm * aside


def across_heights(ground: Ground, net: Network, half: float) -> FloatArray:
    """The highest ground across the bed at every sample."""
    sides = [ground.heights(*beside(net, aside)) for aside in (-half, 0.0, half)]
    return np.fmax(np.fmax(sides[0], sides[1]), sides[2])


def road_under_deck(ground: Ground, net: Network) -> FloatArray:
    """The highest carriageway under the width of a bridge deck at every sample, NaN without one."""
    lanes = [beside(net, share * DECK_HALF) for share in (-1.0, -0.5, 0.0, 0.5, 1.0)]
    return highest_road(
        np.array([ground.heights(xs, ys) for xs, ys in lanes]),
        np.array([ground.on_road(xs, ys, ROAD_MARGIN) for xs, ys in lanes]),
    )


def tile_records(net: Network, kind: IntArray, z: FloatArray, ground: Ground) -> dict[str, list[list[int]]]:
    """The pieces of track inside the tiles, grouped by the tile of their middle."""
    out: defaultdict[str, list[list[int]]] = defaultdict(list)
    for chain in net.chains:
        for piece, first, last in pieces(kind[chain], PIECE_STEPS):
            c = chain[first : last + 1]
            if np.isnan(z[c]).any():
                continue
            middle = c[len(c) // 2]
            key = ground.key(float(net.x[middle]), float(net.y[middle]))
            ox, oy = ground.origin(key)
            record = [piece]
            for k in simplified(net.x[c], net.y[c], z[c], SIMPLIFY_ACROSS, SIMPLIFY_UP):
                at = int(c[k])
                x, y = float(net.x[at]), float(net.y[at])
                record += [round((x - ox) * 10), round((y - oy) * 10), round(float(z[at]) * 100)]
            out[key].append(record)
    return dict(sorted(out.items()))


def main() -> None:
    to_xy, to_ll = make_proj(*ORIGIN)
    area = corridor(world_routes())
    print('Voies ferrees OSM...')
    ways = [
        Way(el['id'], el['nodes'], [to_xy(g['lat'], g['lon']) for g in el['geometry']], el['tags'])
        for el in elements([Selector('way', 'railway', '^rail$')], area, to_xy)
        if track_level(el['tags']) != 2  # in a tunnel: not drawn
    ]
    _, edges = split_ways(ways)
    net = sampled([(e.a, e.b, e.coords) for e in edges])
    print(f'{len(ways)} voies, {len(edges)} troncons, {len(net.x) * SAMPLE_STEP / 1000:.0f} km')

    bridge = np.zeros(len(net.x), dtype=bool)
    for e, chain in zip(edges, net.chains, strict=True):
        if track_level(e.tags) == 1:
            bridge[chain] = True
    ground = Ground()
    ground.load({ground.key(x, y) for x, y in zip(net.x.tolist(), net.y.tolist(), strict=True)})
    # on a bridge over a road tunnel too: the banks came down into its mouth and closed the road (#219)
    tunnel = ground.tunnel_below(net.x, net.y)
    bridge |= ~np.isnan(tunnel)
    below = ground.heights(net.x, net.y)
    inside = ~np.isnan(below)
    on_road = ground.on_road(net.x, net.y, ROAD_MARGIN)
    on_tram = on_trams(net)
    deck = ground.deck_above(net.x, net.y)
    kind = kinds(net, bridge, on_road, on_tram, deck < below + BALLAST_HEIGHT + DECK_ROOM)

    south, west = to_ll(float(net.x.min()) - BDTOPO_REACH, float(net.y.min()) - BDTOPO_REACH)
    north, east = to_ll(float(net.x.max()) + BDTOPO_REACH, float(net.y.max()) + BDTOPO_REACH)
    mapped = bdtopo_heights(net, (south, west, north, east), to_xy)
    print(f'altitude BD TOPO : {np.mean(~np.isnan(mapped[inside])):.0%} des points')

    # beyond the tiles the ground is unknown: the BD TOPO altitude stands in, those pieces are not written
    outside = np.nan_to_num(mapped, nan=float(np.nanmedian(mapped)))
    known_below = np.where(inside, below, outside)
    highest = np.where(inside, np.fmax(across_heights(ground, net, BED_HALF), known_below), outside)
    z = track_heights(net, kind, highest, known_below, mapped)
    # under the whole deck: the road may climb across it on a hillside
    needed = road_under_deck(ground, net) + BRIDGE_RISE
    needed[on_tram] = known_below[on_tram] + TRAM_RISE
    needed = np.fmax(needed, tunnel + TUNNEL_RISE)
    lacking = conflicts(z, kind, needed, np.full_like(deck, np.nan))
    print(f'{np.sum(lacking) * SAMPLE_STEP:.0f} m de ponts releves pour laisser passer les bus et les trams')
    # lowered last: a smoothed profile would rise again into the deck
    z = lowered(net, cleared(net, z, kind, needed), kind, mapped, deck)
    report(net, kind, z - known_below, inside)
    report_conflicts(net, conflicts(z, kind, needed, deck) & inside, on_tram)
    records = tile_records(net, kind, np.where(inside, z, np.nan), ground)
    out: dict[str, Any] = {
        'attribution': '© contributeurs OpenStreetMap (ODbL) ; IGN BD TOPO (Licence Ouverte 2.0)',
        'tiles': records,
    }
    write_json(OUT, out)


def report(net: Network, kind: IntArray, above: FloatArray, inside: BoolArray) -> None:
    """Build check: how the tracks stand above the ground, and the steepest places."""
    for name, k in (('ballast', BALLAST), ('ponts', BRIDGE), ('passages a niveau', CROSSING)):
        some = above[inside & (kind == k)]
        if len(some):
            low, middle, high = np.percentile(some, [1, 50, 99])
            length = len(some) * SAMPLE_STEP / 1000
            print(f'  {name} : {length:.1f} km, {low:.1f} / {middle:.1f} / {high:.1f} m')
    high_banks = (
        int(np.count_nonzero(inside & (kind == BALLAST) & (above > 1 + BALLAST_HEIGHT))) * SAMPLE_STEP
    )
    print(f'  {high_banks / 1000:.1f} km de remblai de plus de 1 m')


def report_conflicts(net: Network, wrong: BoolArray, on_tram: BoolArray) -> None:
    """Build check: the places where a train track cuts through a road or tram deck, a bus or a tram."""
    print(f"  {np.sum(wrong)} points trop pres d'un pont, d'une route ou d'un tram")
    for k in np.flatnonzero(wrong)[:20].tolist():
        print(f'    ({net.x[k]:7.0f}, {net.y[k]:7.0f}){" tram" if on_tram[k] else ""}')


if __name__ == '__main__':
    main()
