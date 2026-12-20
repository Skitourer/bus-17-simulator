"""Builds data/grenoble/roads.json: the drivable road graph from OpenStreetMap (Overpass).

Usage:  uv run python tools/build_roads.py      (after build_line.py, build_map.py and build_buildings.py)
Only the roads of the corridor around the lines are kept (tools/lines.py, ADR 0010).
Data (c) OpenStreetMap contributors, ODbL.

Output (local frame, coordinates in decimetres, compact arrays to keep the file small):
  { "attribution": ...,
    "classes": ["primary", ...],                          # class index -> name
    "flags": ["oneway", ...],                             # bit i of the flag mask -> name; "built_up":
                                                          # in a town, village or hamlet (#94)
    "nodes": [x0, y0, x1, y1, ...],                       # graph node i at (x[2i], y[2i+1])
    "edges": [ [a, b, class, width_dm, layer, flag_mask, x, y, x, y, ...], ... ],
    "signals": [ [node, node, ...], ... ],    # junctions with traffic lights, one cycle per group
    "crossings": [x0, y0, x1, y1, ...],       # pedestrian crossings mapped in OSM, on the roads (#212)
    "maxspeed": [km/h, ...] }                 # speed limit of each edge from OSM, 0 unknown (#266)
"""

import os

from buildings import RECORD_HEAD
from geo import douglas_peucker, make_proj
from lines import LINES_DIR, corridor, read_lines, routes_xy, world_routes
from osm import Selector, elements
from roads import (
    HIGHWAY_REGEX,
    ROAD_CLASSES,
    Edge,
    Way,
    built_up_edges,
    carried_limits,
    coverage_gaps,
    crossing_points,
    has_bus_lane,
    highway_base,
    is_expressway,
    parse_maxspeed,
    road_width,
    route_edges,
    signal_groups,
    split_ways,
)
from shapely import LineString
from sources import CACHE, ROOT, read_json, write_json

LINE_INDEX = os.path.join(LINES_DIR, 'index.json')
OUT = os.path.join(ROOT, 'data', 'grenoble', 'roads.json')
GAP_DIST = 8.0  # m: a route sample farther than this from every road is a coverage gap
GAP_STEP = 5.0  # m between route samples
BUILDINGS = os.path.join(CACHE, 'buildings.json')
# Built-up areas (#94): a road sample with at least BUILT_UP_COUNT buildings, or footprints covering
# BUILT_UP_COVER of the ground, within BUILT_UP_RADIUS m is in a town, village or hamlet. INSEE joins
# buildings less than 200 m apart into one built-up area; this tighter rule (tuned on the hamlets along
# the N62 in the Chartreuse) keeps isolated farms in the countryside.
BUILT_UP_RADIUS = 50.0
BUILT_UP_COUNT = 5
BUILT_UP_COVER = 0.12
BUILT_UP_STEP = 20.0  # m between road samples
BUILT_UP_SHARE = 0.5  # share of the samples of a road piece
SIMPLIFY_M = 0.3  # Douglas-Peucker tolerance: well below a lane width, halves the file size
ROUTE_TOLERANCE = 6.0  # m: the GTFS shape drifts up to a few metres from the OSM centre line
ROUTE_SHARE = 0.6  # share of an edge length along the route for the edge to carry the line
# OSM signals stand on the junction node or a few metres before the stop line of each approach
SIGNAL_REACH = 25.0  # m from a signal to the junction it controls
SIGNAL_GATHER = 30.0  # m: signalised junctions this close (dual carriageways crossing) share one cycle
# a `highway=crossing` node stands on the road way, so on its centre line (a few dm off once simplified)
CROSSING_SNAP = 2.0  # m
CROSSING_MERGE = 4.0  # m: a crossing way and its tagged node, or the two halves of a crossing, are one


def edge_flags(tags: dict[str, str]) -> list[str]:
    """Rendering and driving flags of a road piece."""
    flags: list[str] = []
    if tags.get('oneway') in ('yes', '1', 'true') or tags.get('junction') in ('roundabout', 'circular'):
        flags.append('oneway')
    if tags.get('oneway') == '-1':
        flags.append('oneway_reverse')
    if tags.get('junction') in ('roundabout', 'circular'):
        flags.append('roundabout')
    if tags.get('bridge', 'no') != 'no':
        flags.append('bridge')
    tunnel = tags.get('tunnel', 'no')
    if tunnel == 'building_passage' or (tunnel == 'no' and tags.get('covered') == 'yes'):
        flags.append('passage')  # at street level under a building: drawn and driven like a street
    elif tunnel != 'no':
        flags.append('tunnel')
    if has_bus_lane(tags):
        flags.append('bus_lane')
    if tags.get('highway', '').endswith('_link'):
        flags.append('link')
    if is_expressway(tags):
        flags.append('expressway')
    return flags


CLASSES = sorted({cls for cls, _ in ROAD_CLASSES.values()})
FLAGS = [
    'oneway',
    'oneway_reverse',
    'roundabout',
    'bridge',
    'tunnel',
    'bus_lane',
    'link',
    'passage',
    'built_up',
    'expressway',
]


def edge_record(e: Edge, index: dict[int, int], on_bus_route: bool, built_up: bool) -> list[int]:
    """[a, b, class, width_dm, layer, flag_mask, x, y, ...] (see the module docstring)."""
    base = highway_base(e.tags) or 'residential'
    layer = e.tags.get('layer', '0')
    mask = sum(1 << FLAGS.index(f) for f in edge_flags(e.tags) + (['built_up'] if built_up else []))
    return [
        index[e.a],
        index[e.b],
        CLASSES.index(ROAD_CLASSES[base][0]),
        round(road_width(e.tags, on_bus_route) * 10),
        int(layer) if layer.lstrip('-').isdigit() else 0,
        mask,
        *(round(v * 10) for xy in douglas_peucker(e.coords, SIMPLIFY_M) for v in xy),
    ]


def footprint_summary(flat: list[int]) -> tuple[float, float, float]:
    """Centre (mean of the corners) and area of a footprint [x0, y0, x1, y1, ...] in decimetres, in metres."""
    xs, ys = flat[0::2], flat[1::2]
    n = len(xs)
    twice = sum(xs[k] * ys[(k + 1) % n] - xs[(k + 1) % n] * ys[k] for k in range(n))
    return sum(xs) / n / 10, sum(ys) / n / 10, abs(twice) / 200


def main() -> None:
    lines = read_lines()
    routes = [route for line in lines for route in routes_xy(line)]
    area = corridor(world_routes())
    to_xy, _ = make_proj(*read_json(LINE_INDEX)['origin'])
    print('Graphe routier OSM...')
    ways = [
        Way(el['id'], el['nodes'], [to_xy(g['lat'], g['lon']) for g in el['geometry']], el.get('tags', {}))
        for el in elements([Selector('way', 'highway', HIGHWAY_REGEX)], area, to_xy)
        if 'geometry' in el and highway_base(el.get('tags', {}))
    ]
    all_nodes, all_edges = split_ways(ways)
    # only the roads of the corridor around the lines, like the tiles (ADR 0010)
    edges = [e for e in all_edges if area.intersects(LineString(e.coords))]
    used = {n for e in edges for n in (e.a, e.b)}
    nodes = {nid: xy for nid, xy in all_nodes.items() if nid in used}
    index = {nid: i for i, nid in enumerate(nodes)}
    print(f'{len(ways)} voies, {len(nodes)} noeuds, {len(edges)} troncons ({len(all_edges)} dans l emprise)')

    print('Feux OSM...')
    signal_nodes = {
        el['id']: el for el in elements([Selector('node', 'highway', '^traffic_signals$')], area, to_xy)
    }
    signals = [to_xy(el['lat'], el['lon']) for el in signal_nodes.values()]
    groups = signal_groups(signals, nodes, edges, SIGNAL_REACH, SIGNAL_GATHER)
    print(f'{len(signals)} feux, {len(groups)} carrefours a feux')

    print('Passages pietons OSM...')
    crossing_nodes = [
        to_xy(el['lat'], el['lon'])
        for el in elements([Selector('node', 'highway', '^crossing$')], area, to_xy)
    ]
    crossing_ways = [
        [to_xy(g['lat'], g['lon']) for g in el['geometry']]
        for el in elements([Selector('way', 'footway', '^crossing$')], area, to_xy)
        if 'geometry' in el
    ]
    crossings = crossing_points(crossing_nodes, crossing_ways, edges, CROSSING_SNAP, CROSSING_MERGE)
    print(f'{len(crossing_nodes)} noeuds et {len(crossing_ways)} voies de passage, {len(crossings)} passages')

    on_route = route_edges(edges, routes, ROUTE_TOLERANCE, ROUTE_SHARE)
    print(f'{len(on_route)} troncons parcourus par les lignes')
    footprints = [footprint_summary(b[RECORD_HEAD:]) for b in read_json(BUILDINGS)['b']]
    built_up = built_up_edges(
        edges, footprints, BUILT_UP_RADIUS, BUILT_UP_COUNT, BUILT_UP_COVER, BUILT_UP_STEP, BUILT_UP_SHARE
    )
    tagged = [parse_maxspeed(e.tags) for e in edges]
    limits = carried_limits(edges, tagged)
    mapped = sum(1 for v in limits if v > 0)
    print(f'{sum(1 for v in tagged if v > 0)} troncons avec maxspeed, {mapped} avec ceux de la meme route')
    print(f'{mapped} troncons avec une vitesse limite OSM, {len(edges) - mapped} sans (defaut du jeu)')
    for base in ROAD_CLASSES:
        of_class = [k for k, e in enumerate(edges) if highway_base(e.tags) == base]
        if of_class:
            known = sum(1 for k in of_class if limits[k] > 0)
            rural = sum(1 for k in of_class if not limits[k] and k not in built_up)
            print(f'  {base:14s} {known:6d} / {len(of_class):6d}, {rural} inconnus hors zone batie')
    length = sum(LineString(e.coords).length for e in edges)
    urban = sum(LineString(edges[i].coords).length for i in built_up)
    print(f'{len(built_up)} troncons en zone batie ({urban / length:.0%} de la longueur)')
    for line in lines:
        for k, route in enumerate(routes_xy(line)):
            gaps = coverage_gaps(route, edges, GAP_DIST, GAP_STEP)
            total = sum(b - a for a, b in gaps)
            print(f'  ligne {line["id"]} parcours {k} : {len(gaps)} trous, {total:.0f} m hors reseau')
            for a, b in gaps:
                print(f'    {a:6.0f} - {b:6.0f} m')

    write_json(
        OUT,
        {
            'attribution': '© contributeurs OpenStreetMap (ODbL)',
            'classes': CLASSES,
            'flags': FLAGS,
            'nodes': [round(v * 10) for xy in nodes.values() for v in xy],
            'edges': [edge_record(e, index, i in on_route, i in built_up) for i, e in enumerate(edges)],
            'signals': [[index[n] for n in group] for group in groups],
            'crossings': [round(v * 10) for xy in crossings for v in xy],
            'maxspeed': limits,
        },
    )


if __name__ == '__main__':
    main()
