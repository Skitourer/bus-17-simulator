# ADR 0015: OpenStreetMap data from a Geofabrik extract

_[Français](0015-osm-extract.fr.md)_ · Status: accepted · Date: 2026-11-29

## Context

The builds read OpenStreetMap through the public Overpass servers: dozens of queries for the
whole network (ADR 0014). These servers are meant for small projects and are often overloaded:
a full rebuild stopped for hours on timeouts, and OSM asks heavy users to download the regional
dumps instead.

## Decision

- The builds read a dated Geofabrik extract of Rhône-Alpes (`osm.OSM_EXTRACT`, about 530 MB),
  downloaded once into `tools/cache/`, then cropped to the Grenoble area (`osm.CROP`) into a
  small file that every query reads.
- They read it with **pyosmium** (`osmium` on PyPI, BSD-2-Clause, wheels for Windows and Linux).
- `tools/osm.py` answers the queries locally (tag selectors, an area, element ids) and returns
  elements in the Overpass JSON shape (`out geom`), so the code that uses them barely changes.

## Consequences

- No public server in the OSM part of the builds: no queue, no timeout, and they run offline once
  the extract is downloaded.
- The data is reproducible: every build uses the same snapshot. Getting newer data means changing
  `OSM_EXTRACT` (dated files stay on Geofabrik for a while, the 1 January ones for years).
- `data/` changes once, from the Overpass answers of various days to the snapshot.
- The game area must stay inside `CROP`; a query outside it fails instead of returning nothing.

## Rejected alternatives

- **Own Overpass server**: a server to install and keep up to date for a game built a few times
  a month.
- **Commercial Overpass provider**: a paid account and still a network dependency.
- **osmium-tool**: the command-line tool has no official Windows build; pyosmium installs with uv.
- **The `latest` extract**: a moving target, so two builds of the same code could differ.
