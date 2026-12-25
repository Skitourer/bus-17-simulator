"""Builds data/grenoble/landmarks.json: the landmarks drawn by hand in the game (#16), from OpenStreetMap
(the extract of tools/osm.py, ADR 0015) with heights from the IGN BD TOPO (tools/cache/buildings.json).

Usage:  uv run python tools/build_landmarks.py      (after build_buildings.py)
Data (c) OpenStreetMap contributors, ODbL; IGN BD TOPO, Licence Ouverte 2.0.

Output (local frame of the lines, metres):
  { "cable_car": { "name", "stations": [[x, y], [x, y]] (lower, upper), "pylons": [[x, y], ...] },
    "towers": [ { "name", "x", "y", "radius" } ],   (radius of the base)
    "walls": [ [[x, y], ...], ... ],   (fortification walls around the fort)
    "monuments": [ { "style", "ring": [[x, y], ...], "height", "roof": "flat" | "gabled", "rise",
                     "cover", "spire", "foot"?: { "style", "height" } } ],
                  (buildings drawn by hand: materials of the walls and of the roof named in
                   src/hd2d/monuments.js, `foot` the bottom of the walls in another
                   one; the game leaves out the BD TOPO buildings inside them)
    "stadiums": [ { "name", "height", "sections": [[px, py, ox, oy], ...],
                    "annexes": [ { "ring": [[x, y], ...], "height" } ] } ],
                  (stadiums drawn by hand, #298: on each ray from the centre of the pitch, counter-clockwise,
                   the edge of the pitch (px, py) and the outline (ox, oy); the game draws the pitch, the
                   stands and the roof between them, the light BD TOPO structures around in `annexes` plain,
                   and leaves out the BD TOPO buildings inside the outline and the annexes)
    "gates": [ { "name", "ring": [[x, y] x 4], "facade", "height", "top", "arch": [width, height],
                 "roof": "pavilion" | "hipped", "cover": "slate" | "tile", "band", "pediment",
                 "great_arch": [width, height] | null, "features": [...] } ]
                  (city gates drawn by hand, #298: a block on the four corners, the passage through the edge
                   `facade` (corner k to k + 1) and the opposite one, walls up to `height`, roof up to `top`,
                   a band across the faces at `band` of the walls, a pediment above the arched faces, a great
                   arch recessed around the passage, `features`: pilasters, side_doors, bretesses, dormer (the
                   last two on the face `facade` only); the BD TOPO buildings inside are left out)
    "halls": [ { "name", "ring": [[x, y] x 4], "plinth", "eave", "ridge", "lantern": [width, height],
                 "annexes": [ { "ring": [[x, y], ...], "height" } ] } ]
                  (covered markets drawn by hand, #298: the gables from corner 0 to 1 and 2 to 3, a brick
                   plinth, glazed sides to the eaves, a louvred lantern along the ridge, low annexes; the BD
                   TOPO buildings inside the body are left out)
    "shells": [ { "name", "centre": [x, y], "foot", "ridge", "thickness", "walls": [foot, top], "skirt",
                  "pier": [width, length],
                  "arms": [ { "tip", "rim": [[x, y], ...], "ridge", "inner" } x 4 ] } ]
                  (halls under four crossing vaults drawn by hand, #298: each arm has a level ridge from the
                   point `tip` of its `rim` to the centre and falls as the square of the distance to it, down
                   to `foot` on the supports, the first and last points of the rim; an arm lower than the
                   middle stops at `inner` from the centre; facades set back from the rim by `walls`, on a
                   ground floor of `skirt`; a block of `pier` under each support;
                   the BD TOPO buildings under the roof are left out)
    "composites": [ { "name", "level": [x, y], "cover"?: [[x, y], ...],
                      "prisms": [ { "ring": [[x, y], ...], "foot", "top",
                                    "skin": "panel" | "glass" | "stone" | "metal" | "white" | "concrete" |
                                            "slate" | "solar",
                                    "cap"?: [[x, y], ...], "tops"?: [m, ...] } ],
                      "panes": [ { "line": [[x, y], [x, y]], "foot", "top",
                                   "skin": "glass" | "fins" | "doors" | "stairs" | "tinted" | "flutes" |
                                           "letters" | "dark_letters", "text"?: what the letters read } ],
                      "vaults": [ { "ring": [[x, y] x 4], "foot", "eave", "ridge" } ] } ]
                  (modern buildings drawn by hand, #298: flat volumes, on the ground when `foot` is null,
                   their walls leaning to the ring `cap`, their top sloping by `tops` at each corner;
                   windows on their walls, from left to right seen from outside, and curved roofs on glazed
                   sides, the ridge halfway between corners 0-1 and 2-3; heights above the ground at `level`;
                   the BD TOPO buildings centred in the volumes on the ground or in `cover` are left out)
    "castles": [ { "name", "level": [x, y], "storeys": [[course, sill, head, width], ...],
                   "blocks": [ { "ring": [[x, y] x 4], "eave", "ridge" | null, "hips": [m, m], "shift",
                                 "flat"?, "corbels"?: [out, foot, head, spacing],
                                 "sides": [ { "windows", "dormers": [[at, width], ...], "arches",
                                              "openings"?: [[at, sill, width, height, across, up], ...],
                                              "clocks"?: [[at, height, radius], ...],
                                              "bays"?: [[at, sill, width, height], ...] } x 4
                                            ] } ],
                   "domes": [ { "block", "top", "lantern_radius", "lantern_wall", "lantern_top" } ],
                   "towers": [ { "centre": [x, y], "radius", "wall", "top", "batter" } ],
                   "terraces": [ { "ring": [[x, y], ...], "tops": [m, ...], "rails": [side, ...],
                                   "sides": [[side, { "windows", "dormers", "arches" }], ...],
                                   "gallery"?: true } ],
                   "chimneys": [ { "ring": [[x, y] x 4], "foot", "top" } ],
                   "belfries"?: [ { "centre": [x, y], "radius", "foot", "wall", "top" } ],
                   "fronts"?: [ { "ring": [[x, y] x 4], "outline": [[along, up], ...],
                                  "mouldings": [[from, to, foot, head, out], ...],
                                  "pediments": [[at, foot, width, height, out], ...],
                                  "niches", "doors": [[at, sill, width, height], ...],
                                  "clocks": [[at, height, radius], ...] } ],
                   "shapes"?: [ "plain" | "shutters" | "arch" | "bay" | "brick", ... ],
                   "look"?: "cream" | "ochre" | "bays" | "keep" | "striped" | "rose" | "yellow",
                   "cover"?: [[x, y], ...] } ]
                  (castles drawn by hand, #298: blocks under hipped roofs, the ridge along sides 0 and 2, or
                   under a dome when `ridge` is null; round towers, their foot spreading by `batter`;
                   terraces and flights of steps, the height of their top at each corner, a balustrade on
                   their `rails`, a `gallery` roofed, its first side an arcade;
                   the stone `fronts` of churches, side 0 of their base the face; windows, dormers and arched
                   doors at metres along a side from its first corner; heights above the ground at `level`;
                   plainer buildings have a `look` and the `shapes` of the windows of each storey; the BD
                   TOPO buildings inside, or in
                   `cover`, are left out)
    "churches": [ { "name", "style": "basilica" | "chapel" | "classical" | "aisled",
                    "roof": "gabled" | "hipped",
                    "outline": [[x, y], ...], "eave", "ridge", "nave": [[x, y] x 4],
                    "transept": [[x, y] x 4] | null, "apse": { "ring", "apex": [x, y], "top" } | null,
                    "tower": { "ring": [[x, y] x 4], "shaft", "belfry", "spire" } | null,
                    "portal": { "ring": [[x, y] x 4], "plinths": [[[x, y] x 4], ...],
                                "columns": [[x, y], ...] } | null,
                    "aisles"?: [ { "ring": [[x, y, z], ...] } ] } ]
                  (churches drawn by hand, #298: walls on the whole outline, the nave from its facade
                   (corner 0 to 1) under a gabled or hipped roof, the transept with its gables from corner 0
                   to 1 and 2 to 3, the apse roof fanning up to its apex, the tower, the portal standing out
                   of the facade (the outline then stops at the facade wall); the low parts of an aisled
                   church, the top of their walls up their lean-to roofs, its nave and apse rising over them;
                   the BD TOPO buildings inside are left out)
    "mansions": [ { "name", "facade": "render" | "ashlar" | "rusticated" | "museum" | "convent" |
                    "tuscan" | "parliament" | "villa",
                    "outline": [[x, y], ...],
                    "walls": [ { "eave", "storeys", "along", "line": [[x, y], ...], "floor"?,
                                 "section"?, "bays"? } ],
                    "tops": [ { "eave", "ring": [[x, y], ...], "holes": [[[x, y], ...], ...] } ],
                    "roofs": [[[x, y, z], ...], ...],
                    "closing": [[[x, y, z] x 4], ...],
                    "dormers": [ { "at": [x, y], "out": [x, y], "pitch", "eave" } ],
                    "front": { "ring": [[x, y] x 4], "eave", "clock": { "at": [x, y], "out": [x, y] } }
                             | null,
                    "towers": [ { "centre": [x, y], "radius", "base", "wall", "top" } ],
                    "lanterns"?: [ { "centre": [x, y], "sides", "radius", "foot", "wall", "top" } ],
                    "attics"?: [ { "ring": [[x, y] x 4], "foot", "top" } ],
                    "apses"?: [ { "centre": [x, y], "sides", "turn", "radius", "wall", "top" } ],
                    "chimneys"?: [ { "ring": [[x, y] x 4], "foot", "top" } ],
                    "porches"?: [ { "ring": [[x, y] x 4], "pillars": [[[x, y] x 4], ...], "floor" } ] } ]
                  (mansions drawn by hand, #298, from a way or a multipolygon of one outer way: the outline
                   and its courts in parts, the walls of each up to the eaves of its wing with 1 to 3 rows of
                   windows, 4 on rusticated walls, 1 or 2 on the museum's, 1 to 5 on the convent's (`along`:
                   the length of its ring before it; `floor`: the terrace its storeys start from on a
                   hillside, only when not 0), and its flat top, the courts left open; the planar slopes of
                   the hipped roofs of the wings, cut at the outline out to the eaves and never over a
                   neighbouring BD TOPO building; walls closing a cut slope over the eaves, or a part over a
                   lower one; the foot of each dormer on its facade with the unit normal out of it and the
                   eaves under it; the frontispiece (its front from corner 0 to 1) and the foot of its clock;
                   round towers; bell-cotes on the ridges (only on a mansion that has some); towers of
                   a few sides standing out of the facade from the ground (`turn`: the angle of the first
                   corner, rad) and chimneys across the ridges, balconies on pillars (likewise);
                   the BD TOPO buildings inside the outline and the towers are left out)
"""

import os
from typing import Any

from geo import make_proj
from landmarks import (
    CABLE_CAR_WAY,
    CASTLES,
    CHURCHES,
    COMPOSITES,
    FORT_NODE,
    GATES,
    HALLS,
    MANSIONS,
    PARTS,
    SHELLS,
    SITES,
    STADIUMS,
    TOWER_WAY,
    Footprint,
    castles,
    churches,
    composites,
    gates,
    halls,
    landmarks,
    mansions,
    monuments,
    shells,
    stadiums,
)
from lines import ORIGIN
from osm import Selector, elements
from shapely import LineString, Polygon, box, unary_union
from shapely.geometry.base import BaseGeometry
from sources import CACHE, ROOT, read_json, write_json
from streets import carriageway, load_edges
from trackbed import POLE_HALF_WIDTH, POLE_OFFSET

OUT = os.path.join(ROOT, 'data', 'grenoble', 'landmarks.json')
ROADS = os.path.join(ROOT, 'data', 'grenoble', 'roads.json')  # written by build_roads.py, an earlier step
TRACKS = os.path.join(ROOT, 'data', 'grenoble', 'tracks.json')  # written by build_tracks.py, an earlier step
ELEMENTS = sorted(
    {p.osm for p in PARTS}
    | {p.tower for p in PARTS if p.tower}
    | {s.osm for s in SITES}
    | {s.outline for s in STADIUMS}
    | {s.pitch for s in STADIUMS}
    | {g.osm for g in GATES}
    | {g.passage for g in GATES if g.passage}
    | {h.osm for h in HALLS}
    | {s.osm for s in SHELLS}
    | {c.osm for c in COMPOSITES if c.osm}
    | {c.osm for c in CASTLES if c.osm}
    | {c.osm for c in CHURCHES}
    | {m.osm for m in MANSIONS}
    | {('way', CABLE_CAR_WAY), ('way', TOWER_WAY), ('node', FORT_NODE)}
)
CITY_WALLS = Selector('way', 'barrier', '^city_wall$')
# (south, west, north, east): the old town and the Bastille
CITY_WALLS_BOX = (45.188, 5.712, 45.206, 5.738)


def bd_topo() -> list[Footprint]:
    """The BD TOPO buildings of tools/cache/buildings.json (wall height and outline)."""
    out: list[Footprint] = []
    for rec in read_json(os.path.join(CACHE, 'buildings.json'))['b']:
        ring = [(rec[k] / 10, rec[k + 1] / 10) for k in range(5, len(rec), 2)]
        out.append(Footprint(rec[0] / 10, Polygon(ring)))
    return out


def tram_zone(tracks: dict[str, Any]) -> list[BaseGeometry]:
    """The tram tracks out to their overhead line poles, and the platforms along them (tracks.json, in
    decimetres). The platforms of the trains and of the buses are left out: roofs stand on them."""
    reach = POLE_OFFSET + POLE_HALF_WIDTH
    out: list[BaseGeometry] = []
    for edge in tracks['edges']:
        flat = edge[4:]
        out.append(
            LineString([(flat[i] / 10, flat[i + 1] / 10) for i in range(0, len(flat), 2)]).buffer(reach)
        )
    lines = unary_union(out)
    for ring in tracks['platforms']:
        platform = Polygon([(ring[i] / 10, ring[i + 1] / 10) for i in range(0, len(ring), 2)])
        if platform.intersects(lines):
            out.append(platform)
    return out


def main() -> None:
    to_xy, _ = make_proj(*ORIGIN)
    south, west, north, east = CITY_WALLS_BOX
    walls_box = box(*to_xy(south, west), *to_xy(north, east))
    found = elements([CITY_WALLS], walls_box, to_xy, set(ELEMENTS))
    doc = landmarks(found, to_xy)
    bd = bd_topo()
    doc['monuments'] = monuments(found, to_xy, bd)
    doc['stadiums'] = stadiums(found, to_xy, bd)
    # the gates stand beside the carriageway drawn by build_streets from the same roads
    roads = carriageway(load_edges(read_json(ROADS)))
    doc['gates'] = gates(found, to_xy, roads)
    keep_out = unary_union([roads, *tram_zone(read_json(TRACKS))])
    doc['halls'] = halls(found, to_xy, keep_out)
    doc['shells'] = shells(found, to_xy, keep_out)
    doc['composites'] = composites(found, to_xy, keep_out)
    doc['castles'] = castles(found, keep_out)
    doc['churches'] = churches(found, to_xy, keep_out)
    doc['mansions'] = mansions(found, to_xy, bd, keep_out)
    print(
        f'{len(doc["walls"])} murs, {len(doc["cable_car"]["pylons"])} pylones, '
        f'{len(doc["monuments"])} blocs, {len(doc["stadiums"])} stades, '
        f'{len(doc["gates"])} portes, {len(doc["halls"])} halles, '
        f'{len(doc["shells"])} voutes, {len(doc["composites"])} composites, {len(doc["castles"])} castles, '
        f'{len(doc["churches"])} eglises, '
        f'{len(doc["mansions"])} hotels particuliers'
    )
    attribution = '(c) OpenStreetMap contributors, ODbL; IGN BD TOPO, Licence Ouverte 2.0'
    write_json(OUT, {'attribution': attribution, **doc})


if __name__ == '__main__':
    main()
