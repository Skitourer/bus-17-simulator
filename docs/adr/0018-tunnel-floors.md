# ADR 0018: Tunnel floors

_[Français](0018-tunnel-floors.fr.md)_ · Status: accepted · Date: 2026-12-18

## Context

Only the underpasses under a street (#86) had a floor in the tiles; the other road tunnels (40
edges, 3.8 km, the longest about 560 m) ended in a dark 10 m mouth and no vehicle drove through them
(#175). Their profile followed the natural ground, so it climbed over the hill above them.

## Decision

- Every road tunnel edge gets a floor record in the `tunnels` list of its tile, with the same format
  as before (`[edge, width, x, y, z, ...]`): the tile format does not change.
- A tunnel floor runs straight between its two nodes, like a bridge deck. The nodes inside a chain of
  tunnel edges take the mean of their neighbours weighted by 1 / length, so the floor keeps a steady
  grade from mouth to mouth; a group of tunnel edges with no mouth keeps its natural heights.
- The ground over every tunnel stays at least `CLEARANCE` above the floor; it is cut open only over
  the first 25 m from each mouth, where the trench climbs to the cover.
- The road traffic drives through every tunnel; pedestrians and the guidance lanes still leave them
  out.
- Update (#219): a tunnel edge shorter than 25 m, between two open roads, with no ground road nor
  tram track over it and no hill above, is drawn as an open road (OSM tunnels under a railway, a
  building or a bridge the data does not hold as such). A tunnel end within the carriageway of the
  road it passes under gets no headwall. The ground over a tunnel is not cut open under a tram track,
  and the retaining walls, piers and platforms over a tunnel stop above its vault.
- Update (#219): of the ground triangles cut open over a mouth, the parts beside the walls and above the
  roof slab are kept, in the optional `mouth_ground` list of the tile (`ground_around` in
  `tools/overpasses.py`): left out whole, they opened gaps in the hillside.

## Consequences

- More floor records (40 tunnel edges instead of the underpasses only); measured in the PR.
- The existing underpasses get a straight floor instead of the natural profile before the cut: a
  data change, not a format change.
- The tunnel interiors (walls, roof, lights) and the cameras inside them are drawn by the game
  (#175, second PR).

## Rejected alternatives

- A separate `bores` list for the long tunnels: two code paths for the same floor.
- Keeping the natural profile with the grade limit: the floor climbed through the rock and came out
  of the hill.
