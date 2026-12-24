# ADR 0023: Train tracks with the heights of the BD TOPO

_[Français](0023-train-tracks.fr.md)_ · Status: accepted · Date: 2026-12-23

## Context

The owner wants the train tracks in the scenery, with no trains running. The game only had them as grey
lines on the ground and on the minimap, 1 m precise and without heights. The terrain of the world is a
40 m grid shaped by the streets: it holds neither the embankments of the railway nor its viaducts, and
most streets that dip under it stay flat.

## Decision

- `tools/build_railways.py` writes `data/grenoble/railways.json`, after the tiles: the axes come from
  the OSM extract (`railway=rail`, tunnels left out), their altitudes from the railway axes of the IGN BD
  TOPO. The pure logic is in `tools/railways.py`.
- A track within 1 m of the ground lies on it, as the altitudes are precise to 1.5 m; over 2 m it stands
  on an embankment. A track on a road is a level crossing, flush with it. A bridge leaves at least 4.5 m
  above the highest side of the road under its deck (roads on terraces included, ADR 0011), 7 m above tram
  tracks for their wire, and the track comes back down at 3.5 %.
- Under a road or tram deck that the terrain reaches, the track goes under the deck, at its BD TOPO
  altitude when lower, and the ground hides it there. The build lists any place left where a train track
  cuts through a deck, or leaves too little room for a bus or a tram.
- Over a road tunnel, the track is on a bridge (#219): its banks came down into the mouth of the tunnel and
  closed the road.
- One least-squares profile over the whole network smooths the heights, keeps parallel tracks level
  with each other and hangs a bridge between its ends.
- The game draws them with the streets of each tile (`src/hd2d/railwayGeometry.js`, pure, and
  `src/hd2d/railway.js`): ballast and sleepers, banks or walls down to the ground, decks and piers.
- Where the deck of a railway bridge would hide the vehicle, the exterior camera comes down and closer, and
  sees it from under the deck (`src/hd2d/underBridge.js`, pure); the sky view stays above. Since
  2026-12-24 it does the same under the road bridges.
- No tree stands within 4 m of a track (`build_streets.py`).

## Consequences

- The ground of the tiles does not change: the ballast and the banks lie over it. They do not stop
  vehicles or pedestrians, who pass through them away from the crossings.
- Where the terrain lies above the real track (a cutting), the track runs on the terrain.
- On the mountain line to the south, the coarse terrain makes a few banks higher than the real ones.

## Rejected alternatives

- **Shaping the ground of the tiles**, as for the trams (ADR 0016): every tile along the railway rebuilt,
  and banks at most as steep as the 5 m ground grid allows, over the streets beside the railway.
- **The heights of the terrain alone**: the railway flat across the streets it passes over.
- **The axes of the BD TOPO**: one line for a double track, 2.5 m precise, while the platforms come
  from OSM.
