"""Surveyed levels: the measured heights of the few places where roads, bridges and tram tracks cross on
several levels (ADR 0012).

Elsewhere the heights come from the terrain, too coarse for the trenches and the ramps, and the headroom under
a bridge is worked out from it. That fails where a tram passes below a street that has itself climbed to pass
over another one. There, tools/surveyed_levels.json gives the heights of the LiDAR HD of the IGN along the
axes, and the profiles take them; also where the terrain grid makes a hump that does not exist (#153, RGE ALTI
of the IGN). Pure functions; coordinates in metres.
"""

from collections.abc import Sequence
from dataclasses import replace

import numpy as np
from shapely import LineString, STRtree
from shapes import locate, points
from streets import Profile, RoadEdge

REACH = 1.0  # m from the axis of an edge to the spots measured on it: two tram tracks are 3 m apart


def surveyed(
    edges: Sequence[RoadEdge], profiles: Sequence[Profile], spots: Sequence[Sequence[float]]
) -> list[Profile]:
    """The profiles through the measured `spots` [x, y, z] of their edges. The correction is interpolated
    between two spots, and fades to nothing at an end that was not measured: the edges of a node, all
    measured there or none, still meet."""
    out = list(profiles)
    if not spots:
        return out
    table = np.array(spots, dtype=np.float64)
    tree = STRtree(points(table[:, 0], table[:, 1]))
    for k, e in enumerate(edges):
        line = LineString(e.coords)
        near = np.asarray(tree.query(line, predicate='dwithin', distance=REACH), dtype=np.intp)
        if not len(near):
            continue
        p = profiles[k]
        where = locate(np.full(len(near), line, dtype=object), points(table[near, 0], table[near, 1]))
        missing = table[near, 2] - np.interp(where, p.s, p.z)
        for end, (x, y) in ((0.0, e.coords[0]), (line.length, e.coords[-1])):
            if np.hypot(table[near, 0] - x, table[near, 1] - y).min() > REACH:
                where, missing = np.append(where, end), np.append(missing, 0.0)
        order = np.argsort(where)
        out[k] = Profile(p.s, p.z + np.interp(p.s, where[order], missing[order]))
    return out


def with_walls(edges: Sequence[RoadEdge], spots: Sequence[Sequence[float]]) -> list[RoadEdge]:
    """The edges, those measured at two `spots` or more on the ground marked as held by walls: a ramp or a
    street above a trench. One spot is a node shared with a street that has none."""
    if not spots:
        return list(edges)
    tree = STRtree(points(np.array([p[0] for p in spots]), np.array([p[1] for p in spots])))
    return [
        replace(e, walled=True)
        if e.level == 'ground'
        and len(tree.query(LineString(e.coords), predicate='dwithin', distance=REACH)) > 1
        else e
        for e in edges
    ]
