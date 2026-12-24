"""Grade separation (#75, #86): headroom under the bridges that cross a road, and underpasses dug below the
roads they pass under.

The terrain model is too coarse to hold the embankments and cuttings of the road crossings: a bridge deck,
straight between its ends, often lay at the height of the road below it, and the two levels met. Where a
bridge crosses a ground-level road, the deck rises in a gentle hump and the road below dips in a cutting until
the deck stands CLEARANCE above it. Where a road passes under another one in a tunnel (an underpass), the
tunnel and the ramps leading to it dip in a trench until the road above stands CLEARANCE over it. Pure
functions; coordinates in metres.
"""

import heapq
from collections.abc import Sequence
from dataclasses import dataclass

import numpy as np
import numpy.typing as npt
import shapely
from shapely import LineString, Point, Polygon, STRtree, union_all
from shapely.geometry.base import BaseGeometry
from shapely.ops import substring
from shapes import (
    FloatArray,
    GeometryArray,
    coordinates,
    distances,
    interpolate,
    intersects,
    locate,
    points,
    polygon_parts,
)
from streets import Profile, RoadEdge, deck_line

# headroom of the French roads (4.75 m, ICTAAL / ARP gauge for new structures) plus the depth of a deck as
# drawn by the game (0.8 m, world.js)
CLEARANCE = 5.55  # m from the road below up to the deck surface
HUMP_GRADE = 0.06  # m/m: the deck rises at most this steeply towards the crossing (bus-friendly ramps)
CUT_GRADE = 0.08  # m/m: the road below dips at most this steeply (French urban underpasses: 6 to 8 %)
MARGIN = 1.0  # m beyond the edges of the crossing roads kept at full height or depth
COVER_MARGIN = 2.0  # m of ground kept over an underpass beyond the sides of its road (the tunnel walls)
# m of a tunnel from its mouth where the ground over it may be cut open (#175): the trench of an urban
# underpass climbs to the cover over a few 5 m ground cells
MOUTH_REACH = 25.0
# m of ground over a tunnel floor that hides its vault: the 4.5 m vault (tunnels.clearance) less the 0.5 m
# the game tolerates (tunnels.coverTolerance)
VAULT_COVER = 4.0
# the box of a tunnel as the game draws it (tunnels.wallMargin, tunnels.clearance + tunnels.slab)
WALL_MARGIN = 0.5  # m from the edge of the carriageway to the wall
ROOF_TOP = 5.5  # m from the floor up to the top of the roof slab
HAIR = 0.001  # m
# m before a mouth where a ground triangle, 5 m wide, may already climb to the cover, and the climb left out
MOUTH_FRONT = 7.5
MOUTH_STEP = 0.5
MIN_BANK = 0.1  # m²: a smaller piece of ground is not worth a record
DECK_GAP = 0.1  # m of the 0.8 m deck slab (world.js) kept above the ground under it, hiding the ground


@dataclass(frozen=True)
class Crossing:
    """A bridge edge over a ground-level edge: where (x, y), how far along each, and the missing height."""

    bridge: int
    road: int
    x: float
    y: float
    s_bridge: float
    s_road: float
    missing: float


def bridge_groups(edges: Sequence[RoadEdge]) -> list[set[int]]:
    """Bridge edges joined end to end (one structure each)."""
    bridges = [k for k, e in enumerate(edges) if e.level == 'bridge']
    parent = {k: k for k in bridges}

    def root(k: int) -> int:
        while parent[k] != k:
            parent[k] = parent[parent[k]]
            k = parent[k]
        return k

    by_node: dict[int, list[int]] = {}
    for k in bridges:
        for node in (edges[k].a, edges[k].b):
            by_node.setdefault(node, []).append(k)
    for ks in by_node.values():
        for k in ks[1:]:
            parent[root(k)] = root(ks[0])
    groups: dict[int, set[int]] = {}
    for k in bridges:
        groups.setdefault(root(k), set()).add(k)
    return list(groups.values())


def crossings(edges: Sequence[RoadEdge], profiles: Sequence[Profile]) -> list[Crossing]:
    """Every place where a bridge passes over a ground-level road that is not one of its approaches, with the
    height missing to CLEARANCE (0 when the deck is high enough)."""
    lines = [LineString(e.coords) for e in edges]
    tree = STRtree(lines)
    out: list[Crossing] = []
    for group in bridge_groups(edges):
        nodes = {n for k in group for n in (edges[k].a, edges[k].b)}
        for b in sorted(group):
            hits: list[int] = [int(v) for v in tree.query(lines[b], predicate='intersects')]
            for r in hits:
                road = edges[r]
                if road.level != 'ground' or road.a in nodes or road.b in nodes:
                    continue
                for point in points_of(lines[b].intersection(lines[r])):
                    s_b, s_r = lines[b].project(point), lines[r].project(point)
                    gap = profiles[b].at(s_b) - profiles[r].at(s_r)
                    out.append(Crossing(b, r, point.x, point.y, s_b, s_r, max(0.0, CLEARANCE - gap)))
    return out


def points_of(geom: object) -> list[Point]:
    """Points of an intersection (lines sharing a stretch count by its first point)."""
    if isinstance(geom, Point):
        return [geom]
    if isinstance(geom, LineString):
        return [Point(geom.coords[0])] if not geom.is_empty else []
    return [p for g in getattr(geom, 'geoms', []) for p in points_of(g)]


def plateau(distance: FloatArray, flat: float, height: float, grade: float) -> FloatArray:
    """`height` within `flat` of a place, then down at `grade` to 0."""
    if height <= 0:
        return np.zeros_like(distance)
    result: FloatArray = height * np.clip(1 - (distance - flat) * grade / height, 0.0, 1.0)
    return result


def separate_levels(edges: Sequence[RoadEdge], profiles: Sequence[Profile]) -> list[Profile]:
    """Profiles with the headroom of every crossing: the deck rises as much as its length allows at
    HUMP_GRADE (its ends stay put, so the ramps keep meeting the streets), and the road below dips by the
    rest, with the streets joined to it (cut_depths)."""
    found = [c for c in crossings(edges, profiles) if c.missing > 0]
    if not found:
        return list(profiles)
    out = list(profiles)
    raises: dict[int, FloatArray] = {}
    cuts: list[tuple[Crossing, float]] = []
    for c in found:
        flat = edges[c.road].width / 2 + MARGIN
        length = float(profiles[c.bridge].s[-1])
        room = min(c.s_bridge, length - c.s_bridge) - flat
        lift = min(c.missing, max(0.0, room) * HUMP_GRADE)
        hump = plateau(np.abs(profiles[c.bridge].s - c.s_bridge), flat, lift, HUMP_GRADE)
        raises[c.bridge] = np.maximum(raises.get(c.bridge, 0.0), hump)
        cuts.append((c, c.missing - lift))
    for k, lift in raises.items():
        out[k] = Profile(profiles[k].s, profiles[k].z + lift)
    for k, depth in cut_depths(edges, profiles, cuts).items():
        out[k] = Profile(profiles[k].s, out[k].z - depth)
    return out


def cut_depths(
    edges: Sequence[RoadEdge], profiles: Sequence[Profile], cuts: Sequence[tuple[Crossing, float]]
) -> dict[int, FloatArray]:
    """How deep each ground-level road dips: the road below a bridge by its cut around the crossing, and the
    streets joined to it, from junction to junction, rising back at CUT_GRADE. A street that only lies near
    the crossing keeps its height: the quays along a river beside a bridge end are not under it (#164).

    The ends of the bridges never dip, so the ramps keep meeting the decks: a road rises back at CUT_GRADE
    towards a bridge end. A road below that also leads to another bridge still dips away from it (#182)."""
    pinned = {n for e in edges if e.level == 'bridge' for n in (e.a, e.b)}
    ground = [k for k, e in enumerate(edges) if e.level == 'ground']
    depth: dict[int, FloatArray] = {}
    for c, cut in cuts:
        along = np.abs(profiles[c.road].s - c.s_road)
        dip = plateau(along, edges[c.bridge].width / 2 + MARGIN, cut, CUT_GRADE)
        depth[c.road] = np.maximum(depth.get(c.road, 0.0), dip)
    by_node: dict[int, list[int]] = {}
    for k in ground:
        for node in (edges[k].a, edges[k].b):
            by_node.setdefault(node, []).append(k)
    # deepest first: a junction takes the deepest dip that reaches it
    node_depth: dict[int, float] = {}
    queue: list[tuple[float, int]] = []

    def reach(node: int, z: float) -> None:
        if node not in pinned and z > node_depth.get(node, 0.0):
            node_depth[node] = z
            heapq.heappush(queue, (-z, node))

    for k, dip in depth.items():
        reach(edges[k].a, float(dip[0]))
        reach(edges[k].b, float(dip[-1]))
    while queue:
        z, node = -queue[0][0], queue[0][1]
        heapq.heappop(queue)
        if z < node_depth.get(node, 0.0):
            continue
        for k in by_node.get(node, []):
            other = edges[k].b if edges[k].a == node else edges[k].a
            reach(other, z - CUT_GRADE * float(profiles[k].s[-1]))
    for k in ground:
        s = profiles[k].s
        a, b = node_depth.get(edges[k].a, 0.0), node_depth.get(edges[k].b, 0.0)
        d = depth.get(k, np.zeros_like(s))
        if a > 0 or b > 0:
            d = np.maximum(d, np.maximum(a - CUT_GRADE * s, b - CUT_GRADE * (s[-1] - s)))
        if edges[k].a in pinned:
            d = np.minimum(d, CUT_GRADE * s)
        if edges[k].b in pinned:
            d = np.minimum(d, CUT_GRADE * (s[-1] - s))
        if d.any():
            depth[k] = np.clip(d, 0.0, None)
    return depth


def join_bridge_ends(edges: Sequence[RoadEdge], profiles: Sequence[Profile]) -> list[Profile]:
    """Profiles whose bridge decks meet their ramps: the road profiles may leave a node a little off the
    deck end (grade limits, junction approaches), so each deck end moves to the mean height of the ground
    roads that end at its node, the change fading linearly along the deck (#182)."""
    ends: dict[int, list[float]] = {}
    for e, p in zip(edges, profiles, strict=True):
        if e.level == 'ground':
            ends.setdefault(e.a, []).append(float(p.z[0]))
            ends.setdefault(e.b, []).append(float(p.z[-1]))
    out = list(profiles)
    for k, e in enumerate(edges):
        if e.level != 'bridge':
            continue
        p = profiles[k]
        shift_a = float(np.mean(ends[e.a])) - float(p.z[0]) if e.a in ends else 0.0
        shift_b = float(np.mean(ends[e.b])) - float(p.z[-1]) if e.b in ends else 0.0
        if shift_a or shift_b:
            t = p.s / p.s[-1] if p.s[-1] > 0 else np.zeros_like(p.s)
            out[k] = Profile(p.s, p.z + shift_a * (1 - t) + shift_b * t)
    return out


def uncovered_tunnels(
    edges: Sequence[RoadEdge], natural: dict[int, Profile], above: Sequence[LineString]
) -> set[int]:
    """Short tunnel edges with nothing over them (#219): shorter than MOUTH_REACH, so that the ground over
    them is all cut open at their mouths; both ends join open roads; no ground-level road nor any line of
    `above` (the tram tracks) crosses them; and the natural ground along them never rises VAULT_COVER over
    their straight floor. They are the OSM tunnels under what the data does not hold (a railway, a footbridge,
    a building) or under a bridge, drawn as a box standing on the ground: they are better drawn as open roads,
    which also gives the bridges above them their headroom. `natural` holds the natural profile of every
    tunnel edge."""
    open_nodes = {n for e in edges if e.level != 'tunnel' for n in (e.a, e.b)}
    lines = [LineString(e.coords) for e in edges]
    tree = STRtree(lines)
    tracks = STRtree(list(above))
    found: set[int] = set()
    for k, e in enumerate(edges):
        if (
            e.level != 'tunnel'
            or e.a not in open_nodes
            or e.b not in open_nodes
            or lines[k].length >= MOUTH_REACH
        ):
            continue
        crossed = any(
            edges[int(r)].level == 'ground' and {edges[int(r)].a, edges[int(r)].b}.isdisjoint({e.a, e.b})
            for r in tree.query(lines[k], predicate='intersects')
            if int(r) != k
        )
        if crossed or len(tracks.query(lines[k], predicate='intersects')):
            continue
        p = natural[k]
        t = p.s / p.s[-1] if p.s[-1] > 0 else np.zeros_like(p.s)
        floor = p.z[0] + (p.z[-1] - p.z[0]) * t
        if float(np.max(p.z - floor)) < VAULT_COVER:
            found.add(k)
    return found


def underpass_crossings(edges: Sequence[RoadEdge], profiles: Sequence[Profile]) -> list[Crossing]:
    """Every place where a tunnel passes under a ground-level road that does not join it, with the height
    missing to CLEARANCE (`bridge` is the road above, `road` the tunnel)."""
    lines = [LineString(e.coords) for e in edges]
    tree = STRtree(lines)
    out: list[Crossing] = []
    for t, tunnel in enumerate(edges):
        if tunnel.level != 'tunnel':
            continue
        hits: list[int] = [int(v) for v in tree.query(lines[t], predicate='intersects')]
        for r in hits:
            above = edges[r]
            if above.level != 'ground' or {above.a, above.b} & {tunnel.a, tunnel.b}:
                continue
            for point in points_of(lines[r].intersection(lines[t])):
                s_above, s_tunnel = lines[r].project(point), lines[t].project(point)
                gap = profiles[r].at(s_above) - profiles[t].at(s_tunnel)
                out.append(Crossing(r, t, point.x, point.y, s_above, s_tunnel, max(0.0, CLEARANCE - gap)))
    return out


def dig_underpasses(edges: Sequence[RoadEdge], profiles: Sequence[Profile]) -> list[Profile]:
    """Profiles with every underpass dug: the tunnel dips around each crossing by the missing height, at
    CUT_GRADE at most; each ramp (a ground-level edge joined to a tunnel end) climbs from the tunnel back to
    its other end, at CUT_GRADE or steeper when it is too short. The roads above and the streets beyond the
    ramps stay put."""
    found = [c for c in underpass_crossings(edges, profiles) if c.missing > 0]
    out = list(profiles)
    if not found:
        return out
    tunnel_depth: dict[int, FloatArray] = {}
    for c in found:
        line = LineString(edges[c.road].coords)
        xs, ys = coordinates(interpolate(line, profiles[c.road].s))
        flat = edges[c.bridge].width / 2 + MARGIN
        dip = plateau(np.hypot(xs - c.x, ys - c.y), flat, c.missing, CUT_GRADE)
        tunnel_depth[c.road] = np.maximum(tunnel_depth.get(c.road, 0.0), dip)
    ramp_depth: dict[int, FloatArray] = {}
    for t, dip in tunnel_depth.items():
        out[t] = Profile(profiles[t].s, profiles[t].z - dip)
        tunnel = edges[t]
        for node, portal in ((tunnel.a, float(dip[0])), (tunnel.b, float(dip[-1]))):
            if portal <= 0:
                continue  # this end is left at its height: its ramps need no climb (and 0 / 0 gave NaN)
            for k, e in enumerate(edges):
                if e.level != 'ground' or node not in (e.a, e.b):
                    continue
                s = profiles[k].s
                along = s if e.a == node else s[-1] - s
                climb = min(float(s[-1]), portal / CUT_GRADE)
                ramp = portal * np.clip(1 - along / climb, 0.0, 1.0)
                ramp_depth[k] = np.maximum(ramp_depth.get(k, 0.0), ramp)
    for k, dip in ramp_depth.items():
        out[k] = Profile(profiles[k].s, profiles[k].z - dip)
    return out


def approach_edges(edges: Sequence[RoadEdge]) -> set[int]:
    """Ground-level edges that start or end at a bridge: they carry the traffic up to the deck."""
    nodes = {n for e in edges if e.level == 'bridge' for n in (e.a, e.b)}
    return {k for k, e in enumerate(edges) if e.level == 'ground' and (e.a in nodes or e.b in nodes)}


def covered_ground(
    xs: FloatArray,
    ys: FloatArray,
    ground: FloatArray,
    tunnels: Sequence[tuple[RoadEdge, Profile]],
    on_roads: npt.NDArray[np.bool_],
) -> FloatArray:
    """Ground heights with the covered part of every underpass under at least CLEARANCE of ground: the
    ground there was shaped by the ramps down into the trench, and the tunnel stuck out of it (#86). Between
    the two mouths, over the road and COVER_MARGIN beyond its sides, the ground rises to the floor plus
    CLEARANCE, except on the roads (`on_roads`): the road above keeps its own surface."""
    out = ground.copy()
    pts = points(xs, ys)
    for e, p in tunnels:
        line = LineString(e.coords)
        near = np.flatnonzero((distances(line, pts) <= e.width / 2 + COVER_MARGIN) & ~on_roads)
        if not len(near):
            continue
        s = locate(np.full(len(near), line, dtype=object), pts[near])
        inside = (s > 0) & (s < line.length)
        k, along = near[inside], s[inside]
        out[k] = np.maximum(out[k], np.interp(along, p.s, p.z) + CLEARANCE)
    return out


def under_decks(
    xs: FloatArray, ys: FloatArray, ground: FloatArray, decks: Sequence[tuple[RoadEdge, Profile]]
) -> FloatArray:
    """Ground heights kept DECK_GAP below every bridge deck over them: a deck along a hillside, or lower than
    the road beside its end, sank into the ground (#182)."""
    out = ground.copy()
    pts = points(xs, ys)
    for e, p in decks:
        line, half = deck_line(e)
        near = np.flatnonzero(distances(line, pts) <= half)
        if not len(near):
            continue
        s = locate(np.full(len(near), line, dtype=object), pts[near])
        inside = (s > 0) & (s < line.length)
        # the profile runs along the edge, the deck line of an expressway beside it (same share of the length)
        k, along = near[inside], s[inside] * (LineString(e.coords).length / line.length)
        out[k] = np.minimum(out[k], np.interp(along, p.s, p.z) - DECK_GAP)
    return out


def tunnel_openings(
    tunnels: Sequence[RoadEdge], mouths: set[int], above: Sequence[RoadEdge], margin: float
) -> BaseGeometry:
    """Where the ground is cut open over the tunnel mouths (#86, #175): the first MOUTH_REACH metres of
    every tunnel end at a mouth (`mouths`: the nodes where a tunnel meets an open road) and COVER_MARGIN
    beside them, except under the roads above (`margin` beyond their carriageway). There the ground
    triangles slope from the trench up to the cover and closed the mouth; further in, the ground over a long
    tunnel stays whole."""
    parts: list[BaseGeometry] = []
    for e in tunnels:
        line = LineString(e.coords)
        reach = min(MOUTH_REACH, line.length)
        for node, start, end in ((e.a, 0.0, reach), (e.b, line.length - reach, line.length)):
            if node in mouths:
                piece = substring(line, start, end)
                if isinstance(piece, LineString):
                    parts.append(piece.buffer(e.width / 2 + COVER_MARGIN, cap_style='flat'))
    roads = union_all([LineString(e.coords).buffer(e.width / 2 + margin) for e in above])
    return union_all(parts).difference(roads)


def over_tunnels(pts: GeometryArray, tunnels: Sequence[RoadEdge]) -> npt.NDArray[np.bool_]:
    """Which points lie over the road of a tunnel, between its two mouths."""
    roads = union_all([LineString(e.coords).buffer(e.width / 2, cap_style='flat') for e in tunnels])
    return intersects(roads, pts)


def opened_triangles(
    triangles: GeometryArray,
    corners: FloatArray,
    openings: BaseGeometry,
    tunnels: Sequence[tuple[RoadEdge, Profile]],
    tracks: BaseGeometry | None = None,
) -> list[int]:
    """Ground triangles left out over the underpasses: those that touch an opening and do not lie wholly at
    the height of the cover over the nearest tunnel (`corners`: the heights of their three corners). Under
    the beds of the tram tracks (`tracks`), hiding the vault is enough: a real cover is thinner (#219)."""
    if openings.is_empty or not tunnels:
        return []
    hit = np.flatnonzero(intersects(openings, triangles))
    if not len(hit):
        return []
    lines = [LineString(e.coords) for e, _ in tunnels]
    centres = points(*coordinates(shapely.centroid(triangles[hit])))
    gaps = np.stack([distances(line, centres) for line in lines])
    nearest = np.argmin(gaps, axis=0)
    along = locate(np.asarray(lines, dtype=object)[nearest], centres)
    profiles = [p for _, p in tunnels]
    owner: list[int] = [int(t) for t in nearest]
    floors = np.array([profiles[t].at(float(si)) for t, si in zip(owner, along, strict=True)])
    cover = np.full(len(hit), CLEARANCE - 0.3)
    if tracks is not None:
        cover[intersects(tracks, triangles[hit])] = VAULT_COVER
    low = corners[hit].min(axis=1) < floors + cover
    return [int(k) for k in hit[low]]


def ground_around(
    triangles: GeometryArray,
    corners: FloatArray,
    left_out: Sequence[int],
    tunnels: Sequence[tuple[RoadEdge, Profile]],
) -> list[Polygon]:
    """The parts of the ground triangles `left_out` over the tunnel mouths that stay outside the tunnels:
    beside their walls and above their roofs. Whole triangles left out opened gaps in the hillside around the
    mouths, through which the sky showed (#219). The game draws these parts at the height of the ground. The
    ground that climbs to the cover before a mouth, across the road, stays out."""
    if not len(left_out) or not tunnels:
        return []
    # the zones, the tunnel of each, and the height over its floor from which the ground is in the way
    zones: list[tuple[Polygon, int, float]] = []
    for t, (e, _) in enumerate(tunnels):
        line = LineString(e.coords)
        zones.append((line.buffer(e.width / 2 + WALL_MARGIN, cap_style='flat'), t, -np.inf))
        for (x, y), (bx, by) in ((e.coords[0], e.coords[1]), (e.coords[-1], e.coords[-2])):
            reach = MOUTH_FRONT / float(np.hypot(x - bx, y - by))
            front = LineString([(x, y), (x + (x - bx) * reach, y + (y - by) * reach)])
            zones.append((front.buffer(e.width / 2, cap_style='flat'), t, MOUTH_STEP))
    tree = STRtree([zone for zone, _, _ in zones])
    out: list[Polygon] = []
    for k in left_out:
        triangle: Polygon = triangles[k]
        rest: BaseGeometry = triangle
        ring = list(triangle.exterior.coords)[:3]
        near: list[int] = [int(z) for z in tree.query(triangle, predicate='intersects')]
        for found in near:
            zone, t, step = zones[found]
            line, profile = LineString(tunnels[t][0].coords), tunnels[t][1]
            over = [
                float(z) - profile.at(line.project(Point(c))) for z, c in zip(corners[k], ring, strict=True)
            ]
            # a hair wider than the triangle: rounding left a hairline of it along its own edges
            low = below_zero(ring, [h - ROOF_TOP for h in over]).buffer(HAIR, join_style='mitre')
            if step > 0:
                low = low.difference(below_zero(ring, [h - step for h in over]))
            rest = rest.difference(zone.intersection(low))
        out += [p for p in polygon_parts(rest) if p.area > MIN_BANK]
    return out


def below_zero(ring: Sequence[tuple[float, ...]], values: Sequence[float]) -> Polygon:
    """The part of a triangle where a height given at its three corners, linear in between, is negative."""
    kept: list[tuple[float, float]] = []
    for i, (x, y, *_) in enumerate(ring):
        (nx, ny, *_), v, following = ring[(i + 1) % 3], values[i], values[(i + 1) % 3]
        if v < 0:
            kept.append((x, y))
        if (v < 0) != (following < 0):
            t = v / (v - following)
            kept.append((x + (nx - x) * t, y + (ny - y) * t))
    return Polygon(kept) if len(kept) > 2 else Polygon()
