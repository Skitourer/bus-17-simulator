# ADR 0011: Terraces and retaining walls between close roads

_[Français](0011-terraces.fr.md)_ · Status: accepted · Date: 2026-11-28

## Context

The ground is a 5 m grid and the carriageway is cut along its triangles (ADR 0003). Where two
roads closer than a ground triangle lie at different heights (the legs of a hairpin, a road above
another one on a hillside), one triangle held both roads and the carriageway was tilted across,
up to 120 % (#92, #108). A bank cannot separate them: there is no room between the roads.

## Decision

- `tools/terraces.py` finds the stretches of road more than 0.5 m above a road less than 14.5 m
  beside it (7.5 m before #150), and keeps those where the build check finds a tilted road triangle. Each one, with
  10 m more at both ends and out of the junctions, becomes a **terrace**.
- A terrace keeps the heights of its road profile, flat across. The ground under it and between
  it and the lower road is shaped by the other roads alone, and never rises above the terrace.
- Tiles get a `terraces` list in the format of the bridges (`[width, x, y, z, ...]`), the width
  covering the carriageway and its sidewalks. Road and sidewalk pieces are cut along its edges.
- In the game, `Ground.h()` returns the terrace height inside a terrace, so the bus, the traffic,
  the markings and the road pieces sit on it. A stone retaining wall with a low parapet stands
  along its sides where the ground is lower (`world.retainingWall*` settings).
- Update (#150): a road that climbs through a bend changes height inside one ground triangle, which no
  height of its corners makes level across. Where the build check still finds a tilted triangle under a line
  route once the terraces are there, the road becomes a **level stretch**: a terrace of a few metres
  (`level_terraces`), from one place where the ground meets the road on its whole width to the next, over a
  ground that does not change. It leaves out the sidewalks beside a tram bed and in the hairpins. A road that
  touches a tram bed stays on the ground, because the track would step down to the terrace, and so does a road at the foot of a cliff.
- Update (#150), in the game: where two terraces overlap, the nearest road, for its width, gives the height
  (the first of the list held half of the other road up); past its ends, a terrace goes on at the slope of
  its road and joins the ground little by little, except at a bridge, where it is high above the ground; the ground triangles that would come out through a terrace are
  cut finer and sunk under it (`src/hd2d/sunkGround.js`, `world.terraceGround*` settings).
- Update (#150): after the node ties and the grade limits, the two carriageways of a road take
  their mean height again (`paired_carriageways`, easing in over 30 m from each end): each was
  shifted on its own, up to 0.5 m apart along the A41 at Venon. The build check no longer counts
  the ground triangles under a bridge deck or a tunnel floor (`deck_area`): the vehicles drive on
  the deck there, and the deck hides them.
- Update (#153): the ground hidden under a terrace beside a tram track takes the height of the track bed
  where no road on the ground uses it; at the height of the terrace, it tilted the bed by up to 17 %.
  A double track between two roads of different heights lies between them, and the grade of a track is
  limited over the edges that follow on from each other, so that both tracks stay level with each other
  (`tools/trackbed.py`). No track on the ground is tilted by more than 8 % across, against 18 % before.

## Consequences

- Road triangles tilted more than 7 % across: 824 before, 219 after, 1 on the routes of the
  lines (7 %); 258 terraces, 8.3 km of walls; tiles grow by 0.3 %.
- The build runs in two passes: the first shapes the ground of every tile and finds the tilted
  triangles, the second reshapes it around the terraces; it still takes about 3 minutes.

## Rejected alternatives

- **A finer ground grid where roads are close**: about 2 m would be needed between hairpin legs,
  a varying grid everywhere in the data and the game.
- **Bridges over the lower road**: decks have piers and parapets, and the vehicles use their
  height only when close to it; a terrace is ground.
- **Terraces wherever two close roads differ in height**: 39 km of walls, mostly along service
  roads and in towns where the shared ground already fits.
