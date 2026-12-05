"""Ground under the tram tracks (#153): flat across the track bed, like the ground under the roads (#76).

A track on its own right of way (beside a road, on grass, along a hillside) lay on the natural ground, and the
two tracks of a double track each followed their own natural height, so the bed and the tram tilted sideways.
The tracks get a profile like the roads: the smoothed natural height along the track, the two tracks of a
double track at a common height, tied at the switches, and equal to the road height where a track runs on a
road. The ground of the bed takes that height, then banks back to the ground around it.

Pure logic: tools/build_streets.py reads tracks.json and applies it to the tiles.
"""

from collections.abc import Sequence

import numpy as np
from shapely import LineString, union_all
from shapely.geometry.base import BaseGeometry
from shapes import BoolArray, FloatArray, coordinates, distances, interpolate, points
from streets import (
    BANK,
    Profile,
    RoadEdge,
    RoadHeights,
    TerrainGrid,
    dual_carriageways,
    flat_vertices,
    natural_profiles,
    node_heights,
    smoothstep,
)

# m: width of the flat bed of one track: a 2.65 m wide tram and a margin (Grenoble trams, Citadis 402 and
# TFS: 2.30 m to 2.65 m wide)
BED_WIDTH = 3.0
# m along a track over which its height eases from the road it leaves back to its own profile
TIE_LENGTH = 30.0
TILT_HALF = 1.5  # m each side of the axis where the build check measures the tilt across a track
TILT_MAX = 0.04  # m/m: tilt across a track reported by the build check (the bed of a tramway is level)
TILT_STEP = 2.0  # m between the samples of the build check


def track_edges(records: Sequence[Sequence[int]]) -> list[RoadEdge]:
    """The ground-level tracks of tracks.json (level 0; bridges and tunnels left out), as edges of a bed of
    BED_WIDTH m. They are marked one-way so that the two tracks of a double track share their height, like
    two carriageways (dual_carriageways)."""
    return [
        RoadEdge(
            int(r[0]),
            int(r[1]),
            BED_WIDTH,
            frozenset({'oneway'}),
            [(r[k] / 10, r[k + 1] / 10) for k in range(4, len(r), 2)],
        )
        for r in records
        if r[3] == 0
    ]


def tied_to_roads(p: Profile, on_road: BoolArray, road: FloatArray) -> Profile:
    """A track profile equal to the road height where the track is on a road (`on_road`, `road`: per
    sample), the difference interpolated between two such places and fading over TIE_LENGTH m beyond."""
    if not on_road.any():
        return p
    s_on = p.s[on_road]
    delta_on = road[on_road] - p.z[on_road]
    delta = np.interp(p.s, s_on, delta_on)
    before = np.clip(1 - (s_on[0] - p.s) / TIE_LENGTH, 0.0, 1.0)
    after = np.clip(1 - (p.s - s_on[-1]) / TIE_LENGTH, 0.0, 1.0)
    fade = np.where(p.s < s_on[0], before, np.where(p.s > s_on[-1], after, 1.0))
    return Profile(p.s, p.z + delta * fade)


def track_profiles(
    edges: Sequence[RoadEdge], terrain: TerrainGrid, roads: RoadHeights, on_roads: BaseGeometry
) -> list[Profile]:
    """Heights along the tracks: natural profiles, double tracks at a common height, tied at the switches,
    then to the roads they run on (`on_roads`: the carriageway and the flat sidewalk beside it)."""
    natural = dual_carriageways(edges, natural_profiles(edges, terrain))
    nodes = node_heights(edges, natural)
    out: list[Profile] = []
    for e, p in zip(edges, natural, strict=True):
        t = p.s / p.s[-1] if p.s[-1] > 0 else np.zeros_like(p.s)
        za, zb = nodes.get(e.a, float(p.z[0])), nodes.get(e.b, float(p.z[-1]))
        tied = Profile(p.s, p.z + (za - p.z[0]) * (1 - t) + (zb - p.z[-1]) * t)
        line = LineString(e.coords)
        xs, ys = coordinates(interpolate(line, p.s))
        on_road = distances(on_roads, points(xs, ys)) <= 0
        road = np.zeros_like(p.s)
        if on_road.any():
            road[on_road] = roads.heights(xs[on_road], ys[on_road])
        out.append(tied_to_roads(tied, on_road, road))
    return out


def bed_zone(edges: Sequence[RoadEdge]) -> BaseGeometry:
    """The flat beds of the tracks."""
    return union_all([LineString(e.coords).buffer(e.width / 2, quad_segs=2) for e in edges])


def track_ground(
    xs: FloatArray,
    ys: FloatArray,
    ground: FloatArray,
    bed: BaseGeometry,
    tracks: RoadHeights,
    keep: BoolArray,
) -> FloatArray:
    """Ground of a tile (n x n vertices from its south-west corner) with the track beds: the track height on
    every triangle touching a bed, then a bank of BANK m back to `ground`. The `keep` vertices (roads,
    terraces) keep their height: a track on a road lies on the road."""
    if bed.is_empty:
        return ground
    n = round(len(xs) ** 0.5)
    step = float(xs[1] - xs[0])
    flat = flat_vertices(bed, float(xs[0]), float(ys[0]), n, step)
    dist = np.where(flat, 0.0, distances(bed, points(xs, ys)))
    near = (dist < BANK) & ~keep
    out = ground.copy()
    if near.any():
        z = tracks.heights(xs[near], ys[near])
        blend = smoothstep(dist[near] / BANK)
        out[near] = z + (ground[near] - z) * blend
    return out


def grid_height(ground: FloatArray, ox: float, oy: float, n: int, step: float, x: float, y: float) -> float:
    """Height of an n x n ground grid at (x, y), on the two triangles of each cell like the drawn mesh
    (src/hd2d/ground.js)."""
    fx, fy = (x - ox) / step, (y - oy) / step
    ci, cj = min(n - 2, max(0, int(fx // 1))), min(n - 2, max(0, int(fy // 1)))
    tx, ty = fx - ci, fy - cj
    a, b = float(ground[cj * n + ci]), float(ground[cj * n + ci + 1])
    c, d = float(ground[(cj + 1) * n + ci]), float(ground[(cj + 1) * n + ci + 1])
    return a + (b - a) * tx + (d - b) * ty if tx >= ty else a + (c - a) * ty + (d - c) * tx


def track_tilts(
    ground: FloatArray, ox: float, oy: float, n: int, step: float, axes: Sequence[LineString]
) -> list[tuple[float, float, float]]:
    """Build check: (x, y, tilt across the track in m/m) every TILT_STEP m along the track axes, inside the
    tile."""
    size = (n - 1) * step
    out: list[tuple[float, float, float]] = []
    for axis in axes:
        s = np.arange(0.0, axis.length, TILT_STEP)
        xs, ys = coordinates(interpolate(axis, s))
        ax, ay = coordinates(interpolate(axis, np.maximum(s - 1.0, 0.0)))
        bx, by = coordinates(interpolate(axis, s + 1.0))
        norm = np.maximum(np.hypot(bx - ax, by - ay), 1e-9)
        nx, ny = -(by - ay) / norm * TILT_HALF, (bx - ax) / norm * TILT_HALF
        for x, y, dx, dy in zip(xs.tolist(), ys.tolist(), nx.tolist(), ny.tolist(), strict=True):
            ends = ((x + dx, y + dy), (x - dx, y - dy))
            if not all(ox <= px <= ox + size and oy <= py <= oy + size for px, py in ends):
                continue
            left, right = (grid_height(ground, ox, oy, n, step, px, py) for px, py in ends)
            out.append((x, y, abs(left - right) / (2 * TILT_HALF)))
    return out


def report_tilts(tilts: Sequence[tuple[float, float, float]]) -> list[str]:
    """Lines of the build log: the samples tilted across a track more than TILT_MAX, the worst first."""
    steep = sorted((t for t in tilts if t[2] > TILT_MAX), key=lambda t: -t[2])
    lines = [f'voies de tram : {len(steep)} points sur {len(tilts)} penches de plus de {TILT_MAX:.0%}']
    lines += [f'    ({x:7.0f}, {y:7.0f}) {tilt:.0%}' for x, y, tilt in steep[:10]]
    return lines
