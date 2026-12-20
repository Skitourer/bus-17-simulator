# ADR 0020: Tram block sections

_[Français](0020-tram-block-sections.fr.md)_ · Status: accepted · Date: 2026-12-20

## Context

The trams of the fleet only kept behind the trams of their own route and the players' trams: on the
shared trunks (B and C, A and E…) the trams of different lines drove through each other, and nothing
guarded the switches (#237). `tracks.json` holds the track graph (nodes and edges) but no OSM
`railway=switch` or `railway=signal` node, and the data builders were not to change.

## Decision

- Block sections are built in the game (`src/hd2d/tramBlocks.js`) on the edges of `tracks.json` used
  by the tram routes, so that every line shares the same blocks.
- A junction area is a node where three or more used edges meet (the routes split, join or cross
  there), with `tramBlocks.zoneReach` m of every track around it; junctions linked by a piece too short
  for a tram form one area. Each area is one block; the signals at its entries are the switch signals.
- Between the areas, a track is cut where the fronts of the trams stop at the platforms, then evenly
  into blocks of at most `tramBlocks.blockLength` m (400 m).
- One tram at a time on a block: a tram reserves the next block once within its braking distance plus
  `tramBlocks.reserveMargin` of the signal, if no other tram is on it or reserved it; the signal goes
  for it alone. The fleet stops at a closed block signal and no new service appears on a taken
  block; the players' trams (split screen included) occupy and reserve blocks, and the player passing
  a closed one runs a signal (#139). In debug ghost mode the player is left out.
- Safeguard against gridlock: a ring of trams standing still, each waiting for the block of the next
  one, lets the fleet tram of the ring held longest go through its closed signal; a fleet tram held
  longer than `tramBlocks.deadlockTimeout` (180 s) goes too. The player's tram is never let through.

## Consequences

- 332 blocks, 14 junction areas and 350 block signals on the Grenoble network; over a simulated
  weekday, no two trams of the fleet share a block, and the longest wait at a block signal is under
  two minutes.
- Two adjacent junction areas can lock four trams in a ring (seen once in a simulated Saturday): the
  safeguard lets one through, so two trams then share a block for a moment.
- The block signals are drawn with the junction signals and use the same heads (R17 white bar).
- A switch mapped in OSM but not used by any route is not guarded; neither is a depot track.

## Rejected alternatives

- Blocks cut along each route: the cuts of two lines on a shared trunk do not fall at the same place,
  so their trams would not share blocks.
- OSM `railway=switch` and `railway=signal` nodes: they need a new data field and a builder change, and
  the switches used by the routes are already known from the graph.
- Plain occupation without reservation: two trams coming to a join in the same step both enter it.
