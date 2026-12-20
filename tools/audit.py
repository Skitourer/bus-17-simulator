"""World audit (#176): pure checks of the built tiles that find visible defects.

Each check takes the geometry of a tile (or of the whole world, for the bridges) in metres, in the game
frame, and returns findings: a kind, a place and a value that grows with the defect. `places` merges the
findings of one kind that lie close together, so a report lists each defect once.
"""

import math
from collections.abc import Callable, Sequence
from dataclasses import dataclass

import numpy as np
from shapely import LineString, MultiPolygon, Point, Polygon, STRtree, unary_union
from shapely.geometry.base import BaseGeometry
from shapes import BoolArray, FloatArray, contains, coordinates, distances, interpolate, points, polygons

TRAM_HALF_WIDTH = 1.2  # m: Alstom Citadis 402, 2.4 m wide
DECOR_CLEARANCE = TRAM_HALF_WIDTH + 0.2  # m from a track axis: closer, a building, tree or pole hits the tram
SEAM_TOLERANCE = 0.05  # m: heights are stored in dm, so two tiles agree within rounding
HEIGHT_RANGE = (-50.0, 4000.0)  # m: below the Isère valley floor or above the Alps, a height is corrupt
STEEP_ROAD = 0.25  # m/m under a carriageway: steeper than any street of Grenoble (Montée de Chalemont ~20 %)
TRACK_TILT = 0.04  # m/m across a track: the #153 criterion, a tram bed is flat across
TRACK_GRADE = 0.10  # m/m along a track: TRACK_GRADE_MAX (8 %, trackbed.py) and a margin for the 5 m grid
TILT_HALF_SPAN = 1.5  # m each side of the axis where the tilt is measured (half the 3 m bed)
GRADE_HALF_SPAN = 5.0  # m each side of a sample where the grade is measured (two grid cells)
TRACK_SAMPLE = 2.0  # m between samples along a track
HOLE_AREA = 1.0  # m² of a ground triangle left out under water and covered by neither water nor dry land
COARSE_ABOVE = 0.5  # m the coarse far terrain may rise above a tile ground before it shows through (#167)
COARSE_SINK = 40.0  # m the coarse terrain is lowered around the tiles (tiles.coarseSink, game.json)
COARSE_MARGIN = 10.0  # m it stays below their lowest ground (tiles.coarseMargin, game.json)
DECK_JOIN = 0.5  # m between two decks, or a deck and the ground, that still meet without a visible step
JOIN_REACH = 1.0  # m beside a deck end where a surface still meets it
DECK_PROBE = 4.0  # m beyond a deck end where the road it leads to is measured across (#222)
DECK_WIDTH_GAP = 0.5  # m of road width beyond the deck before the deck shows narrower than its road
DECK_WIDTH_REACH = 5.0  # m measured beyond each deck edge: a wider road there is a junction, not a road
DECK_BURIED = 0.5  # m of ground over a deck before it shows as buried
END_MARGIN = 10.0  # m from a deck end where a crossing road joins the ramp rather than passing under it
BUS_HEADROOM = 3.9  # m from a road to the deck surface above it: a 3.1 m bus and the 0.8 m deck (world.js)
RAIL_ON_DECK = 0.5  # m a bridge track may stray beyond the edge of its deck
# the tunnel vault of the game (#219, tunnels in game.json) and the ground over it
TUNNEL_VAULT = 4.5  # m over the floor (tunnels.clearance)
COVER_TOLERANCE = 0.5  # m (tunnels.coverTolerance)
# m behind a mouth where the 5 m ground grid may still be climbing over the headwall: one cell. The game
# keeps the walls over a longer ramp (tunnels.mouthRamp, 11 m), the vault shows above the ground there
MOUTH_CELL = 6.0
PLACE_RADIUS = 30.0  # m: findings of one kind this close are the same place

KINDS: dict[str, tuple[str, str]] = {
    'invalid_height': ('heights', 'missing or out-of-range ground heights'),
    'seam': ('m', 'height step between two neighbouring tiles (hole in the ground)'),
    'hole': ('m2', 'ground left out under water, covered by neither water nor dry land'),
    'coarse_above': ('m', 'coarse far terrain above the tile ground (#167)'),
    'deck_end': ('m', 'bridge or underpass end that meets neither the ground nor another deck'),
    'deck_buried': ('m', 'bridge deck under the ground'),
    'tunnel_open': ('m', 'tunnel vault above the ground (#219)'),
    'deck_narrow': ('m', 'bridge deck narrower than the road it leads to (#222)'),
    'low_clearance': ('m', 'road or track under a bridge without room for a bus (missing headroom)'),
    'rail_off_deck': ('m', 'tram track on a bridge beyond the edge of its deck'),
    'building_on_track': ('m', 'building inside the clearance of a tram track'),
    'tree_on_track': ('m', 'tree inside the clearance of a tram track'),
    'pole_on_track': ('m', 'overhead-line pole inside the clearance of a tram track'),
    'platform_on_track': ('m', 'platform under the body of the tram'),
    'tree_on_road': ('m', 'tree on a carriageway (depth inside)'),
    'building_on_road': ('m2', 'building over a carriageway'),
    'steep_road': ('%', 'ground under a carriageway steeper than any street'),
    'track_tilt': ('%', 'tram track tilted across'),
    'track_grade': ('%', 'tram track steeper than a tram can climb'),
}


@dataclass(frozen=True)
class Finding:
    """One defect at one point: `value` grows with how bad it is, in the unit of its kind."""

    kind: str
    x: float
    y: float
    value: float


@dataclass(frozen=True)
class Place:
    """Findings of one kind merged around the worst one."""

    kind: str
    x: float
    y: float
    value: float
    count: int


@dataclass(frozen=True)
class Grid:
    """Ground heights of a tile (m), row by row from the south, cells split south-west to north-east."""

    ox: float
    oy: float
    step: float
    heights: FloatArray  # n x n

    @property
    def size(self) -> float:
        return self.step * (self.heights.shape[0] - 1)

    def inside(self, xs: FloatArray, ys: FloatArray) -> BoolArray:
        """Whether each point lies on the tile."""
        return (xs >= self.ox) & (ys >= self.oy) & (xs <= self.ox + self.size) & (ys <= self.oy + self.size)

    def at(self, xs: FloatArray, ys: FloatArray) -> FloatArray:
        """Heights on the drawn triangles (points outside are clamped to the border cells)."""
        h = self.heights
        ny, nx = h.shape
        fx, fy = (xs - self.ox) / self.step, (ys - self.oy) / self.step
        ci = np.clip(np.floor(fx), 0, nx - 2).astype(np.intp)
        cj = np.clip(np.floor(fy), 0, ny - 2).astype(np.intp)
        tx, ty = fx - ci, fy - cj
        a, b = h[cj, ci], h[cj, ci + 1]
        c, d = h[cj + 1, ci], h[cj + 1, ci + 1]
        return np.where(tx >= ty, a + (b - a) * tx + (d - b) * ty, a + (c - a) * ty + (d - c) * tx)


@dataclass(frozen=True)
class Deck:
    """A bridge deck, an underpass floor or a terrace: a centreline with heights (m) and a half width."""

    half_width: float
    xyz: FloatArray  # k x 3

    @property
    def line(self) -> LineString:
        return LineString(self.xyz[:, :2])

    def z_at(self, x: float, y: float) -> float:
        """Height of the centreline where (x, y) projects on it."""
        line = self.line
        along = line.project(Point(x, y))
        steps = np.hypot(*np.diff(self.xyz[:, :2], axis=0).T)
        return float(np.interp(along, np.concatenate([[0.0], np.cumsum(steps)]), self.xyz[:, 2]))


def invalid_heights(grid: Grid) -> list[Finding]:
    """Ground heights that are not numbers or lie outside any height of the region."""
    h = grid.heights
    bad = ~np.isfinite(h) | (h < HEIGHT_RANGE[0]) | (h > HEIGHT_RANGE[1])
    if not bad.any():
        return []
    j, i = np.argwhere(bad)[0]
    return [Finding('invalid_height', grid.ox + i * grid.step, grid.oy + j * grid.step, float(bad.sum()))]


def seam_gaps(west: Grid, east: Grid | None, south: Grid, north: Grid | None) -> list[Finding]:
    """Height steps along the shared edges of a tile and its east and north neighbours."""
    found: list[Finding] = []
    if east is not None:
        gap = np.abs(west.heights[:, -1] - east.heights[:, 0])
        ys = west.oy + np.arange(gap.size, dtype=np.float64) * west.step
        xs = np.full(gap.size, east.ox, dtype=np.float64)
        found += _over(gap, xs, ys, 'seam', SEAM_TOLERANCE)
    if north is not None:
        gap = np.abs(south.heights[-1, :] - north.heights[0, :])
        xs = south.ox + np.arange(gap.size, dtype=np.float64) * south.step
        ys = np.full(gap.size, north.oy, dtype=np.float64)
        found += _over(gap, xs, ys, 'seam', SEAM_TOLERANCE)
    return found


def _over(values: FloatArray, xs: FloatArray, ys: FloatArray, kind: str, limit: float) -> list[Finding]:
    """Findings where a value exceeds its limit."""
    keep = np.flatnonzero(values > limit)
    return [Finding(kind, float(xs[k]), float(ys[k]), float(values[k])) for k in keep]


def triangle_slopes(grid: Grid) -> tuple[FloatArray, FloatArray, FloatArray]:
    """Centroids (x, y) and steepest grade of every ground triangle, first triangles of the cells first."""
    h, s = grid.heights, grid.step
    a, b = h[:-1, :-1], h[:-1, 1:]
    c, d = h[1:, :-1], h[1:, 1:]
    first = np.hypot(b - a, d - b) / s
    second = np.hypot(d - c, c - a) / s
    m = h.shape[0] - 1
    ci, cj = np.meshgrid(np.arange(m, dtype=np.float64), np.arange(m, dtype=np.float64))
    xs = grid.ox + s * np.concatenate([(ci + 2 / 3).ravel(), (ci + 1 / 3).ravel()])
    ys = grid.oy + s * np.concatenate([(cj + 1 / 3).ravel(), (cj + 2 / 3).ravel()])
    return xs, ys, np.concatenate([first.ravel(), second.ravel()])


def steep_roads(grid: Grid, road: BaseGeometry) -> list[Finding]:
    """Ground triangles under the carriageway steeper than any street."""
    if road.is_empty:
        return []
    xs, ys, grades = triangle_slopes(grid)
    steep = grades > STEEP_ROAD
    if not steep.any():
        return []
    xs, ys, grades = xs[steep], ys[steep], grades[steep]
    on = contains(road, points(xs, ys))
    return [
        Finding('steep_road', float(x), float(y), float(g))
        for x, y, g in zip(xs[on], ys[on], grades[on], strict=True)
    ]


def _samples(line: LineString) -> tuple[FloatArray, FloatArray, FloatArray, FloatArray]:
    """Points every TRACK_SAMPLE m along a line, with the unit vector along it."""
    s = np.arange(0.0, line.length, TRACK_SAMPLE)
    xs, ys = coordinates(interpolate(line, s))
    ax, ay = coordinates(interpolate(line, np.maximum(s - 0.5, 0.0)))
    bx, by = coordinates(interpolate(line, np.minimum(s + 0.5, line.length)))
    norm = np.maximum(np.hypot(bx - ax, by - ay), 1e-9)
    return xs, ys, (bx - ax) / norm, (by - ay) / norm


def track_slopes(grid: Grid, rails: list[LineString]) -> list[Finding]:
    """Samples of the tracks on the ground tilted across, or steeper along than a tram climbs."""
    found: list[Finding] = []
    for line in rails:
        if line.length < 2 * GRADE_HALF_SPAN:
            continue
        xs, ys, ux, uy = _samples(line)
        left_x, left_y = xs - uy * TILT_HALF_SPAN, ys + ux * TILT_HALF_SPAN
        right_x, right_y = xs + uy * TILT_HALF_SPAN, ys - ux * TILT_HALF_SPAN
        ok = grid.inside(left_x, left_y) & grid.inside(right_x, right_y)
        tilt = np.abs(grid.at(left_x, left_y) - grid.at(right_x, right_y)) / (2 * TILT_HALF_SPAN)
        found += _over(np.where(ok, tilt, 0.0), xs, ys, 'track_tilt', TRACK_TILT)
        ahead_x, ahead_y = xs + ux * GRADE_HALF_SPAN, ys + uy * GRADE_HALF_SPAN
        back_x, back_y = xs - ux * GRADE_HALF_SPAN, ys - uy * GRADE_HALF_SPAN
        ok = grid.inside(ahead_x, ahead_y) & grid.inside(back_x, back_y)
        # only where the line goes on both ways: at its ends, the samples would leave the track
        s = np.arange(xs.size) * TRACK_SAMPLE
        ok &= (s >= GRADE_HALF_SPAN) & (s <= line.length - GRADE_HALF_SPAN)
        grade = np.abs(grid.at(ahead_x, ahead_y) - grid.at(back_x, back_y)) / (2 * GRADE_HALF_SPAN)
        found += _over(np.where(ok, grade, 0.0), xs, ys, 'track_grade', TRACK_GRADE)
    return found


def decor_on_tracks(
    rails: list[LineString],
    buildings: Sequence[BaseGeometry],
    trees: FloatArray,
    poles: FloatArray,
    platforms: Sequence[BaseGeometry],
) -> list[Finding]:
    """Buildings, trees, poles and platforms inside the clearance of a track: values are the intrusion."""
    if not rails:
        return []
    axes = unary_union(rails)
    found: list[Finding] = []
    for kind, shapes, limit in (
        ('building_on_track', buildings, DECOR_CLEARANCE),
        ('platform_on_track', platforms, TRAM_HALF_WIDTH),
    ):
        for shape in shapes:
            gap = shape.distance(axes)
            if gap < limit:
                c = shape.representative_point() if gap > 0 else shape.intersection(axes).centroid
                found.append(Finding(kind, c.x, c.y, limit - gap))
    for kind, pts in (('tree_on_track', trees), ('pole_on_track', poles)):
        if pts.size:
            gaps = distances(axes, points(pts[:, 0], pts[:, 1]))
            found += _over(DECOR_CLEARANCE - gaps, pts[:, 0], pts[:, 1], kind, 0.0)
    return found


def decor_on_roads(road: BaseGeometry, buildings: list[Polygon], trees: FloatArray) -> list[Finding]:
    """Trees standing on a carriageway (value: depth inside) and buildings over it (value: area)."""
    if road.is_empty:
        return []
    found: list[Finding] = []
    if trees.size:
        pts = points(trees[:, 0], trees[:, 1])
        inside = contains(road, pts)
        depth = distances(road.boundary, pts)
        found += _over(np.where(inside, depth, 0.0), trees[:, 0], trees[:, 1], 'tree_on_road', 0.5)
    for shape in buildings:
        over = shape.intersection(road)
        if over.area > 2.0:
            c = over.representative_point()
            found.append(Finding('building_on_road', c.x, c.y, over.area))
    return found


def uncovered_water(grid: Grid, wet: list[int], cover: BaseGeometry) -> list[Finding]:
    """Ground triangles left out under water that neither the water nor the dry pieces cover: holes."""
    if not wet:
        return []
    m = grid.heights.shape[0] - 1
    s = grid.step
    rings: list[list[tuple[float, float]]] = []
    for k in wet:
        first, cell = k < m * m, k % (m * m)
        x, y = grid.ox + (cell % m) * s, grid.oy + (cell // m) * s
        tip = (x + s, y) if first else (x, y + s)
        rings.append([(x, y), tip, (x + s, y + s), (x, y)])
    found: list[Finding] = []
    for tri in polygons(np.asarray(rings, dtype=np.float64)):
        missing = tri.area - tri.intersection(cover).area
        if missing > HOLE_AREA:
            c = tri.centroid
            found.append(Finding('hole', c.x, c.y, missing))
    return found


def sunk_coarse(coarse: Grid, lowest: Callable[[float, float, float, float], float | None]) -> Grid:
    """The coarse terrain as the game draws it (coarse.js): around the tiles, COARSE_SINK below its natural
    height and COARSE_MARGIN below the lowest ground within one step of a vertex."""
    h = coarse.heights.copy()
    s = coarse.step
    for j in range(h.shape[0]):
        for i in range(h.shape[1]):
            x, y = coarse.ox + i * s, coarse.oy + j * s
            low = lowest(x - s, y - s, x + s, y + s)
            if low is not None:
                h[j, i] = min(h[j, i] - COARSE_SINK, low - COARSE_MARGIN)
    return Grid(coarse.ox, coarse.oy, s, h)


def coarse_above(grid: Grid, coarse: Grid, every: int = 2) -> list[Finding]:
    """The worst point where the drawn coarse far terrain rises above the tile ground (#167), if any.

    The coarse mesh is split along the same south-west to north-east diagonal as the tiles, so `Grid.at`
    gives its drawn height."""
    h = grid.heights[::every, ::every]
    span = every * grid.step
    rows, cols = h.shape
    xs = np.tile(grid.ox + np.arange(cols, dtype=np.float64) * span, rows)
    ys = np.repeat(grid.oy + np.arange(rows, dtype=np.float64) * span, cols)
    excess = coarse.at(xs, ys) - h.ravel()
    k = int(np.argmax(excess))
    if excess[k] <= COARSE_ABOVE:
        return []
    return [Finding('coarse_above', float(xs[k]), float(ys[k]), float(excess[k]))]


class HeightLookup:
    """Heights of the ground grids of the whole world (None off the tiles), and the terraces above them."""

    def __init__(
        self, grids: dict[tuple[int, int], Grid], size: float, x0: float, y0: float, terraces: list[Deck]
    ) -> None:
        self.grids, self.size, self.x0, self.y0 = grids, size, x0, y0
        self.terraces = terraces
        self.terrace_tree = STRtree([t.line.buffer(t.half_width) for t in terraces])

    def at(self, x: float, y: float) -> float | None:
        """Height of the ground grid at a point (under the terraces and the decks)."""
        grid = self.grids.get((math.floor((x - self.x0) / self.size), math.floor((y - self.y0) / self.size)))
        if grid is None:
            return None
        return float(grid.at(np.array([x]), np.array([y]))[0])

    def lowest(self, x0: float, y0: float, x1: float, y1: float) -> float | None:
        """Lowest ground of the tiles inside a rectangle, widened to whole cells (None off the tiles)."""
        low = math.inf
        for i in range(math.floor((x0 - self.x0) / self.size), math.floor((x1 - self.x0) / self.size) + 1):
            for j in range(
                math.floor((y0 - self.y0) / self.size), math.floor((y1 - self.y0) / self.size) + 1
            ):
                grid = self.grids.get((i, j))
                if grid is None:
                    continue
                n = grid.heights.shape[0]
                c0, c1 = (
                    max(0, math.floor((x0 - grid.ox) / grid.step)),
                    min(n - 1, math.ceil((x1 - grid.ox) / grid.step)),
                )
                r0, r1 = (
                    max(0, math.floor((y0 - grid.oy) / grid.step)),
                    min(n - 1, math.ceil((y1 - grid.oy) / grid.step)),
                )
                low = min(low, float(grid.heights[r0 : r1 + 1, c0 : c1 + 1].min()))
        return None if low == math.inf else low

    def on_terrace(self, xs: FloatArray, ys: FloatArray) -> BoolArray:
        """Whether each point lies on a terrace."""
        hits = self.terrace_tree.query(points(xs, ys), predicate='intersects')
        out = np.zeros(xs.size, dtype=np.bool_)
        out[hits[0]] = True
        return out


def deck_ends(
    decks: list[Deck], heights: HeightLookup, tunnel_mouths: Sequence[tuple[float, float]] = ()
) -> list[Finding]:
    """Deck ends that meet no other deck, no terrace and not the ground: a step, a gap or a wall at the end.

    A surface within JOIN_REACH beside the end counts: decks and terraces are only centrelines and widths,
    and the ground a 5 m grid. An end that goes on into a tunnel (`tunnel_mouths`, its end points) is not
    drawn beyond: it is left out."""
    surfaces = decks + heights.terraces
    mouths = STRtree([Point(x, y) for x, y in tunnel_mouths])
    tree = STRtree([d.line.buffer(d.half_width + JOIN_REACH) for d in surfaces])
    found: list[Finding] = []
    for k, deck in enumerate(decks):
        for x, y, z in deck.xyz[[0, -1]].tolist():
            if len(mouths.query(Point(x, y).buffer(JOIN_REACH))):
                continue
            near = [surfaces[int(m)] for m in tree.query(Point(x, y), predicate='intersects') if m != k]
            ground = heights.at(x, y)
            gaps = [abs(d.z_at(x, y) - z) for d in near] + ([abs(ground - z)] if ground is not None else [])
            if gaps and min(gaps) > DECK_JOIN:
                found.append(Finding('deck_end', x, y, min(gaps)))
    return found


def narrow_decks(bridges: list[Deck], road: BaseGeometry) -> list[Finding]:
    """Bridge ends whose deck is narrower than the road just beyond them (#222): the road is measured
    across, DECK_PROBE beyond the end; a road wider than the deck by DECK_WIDTH_REACH on both sides is a
    junction and is left out."""
    found: list[Finding] = []
    for deck in bridges:
        xy = deck.xyz[:, :2]
        if len(xy) < 2:
            continue
        for end, inner in ((xy[0], xy[1]), (xy[-1], xy[-2])):
            out = end - inner
            size = float(np.hypot(*out))
            if size == 0:
                continue
            u = out / size
            n = np.array([-u[1], u[0]])
            q = end + u * DECK_PROBE
            reach = deck.half_width + DECK_WIDTH_REACH
            across = LineString([q - n * reach, q + n * reach]).intersection(road)
            pieces = [g for g in _lines_of(across) if g.distance(Point(*q)) < 1e-6]
            if not pieces:
                continue
            width = pieces[0].length
            gap = width - 2 * deck.half_width
            if gap > DECK_WIDTH_GAP and width < 2 * reach - 1e-6:
                found.append(Finding('deck_narrow', float(end[0]), float(end[1]), gap))
    return found


def _lines_of(geometry: BaseGeometry) -> list[LineString]:
    """The line pieces of an intersection result."""
    if isinstance(geometry, LineString):
        return [] if geometry.is_empty else [geometry]
    return [g for g in getattr(geometry, 'geoms', []) if isinstance(g, LineString)]


def buried_decks(bridges: list[Deck], heights: HeightLookup) -> list[Finding]:
    """Samples of bridge decks under the drawn ground."""
    found: list[Finding] = []
    for deck in bridges:
        for x, y, z in deck.xyz[1:-1]:
            ground = heights.at(float(x), float(y))
            if ground is not None and ground - z > DECK_BURIED:
                found.append(Finding('deck_buried', float(x), float(y), ground - float(z)))
    return found


def open_tunnels(tunnels: list[Deck], heights: HeightLookup) -> list[Finding]:
    """Segments of the tunnel floors whose vault rises above the ground (#219): the ground over both ends
    lies below the vault, beyond one cell behind a mouth. Like tunnel.js coveredSegments, which the game
    uses to leave out the walls and vault there, but with a shorter ramp: the game keeps the walls behind a
    mouth up to tunnels.mouthRamp, where they still show. The value is how far the vault rises above the
    ground, at the middle of the segment."""
    found: list[Finding] = []
    for tunnel in tunnels:
        xyz = tunnel.xyz
        ground = np.array([heights.at(float(x), float(y)) for x, y, _ in xyz], dtype=np.float64)
        if np.isnan(ground).any():
            continue  # a floor running off the loaded tiles: its ground is unknown
        rise = xyz[:, 2] + TUNNEL_VAULT - ground
        under = rise <= COVER_TOLERANCE
        if not under.any():
            kept = np.zeros(len(xyz) - 1, dtype=np.bool_)
        else:
            kept = under[:-1] | under[1:]
            lengths = np.hypot(*np.diff(xyz[:, :2], axis=0).T)
            for order in (np.arange(len(kept)), np.arange(len(kept))[::-1]):
                run = [int(i) for i in order[: int(np.argmax(kept[order]))]]
                if lengths[run].sum() <= MOUTH_CELL:
                    kept[run] = True
        for i in np.flatnonzero(~kept):
            x, y = (xyz[i, :2] + xyz[i + 1, :2]) / 2
            found.append(Finding('tunnel_open', float(x), float(y), float(rise[i : i + 2].mean())))
    return found


def low_clearances(bridges: list[Deck], below: list[LineString], heights: HeightLookup) -> list[Finding]:
    """Ground roads and tracks that pass under a bridge without room for a bus."""
    lines = [d.line for d in bridges]
    tree = STRtree(lines)
    found: list[Finding] = []
    for road in below:
        for k in tree.query(road, predicate='intersects'):
            deck = bridges[int(k)]
            for p in _points_of(road.intersection(lines[int(k)])):
                ends = (Point(deck.xyz[0, :2]), Point(deck.xyz[-1, :2]))
                if min(p.distance(e) for e in ends) < END_MARGIN:
                    continue
                ground = heights.at(p.x, p.y)
                if ground is None:
                    continue
                room = deck.z_at(p.x, p.y) - ground
                if room < BUS_HEADROOM:
                    found.append(Finding('low_clearance', p.x, p.y, BUS_HEADROOM - room))
    return found


def _points_of(geom: BaseGeometry) -> list[Point]:
    """The points of an intersection (a line overlap counts by its middle)."""
    if geom.is_empty:
        return []
    if isinstance(geom, Point):
        return [geom]
    parts = getattr(geom, 'geoms', None)
    if parts is not None:
        return [q for part in parts for q in _points_of(part)]
    return [geom.interpolate(0.5, normalized=True)] if isinstance(geom, LineString) else []


def rails_off_decks(bridge_rails: list[LineString], bridges: list[Deck]) -> list[Finding]:
    """Samples of the tracks on bridges that lie beyond the edge of every deck."""
    if not bridge_rails:
        return []
    shapes = MultiPolygon([d.line.buffer(d.half_width, cap_style='flat') for d in bridges])
    found: list[Finding] = []
    for line in bridge_rails:
        xs, ys, _, _ = _samples(line)
        out = distances(shapes, points(xs, ys))
        found += _over(out, xs, ys, 'rail_off_deck', RAIL_ON_DECK)
    return found


def places(findings: list[Finding], radius: float = PLACE_RADIUS) -> list[Place]:
    """Findings merged by kind around the worst one within `radius`, worst first in each kind."""
    out: list[Place] = []
    by_kind: dict[str, list[Finding]] = {}
    for f in findings:
        by_kind.setdefault(f.kind, []).append(f)
    for kind in [k for k in KINDS if k in by_kind]:
        cells: dict[tuple[int, int], list[int]] = {}
        merged: list[list[float]] = []  # x, y, value, count
        for f in sorted(by_kind[kind], key=lambda f: -f.value):
            cx, cy = math.floor(f.x / radius), math.floor(f.y / radius)
            near = [
                m
                for dx in (-1, 0, 1)
                for dy in (-1, 0, 1)
                for m in cells.get((cx + dx, cy + dy), [])
                if math.hypot(merged[m][0] - f.x, merged[m][1] - f.y) < radius
            ]
            if near:
                merged[near[0]][3] += 1
                continue
            cells.setdefault((cx, cy), []).append(len(merged))
            merged.append([f.x, f.y, f.value, 1])
        out += [Place(kind, x, y, v, int(n)) for x, y, v, n in merged]
    return out


def reports_found(
    reports: Sequence[tuple[float, float]], found: Sequence[Place], reach: float = PLACE_RADIUS
) -> list[list[str]]:
    """For each defect reported in the game (#193), the kinds of the audit places within `reach` of it: an
    empty list is a defect only a player saw."""
    return [sorted({p.kind for p in found if math.hypot(p.x - x, p.y - y) <= reach}) for x, y in reports]
