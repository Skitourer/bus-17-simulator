"""Builds data/grenoble/tracks.json: the tram tracks, the tram routes matched on them, their platforms (#138).

Usage:  uv run python tools/build_tracks.py      (after build_line.py)
Data (c) OpenStreetMap contributors, ODbL (Geofabrik extract, tools/osm.py, ADR 0015).

Output (local frame of the lines, decimetres):
  { "attribution": ...,
    "nodes": [x, y, ...],                       graph nodes (track ends, switches, crossings)
    "edges": [[a, b, oneway, level, x0, y0, x1, y1, ...], ...]   a, b: node indices; oneway (OSM `oneway`):
                                                0 both ways, 1 from a to b only, -1 from b to a only;
                                                level: 0 ground, 1 bridge, 2 tunnel
    "maxspeed": [km/h, ...]                      speed limit of each edge (OSM `maxspeed`), 0 when unknown
    "platforms": [[x0, y0, x1, y1, ...], ...]   platform outlines (closed) or lines
    "routes": { line id: [ { "edges": [k, ...]  (k >= 0: edge k from a to b; k < 0: edge -k-1 from b to a),
                                                the matched tracks after the tracks leading into them
                             "stops": [[platform, "left" | "right"], ...] }, ... ] } }
                                                one entry per route of the line file, stops in its order;
                                                [-1, ""] when no platform was found
"""

import os
from typing import Any

from geo import make_proj
from lines import ORIGIN, corridor, read_trams, routes_xy
from osm import Selector, elements
from roads import Edge, Way, split_ways
from shapely import LineString, Polygon, STRtree, unary_union
from shapely import Point as ShapelyPoint
from shapely.geometry.base import BaseGeometry
from sources import ROOT, write_json
from tracks import (
    MatchSettings,
    clear_platform,
    directions,
    is_running_track,
    lead_in,
    match_route,
    platform_side,
    speed_limit,
    stop_platform,
    track_level,
)

OUT = os.path.join(ROOT, 'data', 'grenoble', 'tracks.json')
TRACK_AREA = 60.0  # m around the tram routes: the tracks and platforms read from OSM
# the GTFS shapes follow the track axis within a few metres; the two tracks of a line are about 3.5 m apart
SETTINGS = MatchSettings(
    reach=12.0, offset_cost=0.2, wrong_side_cost=2.0, end_reach=60.0, skip_cost=10.0, gap=8.0
)
PLATFORM_REACH = 25.0  # m from the GTFS stop position to its platform (the stop sits on the platform)
# a platform edge stands half a 2.4 m Citadis and a 0.1 m boarding gap from the track axis (#179)
PLATFORM_CLEARANCE = 1.3
# m from the track axis to the platform of a stop: PLATFORM_CLEARANCE and the slack of the OSM outlines (up to
# 2.2 m on the network), short of a platform across the other track (3.9 m at the least)
PLATFORM_BESIDE = 2.5
PLATFORM_WIDTH = 3.0  # m: an OSM platform drawn as a line becomes a band this wide beside its track
# m of track kept behind the start of a route: the 44 m tram, the approach to its first stop
# (gameplay.startApproach, 50 m) and room for a second player's tram queued behind it
LEAD_REACH = 150.0
LEAD_TURN = (
    0.8  # rad (46 deg): sharper than any switch or curve at a node, so a track running back is left out
)


def platform_shape(coords: list[tuple[float, float]]) -> BaseGeometry:
    """A platform as an area when its way is closed, as a line otherwise."""
    if len(coords) >= 4 and coords[0] == coords[-1]:
        return Polygon(coords)
    return LineString(coords)


def track_line(path: list[tuple[int, bool]], edges: list[Edge]) -> LineString:
    """The matched tracks of a route as one line, in running order."""
    pts: list[tuple[float, float]] = []
    for k, forward in path:
        coords = edges[k].coords if forward else edges[k].coords[::-1]
        pts += coords if not pts else coords[1:]
    return LineString(pts)


def dm(v: float) -> int:
    return round(v * 10)


def main() -> None:
    to_xy, _ = make_proj(*ORIGIN)
    trams = read_trams()
    area = corridor([route for line in trams for route in routes_xy(line)], TRACK_AREA)
    print('Voies de tram OSM...')
    ways = [
        Way(el['id'], el['nodes'], [to_xy(g['lat'], g['lon']) for g in el['geometry']], el['tags'])
        for el in elements([Selector('way', 'railway', '^tram$')], area, to_xy)
        if 'geometry' in el and is_running_track(el['tags'])
    ]
    nodes, edges = split_ways(ways)
    index = {n: i for i, n in enumerate(nodes)}
    print(f'{len(ways)} voies, {len(nodes)} noeuds, {len(edges)} troncons')
    platform_els = [
        el for el in elements([Selector('way', 'railway', '^platform$')], area, to_xy) if 'geometry' in el
    ]
    axes = unary_union([LineString(e.coords) for e in edges])
    platforms = [
        clear_platform(
            platform_shape([to_xy(g['lat'], g['lon']) for g in el['geometry']]),
            axes,
            PLATFORM_CLEARANCE,
            PLATFORM_WIDTH,
        )
        for el in platform_els
    ]
    tree = STRtree(platforms)
    print(f'{len(platforms)} quais')

    routes: dict[str, list[dict[str, Any]]] = {}
    for line in trams:
        routes[line['id']] = []
        for k, (route, pts) in enumerate(zip(line['routes'], routes_xy(line), strict=True)):
            match = match_route(pts, edges, SETTINGS)
            track = track_line(match.edges, edges) if match.edges else LineString(pts)
            stops: list[list[Any]] = []
            for stop in route['stops']:
                spot = ShapelyPoint(stop['x'], stop['y'])
                p = stop_platform(track, spot, tree, PLATFORM_REACH, PLATFORM_BESIDE)
                if p is None:
                    stops.append([-1, ''])
                    continue
                stops.append([p, platform_side(track, track.project(spot), platforms[p])])
            missing = [s['name'] for s, (p, _) in zip(route['stops'], stops, strict=True) if p < 0]
            gaps = ', '.join(f'{a:.0f}-{b:.0f} m' for a, b in match.gaps) or 'aucun'
            print(
                f'  ligne {line["id"]} parcours {k} : {len(match.edges)} troncons, trous : {gaps}, ', end=''
            )
            print(f'arrets sans quai : {missing or "aucun"}')
            # the platform sides are read on the matched tracks: the lead-in may pass near other stops
            path = [*lead_in(match.edges, edges, LEAD_REACH, LEAD_TURN), *match.edges]
            routes[line['id']].append(
                {'edges': [e if forward else -e - 1 for e, forward in path], 'stops': stops}
            )
    write_json(
        OUT,
        {
            'attribution': '© contributeurs OpenStreetMap (ODbL)',
            'nodes': [dm(v) for xy in nodes.values() for v in xy],
            'edges': [
                [index[e.a], index[e.b], oneway_code(*directions(e.tags)), track_level(e.tags)]
                + [dm(v) for xy in e.coords for v in xy]
                for e in edges
            ],
            'maxspeed': [speed_limit(e.tags) for e in edges],
            'platforms': [platform_coords(p) for p in platforms],
            'routes': routes,
        },
    )


def oneway_code(forward: bool, backward: bool) -> int:
    """0 both ways, 1 forward only, -1 backward only."""
    return 0 if forward and backward else 1 if forward else -1


def platform_coords(platform: BaseGeometry) -> list[int]:
    """Flat decimetre coordinates of a platform outline or line."""
    if isinstance(platform, Polygon):
        return [dm(v) for xy in platform.exterior.coords for v in xy]
    if isinstance(platform, LineString):
        return [dm(v) for xy in platform.coords for v in xy]
    raise TypeError(f'quai inattendu : {platform.geom_type}')


if __name__ == '__main__':
    main()
