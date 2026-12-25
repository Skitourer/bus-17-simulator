# ADR 0019: Lane markings and expressways

_[Français](0019-road-markings-and-expressways.fr.md)_ · Status: accepted · Date: 2026-12-18

## Context

Motorways and trunk roads were folded into the `primary` class: the game could not tell the A480
from a town boulevard. A dual carriageway is two one-way edges, and one-way edges had no marking
at all; the tunnels had none either.

## Decision

- `roads.json` gains an `expressway` flag, appended to the flag table: motorways and their links,
  and the trunk roads tagged `motorroad=yes` or one-way (dual carriageways). A single-carriageway
  trunk road through a town stays a street.
- The number of lanes is the carriageway width counted in `LANE_WIDTH` (the width came from
  `lanes` in the first place).
- The tiles gain `lane_lines` (dashes between the lanes going the same way, and the centre lines in
  the tunnels) and `edge_lines` (expressway edge lines), as `[kind, level, x, y, ...]`; level 2
  lines are drawn on the tunnel floor.
- Dash patterns follow the IISR 7th part (VC20250404, art. 113 and 114): centre and lane lines
  are T'1 (1.5 m dashes, 5 m gaps) in built-up areas and T1 (3 m, 10 m) in the country and on the
  expressways; T4 (39 m, 13 m) along the hard shoulder, T'3 (20 m, 6 m) on the edge of the links,
  a continuous line by the central reserve. The existing town centre lines (3 m, 5 m, no French
  type) become T'1, and the country roads get their centre line from `lane_lines`. The values live in `game.json` (`world`); the lines stay
  wider than the real 2u-3u (u = 7.5 cm on expressways) to show at the HD-2D resolution.

## Consequences

- Older tiles without the new keys still load (both are optional).
- The expressways have no crossing, sidewalk, kerb or pedestrian. Each one-way carriageway (not a
  link) has a 2.5 m hard shoulder on its right, inside the road surface. The tiles gain `barriers`
  (`[kind, level, x, y, ...]`): a concrete wall in the central reserve and a steel rail beyond the
  shoulder, or on both sides of a link or a two-way expressway.
- Update (interchanges): the bridge decks carry their markings and barriers too (level 1, at the
  deck height); an expressway deck is 1 m wider on each side so that the barriers stand in front
  of its parapet. Where carriageways overlap at a slip road, a barrier stops at the other
  carriageway, and the lines of a link stop at the expressway, whose lines go on.
- Update (gores): a barrier stops before a junction only where a street (no expressway) leaves on
  its side; at an exit or an entry, where only expressway carriageways and links meet, the barriers go
  on until they reach the other carriageway, and the wall of the central reserve is never cut by a link
  (slip roads leave and join on the right; OSM often draws them over the carriageway near the gore).
  Where the deck of a link overlaps the expressway deck, the game leaves out the parapet pieces that
  stand on the other deck at about its height.
- Update (dash chains, #225): OSM splits a carriageway into many ways, and each one restarted the dash
  pattern, so a T4 line showed dashes of every length. The tiles gain `lane_starts` and `edge_starts`
  (optional, one per line, in dm): how far along its chain of edges (joined end to end at a node of no
  other edge, in the same direction) each line starts; the game starts its dashes at that phase. The
  lines are also cut at the tile edges, each piece in its own tile: a line kept whole in the tile of its
  first point was missing until that tile, up to a kilometre away, was loaded.
- Update (bridges, #221): the centre line of a two-way town street on a bridge moves from `centre_lines`,
  which has no level and was painted on the ground under the deck, to `lane_lines` (level 1). The game cuts
  the long lines into pieces of `markingStep` (2.5 m) at most: straight from end to end, the edge lines went
  up to 1.4 m under the decks whose slope changes.

## Rejected alternatives

- A new `motorway` road class: every class table (speeds, widths, crossings) would need a new
  entry for what is a flag on top of `primary`.
- One polyline per chain (#225): a chain runs over many tiles and would load with the tile of its start
  only, and it changes level at each bridge, which is one level per line.
- Drawing the lines from `roads.json` in the game: the tiles already carry the trimmed centre lines
  and the junction areas are only known to the tile build.
