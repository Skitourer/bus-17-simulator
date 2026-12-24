# ADR 0016: Tram lines and track data

_[Français](0016-tram-data.fr.md)_ · Status: accepted · Date: 2026-11-29

## Context

The game will let the player drive the trams A to E (#138, #139, #140). A tram line has the same
timetable data as a bus line (routes, stops, services), but it runs on tracks, not on the road
graph, and its stops are platforms on one side of the track.

## Decision

- The tram lines are line files like the buses, in `data/grenoble/lines/`, built by
  `build_line.py` from the same GTFS. Their file and their index entry carry `"mode": "tram"`; no
  mode means a bus, so the bus files stay as they are.
- Until a tram can be driven (#139), the menu lists the bus lines only, `network.json` (minimap)
  holds the bus lines only, and the world builds (`read_lines`) read the bus lines only.
- `build_tracks.py` writes `data/grenoble/tracks.json`: the graph of the running tracks from the
  OSM extract (`railway=tram`, depot tracks left out, `oneway` kept), every tram route matched on it
  (the cheapest chain of tracks that follows the route, keeping right), and each stop's platform and
  side. The platform is the nearest one beside the matched track: GTFS gives a terminus one position for
  its two tracks. The pure logic is in `tools/tracks.py`.

## Consequences

- One list of lines for the menu, the world and the minimap once the trams are drivable.
- The build reports, for each route, the stretches far from the matched tracks and the stops
  without a platform; a route without a track chain shows as one gap.
- The world corridor does not follow the trams yet: the tram tiles come with #79.

## Rejected alternatives

- **A separate `trams/` folder**: isolates the trams today, but every list of lines would have to
  merge two folders later.
- **Driving the trams on the GTFS shapes**: the shapes do not tell which track, switch or platform
  side the tram uses.
