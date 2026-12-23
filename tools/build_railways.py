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
from typing import Any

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
    SAMPLE_STEP,
    Network,
    cleared,
    kinds,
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
ROAD_MARGIN = 1.0  # m of road on each side of a crossing without ballast
BED_HALF = 1.7  # m: half the width of the ballast (railway.bedWidth in game.json)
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
            for rings in tile['road']:
                shell, *holes = [
                    [(ox + ring[k] / 10, oy + ring[k + 1] / 10) for k in range(0, len(ring), 2)]
                    for ring in rings
                ]
                self.roads.append(Polygon(shell, holes))

    def heights(self, xs: FloatArray, ys: FloatArray) -> FloatArray:
        """Ground heights on the triangles drawn by the game (src/hd2d/ground.js), NaN outside the tiles."""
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
        return out

    def on_road(self, xs: FloatArray, ys: FloatArray, margin: float) -> BoolArray:
        """Whether points lie on a carriageway of the tiles, or within `margin` m of one."""
        hit = np.zeros(len(xs), dtype=bool)
        found, _ = STRtree(self.roads).query(points(xs, ys), predicate='dwithin', distance=margin)
        hit[found] = True
        return hit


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


def across_heights(ground: Ground, net: Network, half: float) -> FloatArray:
    """The highest ground across the bed at every sample."""
    dx, dy = np.zeros(len(net.x)), np.zeros(len(net.x))
    for c in net.chains:
        dx[c], dy[c] = np.gradient(net.x[c]), np.gradient(net.y[c])
    norm = np.maximum(np.hypot(dx, dy), 1e-9)
    nx, ny = -dy / norm * half, dx / norm * half
    sides = [ground.heights(net.x + s * nx, net.y + s * ny) for s in (-1.0, 0.0, 1.0)]
    return np.fmax(np.fmax(sides[0], sides[1]), sides[2])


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
    below = ground.heights(net.x, net.y)
    inside = ~np.isnan(below)
    on_road = ground.on_road(net.x, net.y, ROAD_MARGIN)
    kind = kinds(net, bridge, on_road)

    south, west = to_ll(float(net.x.min()) - BDTOPO_REACH, float(net.y.min()) - BDTOPO_REACH)
    north, east = to_ll(float(net.x.max()) + BDTOPO_REACH, float(net.y.max()) + BDTOPO_REACH)
    mapped = bdtopo_heights(net, (south, west, north, east), to_xy)
    print(f'altitude BD TOPO : {np.mean(~np.isnan(mapped[inside])):.0%} des points')

    # beyond the tiles the ground is unknown: the BD TOPO altitude stands in, those pieces are not written
    outside = np.nan_to_num(mapped, nan=float(np.nanmedian(mapped)))
    known_below = np.where(inside, below, outside)
    highest = np.where(inside, np.fmax(across_heights(ground, net, BED_HALF), known_below), outside)
    z = track_heights(net, kind, highest, known_below, mapped)
    lacking = (kind == BRIDGE) & on_road & (z < known_below + BRIDGE_RISE - 0.05)
    print(f'{np.sum(lacking) * SAMPLE_STEP:.0f} m de ponts releves pour laisser passer les bus')
    z = cleared(net, z, kind, np.where(on_road, known_below, np.nan))
    report(net, kind, z - known_below, inside)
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


if __name__ == '__main__':
    main()
