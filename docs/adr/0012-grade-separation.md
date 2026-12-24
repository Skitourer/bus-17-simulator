# ADR 0012: Headroom under the bridges and dug underpasses

_[Français](0012-grade-separation.fr.md)_ · Status: accepted · Date: 2026-11-28

## Context

The terrain grid is too coarse to hold the embankments and cuttings of the road crossings. A
bridge deck, straight between its ends, often lay at the height of the road below it: the two
levels met, cars on the road below were caught by the deck, and the bus on the deck was blocked
by the cars under it (#75).

## Decision

- `tools/overpasses.py` finds every bridge edge over a ground-level road that is not one of its
  approaches, and the height missing for 5.55 m between the road below and the deck (4.75 m of
  headroom for French roads plus the 0.8 m deck drawn by the game).
- The deck rises in a hump at 6 % at most, its ends unchanged so the ramps still meet the
  streets; the road below dips by the rest in a cutting at 8 % at most, and so do the streets joined
  to it, from junction to junction, except the approaches of the bridge. A street that only lies
  near the crossing keeps its height (#164: a radius of about 60 m lowered the quays beside a
  bridge end by 5 m). The ground follows both profiles as usual.
- Underpasses (#86): where a tunnel passes under a ground-level road that does not join it, the
  tunnel dips around the crossing until the road above stands 5.55 m over it, at 8 % at most, and
  each ramp joined to a tunnel end climbs back to its other end (steeper when it is short). The
  ground follows the ramps into a trench with steep banks; the streets beyond the ramps and the
  road above stay put. Tiles get the tunnel floors (`tunnels`: road edge, then the bridge record
  format), drawn with walls and a ceiling, and driven like decks (`Ground.surface`).
- A tram bridge ending on a river bank took the height of the bank, below the quay its track crosses
  at grade just after: the deck end rises until the track, at 8 % at most, reaches the quay road
  (`raised_deck_ends`), and the streets crossing the track in between rise to it, their rise
  fading along the road bridge they come from (`raised_roads`, both in `tools/trackbed.py`). The
  slip roads leaving the same bridge end climb straight to their next junction.
- Measured levels (2026-12-23): beside the station, the cours Berriat, the avenue de Vizille, the tram A
  and B and the trains cross on three levels within 100 m, and working out the headroom one bridge at a
  time put the rue Pierre-Sémard at the height of the tram below it. There, `tools/surveyed_levels.json`
  gives the heights along the axes, read from the LiDAR HD of the IGN, and the profiles pass through them
  (`tools/levels.py`), whatever the 5.55 m: the real cutting is about 3 m deep. The ramps and the street
  above the cutting are held by walls on their whole length and have no sidewalk (ADR 0011).
  The game opens a terrace wall where a tram track crosses it. A few spots
  differ from the survey by up to 0.3 m, where lanes drawn wider than the real ones overlap.
  Since 2026-12-24 the file also holds the pas de la Gare at Champ Roman (#219, RGE ALTI of the IGN): the
  terrain put the street, 5 m lower in reality, at the height of the tram and the trains above it, and the
  cover of its tunnel stood on the ground as a mound.
  It holds tram line E and the avenue around (-6309, -76) too (#153, RGE ALTI of the IGN): they are flat,
  and the 40 m terrain grid put a hump of 3 m on them.
  It holds both ends of the twin A51 tunnels too (RGE
  ALTI to the north, BD TOPO at the viaducts to the south): the motorway entered them up to 9 m too high.
- Where a tram passes under a road bridge, the contact wire comes down at 4 % (`trams.wireGrade`) to 0.2 m
  below the deck, the pantographs follow it and no pole stands under the bridge
  (`src/hd2d/contactWire.js`).
- In the game, traffic lanes on a bridge drive on the deck (`Ground.deckAt`), those in an
  underpass on its floor (`Ground.tunnelAt`), the others on the ground; cars ignore obstacles more than `traffic.levelGap` (3 m) above or below them, and the
  bus neither hits nor pushes cars on another level.
- The altitude of a route is smoothed and does not know the levels: at the C1 terminus Cité Jean Macé it is
  nearer to the deck of the bridge than to the road below. A bus placed on its route (start, stop, other
  buses, green chevrons) takes the height of the road followed from the nearest place without a deck or a
  tunnel (`Ground.routeHeight`).

## Consequences

- 51 crossings, none with the headroom before; 4 underpasses under 5 roads, all service or minor
  roads (car parks, passages under the quays); none on the routes of the lines.
- The trench sides are the steep ground of the 5 m grid, not drawn retaining walls. More tilted road triangles before the terraces
  (892 instead of 824); after them, 218, 1 on the routes of the lines.

## Rejected alternatives

- **Raising the whole bridge and its approaches**: the approaches are edges of any length joined
  to other streets; raising their ends moves junctions, often in town.
- **Lowering only the road below**: up to 5 m of cutting, below the water level along the quays.
- **A finer terrain model (1 m RGE ALTI) along the roads**: heavy, and it still lacks the bridge
  decks the cuttings and embankments are built for.
