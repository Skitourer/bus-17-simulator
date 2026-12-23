# ADR 0017: Driving a tram

_[Français](0017-tram-driving.fr.md)_ · Status: accepted · Date: 2026-12-02

## Context

The tram lines A to E (ADR 0016) become drivable (#139). A tram follows its track: the player only
controls the speed, the doors and the gong. The game was written for a bus: free steering
(`Drive`), one or two bodies, stops at the kerb.

## Decision

- The menu lists the tram lines (family "Tram") and starts the game with `bus=tram`.
- `RailDrive` (`src/hd2d/tram.js`) extends `Drive`: same speed rule (traction, service brake,
  slope), its own parameters (`tramDrive` in `game.json`, reverse at 6 km/h at most, #165), and the position is a
  distance along the matched tracks of the route (`tracks.json`), resampled every `step` m. Its
  `x, y, h` are those of the front module, so the rest of the game sees a bus.
- The tram is five modules (`tramCar`), each the chord between its two ends on the track.
- A tram stays at the height of its track, whatever crosses it: the ground drawn along the track
  (`Ground.trackHeight`, or the bridge deck), kept to 8 % at most (`evenGrade`), gives every module its
  height and slope, and it stays level across. Read like a bus, on the first deck or terrace within
  reach, it tilted by 22° at Gières where the ends of two road bridges cross the track, and stepped
  where a walled bed begins.
- A stop is served with the first door on the platform side, the front of the tram a little
  before the far end of the platform; the people wait on the platform.
- The tram sounds (traction whine, rolling, squeal, door beeps, gong) and the bus horn are
  synthesised: no tram recording under a free licence has been chosen yet.
- T sounds the horn of the bus and the gong of the tram.

## Consequences

- The bus code paths stay as they were; the tram branches are in `main.js` behind `TRAM`.
- Speed limits along the track come from the OSM `maxspeed` of the tracks (`maxspeed` in
  `tracks.json`, `tramSignals.defaultSpeedLimit` when missing); the lowest limit under the whole
  tram applies.
- The tram has its own signals (R17 white bars) where its track enters a junction with traffic
  lights; it calls the junction `callDistance` m ahead, the roads get their amber and clearance
  red, then its signal goes; the cycle starts again once the tram has cleared the junction. It no
  longer obeys the road lights.
- The other trams of the lines through the loaded tiles run their timetable on their rail tracks
  (#140), with the same `Fleet` as the other buses: they stop at their platforms and their
  signals and call the junctions for priority; the road traffic gives way to them. They are
  drawn module by module, the nearest `trams.otherTramsDrawn` only, and shown on the minimap
  (`network.json` lists the trams after the buses, with `mode: "tram"`).

## Rejected alternatives

- **Steering the tram along the guidance line like the autopilot**: the tram could leave its
  track, and the articulation would follow the bus model of one trailer.
- **A separate game page for the tram**: most of the game (world, stops, traffic, HUD) is shared.
