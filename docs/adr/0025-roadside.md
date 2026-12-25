# ADR 0025: Road signs and parked cars from OpenStreetMap

_[Français](0025-roadside.fr.md)_ · Status: accepted · Date: 2026-12-25

## Context

The streets had no road signs and no parked cars (#80). OpenStreetMap maps the stops and the give-ways as
nodes, the speed limits and the one-way streets as tags of the roads, and the parking either as `parking:*`
tags of a street or as the outlines of its bays. In Grenoble the bays hold most of it.

## Decision

- `tools/build_roadside.py` writes `data/grenoble/roadside.json` after the tiles: each sign (kind, place,
  heading of its readers) and each parked car (place, heading), by tile. The pure logic is in
  `tools/roadside.py`.
- Signs: stop and give way at their nodes; a speed limit where the drivers enter a road from others that all
  have another known limit; one way and no entry at the two ends of a one-way street, not on divided roads.
- Cars: the mapped bays first (`amenity=parking` with `parking=street_side` or `lane`), then the tagged
  sides of the streets (`parking:<side>`, or the older `parking:lane:<side>`). A street without either has
  no parked car. Four bays out of five are taken, always the same ones.
- The carriageway of the game is as wide as its lanes, so the cars stand beside it, over the edge of the
  sidewalk; people go around them and come back to the sidewalk at 45 degrees (`walk` in the file). A car that
  would send them into a building is left out.
- No car within 5 m of a crossing, near a junction, 20 m around a bus stop, on tram or train tracks, against
  a building or a tree, within 2.8 m of the axis of a line, or
  within 5 m of it in a bend, where a bus swings wide.
- The game draws them with each tile (`src/hd2d/roadside.js`, pure, and `src/hd2d/roadside3d.js`): one draw
  call for the signs and two for the cars, up to `tiles.roadsideDistance`. Parked cars stop buses and
  pedestrians; signs stop nobody.

## Consequences

- The tiles do not change; the file (about 0.5 MB, 0.2 MB compressed) is loaded once at start-up. Without it
  the game runs with no signs and no parked cars.
- `walk` names roads by their index in `roads.json`: rebuild this file after that one.
- Signs that OSM does not map as such (stops missing from the map, warnings) are not invented.
- The first version was built from the OSM API on 2026-12-25, as Geofabrik could not be reached: a full
  rebuild from the dated extract will change a few places.

## Rejected alternatives

- **Lists inside the tiles**: every tile rewritten for a change of signs, in conflict with any other work on
  the tiles.
- **Stretches of parking filled by the game**: a smaller file, but the checks against buildings, trees and
  crossings would run on the player's phone.
- **Signs as billboards turned to the camera**: their back would never show, and a sign would seem to speak
  to the wrong drivers.
