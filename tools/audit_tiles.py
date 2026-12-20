"""Audits every tile of the built world (#176) and prints its defects, grouped by place, worst first.

Each tile is checked on its own on every CPU core; the bridges, the seams between tiles and the roads under
the bridges are then checked across the whole world. Reads only `data/` (no network).

    uv run poe audit [--top 15] [--json report.json] [--tiles 10_20,11_20]
"""

import argparse
import json
import os
import urllib.parse
from collections.abc import Callable
from concurrent.futures import ProcessPoolExecutor
from dataclasses import asdict, dataclass, field
from typing import Any

import audit
import numpy as np
from audit import Deck, Finding, Grid, HeightLookup
from shapely import LineString, MultiPolygon, Polygon, STRtree, unary_union
from shapely.geometry.base import BaseGeometry
from shapes import points
from sources import ROOT, progress, read_json

DATA = os.path.join(ROOT, 'data', 'grenoble')
BRIDGE_FLAG, TUNNEL_FLAG = 'bridge', 'tunnel'
PLATFORM_HALF_WIDTH = 1.0  # m: a platform drawn as a line is widened to 2 m (tramway.js)

type TileKey = tuple[int, int]


@dataclass
class TileResult:
    """What one tile brings to the world checks."""

    key: TileKey
    grid: Grid
    findings: list[Finding] = field(default_factory=list[Finding])
    bridges: list[Deck] = field(default_factory=list[Deck])
    tunnels: list[Deck] = field(default_factory=list[Deck])
    terraces: list[Deck] = field(default_factory=list[Deck])
    bridge_rails: list[LineString] = field(default_factory=list[LineString])


_index: dict[str, Any] = {}
_data = DATA


def _setup(index: dict[str, Any], data: str) -> None:
    """Worker state: the tile index and the data folder."""
    global _index, _data
    _index, _data = index, data


def _pairs(flat: list[int], ox: float, oy: float) -> list[tuple[float, float]]:
    return [(ox + flat[k] / 10, oy + flat[k + 1] / 10) for k in range(0, len(flat) - 1, 2)]


def _polygons(rings_list: list[list[list[int]]], ox: float, oy: float) -> list[Polygon]:
    out: list[Polygon] = []
    for rings in rings_list:
        outer, *holes = [_pairs(r, ox, oy) for r in rings]
        if len(outer) >= 3:
            out.append(Polygon(outer, [h for h in holes if len(h) >= 3]))
    return out


def _union(shapes: list[Polygon]) -> BaseGeometry:
    return unary_union([s.buffer(0) for s in shapes]) if shapes else MultiPolygon()


def _decks(records: list[list[int]], ox: float, oy: float) -> list[Deck]:
    out: list[Deck] = []
    for rec in records:
        xyz = np.asarray(rec[1:], dtype=np.float64).reshape(-1, 3) / 10
        if len(xyz) >= 2:
            xyz[:, 0] += ox
            xyz[:, 1] += oy
            out.append(Deck(rec[0] / 20, xyz))
    return out


def _lines(flats: list[list[int]], ox: float, oy: float) -> list[LineString]:
    return [LineString(p) for p in (_pairs(f, ox, oy) for f in flats) if len(p) >= 2]


def _platforms(flats: list[list[int]], ox: float, oy: float) -> list[BaseGeometry]:
    out: list[BaseGeometry] = []
    for flat in flats:
        pts = _pairs(flat, ox, oy)
        closed = len(pts) >= 4 and pts[0] == pts[-1]
        out.append(Polygon(pts) if closed else LineString(pts).buffer(PLATFORM_HALF_WIDTH, cap_style='flat'))
    return out


def audit_tile(key: TileKey) -> TileResult:
    """Checks of one tile that need nothing beyond it."""
    i, j = key
    ix = _index
    ox, oy = ix['x0'] + i * ix['size'], ix['y0'] + j * ix['size']
    tile = read_json(os.path.join(_data, 'tiles', f't_{i}_{j}.json'))
    n = round(ix['size'] / ix['step']) + 1
    heights = np.asarray([np.nan if v is None else v / 10 for v in tile['ground']], dtype=np.float64)
    grid = Grid(ox, oy, ix['step'], heights.reshape(n, n))
    road = _union(_polygons(tile.get('road', []), ox, oy))
    buildings = [p for p in (Polygon(_pairs(b[5:], ox, oy)) for b in tile.get('buildings', [])) if p.is_valid]
    trees = np.asarray(_pairs(tile.get('trees', []), ox, oy), dtype=np.float64).reshape(-1, 2)
    poles = np.asarray([(ox + p[0] / 10, oy + p[1] / 10) for p in tile.get('poles', [])], dtype=np.float64)
    rails = _lines(tile.get('rails', []), ox, oy)
    bridge_rails = _lines(tile.get('bridge_rails', []), ox, oy)
    cover = _union(_polygons(tile.get('water', []), ox, oy) + _polygons(tile.get('dry', []), ox, oy))
    findings = [
        *audit.invalid_heights(grid),
        *audit.steep_roads(grid, road),
        *audit.track_slopes(grid, rails),
        *audit.decor_on_tracks(
            rails, buildings, trees, poles.reshape(-1, 2), _platforms(tile.get('platforms', []), ox, oy)
        ),
        *audit.decor_on_roads(road, buildings, trees),
        *audit.uncovered_water(grid, tile.get('wet', []), cover),
        *audit.narrow_decks(_decks(tile.get('bridges', []), ox, oy), road),
    ]
    return TileResult(
        key,
        grid,
        findings,
        bridges=_decks(tile.get('bridges', []), ox, oy),
        tunnels=_decks([rec[1:] for rec in tile.get('tunnels', [])], ox, oy),
        terraces=_decks(tile.get('terraces', []), ox, oy),
        bridge_rails=bridge_rails,
    )


def coarse_grid(terrain: dict[str, Any]) -> Grid:
    """The coarse IGN grid of terrain.json, drawn far around the tiles."""
    g = terrain['coarse']
    heights = np.asarray(g['dm'], dtype=np.float64).reshape(g['ny'], g['nx']) / 10
    return Grid(g['x0'], g['y0'], g['step'], heights)


def ground_lines(data: str) -> list[LineString]:
    """Roads and tram tracks at ground level, which may pass under a bridge."""
    roads = read_json(os.path.join(data, 'roads.json'))
    above = (1 << roads['flags'].index(BRIDGE_FLAG)) | (1 << roads['flags'].index(TUNNEL_FLAG))
    out = [
        LineString(np.asarray(e[6:], dtype=np.float64).reshape(-1, 2) / 10)
        for e in roads['edges']
        if e[4] == 0 and not e[5] & above
    ]
    tracks = read_json(os.path.join(data, 'tracks.json'))
    out += [
        LineString(np.asarray(e[4:], dtype=np.float64).reshape(-1, 2) / 10)
        for e in tracks['edges']
        if e[3] == 0
    ]
    return out


def tunnel_mouths(data: str) -> list[tuple[float, float]]:
    """End points of the road tunnels: a deck that goes on into one ends out of sight."""
    roads = read_json(os.path.join(data, 'roads.json'))
    flag = 1 << roads['flags'].index(TUNNEL_FLAG)
    return [(e[k] / 10, e[k + 1] / 10) for e in roads['edges'] if e[5] & flag for k in (6, len(e) - 2)]


def unique(decks: list[Deck]) -> list[Deck]:
    """Decks listed once (terraces are repeated in every tile they touch)."""
    seen: set[bytes] = set()
    out: list[Deck] = []
    for d in decks:
        sig = np.round(d.xyz, 1).tobytes()
        if sig not in seen:
            seen.add(sig)
            out.append(d)
    return out


def world_checks(results: list[TileResult], data: str, coarse: Grid) -> list[Finding]:
    """Checks across the tiles: seams, bridges, the roads under them; drops the false alarms on decks."""
    grids = {r.key: r.grid for r in results}
    first = results[0].grid
    size = first.size
    x0, y0 = first.ox - results[0].key[0] * size, first.oy - results[0].key[1] * size
    bridges = unique([d for r in results for d in r.bridges])
    tunnels = unique([d for r in results for d in r.tunnels])
    terraces = unique([d for r in results for d in r.terraces])
    heights = HeightLookup(grids, size, x0, y0, terraces)
    steps: list[Callable[[], list[Finding]]] = [
        lambda: [
            f
            for (i, j), grid in grids.items()
            for f in audit.seam_gaps(grid, grids.get((i + 1, j)), grid, grids.get((i, j + 1)))
        ],
        lambda: audit.deck_ends(bridges + tunnels, heights, tunnel_mouths(data)),
        lambda: audit.buried_decks(bridges, heights),
        lambda: audit.open_tunnels(tunnels, heights),
        lambda: audit.low_clearances(bridges, ground_lines(data), heights),
        lambda: audit.rails_off_decks([line for r in results for line in r.bridge_rails], bridges),
        # every tile loaded: the coarse terrain as the game draws it around them
        lambda: coarse_checks(grids, audit.sunk_coarse(coarse, heights.lowest)),
    ]
    found: list[Finding] = []
    for k, step in enumerate(steps):
        found += step()
        progress('world', k + 1, len(steps))
    local = [f for r in results for f in r.findings]
    return found + drop_on_decks(local, bridges + tunnels, heights)


def coarse_checks(grids: dict[TileKey, Grid], coarse: Grid) -> list[Finding]:
    """The tiles under the drawn coarse terrain (#167)."""
    return [f for grid in grids.values() for f in audit.coarse_above(grid, coarse)]


def drop_on_decks(findings: list[Finding], decks: list[Deck], heights: HeightLookup) -> list[Finding]:
    """Slopes measured on the ground grid under a deck or a terrace, where the drawn surface is the deck."""
    slopes = {'steep_road', 'track_tilt', 'track_grade'}
    check = [f for f in findings if f.kind in slopes]
    if not check:
        return findings
    xs = np.array([f.x for f in check])
    ys = np.array([f.y for f in check])
    tree = STRtree([d.line.buffer(d.half_width + 2) for d in decks])
    hidden = heights.on_terrace(xs, ys)
    hits = tree.query(points(xs, ys), predicate='intersects')
    hidden[hits[0]] = True
    kept = [f for f, h in zip(check, hidden.tolist(), strict=True) if not h]
    return [f for f in findings if f.kind not in slopes] + kept


def report(places: list[audit.Place], top: int) -> str:
    """The places of each kind, worst first, with their coordinates in the game frame."""
    lines: list[str] = []
    for kind, (unit, doc) in audit.KINDS.items():
        mine = [p for p in places if p.kind == kind]
        if not mine:
            continue
        lines.append(f'\n{kind}: {len(mine)} places - {doc}')
        for p in mine[:top]:
            value = f'{p.value * 100:.0f} %' if unit == '%' else f'{p.value:.1f} {unit}'
            lines.append(f'  ({p.x:8.0f}, {p.y:8.0f})  {value:>10}  x{p.count}')
    return '\n'.join(lines)


def player_reports(path: str, places: list[audit.Place]) -> str:
    """The defects reported in the game (#193, `reports/defects.json` of the local server), each with the
    audit places found around it."""
    if not os.path.exists(path):
        return ''
    reports = read_json(path)
    kinds = audit.reports_found([(r['x'], r['y']) for r in reports], places)
    lines = ['', f'reports: {len(reports)} defects reported in the game ({path})']
    for r, found in zip(reports, kinds, strict=True):
        seen = ', '.join(found) if found else 'not found by the audit'
        lines.append(f'  #{r["id"]} ({r["x"]:8.0f}, {r["y"]:8.0f})  {r["kind"]}: {r["text"][:60]}  [{seen}]')
        lines.append(f'      {report_view(r)}')
    return '\n'.join(lines)


def report_view(report: dict[str, Any]) -> str:
    """Address of the game opening the view of a reported defect, in debug mode."""
    query = urllib.parse.urlencode(
        {'line': report['line'], 'route': report['route'], 'bus': report['vehicle']}
    )
    return f'http://localhost:8017/hd2d.html?{query}&debug&eye=' + ','.join(f'{v:g}' for v in report['eye'])


def parse_keys(spec: str | None, index: dict[str, Any]) -> list[TileKey]:
    keys = [tuple(int(v) for v in k.split('_')) for k in index['tiles']]
    if spec:
        wanted = {tuple(int(v) for v in k.split('_')) for k in spec.split(',')}
        keys = [k for k in keys if k in wanted]
    return [(k[0], k[1]) for k in keys]


def main() -> None:
    parser = argparse.ArgumentParser(description=(__doc__ or '').splitlines()[0])
    parser.add_argument('--data', default=DATA, help='folder of the built data')
    parser.add_argument('--top', type=int, default=10, help='places listed per kind')
    parser.add_argument('--json', help='write every place to this JSON file')
    parser.add_argument('--tiles', help='only these tiles: i_j,i_j,...')
    parser.add_argument('--workers', type=int, default=max(1, (os.cpu_count() or 3) - 2), help='processes')
    args = parser.parse_args()
    index = read_json(os.path.join(args.data, 'tiles', 'index.json'))
    coarse = coarse_grid(read_json(os.path.join(args.data, 'terrain.json')))
    keys = parse_keys(args.tiles, index)
    results: list[TileResult] = []
    with ProcessPoolExecutor(args.workers, initializer=_setup, initargs=(index, args.data)) as pool:
        for k, result in enumerate(pool.map(audit_tile, keys, chunksize=8)):
            progress('tiles', k + 1, len(keys))
            results.append(result)
    places = audit.places(world_checks(results, args.data, coarse))
    print(report(places, args.top))
    print(player_reports(os.path.join(ROOT, 'reports', 'defects.json'), places))
    if args.json:
        with open(args.json, 'w', encoding='utf-8') as f:
            json.dump([asdict(p) for p in places], f, indent=1)


if __name__ == '__main__':
    main()
